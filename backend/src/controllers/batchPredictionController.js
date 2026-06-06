// Controller prediksi batch (upload CSV/XLSX)

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import { runPrediction } from "../services/predictionService.js";
import {
    createBatchJob,
    appendBatchResult,
    finalizeBatchJob,
    getBatchJobById,
    getActiveBatchJobs,
    deleteBatchJobById,
    isJobExpired,
} from "../services/batchPredictionService.js";
import { parseBatchFile, validateBatchRow } from "../utils/batchFileParser.js";
import { buildCsvBuffer, buildXlsxBuffer } from "../utils/batchExport.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TEMPLATE_PATH = path.join(__dirname, "../data/batch_template.csv");

const expiredResponse = (res) =>
    res.status(410).json({
        status: "error",
        message:
            "Hasil batch sudah dihapus karena melewati batas waktu penyimpanan (1 jam). Silakan unggah ulang file.",
    });

const getJobOrRespond = (req, res) => {
    const job = getBatchJobById(req.params.id);
    if (!job) {
        res.status(404).json({
            status: "error",
            message: `Batch job '${req.params.id}' tidak ditemukan.`,
        });
        return null;
    }
    if (isJobExpired(job)) {
        expiredResponse(res);
        return null;
    }
    return job;
};

/**
 * GET /api/batch/template
 */
export const downloadTemplate = (req, res) => {
    if (!fs.existsSync(TEMPLATE_PATH)) {
        return res.status(404).json({
            status: "error",
            message: "Template batch tidak ditemukan.",
        });
    }
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
        "Content-Disposition",
        'attachment; filename="batch_template.csv"'
    );
    fs.createReadStream(TEMPLATE_PATH).pipe(res);
};

/**
 * POST /api/batch/predictions
 */
export const uploadBatch = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({
                status: "error",
                message: "File wajib diunggah (field: file).",
            });
        }

        let parsed;
        try {
            parsed = parseBatchFile(req.file.buffer, req.file.originalname);
        } catch (parseErr) {
            return res.status(400).json({
                status: "error",
                message: parseErr.message,
            });
        }

        const job = createBatchJob(req.file.originalname, parsed.totalRows);

        res.status(202).json({
            status: "success",
            message: "Batch job dibuat. Pemrosesan berjalan di background.",
            data: {
                id: job.id,
                status: job.status,
                totalRows: job.totalRows,
                processedRows: job.processedRows,
                createdAt: job.createdAt,
                expiresAt: job.expiresAt,
            },
        });

        processBatchJob(job.id, parsed.rows).catch((err) => {
            console.error(`[BatchController] Job ${job.id} failed:`, err.message);
            finalizeBatchJob(job.id, "failed", err.message);
        });
    } catch (error) {
        next(error);
    }
};

async function processBatchJob(jobId, rows) {
    for (const row of rows) {
        const validationError = validateBatchRow(row);
        if (validationError) {
            appendBatchResult(jobId, {
                row: row.rowIndex,
                input: { text: row.text, num: row.num },
                experienceDesc: row.experienceDesc,
                cvSummary: row.cvSummary,
                error: validationError,
            });
            continue;
        }

        try {
            const result = await runPrediction({
                summary: row.cvSummary || row.text || "N/A",
                experience_desc: row.experienceDesc || row.text || "N/A",
                years_experience: row.num,
            });
            appendBatchResult(jobId, {
                row: row.rowIndex,
                input: { text: row.text, num: row.num },
                experienceDesc: row.experienceDesc,
                cvSummary: row.cvSummary,
                predicted_job: result.predicted_job,
                confidence: result.confidence,
                probabilities: result.probabilities,
            });
        } catch (err) {
            appendBatchResult(jobId, {
                row: row.rowIndex,
                input: { text: row.text, num: row.num },
                experienceDesc: row.experienceDesc,
                cvSummary: row.cvSummary,
                error: err.message,
            });
        }
    }

    finalizeBatchJob(jobId, "completed");
}

/**
 * GET /api/batch/predictions
 */
export const listBatchJobs = (req, res) => {
    const active = getActiveBatchJobs();
    res.json({
        status: "success",
        count: active.length,
        data: active.map((j) => ({
            id: j.id,
            fileName: j.fileName,
            status: j.status,
            totalRows: j.totalRows,
            processedRows: j.processedRows,
            createdAt: j.createdAt,
            expiresAt: j.expiresAt,
        })),
    });
};

/**
 * GET /api/batch/predictions/:id
 */
export const getBatchJob = (req, res) => {
    const job = getJobOrRespond(req, res);
    if (!job) return;

    res.json({
        status: "success",
        data: {
            id: job.id,
            fileName: job.fileName,
            status: job.status,
            totalRows: job.totalRows,
            processedRows: job.processedRows,
            createdAt: job.createdAt,
            expiresAt: job.expiresAt,
            error: job.error || null,
            results: job.results,
        },
    });
};

/**
 * GET /api/batch/predictions/:id/download
 */
export const downloadBatchResults = (req, res) => {
    const job = getJobOrRespond(req, res);
    if (!job) return;

    if (job.status === "processing") {
        return res.status(409).json({
            status: "error",
            message: "Job masih diproses. Tunggu hingga selesai sebelum mengunduh.",
        });
    }

    const format = (req.query.format || "csv").toLowerCase();
    const baseName = (job.fileName || "batch_results").replace(/\.[^.]+$/, "");

    if (format === "xlsx") {
        const buffer = buildXlsxBuffer(job);
        res.setHeader(
            "Content-Type",
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        );
        res.setHeader(
            "Content-Disposition",
            `attachment; filename="${baseName}_results.xlsx"`
        );
        return res.send(buffer);
    }

    const buffer = buildCsvBuffer(job);
    res.setHeader("Content-Type", "text/csv");
    res.setHeader(
        "Content-Disposition",
        `attachment; filename="${baseName}_results.csv"`
    );
    return res.send(buffer);
};

/**
 * DELETE /api/batch/predictions/:id
 */
export const deleteBatchJob = (req, res) => {
    const job = getBatchJobById(req.params.id);
    if (!job) {
        return res.status(404).json({
            status: "error",
            message: `Batch job '${req.params.id}' tidak ditemukan.`,
        });
    }

    deleteBatchJobById(req.params.id);
    res.json({
        status: "success",
        message: `Batch job '${req.params.id}' berhasil dihapus.`,
    });
};
