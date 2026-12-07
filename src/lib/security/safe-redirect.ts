import { isLocale, type Locale } from "@/i18n/routing";

/**
 * Accepts only same-site paths under a known locale, e.g. "/ar/app/settings".
 * Anything else (absolute URLs, protocol-relative "//evil", backslashes) falls back.
 */
export function safeNextPath(candidate: string | null | undefined, locale: Locale): string {
  const fallback = `/${locale}/app`;
  if (!candidate || typeof candidate !== "string") return fallback;
  if (candidate.length > 512) return fallback;
  if (!candidate.startsWith("/") || candidate.startsWith("//") || candidate.includes("\\")) return fallback;
  if (/[\u0000-\u001f]/.test(candidate)) return fallback;
  const first = candidate.split("/")[1];
  if (!isLocale(first)) return fallback;
  return candidate;
}
