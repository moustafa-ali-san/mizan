"use client";

import { ThemeProvider as NextThemes, useTheme } from "next-themes";
import { useEffect, type ReactNode } from "react";

export function ThemeProvider({ children, nonce }: { children: ReactNode; nonce?: string }) {
  return (
    <NextThemes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
      {children}
    </NextThemes>
  );
}

/** Applies the theme saved in the user's preferences. */
export function SyncSavedTheme({ theme }: { theme: "system" | "light" | "dark" }) {
  const { setTheme } = useTheme();
  useEffect(() => {
    setTheme(theme);
  }, [theme, setTheme]);
  return null;
}
