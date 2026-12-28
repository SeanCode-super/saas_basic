export function shareOrigin(): string {
  let origin = String(process.env.TARO_APP_PUBLIC_CONSOLE_ORIGIN || "").replace(/\/+$/, "");
  if (process.env.TARO_ENV === "h5" && typeof window !== "undefined" && !origin) {
    origin = window.location.origin;
  }
  return origin;
}
