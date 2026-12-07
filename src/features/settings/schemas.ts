import { z } from "zod";
import { displayNameSchema } from "@/features/auth/schemas";

export const THEMES = ["system", "light", "dark"] as const;
export const DIGIT_STYLES = ["western", "arabic_indic"] as const;

function isSupportedTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const profileSchema = z.object({ displayName: displayNameSchema });

const base = {
  locale: z.enum(["ar", "en"], { error: "validation.invalidChoice" }),
  defaultCurrency: z.string().regex(/^[A-Z]{3}$/, { error: "validation.currency" }),
  timezone: z
    .string()
    .min(1, { error: "validation.timezone" })
    .max(64, { error: "validation.timezone" })
    .refine(isSupportedTimezone, { error: "validation.timezone" }),
  monthStartDay: z.coerce
    .number({ error: "validation.monthStart" })
    .int({ error: "validation.monthStart" })
    .min(1, { error: "validation.monthStart" })
    .max(28, { error: "validation.monthStart" }),
};

export const onboardingSchema = z.object(base);

export const preferencesSchema = z.object({
  ...base,
  theme: z.enum(THEMES, { error: "validation.invalidChoice" }),
  digitStyle: z.enum(DIGIT_STYLES, { error: "validation.invalidChoice" }),
});

export type PreferencesInput = z.infer<typeof preferencesSchema>;
