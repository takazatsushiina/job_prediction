// Controller untuk autentikasi user

import jwt from "jsonwebtoken";
import { registerUser, loginUser } from "../services/authService.js";

const JWT_SECRET = process.env.JWT_SECRET || "fallback_secret_change_in_production";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

/**
 * POST /api/auth/register
 */
export const register = async (req, res, next) => {
    try {
        const { name, email, password } = req.body;

        // Validasi input
        if (!name || name.trim() === "") {
            return res.status(400).json({ status: "error", message: "Nama harus diisi." });
        }
        if (!email || !email.includes("@")) {
            return res.status(400).json({ status: "error", message: "Email tidak valid." });
        }
        if (!password || password.length < 6) {
            return res.status(400).json({
                status: "error",
                message: "Password minimal 6 karakter.",
            });
        }

        const user = await registerUser(name.trim(), email.trim().toLowerCase(), password);

        // Buat JWT token
        const token = jwt.sign(
            { id: user.id, name: user.name, email: user.email },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        res.status(201).json({
            status: "success",
            message: "Registrasi berhasil!",
            data: { token, user },
        });
    } catch (error) {
        if (error.message.includes("Email sudah terdaftar")) {
            return res.status(409).json({ status: "error", message: error.message });
        }
        next(error);
    }
};

/**
 * POST /api/auth/login
 */
export const login = async (req, res, next) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({
                status: "error",
                message: "Email dan password harus diisi.",
            });
        }

        const user = await loginUser(email.trim().toLowerCase(), password);

        // Buat JWT token
        const token = jwt.sign(
            { id: user.id, name: user.name, email: user.email },
            JWT_SECRET,
            { expiresIn: JWT_EXPIRES_IN }
        );

        res.status(200).json({
            status: "success",
            message: "Login berhasil!",
            data: { token, user },
        });
    } catch (error) {
        if (error.message.includes("Email atau password salah")) {
            return res.status(401).json({ status: "error", message: error.message });
        }
        next(error);
    }
};

/**
 * GET /api/auth/me
 * Ambil profil user yang sedang login (dari token)
 */
export const getMe = async (req, res) => {
    res.json({
        status: "success",
        data: req.user,
    });
};
