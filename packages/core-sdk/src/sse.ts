import { getAuthBridge, resolveApiBaseUrl } from "./http";
import { extractSubdomainTenant } from "./utils/portal-context";

export interface SseEventPacket {
  event: string;
  data: string;
}

export interface StreamSseOptions {
  path: string;
  body?: unknown;
  signal?: AbortSignal;
  headers?: Record<string, string>;
  onEvent: (packet: SseEventPacket) => void;
}

/**
 * Authenticated SSE streams end with the session that opened them.
 */
export async function streamSsePost(options: StreamSseOptions): Promise<void> {
  const base = resolveApiBaseUrl();
  const normalizedPath = options.path.startsWith("/") ? options.path : `/${options.path}`;
  const url = normalizedPath.startsWith("/api/") ? normalizedPath : `${base}${normalizedPath}`;

  const bridge = getAuthBridge();
  const token = bridge.getAccessToken();
  const session = bridge.getSessionSignal?.();
  const signal = session && options.signal && AbortSignal.any
    ? AbortSignal.any([session, options.signal])
    : (options.signal ?? session);
  session?.throwIfAborted();
  const tenantCode = token ? undefined : bridge.getTenantCodeOverride?.() || extractSubdomainTenant();

  const headers: Record<string, string> = {
    Accept: "text/event-stream",
    "Content-Type": "application/json",
    ...(options.headers ?? {})
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
    delete headers["X-Tenant-Code"];
  }
  if (tenantCode) {
    headers["X-Tenant-Code"] = tenantCode;
  }

  const response = await fetch(url, {
    method: "POST",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    signal
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(text || `SSE 请求失败 (${response.status})`);
  }
  if (!response.body) {
    throw new Error("当前浏览器不支持流式响应体读取");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";

  const emitChunk = (rawBlock: string) => {
    const lines = rawBlock.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];
    for (const line of lines) {
      if (!line || line.startsWith(":")) continue;
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim() || "message";
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length > 0) {
      session?.throwIfAborted();
      options.onEvent({ event: eventName, data: dataLines.join("\n") });
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    session?.throwIfAborted();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let match = /\r?\n\r?\n/.exec(buffer);
    while (match) {
      const block = buffer.slice(0, match.index);
      buffer = buffer.slice(match.index + match[0].length);
      if (block.trim()) {
        emitChunk(block);
      }
      match = /\r?\n\r?\n/.exec(buffer);
    }
  }

  if (buffer.trim()) {
    emitChunk(buffer);
  }
}
