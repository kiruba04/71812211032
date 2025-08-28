const express = require("express");
const crypto = require("crypto");
const { log } = require("../LoggingMiddleware/index");

const app = express();
app.use(express.json());

const store = new Map(); 

app.use(async (req, res, next) => {
  const start = Date.now();
  await log("backend", "info", "http", `incoming ${req.method} ${req.path}`);
  res.on("finish", () => {
    const ms = Date.now() - start;
    log("backend", "info", "http", `completed ${req.method} ${req.path} ${res.statusCode} in ${ms}ms`);
  });
  next();
});

app.post("/shorturls", async (req, res) => {
  try {
    const { url, validity, shortcode } = req.body || {};

    const isValidUrl = (() => {
      try { new URL(url); return true; } catch { return false; }
    })();
    if (!isValidUrl) {
      await log("backend", "warn", "validation", "invalid url format");
      return res.status(400).json({ error: "invalid url" });
    }

    const minutes = Number.isInteger(validity) ? validity : 30;
    const code = (shortcode || crypto.randomBytes(3).toString("hex")).toLowerCase();

    if (store.has(code)) {
      await log("backend", "warn", "collision", `shortcode already exists: ${code}`);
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

    await log("backend", "info", "shortener", `created code=${code} expires=${expiresAt.toISOString()}`);
    const shortLink = `${req.protocol}://${req.get("host")}/${code}`;
    return res.status(201).json({ shortLink, expiry: expiresAt.toISOString() });
  } catch (e) {
    await log("backend", "error", "handler", `create short error: ${e.message}`);
    return res.status(500).json({ error: "internal" });
  }
});

app.get("/:code", async (req, res) => {
  const code = req.params.code?.toLowerCase();
  const data = store.get(code);
  if (!data) {
    await log("backend", "warn", "redirect", `code not found: ${code}`);
    return res.status(404).json({ error: "not found" });
  }
  if (new Date(data.expiresAt).getTime() < Date.now()) {
    await log("backend", "warn", "redirect", `code expired: ${code}`);
    return res.status(410).json({ error: "expired" });
  }


  data.clicks.push({
    ts: new Date().toISOString(),
    referrer: req.get("referer") || null,
    ip: req.ip || req.headers["x-forwarded-for"] || null,
  });

  await log("backend", "info", "redirect", `code=${code} -> ${data.url}`);
  return res.redirect(302, data.url);
});

app.get("/shorturls/:code", async (req, res) => {
  const code = req.params.code?.toLowerCase();
  const data = store.get(code);
  if (!data) {
    await log("backend", "warn", "stats", `code not found: ${code}`);
    return res.status(404).json({ error: "not found" });
  }

  const stats = {
    totalClicks: data.clicks.length,
    originalUrl: data.url,
    createdAt: data.createdAt,
    expiry: data.expiresAt,
    clicks: data.clicks, // [{ ts, referrer, ip }]
  };

  await log("backend", "info", "stats", `served stats for code=${code}`);
  return res.json(stats);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  log("backend", "info", "server", `URL shortener running on http://localhost:${PORT}`);
});
