"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

const ITEMS = [
  { href: "/app", key: "overview", exact: true },
  { href: "/app/accounts", key: "accounts" },
  { href: "/app/transactions", key: "transactions", match: "/app/trans" },
  { href: "/app/debts", key: "debts" },
  { href: "/app/audit", key: "audit" },
  { href: "/app/settings/profile", key: "settings", match: "/app/settings" },
] as const;

/** Only areas that exist are listed: no links to unbuilt modules. */
export function AppNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  return (
    <nav aria-label={t("main")} className="flex gap-1 overflow-x-auto md:flex-col">
      {ITEMS.map((item) => {
        const active = "exact" in item && item.exact ? pathname === item.href : pathname.startsWith("match" in item ? item.match : item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center whitespace-nowrap rounded-control px-3 text-[15px] ${
              active ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-ground"
            }`}
          >
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}

export function SettingsNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const items = [
    { href: "/app/settings/profile", key: "profile" },
    { href: "/app/settings/preferences", key: "preferences" },
    { href: "/app/settings/categories", key: "categories" },
    { href: "/app/settings/security", key: "security" },
  ] as const;
  return (
    <nav aria-label={t("settings")} className="flex flex-wrap gap-2 border-b border-line pb-3">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`flex min-h-11 items-center rounded-control px-3 text-sm ${active ? "bg-accent-soft font-semibold text-accent" : "text-ink hover:bg-ground"}`}
          >
            {t(item.key)}
          </Link>
        );
      })}
    </nav>
  );
}
