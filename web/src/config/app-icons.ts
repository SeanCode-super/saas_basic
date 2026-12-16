import type { Component } from "vue";
import {
  Aim,
  Avatar,
  Bell,
  Briefcase,
  Calendar,
  ChatDotRound,
  Checked,
  Clock,
  Coin,
  Collection,
  Compass,
  Connection,
  Cpu,
  CreditCard,
  DataAnalysis,
  DataBoard,
  DataLine,
  Document,
  DocumentChecked,
  Files,
  Finished,
  FolderOpened,
  Grid,
  Histogram,
  House,
  Key,
  List,
  Location,
  Lock,
  MagicStick,
  MapLocation,
  Medal,
  Memo,
  Microphone,
  Money,
  Monitor,
  Notebook,
  Odometer,
  OfficeBuilding,
  Operation,
  Phone,
  PieChart,
  Postcard,
  PriceTag,
  Printer,
  Promotion,
  Reading,
  ScaleToOriginal,
  Search,
  Service,
  Setting,
  Share,
  ShoppingBag,
  Stamp,
  Sunny,
  Switch,
  Tickets,
  Tools,
  TrendCharts,
  Trophy,
  User,
  UserFilled,
  Van,
  Wallet,
  Warning
} from "@element-plus/icons-vue";

const APP_ICONS: Record<string, Component> = {
  // 平台底座应用
  dashboard: DataBoard,
  ai_center: Cpu,
  tenant: OfficeBuilding,
  iam: User,
  workflow: Tickets,
  system: Setting,
  integration: Connection,
  file: FolderOpened,
  scheduler: Clock,
  codegen: Tools,
  audit: DocumentChecked,
  report: Printer,
  report_print: Printer,
  crm: TrendCharts,
  erp: Briefcase,
  pay: CreditCard,

  // 房地产经营决策与排行
  re_analytics: DataAnalysis,
  re_analytics_rankings: Trophy,
  re_analytics_screen: Monitor,
  re_analytics_inventory: Histogram,
  re_analytics_conversion: TrendCharts,
  re_analytics_targets: Aim,
  re_analytics_revenue: Money,
  re_analytics_group: MagicStick,

  // 我的工作
  re_work: Calendar,
  re_work_today: Sunny,
  re_work_calendar: Calendar,
  re_work_tasks: Finished,
  re_work_notifications: Bell,

  // 客户与资源
  re_customers: UserFilled,
  re_customers_families: House,
  re_customers_opportunities: User,
  re_customers_pool: Share,
  re_customers_dispatch: Promotion,
  re_customers_assignments: Switch,
  re_customers_dedup: Collection,

  // 跟进与带看
  re_visits: Clock,
  re_visits_followups: ChatDotRound,
  re_visits_invitations: Phone,
  re_visits_schedule: MapLocation,
  re_visits_records: Memo,
  re_visits_recordings: Microphone,

  // 项目与房源
  re_projects: OfficeBuilding,
  re_projects_list: OfficeBuilding,
  re_projects_inventory: Grid,
  re_projects_pricing: PriceTag,
  re_projects_checks: Checked,
  re_projects_materials: Compass,

  // 智能选房与谈单
  re_matching: Search,
  re_matching_needs: List,
  re_matching_recommendations: MagicStick,
  re_matching_compare: ScaleToOriginal,
  re_matching_shares: Share,
  re_matching_waitlist: Clock,

  // 案场与开盘
  re_onsite: Location,
  re_onsite_filings: Postcard,
  re_onsite_reception: UserFilled,
  re_onsite_disputes: Warning,
  re_onsite_holds: Lock,
  re_onsite_registrations: Tickets,
  re_onsite_opening: Medal,

  // 交易与合同
  re_contracts: Document,
  re_contracts_quotes: PriceTag,
  re_contracts_orders: DocumentChecked,
  re_contracts_buyers: Avatar,
  re_contracts_changes: Switch,
  re_contracts_claims: Files,

  // 资金与结算
  re_funds: Wallet,
  re_funds_accounts: Money,
  re_funds_receipts: CreditCard,
  re_funds_invoices: Postcard,
  re_funds_partners: Connection,
  re_funds_expenses: PieChart,
  re_funds_reconciliation: DataLine,

  // 业绩与佣金
  re_commissions: Coin,
  re_commissions_mine: Trophy,
  re_commissions_contributions: PieChart,
  re_commissions_schemes: Operation,
  re_commissions_payments: Wallet,
  re_commissions_adjustments: ScaleToOriginal,
  re_commissions_disputes: Warning,

  // 售后服务
  re_aftersales: Service,
  re_aftersales_handover: Key,
  re_aftersales_mortgages: Document,
  re_aftersales_delivery: Van,
  re_aftersales_tickets: ChatDotRound,

  // 团队管理与门店 OA
  re_team: Avatar,
  re_team_roster: Odometer,
  re_team_pipeline: TrendCharts,
  re_team_coaching: Aim,
  re_team_cooperation: Connection,
  re_team_transfers: Switch,
  re_oa: Notebook,
  re_oa_approvals: Stamp,
  re_oa_leave: Calendar,
  re_oa_expenses: CreditCard,
  re_oa_purchasing: ShoppingBag,
  re_oa_notices: Bell,
  re_oa_training: Reading,

  // 应用设置与数据治理
  re_settings: Setting,
  re_settings_access: Key,
  re_settings_policies: Operation,
  re_settings_privacy: Lock,
  re_settings_imports: FolderOpened,
  re_settings_integrations: Connection,
  re_settings_offline: Warning
};

const KEYWORD_ICONS: Array<[RegExp, Component]> = [
  [/大屏|screen|monitor/i, Monitor],
  [/龙虎榜|排行|rank|榜/i, Trophy],
  [/ai|智能|分析|集团汇总|copilot/i, MagicStick],
  [/去化|销控|库存|inventory/i, Histogram],
  [/转化|漏斗|趋势|conversion/i, TrendCharts],
  [/目标|业绩|绩效|target/i, Aim],
  [/回款|贡献|营收|应收|revenue|money/i, Money],
  [/佣金|分佣|commission/i, Coin],
  [/资金|钱包|结算|fund|wallet/i, Wallet],
  [/发票|票据|invoice/i, Postcard],
  [/房价|报价|折扣|price|quote/i, PriceTag],
  [/沙盘|地图|sandtable|map/i, Compass],
  [/项目|楼盘|房源|project/i, OfficeBuilding],
  [/客户|家庭|买受人|customer|family/i, UserFilled],
  [/公海|分享|联卖|pool|share/i, Share],
  [/录音|复盘|voice|recording/i, Microphone],
  [/带看|到访|排班|visit/i, MapLocation],
  [/跟进|回访|客诉|followup|chat/i, ChatDotRound],
  [/合同|签约|认购|order|contract/i, DocumentChecked],
  [/审批|用印|oa|approval/i, Stamp],
  [/请假|日历|计划|calendar|leave/i, Calendar],
  [/通知|消息|公告|notice|bell/i, Bell],
  [/培训|会议|制度|training/i, Reading],
  [/采购|purchasing/i, ShoppingBag],
  [/售后|交接|按揭|交付|service/i, Service],
  [/团队|人员|组织|team|roster/i, Avatar],
  [/安全|隐私|锁|治理|privacy|lock|security/i, Lock],
  [/核查|核验|对账|check|reconcil/i, Checked],
  [/冲突|异议|裁决|违约|dispute|conflict/i, Warning],
  [/开盘|认筹|排号|opening|lottery/i, Medal],
  [/设置|规则|策略|setting|policy/i, Setting],
  [/导入|迁入|档案|资料|import|file/i, FolderOpened],
  [/集成|同步|接口|integration/i, Connection]
];

export function resolveAppIcon(code?: string, customIcon?: string, title?: string): Component | string {
  if (customIcon && customIcon.trim() && customIcon.trim() !== "Grid") {
    return customIcon.trim();
  }
  if (code && APP_ICONS[code]) {
    return APP_ICONS[code];
  }
  const probe = `${code || ""} ${title || ""}`.trim();
  if (probe) {
    for (const [pattern, icon] of KEYWORD_ICONS) {
      if (pattern.test(probe)) {
        return icon;
      }
    }
  }
  return DataAnalysis;
}
