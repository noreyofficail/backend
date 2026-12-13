/**
 * Minimal structured logger: one JSON object per line in production (easy to grep and ship),
 * readable lines in development. No dependencies.
 */
type Level = "debug" | "info" | "warn" | "error";
const ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };

const minLevel = ORDER[(process.env.LOG_LEVEL as Level) ?? "info"] ?? ORDER.info;
const json = process.env.NODE_ENV === "production";

function serializeError(err: unknown) {
  if (err instanceof Error) return { name: err.name, message: err.message, stack: err.stack };
  return err;
}

function write(level: Level, msg: string, data?: Record<string, unknown>) {
  if (ORDER[level] < minLevel) return;
  const fields = data
    ? Object.fromEntries(Object.entries(data).map(([k, v]) => [k, k === "err" ? serializeError(v) : v]))
    : {};
  const out = level === "error" || level === "warn" ? process.stderr : process.stdout;
  if (json) {
    out.write(JSON.stringify({ time: new Date().toISOString(), level, msg, ...fields }) + "\n");
  } else {
    const extra = Object.keys(fields).length ? " " + JSON.stringify(fields) : "";
    out.write(`${level.toUpperCase().padEnd(5)} ${msg}${extra}\n`);
  }
}

export const log = {
  debug: (msg: string, data?: Record<string, unknown>) => write("debug", msg, data),
  info: (msg: string, data?: Record<string, unknown>) => write("info", msg, data),
  warn: (msg: string, data?: Record<string, unknown>) => write("warn", msg, data),
  error: (msg: string, data?: Record<string, unknown>) => write("error", msg, data),
};
