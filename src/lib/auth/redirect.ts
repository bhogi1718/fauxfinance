// Only same-site paths. Browsers treat "\\" like "/", so "/\\host" and control
// characters must be rejected along with protocol-relative "//host".
export function safeRedirect(next: string | null | undefined, fallback = "/dashboard") {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return fallback;
  if (/[\\\s\u0000-\u001f\u007f]/.test(next)) return fallback;
  return next;
}
