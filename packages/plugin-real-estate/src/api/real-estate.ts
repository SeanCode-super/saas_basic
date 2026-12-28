import type { FunnelStage, FunnelQuery, FunnelPage } from "../../../../shared/real-estate/funnel";
import type { ShareIssued, ShareIssueRequest } from "../../../../shared/real-estate/public-share";
import { comparisonRequest, type Choice, type ComparisonGrant, type SalesBrief } from "../../../../shared/real-estate/sales-brief";
import type {WorkPlanTiming} from "../../../../shared/real-estate/calendar";
import { readCityDirectory, type ProjectCity, type ProjectDirectoryPage } from "../../../../shared/real-estate/project-directory";
import type { ProjectInventoryPage, ProjectInventoryQuery } from "../../../../shared/real-estate/project-inventory";
import type {Reminder, ReminderQuery} from "../../../../shared/real-estate/notifications";
import type { FollowUpCursor,FollowUpPage } from "../../../../shared/real-estate/follow-up-history";
import { collectMapPages, type BuildingProfile, type OpeningRoom, type ProjectDossier, type ProjectRegistration, type Sandtable } from "../../../../shared/real-estate/project";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";

export interface ReFamilyMemberInput {
  contactConsentMethod?: string;
  customerId?: number;
  salutation: string;
  fullName?: string;
  roles?: string[];
  isResident?: boolean;
  isPrimaryContact?: boolean;
  mobile?: string;
  preferredChannel?: string;
  contactWindow?: string;
  dndEnabled?: boolean;
  dndScope?: string;
  sourceType?: string;
}

export interface ReCandidateProjectInput {
  projectCode: string;
  projectName: string;
  status?: string;
  notes?: string;
}

export interface RePreferenceInput {
  proposerMemberIndex?: number;
  proposerMemberId?: number;
  proposerLabel?: string;
  isJointRequirement?: boolean;
  category: string;
  requirementLevel?: "REQUIRED" | "PREFERRED" | "EXCLUDED" | string;
  sourceKind?: "DIRECT_QUOTE" | "FAMILY_RELAY" | "OBSERVATION" | "TO_CONFIRM" | string;
  content: string;
  confirmedJoint?: boolean;
  conflictGroupKey?: string;
}

export interface ReOpportunityCreateInput {
  existingCustomerId?: number;
  existingFamilyId?: number;
  customerSalutation: string;
  customerFullName?: string;
  customerMobile?: string;
  preferredChannel?: string;
  contactWindow?: string;
  title: string;
  sourceType?: string;
  originalSource?: string;
  visibilityScope?: "PUBLIC" | "SUMMARY_ONLY";
  purpose?: string;
  paymentMethod?: string;
  budgetCurrency?: string;
  budgetMin?: number;
  budgetMax?: number;
  oldHomeSaleDependent?: boolean;
  oldHomeNotes?: string;
  nextAction?: string;
  consentVersion?: string;
  consentMethod?: string;
  familyMembers?: ReFamilyMemberInput[];
  candidateProjects?: ReCandidateProjectInput[];
  preferences?: RePreferenceInput[];
}

export interface ReOpportunitySummary {
  id: number;
  opportunityCode: string;
  title: string;
  crmBusinessId: number;
  primaryCustomerId?: number;
  familyId?: number;
  ownerUserId: number;
  ownerUserName: string;
  sourceType: string;
  originalSource?: string;
  originChannel?: string;
  visibilityScope: "PUBLIC" | "SUMMARY_ONLY" | string;
  summaryRestricted: boolean;
  stage: string;
  intentLevel: number;
  budgetCurrency?: string;
  budgetMin?: number;
  budgetMax?: number;
  nextAction?: string;
  nextActionDueAt?: string;
  version: number;
  createdAt: string;
  primaryCustomerName?: string;
  primaryCustomerPhoneMasked?: string;
}

export interface ReFamilyMemberRow {
  id: number;
  familyId: number;
  customerId?: number;
  salutation: string;
  fullName?: string;
  roles: string[];
  isResident: boolean;
  isPrimaryContact: boolean;
  mobileMasked?: string;
  hasMobile: boolean;
  preferredChannel?: string;
  contactWindow?: string;
  dndEnabled: boolean;
  dndScope?: string;
  lastVerifiedAt?: string;
}

export interface ReCandidateProjectRow {
  id: number;
  projectCode: string;
  projectName: string;
  status: string;
  notes?: string;
}

export interface RePreferenceRow {
  id: number;
  proposerMemberId?: number;
  proposerLabel?: string;
  isJointRequirement: boolean;
  category: string;
  requirementLevel: string;
  sourceKind: string;
  content: string;
  confirmedJoint: boolean;
  conflictGroupKey?: string;
}

export interface ReOpportunityDetail extends ReOpportunitySummary {
  intentBasis?: string;
  purpose?: string;
  paymentMethod?: string;
  oldHomeSaleDependent: boolean;
  oldHomeNotes?: string;
  blockersText?: string;
  familyMembers: ReFamilyMemberRow[];
  candidateProjects: ReCandidateProjectRow[];
  preferences: RePreferenceRow[];
}

export interface ReDedupCandidate {
  memberId: number;
  familyId: number;
  customerId?: number;
  salutation: string;
  mobileMasked?: string;
  ownerHint?: string;
  accessibleToViewer: boolean;
}

export async function listReOpportunities(params?: {
  customerId?: number;
  stage?: string;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<ReOpportunitySummary[]> {
  const res = await http.get<ApiResponse<ReOpportunitySummary[]>>("/real-estate/opportunities", { params });
  return res.data.data ?? [];
}

export async function getReOpportunityDetail(id: number): Promise<ReOpportunityDetail> {
  const res = await http.get<ApiResponse<ReOpportunityDetail>>(`/real-estate/opportunities/${id}`);
  return res.data.data;
}

export interface ReOpportunityUpdateInput {
  title?: string;
  purpose?: string;
  paymentMethod?: string;
  budgetMin?: number;
  budgetMax?: number;
  intentLevel?: number;
  stage?: string;
  oldHomeSaleDependent?: boolean;
  oldHomeNotes?: string;
  nextAction?: string;
  expectedVersion?: number;
}

export async function updateReOpportunity(id: number, payload: ReOpportunityUpdateInput): Promise<ReOpportunityDetail> {
  const res = await http.put<ApiResponse<ReOpportunityDetail>>(`/real-estate/opportunities/${id}`, payload);
  return res.data.data;
}

export async function createReOpportunity(
  payload: ReOpportunityCreateInput,
  idempotencyKey?: string
): Promise<ReOpportunityDetail> {
  const res = await http.post<ApiResponse<ReOpportunityDetail>>(
    "/real-estate/opportunities",
    payload,
    idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined
  );
  return res.data.data;
}

export async function updateReVisibility(
  id: number,
  visibilityScope: "PUBLIC" | "SUMMARY_ONLY",
  expectedVersion: number
): Promise<ReOpportunityDetail> {
  const res = await http.put<ApiResponse<ReOpportunityDetail>>(
    `/real-estate/opportunities/${id}/visibility`,
    { visibilityScope, expectedVersion }
  );
  return res.data.data;
}

export async function revealReDelegateContact(visitId: number): Promise<string> {
  return (await http.post<ApiResponse<{mobile:string}>>(`/real-estate/visits/${visitId}/delegate-contact`)).data.data.mobile;
}

export async function revealReMemberPhone(memberId: number,totpCode?:string): Promise<{
  memberId: number;
  mobile: string;
  remainingDailyQuota: number;
}> {
  const res = await http.post<ApiResponse<{ memberId: number; mobile: string; remainingDailyQuota: number }>>(
    `/real-estate/members/${memberId}/reveal-phone`,totpCode?{totpCode}:undefined
  );
  return res.data.data;
}

export async function findReDedupCandidates(mobile: string): Promise<ReDedupCandidate[]> {
  const res = await http.get<ApiResponse<ReDedupCandidate[]>>("/real-estate/dedup/candidates", {
    params: { mobile }
  });
  return res.data.data ?? [];
}

// --- B02–B06 销售工作台、公海、日带看与 AI 口述 ---
export interface RePoolCard {
  opportunityId: number;
  opportunityCode: string;
  title?: string;
  stage: string;
  budgetBand: string;
  dropReason?: string;
  nextAction?: string;
  protectionUntil?: string;
  poolId?: number;
  originChannel?: string;
  originalSource?: string;
  prevOwnerUserName?: string;
  droppedAt?: string;
  poolName?: string;
  aiScore?: number;
  aiTag?: string;
  aiHook?: string;
  claimableByMe?: boolean;
  reclaimBlockedUntil?: string;
  reclaimBlockReason?: string;
}

export interface ReVisitRow {
  ownerUserId?: number;
  id: number;
  chainId: number;
  opportunityId: number;
  opportunityTitle: string;
  summaryRestricted: boolean;
  ownerUserName: string;
  delegateUserId?: number;
  projectCode?: string;
  scheduledStartAt: string;
  scheduledEndAt: string;
  visitMode: string;
  status: string;
  unitLabels: string[];
  feedbackItems: string[];
  nextPromise?: string;
}

export interface ReWorkPlanRow {
  id: number;
  opportunityId?: number;
  relatedAppointmentId?: number;
  taskType: string;
  title: string;
  planDate: string;
  allDay?: boolean;
  scheduledStartAt?: string;
  scheduledEndAt?: string;
  priority: string;
  status: string;
  resultNote?: string;
  version: number;
}

export interface ReAiRecapDraft {
  id: number;
  opportunityId: number;
  inputMode: string;
  rawTranscript: string;
  extractedJson: string;
  modelId?: string;
  status: string;
  confirmedFollowUpId?: number;
}

export async function listRePoolOpportunities(poolId?: number, page = 1, size = 20): Promise<RePoolCard[]> {
  const res = await http.get<ApiResponse<RePoolCard[]>>("/real-estate/pools/opportunities", {
    params: { poolId, page, size }
  });
  return res.data.data ?? [];
}

export async function claimRePoolOpportunity(opportunityId: number): Promise<void> {
  await http.post(`/real-estate/opportunities/${opportunityId}/claim`);
}

export async function listReDailyVisits(date?: string): Promise<ReVisitRow[]> {
  const res = await http.get<ApiResponse<ReVisitRow[]>>("/real-estate/visits/daily", {
    params: date ? { date } : undefined
  });
  return res.data.data ?? [];
}

export async function listReWorkPlans(date?: string, endDate?: string): Promise<ReWorkPlanRow[]> {
  const res = await http.get<ApiResponse<ReWorkPlanRow[]>>("/real-estate/work-plans", {
    params: { date, endDate }
  });
  return res.data.data ?? [];
}

export async function createReWorkPlan(payload: WorkPlanTiming & {
  opportunityId?: number;
  taskType?: string;
  title: string;
  planDate: string;
  priority?: string;
}): Promise<ReWorkPlanRow> {
  const res = await http.post<ApiResponse<ReWorkPlanRow>>("/real-estate/work-plans", payload);
  return res.data.data;
}

export async function completeReWorkPlan(planId: number, resultNote?: string): Promise<ReWorkPlanRow> {
  const res = await http.post<ApiResponse<ReWorkPlanRow>>(`/real-estate/work-plans/${planId}/complete`, {
    resultNote
  });
  return res.data.data;
}

export async function submitReLeaveDelegation(payload: {
  startAt: string;
  endAt: string;
  reason: string;
  delegateUserId?: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/leave-delegations", payload);
  return res.data.data;
}

export async function generateReAiRecapDraft(payload: {
  opportunityId: number;
  transcript: string;
  inputMode?: string;
  requestId?: string;
}): Promise<ReAiRecapDraft> {
  const res = await http.post<ApiResponse<ReAiRecapDraft>>("/real-estate/ai/recaps/drafts", payload);
  return res.data.data;
}

export async function confirmReAiRecapDraft(
  draftId: number,
  payload: { editedQuoteOrSummary?: string; editedNextAction?: string; editedPreferences?: string[]; confirmedNextDueAt?: string },
  idempotencyKey: string
): Promise<ReAiRecapDraft> {
  const res = await http.post<ApiResponse<ReAiRecapDraft>>(
    `/real-estate/ai/recaps/drafts/${draftId}/confirm`,
    payload,
    { headers: { "Idempotency-Key": idempotencyKey } }
  );
  return res.data.data;
}

// --- C01–C08 在售项目、3D 绑定、销控、报备锁房、认筹开盘与成交单 ---
export interface ReProjectRow {
  inventory?: import("../../../../shared/real-estate/project").ProjectInventory;
  version?: number;
  inventoryFreshnessHours?: number;
  longitude?: number;
  latitude?: number;
  coordSystem?: string;
  panoramaUrl?: string;
  dossier?: ProjectDossier;
  sandtable?: Sandtable | null;
  id: number;
  projectCode: string;
  projectName: string;
  registeredName?: string;
  city: string;
  district?: string;
  address?: string;
  salesOfficeAddress?: string;
  businessHours?: string;
  developerName?: string;
  agencyName?: string;
  filingContactName?: string;
  filingContactPhone?: string;
  propertyCompany?: string;
  saleMode: string;
  saleStatus: string;
  inventoryStale: boolean;
  lastInventoryVerifiedAt?: string;
  receivingLegalEntity?: string;
  contacts?: Array<{ role?: string; name?: string; roleName?: string; contactName?: string; phone?: string; internalOnly?: boolean }>;
  modelBindings?: Array<{
    id: number;
    assetVersion: string;
    modelUrl?: string;
    buildingCode: string;
    nodeId: string;
    verifyStatus: string;
    published: boolean;
    precisionNote?: string;
  }>;
}

export interface ReUnitRow {
  currency?:string;
  floorNo?: number;
  roomNo?: string;
  unitNo?: string;
  batchCode?: string;
  phaseCode?: string;
  lastVerifiedAt?: string;
  measurements?: { interiorArea?:number; sharedArea?:number; clearHeight?:number; registryNo?:string; titleRestriction?:string };
  id: number;
  projectId: number;
  buildingCode: string;
  unitLabel: string;
  productType: string;
  layoutText?: string;
  orientation?: string;
  areaSqm?: number;
  totalPrice: number;
  filedPrice?: number;
  unitStatus: string;
  externalConflictFlag: boolean;
  conflictNote?: string;
  version: number;
}

export interface ReUnitHoldRow {
  id: number;
  unitId: number;
  projectId: number;
  opportunityId: number;
  requestMode: string;
  requestStatus: string;
}

export interface ReOrderRow {
  unitLabel?:string;
  id: number;
  orderNo: string;
  opportunityId: number;
  projectId: number;
  unitId: number;
  quoteId?: number;
  saleMode: string;
  receivingLegalEntity?: string;
  buyerInfoJson?: string;
  paymentMethod: string;
  agreedTotalPrice: number;
  currency?: string;
  orderStatus: string;
  signDeadline?: string;
  mortgageStage?: string;
  pendingAmendmentId?: number;
  complianceMissingJson?: string;
  swapTargetUnitId?: number;
  paymentSchedules?: Array<{
    id?: number;
    phaseNo?: number;
    phaseKind?: string;
    dueAmount?: number;
    dueDate?: string;
    paidAmount?: number;
    externalReportedAmount?: number;
    status?: string;
  }>;
}

export interface ReAiMatchedUnit {
  unit: ReUnitRow;
  projectName: string;
  matchReason: string;
  tradeOffs: string[];
  adverseFactorNotes: string[];
}

export async function listReProjects(includeInternalContacts = false, options: {beforeId?: number; keyword?: string; size?: number} = {}): Promise<ReProjectRow[]> {
  const res = await http.get<ApiResponse<ReProjectRow[]>>("/real-estate/projects", {
    params: {...options, includeInternalContacts}
  });
  return res.data.data ?? [];
}

export async function listReProjectUnits(projectId: number, buildingCode?: string, unitId?: number): Promise<ReUnitRow[]> {
  const res = await http.get<ApiResponse<ReUnitRow[]>>(`/real-estate/projects/${projectId}/units`, {
    params: {buildingCode,unitId}
  });
  return res.data.data ?? [];
}

export async function addReProjectBuilding(projectId: number, building: BuildingProfile): Promise<ReProjectRow> {
  const response = await http.post<ApiResponse<ReProjectRow>>(`/real-estate/projects/${projectId}/buildings`, building);
  return response.data.data;
}

export async function addReProjectRoom(projectId: number, room: OpeningRoom): Promise<ReUnitRow> {
  const response = await http.post<ApiResponse<ReUnitRow>>(`/real-estate/projects/${projectId}/units`, room);
  return response.data.data;
}

export async function readReProjectInventory(projectId: number, query: ProjectInventoryQuery, signal?: AbortSignal) {
  const response = await http.get<ApiResponse<ProjectInventoryPage>>(`/real-estate/projects/${projectId}/inventory-page`, {
    params: query, signal
  });
  return response.data.data;
}

export async function projectInventorySummaries(ids: number[]) {
  const res = await http.get<ApiResponse<(NonNullable<ReProjectRow["inventory"]> & {projectId:number})[]>>(
    "/real-estate/inventory-summaries", {params:{projectIds:ids.join(",")}}
  );
  return res.data.data;
}

export async function getReProject(projectId: number): Promise<ReProjectRow> {
  const res = await http.get<ApiResponse<ReProjectRow>>(`/real-estate/projects/${projectId}`, {params:{externalView:false}});
  return res.data.data;
}

export async function requestReUnitHold(payload: {
  unitId: number;
  opportunityId: number;
}): Promise<ReUnitHoldRow> {
  const res = await http.post<ApiResponse<ReUnitHoldRow>>("/real-estate/holds", payload);
  return res.data.data;
}

export async function listReHolds(projectId?: number, recordId?: number): Promise<ReUnitHoldRow[]> {
  const res = await http.get<ApiResponse<ReUnitHoldRow[]>>("/real-estate/holds", {
    params: { projectId, recordId }
  });
  return res.data.data ?? [];
}

export async function listReOrders(projectId?: number, recordId?: number, options:{opportunityId?:number;beforeId?:number;size?:number;orderNo?:string}={}): Promise<ReOrderRow[]> {
  const res = await http.get<ApiResponse<ReOrderRow[]>>("/real-estate/orders", {
    params: { projectId, recordId, ...options }
  });
  return res.data.data ?? [];
}

export interface ReMatchRejectionRow {
  id: number;
  opportunityId: number;
  unitId: number;
  unitLabel: string;
  projectName: string;
  reasonCode: string;
  reasonNote?: string;
  createdAt?: string;
}

export async function matchReAiUnits(payload: {
  opportunityId: number;
  projectId?: number;
  maxBudget?: number;
  productType?: string;
  layoutKeyword?: string;
  limit?: number;
  minArea?: number;
  maxArea?: number;
  orientation?: string;
  floorBand?: string;
}): Promise<{ summary: string; disclaimer: string; candidates: ReAiMatchedUnit[] }> {
  const res = await http.post<ApiResponse<{ summary: string; disclaimer: string; candidates: ReAiMatchedUnit[] }>>(
    "/real-estate/ai/match-units",
    payload
  );
  return res.data.data;
}

export async function rejectReMatchedUnit(
  opportunityId: number,
  payload: { unitId: number; reasonCode: string; reasonNote?: string }
): Promise<ReMatchRejectionRow> {
  const res = await http.post<ApiResponse<ReMatchRejectionRow>>(
    `/real-estate/opportunities/${opportunityId}/match-rejections`,
    payload
  );
  return res.data.data;
}

export async function listReMatchRejections(opportunityId: number): Promise<ReMatchRejectionRow[]> {
  const res = await http.get<ApiResponse<ReMatchRejectionRow[]>>(
    `/real-estate/opportunities/${opportunityId}/match-rejections`
  );
  return res.data.data ?? [];
}

export async function restoreReMatchRejection(opportunityId: number, unitId: number): Promise<void> {
  await http.delete(`/real-estate/opportunities/${opportunityId}/match-rejections/${unitId}`);
}

export interface ReHomePlanRow {
  id: number;
  opportunity: string;
  opportunityId: number;
  kind: "WAITLIST" | "REPLACEMENT";
  title: string;
  due: string;
  status: string;
  fundsDate?: string;
  certainty?: "CONFIRMED" | "ESTIMATED" | "UNKNOWN";
  deadline?: string;
  gapDays?: number | null;
  evidence?: string;
  holdRequestId?: number;
  targetProjectId?: number;
  targetUnitId?: number;
  targetUnitLabel?: string;
  targetUnitStatus?: string;
}

export async function listReHomePlans(pageNo = 1, size = 100): Promise<ReHomePlanRow[]> {
  const res = await http.get<ApiResponse<{ rows: ReHomePlanRow[]; hasMore: boolean }>>(
    "/real-estate/work-pages/matching/waitlist",
    { params: { pageNo, size } }
  );
  return res.data.data?.rows ?? [];
}

export async function listReReplacementHolds(opportunityId: number): Promise<Array<{ id: number; label: string; deadline: string }>> {
  const res = await http.get<ApiResponse<Array<{ id: number; label: string; deadline: string }>>>(
    "/real-estate/home-plans/holds",
    { params: { opportunityId } }
  );
  return res.data.data ?? [];
}

export async function createReHomePlan(payload: {
  opportunityId: number;
  kind: "WAITLIST" | "REPLACEMENT";
  title: string;
  dueDate: string;
  oldHomeFundsDate?: string;
  fundsDateCertainty?: "CONFIRMED" | "ESTIMATED" | "UNKNOWN";
  holdRequestId?: number;
  timelineEvidence?: string;
  targetProjectId?: number;
  targetUnitId?: number;
  targetUnitLabel?: string;
}): Promise<number> {
  const res = await http.post<ApiResponse<number>>("/real-estate/home-plans", payload);
  return res.data.data;
}

export async function closeReHomePlan(id: number, result: "COMPLETED" | "WITHDRAWN", note: string): Promise<void> {
  await http.post(`/real-estate/home-plans/${id}/close`, { note }, { params: { result } });
}

// --- D01–D06 实收结佣、经营账、售后办证与预警 ---
export interface ReFinanceOverview {
  subscribedGmv: number;
  signedGmv: number;
  companyHousingCashReceived: number;
  agencyServiceFeeReceived: number;
  accruedCommission: number;
  clawbackCommission: number;
  approvedDirectExpense: number;
  netOperatingContribution: number;
}

export interface ReCommissionLedgerRow {
  id: number;
  orderId: number;
  projectId?: number;
  beneficiaryUserId: number;
  contributionRole: string;
  ledgerType: string;
  commissionAmount: number;
  baseAmount?: number;
  splitPct?: number;
  currency?: string;
  settlementMonth: string;
  settlementStatus: string;
  note?: string;
}

export interface ReAfterSalesTicketRow {
  id: number;
  orderId: number;
  ticketType: string;
  title: string;
  handlerUserId: number;
  deedStage?: string;
  ticketStatus: string;
  priority: string;
}

export interface ReAlertItem {
  category: string;
  severity: string;
  title: string;
  targetType: string;
  targetId: number;
}

export async function getReFinanceOverview(projectId?: number,currency="CNY"): Promise<ReFinanceOverview> {
  const res = await http.get<ApiResponse<ReFinanceOverview>>("/real-estate/finance/overview", {
    params: {projectId,currency}
  });
  return res.data.data;
}

export async function exportReCommissionLedgers(ledgerIds:number[]):Promise<Blob> {
  return (await http.post<Blob>("/real-estate/commissions/ledgers/export",{ledgerIds},{responseType:"blob"})).data;
}

export async function listReCommissionLedgers(orderId?: number,recordId?:number,
  filters:{projectId?:number;beneficiaryUserId?:number;beforeId?:number;size?:number;adjustmentsOnly?:boolean}={}): Promise<ReCommissionLedgerRow[]> {
  const res = await http.get<ApiResponse<ReCommissionLedgerRow[]>>("/real-estate/commissions/ledgers", {
    params: {orderId,recordId,...filters}
  });
  return res.data.data ?? [];
}

export async function listReAfterSalesTickets(orderId?: number, recordId?: number, ticketType?: string): Promise<ReAfterSalesTicketRow[]> {
  const res = await http.get<ApiResponse<ReAfterSalesTicketRow[]>>("/real-estate/after-sales/tickets", {
    params: { orderId, recordId, ticketType }
  });
  return res.data.data ?? [];
}

export async function listReAlerts(): Promise<ReAlertItem[]> {
  const res = await http.get<ApiResponse<ReAlertItem[]>>("/real-estate/alerts");
  return res.data.data ?? [];
}

// --- E01–F05 跨店协作、AI 经理洞察与集团去重汇总 ---
export interface ReGroupConsolidatedReport {
  unassignedOrderCount: number;
  unassignedSignedGmv: number;
  deduplicatedOrderCount: number;
  deduplicatedSignedGmv: number;
  totalReceipts: number;
  totalNetCommissions: number;
  legalEntityBreakdown: Record<string, number>;
  storeBreakdown: Array<{ deptId: number; allocatedGmv: number; coopOrderCount: number }>;
}

export interface ReAiManagerInsight {
  answer: string;
  includedPublicCount: number;
  redactedSummaryOnlyCount: number;
  sampledOpportunityCodes: string[];
}

export async function getReGroupConsolidatedReport(): Promise<ReGroupConsolidatedReport> {
  const res = await http.get<ApiResponse<ReGroupConsolidatedReport>>("/real-estate/group/consolidated-report");
  return res.data.data;
}

export async function queryReAiManagerInsight(question: string): Promise<ReAiManagerInsight> {
  const res = await http.post<ApiResponse<ReAiManagerInsight>>("/real-estate/ai/manager-insight", { question });
  return res.data.data;
}

// --- 实时 GIS 地图选盘与周边配套 POI ---
export interface ReProjectPoiRow {
  id: number;
  projectId: number;
  poiType: string;
  poiName: string;
  longitude: number;
  latitude: number;
  coordSystem: string;
  wgs84Lng: number;
  wgs84Lat: number;
  gcj02Lng: number;
  gcj02Lat: number;
  bd09Lng?: number;
  bd09Lat?: number;
  distanceMeters?: number | null;
  verifyStatus: string;
  revision: string;
  adverseFlag: boolean;
  note?: string;
}

export interface ReProjectMapMarker {
  id: number;
  projectCode: string;
  projectName: string;
  city: string;
  district?: string;
  address?: string;
  salesOfficeAddress?: string;
  saleMode: string;
  saleStatus: string;
  longitude?: number;
  latitude?: number;
  coordSystem: string;
  wgs84Lng?: number;
  wgs84Lat?: number;
  gcj02Lng?: number;
  gcj02Lat?: number;
  bd09Lng?: number;
  bd09Lat?: number;
  panoramaUrl?: string;
  availableUnitCount: number;
  minTotalPrice?: number;
  maxTotalPrice?: number;
  pois: ReProjectPoiRow[];
}

export interface ReTenantMapConfig {
  mapProvider: "TIANDITU" | "AMAP" | "BAIDU" | "OSM" | string;
  mapApiKey?: string;
  mapJsKey?: string;
  mapJsSecurityCode?: string;
}

export async function getReMapConfig(): Promise<ReTenantMapConfig> {
  const res = await http.get<ApiResponse<ReTenantMapConfig>>("/real-estate/map/config");
  return res.data.data;
}

export async function listReProjectCities(signal?: AbortSignal) {
  const response = await http.get<ApiResponse<ProjectCity[]>>("/real-estate/map/project-cities", { signal });
  return response.data.data;
}

export function listReCityProjects(city: string, signal?: AbortSignal) {
  return readCityDirectory(async beforeId => {
    const response = await http.get<ApiResponse<ProjectDirectoryPage>>("/real-estate/map/project-directory", {
      params: { city, beforeId, size: 200 }, signal
    });
    return response.data.data;
  });
}

export async function reDisplayCoordinate(lng:number,lat:number,source:string,target:string) {
  if (source === target) return {lng,lat};
  const response = await http.get<ApiResponse<{lng:number;lat:number}>>("/real-estate/map/display-coordinate",{params:{lng,lat,source,target}});
  return response.data.data;
}

export async function updateReMapConfig(payload: ReTenantMapConfig): Promise<ReTenantMapConfig> {
  const res = await http.put<ApiResponse<ReTenantMapConfig>>("/real-estate/map/config", payload);
  return res.data.data;
}

export async function syncReProjectPoisFromAmap(projectId: number): Promise<ReProjectPoiRow[]> {
  const res = await http.post<ApiResponse<ReProjectPoiRow[]>>(`/real-estate/projects/${projectId}/pois/sync-amap`);
  return res.data.data || [];
}

export interface ReCommunityPlaceItem {
  name: string;
  city: string;
  district: string;
  address: string;
  longitude: number;
  latitude: number;
  coordSystem: string;
  wgs84Lng: number;
  wgs84Lat: number;
  gcj02Lng: number;
  gcj02Lat: number;
  source: string;
  sourceUrl?: string;
  placeType?: string;
  positionPrecision?: string;
}

export interface RePlaceSearchResult {
  items: ReCommunityPlaceItem[];
  status: "COMPLETE" | "PARTIAL" | "UNAVAILABLE";
  message: string;
  sources: { source: string; status: "OK" | "UNAVAILABLE" }[];
}

export interface ReReverseGeocodeResult {
  city: string;
  district: string;
  address: string;
  communityName: string;
  longitude: number;
  latitude: number;
  coordSystem: string;
  wgs84Lng: number;
  wgs84Lat: number;
  gcj02Lng: number;
  gcj02Lat: number;
  source: string;
}

export async function searchReCommunities(keyword: string, city?: string): Promise<ReCommunityPlaceItem[]> {
  const res = await http.get<ApiResponse<ReCommunityPlaceItem[]>>("/real-estate/map/search-communities", {
    params: { keyword, city: city || undefined }
  });
  return res.data.data ?? [];
}

export async function searchRePlaces(keyword: string, city: string): Promise<RePlaceSearchResult> {
  const res = await http.get<ApiResponse<RePlaceSearchResult>>("/real-estate/map/place-search", { params: { keyword, city } });
  return res.data.data;
}

export async function reverseReGeocode(lng: number, lat: number, coordSystem = "GCJ02"): Promise<ReReverseGeocodeResult> {
  const res = await http.get<ApiResponse<ReReverseGeocodeResult>>("/real-estate/map/reverse-geocode", {
    params: { lng, lat, coordSystem }
  });
  return res.data.data;
}

export async function prepareProjectImage(file: File): Promise<Sandtable> {
  const data = new FormData();
  data.append("file",file);
  const result=await http.post<ApiResponse<Sandtable>>("/real-estate/project-images",data,{timeout:60000});
  return result.data.data;
}

export async function projectReferenceImage(id: number): Promise<string> {
  const result=await http.get<ApiResponse<string>>(`/real-estate/project-images/${id}/reference`);
  return result.data.data;
}

export async function createOrUpdateReProject(payload: {
  registration?: ProjectRegistration;
  registeredName?: string;
  businessHours?: string;
  propertyCompany?: string;
  developerName?: string;
  agencyName?: string;
  filingContactName?: string;
  filingContactPhone?: string;
  inventoryFreshnessHours?: number;
  contacts?: ReProjectRow["contacts"];
  projectCode: string;
  projectName: string;
  city: string;
  district?: string;
  address?: string;
  salesOfficeAddress?: string;
  longitude?: number;
  latitude?: number;
  coordSystem?: string;
  panoramaUrl?: string;
  saleMode?: string;
  saleStatus?: string;
  receivingLegalEntity?: string;
}): Promise<ReProjectRow> {
  const res = await http.post<ApiResponse<ReProjectRow>>("/real-estate/projects", payload);
  return res.data.data;
}

export async function listReMapProjects(params?: {
  city?: string;
  saleStatus?: string;
}): Promise<ReProjectMapMarker[]> {
  return collectMapPages(async beforeId=>{
    const res=await http.get<ApiResponse<ReProjectMapMarker[]>>("/real-estate/map/projects",{params:{...params,beforeId,size:200}});
    return res.data.data;
  });
}

export interface RePoiInput {
  poiType: string; poiName: string; longitude: number; latitude: number; coordSystem?: string; adverseFlag?: boolean; note?: string;
}

export async function listReProjectPois(projectId: number, signal?: AbortSignal) {
  const res = await http.get<ApiResponse<ReProjectPoiRow[]>>(`/real-estate/projects/${projectId}/pois`, {signal});
  return res.data.data;
}

export async function addReProjectPoi(projectId: number, payload: RePoiInput): Promise<ReProjectPoiRow> {
  const res = await http.post<ApiResponse<ReProjectPoiRow>>(`/real-estate/projects/${projectId}/pois`, payload);
  return res.data.data;
}

export async function updateReProjectPoi(projectId: number, poi: ReProjectPoiRow, payload: RePoiInput) {
  const res = await http.put<ApiResponse<ReProjectPoiRow>>(`/real-estate/projects/${projectId}/pois/${poi.id}`, payload, {params:{revision:poi.revision}});
  return res.data.data;
}

export async function removeReProjectPoi(projectId: number, poi: ReProjectPoiRow) {
  await http.delete(`/real-estate/projects/${projectId}/pois/${poi.id}`, {params:{revision:poi.revision}});
}

// --- 补全全链路业务交互 API（跟进/带看/房态/报备/认筹/报价/成交/实收/分佣/售后/导入/集团） ---
export async function assignReOpportunity(
  opportunityId: number,
  payload: { toUserId: number; transferMode: string; reason?: string }
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/opportunities/${opportunityId}/assign`, payload);
  return res.data.data;
}

export async function addReFollowUp(payload: {
  opportunityId: number;
  channel: string;
  quoteOrSummary: string;
  interestsAndObjections?: string;
  stageAfter?: string;
  intentLevel?: number;
  effectiveComm?: boolean;
  projectCode?: string;
  unitLabel?: string;
  nextAction?: string;
  nextDueAt?: string;
  deferred?: boolean;
  deferReason?: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/follow-ups", payload);
  return res.data.data;
}

export async function listReFollowUps(opportunityId: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>(`/real-estate/opportunities/${opportunityId}/follow-ups`);
  return res.data.data ?? [];
}

export async function pageReFollowUps(opportunityId:number,before:FollowUpCursor|null):Promise<FollowUpPage> {
  const result=await http.get<ApiResponse<FollowUpPage>>(`/real-estate/opportunities/${opportunityId}/follow-ups/history`,{
    params:{size:25,beforeOccurredAt:before?.occurredAt,beforeId:before?.id}
  });
  if(!result.data.success) throw Object.assign(new Error(result.data.message),{code:result.data.code});
  return result.data.data;
}

export async function createReVisitInvitation(payload: {
  opportunityId: number;
  visitKind: string;
  channel: string;
  purpose?: string;
  candidateTime: string;
  location?: string;
  projectCode?: string;
  unitLabels?: string[];
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/invitations", payload);
  return res.data.data;
}

export async function respondReVisitInvitation(
  invitationId: number,
  payload: {
    status: "ACCEPTED" | "DECLINED" | "PENDING" | string;
    decisionReason?: string;
    nextContactAt?: string;
    durationMinutes?: number;
    unitLabels?: string[];
  },
  idempotencyKey?: string
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(
    `/real-estate/invitations/${invitationId}/respond`,
    payload,
    idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined
  );
  return res.data.data;
}

export async function rescheduleReVisit(
  visitId: number,
  payload: { newStartAt: string; newEndAt?: string; reason: string }
): Promise<ReVisitRow> {
  const res = await http.post<ApiResponse<ReVisitRow>>(`/real-estate/visits/${visitId}/reschedule`, payload);
  return res.data.data;
}

export async function completeReVisit(
  visitId: number,
  payload: {
    outcome: "COMPLETED" | "NO_SHOW" | "CANCELLED" | string;
    actualAttendeeCount?: number;
    unitFeedbacks?: string[];
    pendingQuestions?: string[];
    nextPromise?: string;
    followUpAt?: string;
    cancelOrNoShowReason?: string;
  roomDecisions?: {unitLabel:string;decision:string;reason:string}[];
  }
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/visits/${visitId}/complete`, payload);
  return res.data.data;
}

export interface ReTeamUser {
  id: number;
  username: string;
  nickname?: string;
}

export async function listReTeamUsers(): Promise<ReTeamUser[]> {
  const response = await http.get<ApiResponse<Array<{id:number;label:string;deptName?:string}>>>("/real-estate/team/members");
  return response.data.data.map(member=>({id:member.id,username:member.label,nickname:member.deptName ? member.label+" · "+member.deptName : member.label}));
}

export async function upsertReProjectUnits(
  projectId: number,
  payload: {
    previewOnly: boolean;
    units: Array<{
      buildingCode: string;
      unitNo?: string;
      floorNo?: number;
      roomNo: string;
      layoutText?: string;
      areaSqm?: number;
      totalPrice: number;
      filedPrice?: number;
      maxDiscountPct?: number;
      unitStatus?: string;
      batchCode?: string;
      phaseCode?: string;
      productType?: string;
      orientation?: string;
      measurements?: Record<string, string | number | undefined>;
    }>;
  }
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/projects/${projectId}/units/batch`, payload);
  return res.data.data;
}

export async function changeReUnitStatus(unitId: number, targetStatus: string, reason?: string): Promise<ReUnitRow> {
  const res = await http.post<ApiResponse<ReUnitRow>>(`/real-estate/units/${unitId}/status`, { targetStatus, reason });
  return res.data.data;
}

export async function reportReUnitConflict(unitId: number, externalStatus: string, conflictNote?: string): Promise<ReUnitRow> {
  const res = await http.post<ApiResponse<ReUnitRow>>(`/real-estate/units/${unitId}/external-conflict`, {
    externalStatus,
    conflictNote
  });
  return res.data.data;
}

export async function verifyReUnit(unit: ReUnitRow, verifiedStatus: string, evidence: string) {
  const response = await http.post<ApiResponse<ReUnitRow>>(`/real-estate/units/${unit.id}/resolve-conflict`, {
    expectedVersion: unit.version, verifiedStatus, evidence
  });
  return response.data.data;
}

export async function submitReFiling(payload: {
  opportunityId: number;
  projectId: number;
  maskedMobile: string;
  expectedVisitAt: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/filings", payload);
  return res.data.data;
}

export async function verifyReFiling(
  filingId: number,
  payload: { verificationCode?: string; nonPhoneArrival: boolean; evidenceRef?:string; customerAlreadyInProtection?: boolean }
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/filings/${filingId}/verify`, payload);
  return res.data.data;
}

export async function adjudicateReFiling(filingId: number, filingStatus: string, adjudicationBasis: string): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/filings/${filingId}/adjudicate`, {
    filingStatus,
    adjudicationBasis
  });
  return res.data.data;
}

export async function confirmReAgencyHold(holdId: number, approved: boolean, confirmEvidence?: string): Promise<ReUnitHoldRow> {
  const res = await http.post<ApiResponse<ReUnitHoldRow>>(`/real-estate/holds/${holdId}/confirm`, {
    approved,
    confirmEvidence
  });
  return res.data.data;
}

export async function registerReLotteryChip(payload: {
  projectId: number;
  batchCode: string;
  opportunityId: number;
  chipNo: string;
  intentLayout?: string;
  earnestAmount?: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/lottery/chips", payload);
  return res.data.data;
}

export async function publishReLotteryBatch(projectId: number, batchCode: string): Promise<any[]> {
  const res = await http.post<ApiResponse<any[]>>(`/real-estate/lottery/${projectId}/${batchCode}/publish`);
  return res.data.data ?? [];
}

export async function selectReLotteryUnit(chipId: number, unitId: number): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/lottery/chips/${chipId}/select-unit`, { unitId });
  return res.data.data;
}

export async function createReQuote(payload: {
  opportunityId: number;
  unitId: number;
  discountAmount: number;
  benefitsJson?: string;
  storeSubsidyCost?: number;
  costBearer?: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/quotes", payload);
  return res.data.data;
}

export async function approveReQuote(quoteId: number, approved: boolean): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/quotes/${quoteId}/approve`, null, {
    params: { approved }
  });
  return res.data.data;
}

export async function subscribeReOrder(payload: {
  opportunityId: number;
  unitId: number;
  quoteId: number;
  paymentMethod: string;
  buyerInfoJson: string;
  complianceMaterialsJson?: string;
  missingMaterials?: string[];
  signDeadline?: string;
}): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>("/real-estate/orders/subscribe", payload);
  return res.data.data;
}

export interface ReSaleBundle {
  id: number; mainOrderId: number; parkingOrderId: number; mainQuoteId: number; parkingQuoteId: number;
}
export async function subscribeReBundle(requestKey:string,main:Parameters<typeof subscribeReOrder>[0],parking:Parameters<typeof subscribeReOrder>[0]) {
  return (await http.post<ApiResponse<ReSaleBundle>>("/real-estate/orders/bundle",{requestKey,main,parking})).data.data;
}
export async function getReSaleBundle(orderId:number) {
  return (await http.get<ApiResponse<ReSaleBundle|null>>(`/real-estate/orders/${orderId}/bundle`)).data.data;
}
export interface ReTierRule {
  id?:number; projectId:number; effectiveMonth:string; qualifyingUnits:number; bonusPct:number; awardMode:"RETROACTIVE_MONTH"|"NEW_ONLY";
}
export async function listReTierRules(projectId:number) {
  return (await http.get<ApiResponse<ReTierRule[]>>("/real-estate/commission/tiers",{params:{projectId}})).data.data;
}
export async function createReTierRule(payload:ReTierRule) {
  await http.post("/real-estate/commission/tiers",payload);
}
export async function confirmReSigning(orderId: number, verifiedMaterials: string[] = []): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/sign`, { verifiedMaterials });
  return res.data.data;
}

export async function initiateReSwap(orderId: number, targetUnitId: number, targetQuoteId?:number): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/swap/initiate`, {
    targetUnitId,targetQuoteId
  });
  return res.data.data;
}

export async function decideReSwap(orderId: number, approved: boolean, reason?: string): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/swap/decide`, {
    approved,
    reason
  });
  return res.data.data;
}

export async function modifyReOrder(
  orderId: number,
  payload: {paymentMethod?:string;buyerInfoJson?:string;downPaymentRatio?:number;reason:string;signedAgreement?:string;complianceMaterialsJson?:string;missingMaterials?:string[];replacementQuoteId?:number}
): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/modify`, payload);
  return res.data.data;
}

export async function pendingReAmendment(orderId:number) {
  return (await http.get<ApiResponse<{id:number;reason:string;requestedBy:number;proposalJson:string}>>(`/real-estate/orders/${orderId}/amendment`)).data.data;
}
export async function reviewReAmendment(orderId:number,id:number,approved:boolean,evidence:string) {
  return (await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/amendments/${id}/review`,{approved,evidence})).data.data;
}

export async function handleReOrderBreach(orderId: number, action: string, reason?: string, signedAgreement?:string,newDeadline?:string): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/breach`, { action, reason,signedAgreement,newDeadline });
  return res.data.data;
}

export async function updateReMortgageStage(orderId: number, mortgageStage: string): Promise<ReOrderRow> {
  const res = await http.post<ApiResponse<ReOrderRow>>(`/real-estate/orders/${orderId}/mortgage`, { mortgageStage });
  return res.data.data;
}

export async function saveReCommissionScheme(payload: {
  projectId: number;
  schemeName: string;
  commissionRatePct: number;
  developerSplitPct?: number;
  visitSplitPct?: number;
  closerSplitPct?: number;
  penaltySplitPct?: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/commission-schemes", payload);
  return res.data.data;
}

export async function recordReReceipt(
  payload: {orderId:number;receiptKind:string;settlementChannel?:string;amount:number;voucherNo:string;payerName?:string;payerAccountRef?:string;scheduleId?:number},
  idempotencyKey: string
): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/receipts", payload, {
    headers: { "Idempotency-Key": idempotencyKey }
  });
  return res.data.data;
}

export async function clawbackReCommissions(payload: {
  orderId: number;
  reason: string;
  settlementMonth?: string;
  forfeitedPenaltyAmount?: number;
}): Promise<any[]> {
  const res = await http.post<ApiResponse<any[]>>("/real-estate/commissions/clawback", payload);
  return res.data.data ?? [];
}

export async function adjustReCommissionCrossPeriod(payload: {
  originalLedgerId: number;
  deltaAmount: number;
  settlementMonth: string;
  reason: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/commissions/adjust-cross-period", payload);
  return res.data.data;
}

export async function submitReDirectExpense(payload: {
  projectId?: number;
  expenseCategory: string;
  amount: number;
  description: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/expenses", payload);
  return res.data.data;
}

export async function approveReDirectExpense(expenseId: number, approved: boolean): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/expenses/${expenseId}/approve`, null, {
    params: { approved }
  });
  return res.data.data;
}

export async function createReAfterSalesTicket(payload: {
  orderId: number;
  ticketType: string;
  title: string;
  commitmentText?: string;
  deedStage?: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/after-sales/tickets", payload);
  return res.data.data;
}

export async function updateReAfterSalesTicket(
  ticketId: number,
  payload: { deedStage?: string; ticketStatus?: string; newHandlerUserId?: number; resolutionNote?: string }
): Promise<any> {
  const res = await http.put<ApiResponse<any>>(`/real-estate/after-sales/tickets/${ticketId}`, payload);
  return res.data.data;
}

export async function reassignReDepartedTickets(fromUserId: number, toUserId: number): Promise<number> {
  const res = await http.post<ApiResponse<number>>("/real-estate/after-sales/reassign-departed", null, {
    params: { fromUserId, toUserId }
  });
  return res.data.data;
}

export async function importReLegacyData(payload: {
  importKind: string;
  previewOnly: boolean;
  rows: Array<Record<string, unknown>>;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/import/legacy", payload);
  return res.data.data;
}

export async function createReCrossStoreCoop(payload: {
  opportunityId: number;
  orderId?: number;
  partnerDeptId: number;
  partnerUserId: number;
  partnerSplitPct: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/coops", payload);
  return res.data.data;
}

export async function decideReCrossStoreCoop(coopId: number, action: string, reason?: string): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/coops/${coopId}/decide`, { action, reason });
  return res.data.data;
}

export async function submitReStoreOaItem(payload: {
  deptId?: number;
  projectId?: number;
  workflowDefinitionId?: number;
  oaKind: string;
  title: string;
  amount?: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/oa-items", payload);
  return res.data.data;
}

export async function saveReGroupPolicy(payload: {
  scopeLevel: string;
  orgNodeId?: number;
  policyKey: string;
  policyJson: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/group/policies", payload);
  return res.data.data;
}

export interface ReLegalEntityBatch {
  id: number;
  batchNo: string;
  legalEntityName: string;
  settlementMonth: string;
  reconcileStatus: string;
  appliedPoliciesJson?: string | null;
  totalsByCurrencyJson?: string | null;
  voucherKey?: string | null;
}

export async function generateReLegalEntityBatches(batchNo: string, settlementMonth: string): Promise<ReLegalEntityBatch[]> {
  const res = await http.post<ApiResponse<ReLegalEntityBatch[]>>("/real-estate/group/legal-entity-batches", {
    batchNo,
    settlementMonth
  });
  return res.data.data ?? [];
}

// --- v1.3 全缺口补齐 API（FR-15/16/19、外客免登录、无主成交、佣金异议与欠款台账） ---
export interface RePurchaseSituation {
  opportunityId: number;
  opportunityCode: string;
  title: string;
  summaryRestricted: boolean;
  jointGoals: string[];
  memberRequirements: string[];
  statementConflicts: Array<{ topic: string; priorStatement: string; latestStatement: string; dateLabel: string }>;
  evaluatedUnits: string[];
  blockers: string[];
  nextVerificationItems: string[];
  recordingEvidence: Array<{recordingId:number; visitId:number; startSec:number; endSec:number; speaker:string; unitLabel?:string; useAs:string; value?:string; quote:string; recordedAt:string}>;
}

export interface RePublicShareGuestView {
  channel?: "WECHAT" | "WECOM";
  allowChannelFeedback?: boolean;
  notices?: Array<{ kind:string;detail:string;status?:string;time?:string;address?:string;room?:string }>;
  tours?: import("../../../../shared/real-estate/tour").GuestScene[];
  shareToken: string;
  watermarkText: string;
  disclaimerText: string;
  feedbackScope: string;
  memberFeedbackJson?: string;
  units: Array<{
    unitId: number;
    projectName: string;
    unitLabel: string;
    layoutText?: string;
    areaSqm?: number;
    totalPrice: number;
    currency: string;
    approvedBenefits?: string[];
    floorPlanImageUrl?: string;
    floorPlanName?: string;
  }>;
}

export async function saveReVisitRecording(payload: {
  opportunityId: number;
  visitAppointmentId: number;
  audioFileRef?: string;
  durationSeconds: number;
  consentConfirmed: boolean;
  segments: Array<{ startSec: number; endSec: number; speakerLabel: string; unitLabel?: string; content: string }>;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/visit-recordings", payload);
  return res.data.data;
}

export async function withdrawReRecordingConsent(recordingId: number): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/visit-recordings/${recordingId}/withdraw-consent`);
  return res.data.data;
}

export async function listReVisitRecordings(opportunityId: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>(`/real-estate/opportunities/${opportunityId}/visit-recordings`);
  return res.data.data ?? [];
}

export async function getRePurchaseSituation(opportunityId: number): Promise<RePurchaseSituation> {
  const res = await http.get<ApiResponse<RePurchaseSituation>>(`/real-estate/opportunities/${opportunityId}/purchase-situation`);
  return res.data.data;
}

export async function triggerReAutoRecommend(opportunityId: number, triggerSource = "MANUAL_RECALC"): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/opportunities/${opportunityId}/auto-recommend`, null, {
    params: { triggerSource }
  });
  return res.data.data;
}

export async function listReAutoRecommendations(opportunityId: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>(`/real-estate/opportunities/${opportunityId}/recommendations`);
  return res.data.data ?? [];
}

export async function createPublicReShare(payload: ShareIssueRequest): Promise<ShareIssued> {
  const res = await http.post<ApiResponse<ShareIssued>>("/real-estate/public-shares", payload);
  return res.data.data;
}

export async function viewPublicReShare(token: string, phoneLast4: string): Promise<RePublicShareGuestView> {
  const res = await http.get<ApiResponse<RePublicShareGuestView>>(`/public/real-estate/shares/${token}`, {
    params: { phoneLast4 }
  });
  return res.data.data;
}

export async function revokePublicReChannelConsent(token: string, phoneLast4: string): Promise<{ revoked: boolean }> {
  const res = await http.post<ApiResponse<{ revoked: boolean }>>(
    `/public/real-estate/shares/${encodeURIComponent(token)}/channel-consent/revoke`,
    { phoneLast4 }
  );
  return res.data.data;
}

export async function submitPublicReShareFeedback(
  token: string,
  payload: { phoneLast4: string; feedbackScope: string; memberFeedbackJson: string; allowChannelFeedback?: boolean }
): Promise<RePublicShareGuestView> {
  const res = await http.post<ApiResponse<RePublicShareGuestView>>(`/public/real-estate/shares/${token}/feedback`, payload);
  return res.data.data;
}

export async function importReOrphanDeal(payload: {
  projectId: number;
  externalDealRef: string;
  buyerMaskedName?: string;
  unitLabel: string;
  dealAmount: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/orphan-deals", payload);
  return res.data.data;
}

export async function claimReOrphanDeal(orphanDealId: number, opportunityId: number, claimEvidence: string): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/orphan-deals/${orphanDealId}/claim`, {
    opportunityId,
    claimEvidence
  });
  return res.data.data;
}

export async function approveReOrphanDeal(orphanDealId: number, approved = true): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/orphan-deals/${orphanDealId}/approve`, null, {
    params: { approved }
  });
  return res.data.data;
}

export async function listReOrphanDeals(projectId?: number, recordId?: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/orphan-deals", {
    params: { projectId, recordId }
  });
  return res.data.data ?? [];
}

export async function createReCommissionDispute(payload: {
  ledgerId: number;
  reasonCode: string;
  detailText: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/commission-disputes", payload);
  return res.data.data;
}

export async function resolveReCommissionDispute(
  disputeId: number,
  payload: { upheld: boolean; financeReply: string; adjustmentDelta?: number }
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/commission-disputes/${disputeId}/resolve`, payload);
  return res.data.data;
}

export async function listReCommissionDisputes(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/commission-disputes");
  return res.data.data ?? [];
}

export async function listRePersonalDeficits(beneficiaryUserId?: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/commissions/personal-deficits", {
    params: beneficiaryUserId ? { beneficiaryUserId } : undefined
  });
  return res.data.data ?? [];
}

export async function triggerReTierRollbackDeficit(payload: {
  projectId: number;
  cancelledOrderId: number;
  beneficiaryUserId: number;
  settlementMonth: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/commissions/tier-rollback-deficit", payload);
  return res.data.data;
}

export async function listReNotifications(params: ReminderQuery = {}): Promise<Reminder[]> {
  const res = await http.get<ApiResponse<Reminder[]>>("/real-estate/notifications",{params});
  return res.data.data ?? [];
}

export async function markReNotificationRead(notifId: number): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/notifications/${notifId}/read`);
  return res.data.data;
}

export async function dispatchReNotification(payload: {
  eventType: string;
  targetUserId: number;
  opportunityId?: number;
  bizVersion?: number;
  title: string;
  body: string;
  critical: boolean;
  escalateToUserId?: number;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/notifications/dispatch", payload);
  return res.data.data;
}

// --- 完整生产闭环补充 API ---
export async function addReFamilyMember(opportunityId: number, payload: ReFamilyMemberInput): Promise<ReOpportunityDetail> {
  const res = await http.post<ApiResponse<ReOpportunityDetail>>(`/real-estate/opportunities/${opportunityId}/members`, payload);
  return res.data.data;
}

export async function addRePreference(opportunityId: number, payload: RePreferenceInput): Promise<ReOpportunityDetail> {
  const res = await http.post<ApiResponse<ReOpportunityDetail>>(`/real-estate/opportunities/${opportunityId}/preferences`, payload);
  return res.data.data;
}

export async function listReMergeHistories(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/dedup/merges");
  return res.data.data ?? [];
}

export async function mergeReCustomers(payload: {
  sourceCustomerId: number;
  targetCustomerId: number;
  relationChoice: string;
  reason?: string;
}): Promise<any> {
  const res = await http.post<ApiResponse<any>>("/real-estate/dedup/merge", payload);
  return res.data.data;
}

export async function unmergeReHistory(mergeId: number, reason: string): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/dedup/merges/${mergeId}/unmerge`, { reason });
  return res.data.data;
}

export async function anonymizeReMember(memberId: number, reason: string): Promise<boolean> {
  const res = await http.post<ApiResponse<boolean>>(`/real-estate/members/${memberId}/anonymize`, { reason });
  return Boolean(res.data.data);
}

export async function listRePendingAssignments(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/assignments/pending");
  return res.data.data ?? [];
}

export async function acceptReAssignment(assignmentId: number): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/assignments/${assignmentId}/accept`);
  return res.data.data;
}

export async function rejectReAssignment(assignmentId: number, reason?: string): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/assignments/${assignmentId}/reject`, null, {
    params: reason ? { reason } : undefined
  });
  return res.data.data;
}

export async function listDemandPools() {
  return (await http.get<ApiResponse<import("../../../../shared/real-estate/crm").PoolChoice[]>>("/real-estate/pools")).data.data ?? [];
}
export async function createDemandPool(poolName:string) {
  await http.post("/real-estate/pools",{poolName,poolCode:"STORE-"+crypto.randomUUID(),scopeType:"STORE"});
}
export async function countPoolDemands() {
  return (await http.get<ApiResponse<number>>("/real-estate/pools/opportunities/count")).data.data;
}
export async function dropReOpportunityToPool(
  opportunityId: number,
  payload: import("../../../../shared/real-estate/crm").DemandHandover
): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/opportunities/${opportunityId}/drop-to-pool`, payload);
  return res.data.data;
}

export async function listReContributions(opportunityId: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>(`/real-estate/opportunities/${opportunityId}/contributions`);
  return res.data.data ?? [];
}

export async function listReVisitRange(startDate: string, endDate: string, scope: "MY" | "TEAM" = "MY"): Promise<ReVisitRow[]> {
  const res = await http.get<ApiResponse<ReVisitRow[]>>("/real-estate/visits/range", {
    params: { startDate, endDate, scope }
  });
  return res.data.data ?? [];
}

export async function reopenReWorkPlan(planId: number): Promise<ReWorkPlanRow> {
  const res = await http.post<ApiResponse<ReWorkPlanRow>>(`/real-estate/work-plans/${planId}/reopen`);
  return res.data.data;
}

export async function carryOverReWorkPlan(planId: number, targetDate: string, reason: string): Promise<ReWorkPlanRow> {
  const res = await http.post<ApiResponse<ReWorkPlanRow>>(`/real-estate/work-plans/${planId}/carry-over`, {
    targetDate,
    reason
  });
  return res.data.data;
}

export async function decideReLeave(id:number,approved:boolean,delegateUserId?:number): Promise<void> {
  await http.post(`/real-estate/leave-delegations/${id}/decision`,undefined,{params:{approved,delegateUserId}});
}
export async function listReLeaveDelegations(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/leave-delegations");
  return res.data.data ?? [];
}

export async function listReInfoLayers(projectId: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>(`/real-estate/projects/${projectId}/info-layers`);
  return res.data.data ?? [];
}

export async function upsertReInfoLayer(projectId: number, payload: Record<string, any>): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/projects/${projectId}/info-layers`, payload);
  return res.data.data;
}

export async function resolveReEffectiveInfo(projectId: number, params?: { phaseCode?: string; buildingCode?: string; unitLabel?: string }): Promise<any> {
  const res = await http.get<ApiResponse<any>>(`/real-estate/projects/${projectId}/effective-info`, { params });
  return res.data.data;
}

export async function saveReModelBinding(projectId: number, payload: Record<string, any>): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/projects/${projectId}/model-bindings`, payload);
  return res.data.data;
}

export async function listReUnitsByModelNode(projectId: number, nodeId: string): Promise<ReUnitRow[]> {
  const res = await http.get<ApiResponse<ReUnitRow[]>>(
    `/real-estate/projects/${projectId}/model-nodes/${encodeURIComponent(nodeId)}/units`
  );
  return res.data.data ?? [];
}

export async function listReFilings(projectId?: number, recordId?: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/filings", {
    params: { projectId, recordId }
  });
  return res.data.data ?? [];
}

export interface ReQuoteRow {
  id: number; projectId: number; opportunityId: number; unitId: number; unitLabel?: string; productType?: string;
  currency:string; listTotalPrice:number; payableTotalPrice:number; discountAmount:number; approvalStatus:string; validUntil:string; subscribable?:boolean;
}
export async function listReQuotes(projectId?:number, opportunityId?:number, recordId?:number,
  options:{subscribable?:boolean;beforeId?:number;size?:number;signal?:AbortSignal}={}):Promise<ReQuoteRow[]> {
  const {signal,...filter}=options;
  const res = await http.get<ApiResponse<ReQuoteRow[]>>("/real-estate/quotes", {
    signal, params: { projectId, opportunityId, recordId, ...filter }
  });
  return res.data.data ?? [];
}

export async function listReLotteryChips(projectId?: number, batchCode?: string, recordId?: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/lottery/chips", {
    params: { projectId, batchCode, recordId }
  });
  return res.data.data ?? [];
}

export async function compareReQuotes(quoteIdA: number, quoteIdB: number): Promise<any> {
  const res = await http.get<ApiResponse<any>>("/real-estate/quotes/compare", {
    params: { quoteIdA, quoteIdB }
  });
  return res.data.data;
}

export async function listReShareGrants(opportunityId?: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/shares", {
    params: opportunityId ? { opportunityId } : undefined
  });
  return res.data.data ?? [];
}

export async function revokeReShareGrant(shareId: number): Promise<{ revoked: boolean }> {
  const res = await http.post<ApiResponse<{ revoked: boolean }>>(`/real-estate/shares/${shareId}/revoke`);
  return res.data.data;
}

export async function listReCrossStoreCoops(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/coops");
  return res.data.data ?? [];
}

export async function listReStoreOaItems(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/oa-items");
  return res.data.data ?? [];
}

export async function reviewReStoreOaItem(oaId: number, approved: boolean): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/oa-items/${oaId}/review`, null, {
    params: { approved }
  });
  return res.data.data;
}

export async function listReDirectExpenses(projectId?: number): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/expenses", {
    params: projectId ? { projectId } : undefined
  });
  return res.data.data ?? [];
}

export async function listReOfflineConflicts(): Promise<any[]> {
  const res = await http.get<ApiResponse<any[]>>("/real-estate/offline/conflicts");
  return res.data.data ?? [];
}

export async function resolveReOfflineConflict(conflictId: number, acceptLocal: boolean): Promise<any> {
  const res = await http.post<ApiResponse<any>>(`/real-estate/offline/conflicts/${conflictId}/resolve`, null, {
    params: { acceptLocal }
  });
  return res.data.data;
}

export async function resolveReGroupPolicyEffective(policyKey: string, cityRegionNodeId?: number, storeNodeId?: number): Promise<any> {
  const res = await http.get<ApiResponse<any>>("/real-estate/group/policies/effective", {
    params: { policyKey, cityRegionNodeId, storeNodeId }
  });
  return res.data.data;
}


// --- V131 动态多级组织指挥台、目标拆解与五大经营统计大屏 ---

export interface ReOrgNodeItem {
  id: number;
  parentId: number | null;
  deptName: string;
  deptType?: string;
  memberCount: number;
  childCount: number;
}

export interface ReOrgTreeResponse {
  companyWide: boolean;
  currentUserDeptId?: number;
  rootDeptIds: number[];
  nodes: ReOrgNodeItem[];
}

export interface ReCockpitOverview {
  periodMonth: string;
  activeDeptId?: number;
  activeDeptName: string;
  companyWide: boolean;
  hasChildDepts: boolean;
  kpis: {
    activeOpportunities: number;
    overdueOpportunities: number;
    periodVisits: number;
    subscribedOrders: number;
    signedOrders: number;
    signedGmv: number;
    cashReceived: number;
    agencyFeeReceived: number;
    accruedCommission: number;
    clawbackCommission: number;
    targetSignedAmount: number;
    targetSignedUnits: number;
    achievementPct: number;
  };
  funnel: FunnelStage[];
  childNodes: Array<{
    deptId: number;
    deptName: string;
    childCount: number;
    memberCount: number;
    activeOpportunities: number;
    overdueOpportunities: number;
    periodVisits: number;
    signedOrders: number;
    signedGmv: number;
    targetSignedAmount: number;
    targetSignedUnits: number;
    achievementPct: number;
  }>;
  memberRankings: Array<{
    userId: number;
    userName: string;
    deptId?: number;
    deptName: string;
    activeOpportunities: number;
    overdueOpportunities: number;
    periodVisits: number;
    signedOrders: number;
    signedGmv: number;
    conversionPct: number;
    targetSignedAmount: number;
    achievementPct: number;
    quadrantTag: string;
  }>;
  trend: Array<{ month: string; signedGmv: number; cashReceived: number; visitCount: number; signedUnits: number }>;
  pendingActions: {
    pendingLeaves: number;
    pendingQuotes: number;
    pendingCoops: number;
    pendingOrphans: number;
    openDisputes: number;
    overdueOpportunities: number;
  };
  recentDeals: Array<{
    orderId: number;
    orderNo: string;
    projectName: string;
    unitLabel: string;
    deptName: string;
    amount: number;
    signedAt?: string;
  }>;
}

export interface ReInventoryDiagnostics {
  projects: Array<{
    projectId: number;
    projectName: string;
    city: string;
    saleStatus: string;
    totalUnits: number;
    forSaleUnits: number;
    heldUnits: number;
    signedUnits: number;
    totalValue: number;
    soldValue: number;
    sellThroughPct: number;
    staleUnits: number;
  }>;
  rejectionReasons: Array<{ reasonCode: string; reasonLabel: string; count: number }>;
}

export interface ReFinanceRisk {
  selfSaleCash: number;
  developerEscrowCash: number;
  agencyFeeCash: number;
  totalClawback: number;
  pendingDeficit: number;
  agingBuckets: Array<{ bucketLabel: string; scheduleCount: number; unpaidAmount: number }>;
  legalEntityLedgers: Array<{
    legalEntity: string;
    periodMonth: string;
    totalReceipt: number;
    totalCommission: number;
    status: string;
  }>;
}

export interface ReSecurityGovernance {
  totalPhoneReveals30d: number;
  recordingConsentTotal: number;
  recordingWithdrawnCount: number;
  pendingOfflineConflicts: number;
  totalAuditEvents30d: number;
  topPhoneRevealers: Array<{ userId: number; userName: string; revealCount: number }>;
}

export interface ReScopeGovernanceRow {
  id: number;
  subjectType: "ROLE" | "USER";
  subjectId: number;
  subjectLabel: string;
  projectIds: number[];
  legalEntities: string[];
  maxDiscountPct?: number | null;
  subtreeAdminFlag: boolean;
  remark?: string;
  updatedAt?: string;
}

export async function getReCockpitOrgTree(): Promise<ReOrgTreeResponse> {
  const res = await http.get<ApiResponse<ReOrgTreeResponse>>("/real-estate/cockpit/org-tree");
  return res.data.data;
}

export async function getFunnelPage(params: FunnelQuery) {
  const res = await http.get<ApiResponse<FunnelPage>>("/real-estate/cockpit/funnel", { params });
  return res.data.data;
}

export async function getReCockpitOverview(deptId?: number, month?: string): Promise<ReCockpitOverview> {
  const res = await http.get<ApiResponse<ReCockpitOverview>>("/real-estate/cockpit/overview", {
    params: { deptId, month }
  });
  return res.data.data;
}

export async function saveReOrgTargets(
  items: Array<{
    deptId: number;
    parentDeptId?: number | null;
    periodMonth: string;
    signedAmount: number;
    signedUnits: number;
    visitTarget?: number;
    cashTarget?: number;
  }>
): Promise<void> {
  await http.post("/real-estate/cockpit/org-targets", { items });
}

export async function getReInventoryDiagnostics(): Promise<ReInventoryDiagnostics> {
  const res = await http.get<ApiResponse<ReInventoryDiagnostics>>("/real-estate/cockpit/inventory-diagnostics");
  return res.data.data;
}

export async function getReFinanceRisk(): Promise<ReFinanceRisk> {
  const res = await http.get<ApiResponse<ReFinanceRisk>>("/real-estate/cockpit/finance-risk");
  return res.data.data;
}

export async function getReSecurityGovernance(): Promise<ReSecurityGovernance> {
  const res = await http.get<ApiResponse<ReSecurityGovernance>>("/real-estate/cockpit/security-governance");
  return res.data.data;
}

export async function listReScopeGovernance(): Promise<ReScopeGovernanceRow[]> {
  const res = await http.get<ApiResponse<ReScopeGovernanceRow[]>>("/real-estate/cockpit/scope-governance");
  return res.data.data ?? [];
}

export async function saveReScopeGovernance(payload: {
  subjectType: "ROLE" | "USER";
  subjectId: number;
  projectIds: number[];
  legalEntities: string[];
  maxDiscountPct?: number;
  subtreeAdminFlag: boolean;
  remark?: string;
}): Promise<void> {
  await http.put("/real-estate/cockpit/scope-governance", payload);
}

export async function createReTeamCoaching(payload: {
  ownerUserId: number;
  opportunityId?: number;
  title: string;
  dueDate: string;
}): Promise<number> {
  const res = await http.post<ApiResponse<number>>("/real-estate/team/coaching", payload);
  return res.data.data;
}


export interface ReSalesRankingsResponse {
  periodType: "MONTH" | "QUARTER" | "YEAR";
  periodLabel: string;
  activeDeptId?: number;
  activeDeptName: string;
  personalRankings: Array<{
    rank: number;
    userId: number;
    userName: string;
    deptId?: number;
    deptName: string;
    signedGmv: number;
    signedUnits: number;
    cashReceived: number;
    visitCount: number;
    conversionPct: number;
    targetAmount: number;
    achievementPct: number;
  }>;
  teamRankings: Array<{
    rank: number;
    deptId: number;
    deptName: string;
    memberCount: number;
    signedGmv: number;
    signedUnits: number;
    perCapitaGmv: number;
    visitCount: number;
    targetAmount: number;
    achievementPct: number;
  }>;
  projectRankings: Array<{
    rank: number;
    projectId: number;
    projectName: string;
    city: string;
    signedUnits: number;
    signedGmv: number;
    sellThroughPct: number;
  }>;
}

export async function getReSalesRankings(
  periodType: "MONTH" | "QUARTER" | "YEAR" = "MONTH",
  month?: string,
  deptId?: number
): Promise<ReSalesRankingsResponse> {
  const res = await http.get<ApiResponse<ReSalesRankingsResponse>>("/real-estate/cockpit/rankings", {
    params: { periodType, month, deptId }
  });
  return res.data.data;
}

// ==================== AI 精准赋能接口 ====================

export interface ReAiExecutiveBrief {
  periodMonth: string;
  activeDeptName: string;
  healthScore: number;
  healthLevel: "EXCELLENT" | "STEADY" | "ALERT";
  headline: string;
  summary: string;
  rootCauses: Array<{
    title: string;
    severity: "HIGH" | "MEDIUM" | "LOW" | string;
    evidence: string;
    impact: string;
  }>;
  actionPlan: Array<{
    priority: string;
    ownerRole: string;
    action: string;
    expectedLift: string;
  }>;
  aiSource: string;
  modelId: string;
  runNo: string;
  generatedAt: string;
}

export interface ReAiDealCopilot {
  opportunityId: number;
  opportunityTitle: string;
  winProbability: number;
  temperature: "HOT" | "WARM" | "COOLING" | "AT_RISK" | string;
  scoreDrivers: string[];
  buyerResistances: Array<{
    category: string;
    signal: string;
    severity: "HIGH" | "MEDIUM" | "LOW" | string;
  }>;
  objectionPlaybooks: Array<{
    objection: string;
    responseScript: string;
    tacticalGoal: string;
  }>;
  wechatFollowUpCopy: string;
  nextBestAction: string;
  managerBrief: {
    buyerProfile: string;
    blindSpots: string[];
    managerOpeningScript: string;
    recommendedIntervention: string;
  };
  aiSource: string;
  modelId: string;
  runNo: string;
  generatedAt: string;
}

export interface ReAiProjectMaterialResult {
  projectId?: number | null;
  projectName?: string | null;
  projectSummary: string;
  highlights: string[];
  riskNotes: string[];
  extractedFacts: Record<string, string>;
  extractedBuildings: BuildingProfile[];
  sandtable?: Sandtable | null;
  recordSummary: string;
  appliedToProject: boolean;
  aiSource: string;
  modelId: string;
  runNo: string;
  generatedAt: string;
}

export async function generateReExecutiveBrief(deptId?: number, month?: string): Promise<ReAiExecutiveBrief> {
  const res = await http.post<ApiResponse<ReAiExecutiveBrief>>("/real-estate/ai/executive-brief", {
    deptId,
    month
  });
  return res.data.data;
}

export async function generateReDealCopilot(opportunityId: number): Promise<ReAiDealCopilot> {
  const res = await http.post<ApiResponse<ReAiDealCopilot>>(`/real-estate/ai/opportunities/${opportunityId}/deal-copilot`);
  return res.data.data;
}

export async function parseReProjectMaterials(params: {
  projectId?: number;
  rawText?: string;
  planImage?: File | null;
  autoApplyToProject?: boolean;
}): Promise<ReAiProjectMaterialResult> {
  const form = new FormData();
  if (params.projectId != null) form.append("projectId", String(params.projectId));
  if (params.rawText) form.append("rawText", params.rawText);
  if (params.planImage) form.append("planImage", params.planImage);
  form.append("autoApplyToProject", String(Boolean(params.autoApplyToProject)));
  const res = await http.post<ApiResponse<ReAiProjectMaterialResult>>("/real-estate/ai/projects/parse-materials", form, {
    headers: { "Content-Type": "multipart/form-data" }
  });
  return res.data.data;
}

// ==================== P1 & P2 AI 赋能接口 ====================

export interface ReAiProposalUnit {
  unitId: number;
  projectName: string;
  unitLabel: string;
  layoutText: string;
  areaSqm: string;
  totalPrice: string;
  unitPricePerSqm: string;
  downPaymentAmount: string;
  monthlyPayment: string;
  pros: string;
  attentionNote: string;
}

export interface ReAiProposalResult {
  opportunityId: number;
  opportunityTitle: string;
  headline: string;
  executivePitch: string;
  downPaymentPct: number;
  loanYears: number;
  annualRatePct: number;
  units: ReAiProposalUnit[];
  wechatShareText: string;
  aiSource: string;
  modelId: string;
  runNo: string;
  generatedAt: string;
}

export interface ReAiAskDataResult {
  question: string;
  intentCategory: string;
  answer: string;
  columns: string[];
  rows: Array<Record<string, any>>;
  suggestedFollowUps: string[];
  aiSource: string;
  modelId: string;
  runNo: string;
  generatedAt: string;
}

export interface RePublicShareFaqResult {
  answer: string;
  citedFacts: string[];
  suggestedQuestions: string[];
  aiSource: string;
  generatedAt: string;
}

export interface ReAiComplianceViolation {
  category: string;
  severity: "HIGH" | "MEDIUM" | "LOW" | string;
  matchedQuote: string;
  legalRisk: string;
  compliantRewrite: string;
}

export interface ReAiComplianceAuditResult {
  riskScore: number;
  riskLevel: "PASS" | "WARNING" | "BLOCK" | string;
  summary: string;
  violations: ReAiComplianceViolation[];
  aiSource: string;
  modelId: string;
  runNo: string;
  generatedAt: string;
}

export interface ReAiRoleplayResult {
  persona: string;
  personaLabel: string;
  buyerReply: string;
  coachScore: number;
  coachFeedback: string;
  goldScript: string;
  nextHints: string[];
  aiSource: string;
  modelId: string;
  generatedAt: string;
}

export async function generateReBuyerProposal(
  opportunityId: number,
  payload?: { unitIds?: number[]; downPaymentPct?: number; loanYears?: number; annualRatePct?: number }
): Promise<ReAiProposalResult> {
  const res = await http.post<ApiResponse<ReAiProposalResult>>(`/real-estate/ai/opportunities/${opportunityId}/proposal`, payload || {});
  return res.data.data;
}

export async function askReBusinessData(payload: { question: string; deptId?: number; month?: string }): Promise<ReAiAskDataResult> {
  const res = await http.post<ApiResponse<ReAiAskDataResult>>("/real-estate/ai/ask-data", payload);
  return res.data.data;
}

export async function getPublicReShareFaq(token: string, phoneLast4: string, question: string): Promise<RePublicShareFaqResult> {
  const res = await http.post<ApiResponse<RePublicShareFaqResult>>(`/public/real-estate/shares/${encodeURIComponent(token)}/faq`, {
    phoneLast4,
    question
  });
  return res.data.data;
}

export async function auditReCompliance(payload: { opportunityId?: number; speakerName?: string; transcript: string }): Promise<ReAiComplianceAuditResult> {
  const res = await http.post<ApiResponse<ReAiComplianceAuditResult>>("/real-estate/ai/compliance-audit", payload);
  return res.data.data;
}

export async function runReSalesRoleplay(payload: {
  persona: string;
  projectId?: number;
  history?: Array<{ role: string; content: string }>;
  userReply?: string;
}): Promise<ReAiRoleplayResult> {
  const res = await http.post<ApiResponse<ReAiRoleplayResult>>("/real-estate/ai/roleplay", payload);
  return res.data.data;
}

// ============================================================
// 任意层级穿透式管理（Fractal Subtree Governance）完整版 API
// ============================================================

export type ReSubtreePeriodType = "DAY" | "WEEK" | "MONTH" | "QUARTER" | "YEAR" | "CUSTOM";

export interface ReSubtreePeriodKpis {
  signedGmv: number;
  signedOrders: number;
  subscribedOrders: number;
  cashReceived: number;
  periodVisits: number;
  newOpportunities: number;
  followUpCount: number;
  effectiveFollowUps: number;
  activeOpportunities: number;
  overdueOpportunities: number;
  conversionPct: number;
  targetAmount: number;
  achievementPct: number;
}

export interface ReSubtreeTrendPoint {
  bucket: string;
  signedGmv: number;
  signedOrders: number;
  visitCount: number;
  followUpCount: number;
}

export interface ReSubtreeDealRow {
  orderId: number;
  orderNo: string;
  projectName: string;
  unitLabel: string;
  ownerName: string;
  amount: number;
  signedAt: string;
}

export interface ReSubtreePeriodComparison {
  prevPeriodLabel: string;
  prevSignedGmv: number;
  gmvDeltaPct: number;
  prevSignedOrders: number;
  ordersDelta: number;
  prevCashReceived: number;
  cashDeltaPct: number;
  prevVisits: number;
  visitsDeltaPct: number;
  prevFollowUps: number;
  followUpsDeltaPct: number;
}

export interface ReSubtreePerformanceDossier {
  targetType: "DEPT" | "USER";
  targetId: number;
  targetName: string;
  deptName: string;
  periodType: ReSubtreePeriodType;
  periodLabel: string;
  startDate: string;
  endDate: string;
  kpis: ReSubtreePeriodKpis;
  comparison?: ReSubtreePeriodComparison;
  trend: ReSubtreeTrendPoint[];
  recentDeals: ReSubtreeDealRow[];
}

export interface ReSubtreeOpportunityRow {
  id: number;
  opportunityCode: string;
  title: string;
  ownerUserId: number;
  ownerUserName: string;
  deptName: string;
  stage: string;
  intentLevel: number;
  budgetMin: number | null;
  budgetMax: number | null;
  nextActionDueAt: string | null;
  overdue: boolean;
  nextAction: string | null;
}

export interface ReSubtreeActivityRow {
  id: number;
  kind: "FOLLOW_UP" | "VISIT";
  occurredAt: string;
  operatorName: string;
  opportunityTitle: string;
  channel: string;
  summary: string;
  effective: boolean;
  nextAction: string | null;
}

export interface ReSubtreePeerOption {
  userId: number;
  userName: string;
  deptId: number | null;
  deptName: string;
}

export interface ReSubtreeActionReceipt {
  affectedCount: number;
  message: string;
}

export async function getReSubtreeDossier(params: {
  deptId?: number;
  userId?: number;
  periodType?: ReSubtreePeriodType;
  startDate?: string;
  endDate?: string;
}): Promise<ReSubtreePerformanceDossier> {
  const res = await http.get<ApiResponse<ReSubtreePerformanceDossier>>("/real-estate/governance/subtree/dossier", {
    params
  });
  return res.data.data;
}

export async function listReSubtreeOpportunities(params: {
  deptId?: number;
  userId?: number;
  overdueOnly?: boolean;
}): Promise<ReSubtreeOpportunityRow[]> {
  const res = await http.get<ApiResponse<ReSubtreeOpportunityRow[]>>("/real-estate/governance/subtree/opportunities", {
    params
  });
  return res.data.data;
}

export async function listReSubtreeActivities(params: {
  deptId?: number;
  userId?: number;
  periodType?: ReSubtreePeriodType;
  startDate?: string;
  endDate?: string;
}): Promise<ReSubtreeActivityRow[]> {
  const res = await http.get<ApiResponse<ReSubtreeActivityRow[]>>("/real-estate/governance/subtree/activities", {
    params
  });
  return res.data.data;
}

export async function listReSubtreePeers(): Promise<ReSubtreePeerOption[]> {
  const res = await http.get<ApiResponse<ReSubtreePeerOption[]>>("/real-estate/governance/subtree/peers");
  return res.data.data;
}

export async function reassignReSubtreeOpportunities(payload: {
  opportunityIds: number[];
  targetUserId: number;
  reason?: string;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.post<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/opportunities/reassign",
    payload
  );
  return res.data.data;
}

export async function dropReSubtreeOpportunities(payload: {
  opportunityIds: number[];
  reason?: string;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.post<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/opportunities/drop-pool",
    payload
  );
  return res.data.data;
}

export async function saveReSubtreePersonalTarget(payload: {
  ownerUserId: number;
  periodMonth: string;
  signedAmount: number;
  signedUnits?: number;
  visitTarget?: number;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.put<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/personal-target",
    payload
  );
  return res.data.data;
}

export async function transferReSubtreeUserDept(payload: {
  userId: number;
  targetDeptId: number;
  reason?: string;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.post<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/users/transfer-dept",
    payload
  );
  return res.data.data;
}

export async function delegateReSubtreeScope(payload: {
  subjectType: "USER" | "DEPT";
  subjectId: number;
  projectIds?: number[];
  legalEntities?: string[];
  maxDiscountPct?: number | null;
  subtreeAdminFlag: boolean;
  remark?: string;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.put<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/delegate-scope",
    payload
  );
  return res.data.data;
}

export async function createReSubtreeDepartment(payload: {
  parentDeptId: number;
  deptName: string;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.post<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/departments",
    payload
  );
  return res.data.data;
}

export interface ReSubtreeApprovalItem {
  itemType: "QUOTE" | "LEAVE" | "COOP";
  itemId: number;
  title: string;
  applicantName: string;
  deptName: string;
  summary: string;
  amount: number;
  status: string;
  createdAt: string;
}

export interface ReSubtreeOffboardReceipt {
  reassignedOpportunities: number;
  reassignedVisits: number;
  reassignedPlans: number;
  accountDisabled: boolean;
  message: string;
}

export interface ReSubtreeReceiptRow {
  id: number;
  orderNo: string;
  projectName: string;
  ownerName: string;
  receiptKind: string;
  amount: number;
  voucherNo: string;
  receivedAt: string;
}

export interface ReSubtreeOverdueScheduleRow {
  id: number;
  orderNo: string;
  projectName: string;
  ownerName: string;
  phaseKind: string;
  dueAmount: number;
  paidAmount: number;
  unpaidAmount: number;
  dueDate: string;
  overdueDays: number;
}

export interface ReSubtreeCommissionRow {
  id: number;
  orderNo: string;
  projectName: string;
  beneficiaryName: string;
  contributionRole: string;
  ledgerType: string;
  commissionAmount: number;
  settlementMonth: string;
  settlementStatus: string;
  createdAt: string;
}

export interface ReSubtreeFinanceLedger {
  confirmedCash: number;
  overdueReceivable: number;
  overdueScheduleCount: number;
  accruedCommission: number;
  paidCommission: number;
  clawbackCommission: number;
  receipts: ReSubtreeReceiptRow[];
  overdueSchedules: ReSubtreeOverdueScheduleRow[];
  commissions: ReSubtreeCommissionRow[];
}

export interface ReSubtreeRiskAuditEvent {
  id: number;
  actorUserName: string;
  actionType: string;
  actionLabel: string;
  riskLevel: "HIGH" | "MEDIUM" | "INFO";
  targetType: string;
  targetId: string;
  detailSummary: string;
  createdAt: string;
}

export interface ReSubtreeRiskAudit {
  totalEvents: number;
  phoneRevealCount: number;
  poolDropCount: number;
  priceChangeCount: number;
  highRiskCount: number;
  events: ReSubtreeRiskAuditEvent[];
}

export async function listReSubtreeApprovals(params: {
  deptId?: number;
  userId?: number;
}): Promise<ReSubtreeApprovalItem[]> {
  const res = await http.get<ApiResponse<ReSubtreeApprovalItem[]>>("/real-estate/governance/subtree/approvals", {
    params
  });
  return res.data.data;
}

export async function decideReSubtreeApproval(payload: {
  itemType: "QUOTE" | "LEAVE" | "COOP";
  itemId: number;
  approved: boolean;
  comment?: string;
}): Promise<ReSubtreeActionReceipt> {
  const res = await http.post<ApiResponse<ReSubtreeActionReceipt>>(
    "/real-estate/governance/subtree/approvals/decide",
    payload
  );
  return res.data.data;
}

export async function offboardReSubtreeUser(payload: {
  userId: number;
  successorUserId: number;
  disableAccount: boolean;
  reason?: string;
}): Promise<ReSubtreeOffboardReceipt> {
  const res = await http.post<ApiResponse<ReSubtreeOffboardReceipt>>(
    "/real-estate/governance/subtree/users/offboard-handover",
    payload
  );
  return res.data.data;
}

export async function getReSubtreeFinanceLedger(params: {
  deptId?: number;
  userId?: number;
  periodType?: ReSubtreePeriodType;
  startDate?: string;
  endDate?: string;
}): Promise<ReSubtreeFinanceLedger> {
  const res = await http.get<ApiResponse<ReSubtreeFinanceLedger>>("/real-estate/governance/subtree/finance-ledger", {
    params
  });
  return res.data.data;
}

export async function getReSubtreeRiskAudit(params: {
  deptId?: number;
  userId?: number;
  periodType?: ReSubtreePeriodType;
  startDate?: string;
  endDate?: string;
}): Promise<ReSubtreeRiskAudit> {
  const res = await http.get<ApiResponse<ReSubtreeRiskAudit>>("/real-estate/governance/subtree/risk-audit", {
    params
  });
  return res.data.data;
}

export interface ReOverduePlanItem {
  id: number;
  title: string;
  opportunityId: number | null;
  planDate: string;
  overdueDays: number;
  status: string;
  planType: string;
}

export interface ReOverdueOppItem {
  id: number;
  opportunityCode: string;
  title: string;
  stage: string;
  nextAction: string;
  nextActionDueAt: string;
  overdueHours: number;
}

export interface ReUpcomingVisitItem {
  id: number;
  opportunityId: number;
  opportunityTitle: string;
  projectCode: string;
  scheduledStartAt: string;
  minutesUntilStart: number;
  status: string;
}

export interface ReWorkbenchActionCenter {
  followQueue: Array<Pick<ReOpportunitySummary, "id" | "title" | "ownerUserId" | "ownerUserName" | "intentLevel" | "nextAction" | "nextActionDueAt">>;
  overduePlans: ReOverduePlanItem[];
  overdueOpportunities: ReOverdueOppItem[];
  upcomingVisits: ReUpcomingVisitItem[];
  newlyGeneratedReminders: number;
}

export async function getReWorkbenchActionCenter(team = false): Promise<ReWorkbenchActionCenter> {
  const res = await http.get<ApiResponse<ReWorkbenchActionCenter>>("/real-estate/workbench/action-center", { params: { team } });
  return res.data.data;
}

export async function markAllReNotificationsRead(): Promise<void> {
  await http.post("/real-estate/notifications/read-all");
}

export interface ReBusinessReminderItem {
  id: string;
  category: "RISK" | "POOL" | "FOLLOWUP" | "VISIT" | "APPROVAL" | "FINANCE";
  title: string;
  summary: string;
  timeText: string;
  routePath: string;
  critical: boolean;
  opportunityId?: number | null;
}

export interface ReMenuBadgesResponse {
  badges: Record<string, number>;
  items: ReBusinessReminderItem[];
  totalCount: number;
}

export async function getReMenuBadges(): Promise<ReMenuBadgesResponse> {
  const res = await http.get<ApiResponse<ReMenuBadgesResponse>>("/real-estate/workbench/menu-badges");
  return res.data.data;
}

export interface ReLeadDispatchPayload {
  targetUserId: number;
  customerSalutation: string;
  customerMobile?: string;
  title?: string;
  originalSource?: string;
  budgetMin?: number;
  budgetMax?: number;
  nextAction?: string;
  dispatchNote?: string;
}

export interface ReLeadDispatchReceipt {
  opportunityId: number;
  targetUserName: string;
  message: string;
}

export interface ReLeadDispatchRow {
  opportunityId: number;
  title: string;
  sourceChannel: string;
  dispatchNote: string;
  budgetMin?: number;
  budgetMax?: number;
  stage: string;
  intentLevel: number;
  nextAction: string;
  nextActionDueAt: string;
  overdue: boolean;
  ownerUserId?: number;
  ownerUserName: string;
  ownerDeptName: string;
  dispatcherUserId?: number;
  dispatcherUserName: string;
  dispatchedAt: string;
  reassignCount: number;
  followUpCount: number;
  lastFollowUpAt: string;
  lastFollowUpSummary: string;
  visitCount: number;
}

export interface ReLeadDispatchLedgerResponse {
  totalDispatched: number;
  todayDispatched: number;
  uncontactedCount: number;
  activeFollowingCount: number;
  overdueCount: number;
  dealCount: number;
  lostCount: number;
  items: ReLeadDispatchRow[];
}

export interface ReLeadDispatchHistoryItem {
  id: number;
  dispatcherUserId?: number;
  dispatcherUserName: string;
  targetUserId?: number;
  targetUserName: string;
  targetDeptName: string;
  sourceChannel: string;
  dispatchNote: string;
  dispatchType: "INITIAL" | "REASSIGN" | string;
  dispatchedAt: string;
}

export async function listReLeadDispatchTargets(): Promise<ReSubtreePeerOption[]> {
  const res = await http.get<ApiResponse<ReSubtreePeerOption[]>>("/real-estate/opportunities/dispatch-targets");
  return res.data.data ?? [];
}

export async function getReLeadDispatchLedger(): Promise<ReLeadDispatchLedgerResponse> {
  const res = await http.get<ApiResponse<ReLeadDispatchLedgerResponse>>("/real-estate/opportunities/dispatch-ledger");
  return res.data.data;
}

export async function listReLeadDispatchHistory(opportunityId: number): Promise<ReLeadDispatchHistoryItem[]> {
  const res = await http.get<ApiResponse<ReLeadDispatchHistoryItem[]>>(`/real-estate/opportunities/dispatch/${opportunityId}/history`);
  return res.data.data ?? [];
}

export async function dispatchReCompanyLead(payload: ReLeadDispatchPayload): Promise<ReLeadDispatchReceipt> {
  const res = await http.post<ApiResponse<ReLeadDispatchReceipt>>("/real-estate/opportunities/dispatch", payload);
  return res.data.data;
}

export async function reassignReDispatchedLead(
  opportunityId: number,
  payload: { targetUserId: number; reason?: string }
): Promise<ReLeadDispatchReceipt> {
  const res = await http.post<ApiResponse<ReLeadDispatchReceipt>>(
    `/real-estate/opportunities/dispatch/${opportunityId}/reassign`,
    payload
  );
  return res.data.data;
}

export async function nudgeReDispatchedLead(
  opportunityId: number,
  message?: string
): Promise<ReLeadDispatchReceipt> {
  const res = await http.post<ApiResponse<ReLeadDispatchReceipt>>(
    `/real-estate/opportunities/dispatch/${opportunityId}/nudge`,
    { message }
  );
  return res.data.data;
}

export interface ReOpportunityTimelineEvent {
  eventId: string;
  eventType: "CREATE" | "DISPATCH" | "REASSIGN" | "VISIT" | "FOLLOWUP" | "ORDER" | string;
  status: string;
  statusLabel: string;
  badgeType: "primary" | "success" | "warning" | "danger" | "info" | string;
  title: string;
  summary: string;
  operatorName: string;
  occurredAt: string;
  projectName: string;
  extraTag: string;
}

export async function getReOpportunityTimeline(opportunityId: number): Promise<ReOpportunityTimelineEvent[]> {
  const res = await http.get<ApiResponse<ReOpportunityTimelineEvent[]>>(`/real-estate/opportunities/${opportunityId}/timeline`);
  return res.data.data ?? [];
}

export interface ReProjectFilingRecord {
  id: number;
  opportunityId: number;
  projectId: number;
  projectName: string;
  filingContactName: string;
  filingContactPhone: string;
  customerName: string;
  customerPhoneMasked: string;
  advisorUserId: number;
  advisorName: string;
  advisorPhone: string;
  expectedVisitAt: string;
  protectionDays: number;
  expiresAt: string;
  effectiveStatus: "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "VISITED" | string;
  statusLabel: string;
  remainingHours: number;
  countdownText: string;
  filingText: string;
  remark: string;
  createdAt: string;
}

export async function listAllReFilings(params?: { keyword?: string; status?: string }): Promise<ReProjectFilingRecord[]> {
  const res = await http.get<ApiResponse<ReProjectFilingRecord[]>>("/real-estate/filings/ledger", { params });
  return res.data.data ?? [];
}

export async function listReOpportunityFilings(opportunityId: number): Promise<ReProjectFilingRecord[]> {
  const res = await http.get<ApiResponse<ReProjectFilingRecord[]>>(`/real-estate/opportunities/${opportunityId}/filings`);
  return res.data.data ?? [];
}

export async function createReOpportunityFiling(
  opportunityId: number,
  payload: {
    projectId: number;
    expectedVisitAt?: string;
    protectionDays?: number;
    remark?: string;
  }
): Promise<ReProjectFilingRecord> {
  const res = await http.post<ApiResponse<ReProjectFilingRecord>>(
    `/real-estate/opportunities/${opportunityId}/filings`,
    payload
  );
  return res.data.data;
}

export async function renewReFiling(filingId: number, protectionDays?: number): Promise<ReProjectFilingRecord> {
  const res = await http.post<ApiResponse<ReProjectFilingRecord>>(
    `/real-estate/filings/${filingId}/renew`,
    protectionDays ? { protectionDays } : {}
  );
  return res.data.data;
}

export async function markReFilingVisited(filingId: number): Promise<ReProjectFilingRecord> {
  const res = await http.post<ApiResponse<ReProjectFilingRecord>>(`/real-estate/filings/${filingId}/mark-visited`, {});
  return res.data.data;
}

// ==================== AI 识客建档 & 全链路促转化作战中心 ====================

export interface ReAiLeadExtractResult {
  customerSalutation: string;
  customerMobile: string;
  suggestedTitle: string;
  originalSource: string;
  budgetMin?: number;
  budgetMax?: number;
  bedrooms?: string;
  minArea?: number;
  maxArea?: number;
  purpose?: string;
  paymentMethod?: string;
  intentLevel: number;
  blockersText?: string;
  suggestedNextAction: string;
  matchedProjects: Array<{
    projectId: number;
    projectCode: string;
    projectName: string;
    district?: string;
  }>;
  familyMembers: Array<{
    salutation: string;
    preference: string;
  }>;
  icebreakerScript: string;
  extractedTags: string[];
  aiSource: string;
  modelId: string;
}

export interface ReFunnelStageItem {
  stageKey: string;
  stageLabel: string;
  count: number;
  rateFromTop: number;
  hint: string;
}

export interface ReChannelConversionStats {
  channelKey: string;
  channelLabel: string;
  totalLeads: number;
  contactedLeads: number;
  filedLeads: number;
  visitedLeads: number;
  intentOrQuotedLeads: number;
  signedOrders: number;
  visitRate: number;
  signRate: number;
}

export interface ReStalledLeadItem {
  opportunityId: number;
  opportunityCode: string;
  title: string;
  ownerUserId?: number;
  ownerUserName: string;
  originBadge: string;
  acquisitionTag?: string;
  stage: string;
  intentLevel: number;
  canNudge: boolean;
  nudgePending: boolean;
  previousAgreement?: string;
  bottleneckType: string;
  bottleneckLabel: string;
  stalledHours: number;
  projectHint?: string;
  diagnosis: string;
  suggestedAction: string;
  wechatBoostScript: string;
}

export interface ReConversionRadarResponse {
  funnel: ReFunnelStageItem[];
  channelComparison: ReChannelConversionStats[];
  aiHeadline: string;
  aiSummary: string;
  prescriptions: string[];
  stalledLeads: ReStalledLeadItem[];
  bucketCounts: Record<string, number>;
  aiSource: string;
  generatedAt: string;
}

export async function extractReLeadFromChat(payload: {
  rawText: string;
  sourceHint?: string;
}): Promise<ReAiLeadExtractResult> {
  const res = await http.post<ApiResponse<ReAiLeadExtractResult>>("/real-estate/ai/extract-lead", payload);
  return res.data.data;
}

export async function getReConversionRadar(sourceFilter = "ALL"): Promise<ReConversionRadarResponse> {
  const res = await http.get<ApiResponse<ReConversionRadarResponse>>("/real-estate/ai/conversion-radar", {
    params: { sourceFilter }
  });
  return res.data.data;
}

export async function nudgeReOpportunityConversion(
  opportunityId: number,
  payload?: { actionTitle?: string; customScript?: string }
): Promise<{
  opportunityId: number;
  planId: number;
  assignedTo: string;
  nextAction: string;
  dueAt: string;
  wechatBoostScript: string;
}> {
  const res = await http.post<ApiResponse<any>>(
    `/real-estate/ai/opportunities/${opportunityId}/conversion-nudge`,
    payload || {}
  );
  return res.data.data;
}

// ==================== 服务端标准分页接口 ====================

export interface ReOpportunityPagedResponse {
  items: ReOpportunitySummary[];
  total: number;
  page: number;
  size: number;
  allCount: number;
  companyCount: number;
  selfCount: number;
  overdueCount: number;
}

export async function listReOpportunitiesPaged(params: {
  customerId?: number;
  stage?: string;
  resourceType?: string;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<ReOpportunityPagedResponse> {
  const res = await http.get<ApiResponse<ReOpportunityPagedResponse>>("/real-estate/opportunities/paged", { params });
  return res.data.data;
}

export interface ReFilingLedgerPagedResponse {
  totalAll: number;
  activeCount: number;
  expiringCount: number;
  expiredCount: number;
  visitedCount: number;
  total: number;
  page: number;
  size: number;
  items: ReProjectFilingRecord[];
}

export async function listAllReFilingsPaged(params: {
  keyword?: string;
  status?: string;
  projectId?: number;
  page?: number;
  size?: number;
}): Promise<ReFilingLedgerPagedResponse> {
  const res = await http.get<ApiResponse<ReFilingLedgerPagedResponse>>("/real-estate/filings/ledger/paged", { params });
  return res.data.data;
}

export interface ReLeadDispatchPagedResponse extends ReLeadDispatchLedgerResponse {
  total: number;
  page: number;
  size: number;
}

export async function getReLeadDispatchLedgerPaged(params: {
  statusFilter?: string;
  ownerUserId?: number;
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<ReLeadDispatchPagedResponse> {
  const res = await http.get<ApiResponse<ReLeadDispatchPagedResponse>>("/real-estate/opportunities/dispatch-ledger/paged", { params });
  return res.data.data;
}

export async function createReComparison(id: number, rooms: Choice[], phone: string) {
  const res = await http.post<ApiResponse<ComparisonGrant>>(
    `/real-estate/opportunities/${id}/sales-brief/comparison`, comparisonRequest(rooms, phone));
  return res.data.data;
}

export async function saveSalesSignal(path: string, payload: object) {
  const res = await http.post<ApiResponse<SalesBrief>>("/real-estate/" + path, payload);
  return res.data.data;
}

export async function saveCustomerPromise(id: number, payload: object) {
  const res = await http.post<ApiResponse<import("../../../../shared/real-estate/customer-promises").PromiseBook>>(
    "/real-estate/opportunities/" + id + "/sales-brief/promises", payload);
  return res.data.data;
}

export async function saveReviewedNote(id: number, payload: object) {
  const res = await http.post<ApiResponse<boolean>>("/real-estate/opportunities/" + id + "/sales-brief/reviewed-note", payload);
  return res.data.data;
}

export async function loadSalesBrief(id: number, question = false): Promise<SalesBrief> {
  const url = `/real-estate/opportunities/${id}/sales-brief`;
  const response = question
    ? await http.post<ApiResponse<SalesBrief>>(url + "/question", {}, { timeout: 90000 })
    : await http.get<ApiResponse<SalesBrief>>(url);
  return response.data.data;
}
