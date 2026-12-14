"use client";

import { useActionState, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field, SelectInput, TextInput, describedBy } from "@/components/ui/field";
import { SubmitButton } from "@/components/submit-button";
import { FormFeedback, useFieldError } from "@/components/form-feedback";
import { idleState } from "@/lib/forms";
import {
  createAccountAction,
  createCategoryAction,
  createTransactionAction,
  createTransferAction,
  renameCategoryAction,
  updateAccountAction,
  updateTransactionAction,
  updateTransferAction,
} from "./actions";
import { ACCOUNT_KINDS, ENTRY_KINDS, STATUSES } from "./schemas";

// Plain data passed from server components (bigint becomes a decimal string before crossing over).
export type AccountOption = { id: string; name: string; currency: string };
export type CategoryOption = { id: string; kind: "income" | "expense"; name: string };
export type AccountValues = { id: string; name: string; kind: string; opening: string; openingDate: string; currency: string };
export type TransactionValues = {
  id: string;
  kind: "income" | "expense" | "refund";
  status: "actual" | "planned";
  accountId: string;
  categoryId: string;
  amount: string;
  occurredOn: string;
  payee: string;
  note: string;
};
export type TransferValues = {
  id: string;
  fromAccountId: string;
  toAccountId: string;
  amount: string;
  inAmount: string;
  rate: string;
  rateSource: string;
  status: "actual" | "planned";
  occurredOn: string;
  note: string;
};

function Hidden({ name, value }: { name: string; value: string }) {
  return <input type="hidden" name={name} value={value} />;
}

function AmountInput({ id, label, hint, error, defaultValue }: { id: string; label: string; hint?: string; error?: string; defaultValue?: string }) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <TextInput
        id={id}
        name={id}
        inputMode="decimal"
        autoComplete="off"
        dir="ltr"
        className="tabular"
        required
        maxLength={24}
        defaultValue={defaultValue}
        invalid={!!error}
        aria-describedby={describedBy(id, hint, error)}
      />
    </Field>
  );
}

function DateInput({ id, label, error, defaultValue, hint }: { id: string; label: string; error?: string; defaultValue: string; hint?: string }) {
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <TextInput id={id} name={id} type="date" dir="ltr" required defaultValue={defaultValue} invalid={!!error} aria-describedby={describedBy(id, hint, error)} />
    </Field>
  );
}

function NoteInput({ error, defaultValue }: { error?: string; defaultValue?: string }) {
  const t = useTranslations("ledger.tx");
  return (
    <Field id="note" label={t("note")} hint={t("noteHint")} error={error}>
      <TextInput id="note" name="note" maxLength={500} autoComplete="off" defaultValue={defaultValue} invalid={!!error} aria-describedby={describedBy("note", t("noteHint"), error)} />
    </Field>
  );
}

function StatusField({ error, value, onChange }: { error?: string; value: string; onChange?: (v: "actual" | "planned") => void }) {
  const t = useTranslations("ledger.tx");
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? "status-error" : "status-hint"}>
      <legend className="text-sm font-medium text-ink">{t("status")}</legend>
      <div className="flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <label key={s} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line-strong px-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
            <input type="radio" name="status" value={s} defaultChecked={value === s} onChange={() => onChange?.(s)} className="size-4 accent-[var(--color-accent)]" />
            <span className="text-[15px]">{t(`statuses.${s}`)}</span>
          </label>
        ))}
      </div>
      {error ? (
        <p id="status-error" role="alert" className="text-[13px] font-medium text-critical">
          {error}
        </p>
      ) : (
        <p id="status-hint" className="text-[13px] text-muted">
          {t("statusHint")}
        </p>
      )}
    </fieldset>
  );
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------
export function AccountForm({ account, currency, today, after }: { account?: AccountValues; currency: string; today: string; after?: "onboarding" }) {
  const t = useTranslations("ledger.accounts");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(account ? updateAccountAction : createAccountAction, idleState);
  const err = useFieldError(state);
  const v = state.values;
  const accCurrency = account?.currency ?? currency;
  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <Hidden name="locale_current" value={locale} />
      {account ? <Hidden name="id" value={account.id} /> : null}
      {after ? <Hidden name="after" value={after} /> : null}
      <FormFeedback state={state} />
      <Field id="name" label={t("name")} error={err("name")}>
        <TextInput id="name" name="name" required maxLength={60} autoComplete="off" defaultValue={v?.name ?? account?.name} invalid={!!err("name")} aria-describedby={describedBy("name", undefined, err("name"))} />
      </Field>
      <Field id="kind" label={t("kind")} error={err("kind")}>
        <SelectInput id="kind" name="kind" defaultValue={v?.kind ?? account?.kind ?? "bank"} invalid={!!err("kind")} aria-describedby={describedBy("kind", undefined, err("kind"))}>
          {ACCOUNT_KINDS.map((k) => (
            <option key={k} value={k}>
              {t(`kinds.${k}`)}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="currency" label={t("currency")} hint={t("currencyHint")}>
        <TextInput id="currency" value={accCurrency} readOnly dir="ltr" aria-describedby="currency-hint" className="bg-ground" />
      </Field>
      <AmountInput id="openingBalance" label={t("opening")} hint={t("openingHint")} error={err("openingBalance")} defaultValue={v?.openingBalance ?? account?.opening ?? "0"} />
      <DateInput id="openingDate" label={t("openingDate")} error={err("openingDate")} defaultValue={v?.openingDate ?? account?.openingDate ?? today} />
      <div>
        <SubmitButton label={account ? c("save") : t("add")} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Income, expense, refund
// ---------------------------------------------------------------------------
export function TransactionForm({
  tx,
  accounts,
  categories,
  today,
  defaults,
}: {
  tx?: TransactionValues;
  accounts: AccountOption[];
  categories: CategoryOption[];
  today: string;
  defaults?: Partial<Pick<TransactionValues, "kind" | "accountId" | "status">>;
}) {
  const t = useTranslations("ledger.tx");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(tx ? updateTransactionAction : createTransactionAction, idleState);
  const err = useFieldError(state);
  const v = state.values;
  const initialKind = (v?.kind ?? tx?.kind ?? defaults?.kind ?? "expense") as TransactionValues["kind"];
  const [kind, setKind] = useState<TransactionValues["kind"]>(initialKind);
  const catKind = kind === "income" ? "income" : "expense";
  const options = categories.filter((cat) => cat.kind === catKind);
  const accountId = v?.accountId ?? tx?.accountId ?? defaults?.accountId ?? accounts[0]?.id ?? "";
  const currency = accounts.find((a) => a.id === accountId)?.currency ?? accounts[0]?.currency ?? "EGP";
  // Remount after a successful "save and add another" so the amount and note clear.
  const formKey = state.status === "success" && !tx ? (state.values?._n ?? "done") : "form";

  return (
    <form key={formKey} action={action} noValidate className="flex flex-col gap-5">
      <Hidden name="locale_current" value={locale} />
      {tx ? <Hidden name="id" value={tx.id} /> : null}
      <FormFeedback state={state} />
      {tx ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-ink">{t("kind")}</span>
          <span className="text-[15px]">{t(`kinds.${tx.kind}`)}</span>
          <Hidden name="kind" value={tx.kind} />
        </div>
      ) : (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-ink">{t("kind")}</legend>
          <div className="flex flex-wrap gap-2">
            {ENTRY_KINDS.map((k) => (
              <label key={k} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-control border border-line-strong px-3 has-[:checked]:border-accent has-[:checked]:bg-accent-soft">
                <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} className="size-4 accent-[var(--color-accent)]" />
                <span className="text-[15px]">{t(`kinds.${k}`)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <AmountInput id="amount" label={t("amount")} hint={t("amountHint", { currency })} error={err("amount")} defaultValue={state.status === "success" ? "" : (v?.amount ?? tx?.amount)} />
      <Field id="accountId" label={t("account")} error={err("accountId")}>
        <SelectInput id="accountId" name="accountId" defaultValue={accountId} invalid={!!err("accountId")} aria-describedby={describedBy("accountId", undefined, err("accountId"))}>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectInput>
      </Field>
      <Field id="categoryId" label={t("category")} error={err("categoryId")}>
        <SelectInput
          key={catKind}
          id="categoryId"
          name="categoryId"
          defaultValue={options.some((o) => o.id === (v?.categoryId ?? tx?.categoryId)) ? (v?.categoryId ?? tx?.categoryId) : options[0]?.id}
          invalid={!!err("categoryId")}
          aria-describedby={describedBy("categoryId", undefined, err("categoryId"))}
        >
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </SelectInput>
      </Field>
      <DateInput id="occurredOn" label={t("date")} error={err("occurredOn")} defaultValue={v?.occurredOn ?? tx?.occurredOn ?? today} />
      <StatusField error={err("status")} value={v?.status ?? tx?.status ?? defaults?.status ?? "actual"} />
      <Field id="payee" label={t("payee")} hint={t("payeeHint")} error={err("payee")}>
        <TextInput
          id="payee"
          name="payee"
          maxLength={120}
          autoComplete="off"
          defaultValue={state.status === "success" ? "" : (v?.payee ?? tx?.payee)}
          invalid={!!err("payee")}
          aria-describedby={describedBy("payee", t("payeeHint"), err("payee"))}
        />
      </Field>
      <NoteInput error={err("note")} defaultValue={state.status === "success" ? "" : (v?.note ?? tx?.note)} />
      <div className="flex flex-wrap gap-3">
        <SubmitButton label={tx ? c("save") : t("add")} />
        {!tx ? (
          <button type="submit" name="again" value="1" className="inline-flex min-h-11 items-center rounded-control border border-line-strong px-4 text-[15px] font-semibold hover:bg-ground">
            {t("addAnother")}
          </button>
        ) : null}
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------
export function TransferForm({ transfer, accounts, today, defaultTo }: { transfer?: TransferValues; accounts: AccountOption[]; today: string; defaultTo?: string }) {
  const t = useTranslations("ledger.transfers");
  const tx = useTranslations("ledger.tx");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(transfer ? updateTransferAction : createTransferAction, idleState);
  const err = useFieldError(state);
  const v = state.values;
  const [from, setFrom] = useState(v?.fromAccountId ?? transfer?.fromAccountId ?? accounts.find((a) => a.id !== defaultTo)?.id ?? "");
  const [to, setTo] = useState(v?.toAccountId ?? transfer?.toAccountId ?? defaultTo ?? accounts.find((a) => a.id !== from)?.id ?? "");
  const fromCur = accounts.find((a) => a.id === from)?.currency ?? "EGP";
  const toCur = accounts.find((a) => a.id === to)?.currency ?? fromCur;
  const exchange = fromCur !== toCur;
  const nameOf = (id: string) => accounts.find((a) => a.id === id)?.name ?? "";

  return (
    <form action={action} noValidate className="flex flex-col gap-5">
      <Hidden name="locale_current" value={locale} />
      {transfer ? <Hidden name="id" value={transfer.id} /> : null}
      <FormFeedback state={state} />
      {transfer ? (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-sm text-muted">{t("from")}</dt>
            <dd className="text-[15px] font-semibold">{nameOf(transfer.fromAccountId)}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted">{t("to")}</dt>
            <dd className="text-[15px] font-semibold">{nameOf(transfer.toAccountId)}</dd>
          </div>
        </dl>
      ) : (
        <>
          <Field id="fromAccountId" label={t("from")} error={err("fromAccountId")}>
            <SelectInput id="fromAccountId" name="fromAccountId" value={from} onChange={(e) => setFrom(e.target.value)} invalid={!!err("fromAccountId")} aria-describedby={describedBy("fromAccountId", undefined, err("fromAccountId"))}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field id="toAccountId" label={t("to")} error={err("toAccountId")}>
            <SelectInput id="toAccountId" name="toAccountId" value={to} onChange={(e) => setTo(e.target.value)} invalid={!!err("toAccountId")} aria-describedby={describedBy("toAccountId", undefined, err("toAccountId"))}>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </SelectInput>
          </Field>
        </>
      )}
      <AmountInput id="amount" label={t("amount")} hint={tx("amountHint", { currency: fromCur })} error={err("amount")} defaultValue={v?.amount ?? transfer?.amount} />
      {exchange ? (
        <>
          <AmountInput id="inAmount" label={t("inAmount")} hint={tx("amountHint", { currency: toCur })} error={err("inAmount")} defaultValue={v?.inAmount ?? transfer?.inAmount} />
          <Field id="rate" label={t("rate")} error={err("rate")}>
            <TextInput id="rate" name="rate" inputMode="decimal" dir="ltr" required defaultValue={v?.rate ?? transfer?.rate} invalid={!!err("rate")} aria-describedby={describedBy("rate", undefined, err("rate"))} />
          </Field>
          <Field id="rateSource" label={t("rateSource")}>
            <TextInput id="rateSource" name="rateSource" maxLength={120} defaultValue={v?.rateSource ?? transfer?.rateSource} />
          </Field>
        </>
      ) : null}
      <DateInput id="occurredOn" label={tx("date")} error={err("occurredOn")} defaultValue={v?.occurredOn ?? transfer?.occurredOn ?? today} />
      <StatusField error={err("status")} value={v?.status ?? transfer?.status ?? "actual"} />
      <NoteInput error={err("note")} defaultValue={v?.note ?? transfer?.note} />
      <div>
        <SubmitButton label={transfer ? c("save") : tx("addTransfer")} />
      </div>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Categories
// ---------------------------------------------------------------------------
export function CategoryAddForm({ kind }: { kind: "income" | "expense" }) {
  const t = useTranslations("ledger.categories");
  const locale = useLocale();
  const [state, action] = useActionState(createCategoryAction, idleState);
  const err = useFieldError(state);
  const id = `new-${kind}`;
  return (
    <form key={state.status === "success" ? (state.values?._n ?? "done") : "f"} action={action} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-end">
      <Hidden name="locale_current" value={locale} />
      <Hidden name="kind" value={kind} />
      <div className="flex-1">
        <Field id={id} label={t("newName")} error={err("name")}>
          <TextInput id={id} name="name" required maxLength={60} autoComplete="off" invalid={!!err("name")} aria-describedby={describedBy(id, undefined, err("name"))} />
        </Field>
      </div>
      <SubmitButton label={t("add")} variant="secondary" />
      <div className="sm:hidden">
        <FormFeedback state={state} />
      </div>
      <div className="hidden sm:block sm:basis-full">
        <FormFeedback state={state} />
      </div>
    </form>
  );
}

export function CategoryRenameForm({ id, name }: { id: string; name: string }) {
  const t = useTranslations("ledger.categories");
  const c = useTranslations("common");
  const locale = useLocale();
  const [state, action] = useActionState(renameCategoryAction, idleState);
  const err = useFieldError(state);
  const inputId = `cat-${id}`;
  return (
    <form action={action} noValidate className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-start">
      <Hidden name="locale_current" value={locale} />
      <Hidden name="id" value={id} />
      <div className="flex-1">
        <label htmlFor={inputId} className="sr-only">
          {t("name")}
        </label>
        <TextInput id={inputId} name="name" required maxLength={60} defaultValue={state.values?.name ?? name} invalid={!!err("name")} aria-describedby={err("name") ? `${inputId}-error` : undefined} />
        {err("name") ? (
          <p id={`${inputId}-error`} role="alert" className="mt-1 text-[13px] font-medium text-critical">
            {err("name")}
          </p>
        ) : null}
        {state.status === "success" ? (
          <p role="status" className="mt-1 text-[13px] text-positive">
            {c("saved")}
          </p>
        ) : null}
      </div>
      <SubmitButton label={t("rename")} variant="secondary" />
    </form>
  );
}
