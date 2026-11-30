import rawFields from "../../server/saas-basics-module-real-estate/src/main/resources/real-estate-project-fields.json";

export interface FieldDefinition {
  key: string;
  label: string;
  type: string;
  unit?: string;
  options?: string[];
}
export const projectFieldGroups: { label: string; fields: FieldDefinition[] }[] = rawFields;
export interface BuildingProfile {
  code: string;
  phase?: string;
  useType?: string;
  status?: string;
  permit?: string;
  floors?: number;
  undergroundFloors?: number;
  unitCount?: number;
  elevators?: number;
  homesPerFloor?: number;
  floorHeight?: number;
  structure?: string;
  deliveryDate?: string;
  notes?: string;
}
export interface ProjectDossier { facts: Record<string, string>; buildings: BuildingProfile[] }
export interface ProjectInventory {
  projectId: number; totalUnits: number; availableUnits: number; minPrice?: number; maxPrice?: number;
  roomVersions: number; projectVersion: number;
}
export function inventoryStamp(value?: ProjectInventory) {
  return value ? [value.projectId,value.projectVersion,value.roomVersions,value.totalUnits,value.availableUnits,value.minPrice,value.maxPrice].join("/") : "";
}

export async function collectMapPages<T extends {id:number}>(read:(beforeId?:number)=>Promise<T[]>) {
  const projects:T[]=[];
  let cursor:number|undefined;
  while (true) {
    const page=await read(cursor);
    if (!page.length) return projects;
    const next=page[page.length-1].id;
    if(cursor!==undefined && next>=cursor)throw new Error("楼盘地图分页未推进，请刷新重试");
    projects.push(...page);
    if(page.length<200)return projects;
    cursor=next;
  }
}
export interface ModelNode {
  key: string;
  buildingCode?: string;
  x: number;
  z: number;
  width: number;
  depth: number;
  angle: number;
  floors?: number;
  verified: boolean;
}
export interface Sandtable { assetId: number; width: number; height: number; nodes: ModelNode[] }

export function dossierFloorCounts(buildings: readonly BuildingProfile[] = []) {
  const counts = new Map<string, number | undefined>();
  for (const building of buildings) {
    const code = building.code?.trim();
    if (!code) continue;
    const floors = building.floors;
    const valid = typeof floors === "number" && Number.isInteger(floors) && floors >= 1 && floors <= 200;
    // An old register can repeat a building number across phases. A label alone cannot disambiguate it.
    counts.set(code, !counts.has(code) && valid ? floors : undefined);
  }
  return counts;
}

export function modelWithDossierFloors(model: Sandtable, counts: ReadonlyMap<string, number | undefined>): Sandtable {
  return {...model, nodes: model.nodes.map(node => {
    const floors = node.verified && node.buildingCode ? counts.get(node.buildingCode.trim()) : undefined;
    return floors === undefined ? node : {...node, floors};
  })};
}

export const roomTypes: Record<string,string> = {RESIDENTIAL:"住宅",APARTMENT:"公寓",SHOP:"商铺",OFFICE:"办公",PARKING:"车位"};
export interface UnitMeasurements { interiorArea?: number; sharedArea?: number; clearHeight?: number; registryNo?: string; titleRestriction?: string }
export const measurementFields: {key:keyof UnitMeasurements;label:string;numeric:boolean}[] = [
  {key:"interiorArea",label:"套内建筑面积（㎡）",numeric:true}, {key:"sharedArea",label:"分摊面积（㎡）",numeric:true},
  {key:"clearHeight",label:"室内净高（米）",numeric:true}, {key:"registryNo",label:"备案房号",numeric:false},
  {key:"titleRestriction",label:"权利限制及核验说明",numeric:false}
];
export interface OpeningRoom {
  measurements?: UnitMeasurements;
  buildingCode: string; unitNo: string; roomNo: string; floorNo?: number; areaSqm?: number;
  totalPrice?: number; layoutText?: string; phaseCode?: string; batchCode?: string; productType?: string;
  unitStatus?: string; orientation?: string;
}
export interface ProjectRegistration {
  createOnly: boolean; expectedVersion?: number; dossier: ProjectDossier;
  model?: Pick<Sandtable, "assetId" | "nodes">; openingUnits?: OpeningRoom[];
}
export interface ProjectContact { name?: string; role?: string; phone?: string; internalOnly?: boolean }
export const emptyDossier = (): ProjectDossier => ({ facts: {}, buildings: [] });
export function addModelNode(nodes: ModelNode[], x: number, z: number): ModelNode {
  let serial = nodes.length + 1;
  while (nodes.some((node) => node.key === 'manual-' + serial)) serial++;
  return { key: 'manual-' + serial, x, z, width: 0.065, depth: 0.04, angle: 0, verified: false };
}
export function saleableRoom(
  unit: {unitStatus: string; externalConflictFlag?: boolean; lastVerifiedAt?: string},
  project?: {saleStatus?: string; inventoryFreshnessHours?: number}
) {
  if (project?.saleStatus !== 'ON_SALE' || unit.unitStatus !== 'AVAILABLE' || unit.externalConflictFlag || !unit.lastVerifiedAt) return false;
  const date = new Date(unit.lastVerifiedAt.replace(' ', 'T')).getTime();
  return Number.isFinite(date) && date >= Date.now() - (project.inventoryFreshnessHours || 24) * 3600000;
}

export function roomVerificationChoices(status: string) {
  if (["HELD", "LOCKED", "SUBSCRIBED", "SIGNED", "SOLD"].includes(status)) return [status];
  return ["AVAILABLE", "OFF_SHELF"];
}

export interface UnitInfoLayer {
  scopeLevel: string; verifyStatus?: string; sourceRef?: string;
  deliveryStatus?: string; contractDeliveryDate?: string; actualDeliveryDate?: string;
  decorationType?: string; decorationChecklistJson?: string; rightNature?: string; certNo?: string;
}
export interface UnitEffectiveInfo {
  delivery?: UnitInfoLayer; decoration?: UnitInfoLayer; propertyRight?: UnitInfoLayer;
}
export function roomDossierRows(dossier: ProjectDossier | undefined, info: UnitEffectiveInfo) {
  const base = dossier?.facts || {};
  const scopes: Record<string,string> = {UNIT:"房号",BUILDING:"楼栋",PHASE:"分期",PLOT:"地块",PROJECT:"项目"};
  function row(label: string, layer: UnitInfoLayer | undefined, value: string | undefined, projectValue?: string) {
    if (!layer) return {label, value: projectValue || "待核", source: projectValue ? (base.source || "项目档案") : ""};
    const reference = [scopes[layer.scopeLevel], layer.verifyStatus === "VERIFIED" ? "已核对" : "待核", layer.sourceRef].filter(Boolean).join(" · ");
    return {label, value: value || "待核", source: reference};
  }
  let list = info.decoration?.decorationChecklistJson;
  if (list) {
    try { const parsed = JSON.parse(list); if (Array.isArray(parsed) && parsed.every(v=>typeof v==="string")) list = parsed.join("、"); }
    catch { /* Older dossiers store a plain-text checklist. */ }
  }
  return [
    row("交付情况", info.delivery, info.delivery?.deliveryStatus, base.deliveryStatus),
    row("合同约定交付日", info.delivery, info.delivery?.contractDeliveryDate, base.contractDelivery),
    row("实际交付日", info.delivery, info.delivery?.actualDeliveryDate, base.actualDelivery),
    row("交付装修", info.decoration, info.decoration?.decorationType, base.decoration),
    row("装修交付清单", info.decoration, list, base.decorationStandard),
    row("产权性质", info.propertyRight, info.propertyRight?.rightNature, base.rightNature),
    row("产权凭证", info.propertyRight, info.propertyRight?.certNo, base.landCertificate)
  ];
}
