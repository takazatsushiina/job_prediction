// Koneksi PostgreSQL menggunakan pg Pool

import pg from "pg";
import dotenv from "dotenv";
dotenv.config();

const { Pool } = pg;

const pool = new Pool({
    host: process.env.PGHOST || "localhost",
    port: Number(process.env.PGPORT) || 5432,
    database: process.env.PGDATABASE || "capstone_db",
    user: process.env.PGUSER || "postgres",
    password: process.env.PGPASSWORD || "",
});

pool.on("connect", () => {
    console.log("[DB] PostgreSQL connected.");
});

pool.on("error", (err) => {
    console.error("[DB] Unexpected PostgreSQL error:", err.message);
});

export default pool;
