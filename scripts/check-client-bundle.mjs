#!/usr/bin/env node
/* eslint-disable no-console -- CLI script output */
// Fails the build if anything that looks like a server secret reached the browser bundle.
// Run after `next build`. Scans .next/static (everything shipped to browsers).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = ".next/static";
const patterns = [
  [/sb_secret_[A-Za-z0-9_-]{10,}/, "Supabase secret key"],
  [/SUPABASE_SECRET_KEY/, "secret key variable name"],
  [/SUPABASE_SERVICE_ROLE/, "service role variable name"],
  [/"role"\s*:\s*"service_role"/, "service_role JWT payload"],
  [/eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9\.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSI/, "service_role JWT"],
  [/postgres(?:ql)?:\/\/[^"'\s]+:[^"'\s]+@/, "database connection string"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (/\.(js|css|html|json|map|txt)$/.test(p)) yield p;
  }
}

let files = 0;
const findings = [];
try {
  for (const file of walk(root)) {
    files++;
    const text = readFileSync(file, "utf8");
    for (const [re, label] of patterns) if (re.test(text)) findings.push(`${file}: ${label}`);
  }
} catch (err) {
  console.error(`Cannot scan ${root}. Run "pnpm build" first. (${err.code ?? err.message})`);
  process.exit(2);
}

if (findings.length) {
  console.error(`Secret-like content found in the client bundle:\n${findings.join("\n")}`);
  process.exit(1);
}
console.log(`Client bundle clean: ${files} files scanned, ${patterns.length} patterns.`);
