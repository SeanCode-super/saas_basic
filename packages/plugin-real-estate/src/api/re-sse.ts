import { getAuthBridge } from "@saas-basics/core-sdk/http";

export interface RealEstateSseHandlers<TResult = unknown> {
  onStatus?: (payload: { stage?: string; message?: string }) => void;
  onCitations?: (payload: { citations?: unknown[] }) => void;
  onDelta?: (deltaText: string) => void;
  onResult?: (result: TResult) => void;
  onError?: (message: string) => void;
  onDone?: () => void;
}

export async function streamRealEstateSse<TResult = unknown>(
  url: string,
  body: object,
  handlers: RealEstateSseHandlers<TResult>,
  signal?: AbortSignal
): Promise<void> {
  const bridge = getAuthBridge();
  const session = bridge.getSessionSignal?.();
  session?.throwIfAborted();
  const token = bridge.getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream"
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const resp = await fetch(url, {
    method: "POST",
    headers,
    signal: session && signal && AbortSignal.any ? AbortSignal.any([session, signal]) : (signal ?? session),
    body: JSON.stringify(body ?? {})
  });

  session?.throwIfAborted();
  if (!resp.ok || !resp.body) {
    let errMsg = `流式请求失败 (HTTP ${resp.status})`;
    try {
      const txt = await resp.text();
      if (txt) {
        const parsed = JSON.parse(txt) as { message?: string };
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
      if (rawLine.startsWith("event:")) eventName = rawLine.slice(6).trim();
      else if (rawLine.startsWith("data:")) dataLines.push(rawLine.slice(5).trim());
    }
    if (!dataLines.length) return;
    const rawData = dataLines.join("\n");
    if (!rawData) return;

    let parsed: unknown = rawData;
    try {
      parsed = JSON.parse(rawData);
    } catch {
      // keep raw
    }

    const obj = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : null;
    session?.throwIfAborted();
    if (eventName === "status") {
      handlers.onStatus?.(obj ? { stage: String(obj.stage ?? ""), message: String(obj.message ?? "") } : { message: String(parsed) });
    } else if (eventName === "citations") {
      handlers.onCitations?.(obj ? { citations: (obj.citations as unknown[]) ?? [] } : { citations: [] });
    } else if (eventName === "delta") {
      const chunk = obj ? String(obj.content ?? "") : String(parsed);
      if (chunk) handlers.onDelta?.(chunk);
    } else if (eventName === "result") {
      handlers.onResult?.(parsed as TResult);
    } else if (eventName === "error") {
      handlers.onError?.(obj ? String(obj.message ?? "流式生成失败") : String(parsed));
    } else if (eventName === "done") {
      handlers.onDone?.();
    } else if (obj?.content) {
      handlers.onDelta?.(String(obj.content));
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    session?.throwIfAborted();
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
