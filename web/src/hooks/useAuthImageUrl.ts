import { useEffect, useState } from "react";
import { http, resolveApiBaseUrl } from "@saas-basics/core-sdk";
import { useAuthStore } from "@/stores/auth";

function isProtectedFileUrl(url: string): boolean {
  return (
    url.startsWith("/api/file/raw-download/") ||
    url.startsWith("/file/raw-download/") ||
    url.includes("/api/file/raw-download/")
  );
}

function toAxiosRequestUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  const base = resolveApiBaseUrl();
  if (base && url.startsWith(`${base}/`)) {
    return url.slice(base.length);
  }
  if (url.startsWith("/api/")) {
    return url.slice("/api".length);
  }
  return url;
}

/**
 * Resolves protected `/api/file/raw-download/**` image URLs via authenticated `http.get(..., { responseType: "blob" })`
 * into an ephemeral ObjectURL so `<img>` never triggers unauthenticated 401 requests.
 */
export function useAuthImageUrl(url?: string | null): string | null {
  const token = useAuthStore((s) => s.token);
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (!url) return null;
    return isProtectedFileUrl(url) ? null : url;
  });

  useEffect(() => {
    if (!url) {
      setResolvedUrl(null);
      return;
    }
    if (!isProtectedFileUrl(url)) {
      setResolvedUrl(url);
      return;
    }
    if (!token) {
      setResolvedUrl(null);
      return;
    }

    let cancelled = false;
    let objectUrl: string | null = null;
    setResolvedUrl(null);

    http
      .get<Blob>(toAxiosRequestUrl(url), { responseType: "blob" })
      .then((res) => {
        if (cancelled) return;
        const blob = res.data;
        if (!(blob instanceof Blob) || blob.size === 0 || blob.type.includes("application/json")) {
          setResolvedUrl(null);
          return;
        }
        objectUrl = URL.createObjectURL(blob);
        setResolvedUrl(objectUrl);
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedUrl(null);
        }
      });

    return () => {
      cancelled = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [url, token]);

  return resolvedUrl;
}
