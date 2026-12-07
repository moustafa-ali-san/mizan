import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCsp } from "@/lib/security/csp";

describe("buildCsp", () => {
  it("allows scripts only with the nonce in production", () => {
    const csp = buildCsp("abc123", { isDev: false, supabaseUrl: "https://x.supabase.co" });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("connect-src 'self' https://x.supabase.co");
  });
});

describe("publicEnv", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("refuses a secret key in the public variable", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "http://localhost:3000");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_secret_aaaaaaaaaaaaaaaaaaaaaaaa");
    const { publicEnv } = await import("@/lib/env");
    expect(() => publicEnv()).toThrow(/secret key/);
  });

  it("reports missing variables by name only", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");
    const { publicEnv } = await import("@/lib/env");
    expect(() => publicEnv()).toThrow(/NEXT_PUBLIC_SITE_URL/);
  });
});
