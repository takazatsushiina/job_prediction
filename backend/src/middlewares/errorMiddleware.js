const errorMiddleware = (err, req, res, next) => {

    console.error(`[ERROR] ${err.message}`);

    // Jika error berasal dari model server (fetch gagal)
    if (err.message?.includes('Model server error') || err.message?.includes('fetch failed')) {
        return res.status(503).json({
            status: "error",
            message: "Model AI tidak dapat dihubungi. Pastikan FastAPI server (models) berjalan di port 8000 dan TF Serving berjalan di port 8501.",
            detail: err.message
        });
    }

    res.status(500).json({
        status: "error",
        message: err.message
    });

};

export default errorMiddleware;