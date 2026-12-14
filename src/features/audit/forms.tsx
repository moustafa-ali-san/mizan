"use client";

import { useActionState, useId } from "react";
import { useFormStatus } from "react-dom";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Field, TextInput, describedBy } from "@/components/ui/field";
import { FormFeedback, useFieldError } from "@/components/form-feedback";
import { SubmitButton } from "@/components/submit-button";
import { idleState } from "@/lib/forms";
import { createReductionPlanAction, decideFindingAction } from "./actions";

function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

function DecisionButton({ decision, label, variant }: { decision: string; label: string; variant: "primary" | "secondary" | "ghost" }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" name="decision" value={decision} variant={variant} disabled={pending} aria-disabled={pending}>
      {label}
    </Button>
  );
}

/**
 * Accept (with a monthly target), dismiss or snooze a finding. Only the finding's key is sent: the
 * server finds it again and takes the baseline from its own calculation.
 */
export function FindingDecision({ findingKey, canAccept, baseline, currency }: { findingKey: string; canAccept: boolean; baseline: string; currency: string }) {
  const t = useTranslations("audit.findings");
  const locale = useLocale();
  const [state, action] = useActionState(decideFindingAction, idleState);
  const err = useFieldError(state);
  const id = useId();
  return (
    <form action={action} noValidate className="flex flex-col gap-3">
      <Hidden name="locale_current" value={locale} />
      <Hidden name="key" value={findingKey} />
      <FormFeedback state={state} />
      {canAccept ? (
        <Field id={id} label={t("target")} hint={t("targetHint", { baseline, currency })} error={err("target")}>
          <TextInput id={id} name="target" inputMode="decimal" dir="ltr" autoComplete="off" defaultValue={state.values?.target} invalid={!!err("target")} aria-describedby={describedBy(id, t("targetHint", { baseline, currency }), err("target"))} />
        </Field>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {canAccept ? <DecisionButton decision="accept" label={t("accept")} variant="primary" /> : null}
        <DecisionButton decision="snooze" label={t("snooze")} variant="secondary" />
        <DecisionButton decision="dismiss" label={t("dismiss")} variant="ghost" />
      </div>
    </form>
  );
}

export function ReopenFinding({ findingKey }: { findingKey: string }) {
  const t = useTranslations("audit.findings");
  const locale = useLocale();
  const [state, action] = useActionState(decideFindingAction, idleState);
  return (
    <form action={action}>
      <Hidden name="locale_current" value={locale} />
      <Hidden name="key" value={findingKey} />
      <FormFeedback state={state} />
      <DecisionButton decision="reopen" label={t("reopen")} variant="ghost" />
    </form>
  );
}

export function CreatePlanForm() {
  const t = useTranslations("audit.plan");
  const locale = useLocale();
  const [state, action] = useActionState(createReductionPlanAction, idleState);
  return (
    <form action={action} className="flex flex-col gap-3">
      <Hidden name="locale_current" value={locale} />
      <FormFeedback state={state} />
      <div>
        <SubmitButton label={t("create")} />
      </div>
    </form>
  );
}
