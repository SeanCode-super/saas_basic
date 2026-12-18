const estatePath =
  /^\/pages\/real-estate\/(?:projects|workbench|opportunities|finance|trade|queue|directory|dispatch|team)(?:\?[^#\r\n]*)?$/;

export function estateReturnPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 4000) return "";
  if (estatePath.test(value)) return value;
  try {
    const decoded = decodeURIComponent(value);
    return estatePath.test(decoded) ? decoded : "";
  } catch {
    return "";
  }
}

export function estatePageUrl(page: string, params?: Record<string, unknown>): string {
  const query = Object.entries(params || {})
    .filter(([, value]) => typeof value === "string" || typeof value === "number")
    .map(([key, value]) => encodeURIComponent(key) + "=" + encodeURIComponent(String(value)))
    .join("&");
  return estateReturnPath("/pages/real-estate/" + page + (query ? "?" + query : ""));
}

export function estateLoginUrl(target: string, tenant?: string): string {
  const next = estateReturnPath(target);
  const parts: string[] = [];
  if (next) parts.push("returnTo=" + encodeURIComponent(next));
  if (tenant) parts.push("tenantCode=" + encodeURIComponent(tenant));
  return "/pages/login/login" + (parts.length ? "?" + parts.join("&") : "");
}
