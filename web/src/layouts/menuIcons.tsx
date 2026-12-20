import { ICON_MAP, type IconComponent } from "./menuIconCatalog";
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Award,
  Ban,
  Banknote,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Boxes,
  Briefcase,
  Building2,
  Calendar,
  CalendarClock,
  CheckSquare,
  CircleDot,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Code2,
  Coins,
  Columns3,
  Compass,
  Contact,
  Cpu,
  CreditCard,
  Database,
  Download,
  FileCheck2,
  FileSignature,
  Filter,
  Flag,
  FolderInput,
  FolderOpen,
  GitBranch,
  Globe,
  GraduationCap,
  Handshake,
  Headphones,
  Home,
  KeyRound,
  Landmark,
  Languages,
  LayoutDashboard,
  LayoutGrid,
  ListOrdered,
  Lock,
  MapPinned,
  Megaphone,
  MessageSquareText,
  Mic,
  Package,
  PanelLeft,
  PhoneCall,
  Plug,
  Printer,
  Radar,
  Receipt,
  ReceiptText,
  Rocket,
  Scale,
  Send,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Stamp,
  Sun,
  Tag,
  Target,
  TrendingUp,
  Trophy,
  Truck,
  Tv2,
  User,
  UserCheck,
  UserCog,
  Users,
  Wallet,
  Warehouse
} from "lucide-react";

/** 视为"未配置专属图标"的通用占位名，会继续按菜单编码与语义匹配专属图标 */
const GENERIC_ICON_KEYS = new Set(["", "grid", "layers", "menu", "folder", "document"]);

/**
 * 按菜单编码（menuCode）精准分配不重复的专属图标。
 */
const CODE_ICON_MAP: Record<string, IconComponent> = {
  // 平台底座
  dashboard: LayoutDashboard,
  organization: Building2,
  iam: ShieldCheck,
  iam_users: Users,
  iam_user: Users,
  iam_roles: UserCog,
  iam_role: UserCog,
  iam_menus: PanelLeft,
  iam_menu: PanelLeft,
  iam_permissions: KeyRound,
  iam_api_resource: KeyRound,
  iam_data_scope: Database,
  iam_login_policy: Lock,
  iam_password_policy: ShieldCheck,
  tenant: Boxes,
  system: Settings,
  system_ai_models: Cpu,
  ai_center: Cpu,
  ai_knowledge_base: BookOpen,
  ai_agent_studio: Bot,
  ai_data_copilot: BarChart3,
  ai_finetune_studio: Sparkles,
  workflow: GitBranch,
  crm: TrendingUp,
  crm_customer: Users,
  crm_clue: Flag,
  crm_business: Target,
  crm_contract: FileSignature,
  crm_receivable: Banknote,
  erp: Briefcase,
  erp_product: Package,
  erp_inventory: Warehouse,
  erp_purchase: ShoppingBag,
  report_print: Printer,
  file: FolderOpen,
  file_download: Download,
  integration: Plug,
  integration_pay: CreditCard,
  integration_message: Bell,
  scheduler: Clock,
  codegen: Code2,
  devops: Rocket,
  audit: ShieldCheck,
  server_monitor: Activity,






};

/**
 * 兜底语义关键词映射（越具体的业务词排在越前面，避免同级兄弟节点撞图标）。
 */
const KEYWORD_ICON_RULES: Array<[RegExp, IconComponent]> = [
  [/指挥台|战情/i, Radar],
  [/联卖|跨店|协作|合作/i, Handshake],
  [/门店\s*OA|行政办公/i, ClipboardList],
  [/审批/i, Stamp],
  [/请假|外勤|考勤/i, CalendarClock],
  [/报销|用印|费用/i, Receipt],
  [/公告|签收|广播/i, Megaphone],
  [/培训|学习|话术|制度/i, GraduationCap],
  [/采购|供应链/i, ShoppingBag],
  [/大屏|驾驶舱/i, Tv2],
  [/龙虎榜|排行|榜单/i, Trophy],
  [/去化|销控|房源表/i, LayoutGrid],
  [/转化|漏斗|趋势|复盘/i, TrendingUp],
  [/目标|绩效|考核/i, Target],
  [/回款|收款|应收|营收/i, Banknote],
  [/佣金|分佣|结佣/i, Coins],
  [/资金|钱包|结算/i, Wallet],
  [/发票|票据|开票/i, ReceiptText],
  [/对账|稽核|调账/i, Scale],
  [/报价|定价|调价|折扣/i, Tag],
  [/沙盘|地图|区位|物料/i, Compass],
  [/项目|在售/i, Building2],
  [/家庭|置业档案/i, Home],
  [/公海|线索池/i, Globe],
  [/派单|分配|线索分发/i, Send],
  [/去重|清洗/i, Filter],
  [/录音|语音|工牌|话机/i, Mic],
  [/外呼|电话|邀约/i, PhoneCall],
  [/带看|看房|行程/i, MapPinned],
  [/跟进|回访|沟通/i, MessageSquareText],
  [/推荐|智能选房|匹配|AI|智能体/i, Sparkles],
  [/对比|方案/i, Columns3],
  [/分享|海报/i, Share2],
  [/候补|排队|排号/i, ListOrdered],
  [/报备|渠道/i, Contact],
  [/接待|来访/i, UserCheck],
  [/判客|争议|异议|违约|冲突/i, AlertTriangle],
  [/锁房|房源锁|隐私|登录安全/i, Lock],
  [/认筹|开盘|选房活动/i, Award],
  [/认购|订单/i, FileCheck2],
  [/合同|签约/i, FileSignature],
  [/变更|换房|退房|转交|调岗/i, ArrowLeftRight],
  [/交房|交付|物流/i, Truck],
  [/按揭|贷款|银行/i, Landmark],
  [/售后|客服|工单/i, Headphones],
  [/交接|权限|密钥|密码/i, KeyRound],
  [/角色|账号/i, UserCog],
  [/菜单|导航/i, PanelLeft],
  [/数据权限|数据范围|数据库/i, Database],
  [/租户|空间/i, Boxes],
  [/字典|多语言|词条/i, Languages],
  [/监控|服务器|APM/i, Activity],
  [/黑名单/i, Ban],
  [/审计|安全|风控/i, ShieldCheck],
  [/定时|调度|任务/i, Clock],
  [/代码生成|低代码|构建|工坊/i, Code2],
  [/应用服务|DevOps|部署/i, Rocket],
  [/导入|迁移/i, FolderInput],
  [/下载/i, Download],
  [/文件|存储|归档/i, FolderOpen],
  [/支付|收银/i, CreditCard],
  [/消息|通知|提醒/i, Bell],
  [/集成|回调|Webhook|接口/i, Plug],
  [/打印|单据|报表/i, Printer],
  [/知识库|文档/i, BookOpen],
  [/模型|微调/i, Cpu],
  [/仓库|库存/i, Warehouse],
  [/商品|物料|SKU/i, Package],
  [/组织|部门|成员|团队/i, Users],
  [/今日|工作台/i, Sun],
  [/日程|日历/i, Calendar],
  [/待办/i, CheckSquare],
  [/核查|核验/i, ClipboardCheck],
  [/治理|规则|策略|设置/i, SlidersHorizontal],
  [/客户|买受人/i, User],
  [/总览|概览|首页/i, LayoutDashboard]
];

export function resolveMenuIconComponent(name?: string, code?: string, title?: string): IconComponent {
  const rawKey = (name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (rawKey && !GENERIC_ICON_KEYS.has(rawKey) && ICON_MAP[rawKey]) {
    return ICON_MAP[rawKey];
  }
  const cleanCode = (code || "").trim().toLowerCase();
  if (cleanCode && CODE_ICON_MAP[cleanCode]) {
    return CODE_ICON_MAP[cleanCode];
  }
  const probe = `${code || ""} ${title || ""}`.trim();
  if (probe) {
    for (const [pattern, Icon] of KEYWORD_ICON_RULES) {
      if (pattern.test(probe)) {
        return Icon;
      }
    }
  }
  if (rawKey && ICON_MAP[rawKey]) {
    return ICON_MAP[rawKey];
  }
  return CircleDot;
}

export function MenuIcon({
  name,
  code,
  title,
  className = "h-4 w-4 shrink-0"
}: {
  name?: string;
  code?: string;
  title?: string;
  className?: string;
}) {
  const Icon = resolveMenuIconComponent(name, code, title);
  return <Icon className={className} />;
}
