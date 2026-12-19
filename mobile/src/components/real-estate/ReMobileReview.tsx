import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Input, Picker, Text, Textarea, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { reGet, rePost } from "@/utils/re-queues";
import { hasReAction } from "@/utils/re-navigation";
import "./batch-a.scss";

const LEVELS = [
  { key: "HEADQUARTERS", text: "集团" },
  { key: "CITY_REGION", text: "区域" },
  { key: "STORE", text: "门店" },
  { key: "PROJECT", text: "项目" }
];

function stamp(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

export interface ReMobileReviewProps {
  kind: string;
}

export function ReMobileReview({ kind }: ReMobileReviewProps) {
  const isPolicy = kind === "settings/policies";
  const now = useMemo(() => new Date(), []);
  const [from, setFrom] = useState(() => stamp(new Date(now.getFullYear(), now.getMonth(), 1)));
  const [through, setThrough] = useState(() => stamp(now));
  const [data, setData] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [policyKey, setPolicyKey] = useState("FILING_PROTECTION_DAYS");
  const [days, setDays] = useState("7");
  const [expiry, setExpiry] = useState("");
  const [basis, setBasis] = useState<number | undefined>(undefined);
  const [level, setLevel] = useState(0);
  const [nodes, setNodes] = useState<any[]>([]);
  const [node, setNode] = useState<number | undefined>(undefined);
  const [applied, setApplied] = useState<any>(undefined);
  const [formOpen, setFormOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [value, setValue] = useState('{"days":7}');
  const [more, setMore] = useState(false);
  const [scopeSearch, setScopeSearch] = useState("");
  const [people, setPeople] = useState<any[]>([]);
  const [assignRow, setAssignRow] = useState<any>(undefined);

  const parents = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.policyKey === policyKey &&
          row.status === "PUBLISHED" &&
          LEVELS.findIndex((l) => l.key === row.scopeLevel) < level
      ),
    [rows, policyKey, level]
  );

  const readPolicies = useCallback(async (append = false, lastId?: number) => {
    try {
      const found = await reGet<any[]>("group/policies", { size: 50, before: append ? lastId : undefined });
      setMore((found || []).length === 50);
      setRows((prev) => (append ? [...prev, ...(found || [])] : found || []));
    } catch (e: any) {
      setError(e?.message || "政策读取失败");
    }
  }, []);

  const load = useCallback(async () => {
    setBusy(true);
    setError("");
    try {
      if (isPolicy) {
        await readPolicies(false);
      } else {
        setData(await reGet("analytics/visit-conversion", { from, through }));
      }
    } catch (e: any) {
      setError(e?.message || "读取失败");
    } finally {
      setBusy(false);
    }
  }, [isPolicy, from, through, readPolicies]);

  useEffect(() => {
    void load();
  }, [load]);

  const findNodes = async (lvl = level, q = scopeSearch) => {
    try {
      setNodes((await reGet<any[]>("group/policies/scopes", { scope: LEVELS[lvl].key, search: q })) || []);
    } catch (e: any) {
      setError(e?.message || "查询失败");
    }
  };

  const changeLevel = async (next: number) => {
    setLevel(next);
    setNode(undefined);
    setBasis(undefined);
    setApplied(undefined);
    setScopeSearch("");
    setNodes([]);
    if (next) await findNodes(next, "");
  };

  const lookup = async () => {
    try {
      setError("");
      setApplied(
        await reGet("group/policies/effective", {
          policyKey,
          asOf: through,
          storeNodeId: level === 2 ? node : undefined,
          cityRegionNodeId: level === 1 ? node : undefined,
          projectId: level === 3 ? node : undefined
        })
      );
    } catch (e: any) {
      setApplied(undefined);
      setError(e?.message || "查询失败");
    }
  };

  const reviewPolicy = async (row: any, approve: boolean) => {
    const decision = await Taro.showModal({ title: approve ? "核准例外" : "退回例外", content: row.reason || row.policyKey });
    if (!decision.confirm) return;
    try {
      await rePost(`group/policies/${row.id}/review`, undefined, { approve });
      await load();
    } catch (e: any) {
      setError(e?.message || "处理失败");
    }
  };

  const submitPolicy = async () => {
    try {
      const content = policyKey === "FILING_PROTECTION_DAYS" ? JSON.stringify({ days: Number(days) }) : value;
      JSON.parse(content);
      await rePost("group/policies", {
        scopeLevel: LEVELS[level].key,
        orgNodeId: node,
        policyKey,
        policyJson: content,
        parentPolicyId: level ? basis : undefined,
        effectiveUntil: expiry || null,
        effectiveFrom: through,
        reason
      });
      setFormOpen(false);
      await load();
    } catch (e: any) {
      setError(e?.message || "提交失败");
    }
  };

  const assignUnit = async (row: any) => {
    try {
      const staff = await reGet<any[]>("team/members");
      if (!staff?.length) {
        setError("没有可指派的人员");
        return;
      }
      setAssignRow(row);
      setPeople(staff);
    } catch (e: any) {
      setError(e?.message || "读取人员失败");
    }
  };

  const choosePerson = async (idx: number) => {
    const person = people[idx];
    if (!person || !assignRow) return;
    const note = (await Taro.showModal({
      title: "核查任务",
      editable: true,
      placeholderText: "说明需要补的资料"
    } as Taro.showModal.Option & { editable?: boolean; placeholderText?: string })) as {
      confirm: boolean;
      content?: string;
    };
    if (!note.confirm || !note.content?.trim()) return;
    try {
      await rePost(`analytics/units/${assignRow.id}/review-task`, {
        userId: person.id,
        title: note.content,
        due: stamp(new Date())
      });
      setPeople([]);
      void Taro.showToast({ title: "已加入今日计划", icon: "success" });
    } catch (e: any) {
      setError(e?.message || "派发失败");
    }
  };

  return (
    <View className="re-report-box report">
      {!isPolicy ? (
        <>
          <Picker mode="date" value={from} onChange={(e) => setFrom(String(e.detail.value))}>
            <View className="rep-pick">自 {from}</View>
          </Picker>
          <Picker mode="date" value={through} onChange={(e) => setThrough(String(e.detail.value))}>
            <View className="rep-pick">至 {through}</View>
          </Picker>
          <Button disabled={busy} onClick={() => void load()}>
            查看所选期间
          </Button>

          {data && (
            <>
              <Text className="rep-lead">
                赴约率 {data.attendancePercent == null ? "无样本" : `${data.attendancePercent}%`}
              </Text>
              <Text>
                实到 {data.fulfilled} 组 / 到期已接受 {data.due} 组
              </Text>
              <Text>
                提前取消 {data.cancelled} 组 · 自然到访 {data.walkIns} 组
              </Text>
              <Text>
                净签约 {data.netSigned} 套（签 {data.signed}，撤 {data.rescinded}）
              </Text>
              <Text>{data.timezone}</Text>
              {(data.units || []).map((row: any) => (
                <View key={row.id} className="rep-entry">
                  <Text>
                    {row.project} · {row.unitLabel}
                  </Text>
                  <Text>
                    带看 {row.samples} 组 · 改选 {row.changed} 组 · 原因待核 {row.unknownReasons} 组
                  </Text>
                  {hasReAction("team") && <Button onClick={() => void assignUnit(row)}>派资料核查</Button>}
                  {assignRow?.id === row.id && people.length > 0 && (
                    <Picker
                      mode="selector"
                      range={people}
                      rangeKey="label"
                      value={0}
                      onChange={(e) => void choosePerson(Number(e.detail.value))}
                    >
                      <View className="rep-pick">选择负责人 ›</View>
                    </Picker>
                  )}
                </View>
              ))}
            </>
          )}
        </>
      ) : (
        <>
          <Input
            className="re-input"
            value={policyKey}
            placeholder="政策标识"
            onInput={(e) => setPolicyKey(e.detail.value)}
          />
          <Picker
            mode="selector"
            range={LEVELS}
            rangeKey="text"
            value={Math.max(0, level)}
            onChange={(e) => void changeLevel(Number(e.detail.value))}
          >
            <View className="rep-pick">范围 · {LEVELS[level].text} ›</View>
          </Picker>
          {level > 0 && (
            <>
              <View className="re-search-row">
                <Input
                  className="re-search-input"
                  value={scopeSearch}
                  placeholder="查找门店、区域或项目"
                  onInput={(e) => setScopeSearch(e.detail.value)}
                  onConfirm={() => void findNodes()}
                />
                <Button className="re-search-btn" onClick={() => void findNodes()}>
                  查找
                </Button>
              </View>
              <Picker
                mode="selector"
                range={nodes}
                rangeKey="name"
                value={Math.max(0, nodes.findIndex((n) => n.id === node))}
                onChange={(e) => setNode(nodes[Number(e.detail.value)]?.id)}
              >
                <View className="rep-pick">
                  {nodes.find((n) => n.id === node)?.name || "选择适用项目或组织"} ›
                </View>
              </Picker>
            </>
          )}
          <Picker mode="date" value={through} onChange={(e) => setThrough(String(e.detail.value))}>
            <View className="rep-pick">业务日期 {through}</View>
          </Picker>
          <Button disabled={Boolean(level && !node)} onClick={() => void lookup()}>
            查询当日有效规则
          </Button>
          {applied && (
            <Text>
              版本 #{applied.id} · {applied.policyJson}
            </Text>
          )}
          <Button disabled={Boolean(level && !node)} onClick={() => setFormOpen((v) => !v)}>
            {level ? "申请范围例外" : "新建集团政策"}
          </Button>

          {formOpen && (
            <View className="rep-entry">
              <Text>从 {through} 开始生效</Text>
              {policyKey === "FILING_PROTECTION_DAYS" ? (
                <>
                  <Text>到访核销后的保护天数</Text>
                  <Input
                    className="re-input"
                    value={days}
                    type="number"
                    onInput={(e) => setDays(e.detail.value)}
                  />
                </>
              ) : (
                <Textarea
                  className="re-textarea"
                  value={value}
                  placeholder="规则内容（JSON）"
                  onInput={(e) => setValue(e.detail.value)}
                />
              )}
              <Picker mode="date" value={expiry || through} onChange={(e) => setExpiry(String(e.detail.value))}>
                <View className="rep-pick">截止日 {expiry || "长期"}</View>
              </Picker>
              {expiry && <Button onClick={() => setExpiry("")}>改为长期</Button>}
              {level > 0 && parents.length > 0 && (
                <Picker
                  mode="selector"
                  range={parents}
                  rangeKey="id"
                  value={Math.max(0, parents.findIndex((p) => p.id === basis))}
                  onChange={(e) => setBasis(parents[Number(e.detail.value)]?.id)}
                >
                  <View className="rep-pick">上级依据 {basis ? `#${basis}` : "选择政策版本"}</View>
                </Picker>
              )}
              <Input
                className="re-input"
                value={reason}
                placeholder="变更依据"
                onInput={(e) => setReason(e.detail.value)}
              />
              <Button type="primary" disabled={Boolean(level && !reason.trim())} onClick={() => void submitPolicy()}>
                提交
              </Button>
            </View>
          )}

          {rows.map((row) => (
            <View key={row.id} className="rep-entry">
              <Text>
                {row.policyKey} #{row.id}
              </Text>
              <Text>
                {row.effectiveFrom} 至 {row.effectiveUntil || "长期"} ·{" "}
                {row.status === "PUBLISHED" ? "已核准" : row.status === "PENDING" ? "待复核" : "已退回"}
              </Text>
              {row.reason ? <Text>{row.reason}</Text> : null}
              {row.status === "PENDING" && (
                <View className="bk-actions">
                  <Button onClick={() => void reviewPolicy(row, true)}>核准</Button>
                  <Button onClick={() => void reviewPolicy(row, false)}>退回</Button>
                </View>
              )}
            </View>
          ))}
          {more && (
            <Button onClick={() => void readPolicies(true, rows[rows.length - 1]?.id)}>查看更多政策版本</Button>
          )}
        </>
      )}

      {error ? <Text className="bk-notice">{error}</Text> : null}
    </View>
  );
}

export default ReMobileReview;
