/**
 * Error text that reaches a public surface (/api/status, the judges page) goes through here, so a credential
 * that ends up inside an exception message (a malformed header, a URL with a token) is never shown.
 */
export function publicError(e: unknown, fallback: string): string {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : fallback;
  return redact(msg).slice(0, 200) || fallback;
}

export function redact(s: string): string {
  return s
    .replace(/(bearer\s+)[^\s"']+/gi, "$1[redacted]")
    .replace(/((?:token|key|secret|password|authorization)["']?\s*[=:]\s*["']?)[^\s"',&]+/gi, "$1[redacted]")
    .replace(/[A-Za-z0-9_\-]{32,}/g, "[redacted]");
}
