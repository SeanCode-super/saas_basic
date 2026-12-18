import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Input, Label, Picker, Radio, RadioGroup, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { ReTradeChoice } from "./ReTradeChoice";
import {
  apiGetReProject,
  apiGetRealEstateOpportunityDetail,
  apiListReProjects,
  apiListRealEstateOpportunities,
  apiTradeRoomOptions
} from "@/services/real-estate";
import { mobileWorkUrl } from "@/utils/re-navigation";
import { request } from "@/services/request";
import { roomTypes, saleableRoom } from "../../../../shared/real-estate/project";

export interface ReMobileQuoteFormProps {
  opportunityId?: number;
  projectId?: number;
  unitId?: number;
  directoryPaths?: string[];
  onSaved: (row: any) => void;
  onCancel: () => void;
}

function includeRow(rows: any[], row: any, id?: number) {
  return row && row.id === id && !rows.some((r) => r.id === id) ? [row, ...rows] : rows;
}

function isMoney(value: string): boolean {
  return /^(0|[1-9]\d*)(\.\d{1,2})?$/.test(value || "0");
}

export function ReMobileQuoteForm({
  opportunityId,
  projectId,
  unitId: initialUnitId,
  directoryPaths,
  onSaved,
  onCancel
}: ReMobileQuoteFormProps) {
  const [opportunities, setOpportunities] = useState<any[]>([]);
  const [projects, setProjects] = useState<any[]>([]);
  const [units, setUnits] = useState<any[]>([]);
  const [opportunity, setOpportunity] = useState<number | undefined>(opportunityId);
  const [project, setProject] = useState<any>(undefined);
  const [unitId, setUnitId] = useState<number | undefined>(initialUnitId);
  const [discount, setDiscount] = useState("0");
  const [storeSubsidy, setStoreSubsidy] = useState("");
  const [parkingAllowance, setParkingAllowance] = useState("");
  const [costBearer, setCostBearer] = useState("DEVELOPER");
  const [expiry, setExpiry] = useState("");
  const [completed, setCompleted] = useState(false);
  const [clientSearch, setClientSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [roomLoading, setRoomLoading] = useState(false);
  const [error, setError] = useState("");
  const [moreRooms, setMoreRooms] = useState(false);
  const [roomSearch, setRoomSearch] = useState("");

  const roomVersionRef = useRef(0);
  const clientQueryRef = useRef(0);
  const projectQueryRef = useRef(0);

  const chosenUnit = useMemo(() => units.find((row) => row.id === unitId), [units, unitId]);
  const customers = useMemo(
    () => opportunities.map((row) => ({ id: row.id, label: row.title, note: row.opportunityCode })),
    [opportunities]
  );
  const schemes = useMemo(
    () => projects.map((row) => ({ id: row.id, label: row.projectName, note: row.city })),
    [projects]
  );
  const rooms = useMemo(
    () =>
      units
        .filter((row) => saleableRoom(row, project))
        .map((row) => ({
          id: row.id,
          label: row.unitLabel,
          note: [
            roomTypes[row.productType] || row.productType,
            row.layoutText,
            `${Number(row.totalPrice).toLocaleString()} ${row.currency}`
          ]
            .filter(Boolean)
            .join(" · ")
        })),
    [units, project]
  );

  const total = Math.round((Number(chosenUnit?.totalPrice || 0) - Number(discount || 0)) * 100) / 100;
  const currencyLabel = chosenUnit?.currency && chosenUnit.currency !== "CNY" ? chosenUnit.currency : "元";

  const findClients = useCallback(async (q: string) => {
    setClientSearch(q);
    const v = ++clientQueryRef.current;
    try {
      const rows = await apiListRealEstateOpportunities({ keyword: q });
      if (v === clientQueryRef.current) {
        setOpportunities((prev) =>
          includeRow(
            (rows || []).filter((r) => !r.summaryRestricted),
            prev.find((r) => r.id === opportunity),
            opportunity
          )
        );
      }
    } catch (e: any) {
      setError(e?.message || "读取客户失败");
    }
  }, [opportunity]);

  const findProjects = useCallback(async (q: string) => {
    setProjectSearch(q);
    const v = ++projectQueryRef.current;
    try {
      const rows = await apiListReProjects({ keyword: q, size: 50 });
      if (v === projectQueryRef.current) {
        setProjects((prev) =>
          includeRow(
            (rows || []).filter((r: any) => r.saleStatus === "ON_SALE"),
            prev.find((r) => r.id === project?.id),
            project?.id
          )
        );
      }
    } catch (e: any) {
      setError(e?.message || "读取项目失败");
    }
  }, [project?.id]);

  const findRooms = useCallback(async (projId: number, query: string, append = false, currentUnits: any[] = []) => {
    const seq = ++roomVersionRef.current;
    setRoomSearch(query);
    setRoomLoading(true);
    try {
      const found = await apiTradeRoomOptions(projId, {
        keyword: query,
        beforeId: append ? currentUnits[currentUnits.length - 1]?.id : undefined,
        size: 50
      });
      if (seq !== roomVersionRef.current) return;
      setUnits((prev) => (append ? [...prev, ...(found || [])] : found || []));
      setMoreRooms((found || []).length === 50);
    } catch (e: any) {
      setError(e?.message || "读取房号失败");
    } finally {
      if (seq === roomVersionRef.current) setRoomLoading(false);
    }
  }, []);

  const pickProject = useCallback(
    async (id: number, knownProjects?: any[]) => {
      const target = (knownProjects || projects).find((p) => p.id === id);
      setProject(target);
      setUnitId(undefined);
      setUnits([]);
      setMoreRooms(false);
      if (target) await findRooms(target.id, "", false, []);
    },
    [projects, findRooms]
  );

  useEffect(() => {
    void (async () => {
      try {
        const [cliRows, projRows] = await Promise.all([
          apiListRealEstateOpportunities({ keyword: "" }),
          apiListReProjects({ keyword: "", size: 50 })
        ]);
        let nextClients = (cliRows || []).filter((r) => !r.summaryRestricted);
        let nextProjects = (projRows || []).filter((r: any) => r.saleStatus === "ON_SALE");

        if (opportunityId) {
          const row = nextClients.find((o) => o.id === opportunityId) || (await apiGetRealEstateOpportunityDetail(opportunityId));
          if (row.summaryRestricted) throw new Error("该机会仅开放摘要，不能为客户制单");
          nextClients = includeRow(nextClients, row, opportunityId);
          setOpportunity(opportunityId);
        }
        setOpportunities(nextClients);

        if (projectId) {
          const row = nextProjects.find((p) => p.id === projectId) || (await apiGetReProject(projectId));
          if (row.saleStatus !== "ON_SALE") throw new Error("这个项目已停止销售");
          nextProjects = includeRow(nextProjects, row, projectId);
          setProjects(nextProjects);
          setProject(row);
          const found = await apiTradeRoomOptions(projectId, { keyword: "", size: 50 });
          let nextUnits = found || [];
          if (initialUnitId && !nextUnits.some((r: any) => r.id === initialUnitId)) {
            const [src] = await apiTradeRoomOptions(projectId, { ids: [initialUnitId] });
            if (!src || !saleableRoom(src, row)) throw new Error("该房号当前不可报价，请重新选择");
            nextUnits = includeRow(nextUnits, src, initialUnitId);
          }
          setUnits(nextUnits);
          setMoreRooms((found || []).length === 50);
          setUnitId(initialUnitId);
        } else {
          setProjects(nextProjects);
        }
      } catch (e: any) {
        setError(e?.message || "读取失败，请重试");
      } finally {
        setCompleted(true);
      }
    })();
  }, [opportunityId, projectId, initialUnitId]);

  const save = async () => {
    if (busy || !chosenUnit || !opportunity) return;
    if (![discount, storeSubsidy, parkingAllowance].every(isMoney) || total <= 0) {
      setError("请填写非负金额，保留两位以内小数，实付须大于零");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const row = await request<any>({
        url: "/api/real-estate/quotes",
        method: "POST",
        silent: true,
        data: {
          opportunityId: opportunity,
          unitId,
          discountAmount: Number(discount || 0),
          costBearer,
          storeSubsidyCost: Number(storeSubsidy || 0),
          benefitsJson:
            Number(parkingAllowance) > 0 ? JSON.stringify({ publicParkingAllowance: Number(parkingAllowance) }) : undefined,
          validUntil: expiry ? `${expiry}T23:59:59` : undefined
        }
      });
      onSaved(row);
    } catch (e: any) {
      setError(e?.message || "保存报价单失败");
    } finally {
      setBusy(false);
    }
  };

  const openPage = (d: string, p: string) => {
    if (directoryPaths?.includes(`${d}/${p}`)) {
      void Taro.navigateTo({ url: mobileWorkUrl(d, p) });
    }
  };

  return (
    <View className="trade-form">
      <Text className="trade-title">新建报价</Text>
      <ReTradeChoice
        label="购房机会"
        value={opportunity}
        options={customers}
        remote
        onSearch={(q) => void findClients(q)}
        onChange={(v) => setOpportunity(v)}
      />
      <ReTradeChoice
        label="在售项目"
        value={project?.id}
        options={schemes}
        remote
        onSearch={(q) => void findProjects(q)}
        onChange={(v) => void pickProject(v)}
      />
      <ReTradeChoice
        label="可售房号"
        value={unitId}
        options={rooms}
        remote
        hasMore={moreRooms}
        loading={roomLoading}
        disabled={!project}
        onSearch={(q) => {
          if (project) void findRooms(project.id, q, false, units);
        }}
        onMore={() => {
          if (project) void findRooms(project.id, roomSearch, true, units);
        }}
        onChange={(v) => setUnitId(v)}
      />

      {completed && !error && (!customers.length || !schemes.length || (project && !roomLoading && !rooms.length)) && (
        <View className="qf-callout">
          {!customers.length && (
            <View className="qf-callout-row">
              <Text className="qf-callout-text">
                {clientSearch ? "没有符合搜索条件的购房机会" : "当前暂无可用于报价的客户机会"}
              </Text>
              {!clientSearch && directoryPaths?.includes("customers/opportunities") && (
                <Button className="qf-callout-btn" onClick={() => openPage("customers", "opportunities")}>
                  + 去建档
                </Button>
              )}
            </View>
          )}
          {!schemes.length && (
            <View className="qf-callout-row">
              <Text className="qf-callout-text">
                {projectSearch ? "没有匹配的在售项目" : "当前暂无可见的在售项目"}
              </Text>
              {directoryPaths?.includes("projects/list") && (
                <Button className="qf-callout-btn" onClick={() => openPage("projects", "list")}>
                  查看项目
                </Button>
              )}
            </View>
          )}
          {project && !roomLoading && !rooms.length && (
            <Text className="qf-callout-text">
              {roomSearch ? "没有匹配该房号条件的可售房源" : "该项目当前没有可报价的房源"}
            </Text>
          )}
        </View>
      )}

      {chosenUnit && (
        <View className="qf-price-banner">
          <View>
            <Text className="qf-pb-label">挂牌售价（价格版本 v{chosenUnit.priceVersion}）</Text>
            <Text className="qf-pb-val">¥{Number(chosenUnit.totalPrice).toLocaleString()}</Text>
          </View>
          <Text className="qf-pb-wan">
            {(Number(chosenUnit.totalPrice) / 10000).toFixed(2).replace(/\.00$/, "")}万
          </Text>
        </View>
      )}

      <View className="tf-field">
        <Text>房款优惠（{currencyLabel}）</Text>
        <Input value={discount} type="digit" placeholder="0" onInput={(e) => setDiscount(e.detail.value)} />
      </View>
      <View className="tf-field">
        <Text>门店承担的成本（{currencyLabel}）</Text>
        <Input value={storeSubsidy} type="digit" placeholder="0" onInput={(e) => setStoreSubsidy(e.detail.value)} />
      </View>
      <View className="tf-field">
        <Text>给客户的车位补贴（{currencyLabel}）</Text>
        <Input
          value={parkingAllowance}
          type="digit"
          placeholder="0"
          onInput={(e) => setParkingAllowance(e.detail.value)}
        />
      </View>

      <View className="qf-radio-block">
        <Text className="qf-radio-label">优惠承担方</Text>
        <RadioGroup className="tf-radio-group" onChange={(e) => setCostBearer(e.detail.value)}>
          <Label className="tf-radio-item">
            <Radio value="DEVELOPER" checked={costBearer === "DEVELOPER"} />
            开发商
          </Label>
          <Label className="tf-radio-item">
            <Radio value="STORE" checked={costBearer === "STORE"} />
            门店
          </Label>
        </RadioGroup>
      </View>

      <Picker mode="date" value={expiry} onChange={(e) => setExpiry(String(e.detail.value))}>
        <View className="qf-picker-row">
          <Text>报价有效期</Text>
          <Text className="qf-picker-val">{expiry || "7 天，可更改"} ›</Text>
        </View>
      </Picker>

      {chosenUnit && (
        <View className="qf-payable-bar">
          <Text className="qf-pay-label">客户实付房款</Text>
          <Text className="qf-pay-val">¥{total.toLocaleString()}</Text>
        </View>
      )}

      {error ? <Text className="trade-error">{error}</Text> : null}

      <View className="trade-actions">
        <Button disabled={busy} onClick={onCancel}>
          取消
        </Button>
        <Button type="primary" disabled={busy || !chosenUnit || !opportunity} onClick={() => void save()}>
          保存报价单
        </Button>
      </View>
    </View>
  );
}

export default ReMobileQuoteForm;
