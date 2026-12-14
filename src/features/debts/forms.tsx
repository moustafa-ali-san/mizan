"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field, SelectInput, TextInput, describedBy } from "@/components/ui/field";
import { SubmitButton } from "@/components/submit-button";
import { FormFeedback, useFieldError } from "@/components/form-feedback";
import { idleState } from "@/lib/forms";
import { createDebtAction, recordPaymentAction, savePlanAction, updateDebtAction } from "./actions";
import { DEBT_KINDS, MIN_KINDS, RATE_TYPES, SUPPORTED } from "./schemas";

// Plain strings only cross from server to client (bigint is turned into decimal text first).
export type DebtValues = {
  id?: string;
  name: string;
  kind: string;
  balance: string;
  asOf: string;
  rateType: string;
  ratePercent: string;
  promoRatePercent: string;
  promoUntil: string;
  minKind: string;
  minFixed: string;
  minAssumed: boolean;
  minPercent: string;
  minFloor: string;
  dueDay: string;
  monthlyFee: string;
  flatPrincipal: string;
  flatTerm: string;
  flatRemaining: string;
  linkedAccountId: string;
};
export type CardAccount = { id: string; name: string };

function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

function Text({ id, name, label, hint, error, defaultValue, numeric, type = "text" }: { id: string; name?: string; label: string; hint?: string; error?: string; defaultValue?: string; numeric?: boolean; type?: string }) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <TextInput
        id={id}
        name={name ?? id}
        type={type}
        inputMode={numeric ? "decimal" : undefined}
        dir={numeric || type === "date" ? "ltr" : undefined}
        className={numeric ? "tabular" : ""}
        autoComplete="off"
        maxLength={type === "date" ? undefined : 60}
        defaultValue={defaultValue}
        invalid={!!error}
        aria-describedby={describedBy(id, hint, error)}
      />
    </Field>
  );
}

export function DebtForm({ debt, cards, today, currency }: { debt?: DebtValues; cards: CardAccount[]; today: string; currency: string }) {
  const t = useTranslations("debts");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(debt?.id ? updateDebtAction : createDebtAction, idleState);
  const err = useFieldError(state);
  const v = (state.values ?? debt ?? {}) as Partial<Record<keyof DebtValues, string>>;
  const [rateType, setRateType] = useState(v.rateType ?? "apr_monthly");
  const [minKind, setMinKind] = useState(v.minKind ?? "fixed");
  const [linked, setLinked] = useState(v.linkedAccountId ?? "");
  const flat = rateType === "flat";
  const supported = SUPPORTED.has(rateType);
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <Hidden name="locale_current" value={locale} />
      {debt?.id ? <Hidden name="id" value={debt.id} /> : null}
      <FormFeedback state={state} />
      <Text id="name" label={t("fields.name")} hint={t("fields.nameHint")} error={err("name")} defaultValue={v.name} />
      <Field id="kind" label={t("fields.kind")} error={err("kind")}>
        <SelectInput id="kind" name="kind" defaultValue={v.kind ?? "loan"} invalid={!!err("kind")}>
          {DEBT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kinds.${k}`)}
            </option>
          ))}
        </SelectInput>
      </Field>

      <fieldset className="flex flex-col gap-4 rounded-card border border-line p-4">
        <legend className="px-1 text-sm font-semibold">{t("fields.rateGroup")}</legend>
        <Field id="rateType" label={t("fields.rateType")} hint={t(`rateHints.${rateType}`)} error={err("rateType")}>
          <SelectInput id="rateType" name="rateType" value={rateType} onChange={(e) => setRateType(e.target.value)} aria-describedby="rateType-hint">
            {RATE_TYPES.map((r) => (
              <option key={r} value={r}>
                {t(`rateTypes.${r}`)}
              </option>
            ))}
          </SelectInput>
        </Field>
        {!supported ? (
          <p role="note" className="rounded-control border border-warning bg-warning-soft p-3 text-sm">
            {t("unsupportedNote")}
          </p>
        ) : null}
        {rateType !== "zero" && rateType !== "unknown" ? <Text id="ratePercent" label={t("fields.ratePercent")} hint={t("fields.ratePercentHint")} error={err("ratePercent")} defaultValue={v.ratePercent} numeric /> : <Hidden name="ratePercent" value="" />}
        {!flat ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Text id="promoRatePercent" label={t("fields.promoRate")} hint={t("fields.promoHint")} error={err("promoRatePercent")} defaultValue={v.promoRatePercent} numeric />
            <Text id="promoUntil" label={t("fields.promoUntil")} error={err("promoUntil")} defaultValue={v.promoUntil} type="date" />
          </div>
        ) : (
          <>
            <Hidden name="promoRatePercent" value="" />
            <Hidden name="promoUntil" value="" />
          </>
        )}
      </fieldset>

      {flat ? (
        <fieldset className="flex flex-col gap-4 rounded-card border border-line p-4">
          <legend className="px-1 text-sm font-semibold">{t("fields.flatGroup")}</legend>
          <Text id="flatPrincipal" label={t("fields.flatPrincipal")} hint={t("amountHint", { currency })} error={err("flatPrincipal")} defaultValue={v.flatPrincipal} numeric />
          <div className="grid gap-4 sm:grid-cols-2">
            <Text id="flatTerm" label={t("fields.flatTerm")} error={err("flatTerm")} defaultValue={v.flatTerm} numeric />
            <Text id="flatRemaining" label={t("fields.flatRemaining")} error={err("flatRemaining")} defaultValue={v.flatRemaining} numeric />
          </div>
          <Hidden name="balance" value="0" />
          <Hidden name="minKind" value="unknown" />
          <Hidden name="minFixed" value="" />
          <Hidden name="minPercent" value="" />
          <Hidden name="minFloor" value="" />
          <Hidden name="linkedAccountId" value="" />
        </fieldset>
      ) : (
        <>
          <fieldset className="flex flex-col gap-4 rounded-card border border-line p-4">
            <legend className="px-1 text-sm font-semibold">{t("fields.balanceGroup")}</legend>
            {cards.length > 0 ? (
              <Field id="linkedAccountId" label={t("fields.linked")} hint={t("fields.linkedHint")} error={err("linkedAccountId")}>
                <SelectInput id="linkedAccountId" name="linkedAccountId" value={linked} onChange={(e) => setLinked(e.target.value)} aria-describedby="linkedAccountId-hint">
                  <option value="">{t("fields.notLinked")}</option>
                  {cards.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            ) : (
              <Hidden name="linkedAccountId" value="" />
            )}
            {linked ? (
              <Hidden name="balance" value="0" />
            ) : (
              <Text id="balance" label={t("fields.balance")} hint={t("amountHint", { currency })} error={err("balance")} defaultValue={v.balance} numeric />
            )}
          </fieldset>
          <fieldset className="flex flex-col gap-4 rounded-card border border-line p-4">
            <legend className="px-1 text-sm font-semibold">{t("fields.minGroup")}</legend>
            <Field id="minKind" label={t("fields.minKind")} error={err("minKind")}>
              <SelectInput id="minKind" name="minKind" value={minKind} onChange={(e) => setMinKind(e.target.value)}>
                {MIN_KINDS.map((m) => (
                  <option key={m} value={m}>
                    {t(`minKinds.${m}`)}
                  </option>
                ))}
              </SelectInput>
            </Field>
            {minKind === "fixed" ? (
              <>
                <Text id="minFixed" label={t("fields.minFixed")} hint={t("amountHint", { currency })} error={err("minFixed")} defaultValue={v.minFixed} numeric />
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name="minAssumed" defaultChecked={v.minAssumed === "on" || (debt?.minAssumed ?? false)} className="mt-0.5 size-4 accent-[var(--color-accent)]" />
                  <span>{t("fields.minAssumed")}</span>
                </label>
              </>
            ) : (
              <Hidden name="minFixed" value="" />
            )}
            {minKind === "percent" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Text id="minPercent" label={t("fields.minPercent")} error={err("minPercent")} defaultValue={v.minPercent} numeric />
                <Text id="minFloor" label={t("fields.minFloor")} hint={t("amountHint", { currency })} error={err("minFloor")} defaultValue={v.minFloor} numeric />
              </div>
            ) : (
              <>
                <Hidden name="minPercent" value="" />
                <Hidden name="minFloor" value="" />
              </>
            )}
            {minKind === "unknown" ? <p className="text-sm text-muted">{t("minUnknownNote")}</p> : null}
          </fieldset>
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <Text id="asOf" label={t("fields.asOf")} hint={t("fields.asOfHint")} error={err("asOf")} defaultValue={v.asOf ?? today} type="date" />
        <Text id="dueDay" label={t("fields.dueDay")} hint={t("fields.dueDayHint")} error={err("dueDay")} defaultValue={v.dueDay} numeric />
        <Text id="monthlyFee" label={t("fields.monthlyFee")} hint={t("amountHint", { currency })} error={err("monthlyFee")} defaultValue={v.monthlyFee} numeric />
      </div>
      <div>
        <SubmitButton label={debt?.id ? c("save") : t("add")} />
      </div>
    </form>
  );
}

export function PaymentForm({ debtId, accounts, today, suggestedBalance, isFlat, currency }: { debtId: string; accounts: CardAccount[]; today: string; suggestedBalance: string; isFlat: boolean; currency: string }) {
  const t = useTranslations("debts");
  const tx = useTranslations("ledger.tx");
  const locale = useLocale();
  const [state, action] = useActionState(recordPaymentAction, idleState);
  const err = useFieldError(state);
  const v = state.values;
  return (
    <form action={action} noValidate className="flex flex-col gap-4">
      <Hidden name="locale_current" value={locale} />
      <Hidden name="debtId" value={debtId} />
      <FormFeedback state={state} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Text id="amount" label={tx("amount")} hint={t("amountHint", { currency })} error={err("amount")} defaultValue={v?.amount} numeric />
        <Text id="occurredOn" label={tx("date")} error={err("occurredOn")} defaultValue={v?.occurredOn ?? today} type="date" />
      </div>
      <Field id="accountId" label={t("payFrom")} error={err("accountId")}>
        <SelectInput id="accountId" name="accountId" defaultValue={v?.accountId} invalid={!!err("accountId")}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectInput>
      </Field>
      {isFlat ? (
        <>
          <Hidden name="newBalance" value="0" />
          <p className="text-sm text-muted">{t("flatPaymentNote")}</p>
        </>
      ) : (
        <Text id="newBalance" label={t("newBalance")} hint={t("newBalanceHint")} error={err("newBalance")} defaultValue={v?.newBalance ?? suggestedBalance} numeric />
      )}
      <Text id="note" label={tx("note")} hint={tx("noteHint")} error={err("note")} defaultValue={v?.note} />
      <div>
        <SubmitButton label={t("recordPayment")} />
      </div>
    </form>
  );
}

export function SavePlanForm({ strategy, budget, threshold }: { strategy: string; budget: string; threshold: string }) {
  const t = useTranslations("debts.plan");
  const locale = useLocale();
  const [state, action] = useActionState(savePlanAction, idleState);
  const err = useFieldError(state);
  return (
    <form action={action} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Hidden name="locale_current" value={locale} />
      <Hidden name="strategy" value={strategy} />
      <Hidden name="budget" value={budget} />
      <Hidden name="threshold" value={threshold} />
      <div className="flex-1">
        <FormFeedback state={state} />
        <Text id={`plan-name-${strategy}`} name="name" label={t("name")} error={err("name") ?? err("budget") ?? err("threshold")} defaultValue={t(`defaultName.${strategy}`)} />
      </div>
      <SubmitButton label={t("save")} variant="secondary" />
    </form>
  );
}
