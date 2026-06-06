// Export hasil batch ke CSV atau XLSX

import * as XLSX from "xlsx";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const LABEL_PATH = path.join(__dirname, "../../../models/label_mapping.json");

let labelList = ["admin", "data_analyst", "software_engineer", "teacher", "other"];

try {
    const raw = fs.readFileSync(LABEL_PATH, "utf-8");
    const map = JSON.parse(raw);
    labelList = Object.values(map);
} catch {
    // fallback default
}

const splitInputText = (text) => {
    const parts = String(text || "").split("\n\n");
    if (parts.length >= 2) {
        return {
            experienceDesc: parts[0].trim(),
            cvSummary: parts.slice(1).join("\n\n").trim(),
        };
    }
    return { experienceDesc: text || "", cvSummary: "" };
};

export const getLabelList = () => [...labelList];

/**
 * Ubah hasil job menjadi baris flat untuk export
 */
export const jobResultsToExportRows = (job) => {
    return (job.results || []).map((r) => {
        const fromStored =
            r.experienceDesc !== undefined
                ? { experienceDesc: r.experienceDesc, cvSummary: r.cvSummary }
                : splitInputText(r.input?.text);

        const row = {
            row: r.row,
            experience_desc: fromStored.experienceDesc ?? "",
            cv_summary: fromStored.cvSummary ?? "",
            num: r.input?.num ?? "",
            predicted_job: r.predicted_job ?? "",
            confidence: r.confidence ?? "",
            error: r.error ?? "",
        };

        for (const label of labelList) {
            row[`prob_${label}`] =
                r.probabilities?.[label] !== undefined ? r.probabilities[label] : "";
        }

        return row;
    });
};

export const buildCsvBuffer = (job) => {
    const rows = jobResultsToExportRows(job);
    if (!rows.length) {
        return Buffer.from("row,experience_desc,cv_summary,num,predicted_job,confidence,error\n", "utf-8");
    }

    const headers = Object.keys(rows[0]);
    const escape = (v) => {
        const s = String(v ?? "");
        if (s.includes(",") || s.includes('"') || s.includes("\n")) {
            return `"${s.replace(/"/g, '""')}"`;
        }
        return s;
    };

    const lines = [
        headers.join(","),
        ...rows.map((row) => headers.map((h) => escape(row[h])).join(",")),
    ];
    return Buffer.from(lines.join("\n"), "utf-8");
};

export const buildXlsxBuffer = (job) => {
    const rows = jobResultsToExportRows(job);
    const worksheet = XLSX.utils.json_to_sheet(rows.length ? rows : [{ row: "", message: "No results" }]);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Predictions");
    return XLSX.write(workbook, { type: "buffer", bookType: "xlsx" });
};
