import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { toast } from "sonner";
import { http } from "@saas-basics/core-sdk/http";
import {
  Button,
  ConfirmDialog,
  InlineAlert,
  Input,
  ModalDialog,
  Select
} from "@saas-basics/ui";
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
} from "../../../../../shared/real-estate/buyer-documents";
import { SENTINEL_NONE, errMsg, useCurrentAuth } from "./_shared";

export interface ReBuyerDocumentsProps {
  orderId?: number;
}

export function ReBuyerDocuments({ orderId }: ReBuyerDocumentsProps) {
  const { user, hasPermission } = useCurrentAuth();
  const eligible = ["trade", "cashier", "cash_review", "service"].some((a) =>
    hasPermission("biz_real_estate:" + a)
  );
  const account = `${user?.tenantId ?? ""}:${user?.userId ?? ""}`;
  const accountRef = useRef(account);
  accountRef.current = account;

  const [open, setOpen] = useState(false);
  const openRef = useRef(open);
  openRef.current = open;

  const [selectedOrder, setSelectedOrder] = useState<number | undefined>(undefined);
  const [granted, setGranted] = useState<BuyerDocumentAccess[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [panel, setPanel] = useState<BuyerDocumentsPanel | undefined>(undefined);

  const [buyer, setBuyer] = useState("");
  const [kind, setKind] = useState("IDENTITY");
  const [basis, setBasis] = useState("");
  const [file, setFile] = useState<File | undefined>(undefined);
  const [requestId, setRequestId] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [review, setReview] = useState<BuyerReview>({
    buyerRef: "",
    qualification: "PENDING",
    mortgageReview: "PENDING",
    missing: ""
  });

  const [staff, setStaff] = useState<Array<{ id: number; label: string; deptName?: string }>>([]);
  const [staffKeyword, setStaffKeyword] = useState("");
  const [grantee, setGrantee] = useState<number | undefined>(undefined);
  const [purpose, setPurpose] = useState("MORTGAGE");
  const [validDays, setValidDays] = useState(7);
  const [grantDoc, setGrantDoc] = useState<number | undefined>(undefined);

  const [revokeConfirm, setRevokeConfirm] = useState<{ rowId: number; grantId?: number } | null>(null);

  const activeOrderId = orderId || selectedOrder;
  const url = activeOrderId ? `/real-estate/orders/${activeOrderId}/buyer-documents` : "";

  const rows = useMemo(() => panel?.items.filter((d) => d.buyerRef === buyer) || [], [panel, buyer]);
  const editable = useMemo(
    () => Boolean(panel?.canManage || rows.some((d) => d.purposes.includes("MORTGAGE"))),
    [panel, rows]
  );

  useEffect(() => {
    setOpen(false);
    setPanel(undefined);
    setGranted([]);
    setFile(undefined);
  }, [account]);

  useEffect(() => {
    setPanel(undefined);
    setOpen(false);
    setError("");
    setBuyer("");
  }, [orderId]);

  useEffect(() => {
    const saved = panel?.reviews.find((r) => r.buyerRef === buyer);
    setReview(saved ? { ...saved } : { buyerRef: buyer, qualification: "PENDING", mortgageReview: "PENDING", missing: "" });
    setGrantDoc(undefined);
    setFile(undefined);
    setBasis("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [buyer, panel]);

  const loadForOrder = useCallback(async (targetOrderId?: number) => {
    const oid = targetOrderId ?? orderId ?? selectedOrder;
    if (!oid) return;
    const r = await http.get(`/real-estate/orders/${oid}/buyer-documents`);
    const nextPanel: BuyerDocumentsPanel = r.data.data;
    setPanel(nextPanel);
    setBuyer((prev) => (nextPanel?.buyers.some((b) => b.ref === prev) ? prev : nextPanel?.buyers[0]?.ref || ""));
  }, [orderId, selectedOrder]);

  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(errMsg(e, "操作失败，请重试"));
    } finally {
      setBusy(false);
    }
  };

  const enter = () => {
    setOpen(true);
    setSelectedOrder(undefined);
    setPanel(undefined);
    void act(async () => {
      if (orderId) {
        await loadForOrder(orderId);
        return;
      }
      const list: BuyerDocumentAccess[] = (await http.get("/real-estate/buyer-document-authorizations")).data.data || [];
      setGranted(list);
      if (list.length === 1) {
        setSelectedOrder(list[0].orderId);
        await loadForOrder(list[0].orderId);
      }
    });
  };

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    setFile(e.target.files?.[0]);
    setRequestId(crypto.randomUUID());
  };

  const upload = async () => {
    if (!file || !basis.trim() || !url) return;
    const data = new FormData();
    data.set("file", file);
    data.set("buyerRef", buyer);
    data.set("kind", kind);
    data.set("basis", basis.trim());
    data.set("requestId", requestId || crypto.randomUUID());
    await http.post(url, data, { timeout: 60000 });
    setFile(undefined);
    setBasis("");
    if (fileInputRef.current) fileInputRef.current.value = "";
    await loadForOrder();
    toast.success("材料已归档");
  };

  const saveReview = async () => {
    if (!url) return;
    await http.put(`${url}/review`, { ...review, buyerRef: buyer });
    await loadForOrder();
    toast.success("核验记录已保存");
  };

  const download = async (row: BuyerDocumentItem, use: string) => {
    if (!url) return;
    const who = accountRef.current;
    const r = await http.get<Blob>(`${url}/${row.id}/content`, {
      params: { purpose: use },
      responseType: "blob",
      protectBinaryQuery: true
    });
    if (who !== accountRef.current || !openRef.current) return;
    if (r.data.type.split(";")[0] !== row.mediaType) {
      throw new Error("材料调阅未成功，请重新核对授权");
    }
    const ext = ({ "image/png": "png", "image/jpeg": "jpg" } as Record<string, string>)[row.mediaType] || "pdf";
    const link = document.createElement("a");
    link.href = URL.createObjectURL(r.data);
    link.download = `${buyerKinds[row.kind] || row.kind}-${row.id}.${ext}`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };

  const staffSearch = async (kw = "") => {
    if (!url) return;
    const r = await http.get(`${url}/staff`, { params: { keyword: kw } });
    setStaff(r.data.data || []);
  };

  const showGrant = async (row: BuyerDocumentItem) => {
    setGrantDoc(row.id);
    setGrantee(undefined);
    setStaffKeyword("");
    await staffSearch("");
  };

  const grant = async (row: BuyerDocumentItem) => {
    if (!grantee || !url) return;
    const date = new Date();
    date.setDate(date.getDate() + validDays);
    const until = new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
    await http.post(`${url}/${row.id}/grants`, { userId: grantee, purpose, until });
    setGrantDoc(undefined);
    await loadForOrder();
    toast.success("已设置材料授权");
  };

  const confirmRevoke = async () => {
    if (!revokeConfirm || !url) return;
    const { rowId, grantId } = revokeConfirm;
    setRevokeConfirm(null);
    await act(async () => {
      if (grantId) await http.delete(`${url}/${rowId}/grants/${grantId}`);
      else await http.post(`${url}/${rowId}/revoke`);
      await loadForOrder();
    });
  };

  if (!eligible) return null;

  return (
    <>
      <Button type="button" variant="outline" size="xs" onClick={enter}>
        {orderId ? "买受人证件和授权材料" : "授权给我的合同材料"}
      </Button>

      <ModalDialog open={open} onOpenChange={setOpen} title="买受人材料" maxWidth="700px">
        <div className="flex flex-col gap-4 text-xs">
          {!orderId && granted.length > 0 ? (
            <div className="flex flex-col gap-1">
              <span className="font-medium text-fg-secondary">选择获授权的合同</span>
              <Select
                size="sm"
                value={selectedOrder ? String(selectedOrder) : SENTINEL_NONE}
                onValueChange={(v) => {
                  const id = v === SENTINEL_NONE ? undefined : Number(v);
                  setSelectedOrder(id);
                  if (id) void act(() => loadForOrder(id));
                }}
                options={[
                  { value: SENTINEL_NONE, label: "选择合同与用途" },
                  ...granted.map((g) => ({
                    value: String(g.orderId),
                    label: `${g.orderNo} · ${buyerPurposes[g.purpose] || g.purpose}`
                  }))
                ]}
              />
            </div>
          ) : !orderId && !busy && !error ? (
            <p className="text-fg-secondary">当前没有待调阅的合同材料。</p>
          ) : null}

          {error && (
            <div className="flex flex-col gap-2">
              <InlineAlert tone="danger" title={error} />
              {!panel && !busy && (
                <div>
                  <Button variant="outline" size="xs" onClick={() => void act(() => loadForOrder())}>
                    重新读取
                  </Button>
                </div>
              )}
            </div>
          )}

          {panel?.buyers.length ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1">
                <span className="font-medium text-fg-secondary">合同主体</span>
                <Select
                  size="sm"
                  value={buyer}
                  onValueChange={setBuyer}
                  options={panel.buyers.map((person) => ({
                    value: person.ref,
                    label: `${person.name} · ${buyerRoles[person.role] || person.role}`
                  }))}
                />
              </div>

              {(editable || panel.reviews.some((r) => r.buyerRef === buyer)) && (
                <section className="flex flex-col gap-2.5 border-t border-line-subtle pt-3">
                  <h3 className="text-[13px] font-semibold text-fg">资格与按揭预审</h3>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <div className="flex flex-col gap-1">
                      <span className="font-medium text-fg-secondary">购房资格</span>
                      <Select
                        size="sm"
                        disabled={!editable}
                        value={review.qualification}
                        onValueChange={(v) => setReview((r) => ({ ...r, qualification: v }))}
                        options={["PENDING", "PASSED", "MISSING", "REJECTED"].map((k) => ({
                          value: k,
                          label: buyerReviews[k] || k
                        }))}
                      />
                    </div>
                    <div className="flex flex-col gap-1">
                      <span className="font-medium text-fg-secondary">按揭预审</span>
                      <Select
                        size="sm"
                        disabled={!editable}
                        value={review.mortgageReview}
                        onValueChange={(v) => setReview((r) => ({ ...r, mortgageReview: v }))}
                        options={Object.entries(buyerReviews).map(([k, label]) => ({ value: k, label }))}
                      />
                    </div>
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-fg-secondary">待补材料</span>
                    <Input
                      readOnly={!editable}
                      maxLength={500}
                      value={review.missing || ""}
                      onChange={(e) => setReview((r) => ({ ...r, missing: e.target.value }))}
                      placeholder="例如近六个月收入证明"
                    />
                  </label>
                  {editable && (
                    <div>
                      <Button variant="outline" size="xs" disabled={busy} onClick={() => void act(saveReview)}>
                        保存核验
                      </Button>
                    </div>
                  )}
                </section>
              )}

              <section className="flex flex-col gap-2.5 border-t border-line-subtle pt-3">
                <h3 className="text-[13px] font-semibold text-fg">已归档材料</h3>
                {!rows.length ? (
                  <p className="text-fg-muted">该买受人暂无材料。</p>
                ) : (
                  rows.map((row) => (
                    <article key={row.id} className="rounded-lg border border-line-subtle bg-surface-subtle/40 p-2.5">
                      <div className="font-medium text-fg">
                        <strong>{buyerKinds[row.kind] || row.kind}</strong> · {materialStatus[row.status] || row.status} ·{" "}
                        {row.uploadedAt.slice(0, 10)}
                      </div>
                      <div className="my-2 flex flex-wrap items-center gap-1.5">
                        {row.purposes.map((use) => (
                          <Button
                            key={use}
                            size="xs"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void act(() => download(row, use))}
                          >
                            {buyerPurposes[use] || use}下载
                          </Button>
                        ))}
                        {panel.canManage && row.status === "ACTIVE" && (
                          <>
                            <Button size="xs" variant="soft" disabled={busy} onClick={() => void act(() => showGrant(row))}>
                              授权给员工
                            </Button>
                            <Button
                              size="xs"
                              variant="dangerOutline"
                              onClick={() => setRevokeConfirm({ rowId: row.id })}
                            >
                              撤回材料
                            </Button>
                          </>
                        )}
                      </div>

                      {row.grants.map((g) => (
                        <div key={g.id} className="flex items-center justify-between py-0.5 text-[11px] text-fg-secondary">
                          <span>
                            {g.staffName} · {buyerPurposes[g.purpose] || g.purpose} · 至 {g.allowedUntil.slice(0, 10)}
                          </span>
                          <Button
                            variant="link"
                            size="xs"
                            onClick={() => setRevokeConfirm({ rowId: row.id, grantId: g.id })}
                          >
                            撤回授权
                          </Button>
                        </div>
                      ))}

                      {grantDoc === row.id && (
                        <div className="mt-2.5 flex flex-col gap-2 rounded-lg border border-line bg-surface p-2.5">
                          <div className="flex items-center gap-1.5">
                            <Input
                              className="h-8 flex-1 text-xs"
                              value={staffKeyword}
                              onChange={(e) => setStaffKeyword(e.target.value)}
                              placeholder="搜索本店员工"
                            />
                            <Button size="xs" variant="outline" onClick={() => void staffSearch(staffKeyword)}>
                              搜员工
                            </Button>
                          </div>
                          <Select
                            size="sm"
                            value={grantee ? String(grantee) : SENTINEL_NONE}
                            onValueChange={(v) => setGrantee(v === SENTINEL_NONE ? undefined : Number(v))}
                            options={[
                              { value: SENTINEL_NONE, label: "选择授权员工" },
                              ...staff.map((u) => ({ value: String(u.id), label: u.label }))
                            ]}
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <div className="flex flex-col gap-1">
                              <span className="text-[11px] text-fg-secondary">使用用途</span>
                              <Select
                                size="sm"
                                value={purpose}
                                onValueChange={setPurpose}
                                options={Object.entries(buyerPurposes).map(([k, label]) => ({ value: k, label }))}
                              />
                            </div>
                            <label className="flex flex-col gap-1">
                              <span className="text-[11px] text-fg-secondary">有效天数</span>
                              <Input
                                type="number"
                                className="h-8 text-xs"
                                min={1}
                                max={90}
                                value={validDays}
                                onChange={(e) => setValidDays(Math.max(1, Math.min(90, Number(e.target.value) || 7)))}
                              />
                            </label>
                          </div>
                          <div>
                            <Button
                              size="xs"
                              variant="primary"
                              disabled={busy || !grantee}
                              onClick={() => void act(() => grant(row))}
                            >
                              确认授权
                            </Button>
                          </div>
                        </div>
                      )}
                    </article>
                  ))
                )}
              </section>

              {panel.canManage && (
                <section className="flex flex-col gap-2.5 border-t border-line-subtle pt-3">
                  <h3 className="text-[13px] font-semibold text-fg">上传材料</h3>
                  <div className="flex flex-col gap-1">
                    <span className="font-medium text-fg-secondary">材料类型</span>
                    <Select
                      size="sm"
                      value={kind}
                      onValueChange={setKind}
                      options={Object.entries(buyerKinds).map(([k, name]) => ({ value: k, label: name }))}
                    />
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="font-medium text-fg-secondary">客户授权凭据</span>
                    <Input
                      value={basis}
                      maxLength={256}
                      onChange={(e) => setBasis(e.target.value)}
                      placeholder="填写书面授权编号或同意记录编号"
                    />
                  </label>
                  <div className="flex flex-col gap-1">
                    <span className="font-medium text-fg-secondary">选择文件（PDF、JPG、PNG，最大 8 MB）</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="button" variant="outline" size="xs" onClick={() => fileInputRef.current?.click()}>
                        选择附件
                      </Button>
                      <span className="text-fg-secondary">{file ? file.name : "未选择文件"}</span>
                    </div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      className="hidden"
                      onChange={pick}
                    />
                  </div>
                  <div>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={busy || !file || !basis.trim() || file.size > 8 * 1024 * 1024}
                      onClick={() => void act(upload)}
                    >
                      归档到当前买受人
                    </Button>
                  </div>
                </section>
              )}
            </div>
          ) : panel ? (
            <p className="text-fg-secondary">
              {panel.canManage ? "请先在成交单登记买受人。" : "没有授权给你的买受人材料。"}
            </p>
          ) : busy ? (
            <p className="sb-delayed-loading text-fg-muted">正在读取材料…</p>
          ) : null}
        </div>
      </ModalDialog>

      <ConfirmDialog
        open={Boolean(revokeConfirm)}
        onOpenChange={(o) => {
          if (!o) setRevokeConfirm(null);
        }}
        title="确认撤回"
        description={
          revokeConfirm?.grantId
            ? "撤回后，该员工将不能再按此用途下载材料。"
            : "撤回后，所有经办人将不能再下载这份材料。"
        }
        confirmLabel="撤回"
        danger
        onConfirm={confirmRevoke}
      />
    </>
  );
}
