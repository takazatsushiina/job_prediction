// Service yang berkomunikasi dengan FastAPI (model AI server)
// Fix: payload sesuai skema FastAPI (summary, experience_desc, years_experience)

const FASTAPI_URL = process.env.FASTAPI_URL || "http://localhost:8000";

/**
 * Kirim request ke FastAPI untuk prediksi
 * @param {object} data — { summary, experience_desc, years_experience }
 */
export const runPrediction = async (data) => {
    const summary = (data.summary || "").trim();
    const experience_desc = (data.experience_desc || "").trim();
    const years_experience = Number(data.years_experience) || 0;

    console.log(`[PredictionService] Sending to ${FASTAPI_URL}/predict`);
    console.log(
        `[PredictionService] summary length: ${summary.length}, ` +
        `experience_desc length: ${experience_desc.length}, ` +
        `years_experience: ${years_experience}`
    );

    let response;
    try {
        response = await fetch(`${FASTAPI_URL}/predict`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ summary, experience_desc, years_experience }),
            signal: AbortSignal.timeout(30000), // 30 detik timeout
        });
    } catch (fetchError) {
        console.error(`[PredictionService] Fetch failed:`, fetchError.message);
        throw new Error(
            `Tidak dapat menghubungi model AI server di ${FASTAPI_URL}. ` +
            `Pastikan FastAPI server sudah berjalan dengan: ` +
            `uvicorn api.main:app --reload --port 8000`
        );
    }

    if (!response.ok) {
        const errorBody = await response.text();
        let errorMessage;
        try {
            const errorJson = JSON.parse(errorBody);
            errorMessage = errorJson.detail || errorBody;
        } catch {
            errorMessage = errorBody;
        }
        throw new Error(`Model server error (${response.status}): ${errorMessage}`);
    }

    const result = await response.json();

    console.log(
        `[PredictionService] predicted_job: ${result.predicted_job}, ` +
        `confidence: ${result.confidence}`
    );

    // Teruskan semua field dari FastAPI response
    return {
        predicted_job: result.predicted_job,
        confidence: result.confidence,
        low_confidence: result.low_confidence,
        prediction_gap: result.prediction_gap,
        top_predictions: result.top_predictions,
        probabilities: result.probabilities,
    };
};

/**
 * Cek kesehatan koneksi ke FastAPI
 */
export const checkModelHealth = async () => {
    try {
        const response = await fetch(`${FASTAPI_URL}/health`, {
            method: "GET",
            signal: AbortSignal.timeout(5000),
        });

        if (response.ok) {
            const data = await response.json();
            return {
                status: "connected",
                model_server: FASTAPI_URL,
                model_loaded: data.model_loaded || false,
            };
        }

        return {
            status: "disconnected",
            model_server: FASTAPI_URL,
            model_response: false,
        };
    } catch (error) {
        return {
            status: "disconnected",
            model_server: FASTAPI_URL,
            error: error.message,
        };
    }
};