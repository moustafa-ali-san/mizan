import type { z } from "zod";

export type FormState = {
  status: "idle" | "error" | "success";
  /** Translation keys per field. */
  fieldErrors?: Record<string, string>;
  /** Translation key for an error about the whole form. */
  formError?: string;
  /** Translation key for a success message. */
  message?: string;
  /** Extra values for the success message (never secrets). */
  messageValues?: Record<string, string>;
  /** Echo of non-secret inputs so the form keeps them after an error. */
  values?: Record<string, string>;
};

export const idleState: FormState = { status: "idle" };

export function fieldErrorsFrom(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "_form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Reads only the named string fields from FormData; everything else is ignored (no mass assignment). */
export function pickFields<const K extends string>(form: FormData, keys: readonly K[]): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const key of keys) {
    const value = form.get(key);
    out[key] = typeof value === "string" ? value : "";
  }
  return out;
}
