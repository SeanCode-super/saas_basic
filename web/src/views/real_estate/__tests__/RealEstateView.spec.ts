import { createPinia } from "pinia";
import { createSSRApp, h } from "vue";
import { renderToString } from "@vue/server-renderer";
import { describe, expect, it, vi } from "vitest";
import { dossierFloorCounts, modelWithDossierFloors, type Sandtable } from "../../../../../shared/real-estate/project";

it("沙盘仅从唯一、已核对楼号带入地上层数，保留跨期重号和待核位置的原标注", () => {
  const counts = dossierFloorCounts([{code:"17栋",floors:18},{code:"3栋",phase:"一期",floors:6},{code:"3栋",phase:"二期",floors:12}]);
  const base = {x:0.4,z:0.6,width:0.1,depth:0.05,angle:0,verified:true};
  const model: Sandtable = {assetId:2,width:1440,height:1011,nodes:[
    {...base,key:"registered",buildingCode:"17栋",floors:16},
    {...base,key:"unverified",buildingCode:"17栋",verified:false},
    {...base,key:"two-phases",buildingCode:"3栋",floors:8}
  ]};
  expect(modelWithDossierFloors(model,counts).nodes.map(node=>node.floors)).toEqual([18,undefined,8]);
  expect(model.nodes[0].floors).toBe(16);
});

const { mockHasPermission } = vi.hoisted(() => ({
  mockHasPermission: vi.fn(() => true)
}));

vi.mock("@/stores/modules/auth", () => ({
  useAuthStore: () => ({
    currentUser: { username: "sales_zhou", nickname: "周顾问" },
    hasPermission: mockHasPermission
  })
}));

vi.mock("@/api/modules/real-estate", () => ({
  listReOpportunities: vi.fn().mockResolvedValue([]),
  getReOpportunityDetail: vi.fn(),
  updateReOpportunity: vi.fn(),
  createReOpportunity: vi.fn(),
  updateReVisibility: vi.fn(),
  revealReMemberPhone: vi.fn(),
  findReDedupCandidates: vi.fn().mockResolvedValue([]),
  listRePoolOpportunities: vi.fn().mockResolvedValue([]),
  claimRePoolOpportunity: vi.fn(),
  listReDailyVisits: vi.fn().mockResolvedValue([]),
  listReVisitRange: vi.fn().mockResolvedValue([]),
  listReWorkPlans: vi.fn().mockResolvedValue([]),
  createReWorkPlan: vi.fn(),
  completeReWorkPlan: vi.fn(),
  reopenReWorkPlan: vi.fn(),
  carryOverReWorkPlan: vi.fn(),
  respondReVisitInvitation: vi.fn(),
  rescheduleReVisit: vi.fn(),
  listReLeaveDelegations: vi.fn().mockResolvedValue([]),
  listRePendingAssignments: vi.fn().mockResolvedValue([]),
  acceptReAssignment: vi.fn(),
  rejectReAssignment: vi.fn(),
  dropReOpportunityToPool: vi.fn(),
  listReContributions: vi.fn().mockResolvedValue([]),
  addReFamilyMember: vi.fn(),
  addRePreference: vi.fn(),
  listReMergeHistories: vi.fn().mockResolvedValue([]),
  mergeReCustomers: vi.fn(),
  unmergeReHistory: vi.fn(),
  anonymizeReMember: vi.fn(),
  listReFollowUps: vi.fn().mockResolvedValue([]),
  pageReFollowUps: vi.fn().mockResolvedValue({items:[],nextCursor:null,summaryRestricted:false}),
  listReTeamUsers: vi.fn().mockResolvedValue([]),
  generateReAiRecapDraft: vi.fn(),
  confirmReAiRecapDraft: vi.fn(),
  listReProjects: vi.fn().mockResolvedValue([]),
  listReProjectUnits: vi.fn().mockResolvedValue([]),
  listReInfoLayers: vi.fn().mockResolvedValue([]),
  upsertReInfoLayer: vi.fn(),
  resolveReEffectiveInfo: vi.fn(),
  saveReModelBinding: vi.fn(),
  listReUnitsByModelNode: vi.fn().mockResolvedValue([]),
  requestReUnitHold: vi.fn(),
  listReHolds: vi.fn().mockResolvedValue([]),
  listReOrders: vi.fn().mockResolvedValue([]),
  matchReAiUnits: vi.fn().mockResolvedValue({ summary: "", disclaimer: "", candidates: [] }),
  getReFinanceOverview: vi.fn().mockResolvedValue({
    subscribedGmv: 0,
    signedGmv: 0,
    companyHousingCashReceived: 0,
    agencyServiceFeeReceived: 0,
    accruedCommission: 0,
    clawbackCommission: 0,
    approvedDirectExpense: 0,
    netOperatingContribution: 0
  }),
  listReCommissionLedgers: vi.fn().mockResolvedValue([]),
  listReAfterSalesTickets: vi.fn().mockResolvedValue([]),
  listReAlerts: vi.fn().mockResolvedValue([]),
  getReGroupConsolidatedReport: vi.fn().mockResolvedValue({
    deduplicatedOrderCount: 0,
    deduplicatedSignedGmv: 0,
    totalReceipts: 0,
    totalNetCommissions: 0,
    legalEntityBreakdown: {},
    storeBreakdown: []
  }),
  queryReAiManagerInsight: vi.fn(),
  getReMapConfig: vi.fn().mockResolvedValue({ mapProvider: "AMAP" }),
  updateReMapConfig: vi.fn(),
  createOrUpdateReProject: vi.fn(),
  listReMapProjects: vi.fn().mockResolvedValue([]),
  searchRePlaces: vi.fn(),
  reverseReGeocode: vi.fn(),
  addReProjectPoi: vi.fn(),
  assignReOpportunity: vi.fn(),
  addReFollowUp: vi.fn(),
  createReVisitInvitation: vi.fn(),
  completeReVisit: vi.fn(),
  upsertReProjectUnits: vi.fn(),
  changeReUnitStatus: vi.fn(),
  reportReUnitConflict: vi.fn(),
  listReFilings: vi.fn().mockResolvedValue([]),
  submitReFiling: vi.fn(),
  verifyReFiling: vi.fn(),
  adjudicateReFiling: vi.fn(),
  confirmReAgencyHold: vi.fn(),
  listReLotteryChips: vi.fn().mockResolvedValue([]),
  registerReLotteryChip: vi.fn(),
  publishReLotteryBatch: vi.fn(),
  selectReLotteryUnit: vi.fn(),
  listReQuotes: vi.fn().mockResolvedValue([]),
  createReQuote: vi.fn(),
  approveReQuote: vi.fn(),
  compareReQuotes: vi.fn(),
  subscribeReOrder: vi.fn(),
  confirmReSigning: vi.fn(),
  initiateReSwap: vi.fn(),
  decideReSwap: vi.fn(),
  modifyReOrder: vi.fn(),
  handleReOrderBreach: vi.fn(),
  updateReMortgageStage: vi.fn(),
  saveReCommissionScheme: vi.fn(),
  recordReReceipt: vi.fn(),
  clawbackReCommissions: vi.fn(),
  adjustReCommissionCrossPeriod: vi.fn(),
  listReDirectExpenses: vi.fn().mockResolvedValue([]),
  submitReDirectExpense: vi.fn(),
  approveReDirectExpense: vi.fn(),
  createReAfterSalesTicket: vi.fn(),
  updateReAfterSalesTicket: vi.fn(),
  reassignReDepartedTickets: vi.fn(),
  importReLegacyData: vi.fn(),
  listReCrossStoreCoops: vi.fn().mockResolvedValue([]),
  createReCrossStoreCoop: vi.fn(),
  decideReCrossStoreCoop: vi.fn(),
  listReStoreOaItems: vi.fn().mockResolvedValue([]),
  submitReStoreOaItem: vi.fn(),
  reviewReStoreOaItem: vi.fn(),
  saveReGroupPolicy: vi.fn(),
  resolveReGroupPolicyEffective: vi.fn(),
  generateReLegalEntityBatches: vi.fn(),
  saveReVisitRecording: vi.fn(),
  withdrawReRecordingConsent: vi.fn(),
  listReVisitRecordings: vi.fn().mockResolvedValue([]),
  getRePurchaseSituation: vi.fn(),
  triggerReAutoRecommend: vi.fn(),
  listReAutoRecommendations: vi.fn().mockResolvedValue([]),
  createPublicReShare: vi.fn(),
  listReShareGrants: vi.fn().mockResolvedValue([]),
  revokeReShareGrant: vi.fn(),
  viewPublicReShare: vi.fn(),
  submitPublicReShareFeedback: vi.fn(),
  importReOrphanDeal: vi.fn(),
  claimReOrphanDeal: vi.fn(),
  approveReOrphanDeal: vi.fn(),
  listReOrphanDeals: vi.fn().mockResolvedValue([]),
  createReCommissionDispute: vi.fn(),
  resolveReCommissionDispute: vi.fn(),
  listReCommissionDisputes: vi.fn().mockResolvedValue([]),
  listRePersonalDeficits: vi.fn().mockResolvedValue([]),
  triggerReTierRollbackDeficit: vi.fn(),
  listReNotifications: vi.fn().mockResolvedValue([]),
  markReNotificationRead: vi.fn(),
  dispatchReNotification: vi.fn(),
  listReOfflineConflicts: vi.fn().mockResolvedValue([]),
  resolveReOfflineConflict: vi.fn()
}));

vi.mock("vue-router", () => ({
  useRoute: () => ({ path: "", params: { token: "share-demo-token" } }),
  useRouter: () => ({ push: vi.fn().mockResolvedValue(undefined) }),
  RouterLink: { template: "<a><slot /></a>" }
}));

import RealEstateView from "../RealEstateView.vue";
import PublicShareView from "../PublicShareView.vue";
import ReProjectLocationPicker from "../ReProjectLocationPicker.vue";
import { parseLegacyRowsFromTableText, parseUnitsFromTableText } from "@/utils/re-excel";
import { formatExactMoney, formatExactMoneyRange } from "@/utils/re-money";
import { useThemeStore } from "@/stores/modules/theme";

describe("RealEstateView modular sections", () => {
  it("renders opportunities page cleanly with customer workflow actions", async () => {
    mockHasPermission.mockReturnValue(true);
    const app = createSSRApp({
      render() {
        return h(RealEstateView);
      }
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain("客户与公海");
    expect(html).toContain("登记客户");
    expect(html).toContain("我的客户");
    expect(html).not.toContain("v1.3全流程与外客分享");
  });

  it("renders workbench (我的工作) with unified chronological agenda and clean empty state", async () => {
    mockHasPermission.mockReturnValue(true);
    const app = createSSRApp({
      render() {
        return h(RealEstateView, { initialSection: "workbench" });
      }
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain("我的工作");
    expect(html).toContain("今天还没有安排");
    expect(html).toContain("约带看");
    expect(html).toContain("加个人计划");
    expect(html).not.toContain("实收 / 分佣 / 冲回 / 费用");
  });

  it("renders dedicated projects, match, trade, opening, finance, after_sales, and group sections cleanly", async () => {
    mockHasPermission.mockReturnValue(true);
    for (const [section, expectedText] of [
      ["projects", "在售项目与销控"],
      ["match", "帮客户选房"],
      ["trade", "交易进度"],
      ["opening", "开盘认筹与认领"],
      ["finance", "财务结算台"],
      ["after_sales", "售后服务与风险预警"],
      ["group", "门店与集团经营"]
    ] as const) {
      const app = createSSRApp({
        render() {
          return h(RealEstateView, { initialSection: section });
        }
      });
      app.use(createPinia());
      const html = await renderToString(app);
      expect(html).toContain(expectedText);
    }
  });

  it("shows only personal commission records for a consultant without cashier or review permissions", async () => {
    mockHasPermission.mockImplementation((code?: string) => ["biz_real_estate:query","biz_real_estate:commission_self"].includes(code || ""));
    const app = createSSRApp({
      render() {
        return h(RealEstateView, { initialSection: "finance" });
      }
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain("我的佣金");
    expect(html).toContain("我的佣金明细");
    expect(html).not.toContain("实收登记与自动分佣");
    mockHasPermission.mockReturnValue(true);
  });

  it("renders external guest public share page cleanly", async () => {
    const app = createSSRApp({
      render() {
        return h(PublicShareView);
      }
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain("天枢受邀家庭选房单");
    expect(html).toContain("免员工账号");
  });

  it("renders interactive project location & community picker cleanly", async () => {
    const app = createSSRApp({
      render() {
        return h(ReProjectLocationPicker, {
          modelValue: { city: "杭州", district: "滨江区", address: "", salesOfficeAddress: "" },
          config: { mapProvider: "AMAP" },
          visible: true
        });
      }
    });
    app.use(createPinia());
    const html = await renderToString(app);
    expect(html).toContain("搜索地点");
    expect(html).toContain("在杭州搜小区、街道或地标");
    expect(html).toContain("当前位置");
  });

  it("parses Excel TSV/CSV unit rows & legacy import rows accurately", () => {
    const unitsParsed = parseUnitsFromTableText(
      "楼栋\t单元\t楼层\t房号\t户型\t面积\t总价(元)\t备案价(元)\t最大折扣\t状态\n1#\t1\t12\t1201\t三室两厅\t118.5\t4580000\t4680000\t3.0\tAVAILABLE"
    );
    expect(unitsParsed.errors).toHaveLength(0);
    expect(unitsParsed.rows[0].roomNo).toBe("1201");
    expect(unitsParsed.rows[0].totalPrice).toBe(4580000);

    const legacyParsed = parseLegacyRowsFromTableText(
      "客户称呼,手机号,购房机会标题,项目编码,待结金额\n张先生,13800001111,学区三房,YDW-01,4600000"
    );
    expect(legacyParsed.errors).toHaveLength(0);
    expect(legacyParsed.rows[0].customerSalutation).toBe("张先生");
    expect(legacyParsed.rows[0].pendingOrderAmount).toBe(4600000);
  });

  it("keeps exact single-yuan digits and defaults theme surface to matte", () => {
    expect(formatExactMoney(2985643)).toBe("¥2,985,643 (298.56万)");
    expect(formatExactMoney(3520)).toBe("¥3,520");
    expect(formatExactMoneyRange(200500, 3001200)).toBe("¥200,500 ~ ¥3,001,200 (20.05~300.12万)");
    const pinia = createPinia();
    const theme = useThemeStore(pinia);
    expect(theme.surface).toBe("matte");
  });
});
