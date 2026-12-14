"""
Independent reference implementation of the MIZAN debt schedule (debt-1.0.0), written from the
formula document (docs/adr/0003) rather than from the TypeScript code. Uses Python's decimal module.

Usage: python3 -I scripts/debt-reference/reference.py <cases.json> > expected.json
Every amount is an integer count of minor units, serialised as a string.
"""
import calendar
import json
import sys
from datetime import date
from decimal import ROUND_HALF_UP, Decimal, getcontext

getcontext().prec = 40
MAX_MONTHS = 600
UNSUPPORTED = {"daily", "average_daily", "variable", "balloon", "unknown"}


def q0(x):
    return int(Decimal(x).quantize(Decimal(1), rounding=ROUND_HALF_UP))


def q10(x):
    return Decimal(x).quantize(Decimal("1e-10"), rounding=ROUND_HALF_UP)


def due(as_of, due_day, n):
    y, m, d = map(int, as_of.split("-"))
    first = 0 if min(due_day, calendar.monthrange(y, m)[1]) > d else 1
    idx = (m - 1) + first + (n - 1)
    yy, mm = y + idx // 12, idx % 12 + 1
    return date(yy, mm, min(due_day, calendar.monthrange(yy, mm)[1])).isoformat()


def monthly(rate_type, pct):
    p = Decimal(pct) / 100
    if rate_type == "apr_monthly":
        return q10(p / 12)
    if rate_type == "monthly":
        return q10(p)
    if rate_type == "ear":
        return q10((1 + p) ** (Decimal(1) / 12) - 1)
    if rate_type == "zero":
        return Decimal(0)
    raise ValueError(rate_type)


def ear(r):
    return q10((1 + r) ** 12 - 1)


def irr(P, A, n):
    if A * n <= P:
        return Decimal(0)
    lo, hi = Decimal(0), Decimal(1)
    for _ in range(200):
        mid = (lo + hi) / 2
        pv = A * (1 - (1 + mid) ** (-n)) / mid
        if pv > P:
            lo = mid
        else:
            hi = mid
    return q10((lo + hi) / 2)


def flat_terms(P, pct, n):
    ti = q0(Decimal(P) * Decimal(pct) / 100 * n / 12)
    total = P + ti
    inst = q0(Decimal(total) / n)
    each = q0(Decimal(ti) / n)
    return dict(inst=inst, final=total - inst * (n - 1), each=each, final_i=ti - each * (n - 1), r=irr(Decimal(P), Decimal(inst), n))


class Debt:
    pass


def prepare(plan, warnings, excluded):
    out = []
    for d in plan["debts"]:
        if d["currency"] != plan["currency"]:
            warnings.append({"code": "currency_mismatch", "debtId": d["id"]})
            excluded.append(d["id"])
            continue
        rt = d["rateType"]
        if rt in UNSUPPORTED:
            warnings.append({"code": "insufficient_information", "debtId": d["id"], "missing": ["rate_type"]} if rt == "unknown" else {"code": "unsupported_terms", "debtId": d["id"], "term": rt})
            excluded.append(d["id"])
            continue
        missing = []
        try:
            if Decimal(d["ratePercent"]) < 0:
                missing.append("rate")
        except Exception:
            missing.append("rate")
        if not (1 <= d["dueDay"] <= 31):
            missing.append("due_day")
        mn = d["minimum"]
        if rt == "flat":
            f = d.get("flat")
            if not f or int(f["principalMinor"]) <= 0 or f["termMonths"] < 1 or not (0 <= f["remainingInstalments"] <= f["termMonths"]):
                missing.append("flat_terms")
        else:
            if int(d["balanceMinor"]) < 0:
                missing.append("balance")
            if mn["kind"] == "unknown" or (mn["kind"] == "fixed" and int(mn["amountMinor"]) <= 0):
                missing.append("minimum_payment")
            if mn["kind"] == "percent" and not (0 < Decimal(mn["percent"]) <= 100 and int(mn["floorMinor"]) >= 0):
                missing.append("minimum_payment")
        if d.get("promo") and rt == "flat":
            missing.append("promo")
        if missing:
            warnings.append({"code": "insufficient_information", "debtId": d["id"], "missing": missing})
            excluded.append(d["id"])
            continue
        if mn["kind"] == "fixed" and mn.get("assumed") and rt != "flat":
            warnings.append({"code": "assumed_minimum", "debtId": d["id"]})
        s = Debt()
        s.d = d
        s.paid = s.interest = s.fees = 0
        s.payoff_month = s.payoff_date = None
        s.neg = False
        if rt == "flat":
            f = d["flat"]
            t = flat_terms(int(f["principalMinor"]), d["ratePercent"], f["termMonths"])
            paid_count = f["termMonths"] - f["remainingInstalments"]
            rem = 0 if f["remainingInstalments"] == 0 else int(f["principalMinor"]) - (t["inst"] - t["each"]) * paid_count
            s.flat = t
            s.remaining = f["remainingInstalments"]
            s.balance = rem
            s.base = t["r"]
            s.promo = None
        else:
            s.flat = None
            s.remaining = 0
            s.balance = int(d["balanceMinor"])
            s.base = monthly(rt, d["ratePercent"])
            s.promo = monthly(rt, d["promo"]["ratePercent"]) if d.get("promo") else None
        s.ear = ear(s.base)
        s.start = s.balance
        if s.balance == 0:
            s.payoff_month = 0
        out.append(s)
    return out


def key_name(s):
    return (s.d["name"].lower(), s.d["name"], s.d["id"])


def order(states, strategy, threshold):
    open_ = [s for s in states if s.flat is None and s.balance > 0]
    snow = lambda s: (s.balance, -s.ear, key_name(s))
    aval = lambda s: (-s.ear, s.balance, key_name(s))
    if strategy == "snowball":
        return sorted(open_, key=snow)
    if strategy == "avalanche":
        return sorted(open_, key=aval)
    return sorted([s for s in open_ if s.balance <= threshold], key=snow) + sorted([s for s in open_ if s.balance > threshold], key=aval)


def simulate(plan):
    warnings, excluded = [], []
    states = prepare(plan, warnings, excluded)
    budget = int(plan["monthlyBudgetMinor"])
    threshold = int(plan.get("hybridThresholdMinor", "0"))
    rows, payoff_order = [], []
    unallocated = 0
    for s in states:
        if s.flat and budget > 0:
            warnings.append({"code": "flat_no_extra", "debtId": s.d["id"]})
    for s in states:
        if s.d.get("promo") and s.balance > 0:
            warnings.append({"code": "promo_ends", "debtId": s.d["id"], "date": s.d["promo"]["until"]})

    def result(feasible, months):
        done = all(s.balance == 0 and (s.flat is None or s.remaining == 0) for s in states)
        dates = sorted(s.payoff_date for s in states if s.payoff_date)
        w = list(warnings) + ([{"code": "unallocated_budget", "amountMinor": str(unallocated)}] if unallocated > 0 else [])
        return {
            "feasible": feasible,
            "months": months,
            "payoffDate": dates[-1] if feasible and done and dates else None,
            "totalInterestMinor": str(sum(s.interest for s in states)),
            "totalFeesMinor": str(sum(s.fees for s in states)),
            "totalPaidMinor": str(sum(s.paid for s in states)),
            "payoffOrder": payoff_order,
            "debts": [{"debtId": s.d["id"], "payoffMonth": s.payoff_month, "payoffDate": s.payoff_date, "interestMinor": str(s.interest), "feesMinor": str(s.fees), "paidMinor": str(s.paid), "startingBalanceMinor": str(s.start), "effectiveAnnualRate": f"{s.ear:.10f}"} for s in states],
            "rows": rows,
            "warnings": w,
            "excluded": excluded,
        }

    for month in range(1, MAX_MONTHS + 1):
        active = [s for s in states if s.balance > 0 or (s.flat and s.remaining > 0)]
        if not active:
            return result(True, month - 1)
        work = []
        for s in active:
            dt = due(s.d["asOf"], s.d["dueDay"], month)
            fees = int(s.d["monthlyFeeMinor"])
            if s.flat:
                last = s.remaining == 1
                interest = s.flat["final_i"] if last else s.flat["each"]
                rate = s.flat["r"]
                minimum = (s.flat["final"] if last else s.flat["inst"]) + fees
            else:
                promo = s.d.get("promo")
                rate = s.promo if (promo and dt <= promo["until"]) else s.base
                interest = q0(Decimal(s.balance) * rate)
                owed_now = s.balance + interest + fees
                mn = s.d["minimum"]
                if mn["kind"] == "fixed":
                    minimum = int(mn["amountMinor"])
                else:
                    minimum = max(q0(Decimal(owed_now) * Decimal(mn["percent"]) / 100), int(mn["floorMinor"]))
                minimum = min(minimum, owed_now)
            work.append(dict(s=s, date=dt, rate=rate, interest=interest, fees=fees, minimum=minimum, owed=s.balance + interest + fees, extra=0))
        mins = sum(w["minimum"] for w in work)
        if mins > budget:
            warnings.append({"code": "budget_below_minimums", "shortfallMinor": str(mins - budget), "minimumsMinor": str(mins)})
            rows.clear()
            return result(False, 0)
        extra = budget - mins
        for t in order([w["s"] for w in work], plan["strategy"], threshold):
            if extra <= 0:
                break
            w = next(x for x in work if x["s"] is t)
            give = min(w["owed"] - w["minimum"], extra)
            w["extra"] = give
            extra -= give
        unallocated += extra
        for w in work:
            s = w["s"]
            pay = w["minimum"] + w["extra"]
            opening = s.balance
            closing = opening + w["interest"] + w["fees"] - pay
            if pay < w["interest"] + w["fees"] and not s.neg:
                warnings.append({"code": "negative_amortization", "debtId": s.d["id"], "month": month})
                s.neg = True
            s.balance = max(closing, 0)
            s.paid += pay
            s.interest += w["interest"]
            s.fees += w["fees"]
            if s.flat:
                s.remaining -= 1
            finished = s.balance == 0 and (s.flat is None or s.remaining == 0)
            if finished and s.payoff_month is None:
                s.payoff_month, s.payoff_date = month, w["date"]
                payoff_order.append(s.d["id"])
            rows.append({"month": month, "debtId": s.d["id"], "date": w["date"], "openingMinor": str(opening), "interestMinor": str(w["interest"]), "feesMinor": str(w["fees"]), "minimumMinor": str(w["minimum"]), "extraMinor": str(w["extra"]), "paymentMinor": str(pay), "principalMinor": str(pay - w["interest"] - w["fees"]), "closingMinor": str(s.balance), "reason": "payoff" if finished else ("target" if w["extra"] > 0 else "minimum"), "monthlyRate": f"{w['rate']:.10f}"})
    warnings.append({"code": "not_paid_off", "months": MAX_MONTHS})
    return result(True, MAX_MONTHS)


if __name__ == "__main__":
    cases = json.load(open(sys.argv[1], encoding="utf-8"))
    out = {c["name"]: simulate(c["plan"]) for c in cases}
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1, sort_keys=True)
    sys.stdout.write("\n")
