/**
 * Calendar dates as ISO strings ("2026-11-25"), the user's local date. All arithmetic is done
 * on UTC midnights, so no timezone or daylight-saving shift can move a date.
 */
export type IsoDate = string;
export type Period = { readonly from: IsoDate; readonly to: IsoDate };

const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

export class InvalidDateError extends Error {
  constructor(readonly value: string) {
    super(`Invalid date: ${value}`);
    this.name = "InvalidDateError";
  }
}

function toUtc(date: IsoDate): Date {
  const m = ISO.exec(date);
  if (!m) throw new InvalidDateError(date);
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) throw new InvalidDateError(date);
  return dt;
}

function fromUtc(dt: Date): IsoDate {
  return dt.toISOString().slice(0, 10);
}

export function isIsoDate(value: string): boolean {
  try {
    toUtc(value);
    return true;
  } catch {
    return false;
  }
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const dt = toUtc(date);
  dt.setUTCDate(dt.getUTCDate() + days);
  return fromUtc(dt);
}

/** Inclusive on both ends. */
export function inPeriod(date: IsoDate, period: Period): boolean {
  return date >= period.from && date <= period.to;
}

function ymd(date: IsoDate): [number, number, number] {
  const dt = toUtc(date);
  return [dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()];
}

function make(y: number, m: number, d: number): IsoDate {
  return fromUtc(new Date(Date.UTC(y, m - 1, d)));
}

/**
 * The financial month that contains `date`: from `startDay` to the day before `startDay`
 * in the next month. startDay is 1 to 28, so it exists in every month.
 */
export function financialMonthOf(date: IsoDate, startDay: number): Period {
  if (!Number.isInteger(startDay) || startDay < 1 || startDay > 28) throw new RangeError("startDay must be 1 to 28");
  const [y, m, d] = ymd(date);
  const [sy, sm] = d >= startDay ? [y, m] : m === 1 ? [y - 1, 12] : [y, m - 1];
  const from = make(sy, sm, startDay);
  const to = addDays(sm === 12 ? make(sy + 1, 1, startDay) : make(sy, sm + 1, startDay), -1);
  return { from, to };
}

export function previousFinancialMonth(period: Period, startDay: number): Period {
  return financialMonthOf(addDays(period.from, -1), startDay);
}

export function calendarYearOf(date: IsoDate): Period {
  const [y] = ymd(date);
  return { from: make(y, 1, 1), to: make(y, 12, 31) };
}

/** Today's date in an IANA timezone. `now` is injectable for tests. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}
