import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { requireUser } from "@/lib/auth/dal";
import { getPreferences, getProfile, getRecentActivity } from "@/features/settings/queries";
import { Card, EmptyState, PageHeader } from "@/components/ui/card";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("overview");
  return { title: t("title") };
}

const KNOWN_ACTIONS = new Set(["account.created", "profile.updated", "preferences.updated"]);

export default async function OverviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ notice?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireUser(locale);
  const { notice } = await searchParams;
  const [t, a, prefs, profile, activity, format] = await Promise.all([
    getTranslations("overview"),
    getTranslations("auth"),
    getPreferences(),
    getProfile(),
    getRecentActivity(8),
    getFormatter(),
  ]);

  return (
    <>
      <PageHeader
        title={t("title")}
        lead={profile?.displayName ? t("welcome", { name: profile.displayName }) : t("welcomeNoName")}
      />
      {notice === "confirmed" ? <Alert tone="success">{a("confirmedNotice")}</Alert> : null}
      {notice === "password-reset" ? <Alert tone="success">{a("resetDone")}</Alert> : null}

      {prefs && !prefs.onboardingCompletedAt ? (
        <Card title={t("onboardingTitle")} lead={t("onboardingBody")}>
          <div>
            <Link href="/app/onboarding" className={buttonClass("primary")}>
              {t("onboardingCta")}
            </Link>
          </div>
        </Card>
      ) : null}

      {prefs ? (
        <Card title={t("workspaceTitle")}>
          <dl className="grid gap-4 sm:grid-cols-3">
            <div>
              <dt className="text-sm text-muted">{t("currency")}</dt>
              <dd className="text-lg font-semibold" dir="ltr">
                {prefs.defaultCurrency}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-muted">{t("monthStart")}</dt>
              <dd className="tabular text-lg font-semibold">{prefs.monthStartDay}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted">{t("timezone")}</dt>
              <dd className="text-lg font-semibold" dir="ltr">
                {prefs.timezone}
              </dd>
            </div>
          </dl>
          <div>
            <Link href="/app/settings/preferences" className={buttonClass("secondary")}>
              {t("editPreferences")}
            </Link>
          </div>
        </Card>
      ) : null}

      <EmptyState title={t("emptyLedgerTitle")} body={t("emptyLedgerBody")} />

      <Card title={t("activityTitle")}>
        {activity.length === 0 ? (
          <p className="text-sm text-muted">{t("activityEmpty")}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {activity.map((entry) => (
              <li key={entry.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span>{KNOWN_ACTIONS.has(entry.action) ? t(`activity.${entry.action.replace(".", "_")}` as "activity.account_created") : entry.action}</span>
                <time className="tabular text-muted" dateTime={entry.occurredAt}>
                  {format.dateTime(new Date(entry.occurredAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                    timeZone: prefs?.timezone ?? "Africa/Cairo",
                  })}
                </time>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
