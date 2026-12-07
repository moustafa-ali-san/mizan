import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { LocaleSwitch } from "@/components/locale-switch";

export default async function AuthLayout({ children }: { children: ReactNode }) {
  const c = await getTranslations("common");
  return (
    <div className="flex min-h-dvh flex-col px-5 py-6 sm:px-8">
      <header className="mx-auto flex w-full max-w-md items-center justify-between">
        <Link href="/" className="text-xl font-bold text-ink">
          {c("appName")}
        </Link>
        <LocaleSwitch />
      </header>
      <main id="main" className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
        <div className="rounded-card border border-line bg-surface p-6 sm:p-8">{children}</div>
      </main>
    </div>
  );
}
