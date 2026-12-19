import { useCallback, useEffect, useMemo, useState } from "react";
import { Button, Image, Input, Picker, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { getMobileTenantCode, getMobileTenantId, getMobileToken, request, resolveMobileFileUrl, uploadFile } from "@/services/request";
import { hasReAction } from "@/utils/re-navigation";
import {
  buyerKinds,
  buyerPurposes,
  buyerReviews,
  buyerRoles,
  materialStatus,
  type BuyerDocumentAccess,
  type BuyerDocumentItem,
  type BuyerDocumentsPanel,
  type BuyerReview
} from "../../../../shared/real-estate/buyer-documents";
import "./batch-a.scss";

export interface ReBuyerDocumentsProps {
  orderId?: number;
}

const QUAL_KEYS = ["PENDING", "PASSED", "MISSING", "REJECTED"] as const;
const PURPOSE_KEYS = Object.keys(buyerPurposes);
const KIND_KEYS = Object.keys(buyerKinds);
const MORTGAGE_KEYS = Object.keys(buyerReviews);
const DAY_OPTIONS = [1, 7, 30, 90];

export function ReBuyerDocuments({ orderId }: ReBuyerDocumentsProps) {
  const eligible = useMemo(
    () => ["trade", "cashier", "cash_review", "service"].some((a) => hasReAction(a)),
    []
  );
  const [selectedOrder, setSelectedOrder] = useState<number | undefined>(undefined);
  const [granted, setGranted] = useState<BuyerDocumentAccess[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<BuyerDocumentsPanel | undefined>(undefined);
  const [buyer, setBuyer] = useState("");
  const [kind, setKind] = useState("IDENTITY");
  const [basis, setBasis] = useState("");
  const [selectedPath, setSelectedPath] = useState("");
  const [requestId, setRequestId] = useState("");
  const [staff, setStaff] = useState<Array<{ id: number; label: string }>>([]);
  const [staffId, setStaffId] = useState<number | undefined>(undefined);
  const [grantId, setGrantId] = useState<number | undefined>(undefined);
  const [purpose, setPurpose] = useState("MORTGAGE");
  const [days, setDays] = useState(7);
  const [review, setReview] = useState<BuyerReview>({
    buyerRef: "",
    qualification: "PENDING",
    mortgageReview: "PENDING",
    missing: ""
  });
  const [preview, setPreview] = useState("");
  const [previewMime, setPreviewMime] = useState("");

  const effectiveOrderId = orderId || selectedOrder;
  const path = effectiveOrderId ? `/api/real-estate/orders/${effectiveOrderId}/buyer-documents` : "";

  const dispose = useCallback(() => {
    setPreview((prev) => {
      if (prev && process.env.TARO_ENV !== "weapp" && typeof URL !== "undefined" && prev.startsWith("blob:")) {
        URL.revokeObjectURL(prev);
      }
      return "";
    });
    setPreviewMime("");
  }, []);

  useEffect(() => {
    dispose();
    setOpen(false);
    setPanel(undefined);
    setBuyer("");
  }, [orderId, dispose]);

  useEffect(() => () => dispose(), [dispose]);

  const initReviewFor = useCallback((p: BuyerDocumentsPanel | undefined, bRef: string) => {
    const stored = p?.reviews.find((r) => r.buyerRef === bRef);
    setReview(stored ? { ...stored } : { buyerRef: bRef, qualification: "PENDING", mortgageReview: "PENDING", missing: "" });
  }, []);

  const load = useCallback(
    async (overrideOrderId?: number) => {
      const targetId = overrideOrderId ?? effectiveOrderId;
      if (!targetId) return;
      const data = await request<BuyerDocumentsPanel>({
        url: `/api/real-estate/orders/${targetId}/buyer-documents`,
        method: "GET",
        silent: true
      });
      setPanel(data);
      const nextBuyer = data.buyers.some((b) => b.ref === buyer) ? buyer : data.buyers[0]?.ref || "";
      setBuyer(nextBuyer);
      initReviewFor(data, nextBuyer);
    },
    [effectiveOrderId, buyer, initReviewFor]
  );

  const act = async (job: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await job();
    } catch (e: any) {
      setError(e?.message || e?.errMsg || "操作失败，请重试");
    } finally {
      setBusy(false);
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next) {
      void act(async () => {
        if (orderId) {
          await load(orderId);
          return;
        }
        setSelectedOrder(undefined);
        const list = await request<BuyerDocumentAccess[]>({
          url: "/api/real-estate/buyer-document-authorizations",
          method: "GET",
          silent: true
        });
        setGranted(list || []);
        if (list?.length === 1) {
          setSelectedOrder(list[0].orderId);
          await load(list[0].orderId);
        }
      });
    } else {
      dispose();
      setPanel(undefined);
      setSelectedPath("");
      setBasis("");
    }
  };

  const choose = () => {
    void Taro.chooseImage({
      count: 1,
      sizeType: ["original"],
      success: (r) => {
        const f = r.tempFilePaths?.[0];
        if (f) {
          setSelectedPath(f);
          setRequestId(`${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
        }
      }
    });
  };

  const send = async () => {
    if (!path) return;
    await uploadFile({
      url: path,
      filePath: selectedPath,
      formData: { buyerRef: buyer, kind, basis: basis.trim(), requestId }
    });
    setSelectedPath("");
    setBasis("");
    await load();
    void Taro.showToast({ title: "材料已归档", icon: "success" });
  };

  const saveReview = async () => {
    if (!path) return;
    await request({ url: `${path}/review`, method: "PUT", data: { ...review, buyerRef: buyer } });
    await load();
    void Taro.showToast({ title: "核验已保存", icon: "success" });
  };

  const viewDoc = async (d: BuyerDocumentItem, use: string) => {
    if (!path) return;
    dispose();
    const url = resolveMobileFileUrl(`${path}/${d.id}/content?purpose=${encodeURIComponent(use)}`);
    if (process.env.TARO_ENV !== "weapp" && typeof fetch === "function") {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${getMobileToken()}`,
        "X-Tenant-Id": getMobileTenantId(),
        "X-Tenant-Code": getMobileTenantCode()
      };
      const res = await fetch(url, { headers, cache: "no-store" });
      if (!res.ok) throw new Error("此材料的调阅授权已经结束");
      const blob = await res.blob();
      setPreview(URL.createObjectURL(blob));
      setPreviewMime(d.mediaType);
    } else {
      const dl = await Taro.downloadFile({
        url,
        header: {
          Authorization: `Bearer ${getMobileToken()}`,
          "X-Tenant-Id": getMobileTenantId(),
          "X-Tenant-Code": getMobileTenantCode()
        }
      });
      if (dl.statusCode !== 200) throw new Error("此材料的调阅授权已结束");
      setPreview(dl.tempFilePath);
      setPreviewMime(d.mediaType);
      if (d.mediaType === "application/pdf") {
        void Taro.openDocument({ filePath: dl.tempFilePath, fileType: "pdf" });
      }
    }
  };

  const openGrant = async (d: BuyerDocumentItem) => {
    if (!path) return;
    const list = await request<Array<{ id: number; label: string }>>({ url: `${path}/staff`, method: "GET", silent: true });
    setStaff(list || []);
    setStaffId(undefined);
    setGrantId(d.id);
  };

  const submitGrant = async (d: BuyerDocumentItem) => {
    if (!path || !staffId) return;
    const to = new Date();
    to.setDate(to.getDate() + Number(days));
    const until = new Date(to.getTime() - to.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    await request({ url: `${path}/${d.id}/grants`, method: "POST", data: { userId: staffId, purpose, until } });
    setGrantId(undefined);
    await load();
  };

  const revoke = async (doc: number, grant?: number) => {
    if (!path) return;
    const res = await Taro.showModal({
      title: grant ? "撤回员工授权" : "撤回材料",
      content: grant ? "该员工将无法通过此用途查看。" : "所有经办人将无法再次调阅此材料。",
      confirmText: "撤回"
    });
    if (!res.confirm) return;
    await request({
      url: `${path}/${doc}${grant ? `/grants/${grant}` : "/revoke"}`,
      method: grant ? "DELETE" : "POST"
    });
    dispose();
    await load();
  };

  if (!eligible) return null;

  const items = panel?.items.filter((d) => d.buyerRef === buyer) || [];
  const mayReview = Boolean(panel?.canManage || items.some((d) => d.purposes.includes("MORTGAGE")));
  const buyerName = panel?.buyers.find((b) => b.ref === buyer)?.name || "选择买受人";

  return (
    <View className="evidence">
      <Button size="mini" onClick={toggle}>
        {open ? "收起买受人材料" : orderId ? "买受人证件和授权材料" : "授权给我的合同材料"}
      </Button>

      {open && (
        <View className="ev-form">
          {!orderId && granted.length > 0 && (
            <Picker
              mode="selector"
              range={granted.map((g) => `${g.orderNo} · ${buyerPurposes[g.purpose] || g.purpose}`)}
              value={Math.max(0, granted.findIndex((g) => g.orderId === selectedOrder))}
              onChange={(e) => {
                const picked = granted[Number(e.detail.value)];
                if (picked) {
                  setSelectedOrder(picked.orderId);
                  void act(() => load(picked.orderId));
                }
              }}
            >
              <View className="ev-control">
                {granted.find((g) => g.orderId === selectedOrder)?.orderNo || "选择获授权合同"}　›
              </View>
            </Picker>
          )}
          {!orderId && !granted.length && !busy && !error && <Text>当前没有待调阅的合同材料。</Text>}
          {error ? <Text className="ev-error">{error}</Text> : null}
          {error && !panel && !busy && <Button onClick={() => void act(() => load())}>重新读取</Button>}
          {busy && <Text>处理中…</Text>}

          {panel?.buyers.length ? (
            <>
              <Picker
                mode="selector"
                range={panel.buyers.map((b) => `${b.name} · ${buyerRoles[b.role] || b.role}`)}
                value={Math.max(0, panel.buyers.findIndex((b) => b.ref === buyer))}
                onChange={(e) => {
                  const next = panel.buyers[Number(e.detail.value)]?.ref || "";
                  dispose();
                  setBuyer(next);
                  initReviewFor(panel, next);
                  setSelectedPath("");
                  setBasis("");
                  setGrantId(undefined);
                }}
              >
                <View className="ev-control">合同主体　{buyerName}　›</View>
              </Picker>

              {(mayReview || panel.reviews.some((r) => r.buyerRef === buyer)) && (
                <>
                  <Text className="ev-heading">资格与按揭预审</Text>
                  <Picker
                    disabled={!mayReview}
                    mode="selector"
                    range={QUAL_KEYS.map((k) => buyerReviews[k])}
                    value={Math.max(0, QUAL_KEYS.indexOf(review.qualification as (typeof QUAL_KEYS)[number]))}
                    onChange={(e) => setReview((r) => ({ ...r, qualification: QUAL_KEYS[Number(e.detail.value)] }))}
                  >
                    <View className="ev-control">购房资格　{buyerReviews[review.qualification]}　›</View>
                  </Picker>
                  <Picker
                    disabled={!mayReview}
                    mode="selector"
                    range={MORTGAGE_KEYS.map((k) => buyerReviews[k])}
                    value={Math.max(0, MORTGAGE_KEYS.indexOf(review.mortgageReview))}
                    onChange={(e) => setReview((r) => ({ ...r, mortgageReview: MORTGAGE_KEYS[Number(e.detail.value)] }))}
                  >
                    <View className="ev-control">按揭预审　{buyerReviews[review.mortgageReview]}　›</View>
                  </Picker>
                  <Input
                    value={review.missing || ""}
                    disabled={!mayReview}
                    maxlength={500}
                    className="ev-control"
                    placeholder="需补交的材料"
                    onInput={(e) => setReview((r) => ({ ...r, missing: e.detail.value }))}
                  />
                  {mayReview && (
                    <Button size="mini" disabled={busy} onClick={() => void act(saveReview)}>
                      保存核验
                    </Button>
                  )}
                </>
              )}

              <Text className="ev-heading">已归档材料</Text>
              {!items.length && <Text>该买受人暂无材料。</Text>}

              {items.map((d) => (
                <View key={d.id} className="ev-form">
                  <Text>
                    {buyerKinds[d.kind] || d.kind} · {materialStatus[d.status] || d.status}
                  </Text>
                  <View className="ev-actions">
                    {d.purposes.map((use) => (
                      <Button key={use} size="mini" disabled={busy} onClick={() => void act(() => viewDoc(d, use))}>
                        {buyerPurposes[use] || use}查看
                      </Button>
                    ))}
                    {panel.canManage && d.status === "ACTIVE" && (
                      <>
                        <Button size="mini" onClick={() => void act(() => openGrant(d))}>
                          授权给员工
                        </Button>
                        <Button size="mini" onClick={() => void act(() => revoke(d.id))}>
                          撤回材料
                        </Button>
                      </>
                    )}
                  </View>
                  {(d.grants || []).map((g) => (
                    <View key={g.id}>
                      <Text>
                        {g.staffName} · {buyerPurposes[g.purpose] || g.purpose} · 至 {g.allowedUntil.slice(0, 10)}
                      </Text>
                      <Button size="mini" onClick={() => void act(() => revoke(d.id, g.id))}>
                        撤回授权
                      </Button>
                    </View>
                  ))}
                  {grantId === d.id && (
                    <View className="ev-form">
                      <Picker
                        mode="selector"
                        range={staff}
                        rangeKey="label"
                        value={Math.max(0, staff.findIndex((u) => u.id === staffId))}
                        onChange={(e) => setStaffId(staff[Number(e.detail.value)]?.id)}
                      >
                        <View className="ev-control">
                          {staff.find((u) => u.id === staffId)?.label || "选择本店员工"}　›
                        </View>
                      </Picker>
                      <Picker
                        mode="selector"
                        range={PURPOSE_KEYS.map((k) => buyerPurposes[k])}
                        value={Math.max(0, PURPOSE_KEYS.indexOf(purpose))}
                        onChange={(e) => setPurpose(PURPOSE_KEYS[Number(e.detail.value)] || "MORTGAGE")}
                      >
                        <View className="ev-control">{buyerPurposes[purpose] || purpose}　›</View>
                      </Picker>
                      <Picker
                        mode="selector"
                        range={["1天", "7天", "30天", "90天"]}
                        value={Math.max(0, DAY_OPTIONS.indexOf(days))}
                        onChange={(e) => setDays(DAY_OPTIONS[Number(e.detail.value)] || 7)}
                      >
                        <View className="ev-control">有效 {days} 天　›</View>
                      </Picker>
                      <Button disabled={busy || !staffId} onClick={() => void act(() => submitGrant(d))}>
                        确认授权
                      </Button>
                    </View>
                  )}
                </View>
              ))}

              {preview && (
                <View className="ev-form">
                  {previewMime.startsWith("image/") && <Image mode="widthFix" src={preview} style={{ width: "100%" }} />}
                  <Button size="mini" onClick={dispose}>
                    结束调阅
                  </Button>
                </View>
              )}

              {panel.canManage && (
                <>
                  <Text className="ev-heading">上传材料</Text>
                  <Picker
                    mode="selector"
                    range={KIND_KEYS.map((k) => buyerKinds[k])}
                    value={Math.max(0, KIND_KEYS.indexOf(kind))}
                    onChange={(e) => setKind(KIND_KEYS[Number(e.detail.value)] || "IDENTITY")}
                  >
                    <View className="ev-control">{buyerKinds[kind] || kind}　›</View>
                  </Picker>
                  <Input
                    value={basis}
                    maxlength={256}
                    className="ev-control"
                    placeholder="客户书面授权号或同意记录号"
                    onInput={(e) => setBasis(e.detail.value)}
                  />
                  <Button size="mini" onClick={choose}>
                    {selectedPath ? "重新选择材料" : "选择图片/文件"}
                  </Button>
                  {selectedPath ? <Text>已选择材料，可提交归档。</Text> : null}
                  <Button
                    type="primary"
                    disabled={busy || !selectedPath || !basis.trim()}
                    onClick={() => void act(send)}
                  >
                    归档到当前买受人
                  </Button>
                </>
              )}
            </>
          ) : panel ? (
            <Text>{panel.canManage ? "请先登记合同买受人。" : "没有授权给你的买受人材料。"}</Text>
          ) : null}
        </View>
      )}
    </View>
  );
}

export default ReBuyerDocuments;
