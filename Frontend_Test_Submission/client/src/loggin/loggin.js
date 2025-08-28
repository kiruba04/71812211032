// Use environment vars if available, else fallback
const LOG_API_URL =
  (typeof process !== "undefined" && process.env && process.env.LOG_API_URL) ||
  "http://20.244.56.144/evaluation-service/logs";

const LOG_API_TOKEN =
  (typeof process !== "undefined" && process.env && process.env.LOG_API_TOKEN) ||
  "";

function toLowerSafe(s) {
  return (s || "").toString().trim().toLowerCase();
}

export async function log(stack, level, pkg, message) {
  const payload = {
    stack: toLowerSafe(stack),
    level: toLowerSafe(level),
    package: toLowerSafe(pkg),
    message: message ? message.toString() : "",
  };

  if (!["backend", "frontend"].includes(payload.stack)) {
    throw new Error(`Invalid stack: ${payload.stack}`);
  }
  if (!["debug", "info", "warn", "error", "fatal"].includes(payload.level)) {
    throw new Error(`Invalid level: ${payload.level}`);
  }
  if (!payload.package) throw new Error("package is required (lowercase)");
  if (!payload.message) throw new Error("message is required");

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
    // don’t break the app if logging fails
  }
}
