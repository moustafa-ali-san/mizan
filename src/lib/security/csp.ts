/** Builds the Content-Security-Policy for one request. Scripts only run with this request's nonce. */
export function buildCsp(nonce: string, opts: { isDev: boolean; supabaseUrl: string }): string {
  const connect = ["'self'", opts.supabaseUrl];
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${opts.isDev ? " 'unsafe-eval'" : ""}`,
    // Next.js and next/font inject style tags; inline styles carry no script execution risk under this policy.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connect.join(" ")}${opts.isDev ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (!opts.isDev) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}
