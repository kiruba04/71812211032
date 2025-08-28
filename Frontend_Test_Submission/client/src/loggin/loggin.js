// Browser-side logger → send to your backend proxy to avoid CORS
const BACKEND_LOG_ENDPOINT =
  (typeof process !== "undefined" &&
    process.env &&
    (process.env.REACT_APP_LOG_PROXY || process.env.VITE_LOG_PROXY)) ||
  "http://localhost:4000/__logs";

function toLowerSafe(s) {
  return (s || "").toString().trim().toLowerCase();
}

export async function log(stack, level, pkg, message) {
  const payload = {
    stack: toLowerSafe(stack),        // "frontend" | "backend"
    level: toLowerSafe(level),        // "debug" | "info" | "warn" | "error" | "fatal"
    package: toLowerSafe(pkg),        // e.g. "ui", "api"
    message: message ? message.toString() : "",
  };

  if (!["backend", "frontend"].includes(payload.stack)) throw new Error(`Invalid stack: ${payload.stack}`);
  if (!["debug", "info", "warn", "error", "fatal"].includes(payload.level)) throw new Error(`Invalid level: ${payload.level}`);
  if (!payload.package) throw new Error("package is required (lowercase)");
  if (!payload.message) throw new Error("message is required");

  try {
    await fetch(BACKEND_LOG_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch (_) {
    // swallow errors on client
  }
}
