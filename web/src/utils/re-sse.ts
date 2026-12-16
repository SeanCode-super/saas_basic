import { useAuthStore } from "@/stores/modules/auth";

export interface RealEstateSseHandlers<TResult = any> {
  onStatus?: (payload: { stage?: string; message?: string }) => void;
  onCitations?: (payload: { citations?: any[] }) => void;
  onDelta?: (deltaText: string) => void;
  onResult?: (result: TResult) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

/**
 * 房产模块统一 SSE 流式 POST 客户端：
 * 自动注入 Bearer Token 与 X-Tenant-Code，支持帧级缓冲解析与 AbortController 中止。
 */
export async function streamRealEstateSse<TResult = any>(
  url: string,
  body: Record<string, any>,
  handlers: RealEstateSseHandlers<TResult>,
  signal?: AbortSignal
): Promise<void> {
  const authStore = useAuthStore();
  const token = authStore.token || localStorage.getItem("sb-access-token") || "";
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const tenantCode = authStore.currentUser?.tenantCode;
  if (tenantCode) {
    headers["X-Tenant-Code"] = tenantCode;
  }

  const resp = await fetch(url, {
    method: "POST",
    headers,
    signal,
    body: JSON.stringify(body ?? {})
  });

  if (!resp.ok || !resp.body) {
    let errMsg = `流式请求失败 (HTTP ${resp.status})`;
    try {
      const txt = await resp.text();
      if (txt) {
        const parsed = JSON.parse(txt);
        errMsg = parsed?.message || errMsg;
      }
    } catch {
      // ignore
    }
    throw new Error(errMsg);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const dispatchFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const rawLine of lines) {
      if (rawLine.startsWith("event:")) {
        eventName = rawLine.slice(6).trim();
      } else if (rawLine.startsWith("data:")) {
        dataLines.push(rawLine.slice(5).trim());
      }
    }
    if (!dataLines.length) return;
    const rawData = dataLines.join("\n");
    if (!rawData) return;

    let parsed: any = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // keep raw string
    }

    if (eventName === "status") {
      handlers.onStatus?.(typeof parsed === "object" ? parsed : { message: String(parsed) });
    } else if (eventName === "citations") {
      handlers.onCitations?.(typeof parsed === "object" ? parsed : { citations: [] });
    } else if (eventName === "delta") {
      const chunk = typeof parsed === "object" ? String(parsed.content ?? "") : String(parsed);
      if (chunk) handlers.onDelta?.(chunk);
    } else if (eventName === "result") {
      handlers.onResult?.(parsed as TResult);
    } else if (eventName === "error") {
      handlers.onError?.(typeof parsed === "object" ? String(parsed.message ?? "流式生成失败") : String(parsed));
    } else if (eventName === "done") {
      handlers.onDone?.();
    } else if (typeof parsed === "object" && parsed?.content) {
      handlers.onDelta?.(String(parsed.content));
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let sepIdx = buffer.indexOf("\n\n");
    while (sepIdx >= 0) {
      const frame = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (frame) dispatchFrame(frame);
      sepIdx = buffer.indexOf("\n\n");
    }
  }
  const rest = (buffer + decoder.decode()).trim();
  if (rest) dispatchFrame(rest);
}
