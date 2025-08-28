// backend/app.js
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");

const PORT = process.env.PORT || 4000;
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:3000";

const LOG_API_URL =
  process.env.LOG_API_URL || "http://20.244.56.144/evaluation-service/logs";
const LOG_API_TOKEN = process.env.LOG_API_TOKEN || "";

if (typeof fetch === "undefined") {
  global.fetch = (...args) =>
    import("node-fetch").then((m) => m.default(...args));
}

const app = express();
app.use(express.json());
app.use(cors({ origin: CORS_ORIGIN }));

async function serverLog(stack, level, pkg, message) {
  const payload = {
    stack: String(stack).toLowerCase(), // "backend" | "frontend"
    level: String(level).toLowerCase(), // "debug" | "info" | "warn" | "error" | "fatal"
    package: String(pkg).toLowerCase(),
    message: String(message || ""),
  };

  try {
    await fetch(LOG_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(LOG_API_TOKEN ? { Authorization: `Bearer ${LOG_API_TOKEN}` } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch (_) {
    // don't crash on logging failures
  }
}


app.use(async (req, res, next) => {
  const start = Date.now();
  await serverLog("backend", "info", "http", `incoming ${req.method} ${req.path}`);
  res.on("finish", () => {
    const ms = Date.now() - start;
    serverLog(
      "backend",
      "info",
      "http",
      `completed ${req.method} ${req.path} ${res.statusCode} in ${ms}ms`
    );
  });
  next();
});


const store = new Map();

function isValidUrl(u) {
  try {
    new URL(u);
    return true;
  } catch {
    return false;
  }
}

function makeCode() {
  return crypto.randomBytes(3).toString("hex"); 
}

function hostBase(req) {
  const host = req.get("host") || `localhost:${PORT}`;
  const proto = req.protocol || "http";
  return `${proto}://${host}`;
}




app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/__logs", async (req, res) => {
  const p = req.body || {};

  const validStack = ["backend", "frontend"].includes((p.stack || "").toLowerCase());
  const validLevel = ["debug", "info", "warn", "error", "fatal"].includes(
    (p.level || "").toLowerCase()
  );
  if (!validStack) return res.status(400).json({ error: "invalid stack" });
  if (!validLevel) return res.status(400).json({ error: "invalid level" });
  if (!p.package) return res.status(400).json({ error: "package required" });
  if (!p.message) return res.status(400).json({ error: "message required" });

  try {
    await fetch(LOG_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(LOG_API_TOKEN ? { Authorization: `Bearer ${LOG_API_TOKEN}` } : {}),
      },
      body: JSON.stringify({
        stack: String(p.stack).toLowerCase(),
        level: String(p.level).toLowerCase(),
        package: String(p.package).toLowerCase(),
        message: String(p.message),
      }),
    });
    return res.status(204).end();
  } catch (e) {
    return res.status(502).json({ error: "log forward failed" });
  }
});

app.post("/shorturls", async (req, res) => {
  try {
    const { url, validity, shortcode } = req.body || {};

    if (!isValidUrl(url)) {
      await serverLog("backend", "warn", "validation", "invalid url format");
      return res.status(400).json({ error: "invalid url" });
    }

    const minutes = Number.isInteger(validity) ? validity : 30;
    const code = (shortcode ? String(shortcode) : makeCode()).toLowerCase();

    if (store.has(code)) {
      await serverLog("backend", "warn", "collision", `shortcode exists: ${code}`);
      return res.status(409).json({ error: "shortcode collision" });
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + minutes * 60_000);

    store.set(code, {
      url,
      createdAt: now.toISOString(),
      expiresAt: expiresAt.toISOString(),
      clicks: [],
    });

    await serverLog(
      "backend",
      "info",
      "shortener",
      `created code=${code} expires=${expiresAt.toISOString()}`
    );

    const shortLink = `${hostBase(req)}/${code}`;
    return res.status(201).json({ shortLink, expiry: expiresAt.toISOString() });
  } catch (e) {
    await serverLog("backend", "error", "handler", `create short error: ${e.message}`);
    return res.status(500).json({ error: "internal" });
  }
});


app.get("/:code", async (req, res) => {
  const code = (req.params.code || "").toLowerCase();
  const data = store.get(code);

  if (!data) {
    await serverLog("backend", "warn", "redirect", `code not found: ${code}`);
    return res.status(404).json({ error: "not found" });
  }
  if (new Date(data.expiresAt).getTime() < Date.now()) {
    await serverLog("backend", "warn", "redirect", `code expired: ${code}`);
    return res.status(410).json({ error: "expired" });
  }

  data.clicks.push({
    ts: new Date().toISOString(),
    referrer: req.get("referer") || null,
    ip: req.headers["x-forwarded-for"] || req.ip || null,
  });

  await serverLog("backend", "info", "redirect", `code=${code} -> ${data.url}`);
  return res.redirect(302, data.url);
});


app.get("/shorturls/:code", async (req, res) => {
  const code = (req.params.code || "").toLowerCase();
  const data = store.get(code);

  if (!data) {
    await serverLog("backend", "warn", "stats", `code not found: ${code}`);
    return res.status(404).json({ error: "not found" });
  }

  const stats = {
    totalClicks: data.clicks.length,
    originalUrl: data.url,
    createdAt: data.createdAt,
    expiry: data.expiresAt,
    clicks: data.clicks, 
  };

  await serverLog("backend", "info", "stats", `served stats for code=${code}`);
  return res.json(stats);
});


app.listen(PORT, () => {
  console.log(`Backend running on http://localhost:${PORT}`);
  serverLog("backend", "info", "server", `started on :${PORT}`);
});
