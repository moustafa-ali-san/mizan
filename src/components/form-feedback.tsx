"use client";

import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import type { FormState } from "@/lib/forms";

/** Shows a form-level error or success message from a server action. */
export function FormFeedback({ state }: { state: FormState }) {
  const t = useTranslations();
  if (state.status === "error" && state.formError) return <Alert tone="error">{t(state.formError)}</Alert>;
  if (state.status === "success" && state.message) {
    return <Alert tone="success">{t(state.message, state.messageValues ?? {})}</Alert>;
  }
  return null;
}

export function useFieldError(state: FormState) {
  const t = useTranslations();
  return (name: string) => (state.fieldErrors?.[name] ? t(state.fieldErrors[name]) : undefined);
}
