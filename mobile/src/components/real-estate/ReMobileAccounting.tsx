import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Picker, Text, Textarea, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { reGet, rePost } from "@/utils/re-queues";
import { requestFence, getMobileToken, resolveMobileFileUrl } from "@/services/request";
import { sessionGeneration } from "@/utils/warm-cache";
import { localWorkDate } from "../../../../shared/real-estate/calendar";
import "./batch-a.scss";

type Batch = {
  id: number;
  batchNo: string;
  settlementMonth: string;
  legalEntityName: string;
  reconcileStatus: string;
  voucherKey?: string;
  latestAttemptKey?: string;
  externalPostingRef?: string;
};

type Action = "generate" | "close" | "send" | "ack";

const TITLES: Record<Action, string> = {
  generate: "生成各法人凭证",
  close: "办理法人关账",
  send: "登记凭证投递",
  ack: "登记外部回执"
};

const STATES: Record<string, string> = {
  READY: "待投递",
  AWAITING_ACK: "等外部回执",
  FAILED: "已退回",
  POSTED: "已入账",
  BALANCED: "历史对账摘要"
};

export function ReMobileAccounting() {
  const [names, setNames] = useState<string[]>([]);
  const [legal, setLegal] = useState("");
  const [month, setMonth] = useState(() => localWorkDate().slice(0, 7));
  const [batches, setBatches] = useState<Batch[]>([]);
  const [periods, setPeriods] = useState<Array<{ month: string; status: string }>>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [action, setAction] = useState<Action | undefined>(undefined);
  const [selected, setSelected] = useState<Batch | undefined>(undefined);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [accepted, setAccepted] = useState(true);
  const [more, setMore] = useState(false);

  const generationRef = useRef(0);
  const scopeRef = useRef("");

  const closed = useMemo(() => periods.some((p) => p.month === month && p.status === "CLOSED"), [periods, month]);

  const loadLedger = useCallback(async (entity: string, targetMonth: string) => {
    const seq = ++generationRef.current;
    const scope = JSON.stringify([sessionGeneration(), entity, targetMonth]);
    if (scope !== scopeRef.current) {
      scopeRef.current = scope;
      setPeriods([]);
      setBatches([]);
      setMore(false);
    }
    setAction(undefined);
    if (!entity) return;
    setBusy(true);
    setError("");
    try {
      const [dates, rows] = await Promise.all([
        reGet<Array<{ month: string; status: string }>>("accounting/periods", { legal: entity }),
        reGet<Batch[]>("accounting/batches", { legal: entity, month: targetMonth })
      ]);
      if (seq === generationRef.current) {
        setPeriods(dates || []);
        setBatches(rows || []);
        setMore((rows || []).length === 100);
      }
    } catch (e: any) {
      if (seq === generationRef.current) {
        if (e?.statusCode === 403 || e?.statusCode === 401) {
          setPeriods([]);
          setBatches([]);
          setMore(false);
        }
        setError(e?.message || "读取凭证失败");
      }
    } finally {
      if (seq === generationRef.current) setBusy(false);
    }
  }, []);

  const loadCompanies = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      const list = (await reGet<string[]>("accounting/companies")) || [];
      setNames(list);
      const nextLegal = list.includes(legal) ? legal : list[0] || "";
      setLegal(nextLegal);
      await loadLedger(nextLegal, month);
    } catch (e: any) {
      setError(e?.message || "无法读取法人");
    } finally {
      setBusy(false);
    }
  }, [legal, month, loadLedger]);

  useEffect(() => {
    void loadCompanies();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const older = async () => {
    if (!more || busy || !batches.length) return;
    const seq = generationRef.current;
    setBusy(true);
    try {
      const rows = await reGet<Batch[]>("accounting/batches", {
        legal,
        month,
        beforeId: batches[batches.length - 1].id
      });
      if (seq === generationRef.current) {
        setBatches((prev) => [...prev, ...(rows || [])]);
        setMore((rows || []).length === 100);
      }
    } catch (e: any) {
      setError(e?.message || "读取历史凭证失败");
    } finally {
      if (seq === generationRef.current) setBusy(false);
    }
  };

  const openAction = (kind: Action, row?: Batch) => {
    setAction(kind);
    setSelected(row);
    setReference("");
    setNote("");
    setAccepted(true);
    setError("");
  };

  const submit = async () => {
    if (!action || busy) return;
    if (action === "close" ? !note.trim() : !reference.trim()) {
      setError(action === "close" ? "请填写关账核对依据" : "请填写本次业务编号");
      return;
    }
    if (action === "close") {
      const res = await Taro.showModal({
        title: "确认关账",
        content: `${legal} · ${month}。关账后的调整将进入可记账的期间。`
      });
      if (!res.confirm) return;
    }
    setBusy(true);
    setError("");
    try {
      if (action === "generate") {
        await rePost("group/legal-entity-batches", { batchNo: reference.trim(), settlementMonth: month });
      }
      if (action === "close") {
        await rePost("accounting/periods/close", { legal, month, evidence: note.trim() });
      }
      if (action === "send" && selected) {
        await rePost(`accounting/batches/${selected.id}/deliveries`, { legal, attemptKey: reference.trim() });
      }
      if (action === "ack" && selected) {
        await rePost(`accounting/batches/${selected.id}/ack`, {
          legal,
          voucherKey: selected.voucherKey,
          attemptKey: selected.latestAttemptKey,
          accepted,
          externalRef: reference.trim(),
          note: note.trim()
        });
      }
      await loadLedger(legal, month);
      void Taro.showToast({ title: "已登记", icon: "success" });
    } catch (e: any) {
      setError(e?.message || "单据未保存，请重试");
    } finally {
      setBusy(false);
    }
  };

  const download = async (row: Batch) => {
    const url = resolveMobileFileUrl(
      `/api/real-estate/accounting/batches/${row.id}/export?legal=${encodeURIComponent(legal)}`
    );
    const check = requestFence();
    const headers = {
      Authorization: `Bearer ${getMobileToken()}`,
    };
    try {
      if (process.env.TARO_ENV !== "weapp" && typeof fetch === "function" && typeof document !== "undefined") {
        const result = await fetch(url, { headers });
        if (!result.ok) throw new Error("凭证下载未获授权，请重新进入法人账簿");
        const blob = await result.blob();
        check();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = `${row.batchNo}-${legal}.csv`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      } else {
        void Taro.setClipboardData({
          data: url,
          success: () => void Taro.showToast({ title: "已复制导出链接", icon: "none" })
        });
      }
    } catch (e: any) {
      setError(e?.message || "下载失败，请重试");
    }
  };

  return (
    <View className="re-book-box book">
      {error ? <Text className="bk-notice">{error}</Text> : null}
      {error && !action && <Button onClick={() => void loadCompanies()}>重新读取</Button>}
      {busy && !legal ? (
        <Text>正在读取法人账簿…</Text>
      ) : !legal && !error ? (
        <Text>当前岗位没有可对账的法人单据。</Text>
      ) : null}

      {legal && (
        <>
          <Picker
            disabled={busy}
            mode="selector"
            range={names}
            value={Math.max(0, names.indexOf(legal))}
            onChange={(e) => {
              const next = names[Number(e.detail.value)] || legal;
              setLegal(next);
              void loadLedger(next, month);
            }}
          >
            <View className="bk-pick">法人　{legal}　›</View>
          </Picker>

          <Picker
            mode="date"
            fields="month"
            value={month}
            onChange={(e) => {
              const next = String(e.detail.value);
              setMonth(next);
              void loadLedger(legal, next);
            }}
          >
            <View className="bk-pick">
              账期　{month}　{closed ? "已关账" : "开放记账"}　›
            </View>
          </Picker>

          <View className="bk-actions">
            <Button disabled={busy} onClick={() => openAction("generate")}>
              生成各法人凭证
            </Button>
            {!closed && (
              <Button disabled={busy} onClick={() => openAction("close")}>
                办理关账
              </Button>
            )}
          </View>

          {action && (
            <View className="bk-edit">
              <Text className="bk-title">{TITLES[action]}</Text>
              <Text>
                {action === "generate" ? "所有已授权法人" : legal} · {selected?.settlementMonth || month}
              </Text>
              {action !== "close" && (
                <Input
                  className="re-input"
                  value={reference}
                  maxlength={action === "generate" ? 64 : 80}
                  placeholder={action === "generate" ? "凭证批次号" : action === "send" ? "本次交接编号" : "外部回执号"}
                  onInput={(e) => setReference(e.detail.value)}
                />
              )}
              {action === "ack" && (
                <Picker
                  mode="selector"
                  range={["确认入账", "退回"]}
                  value={accepted ? 0 : 1}
                  onChange={(e) => setAccepted(Number(e.detail.value) === 0)}
                >
                  <View className="bk-pick">接收结果　{accepted ? "确认入账" : "退回"}　›</View>
                </Picker>
              )}
              {(action === "close" || action === "ack") && (
                <Textarea
                  className="re-textarea"
                  value={note}
                  maxlength={250}
                  placeholder={action === "close" ? "关账核对依据" : "回执说明（可选）"}
                  onInput={(e) => setNote(e.detail.value)}
                />
              )}
              <View className="bk-actions">
                <Button type="primary" disabled={busy} onClick={() => void submit()}>
                  确认登记
                </Button>
                <Button onClick={() => setAction(undefined)}>取消</Button>
              </View>
            </View>
          )}

          {!busy && !batches.length && <Text>该法人在所选月份暂无凭证。</Text>}

          {batches.map((row) => (
            <View key={row.id} className="bk-entry">
              <Text className="bk-title">{row.batchNo}</Text>
              <Text>{STATES[row.reconcileStatus] || row.reconcileStatus}</Text>
              {row.externalPostingRef ? <Text>外部凭证 {row.externalPostingRef}</Text> : null}
              {row.voucherKey && (
                <View className="bk-actions">
                  <Button disabled={busy} onClick={() => void download(row)}>
                    导出凭证
                  </Button>
                  {["READY", "FAILED"].includes(row.reconcileStatus) && (
                    <Button disabled={busy} onClick={() => openAction("send", row)}>
                      {row.reconcileStatus === "FAILED" ? "登记重送" : "登记投递"}
                    </Button>
                  )}
                  {row.reconcileStatus === "AWAITING_ACK" && (
                    <Button disabled={busy} onClick={() => openAction("ack", row)}>
                      登记回执
                    </Button>
                  )}
                </View>
              )}
            </View>
          ))}

          {more && (
            <Button disabled={busy} onClick={() => void older()}>
              查看更早的凭证
            </Button>
          )}
        </>
      )}
    </View>
  );
}

export default ReMobileAccounting;
