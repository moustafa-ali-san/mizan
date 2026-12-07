import { z } from "zod";

// Messages are translation keys under "validation.*"; the UI translates them.
export const emailSchema = z
  .string({ error: "validation.required" })
  .trim()
  .toLowerCase()
  .min(1, { error: "validation.required" })
  .max(254, { error: "validation.email" })
  .pipe(z.email({ error: "validation.email" }));

export const newPasswordSchema = z
  .string({ error: "validation.required" })
  .min(12, { error: "validation.passwordMin" })
  .max(72, { error: "validation.passwordMax" })
  .refine((v) => /[A-Za-z؀-ۿ]/.test(v) && /\d/.test(v), { error: "validation.passwordMix" });

export const displayNameSchema = z
  .string()
  .trim()
  .max(80, { error: "validation.displayNameLength" })
  .transform((v) => (v.length === 0 ? null : v));

export const signUpSchema = z
  .object({
    displayName: displayNameSchema,
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: z.string({ error: "validation.required" }),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    error: "auth.errors.passwordMismatch",
  });

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string({ error: "validation.required" }).min(1, { error: "validation.required" }).max(72),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({ password: newPasswordSchema, confirmPassword: z.string({ error: "validation.required" }) })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    error: "auth.errors.passwordMismatch",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string({ error: "validation.required" }).min(1, { error: "validation.required" }).max(72),
    password: newPasswordSchema,
    confirmPassword: z.string({ error: "validation.required" }),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    error: "auth.errors.passwordMismatch",
  });
