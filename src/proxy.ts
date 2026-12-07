import { type NextRequest, NextResponse } from "next/server";
import createIntlMiddleware from "next-intl/middleware";
import { routing, isLocale } from "@/i18n/routing";
import { refreshSession } from "@/lib/supabase/proxy-session";
import { buildCsp } from "@/lib/security/csp";
import { publicEnv } from "@/lib/env";

const intl = createIntlMiddleware(routing);

const AUTH_PAGES = new Set(["sign-in", "sign-up", "forgot-password"]);

export async function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce, {
    isDev: process.env.NODE_ENV !== "production",
    supabaseUrl: publicEnv().NEXT_PUBLIC_SUPABASE_URL,
  });
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", csp);

  const intlResponse = intl(request);
  intlResponse.headers.set("Content-Security-Policy", csp);
  // next-intl redirected (e.g. "/" -> "/ar"): nothing else to do.
  if (intlResponse.headers.has("location")) return intlResponse;

  const session = await refreshSession(request, intlResponse);
  const [, maybeLocale, section, page] = request.nextUrl.pathname.split("/");
  const locale = isLocale(maybeLocale) ? maybeLocale : routing.defaultLocale;

  if (section === "app" && !session.userId) {
    const url = new URL(`/${locale}/sign-in`, request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    const redirect = session.copyCookiesTo(NextResponse.redirect(url));
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  }
  if (session.userId && section && AUTH_PAGES.has(section) && page === undefined) {
    const redirect = session.copyCookiesTo(NextResponse.redirect(new URL(`/${locale}/app`, request.url)));
    redirect.headers.set("Content-Security-Policy", csp);
    return redirect;
  }
  session.response.headers.set("Content-Security-Policy", csp);
  return session.response;
}

export const config = {
  matcher: [
    {
      source: "/((?!api|auth|_next/static|_next/image|favicon.ico|.*\\..*).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
