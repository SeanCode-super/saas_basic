import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Select, cn } from "@saas-basics/ui";
import {
  getReOpportunityDetail,
  getReProject,
  listReOpportunities,
  listReProjects,
  type ReOpportunitySummary
} from "../../api";
import { SENTINEL_NONE, useTradeGovernanceStore } from "./_shared";

type Choice = { id: number; label: string };

export interface ReTradeSourceSelectProps {
  kind: "project" | "opportunity";
  value?: number;
  onChange?: (id: number | undefined) => void;
  placeholder?: string;
  clearable?: boolean;
  className?: string;
}

const customerChoice = (o: ReOpportunitySummary): Choice => ({
  id: o.id,
  label: `${o.title} (${o.opportunityCode})`
});

export function ReTradeSourceSelect({
  kind,
  value,
  onChange,
  placeholder,
  clearable = false,
  className
}: ReTradeSourceSelectProps) {
  const projects = useTradeGovernanceStore((s) => s.projects);
  const opportunities = useTradeGovernanceStore((s) => s.opportunities);

  const initial = useMemo<Choice[]>(
    () =>
      kind === "project"
        ? projects.map((p) => ({ id: p.id, label: p.projectName }))
        : opportunities.filter((o) => !o.summaryRestricted).map(customerChoice),
    [kind, projects, opportunities]
  );

  const [found, setFound] = useState<Choice[] | undefined>(undefined);
  const [selected, setSelected] = useState<Choice | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [query, setQuery] = useState("");
  const [more, setMore] = useState(false);

  const pageRef = useRef(0);
  const beforeRef = useRef<number | undefined>(undefined);
  const serialRef = useRef(0);
  const selectionRef = useRef(0);

  const options = useMemo(() => {
    const r = found ?? initial;
    if (selected && selected.id === value && !r.some((v) => v.id === selected.id)) {
      return [selected, ...r];
    }
    return r;
  }, [found, initial, selected, value]);

  const search = useCallback(
    async (text = "", append = false) => {
      const n = ++serialRef.current;
      setQuery(text);
      setBusy(true);
      setIssue("");
      if (!append) {
        pageRef.current = 0;
        beforeRef.current = undefined;
        setFound([]);
        setMore(false);
      }
      try {
        const nextPage = pageRef.current + 1;
        let result: Choice[];
        let size: number;
        let cursor: number | undefined;
        if (kind === "project") {
          const rows = await listReProjects(false, {
            keyword: text.trim() || undefined,
            beforeId: beforeRef.current,
            size: 30
          });
          size = rows.length;
          cursor = rows[rows.length - 1]?.id;
          result = rows.map((p) => ({ id: p.id, label: p.projectName }));
        } else {
          const rows = await listReOpportunities({
            keyword: text.trim() || undefined,
            page: nextPage,
            size: 30
          });
          size = rows.length;
          result = rows.filter((o) => !o.summaryRestricted).map(customerChoice);
        }
        if (n === serialRef.current) {
          beforeRef.current = cursor;
          pageRef.current = nextPage;
          setMore(size === 30);
          setFound((prev) => (append ? [...(prev ?? []), ...result] : result));
        }
      } catch (e) {
        if (n === serialRef.current) setIssue(e instanceof Error ? e.message : "读取失败");
      } finally {
        if (n === serialRef.current) setBusy(false);
      }
    },
    [kind]
  );

  useEffect(() => {
    const n = ++selectionRef.current;
    const matchLocal = (found ?? []).find((v) => v.id === value) || initial.find((v) => v.id === value);
    setSelected(matchLocal);
    if (!value || matchLocal) return;

    void (async () => {
      try {
        let match: Choice | undefined;
        if (kind === "project") {
          const p = await getReProject(value);
          match = { id: p.id, label: p.projectName };
        } else {
          const o = await getReOpportunityDetail(value);
          if (!o.summaryRestricted) match = customerChoice(o);
        }
        if (n === selectionRef.current) setSelected(match);
      } catch (e) {
        if (n === selectionRef.current) setIssue(e instanceof Error ? e.message : "无法读取选中的资料");
      }
    })();
  }, [value, kind, found, initial]);

  useEffect(() => {
    return () => {
      serialRef.current++;
      selectionRef.current++;
    };
  }, []);

  const defaultLabel = placeholder || (kind === "project" ? "全部在售项目" : "搜索客户或购房机会");

  return (
    <div className={cn("flex w-full flex-col gap-1", className)}>
      <div className="flex items-center gap-1.5">
        <Select
          size="sm"
          className="min-w-0 flex-1"
          value={value ? String(value) : SENTINEL_NONE}
          onValueChange={(v) => onChange?.(v === SENTINEL_NONE ? undefined : Number(v))}
          placeholder={defaultLabel}
          options={[
            { value: SENTINEL_NONE, label: clearable ? defaultLabel : `请选择${kind === "project" ? "楼盘" : "客户"}` },
            ...options.map((o) => ({ value: String(o.id), label: o.label }))
          ]}
        />
        <Input
          className="h-8 w-[112px] shrink-0 text-xs"
          value={query}
          placeholder={kind === "project" ? "搜楼盘" : "搜客户"}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void search(query, false);
          }}
        />
        <Button type="button" variant="outline" size="xs" loading={busy} onClick={() => void search(query, false)}>
          搜
        </Button>
      </div>
      {more && (
        <div>
          <Button type="button" variant="link" size="xs" loading={busy} onClick={() => void search(query, true)}>
            查看下一页
          </Button>
        </div>
      )}
      {issue && (
        <small role="alert" className="text-xs text-danger">
          {issue}{" "}
          <button type="button" className="underline cursor-pointer" onClick={() => void search(query, false)}>
            重试
          </button>
        </small>
      )}
    </div>
  );
}
