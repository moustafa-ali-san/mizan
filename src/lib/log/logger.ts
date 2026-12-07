/**
 * Application logger with an allowlist of fields.
 * Financial payloads, emails, names, descriptions and tokens can never be logged:
 * unknown keys are dropped and string values are restricted to short machine codes.
 */
export type LogLevel = "info" | "warn" | "error";

export type LogFields = {
  event: string;
  route?: string;
  status?: number;
  durationMs?: number;
  errorCode?: string;
};

const ALLOWED_KEYS = new Set<keyof LogFields>(["event", "route", "status", "durationMs", "errorCode"]);
const CODE_PATTERN = /^[a-z0-9_.:\/\-[\]]{1,80}$/i;

export function sanitizeLogFields(input: Record<string, unknown>): Partial<LogFields> {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(input)) {
    if (!ALLOWED_KEYS.has(key as keyof LogFields)) continue;
    if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = Math.round(value);
    } else if (typeof value === "string" && CODE_PATTERN.test(value) && !value.includes("@")) {
      out[key] = value;
    }
  }
  return out as Partial<LogFields>;
}

type Sink = (level: LogLevel, line: string) => void;

// The one sanctioned console sink: every line has passed sanitizeLogFields.
/* eslint-disable no-console */
let sink: Sink = (level, line) => {
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
};
/* eslint-enable no-console */

/** Test hook: replace where log lines go. */
export function setLogSink(next: Sink) {
  sink = next;
}

export function log(level: LogLevel, fields: LogFields & Record<string, unknown>) {
  const safe = sanitizeLogFields(fields);
  sink(level, JSON.stringify({ level, time: new Date().toISOString(), ...safe }));
}
