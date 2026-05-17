import { Router } from "express";
import { pool } from "../db.js";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";

const router = Router();

const loginSchema = z.object({
  username: z.string().min(1),
  password: z.string().min(1),
  role: z.enum(["admin", "manager"]).optional()
});

router.post("/login", async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Date invalide." });

  const { username, password, role } = parsed.data;

  const { rows } = await pool.query(
    "SELECT id, username, password_hash, role FROM admins WHERE username = $1",
    [username]
  );

  if (rows.length === 0) return res.status(401).json({ error: "User sau parolă greșită." });

  const admin = rows[0];
  const ok = await bcrypt.compare(password, admin.password_hash);
  if (!ok) return res.status(401).json({ error: "User sau parolă greșită." });
  if (role && admin.role !== role) {
    return res.status(403).json({ error: "Contul nu corespunde rolului selectat." });
  }

  const token = jwt.sign(
    { adminId: admin.id, username: admin.username, role: admin.role },
    process.env.JWT_SECRET,
    { expiresIn: "8h" }
  );

  res.json({
    token,
    user: {
      id: admin.id,
      username: admin.username,
      role: admin.role
    }
  });
});

export default router;
