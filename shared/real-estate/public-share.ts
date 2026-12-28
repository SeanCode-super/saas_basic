export interface ShareDraft {
  opportunityId: number;
  unitIds: number[];
  recipientPhoneLast4: string;
  includeTour?: boolean;
}

export interface ShareIssueRequest extends ShareDraft {
  requestId: string;
  expiresAt?: string;
}

export interface ShareIssued {
  id: number;
  opportunityId: number;
  unitIds: number[];
  shareToken: string;
  revoked: boolean;
  expiresAt: string;
}

interface Attempt {
  requestId: string;
  expiresAt?: string;
  until: number;
}

function newAttempt(days?: number): Attempt {
  const requestId = globalThis.crypto?.randomUUID?.() || "estate-" + Date.now().toString(36) + Math.random().toString(36).slice(2);
  const until = Date.now() + (days ?? 7) * 86400_000;
  if (!days) return { requestId, until };
  const at = new Date(until);
  const pad = (n: number) => String(n).padStart(2, "0");
  const expiresAt = `${at.getFullYear()}-${pad(at.getMonth()+1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}:00`;
  return { requestId, expiresAt, until };
}

// Persist an opaque operation ID and its deadline only. Without browser storage a retry
// in the same mounted form still uses its original request ID and expiry.
async function storageKey(intent: string) {
  try {
    const hash = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(intent));
    return "re:issue:" + Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

function remember(key: string | undefined, days?: number): Attempt {
  if (key) {
    try {
      const stored = JSON.parse(sessionStorage.getItem(key) || "null") as Attempt | null;
      if (stored && stored.until > Date.now() && /^[a-z0-9-]{8,96}$/i.test(stored.requestId)
          && (days ? !!stored.expiresAt : !stored.expiresAt)) return stored;
    } catch { /* private browsing or unavailable storage */ }
  }
  const attempt = newAttempt(days);
  try { if (key) sessionStorage.setItem(key, JSON.stringify(attempt)); } catch { /* in-memory retry */ }
  return attempt;
}

/** One form owns an issuer. Reset it on scope/selection changes to discard late replies. */
export class PublicShareIssuer {
  private current?: { intent: string; attempt?: Attempt; busy: boolean };

  get busy() { return !!this.current?.busy; }
  reset() { this.current = undefined; }

  async submit<T extends ShareDraft>(
    scope: string,
    draft: T,
    post: (body: T & ShareIssueRequest) => Promise<ShareIssued>,
    validDays?: number
  ): Promise<ShareIssued | undefined> {
    if (this.busy) return;
    const intent = JSON.stringify([scope, draft, validDays]);
    if (this.current?.intent !== intent) this.current = { intent, busy: false };
    const submission = this.current;
    submission.busy = true;
    const key = await storageKey(intent);
    if (this.current !== submission) return;
    const forget = () => {
      this.reset();
      try { if (key) sessionStorage.removeItem(key); } catch { /* private browsing */ }
    };
    try {
      if (!submission.attempt || submission.attempt.until <= Date.now()) submission.attempt = remember(key, validDays);
      const { requestId, expiresAt } = submission.attempt;
      const grant = await post({ ...draft, requestId, ...(expiresAt && { expiresAt }) });
      if (this.current !== submission) return;
      if (!grant?.id || !grant.shareToken || grant.revoked !== false || grant.opportunityId !== draft.opportunityId
          || JSON.stringify(grant.unitIds) !== JSON.stringify(draft.unitIds) || !(Date.parse(grant.expiresAt) > Date.now())) {
        throw new Error("未取得与当前选房一致的有效回执，请重试");
      }
      forget();
      return grant;
    } catch (error) {
      if (this.current !== submission) return;
      const fault = error as { response?: { data?: { code?: string } }; code?: string };
      const code = fault?.response?.data?.code ?? fault?.code;
      if (code === "SHARE_REVOKED" || code === "SHARE_STOCK_CHANGED" || code === "IDEMPOTENCY_CONFLICT") forget();
      throw error;
    } finally {
      submission.busy = false;
    }
  }
}
