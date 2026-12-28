import { useEffect, useState } from "react";
import { Button, ModalDialog } from "@saas-basics/ui";
import type { RePublicShareGuestView } from "../../api";
import { estimatePurchaseCost } from "../../../../../shared/real-estate/purchase-cost";

type Unit = RePublicShareGuestView["units"][number];
type Counts = { opens: number; seconds: number; calculations: number };
export function useGuestInterest(preview?: number) {
  const [counts, setCounts] = useState<Record<number, Counts>>({});
  const [consent, allow] = useState(false);
  function add(id: number, key: keyof Counts, value = 1) {
    setCounts((prev) => {
      const row = prev[id] || { opens: 0, seconds: 0, calculations: 0 };
      return { ...prev, [id]: { ...row, [key]: Math.min(row[key] + value, key === "seconds" ? 3600 : 99) } };
    });
  }
  // Only a successfully loaded, foreground floor plan accrues time.
  useEffect(() => {
    if (!preview) return;
    let start: number | undefined;
    const pause = () => {
      if (start !== undefined) add(preview, "seconds", Math.floor((performance.now() - start) / 1000));
      start = undefined;
    };
    const resume = () => {
      if (document.visibilityState === "visible" && start === undefined) start = performance.now();
    };
    const update = () => {
      pause();
      resume();
    };
    add(preview, "opens");
    resume();
    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", update);
    return () => {
      pause();
      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", update);
    };
  }, [preview]);
  return {
    counts,
    consent,
    allow,
    calculate: (id: number) => add(id, "calculations"),
    reset: () => {
      allow(false);
      setCounts({});
    }
  };
}
export function GuestBudget({ row, record }: { row: Unit; record: (id: number) => void }) {
  const [visible, open] = useState(false);
  const [inputs, update] = useState(["30", "30", "3"]);
  const [result, set] = useState<ReturnType<typeof estimatePurchaseCost>>();
  if (row.currency !== "CNY" || !(row.totalPrice > 0)) return null;
  return (
    <>
      <Button size="xs" variant="outline" onClick={() => open(true)}>
        试算月供
      </Button>
      <ModalDialog
        open={visible}
        onOpenChange={open}
        title={row.projectName + " · " + row.unitLabel + " 月供试算"}
        maxWidth="450px"
      >
        <form
          className="space-y-3 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            const [down, years, rate] = inputs.map(Number);
            const v = estimatePurchaseCost(Number(row.totalPrice), down, years, rate);
            set(v);
            if (v) record(row.unitId);
          }}
        >
          <p>展示总价 {Number((row.totalPrice / 10000).toFixed(2))} 万元 · 等额本息</p>
          {["首付比例（%）", "贷款年限（年）", "假设年利率（%）"].map((label, i) => (
            <label className="flex items-center justify-between gap-2" key={label}>
              {label}
              <input
                className="w-28 rounded-md border border-slate-200 px-2 py-1"
                type="number"
                min={i === 1 ? 1 : 0}
                max={i === 1 ? 50 : 100}
                step={i === 1 ? 1 : 0.01}
                required
                value={inputs[i]}
                onChange={(e) => {
                  update(inputs.map((x, j) => (i === j ? e.target.value : x)));
                  set(undefined);
                }}
              />
            </label>
          ))}
          <Button type="submit" size="sm">
            计算月供
          </Button>
          {result && (
            <div role="status" className="rounded-lg bg-blue-50 p-3 text-blue-800">
              预计每月 {Math.round(result.monthly).toLocaleString()} 元 · 首付{" "}
              {Number((result.downPayment / 10000).toFixed(2))} 万元
            </div>
          )}
          <p className="text-xs text-slate-500">参数为试算示例，未计税费，以实际审批为准。金额和输入仅保留在本页。</p>
        </form>
      </ModalDialog>
    </>
  );
}
export function GuestConsent({ interest, units }: { interest: ReturnType<typeof useGuestInterest>; units: Unit[] }) {
  return (
    <div className="space-y-1 rounded-lg bg-slate-50 p-3 text-xs text-slate-600">
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={interest.consent} onChange={(e) => interest.allow(e.target.checked)} />
        提交时一并向顾问分享本次查看和试算次数、户型图停留时间
      </label>
      {units.map((u) => {
        const v = interest.counts[u.unitId];
        return v ? (
          <p key={u.unitId}>
            {u.projectName} {u.unitLabel} · 户型图 {v.opens} 次 / {v.seconds} 秒 · 月供试算 {v.calculations} 次
          </p>
        ) : null;
      })}
      <div>默认不分享。取消勾选后重新提交，会替换先前的反馈，不含试算参数和金额。</div>
    </div>
  );
}
