"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

/** Switches the interface language for this visit. Signed-in users save it in Preferences. */
export function LocaleSwitch() {
  const t = useTranslations("common");
  const locale = useLocale();
  const pathname = usePathname();
  const other = locale === "ar" ? "en" : "ar";
  return (
    <Link
      href={pathname}
      locale={other}
      lang={other}
      className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-ink hover:bg-ground"
    >
      {t("switchLanguage")}
    </Link>
  );
}
