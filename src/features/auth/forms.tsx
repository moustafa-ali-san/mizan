"use client";

import { useActionState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field, TextInput, describedBy } from "@/components/ui/field";
import { SubmitButton } from "@/components/submit-button";
import { FormFeedback, useFieldError } from "@/components/form-feedback";
import { idleState } from "@/lib/forms";
import {
  changePasswordAction,
  forgotPasswordAction,
  resetPasswordAction,
  signInAction,
  signUpAction,
} from "./actions";

function PasswordField({ id, label, hint, error, autoComplete }: { id: string; label: string; hint?: string; error?: string; autoComplete: string }) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <TextInput
        id={id}
        name={id}
        type="password"
        dir="ltr"
        required
        autoComplete={autoComplete}
        maxLength={72}
        invalid={!!error}
        aria-describedby={describedBy(id, hint, error)}
      />
    </Field>
  );
}

function EmailField({ error, defaultValue }: { error?: string; defaultValue?: string }) {
  const t = useTranslations("auth");
  return (
    <Field id="email" label={t("email")} error={error}>
      <TextInput
        id="email"
        name="email"
        type="email"
        dir="ltr"
        required
        autoComplete="email"
        maxLength={254}
        defaultValue={defaultValue}
        invalid={!!error}
        aria-describedby={describedBy("email", undefined, error)}
      />
    </Field>
  );
}

export function SignInForm({ next }: { next?: string }) {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action] = useActionState(signInAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next ?? ""} />
      <FormFeedback state={state} />
      <EmailField error={err("email")} defaultValue={state.values?.email} />
      <PasswordField id="password" label={t("password")} error={err("password")} autoComplete="current-password" />
      <SubmitButton label={t("signInSubmit")} />
    </form>
  );
}

export function SignUpForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action] = useActionState(signUpAction, idleState);
  const err = useFieldError(state);
  if (state.status === "success") {
    return (
      <div className="flex flex-col gap-2" role="status">
        <h2 className="text-lg font-semibold">{t("checkEmailTitle")}</h2>
        <p className="text-sm text-muted">{t("checkEmailBody", state.messageValues ?? { email: "" })}</p>
      </div>
    );
  }
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <FormFeedback state={state} />
      <Field id="displayName" label={t("displayName")} error={err("displayName")}>
        <TextInput
          id="displayName"
          name="displayName"
          autoComplete="name"
          maxLength={80}
          defaultValue={state.values?.displayName}
          invalid={!!err("displayName")}
          aria-describedby={describedBy("displayName", undefined, err("displayName"))}
        />
      </Field>
      <EmailField error={err("email")} defaultValue={state.values?.email} />
      <PasswordField id="password" label={t("password")} hint={t("passwordHint")} error={err("password")} autoComplete="new-password" />
      <PasswordField id="confirmPassword" label={t("confirmPassword")} error={err("confirmPassword")} autoComplete="new-password" />
      <SubmitButton label={t("signUpSubmit")} />
    </form>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations("auth");
  const [state, action] = useActionState(forgotPasswordAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <FormFeedback state={state} />
      {state.status === "success" ? null : (
        <>
          <EmailField error={err("email")} defaultValue={state.values?.email} />
          <SubmitButton label={t("forgotSubmit")} />
        </>
      )}
    </form>
  );
}

export function ResetPasswordForm() {
  const t = useTranslations("auth");
  const locale = useLocale();
  const [state, action] = useActionState(resetPasswordAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <input type="hidden" name="locale" value={locale} />
      <FormFeedback state={state} />
      <PasswordField id="password" label={t("newPassword")} hint={t("passwordHint")} error={err("password")} autoComplete="new-password" />
      <PasswordField id="confirmPassword" label={t("confirmPassword")} error={err("confirmPassword")} autoComplete="new-password" />
      <SubmitButton label={t("resetSubmit")} />
    </form>
  );
}

export function ChangePasswordForm() {
  const t = useTranslations("auth");
  const s = useTranslations("settings");
  const [state, action] = useActionState(changePasswordAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-4" key={state.status === "success" ? "done" : "form"}>
      <FormFeedback state={state} />
      <PasswordField id="currentPassword" label={t("currentPassword")} error={err("currentPassword")} autoComplete="current-password" />
      <PasswordField id="password" label={t("newPassword")} hint={t("passwordHint")} error={err("password")} autoComplete="new-password" />
      <PasswordField id="confirmPassword" label={t("confirmPassword")} error={err("confirmPassword")} autoComplete="new-password" />
      <div>
        <SubmitButton label={s("changePassword")} />
      </div>
    </form>
  );
}
