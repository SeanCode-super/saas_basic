import type { WorkPlanTiming } from "../../../shared/real-estate/calendar";
import type { ShareIssued, ShareIssueRequest } from "../../../shared/real-estate/public-share";
import type { DemandHandover, PoolChoice } from "../../../shared/real-estate/crm";
import type { Reminder, ReminderQuery } from "../../../shared/real-estate/notifications";
import type { FollowUpCursor, FollowUpPage } from "../../../shared/real-estate/follow-up-history";
import { collectMapPages, type ProjectRegistration } from "../../../shared/real-estate/project";
import type { ProjectCity, ProjectDirectoryPage } from "../../../shared/real-estate/project-directory";
import type { ProjectInventoryPage, ProjectInventoryQuery } from "../../../shared/real-estate/project-inventory";
import { currentMobileWorkspace } from "./workspaces";
import { request, uploadFile } from "./request";
import type { MapPoint, PlaceSearch } from "@/utils/re-project-location";
import type { FieldDraft } from "@/utils/re-offline-cache";

export interface MobileReOpportunitySummary {
  familyId?: number;
  sourceType?: string;
  originChannel?: string;
  originalSource?: string;
  primaryCustomerName?: string;
  primaryCustomerPhoneMasked?: string;
  id: number;
  opportunityCode: string;
  title: string;
  ownerUserName: string;
  visibilityScope: "PUBLIC" | "SUMMARY_ONLY" | string;
  summaryRestricted: boolean;
  stage: string;
  budgetCurrency?: string;
  budgetMin?: number;
  budgetMax?: number;
  nextAction?: string;
  version: number;
}

export interface MobileReMapConfig {
  mapProvider: string;
  mapApiKey?: string | null;
  mapJsKey?: string | null;
  mapJsSecurityCode?: string | null;
}

export function apiGetReMapConfig() {
  return request<MobileReMapConfig>({
    url: "/api/real-estate/map/config",
    method: "GET",
    silent: true
  });
}

export function apiSyncReProjectPoisFromAmap(projectId: number) {
  return request<any[]>({
    url: `/api/real-estate/projects/${projectId}/pois/sync-amap`,
    method: "POST"
  });
}

export function apiListRealEstateOpportunities(params?: {
  keyword?: string;
  stage?: string;
  customerId?: number;
  page?: number;
}) {
  return request<MobileReOpportunitySummary[]>({
    url: "/api/real-estate/opportunities",
    method: "GET",
    params: {
      page: 1,
      size: 50,
      ...(params || {})
    },
    silent: true
  });
}

export function apiGetRealEstateOpportunityDetail(id: number) {
  return request<any>({
    url: `/api/real-estate/opportunities/${id}`,
    method: "GET",
    silent: true
  });
}

export function apiUpdateRealEstateOpportunity(id: number, payload: Record<string, any>) {
  return request<any>({
    url: `/api/real-estate/opportunities/${id}`,
    method: "PUT",
    data: payload
  });
}

export function apiCreateRealEstateOpportunity(payload: Record<string, any>, idempotencyKey: string) {
  return request<any>({
    url: "/api/real-estate/opportunities",
    method: "POST",
    data: payload,
    header: {
      "Idempotency-Key": idempotencyKey
    }
  });
}

export function apiUpdateRealEstateVisibility(
  id: number,
  visibilityScope: "PUBLIC" | "SUMMARY_ONLY",
  expectedVersion: number
) {
  return request<any>({
    url: `/api/real-estate/opportunities/${id}/visibility`,
    method: "PUT",
    data: { visibilityScope, expectedVersion }
  });
}

export function apiListRePoolOpportunities(page = 1) {
  return request<any[]>({
    url: "/api/real-estate/pools/opportunities",
    params: { page, size: 20 },
    method: "GET",
    silent: true
  });
}

export function apiClaimRePoolOpportunity(opportunityId: number) {
  return request<any>({
    url: `/api/real-estate/opportunities/${opportunityId}/claim`,
    method: "POST"
  });
}

export function apiListMyReVisits(date: string) {
  return request<any[]>({
    url: "/api/real-estate/visits/range",
    params: { startDate: date, endDate: date, scope: "MY" },
    silent: true
  });
}

export function apiListReDailyVisits(date?: string) {
  return request<any[]>({
    url: "/api/real-estate/visits/daily",
    method: "GET",
    params: date ? { date } : undefined,
    silent: true
  });
}

export function apiListReWorkPlans(date?: string) {
  return request<any[]>({
    url: "/api/real-estate/work-plans",
    method: "GET",
    params: date ? { date, endDate: date } : undefined,
    silent: true
  });
}

export function apiCompleteReWorkPlan(planId: number, resultNote?: string) {
  return request<any>({
    url: `/api/real-estate/work-plans/${planId}/complete`,
    method: "POST",
    data: { resultNote }
  });
}

export function apiGenerateReAiDraft(opportunityId: number, transcript: string) {
  return request<any>({
    url: "/api/real-estate/ai/recaps/drafts",
    method: "POST",
    data: { opportunityId, transcript, inputMode: "TEXT" },
    timeout: 90000
  });
}

export function apiConfirmReAiDraft(
  draftId: number,
  editedQuoteOrSummary: string,
  idempotencyKey: string,
  editedPreferences: string[] = [],
  editedNextAction = "",
  confirmedNextDueAt?: string
) {
  return request<any>({
    url: `/api/real-estate/ai/recaps/drafts/${draftId}/confirm`,
    method: "POST",
    data: { editedQuoteOrSummary, editedPreferences, editedNextAction, confirmedNextDueAt },
    header: { "Idempotency-Key": idempotencyKey }
  });
}

export function apiGetReProject(id: number, internal = false, silent = false) {
  return request<any>({
    url: "/api/real-estate/projects/" + id,
    params: { externalView: !internal },
    silent
  });
}

export function apiMapInventory(projectId: number, query: ProjectInventoryQuery) {
  return request<ProjectInventoryPage>({
    url: "/api/real-estate/projects/" + projectId + "/inventory-page",
    params: { ...query },
    silent: true
  });
}

export function apiListReProjects(params?: {
  keyword?: string;
  beforeId?: number;
  size?: number;
  includeInternalContacts?: boolean;
}) {
  return request<any[]>({
    url: "/api/real-estate/projects",
    params,
    method: "GET",
    silent: true
  });
}

export function apiTradeRoomOptions(
  projectId: number,
  options: { keyword?: string; beforeId?: number; ids?: number[]; size?: number } = {}
) {
  return request<any[]>({
    url: "/api/real-estate/projects/" + projectId + "/trade-room-options",
    params: { ...options, ids: options.ids?.join(",") },
    silent: true
  });
}

export function apiListReProjectUnits(projectId: number, unitId?: number) {
  return request<any[]>({
    url: `/api/real-estate/projects/${projectId}/units`,
    method: "GET",
    params: unitId ? { unitId } : undefined,
    silent: true
  });
}

export function apiRequestReUnitHold(unitId: number, opportunityId: number) {
  return request<any>({
    url: "/api/real-estate/holds",
    method: "POST",
    data: { unitId, opportunityId }
  });
}

export function apiMatchReAiUnits(opportunityId: number, projectId?: number, maxBudget?: number) {
  return request<any>({
    url: "/api/real-estate/ai/match-units",
    method: "POST",
    data: { opportunityId, projectId, maxBudget },
    timeout: 90000
  });
}

export function apiListReAlerts() {
  return request<any[]>({
    url: "/api/real-estate/alerts",
    method: "GET",
    silent: true
  });
}

export function apiCreateReShareGrant(data: ShareIssueRequest) {
  return request<ShareIssued>({
    url: "/api/real-estate/public-shares",
    method: "POST",
    data
  });
}

export function apiListReMapProjects(city?: string, saleStatus?: string) {
  return collectMapPages((beforeId) =>
    request<any[]>({
      url: "/api/real-estate/map/projects",
      method: "GET",
      params: { city, saleStatus, beforeId, size: 200 },
      silent: true
    })
  );
}

export function apiReProjectCities() {
  return request<ProjectCity[]>({ url: "/api/real-estate/map/project-cities", silent: true });
}

export function apiReCityProjectPage(city: string, keyword: string, beforeId?: number) {
  return request<ProjectDirectoryPage>({
    url: "/api/real-estate/map/project-directory",
    params: { city, keyword: keyword || undefined, beforeId, size: 200 },
    silent: true
  });
}

export function apiPageReFollowUps(opportunityId: number, before: FollowUpCursor | null) {
  return request<FollowUpPage>({
    url: `/api/real-estate/opportunities/${opportunityId}/follow-ups/history`,
    method: "GET",
    silent: true,
    params: { size: 25, beforeOccurredAt: before?.occurredAt, beforeId: before?.id }
  });
}

export function apiAddReFollowUp(payload: {
  opportunityId: number;
  channel: string;
  quoteOrSummary: string;
  nextAction?: string;
  nextDueAt?: string;
}) {
  return request<any>({
    url: "/api/real-estate/follow-ups",
    method: "POST",
    data: payload
  });
}

export function apiCreateReWorkPlan(
  payload: WorkPlanTiming & {
    opportunityId?: number;
    taskType?: string;
    title: string;
    planDate: string;
  }
) {
  return request<any>({
    url: "/api/real-estate/work-plans",
    method: "POST",
    data: payload
  });
}

export function apiScheduleReVisit(payload: {
  unitLabels?: string[];
  opportunityId: number;
  projectCode?: string;
  visitKind: string;
  channel: string;
  candidateTime: string;
  durationMinutes?: number;
  confirmedByCustomer?: boolean;
}) {
  return request<any>({
    url: "/api/real-estate/invitations",
    method: "POST",
    data: {
      opportunityId: payload.opportunityId,
      projectCode: payload.projectCode,
      visitKind: payload.visitKind,
      channel: payload.channel,
      candidateTime: payload.candidateTime,
      unitLabels: payload.unitLabels,
      purpose: "移动端预约带看"
    }
  }).then((inv: any) => {
    if (payload.confirmedByCustomer && inv?.id) {
      return request<any>({
        url: `/api/real-estate/invitations/${inv.id}/respond`,
        method: "POST",
        data: { status: "ACCEPTED", durationMinutes: payload.durationMinutes || 60 }
      });
    }
    return inv;
  });
}

export function apiRescheduleReVisit(visitId: number, newStartAt: string, reason: string) {
  return request<any>({
    url: `/api/real-estate/visits/${visitId}/reschedule`,
    method: "POST",
    data: { newStartAt, reason }
  });
}

export async function apiListReTeamUsers() {
  const members = await request<Array<{ id: number; label: string; deptName?: string }>>({
    url: "/api/real-estate/team/members",
    method: "GET",
    silent: true
  });
  return (members || []).map((row) => ({ ...row, nickname: row.label, username: row.label }));
}

export function apiCompleteReVisit(
  visitId: number,
  outcome: "COMPLETED" | "NO_SHOW" | "CANCELLED" = "COMPLETED",
  feedbackText = "现场到访完成",
  nextPromise = "跟进客户意向",
  cancelOrNoShowReason?: string
) {
  return request<any>({
    url: `/api/real-estate/visits/${visitId}/complete`,
    method: "POST",
    data: {
      outcome,
      actualAttendeeCount: outcome === "COMPLETED" ? 1 : 0,
      unitFeedbacks: feedbackText ? [feedbackText] : [],
      nextPromise,
      cancelOrNoShowReason
    }
  });
}

export function apiListReLeave() {
  return request<any[]>({ url: "/api/real-estate/leave-delegations", method: "GET", silent: true });
}

export function apiDecideReLeave(id: number, approved: boolean, delegateUserId?: number) {
  return request<any>({
    url: `/api/real-estate/leave-delegations/${id}/decision`,
    method: "POST",
    params: { approved, delegateUserId }
  });
}

export function apiSubmitReLeave(delegateUserId: number, reason: string, startAt: string, endAt: string) {
  return request<any>({
    url: "/api/real-estate/leave-delegations",
    method: "POST",
    data: { startAt, endAt, reason, delegateUserId }
  });
}

export function apiListReOrders(projectId?: number) {
  return request<any[]>({
    url: "/api/real-estate/orders",
    method: "GET",
    params: projectId ? { projectId } : undefined,
    silent: true
  });
}

export function apiGetRePurchaseSituation(opportunityId: number) {
  return request<any>({
    url: `/api/real-estate/opportunities/${opportunityId}/purchase-situation`,
    method: "GET",
    silent: true
  });
}

export function apiTriggerReAutoRecommend(opportunityId: number, triggerSource = "MOBILE_OPEN") {
  return request<any>({
    url: `/api/real-estate/opportunities/${opportunityId}/auto-recommend`,
    method: "POST",
    params: { triggerSource },
    timeout: 90000
  });
}

export function apiListReNotifications(params: ReminderQuery = {}) {
  return request<Reminder[]>({
    url: "/api/real-estate/notifications",
    method: "GET",
    params: params as Record<string, unknown>,
    silent: true
  });
}

export function apiReopenReWorkPlan(planId: number) {
  return request<any>({
    url: `/api/real-estate/work-plans/${planId}/reopen`,
    method: "POST"
  });
}

export function apiListRePendingAssignments() {
  return request<any[]>({
    url: "/api/real-estate/assignments/pending",
    method: "GET",
    silent: true
  });
}

export function apiAcceptReAssignment(assignmentId: number) {
  return request<any>({
    url: `/api/real-estate/assignments/${assignmentId}/accept`,
    method: "POST"
  });
}

export function apiRejectReAssignment(assignmentId: number, reason = "日程冲突暂无法接待") {
  return request<any>({
    url: `/api/real-estate/assignments/${assignmentId}/reject`,
    method: "POST",
    data: { reason }
  });
}

function offlineHeaders(expected: { workspacePublicId: string; version: string } | null = currentMobileWorkspace()) {
  const current = currentMobileWorkspace();
  if (!expected || !current || current.workspacePublicId !== expected.workspacePublicId || current.version !== expected.version) {
    throw new Error("请刷新当前空间的授权后重试");
  }
  return { "X-Workspace-Version": current.version, "X-Workspace-Id": current.workspacePublicId };
}
export function apiListReOfflineConflicts() {
  return request<any[]>({
    url: "/api/real-estate/offline/conflicts",
    header: offlineHeaders(),
    method: "GET",
    silent: true
  });
}

export function apiResolveReOfflineConflict(conflictId: number, acceptLocal: boolean) {
  return request<any>({
    url: `/api/real-estate/offline/conflicts/${conflictId}/resolve`,
    method: "POST",
    header: offlineHeaders(),
    params: { acceptLocal }
  });
}

export function apiRevealReDelegateContact(visitId: number) {
  return request<{ mobile: string }>({
    url: `/api/real-estate/visits/${visitId}/delegate-contact`,
    method: "POST"
  });
}

export function apiRevealReMemberPhone(memberId: number, totpCode?: string) {
  return request<{ mobile: string }>({
    url: `/api/real-estate/members/${memberId}/reveal-phone`,
    method: "POST",
    data: totpCode ? { totpCode } : undefined
  });
}

export function apiAddReFamilyMember(
  opportunityId: number,
  payload: { salutation: string; mobile?: string; contactConsentMethod?: string }
) {
  return request<any>({
    url: `/api/real-estate/opportunities/${opportunityId}/members`,
    method: "POST",
    data: payload
  });
}

export function apiAddRePreference(
  opportunityId: number,
  payload: { category: string; requirementLevel: string; content: string; isJointRequirement?: boolean }
) {
  return request<any>({
    url: `/api/real-estate/opportunities/${opportunityId}/preferences`,
    method: "POST",
    data: payload
  });
}

export function apiListDemandPools() {
  return request<PoolChoice[]>({ url: "/api/real-estate/pools", silent: true });
}

export function apiDropReOpportunityToPool(opportunityId: number, data: DemandHandover) {
  return request<any>({
    url: `/api/real-estate/opportunities/${opportunityId}/drop-to-pool`,
    method: "POST",
    data
  });
}

export function apiUploadReVisitAudio(recordingId: number, filePath: string, durationSeconds: number) {
  return uploadFile({
    url: `/api/real-estate/visit-recordings/${recordingId}/audio`,
    filePath,
    formData: { durationSeconds: String(durationSeconds) }
  });
}

export function apiListReRecommendations(id: number) {
  return request<any[]>({ url: `/api/real-estate/opportunities/${id}/recommendations`, silent: true });
}

export function apiListReHolds(projectId?: number) {
  return request<any[]>({
    url: "/api/real-estate/holds",
    method: "GET",
    params: projectId ? { projectId } : undefined,
    silent: true
  });
}

export function apiConfirmReAgencyHold(holdId: number, approved: boolean, confirmEvidence?: string) {
  return request<any>({
    url: `/api/real-estate/holds/${holdId}/confirm`,
    method: "POST",
    data: { approved, confirmEvidence }
  });
}

export function apiListReQuotes(projectId?: number) {
  return request<any[]>({
    url: "/api/real-estate/quotes",
    method: "GET",
    params: projectId ? { projectId } : undefined,
    silent: true
  });
}

export function apiApproveReQuote(quoteId: number, approved: boolean) {
  return request<any>({
    url: `/api/real-estate/quotes/${quoteId}/approve`,
    method: "POST",
    params: { approved }
  });
}

export function apiConfirmReSigning(orderId: number, verifiedMaterials: string[] = []) {
  return request<any>({
    url: `/api/real-estate/orders/${orderId}/sign`,
    data: { verifiedMaterials },
    method: "POST"
  });
}

export function apiUpdateReMortgageStage(orderId: number, mortgageStage: string) {
  return request<any>({
    url: `/api/real-estate/orders/${orderId}/mortgage`,
    method: "POST",
    data: { mortgageStage }
  });
}

export interface MobileOrphanDeal {
  id: number;
  projectId: number;
  externalDealRef: string;
  unitLabel: string;
  dealAmount: number;
  claimStatus: "UNCLAIMED" | "CLAIM_PENDING" | "REJECTED" | "APPROVED";
  buyerMaskedName?: string | null;
  claimUserId?: number | null;
  claimOpportunityId?: number | null;
  claimEvidence?: string | null;
  approvedBy?: number | null;
  canReview: boolean;
}

export function apiListReOrphanDeals(projectId?: number) {
  return request<MobileOrphanDeal[]>({
    url: "/api/real-estate/orphan-deals",
    method: "GET",
    params: projectId ? { projectId } : undefined,
    silent: true
  });
}

export function apiClaimReOrphanDeal(orphanDealId: number, opportunityId: number, claimEvidence: string) {
  return request<MobileOrphanDeal>({
    url: `/api/real-estate/orphan-deals/${orphanDealId}/claim`,
    method: "POST",
    data: { opportunityId, claimEvidence }
  });
}

export function apiReviewReOrphanDeal(id: number, approved: boolean) {
  return request<MobileOrphanDeal>({
    url: `/api/real-estate/orphan-deals/${id}/approve`,
    method: "POST",
    params: { approved }
  });
}

export function apiListReCommissionLedgers() {
  return request<any[]>({
    url: "/api/real-estate/commissions/ledgers",
    method: "GET",
    silent: true
  });
}

export function apiListReCommissionDisputes() {
  return request<any[]>({
    url: "/api/real-estate/commission-disputes",
    method: "GET",
    silent: true
  });
}

export function apiCreateReCommissionDispute(ledgerId: number, reasonCode: string, detailText: string) {
  return request<any>({
    url: "/api/real-estate/commission-disputes",
    method: "POST",
    data: { ledgerId, reasonCode, detailText }
  });
}

export function apiResolveReCommissionDispute(
  disputeId: number,
  upheld: boolean,
  financeReply: string,
  adjustmentDelta = 0
) {
  return request<any>({
    url: `/api/real-estate/commission-disputes/${disputeId}/resolve`,
    method: "POST",
    data: { upheld, financeReply, adjustmentDelta }
  });
}

export function apiListRePersonalDeficits() {
  return request<any[]>({
    url: "/api/real-estate/commissions/personal-deficits",
    method: "GET",
    silent: true
  });
}

export function apiListReDirectExpenses() {
  return request<any[]>({
    url: "/api/real-estate/expenses",
    method: "GET",
    silent: true
  });
}

export function apiApproveReDirectExpense(expenseId: number, approved: boolean) {
  return request<any>({
    url: `/api/real-estate/expenses/${expenseId}/approve`,
    method: "POST",
    params: { approved }
  });
}

export function apiSearchReCommunities(keyword: string, city: string) {
  return request<PlaceSearch>({
    url: "/api/real-estate/map/place-search",
    method: "GET",
    silent: true,
    params: { keyword, city }
  });
}

export function apiDisplayCoordinate(point: MapPoint, source: string, target: string) {
  return request<MapPoint>({
    url: "/api/real-estate/map/display-coordinate",
    silent: true,
    params: { lng: point.lng, lat: point.lat, source, target }
  });
}

export function apiReverseReGeocode(lng: number, lat: number, coordSystem = "GCJ02") {
  return request<any>({
    url: "/api/real-estate/map/reverse-geocode",
    method: "GET",
    silent: true,
    params: { lng, lat, coordSystem }
  });
}

export function apiCreateOrUpdateReProject(payload: {
  registration?: ProjectRegistration;
  registeredName?: string;
  developerName?: string;
  agencyName?: string;
  propertyCompany?: string;
  saleStatus?: string;
  inventoryFreshnessHours?: number;
  receivingLegalEntity?: string;
  panoramaUrl?: string;
  businessHours?: string;
  filingContactName?: string;
  filingContactPhone?: string;
  contacts?: Array<{ role?: string; name?: string; phone?: string; internalOnly?: boolean }>;
  projectCode: string;
  projectName: string;
  city: string;
  district?: string;
  address?: string;
  salesOfficeAddress?: string;
  longitude?: number;
  latitude?: number;
  coordSystem?: string;
  saleMode?: string;
}) {
  return request<any>({
    url: "/api/real-estate/projects",
    method: "POST",
    data: payload
  });
}

export function apiSyncFieldDraft(draft: FieldDraft, workspace: { workspacePublicId: string; version: string }) {
  return request<{ resolutionStatus: string }>({
    url: "/api/real-estate/offline/sync-draft",
    method: "POST",
    data: draft,
    header: offlineHeaders(workspace),
    silent: true
  });
}

export type MobileSubtreePeriod = "DAY" | "WEEK" | "MONTH" | "QUARTER" | "YEAR";

export function apiGetReCockpitOrgTree() {
  return request<any>({ url: "/api/real-estate/cockpit/org-tree", method: "GET", silent: true });
}

export function apiGetReCockpitOverview(deptId?: number, month?: string) {
  return request<any>({
    url: "/api/real-estate/cockpit/overview",
    method: "GET",
    params: { deptId, month },
    silent: true
  });
}

export function apiGetReSubtreeDossier(params: {
  deptId?: number;
  userId?: number;
  periodType?: MobileSubtreePeriod;
}) {
  return request<any>({
    url: "/api/real-estate/governance/subtree/dossier",
    method: "GET",
    params,
    silent: true
  });
}

export function apiListReSubtreeApprovals(params: { deptId?: number; userId?: number }) {
  return request<any[]>({
    url: "/api/real-estate/governance/subtree/approvals",
    method: "GET",
    params,
    silent: true
  });
}

export function apiDecideReSubtreeApproval(payload: {
  itemType: "QUOTE" | "LEAVE" | "COOP";
  itemId: number;
  approved: boolean;
  comment?: string;
}) {
  return request<any>({
    url: "/api/real-estate/governance/subtree/approvals/decide",
    method: "POST",
    data: payload
  });
}

export function apiListReSubtreeOpportunities(params: {
  deptId?: number;
  userId?: number;
  overdueOnly?: boolean;
}) {
  return request<any[]>({
    url: "/api/real-estate/governance/subtree/opportunities",
    method: "GET",
    params,
    silent: true
  });
}

export function apiListReSubtreePeers() {
  return request<any[]>({
    url: "/api/real-estate/governance/subtree/peers",
    method: "GET",
    silent: true
  });
}

export function apiReassignReSubtreeOpportunities(payload: {
  opportunityIds: number[];
  targetUserId: number;
  reason?: string;
}) {
  return request<any>({
    url: "/api/real-estate/governance/subtree/opportunities/reassign",
    method: "POST",
    data: payload
  });
}

export function apiDropReSubtreeOpportunities(payload: { opportunityIds: number[]; reason?: string }) {
  return request<any>({
    url: "/api/real-estate/governance/subtree/opportunities/drop-pool",
    method: "POST",
    data: payload
  });
}

export function apiGetReSubtreeFinanceLedger(params: {
  deptId?: number;
  userId?: number;
  periodType?: MobileSubtreePeriod;
}) {
  return request<any>({
    url: "/api/real-estate/governance/subtree/finance-ledger",
    method: "GET",
    params,
    silent: true
  });
}

export function apiGetReSubtreeRiskAudit(params: {
  deptId?: number;
  userId?: number;
  periodType?: MobileSubtreePeriod;
}) {
  return request<any>({
    url: "/api/real-estate/governance/subtree/risk-audit",
    method: "GET",
    params,
    silent: true
  });
}

export function apiGenerateReDealCopilot(opportunityId: number) {
  return request<any>({
    url: `/api/real-estate/ai/opportunities/${opportunityId}/copilot`,
    method: "POST",
    data: {},
    timeout: 90000
  });
}

export function apiGenerateReBuyerProposal(
  opportunityId: number,
  payload?: { downPaymentPct?: number; loanYears?: number; annualRatePct?: number }
) {
  return request<any>({
    url: `/api/real-estate/ai/opportunities/${opportunityId}/proposal`,
    method: "POST",
    data: payload || {},
    timeout: 90000
  });
}

export function apiCreateReFollowUp(payload: {
  opportunityId: number;
  channel: string;
  effectiveComm: boolean;
  quoteOrSummary: string;
  nextAction?: string;
  nextDueAt?: string;
}) {
  return request<any>({
    url: "/api/real-estate/follow-ups",
    method: "POST",
    data: payload
  });
}

export interface ReMobileTimelineEvent {
  id?: string;
  eventId?: string;
  eventType: "CREATE" | "DISPATCH" | "REASSIGN" | "VISIT" | "FOLLOWUP" | "ORDER" | string;
  statusCode: string;
  statusLabel: string;
  badgeType: "primary" | "success" | "warning" | "danger" | "info" | string;
  title: string;
  summary: string;
  operatorName: string;
  occurredAt: string;
  projectName?: string;
  extraLabel?: string;
}

export interface ReMobileDispatchTarget {
  userId: number;
  userName: string;
  deptId?: number;
  deptName?: string;
}

export interface ReMobileDispatchRow {
  opportunityId: number;
  title: string;
  sourceChannel?: string;
  dispatchNote?: string;
  budgetMin?: number | null;
  budgetMax?: number | null;
  stage: string;
  intentLevel: number;
  nextAction?: string;
  nextActionDueAt?: string;
  overdue: boolean;
  ownerUserId: number;
  ownerUserName: string;
  ownerDeptName?: string;
  dispatcherUserId?: number;
  dispatcherUserName?: string;
  dispatchedAt?: string;
  reassignCount: number;
  followUpCount: number;
  lastFollowUpAt?: string;
  lastFollowUpSummary?: string;
  visitCount: number;
}

export interface ReMobileDispatchLedger {
  totalDispatched: number;
  todayDispatched: number;
  uncontactedCount: number;
  activeFollowingCount: number;
  overdueCount: number;
  dealCount: number;
  lostCount: number;
  items: ReMobileDispatchRow[];
}

export function apiGetReOpportunityTimeline(opportunityId: number) {
  return request<ReMobileTimelineEvent[]>({
    url: `/api/real-estate/opportunities/${opportunityId}/timeline`,
    method: "GET",
    silent: true
  });
}

export function apiListReDispatchTargets() {
  return request<ReMobileDispatchTarget[]>({
    url: "/api/real-estate/opportunities/dispatch-targets",
    method: "GET",
    silent: true
  });
}

export function apiGetReDispatchLedger(params?: { keyword?: string }) {
  return request<ReMobileDispatchLedger>({
    url: "/api/real-estate/opportunities/dispatch-ledger",
    method: "GET",
    params,
    silent: true
  });
}

export function apiDispatchReCompanyLead(payload: {
  targetUserId: number;
  customerSalutation: string;
  customerMobile?: string;
  title?: string;
  originalSource?: string;
  budgetMin?: number;
  budgetMax?: number;
  nextAction?: string;
  dispatchNote?: string;
}) {
  return request<{ opportunityId: number; targetUserName: string; message: string }>({
    url: "/api/real-estate/opportunities/dispatch",
    method: "POST",
    data: payload
  });
}

export function apiReassignReDispatchedLead(
  opportunityId: number,
  payload: { targetUserId: number; reason?: string }
) {
  return request<{ opportunityId: number; targetUserName: string; message: string }>({
    url: `/api/real-estate/opportunities/dispatch/${opportunityId}/reassign`,
    method: "POST",
    data: payload
  });
}

export function apiNudgeReDispatchedLead(opportunityId: number, payload?: { message?: string }) {
  return request<{ opportunityId: number; targetUserName: string; message: string }>({
    url: `/api/real-estate/opportunities/dispatch/${opportunityId}/nudge`,
    method: "POST",
    data: payload || {}
  });
}

export interface ReMobileFilingRecord {
  id: number;
  opportunityId: number;
  projectId: number;
  projectName: string;
  filingContactName?: string;
  filingContactPhone?: string;
  customerName?: string;
  customerPhoneMasked?: string;
  advisorUserId: number;
  advisorName?: string;
  advisorPhone?: string;
  expectedVisitAt?: string;
  protectionDays: number;
  expiresAt: string;
  effectiveStatus: "ACTIVE" | "EXPIRING_SOON" | "EXPIRED" | "VISITED" | string;
  statusLabel: string;
  remainingHours: number;
  countdownText: string;
  filingText: string;
  remark?: string;
  createdAt: string;
}

export function apiListReOpportunityFilings(opportunityId: number) {
  return request<ReMobileFilingRecord[]>({
    url: `/api/real-estate/opportunities/${opportunityId}/filings`,
    method: "GET",
    silent: true
  });
}

export function apiCreateReOpportunityFiling(
  opportunityId: number,
  payload: {
    projectId: number;
    expectedVisitAt?: string;
    protectionDays?: number;
    remark?: string;
  }
) {
  return request<ReMobileFilingRecord>({
    url: `/api/real-estate/opportunities/${opportunityId}/filings`,
    method: "POST",
    data: payload
  });
}

export function apiRenewReFiling(filingId: number, protectionDays?: number) {
  return request<ReMobileFilingRecord>({
    url: `/api/real-estate/filings/${filingId}/renew`,
    method: "POST",
    data: protectionDays ? { protectionDays } : {}
  });
}

export function apiMarkReFilingVisited(filingId: number) {
  return request<ReMobileFilingRecord>({
    url: `/api/real-estate/filings/${filingId}/mark-visited`,
    method: "POST",
    data: {}
  });
}

export function apiListAllReFilings(params?: {
  status?: string;
  projectId?: number;
  keyword?: string;
}) {
  return request<ReMobileFilingRecord[]>({
    url: "/api/real-estate/filings/ledger",
    method: "GET",
    params,
    silent: true
  });
}

export function apiExtractReLeadFromChat(rawText: string, sourceHint?: string) {
  return request<any>({
    url: "/api/real-estate/ai/extract-lead",
    method: "POST",
    data: { rawText, sourceHint },
    timeout: 90000
  });
}

export function apiGetReConversionRadar(sourceFilter = "ALL") {
  return request<any>({
    url: "/api/real-estate/ai/conversion-radar",
    method: "GET",
    params: { sourceFilter },
    silent: true
  });
}

export function apiNudgeReOpportunityConversion(
  opportunityId: number,
  payload?: { actionTitle?: string; customScript?: string }
) {
  return request<any>({
    url: `/api/real-estate/ai/opportunities/${opportunityId}/conversion-nudge`,
    method: "POST",
    data: payload || {}
  });
}

export function apiListReProjectFloorPlans(projectId: number) {
  return request<any[]>({
    url: `/api/real-estate/projects/${projectId}/floor-plans`,
    method: "GET",
    silent: true
  });
}

export function apiListReVisitorRadar(opportunityId?: number, limit = 8) {
  return request<any[]>({
    url: "/api/real-estate/radar/recent",
    method: "GET",
    params: { opportunityId, limit },
    silent: true
  });
}

// Backward-compatible object export
export const reMobileApi = {
  workPlans: apiListReWorkPlans,
  completePlan: (id: number) => apiCompleteReWorkPlan(id, "移动端完成"),
  dailyVisits: apiListReDailyVisits,
  alerts: apiListReAlerts,
  opportunities: () => apiListRealEstateOpportunities(),
  pool: () => apiListRePoolOpportunities(1),
  claimPool: apiClaimRePoolOpportunity,
  addFollowUp: (opportunityId: number, channel: string, quoteOrSummary: string) =>
    apiAddReFollowUp({ opportunityId, channel, quoteOrSummary }),
  projects: () => apiListReProjects(),
  floorPlans: apiListReProjectFloorPlans,
  units: (projectId: number) => apiListReProjectUnits(projectId),
  orders: () => apiListReOrders(),
  confirmSign: apiConfirmReSigning,
  financeOverview: () => request<any>({ url: "/api/real-estate/finance/overview", silent: true }),
  commissions: apiListReCommissionLedgers,
  teamMembers: apiListReTeamUsers,
  groupReport: () => request<any>({ url: "/api/real-estate/group/consolidated-report", silent: true }),
  workPage: (handle: string) =>
    request<{ rows: Array<Record<string, unknown>> }>({
      url: `/api/real-estate/work-pages/${handle}`,
      params: { pageNo: 1, size: 30 },
      silent: true
    }),
  advisorReply: (customerMessage: string, opportunityId?: number) =>
    request<{ replies?: Array<{ styleLabel: string; script: string }> }>({
      url: "/api/real-estate/ai/advisor/reply-copilot",
      method: "POST",
      data: { customerMessage, opportunityId, scene: "WECHAT_REPLY" },
      timeout: 90000
    })
};

export interface MobileCatalogProjectItem {
  sourceProjectId: number;
  projectCode: string;
  projectName: string;
  city?: string | null;
  district?: string | null;
  developerName?: string | null;
  unitCount: number;
  minTotalPrice?: number | null;
  maxTotalPrice?: number | null;
  imported: boolean;
  localProjectId?: number | null;
}

export function apiListRePublicCatalogProjects(keyword?: string) {
  return request<MobileCatalogProjectItem[]>({
    url: "/api/real-estate/catalog/projects",
    params: keyword ? { keyword } : undefined
  });
}

export function apiImportRePublicCatalogProject(sourceProjectId: number) {
  return request<{
    localProjectId: number;
    projectCode: string;
    projectName: string;
    importedUnits: number;
    importedPois: number;
    alreadyImported: boolean;
  }>({
    url: `/api/real-estate/catalog/projects/${sourceProjectId}/import`,
    method: "POST",
    data: {}
  });
}
