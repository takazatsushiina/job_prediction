import "dotenv/config";
import express from "express";
import cors from "cors";

import routes from "./routes/routes.js";
import errorMiddleware from "./middlewares/errorMiddleware.js";
import { purgeExpiredBatchJobs } from "./services/batchPredictionService.js";

const app = express();

app.use(cors({
    origin: process.env.FRONTEND_URL || "*",
    credentials: true,
}));
app.use(express.json());

app.use("/api", routes);

app.use(errorMiddleware);

const PORT = process.env.PORT || 5000;
const CLEANUP_INTERVAL_MS =
    Number(process.env.BATCH_CLEANUP_INTERVAL_MS) || 300000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);

    purgeExpiredBatchJobs();
    setInterval(() => {
        purgeExpiredBatchJobs();
    }, CLEANUP_INTERVAL_MS);
    console.log(
        `[BatchCleanup] Scheduled every ${CLEANUP_INTERVAL_MS / 1000}s (retention 1h)`
    );
});