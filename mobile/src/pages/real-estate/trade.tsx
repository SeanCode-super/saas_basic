import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Taro, { useLoad } from "@tarojs/taro";
import { Button, Text, Textarea, View } from "@tarojs/components";
import ReAccessNotice from "@/components/real-estate/ReAccessNotice";
import ReBuyerDocuments from "@/components/real-estate/ReBuyerDocuments";
import ReMobileNav from "@/components/real-estate/ReMobileNav";
import ReMobileOrphanClaim from "@/components/real-estate/ReMobileOrphanClaim";
import ReMobileQuoteForm from "@/components/real-estate/ReMobileQuoteForm";
import ReMobileSubscribeForm from "@/components/real-estate/ReMobileSubscribeForm";
import ReMobileWorkForm from "@/components/real-estate/ReMobileWorkForm";
import {
  apiApproveReQuote,
  apiConfirmReAgencyHold,
  apiConfirmReSigning,
  apiGetRealEstateOpportunityDetail,
  apiGetReProject,
  apiTradeRoomOptions,
  apiUpdateReMortgageStage
} from "@/services/real-estate";
import { estateAccessDenied, hasReAction, loadReDirectory, mobileWorkUrl } from "@/utils/re-navigation";
import { useEstatePageAccess } from "@/utils/re-page-access";
import { formatField, reGet } from "@/utils/re-queues";
import { useEstateReadState } from "@/utils/re-read-state";
import "./trade.scss";

type Tab = "orders" | "holds" | "quotes" | "orphan";

const SECTIONS: { key: Tab; title: string; domain: string; page: string; source: string }[] = [
  { key: "quotes", title: "报价单", domain: "contracts", page: "quotes", source: "quotes" },
  { key: "orders", title: "认购与签约", domain: "contracts", page: "orders", source: "orders" },
  { key: "holds", title: "锁房回执", domain: "onsite", page: "holds", source: "holds" },
  { key: "orphan", title: "外部成交认领", domain: "contracts", page: "claims", source: "orphan-deals" }
];

const STATUSES: Record<string, string> = {
  APPROVED: "已获批",
  PENDING_APPROVAL: "待经理核价",
  REJECTED: "已驳回",
  SUBSCRIBED: "已认购",
  SIGNED: "已签约",
  SIGN_PENDING: "待签约",
  PENDING_CONFIRMATION: "等案场回执",
  CONFIRMED: "已确认",
  UNCLAIMED: "待认领",
  CLAIM_PENDING: "待核准",
  CANCELLED: "已撤销",
  BREACHED: "已违约"
};

const CLAIM_STATUSES: Record<string, string> = {
  UNCLAIMED: "待认领",
  CLAIM_PENDING: "待核准",
  REJECTED: "已退回，可补证重领",
  APPROVED: "已核准"
};

const PAYMENT_NAMES: Record<string, string> = {
  FULL: "一次性付款",
  COMMERCIAL_LOAN: "商业贷款",
  PROVIDENT_FUND: "公积金贷款",
  COMBINED_LOAN: "组合贷款",
  MORTGAGE: "按揭贷款"
};

function readInitialParams(): Record<string, string | undefined> {
  try {
    return (Taro.getCurrentInstance()?.router?.params || {}) as Record<string, string | undefined>;
  } catch {
    return {};
  }
}

function validQuote(row: any) {
  return row.approvalStatus === "APPROVED" && Date.parse(row.validUntil) > Date.now();
}

function pretty(n: any, currency = "CNY") {
  return n == null ? "待核对" : Number(n).toLocaleString("zh-CN") + " " + currency;
}

export default function RealEstateTradePage() {
  const initP = useMemo(() => readInitialParams(), []);
  const requestedRef = useRef(String(initP?.tab || ""));
  const requestedDomainRef = useRef(String(initP?.domain || ""));
  const requestedLeafRef = useRef(String(initP?.page || ""));
  const intentRef = useRef(String(initP?.intent || ""));

  const [visible, setVisible] = useState<typeof SECTIONS>([]);
  const [tab, setTab] = useState<Tab>("orders");
  const [rows, setRows] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [acting, setActing] = useState(false);
  const [issue, setIssue] = useState("");
  const [linked, setLinked] = useState<number | undefined>(Number(initP?.recordId) || undefined);
  const [project, setProject] = useState<number | undefined>(Number(initP?.projectId) || undefined);
  const [opp, setOpp] = useState<number | undefined>(Number(initP?.opportunityId) || undefined);
  const [room, setRoom] = useState<number | undefined>(Number(initP?.unitId) || undefined);
  const [editor, setEditor] = useState(false);
  const [subscribe, setSubscribe] = useState<any>(undefined);
  const [detail, setDetail] = useState<any>(undefined);
  const [evidence, setEvidence] = useState("");
  const [holdDecision, setHoldDecision] = useState<boolean | undefined>(undefined);
  const [names, setNames] = useState<{ opportunity?: string; project?: string; unit?: string }>({});
  const [bundle, setBundle] = useState<any>(undefined);
  const [orderPage, setOrderPage] = useState("orders");
  const [paths, setPaths] = useState<string[]>([]);
  const [approvedOnly, setApprovedOnly] = useState(false);

  const tabRef = useRef<Tab>(tab);
  const linkedRef = useRef(linked);
  const projectRef = useRef(project);
  const oppRef = useRef(opp);
  const editorRef = useRef(editor);
  const subscribeRef = useRef(subscribe);
  const detailRef = useRef(detail);
  const readyRef = useRef(false);
  const generationRef = useRef(0);
  const viewGenerationRef = useRef(0);
  const directoryVersionRef = useRef(0);

  tabRef.current = tab;
  linkedRef.current = linked;
  projectRef.current = project;
  oppRef.current = opp;
  editorRef.current = editor;
  subscribeRef.current = subscribe;
  detailRef.current = detail;

  const tradeState = useEstateReadState();

  const active = useMemo(() => SECTIONS.find((s) => s.key === tab) || SECTIONS[1], [tab]);
  const shownRows = useMemo(
    () => (approvedOnly && tab === "quotes" ? rows.filter(validQuote) : rows),
    [approvedOnly, tab, rows]
  );
  const filtered = Boolean(linked || project || opp || approvedOnly);

  const closeDetail = useCallback(() => {
    ++viewGenerationRef.current;
    setDetail(undefined);
    setBundle(undefined);
    setNames({});
    setHoldDecision(undefined);
    setSubscribe(undefined);
    setEvidence("");
  }, []);

  const expand = useCallback(
    async (row: any, activeTab?: Tab) => {
      closeDetail();
      const seq = viewGenerationRef.current;
      setDetail(row);
      setIssue("");
      const curTab = activeTab ?? tabRef.current;
      const [o, p, u, b] = await Promise.allSettled([
        row.opportunityId ? apiGetRealEstateOpportunityDetail(row.opportunityId) : undefined,
        row.projectId ? apiGetReProject(row.projectId) : undefined,
        row.projectId && row.unitId ? apiTradeRoomOptions(row.projectId, { ids: [row.unitId] }) : undefined,
        curTab === "orders" ? reGet<any>("orders/" + row.id + "/bundle") : undefined
      ]);
      if (seq !== viewGenerationRef.current) return;
      setNames({
        opportunity: o.status === "fulfilled" ? (o.value as any)?.title : undefined,
        project: p.status === "fulfilled" ? (p.value as any)?.projectName : undefined,
        unit:
          u.status === "fulfilled"
            ? (u.value as any[])?.find((r: any) => r.id === row.unitId)?.unitLabel
            : row.unitLabel
      });
      if (b.status === "fulfilled") setBundle(b.value);
    },
    [closeDetail]
  );

  const read = useCallback(
    async (keepOpenId?: number, overrideTab?: Tab) => {
      const curTab = overrideTab ?? tabRef.current;
      const curSec = SECTIONS.find((s) => s.key === curTab) || SECTIONS[1];
      const seq = ++generationRef.current;
      setBusy(true);
      setIssue("");
      const view = tradeState.begin(curTab, linkedRef.current, projectRef.current, oppRef.current);
      if (view.changed) setRows([]);
      try {
        const data = await reGet<any[]>(curSec.source, {
          recordId: linkedRef.current,
          projectId: projectRef.current,
          opportunityId: curTab === "quotes" || curTab === "holds" ? oppRef.current : undefined
        });
        if (seq !== generationRef.current || !view.current()) return;
        const list = data || [];
        setRows(list);
        view.confirm();
        const selected = list.find((row) => row.id === (linkedRef.current || keepOpenId));
        if (selected) await expand(selected, curTab);
        else if (curTab === "orphan") closeDetail();
        if (linkedRef.current && !list.length) {
          setIssue("未找到此单据，可能已移交或当前岗位无权查看");
        }
      } catch (e: any) {
        if (seq === generationRef.current && view.current()) {
          if (estateAccessDenied(e)) {
            setRows([]);
            closeDetail();
            tradeState.setReady(false);
          }
          setIssue(e?.message || "读取单据失败");
        }
      } finally {
        if (seq === generationRef.current) setBusy(false);
      }
    },
    [closeDetail, expand, tradeState]
  );

  const init = useCallback(async () => {
    const current = ++directoryVersionRef.current;
    try {
      const directory = await loadReDirectory();
      if (current !== directoryVersionRef.current) return;
      setPaths(directory.flatMap((d) => d.pages.map((p) => `${d.key}/${p.key}`)));
      const accessible = (domain: string, leaf: string) =>
        directory.some((d) => d.key === domain && d.pages.some((p) => p.key === leaf));
      if (
        requestedDomainRef.current &&
        requestedLeafRef.current &&
        !accessible(requestedDomainRef.current, requestedLeafRef.current)
      ) {
        setIssue("当前岗位没有这个业务页面的权限");
        return;
      }
      const nextOrderPage = accessible("contracts", "orders") ? "orders" : "buyers";
      setOrderPage(nextOrderPage);
      const nextVisible = SECTIONS.filter((s) => accessible(s.domain, s.key === "orders" ? nextOrderPage : s.page));
      setVisible(nextVisible);
      if (
        !nextVisible.length ||
        (requestedRef.current && !nextVisible.some((s) => s.key === requestedRef.current))
      ) {
        setIssue("当前岗位没有这个业务页面的权限");
        return;
      }
      const nextTab = (requestedRef.current || nextVisible[0].key) as Tab;
      tabRef.current = nextTab;
      setTab(nextTab);
      readyRef.current = true;
      setApprovedOnly(intentRef.current === "subscribe" && nextTab === "quotes");
      if (intentRef.current === "quote" && nextTab === "quotes" && hasReAction("trade")) {
        setEditor(true);
      }
      await read(undefined, nextTab);
    } catch (e: any) {
      if (current === directoryVersionRef.current) setIssue(e?.message || "未能读取岗位权限");
    }
  }, [read]);

  const roleChanged = useCallback(() => {
    ++generationRef.current;
    readyRef.current = false;
    setBusy(false);
    setEditor(false);
    setRows([]);
    setVisible([]);
    closeDetail();
    void init();
  }, [closeDetail, init]);

  useEffect(() => {
    return () => {
      ++generationRef.current;
      ++viewGenerationRef.current;
      ++directoryVersionRef.current;
    };
  }, []);

  useLoad((p) => {
    requestedRef.current = String(p?.tab || "");
    requestedDomainRef.current = String(p?.domain || "");
    requestedLeafRef.current = String(p?.page || "");
    intentRef.current = String(p?.intent || "");
    const nextLinked = Number(p?.recordId) || undefined;
    const nextProj = Number(p?.projectId) || undefined;
    const nextOpp = Number(p?.opportunityId) || undefined;
    const nextRoom = Number(p?.unitId) || undefined;
    linkedRef.current = nextLinked;
    projectRef.current = nextProj;
    oppRef.current = nextOpp;
    setLinked(nextLinked);
    setProject(nextProj);
    setOpp(nextOpp);
    setRoom(nextRoom);
  });

  const { state: estateAccess, check: retryAccess } = useEstatePageAccess("trade", (firstOpen) => {
    if (!readyRef.current) void init();
    else if (firstOpen) roleChanged();
    else if (tabRef.current === "orphan") void read(detailRef.current?.id);
    else if (!editorRef.current && !subscribeRef.current && !detailRef.current) void read();
  });

  const startSubscription = () => {
    void Taro.navigateTo({ url: mobileWorkUrl("contracts", "quotes") + "&intent=subscribe" });
  };
  const openLedger = (d: string, p: string, id?: number) => {
    if (paths.includes(`${d}/${p}`)) void Taro.navigateTo({ url: mobileWorkUrl(d, p, id) });
  };
  const change = (next: Tab) => {
    const to = SECTIONS.find((s) => s.key === next)!;
    void Taro.redirectTo({ url: mobileWorkUrl(to.domain, next === "orders" ? orderPage : to.page) });
  };
  const documentLink = (next: Tab, id: number) => {
    const to = SECTIONS.find((s) => s.key === next)!;
    void Taro.redirectTo({ url: mobileWorkUrl(to.domain, next === "orders" ? orderPage : to.page, id) });
  };

  const statusText = (row: any) => {
    const raw = row.approvalStatus || row.orderStatus || row.requestStatus || row.claimStatus;
    return (tab === "orphan" ? CLAIM_STATUSES : STATUSES)[raw] || formatField(raw);
  };

  const heading = (row: any) => {
    if (tab === "orders") return row.orderNo;
    if (tab === "orphan") return row.externalDealRef + " · " + row.unitLabel;
    return (tab === "quotes" ? "报价 #" : "锁房单 #") + row.id;
  };

  const runAction = async (fn: () => Promise<unknown>, message: string) => {
    if (acting) return;
    setActing(true);
    setIssue("");
    try {
      await fn();
      void Taro.showToast({ title: message, icon: "success" });
      closeDetail();
      await read();
    } catch (e: any) {
      setIssue(e?.message || "未能办理，请核对后重试");
    } finally {
      setActing(false);
    }
  };

  const sign = async (row: any) => {
    let missing: string[];
    try {
      missing = JSON.parse(row.complianceMissingJson || "[]");
      if (!Array.isArray(missing)) throw new Error();
    } catch {
      setIssue("材料清单格式有误，请先核对买受人资料");
      return;
    }
    for (const item of missing) {
      const result = await Taro.showModal({ title: "核验待补材料", content: item, confirmText: "已核验", cancelText: "暂未齐" });
      if (!result.confirm) return;
    }
    const ok = await Taro.showModal({ title: "确认签约", content: "请核对合同 " + row.orderNo + " 已完成签署。" });
    if (ok.confirm) await runAction(() => apiConfirmReSigning(row.id, missing), "已登记签约");
  };

  const decideQuote = async (row: any, yes: boolean) => {
    const ok = await Taro.showModal({
      title: yes ? "核准这份报价" : "退回这份报价",
      content: "客户实付 " + pretty(row.payableTotalPrice, row.currency)
    });
    if (ok.confirm) await runAction(() => apiApproveReQuote(row.id, yes), yes ? "报价已核准" : "报价已退回");
  };

  const mortgage = async (row: any) => {
    const stages: [string, string][] = [
      ["SUBMITTED", "已交银行"],
      ["BANK_APPROVED", "已批贷"],
      ["MORTGAGE_REGISTERED", "已办抵押登记"],
      ["BANK_DISBURSED", "已放款"],
      ["REJECTED", "银行拒绝"]
    ];
    const res = await Taro.showActionSheet({ itemList: stages.map((i) => i[1]) }).catch(() => null);
    if (res && stages[res.tapIndex]) {
      await runAction(() => apiUpdateReMortgageStage(row.id, stages[res.tapIndex][0]), "按揭进度已更新");
    }
  };

  const buyerNames = useMemo(() => {
    try {
      return JSON.parse(detail?.buyerInfoJson || "[]")
        .map((p: any) => p.name)
        .filter(Boolean)
        .join("、");
    } catch {
      return "";
    }
  }, [detail]);

  const savedQuote = (row: any) => {
    void Taro.showToast({ title: row.approvalStatus === "APPROVED" ? "报价已生效" : "已提交核价", icon: "none" });
    documentLink("quotes", row.id);
  };

  if (estateAccess !== "allowed") {
    return <ReAccessNotice state={estateAccess} onRetry={() => void retryAccess()} />;
  }

  return (
    <View className="estate-page trade-page">
      <ReMobileNav active="trade" title="交易办理" />
      {visible.length > 0 && (
        <View className="trade-menu">
          {visible.map((s) => (
            <Button key={s.key} className={tab === s.key ? "selected" : ""} onClick={() => change(s.key)}>
              {s.title}
            </Button>
          ))}
        </View>
      )}
      {issue ? (
        <>
          <Text className="trade-error">{issue}</Text>
          {!acting && <Button onClick={() => void (readyRef.current ? read() : init())}>重新读取</Button>}
        </>
      ) : null}

      {visible.some((s) => s.key === tab) && (
        <>
          {editor ? (
            <ReMobileQuoteForm
              opportunityId={opp}
              projectId={project}
              unitId={room}
              directoryPaths={paths}
              onSaved={savedQuote}
              onCancel={() => setEditor(false)}
            />
          ) : subscribe ? (
            <ReMobileSubscribeForm
              quote={subscribe}
              onCancel={() => setSubscribe(undefined)}
              onSaved={(id) => documentLink("orders", id)}
            />
          ) : (
            <>
              <View className="trade-header">
                <Text>{active.title}</Text>
                {tab === "quotes" && hasReAction("trade") && (
                  <Button type="primary" className="is-primary" onClick={() => setEditor(true)}>
                    新建报价
                  </Button>
                )}
                {tab === "orders" && paths.includes("contracts/quotes") && hasReAction("trade") && (
                  <Button type="primary" className="is-primary" onClick={startSubscription}>
                    从有效报价办理认购
                  </Button>
                )}
              </View>

              {tab === "orphan" && (
                <ReMobileWorkForm pageKey="contracts/claims" directoryPaths={paths} onSaved={() => void read()} />
              )}
              {tab === "holds" && paths.includes("projects/inventory") && (
                <Button onClick={() => openLedger("projects", "inventory")}>选择可售房号申请锁房</Button>
              )}
              {approvedOnly && <Text className="muted">当前只显示已获批且仍在有效期内的报价。</Text>}
              {filtered && <Button onClick={() => change(tab)}>查看本队列全部单据</Button>}

              {busy && !tradeState.ready ? (
                <Text className="estate-load-hint">正在读取{active.title}…</Text>
              ) : tradeState.ready && !shownRows.length && !issue ? (
                <Text className="trade-page-empty">
                  {approvedOnly
                    ? "暂无可用于认购的有效报价。可先新建报价。"
                    : filtered
                      ? "筛选条件下没有单据。"
                      : "当前可见范围内尚无" + active.title + "。"}
                </Text>
              ) : null}

              {shownRows.map((row) => (
                <View key={row.id} className="trade-card">
                  <View className="card-head">
                    <Text className="document-number">{heading(row)}</Text>
                    <Text>{statusText(row)}</Text>
                  </View>
                  {tab === "quotes" && (
                    <Text>
                      客户实付 {pretty(row.payableTotalPrice, row.currency)} · 有效至 {formatField(row.validUntil)}
                    </Text>
                  )}
                  {tab === "orders" && (
                    <Text>
                      {pretty(row.agreedTotalPrice, row.currency)} · {PAYMENT_NAMES[row.paymentMethod] || row.paymentMethod}
                    </Text>
                  )}
                  {tab === "holds" && <Text>申请锁定至 {formatField(row.requestedUntil)}</Text>}
                  {tab === "orphan" && <Text>成交金额 {pretty(row.dealAmount, row.currency)}</Text>}

                  {detail?.id !== row.id ? (
                    <Button onClick={() => void expand(row)}>查看单据并办理</Button>
                  ) : (
                    <View className="trade-detail">
                      {row.opportunityId ? <Text>客户机会　{names.opportunity || "机会 #" + row.opportunityId}</Text> : null}
                      {row.projectId ? <Text>楼盘　{names.project || "项目 #" + row.projectId}</Text> : null}
                      {row.unitId ? <Text>房号　{names.unit || "房号 #" + row.unitId}</Text> : null}

                      {tab === "quotes" && (
                        <>
                          <Text>
                            房款优惠 {pretty(row.discountAmount, row.currency)} · 价格版本 {row.priceVersionAtQuote}
                          </Text>
                          {validQuote(row) && hasReAction("trade") && (
                            <Button type="primary" className="is-primary" onClick={() => setSubscribe(row)}>
                              用此报价办理认购
                            </Button>
                          )}
                          {row.approvalStatus === "PENDING_APPROVAL" && hasReAction("team") && (
                            <View className="trade-actions">
                              <Button disabled={acting} onClick={() => void decideQuote(row, true)}>
                                核准报价
                              </Button>
                              <Button disabled={acting} onClick={() => void decideQuote(row, false)}>
                                退回报价
                              </Button>
                            </View>
                          )}
                        </>
                      )}

                      {tab === "orders" && (
                        <>
                          {buyerNames ? <Text>合同主体　{buyerNames}</Text> : null}
                          {bundle && (
                            <>
                              <Text>住宅和车位组合 · 凭证 #{bundle.id}</Text>
                              <Button
                                onClick={() =>
                                  documentLink(
                                    "orders",
                                    row.id === bundle.mainOrderId ? bundle.parkingOrderId : bundle.mainOrderId
                                  )
                                }
                              >
                                查看组合内另一张认购单
                              </Button>
                            </>
                          )}
                          {hasReAction("trade") && ["SUBSCRIBED", "SIGN_PENDING"].includes(row.orderStatus) && (
                            <Button type="primary" className="is-primary" disabled={acting} onClick={() => void sign(row)}>
                              确认签约
                            </Button>
                          )}
                          {row.orderStatus === "SIGNED" && (hasReAction("service") || hasReAction("trade")) && (
                            <Button disabled={acting} onClick={() => void mortgage(row)}>
                              更新按揭进度
                            </Button>
                          )}
                          {paths.includes("contracts/changes") && (
                            <Button onClick={() => openLedger("contracts", "changes", row.id)}>
                              办理合同变更、换退或违约
                            </Button>
                          )}
                          <ReBuyerDocuments orderId={row.id} />
                        </>
                      )}

                      {tab === "holds" && (
                        <>
                          {row.confirmEvidence ? <Text>案场依据　{row.confirmEvidence}</Text> : null}
                          {row.requestStatus === "PENDING_CONFIRMATION" && hasReAction("unit") && (
                            <View>
                              <View className="trade-actions">
                                <Button onClick={() => setHoldDecision(true)}>登记案场确认</Button>
                                <Button onClick={() => setHoldDecision(false)}>登记驳回</Button>
                              </View>
                              {holdDecision !== undefined && (
                                <>
                                  <Textarea
                                    value={evidence}
                                    maxlength={256}
                                    placeholder="填写真实回执号、经办人或案场书面意见"
                                    onInput={(e) => setEvidence(e.detail.value)}
                                  />
                                  <Button
                                    disabled={acting || !evidence.trim()}
                                    type="primary"
                                    className="is-primary"
                                    onClick={() =>
                                      void runAction(
                                        () => apiConfirmReAgencyHold(row.id, holdDecision, evidence.trim()),
                                        "回执已登记"
                                      )
                                    }
                                  >
                                    提交{holdDecision ? "确认" : "驳回"}回执
                                  </Button>
                                </>
                              )}
                            </View>
                          )}
                        </>
                      )}

                      {tab === "orphan" && (
                        <ReMobileOrphanClaim
                          key={String(row.id) + String(row.claimStatus)}
                          deal={row}
                          initialOpportunityId={opp}
                          onSaved={() => void read(row.id)}
                        />
                      )}

                      {!linked && <Button onClick={closeDetail}>收起详情</Button>}
                    </View>
                  )}
                </View>
              ))}
            </>
          )}
        </>
      )}
    </View>
  );
}
