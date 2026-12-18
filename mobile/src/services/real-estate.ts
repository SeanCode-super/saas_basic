import { request } from "./request";

export interface ReMobilePlan {
  id: number;
  title: string;
  taskType?: string;
  planDate?: string;
  priority?: string;
  status: string;
}

export interface ReMobileOpp {
  id: number;
  opportunityCode?: string;
  title: string;
  primaryCustomerName?: string;
  primaryCustomerPhoneMasked?: string;
  stage?: string;
  budgetMin?: number;
  budgetMax?: number;
  ownerUserName?: string;
}

export interface ReMobilePoolCard {
  opportunityId: number;
  opportunityCode?: string;
  title?: string;
  budgetBand?: string;
  poolName?: string;
  aiScore?: number;
  aiTag?: string;
  claimableByMe?: boolean;
}

export interface ReMobileProject {
  id: number;
  projectCode?: string;
  projectName: string;
  city?: string;
  district?: string;
  address?: string;
}

export interface ReMobileFloorPlan {
  id: number;
  layoutCode?: string;
  layoutName: string;
  roomStructure?: string;
  bedrooms?: number;
  areaSqm?: number;
  orientation?: string;
  imageUrl?: string;
  availableUnitCount?: number;
  totalUnitCount?: number;
  aiPitchScript?: string;
}

export interface ReMobileUnit {
  id: number;
  buildingCode?: string;
  unitLabel: string;
  layoutText?: string;
  areaSqm?: number;
  totalPrice?: number;
  unitStatus: string;
}

export interface ReMobileOrder {
  id: number;
  orderNo: string;
  unitLabel?: string;
  agreedTotalPrice?: number;
  orderStatus: string;
  paymentMethod?: string;
}

export interface ReMobileFinance {
  subscribedGmv?: number;
  signedGmv?: number;
  companyHousingCashReceived?: number;
  accruedCommission?: number;
  netOperatingContribution?: number;
}

export interface ReMobileCommLedger {
  id: number;
  orderId?: number;
  contributionRole?: string;
  ledgerType?: string;
  commissionAmount?: number;
  settlementMonth?: string;
}

export const reMobileApi = {
  workPlans: (date?: string) =>
    request<ReMobilePlan[]>({ url: "/api/real-estate/work-plans", params: date ? { date } : undefined, silent: true }),
  completePlan: (id: number) =>
    request<unknown>({ url: `/api/real-estate/work-plans/${id}/complete`, method: "POST", data: { resultNote: "移动端完成" } }),
  dailyVisits: (date?: string) =>
    request<Array<{ id: number; opportunityTitle?: string; ownerUserName?: string; status?: string }>>({
      url: "/api/real-estate/visits/daily",
      params: date ? { date } : undefined,
      silent: true
    }),
  alerts: () =>
    request<Array<{ title: string; category?: string; severity?: string }>>({ url: "/api/real-estate/alerts", silent: true }),
  opportunities: () =>
    request<ReMobileOpp[]>({ url: "/api/real-estate/opportunities", silent: true }),
  pool: () =>
    request<ReMobilePoolCard[]>({ url: "/api/real-estate/pools/opportunities", params: { page: 1, size: 30 }, silent: true }),
  claimPool: (opportunityId: number) =>
    request<void>({ url: `/api/real-estate/opportunities/${opportunityId}/claim`, method: "POST" }),
  addFollowUp: (opportunityId: number, channel: string, quoteOrSummary: string) =>
    request<unknown>({
      url: "/api/real-estate/follow-ups",
      method: "POST",
      data: { opportunityId, channel, quoteOrSummary }
    }),
  projects: () =>
    request<ReMobileProject[]>({ url: "/api/real-estate/projects", silent: true }),
  floorPlans: (projectId: number) =>
    request<ReMobileFloorPlan[]>({ url: `/api/real-estate/projects/${projectId}/floor-plans`, silent: true }),
  units: (projectId: number) =>
    request<ReMobileUnit[]>({ url: `/api/real-estate/projects/${projectId}/units`, silent: true }),
  orders: () =>
    request<ReMobileOrder[]>({ url: "/api/real-estate/orders", silent: true }),
  confirmSign: (orderId: number) =>
    request<unknown>({ url: `/api/real-estate/orders/${orderId}/confirm-signing`, method: "POST" }),
  financeOverview: () =>
    request<ReMobileFinance>({ url: "/api/real-estate/finance/overview", silent: true }),
  commissions: () =>
    request<ReMobileCommLedger[]>({ url: "/api/real-estate/commissions/ledgers", silent: true }),
  teamMembers: () =>
    request<Array<{ id: number; label: string; deptName?: string }>>({ url: "/api/real-estate/team/members", silent: true }),
  groupReport: () =>
    request<{ deduplicatedOrderCount?: number; deduplicatedSignedGmv?: number; totalReceipts?: number }>({
      url: "/api/real-estate/group/consolidated-report",
      silent: true
    }),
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
      data: { customerMessage, opportunityId, scene: "WECHAT_REPLY" }
    })
};
