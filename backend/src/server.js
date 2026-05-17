import express from "express";
import cors from "cors";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import dotenv from "dotenv";
dotenv.config();

import authRoutes from "./routes/auth.js";
import requestRoutes from "./routes/requests.js";
import { initDb } from "./db.js";

const app = express();
const appUrl = process.env.APP_URL || process.env.CORS_ORIGIN || "http://localhost:5173";

app.use(helmet());
app.use(express.json({ limit: "1mb" }));
app.use(cors({ origin: process.env.CORS_ORIGIN, credentials: false }));

app.get("/", (req, res) => {
  res.type("html").send(`
    <!doctype html>
    <html lang="ro">
      <head>
        <meta charset="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1.0" />
        <title>TS-BASE</title>
        <style>
          body { font-family: Arial, sans-serif; background: #f3f6fb; color: #10203f; margin: 0; }
          .wrap { max-width: 760px; margin: 0 auto; padding: 48px 20px; }
          .card { background: white; border-radius: 18px; padding: 24px; box-shadow: 0 16px 40px rgba(16,32,63,.1); }
          .links { display: grid; gap: 14px; margin-top: 20px; }
          a { display: block; padding: 16px 18px; border-radius: 14px; text-decoration: none; background: #edf2ff; color: #16336f; font-weight: 700; }
          small { color: #5a6b91; }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="card">
            <h1>TS-BASE</h1>
            <p>Alege secțiunea dorită:</p>
            <div class="links">
              <a href="${appUrl}/solicitare">Solicitare publică</a>
              <a href="${appUrl}/crm">CRM intern</a>
            </div>
            <p><small>Verificare API: <a href="/health">/health</a></small></p>
          </div>
        </div>
      </body>
    </html>
  `);
});

app.use("/api/auth", rateLimit({ windowMs: 60_000, limit: 30 }));
app.use("/api/auth", authRoutes);

app.use("/api/requests", rateLimit({ windowMs: 60_000, limit: 120 }));
app.use("/api/requests", requestRoutes);

app.get("/health", (req, res) => res.json({ ok: true }));

const port = process.env.PORT || 4000;
initDb()
  .then(() => {
    app.listen(port, () => console.log(`API pornit pe http://localhost:${port}`));
  })
  .catch((error) => {
    console.error("Pornirea serverului a eșuat:", error);
    process.exit(1);
  });
