"use client";

import { useActionState, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field, SelectInput, TextInput, describedBy } from "@/components/ui/field";
import { SubmitButton } from "@/components/submit-button";
import { FormFeedback, useFieldError } from "@/components/form-feedback";
import { idleState } from "@/lib/forms";
import { routing } from "@/i18n/routing";
import type { Currency, Preferences } from "./queries";
import { DIGIT_STYLES, THEMES } from "./schemas";
import { completeOnboardingAction, updatePreferencesAction, updateProfileAction } from "./actions";

const MONTH_DAYS = Array.from({ length: 28 }, (_, i) => i + 1);

function useTimezones(current: string): string[] {
  return useMemo(() => {
    const list = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
    return list.includes(current) ? list : [current, ...list];
  }, [current]);
}

type CoreValues = { locale: string; defaultCurrency: string; timezone: string; monthStartDay: string };

function CoreFields({
  values,
  currencies,
  err,
  withHelp,
}: {
  values: CoreValues;
  currencies: Currency[];
  err: (name: string) => string | undefined;
  withHelp: boolean;
}) {
  const s = useTranslations("settings");
  const o = useTranslations("onboarding");
  const l = useTranslations("locales");
  const uiLocale = useLocale();
  const timezones = useTimezones(values.timezone);
  const hint = (key: "localeWhy" | "currencyWhy" | "timezoneWhy" | "monthStartWhy") => (withHelp ? o(key) : undefined);

  return (
    <>
      <Field id="locale" label={s("locale")} hint={hint("localeWhy")} error={err("locale")}>
        <SelectInput id="locale" name="locale" defaultValue={values.locale} invalid={!!err("locale")} aria-describedby={describedBy("locale", hint("localeWhy"), err("locale"))}>
          {routing.locales.map((code) => (
            <option key={code} value={code} lang={code}>
              {l(code)}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="defaultCurrency" label={s("currency")} hint={hint("currencyWhy")} error={err("defaultCurrency")}>
        <SelectInput
          id="defaultCurrency"
          name="defaultCurrency"
          defaultValue={values.defaultCurrency}
          invalid={!!err("defaultCurrency")}
          aria-describedby={describedBy("defaultCurrency", hint("currencyWhy"), err("defaultCurrency"))}
        >
          {currencies.map((c) => (
            <option key={c.code} value={c.code}>
              {c.code} · {uiLocale === "ar" ? c.nameAr : c.nameEn}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="timezone" label={s("timezone")} hint={hint("timezoneWhy")} error={err("timezone")}>
        <SelectInput
          id="timezone"
          name="timezone"
          dir="ltr"
          defaultValue={values.timezone}
          invalid={!!err("timezone")}
          aria-describedby={describedBy("timezone", hint("timezoneWhy"), err("timezone"))}
        >
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="monthStartDay" label={s("monthStart")} hint={hint("monthStartWhy")} error={err("monthStartDay")}>
        <SelectInput
          id="monthStartDay"
          name="monthStartDay"
          defaultValue={values.monthStartDay}
          invalid={!!err("monthStartDay")}
          aria-describedby={describedBy("monthStartDay", hint("monthStartWhy"), err("monthStartDay"))}
        >
          {MONTH_DAYS.map((d) => (
            <option key={d} value={String(d)}>
              {d}
            </option>
          ))}
        </SelectInput>
      </Field>
    </>
  );
}

function coreValues(prefs: Preferences, override?: Record<string, string>): CoreValues {
  return {
    locale: override?.locale ?? prefs.locale,
    defaultCurrency: override?.defaultCurrency ?? prefs.defaultCurrency,
    timezone: override?.timezone ?? prefs.timezone,
    monthStartDay: override?.monthStartDay ?? String(prefs.monthStartDay),
  };
}

export function OnboardingForm({ prefs, currencies }: { prefs: Preferences; currencies: Currency[] }) {
  const o = useTranslations("onboarding");
  const locale = useLocale();
  const [state, action] = useActionState(completeOnboardingAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale_current" value={locale} />
      <FormFeedback state={state} />
      <CoreFields values={coreValues(prefs, state.values)} currencies={currencies} err={err} withHelp />
      <div>
        <SubmitButton label={o("submit")} />
      </div>
    </form>
  );
}

export function PreferencesForm({ prefs, currencies }: { prefs: Preferences; currencies: Currency[] }) {
  const s = useTranslations("settings");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(updatePreferencesAction, idleState);
  const err = useFieldError(state);
  const theme = state.values?.theme ?? prefs.theme;
  const digitStyle = state.values?.digitStyle ?? prefs.digitStyle;
  const themeLabel = { system: c("themeSystem"), light: c("themeLight"), dark: c("themeDark") } as const;
  const digitLabel = { western: s("digitsWestern"), arabic_indic: s("digitsArabic") } as const;
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale_current" value={locale} />
      <FormFeedback state={state} />
      <CoreFields values={coreValues(prefs, state.values)} currencies={currencies} err={err} withHelp={false} />
      <Field id="theme" label={c("theme")} error={err("theme")}>
        <SelectInput id="theme" name="theme" defaultValue={theme} invalid={!!err("theme")} aria-describedby={describedBy("theme", undefined, err("theme"))}>
          {THEMES.map((v) => (
            <option key={v} value={v}>
              {themeLabel[v]}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="digitStyle" label={s("digits")} error={err("digitStyle")}>
        <SelectInput
          id="digitStyle"
          name="digitStyle"
          defaultValue={digitStyle}
          invalid={!!err("digitStyle")}
          aria-describedby={describedBy("digitStyle", undefined, err("digitStyle"))}
        >
          {DIGIT_STYLES.map((v) => (
            <option key={v} value={v}>
              {digitLabel[v]}
            </option>
          ))}
        </SelectInput>
      </Field>
      <div>
        <SubmitButton label={c("save")} />
      </div>
    </form>
  );
}

export function ProfileForm({ displayName }: { displayName: string | null }) {
  const a = useTranslations("auth");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(updateProfileAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <input type="hidden" name="locale_current" value={locale} />
      <FormFeedback state={state} />
      <Field id="displayName" label={a("displayName")} hint={c("optional")} error={err("displayName")}>
        <TextInput
          id="displayName"
          name="displayName"
          autoComplete="nickname"
          maxLength={80}
          defaultValue={state.values?.displayName ?? displayName ?? ""}
          invalid={!!err("displayName")}
          aria-describedby={describedBy("displayName", c("optional"), err("displayName"))}
        />
      </Field>
      <div>
        <SubmitButton label={c("save")} />
      </div>
    </form>
  );
}
