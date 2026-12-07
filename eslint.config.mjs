import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    // The calculation engine stays pure: no UI framework, no database client.
    files: ["src/engine/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            { group: ["react", "react-dom", "react/*", "next", "next/*", "next-intl", "next-intl/*"], message: "src/engine must not depend on UI frameworks." },
            { group: ["@supabase/*", "@/lib/supabase/*", "@/lib/*", "@/features/*", "@/app/*", "@/components/*"], message: "src/engine must not depend on the database or app code." },
          ],
        },
      ],
    },
  },
  {
    // Browser code must never import server-only modules or the service client.
    files: ["src/components/**/*.tsx", "src/features/**/forms.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: ["@/lib/supabase/server", "@/lib/auth/dal", "server-only"], message: "Server-only module imported into client code." }] },
      ],
    },
  },
  {
    rules: {
      "no-console": "error",
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "playwright-report/**", "test-results/**", "supabase/.temp/**"]),
]);

export default eslintConfig;
