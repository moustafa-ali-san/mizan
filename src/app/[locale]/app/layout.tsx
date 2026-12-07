import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { isLocale } from "@/i18n/routing";
import { requireUser } from "@/lib/auth/dal";
import { getPreferences } from "@/features/settings/queries";
import { AppNav } from "@/components/shell/app-nav";
import { LocaleSwitch } from "@/components/locale-switch";
import { SyncSavedTheme } from "@/components/theme-provider";
import { signOutAction } from "@/features/auth/actions";

export default async function AppLayout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  await requireUser(locale);
  const prefs = await getPreferences();
  const c = await getTranslations("common");

  return (
    <div className="flex min-h-dvh flex-col md:flex-row">
      {prefs ? <SyncSavedTheme theme={prefs.theme} /> : null}
      <aside className="flex flex-col gap-4 border-b border-line bg-surface p-4 md:w-60 md:shrink-0 md:border-b-0 md:border-e md:p-5">
        <div className="flex items-center justify-between">
          <span className="text-xl font-bold">{c("appName")}</span>
          <div className="md:hidden">
            <LocaleSwitch />
          </div>
        </div>
        <AppNav />
        <div className="mt-auto hidden flex-col gap-1 md:flex">
          <LocaleSwitch />
          <form action={signOutAction}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="flex min-h-11 w-full items-center rounded-control px-3 text-start text-[15px] text-ink hover:bg-ground">
              {c("signOut")}
            </button>
          </form>
        </div>
      </aside>
      <main id="main" className="flex min-w-0 flex-1 flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
        <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">{children}</div>
        <form action={signOutAction} className="md:hidden">
          <input type="hidden" name="locale" value={locale} />
          <button type="submit" className="min-h-11 text-[15px] text-muted underline">
            {c("signOut")}
          </button>
        </form>
      </main>
    </div>
  );
}
