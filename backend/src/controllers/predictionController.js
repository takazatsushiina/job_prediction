// Controller untuk prediksi pekerjaan menggunakan model AI

import { runPrediction, checkModelHealth } from "../services/predictionService.js";
import { savePrediction } from "../services/predictionHistoryService.js";

/**
 * POST /api/predictions
 * Jalankan prediksi AI dan simpan hasilnya ke riwayat
 */
export const predictJob = async (req, res, next) => {
    try {
        const { summary, experience_desc, years_experience } = req.body;

        // Validasi: summary harus diisi
        if (!summary || summary.trim() === "") {
            return res.status(400).json({
                status: "error",
                message: "Harap isi rangkuman profil/CV (summary).",
            });
        }

        // Validasi: experience_desc harus diisi
        if (!experience_desc || experience_desc.trim() === "") {
            return res.status(400).json({
                status: "error",
                message: "Harap isi deskripsi pengalaman kerja.",
            });
        }

        // Validasi: years_experience harus angka valid
        if (
            years_experience === undefined ||
            years_experience === null ||
            isNaN(Number(years_experience)) ||
            Number(years_experience) < 0
        ) {
            return res.status(400).json({
                status: "error",
                message: "Harap isi pengalaman kerja (tahun) dengan angka yang valid (≥ 0).",
            });
        }

        const inputData = {
            summary: summary.trim(),
            experience_desc: experience_desc.trim(),
            years_experience: Number(years_experience),
        };

        // Jalankan prediksi ke model AI (FastAPI)
        const result = await runPrediction(inputData);

        // Ambil userId dari token JWT (jika login), atau null
        const userId = req.user ? req.user.id : null;

        // Simpan hasil ke PostgreSQL
        const savedRecord = await savePrediction(userId, inputData, result);

        res.status(201).json({
            status: "success",
            data: {
                id: savedRecord.id,
                createdAt: savedRecord.created_at,
                ...result,
            },
        });
    } catch (error) {
        next(error);
    }
};

/**
 * GET /api/model/health
 * Cek status koneksi ke model AI server (FastAPI)
 */
export const getModelHealth = async (req, res, next) => {
    try {
        const health = await checkModelHealth();
        res.json({
            status: "success",
            data: health,
        });
    } catch (error) {
        next(error);
    }
};