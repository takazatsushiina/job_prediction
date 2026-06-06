// Middleware untuk verifikasi JWT token

import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET || "fallback_secret_change_in_production";

/**
 * Middleware: verifikasi JWT dari header Authorization
 * Jika valid, set req.user = payload token
 */
const authMiddleware = (req, res, next) => {
    const authHeader = req.headers["authorization"];

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(401).json({
            status: "error",
            message: "Akses ditolak. Token tidak ditemukan.",
        });
    }

    const token = authHeader.split(" ")[1];

    try {
        const decoded = jwt.verify(token, JWT_SECRET);
        req.user = decoded; // { id, name, email, iat, exp }
        next();
    } catch (err) {
        return res.status(401).json({
            status: "error",
            message: "Token tidak valid atau sudah kadaluarsa. Silakan login kembali.",
        });
    }
};

export default authMiddleware;
