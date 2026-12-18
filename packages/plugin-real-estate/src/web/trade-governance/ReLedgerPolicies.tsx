import { useMemo } from "react";

export interface PolicySource {
  id: number;
  scope: string;
  policyKey: string;
  validFrom: string;
  content: string | Record<string, unknown>;
  store?: number;
  project?: number;
}

const SCOPE_NAMES: Record<string, string> = {
  HEADQUARTERS: "集团",
  CITY_REGION: "区域",
  STORE: "门店",
  PROJECT: "项目"
};

function formatPolicyValue(row: PolicySource): string {
  if (row.policyKey !== "FILING_PROTECTION_DAYS") {
    return typeof row.content === "string" ? row.content : JSON.stringify(row.content);
  }
  try {
    const saved = typeof row.content === "string" ? JSON.parse(row.content) : row.content;
    return `报备保护 ${(saved as { days?: unknown }).days} 天`;
  } catch {
    return "请核对原政策记录";
  }
}

export interface ReLedgerPoliciesProps {
  snapshot?: string | PolicySource[] | null;
}

export function ReLedgerPolicies({ snapshot }: ReLedgerPoliciesProps) {
  const sources = useMemo<PolicySource[] | null>(() => {
    if (!snapshot) return null;
    if (Array.isArray(snapshot)) return snapshot;
    try {
      const saved = JSON.parse(snapshot);
      return Array.isArray(saved) ? saved : null;
    } catch {
      return null;
    }
  }, [snapshot]);

  return (
    <section className="px-2 py-1 text-xs" aria-label="结算时生效的政策">
      <h3 className="mb-1.5 text-[13px] font-semibold text-fg">结算时生效的政策</h3>
      {!sources ? (
        <p className="text-fg-muted">该历史凭证未保存政策依据。</p>
      ) : sources.length === 0 ? (
        <p className="text-fg-muted">结算当期没有适用于该批业务的已发布政策。</p>
      ) : (
        <ul className="list-disc space-y-1 pl-4 text-fg-secondary">
          {sources.map((row) => (
            <li key={`${row.id}-${row.store ?? ""}-${row.project ?? ""}`}>
              {SCOPE_NAMES[row.scope] || row.scope}政策 #{row.id} · {row.validFrom} 生效 · {formatPolicyValue(row)}
              {row.store ? ` · 门店 #${row.store}` : ""}
              {row.project ? ` · 项目 #${row.project}` : ""}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
