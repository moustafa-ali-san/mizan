import { getTranslations, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { isLocale } from "@/i18n/routing";
import { Link } from "@/i18n/navigation";
import { buttonClass } from "@/components/ui/button";
import { LocaleSwitch } from "@/components/locale-switch";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const c = await getTranslations("common");
  const points = [
    { title: t("pointPrivateTitle"), body: t("pointPrivate") },
    { title: t("pointTraceTitle"), body: t("pointTrace") },
    { title: t("pointActualTitle"), body: t("pointActual") },
  ];
  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-5 py-6 sm:px-8">
      <header className="flex items-center justify-between">
        <span className="text-xl font-bold">{c("appName")}</span>
        <LocaleSwitch />
      </header>
      <main id="main" className="flex flex-1 flex-col justify-center gap-10 py-12">
        <div className="flex max-w-2xl flex-col gap-4">
          <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t("title")}</h1>
          <p className="text-lg text-muted">{t("lead")}</p>
          <div className="flex flex-wrap gap-3">
            <Link href="/sign-up" className={buttonClass("primary")}>
              {t("signUp")}
            </Link>
            <Link href="/sign-in" className={buttonClass("secondary")}>
              {t("signIn")}
            </Link>
          </div>
        </div>
        <ul className="grid gap-4 sm:grid-cols-3">
          {points.map((p) => (
            <li key={p.title} className="rounded-card border border-line bg-surface p-5">
              <p className="font-semibold">{p.title}</p>
              <p className="mt-1 text-sm text-muted">{p.body}</p>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
