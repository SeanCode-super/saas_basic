export interface AppSectionMeta {
  label: string;
  description: string;
}

export interface AppMeta {
  title: string;
  cluster: string;
  standalone?: boolean;
  badge: string;
  summary: string;
  description: string;
  sections: Record<string, AppSectionMeta>;
}

export const APP_CLUSTER_LABELS: Record<string, string> = {
  overview: "首页工作台",
  real_estate: "房产业务",
  business: "日常业务",
  foundation: "组织与管理",
  runtime: "文件与集成",
  engineering: "开发与扩展",
  assurance: "安全与审计"
};

export const APP_CLUSTER_ICONS: Record<string, string> = {
  overview: "DataBoard",
  real_estate: "OfficeBuilding",
  business: "Briefcase",
  foundation: "Setting",
  runtime: "Cpu",
  engineering: "Promotion",
  assurance: "DocumentChecked",
  platform: "DataBoard",
  governance: "Setting",
  delivery: "Promotion",
  audit: "DocumentChecked"
};

export const APP_TAXONOMY: Record<string, AppMeta> = {
  dashboard: {
    title: "平台总览",
    cluster: "overview",
    badge: "总览",
    summary: "看全局，不做配置入口堆砌。",
    description: "平台地图、控制域、运行上下文和建设重点统一收口在这里。",
    sections: {
      dashboard: {
        label: "平台总览",
        description: "查看整个平台底座的地图、治理域和当前建设状态。"
      }
    }
  },
  ai_center: {
    title: "AI 智能助手",
    cluster: "business",
    badge: "AI",
    summary: "多模型配置中心、AI 数据问答、企业知识库与可视化智能体编排。",
    description: "统一纳管全协议大模型网关、数据分析副驾驶、混合检索知识库、DAG 智能体编排及微调评测。",
    sections: {
      copilot: { label: "AI 数据副驾驶", description: "自然语言安全查数、ECharts 图表自动推荐与一键导出。" },
      knowledge: { label: "AI 企业知识库", description: "多格式文档切分、BM25+向量混合召回及合同合规红线审查。" },
      agents: { label: "智能体工坊", description: "可视化 DAG 多节点智能体编排、挂载知识库与工具权限及实时试运行。" },
      models: { label: "AI 模型网关", description: "统一配置多厂商大模型路由与容灾。" },
      finetune: { label: "模型微调与评测", description: "自动脱敏样本清洗、JSONL 导出与准确率对比。" }
    }
  },
  office_apps: {
    title: "日常行政办公",
    cluster: "business",
    badge: "办公",
    summary: "会议室预约、办公用品领用与固定资产盘点。",
    description: "日常行政高频办公应用统一入口，简洁直达。",
    sections: {
      meeting: { label: "会议室预约", description: "在线查看空闲会议室并快速预订。" },
      supply: { label: "办公用品领用", description: "提交办公耗材申领与领用记录查询。" },
      asset: { label: "固定资产盘点", description: "查看并盘点企业固定资产台账。" }
    }
  },
  organization: {
    title: "组织与成员",
    cluster: "foundation",
    badge: "组织",
    summary: "多级组织架构、岗位体系与员工档案中心。",
    description: "统一维护集团、公司、部门、小组组织架构树及在岗成员主数据。",
    sections: {
      organization: { label: "组织与成员", description: "维护多级组织架构树、岗位与成员。" }
    }
  },
  tenant: {
    title: "租户中心",
    cluster: "foundation",
    badge: "租户",
    summary: "租户开通、套餐、隔离和台账治理。",
    description: "统一处理租户注册、审批、配额、隔离升级和生命周期治理。",
    sections: {
      overview: { label: "租户总览", description: "从平台视角看租户分布、试用窗口和隔离模型。" },
      apps: { label: "租户应用授权", description: "授予或回收租户应用权限。" },
      onboarding: { label: "开通治理", description: "配置注册方式、审批模式、试用期和控制台开通规则。" },
      package: { label: "套餐配额", description: "配置套餐、席位、存储与 API 限流的默认基线。" },
      isolation: { label: "隔离升级", description: "规划共享、独 Schema、独库和读写分离升级路径。" },
      ledger: { label: "租户台账", description: "查看具体租户对象、状态、套餐和隔离模式。" }
    }
  },
  iam: {
    title: "身份与权限中心",
    cluster: "foundation",
    badge: "IAM",
    summary: "组织、账号、角色、菜单和认证策略中心。",
    description: "统一管理组织主数据、账号体系、权限资源、菜单编排和认证策略。",
    sections: {
      foundation: { label: "总览与基线", description: "查看身份治理五层模型、策略基线和运行态概况。" },
      department: { label: "部门管理", description: "维护组织树主数据、上下级关系和部门状态。" },
      position: { label: "岗位管理", description: "维护岗位编码、职责等级和岗位启停状态。" },
      employee: { label: "员工档案", description: "维护员工主数据以及部门、岗位归属关系。" },
      user: { label: "用户管理", description: "管理登录账号、账号状态和员工绑定关系。" },
      role: { label: "角色管理", description: "维护角色注册表、角色类型和数据范围基线。" },
      "api-resource": { label: "权限资源", description: "维护接口级权限资源和资源编码口径。" },
      menu: { label: "菜单管理", description: "直接治理当前控制台的应用菜单、子菜单和入口编排。" },
      "data-scope": { label: "数据权限", description: "配置数据范围策略和访问边界模型。" },
      "login-policy": { label: "登录安全", description: "定义登录方式、锁定阈值、白名单和设备信任。" },
      "password-policy": { label: "密码规则", description: "定义密码复杂度、历史记忆和过期周期。" },
      "user-role": { label: "用户角色", description: "管理账号与角色的最终分配关系。" },
      "role-api": { label: "角色权限", description: "管理角色与权限资源的最终分配关系。" }
    }
  },
  system: {
    title: "系统中心",
    cluster: "foundation",
    badge: "系统",
    summary: "安全、国际化、编号和配置注册表。",
    description: "平台公共行为的统一约束中心，收口安全、语言字典、序列规则和参数注册。",
    sections: {
      overview: { label: "系统总览", description: "查看系统基础策略、语言和编号的全局状态。" },
      security: { label: "安全策略", description: "统一密码复杂度、会话、MFA 和历史密码控制。" },
      locale: { label: "语言字典", description: "统一默认语言、回退语言、字典缓存和发布策略。" },
      sequence: { label: "序列规则", description: "统一租户编码、业务编号和周期重置规则。" },
      registry: { label: "系统参数", description: "管理所有系统级参数的分组、键名和值类型。" },
      sessions: { label: "在线会话", description: "查看实时登录活跃会话并支持强退下线。" },
      infra: { label: "运维监控", description: "Redis 缓存大屏与慢 SQL 智能诊断台账。" },
      trash: { label: "数据回收站", description: "核心业务逻辑删除数据归集与一键无损自愈还原。" }
    }
  },
  workflow: {
    title: "审批与流程",
    cluster: "business",
    badge: "审批",
    summary: "零代码表单设计、智能条件路由与企业审批工作台。",
    description: "企业无代码业务流转中枢：从业务发起、条件分支分流、多级审批到全链路审计追溯。",
    sections: {
      workflow: { label: "工作流与审批", description: "企业业务流转、审批工作台与流程表单设计中心。" }
    }
  },
  integration: {
    title: "集成中心",
    cluster: "runtime",
    badge: "集成",
    summary: "数据源、连接治理、回调和健康检测。",
    description: "收口数据源、HTTP 集成、Webhook 回调、凭证轮换和集成健康信号。",
    sections: {
      overview: { label: "集成总览", description: "查看集成底座的连接安全、回调策略和接入规模。" },
      pay: { label: "聚合支付中心", description: "聚合微信支付与支付宝收银台沙箱体验。" },
      message: { label: "消息与通知网关", description: "多渠道短信网关与企微/钉钉/飞书机器人调度。" },
      openapp: { label: "企业开放平台", description: "企业 Open API 接入与签名鉴权网关。" },
      connection: { label: "连接治理", description: "管理超时、网络边界、检测要求和凭证加密。" },
      callback: { label: "回调策略", description: "管理签名、重试、去重和死信队列策略。" },
      health: { label: "健康检测", description: "查看连通性、凭证异常和回调健康信号。" },
      registry: { label: "接入台账", description: "查看并管理纳入治理的集成对象台账。" }
    }
  },
  file: {
    title: "文件中心",
    cluster: "runtime",
    badge: "文件",
    summary: "存储、上传、生命周期和访问审计。",
    description: "统一文件底座的对象存储、上传链路、生命周期和访问留痕能力。",
    sections: {
      overview: { label: "文件总览", description: "查看文件底座在存储、上传和审计上的整体能力。" },
      storage: { label: "存储策略", description: "统一对象存储适配、版本、桶策略和冷热分层。" },
      upload: { label: "上传治理", description: "管理分片、直传、压缩和恶意文件扫描策略。" },
      lifecycle: { label: "生命周期", description: "管理保留、归档、去重、清理和恢复规则。" },
      audit: { label: "访问审计", description: "统一上传、下载、分享和预览的审计留痕。" },
      "download-center": { label: "导出与下载中心", description: "流式导出队列、水印追溯与字段脱敏管理。" }
    }
  },
  scheduler: {
    title: "调度中心",
    cluster: "runtime",
    badge: "调度",
    summary: "执行策略、告警和日志治理。",
    description: "统一任务调度的执行链路、告警策略、异常补偿和日志留存。",
    sections: {
      overview: { label: "调度总览", description: "查看执行、告警和日志的整体治理状态。" },
      strategy: { label: "执行策略", description: "管理重试、Misfire、并发和路由策略。" },
      pipeline: { label: "执行链路", description: "查看任务从定义到归档的完整执行路径。" },
      alarm: { label: "告警基线", description: "统一失败、超时和漏触发的告警策略。" },
      log: { label: "日志治理", description: "统一执行日志保留、查询和审计关联。" }
    }
  },
  codegen: {
    title: "代码生成中心",
    cluster: "engineering",
    badge: "生成",
    summary: "元数据驱动、SQL 产物和交付门禁。",
    description: "通过统一元数据和模板，输出 SQL、后端、前端、菜单和权限骨架。",
    sections: {
      overview: { label: "生成总览", description: "查看生成器的元数据能力和交付范围。" },
      metadata: { label: "元数据建模", description: "定义表、字段、索引和字典等统一模型。" },
      template: { label: "模板基线", description: "统一 Java、React、SQL 和菜单骨架模板。" },
      gate: { label: "交付门禁", description: "以强约束保障生成物符合企业级规范。" },
      artifact: { label: "产物矩阵", description: "查看 SQL、后端、前端和权限骨架输出范围。" }
    }
  },
  devops: {
    title: "应用服务治理",
    cluster: "engineering",
    badge: "发布",
    summary: "应用部署、服务编排与运行状态治理。",
    description: "统一管理应用服务实例、环境发布与监控诊断。",
    sections: {}
  },
  audit: {
    title: "审计中心",
    cluster: "assurance",
    badge: "审计",
    summary: "留痕、风险、黑名单和高危目录。",
    description: "统一登录审计、操作留痕、风险识别、黑名单策略和高危动作目录。",
    sections: {
      overview: { label: "审计总览", description: "查看留痕、风险和黑名单治理的整体结构。" },
      trail: { label: "审计留痕", description: "统一登录、权限、配置和导出等留痕目录。" },
      risk: { label: "风险识别", description: "定义异常登录、提权和批量导出预警规则。" },
      blacklist: { label: "黑名单", description: "统一账号、设备、IP 和租户级封禁策略。" },
      catalog: { label: "高危目录", description: "定义必须被审计和预警的动作集合。" }
    }
  },
  crm: {
    title: "客户管理 (CRM)",
    cluster: "business",
    badge: "CRM",
    summary: "线索商机、客户画像与销售全生命周期流转。",
    description: "企业客户主数据治理、商机阶段推进、拜访记录与销售业绩转化中心。",
    sections: {
      crm: { label: "CRM 客户管理", description: "线索商机转化、公海池与客户档案全景。" }
    }
  },
  erp: {
    title: "进销存 (ERP)",
    cluster: "business",
    badge: "ERP",
    summary: "商品物料、多仓库存与采购销售履约中枢。",
    description: "商品主数据、多级仓储库存出入库调度与采销订单流转履约。",
    sections: {
      erp: { label: "ERP 进销存管理", description: "物料清单、仓储调度与采销进销存履约台账。" },
      inventory: { label: "实时库存看板", description: "多仓实时可用库存、安全预警线与估值监控。" },
      products: { label: "物料商品档案", description: "统一商品物料编码、分类规格与指导价维护。" },
      purchase: { label: "采购履约管理", description: "供应链采购订单下单、在途追踪与一键入库核销。" },
      records: { label: "出入库流水台账", description: "采购入库、销售出库与调拨全链路台账审计。" }
    }
  },
  report: {
    title: "单据打印与报表",
    cluster: "business",
    badge: "打印报表",
    summary: "增值税发票、采购单、出入库单与物流面单高精度套打。",
    description: "企业级多格式单据高精度预览、防伪印章与一键打印。",
    sections: {
      print: { label: "单据套打预览", description: "发票与单据高精度套打与真实打印。" }
    }
  },
  report_print: {
    title: "单据打印与报表",
    cluster: "business",
    badge: "打印报表",
    summary: "增值税发票、采购单、出入库单与物流面单高精度套打。",
    description: "企业级多格式单据高精度预览、防伪印章与一键打印。",
    sections: {
      print: { label: "单据套打预览", description: "发票与单据高精度套打与真实打印。" }
    }
  },
  real_estate: {
    title: "房地产销售平台",
    cluster: "real_estate",
    badge: "房产",
    summary: "新房自销、代理案场与门店联卖全链路平台。",
    description: "涵盖我的工作、客户档案、在售项目、选房分享、交易进度、财务与佣金及售后经营。",
    sections: {
      workbench: { label: "我的工作", description: "按人按日安排带看日程、记跟进、个人计划、请假代班与本人提醒。" },
      opportunities: { label: "客户与公海", description: "我的客户、家庭成员与意向、联系记录、公海待接与口述复盘。" },
      projects: { label: "在售项目与销控", description: "在售项目清单、楼栋销控矩阵、项目定位、实时地图与 3D 沙盘。" },
      match: { label: "帮客户选房", description: "按客户预算与硬条件筛选推荐房源、横向对比、外客分享与家庭反馈。" },
      trade: { label: "交易进度", description: "报备核销、锁房回执、报价审批比价、认购签约与按揭换退闭环。" },
      opening: { label: "开盘认筹与认领", description: "开盘认筹登记、公证发榜、限时摇号选房与无主成交归属认领。" },
      finance: { label: "财务与佣金", description: "我的佣金明细、实收结算、财务复核异议与退佣个人欠款台账。" },
      after_sales: { label: "售后服务", description: "权证办证推进、SLA 预警、投诉处理、转介绍回流与离职工单交接。" },
      group: { label: "门店与集团经营", description: "跨店联卖、门店 OA、集团政策树、多法人对账与经营看板。" }
    }
  },
  ext_real_estate: {
    title: "房地产销售平台",
    cluster: "real_estate",
    badge: "房产",
    summary: "新房自销、代理案场与门店联卖全链路平台。",
    description: "涵盖我的工作、客户档案、在售项目、选房分享、交易进度、财务与佣金及售后经营。",
    sections: {
      workbench: { label: "我的工作", description: "按人按日安排带看日程、记跟进、个人计划、请假代班与本人提醒。" },
      opportunities: { label: "客户与公海", description: "我的客户、家庭成员与意向、联系记录、公海待接与口述复盘。" },
      projects: { label: "在售项目与销控", description: "在售项目清单、楼栋销控矩阵、项目定位、实时地图与 3D 沙盘。" },
      match: { label: "帮客户选房", description: "按客户预算与硬条件筛选推荐房源、横向对比、外客分享与家庭反馈。" },
      trade: { label: "交易进度", description: "报备核销、锁房回执、报价审批比价、认购签约与按揭换退闭环。" },
      opening: { label: "开盘认筹与认领", description: "开盘认筹登记、公证发榜、限时摇号选房与无主成交归属认领。" },
      finance: { label: "财务与佣金", description: "我的佣金明细、实收结算、财务复核异议与退佣个人欠款台账。" },
      after_sales: { label: "售后服务", description: "权证办证推进、SLA 预警、投诉处理、转介绍回流与离职工单交接。" },
      group: { label: "门店与集团经营", description: "跨店联卖、门店 OA、集团政策树、多法人对账与经营看板。" }
    }
  }
};

export function resolveAppMeta(code?: string, fallbackTitle?: string, metaJson?: string | null): AppMeta {
  const inferredCluster =
    code && (code.startsWith("ext_re_") || code.startsWith("re_") || code === "real_estate" || code === "ext_real_estate")
      ? "real_estate"
      : "foundation";

  const base = (code ? APP_TAXONOMY[code] : undefined) ?? {
    title: fallbackTitle ?? code ?? "应用",
    cluster: inferredCluster,
    standalone: Boolean(code && code.startsWith("ext_re_")),
    badge: inferredCluster === "real_estate" ? "房产" : "应用",
    summary: "",
    description: "",
    sections: {}
  };

  if (metaJson) {
    try {
      const parsed = (typeof metaJson === "string" ? JSON.parse(metaJson) : metaJson) as {
        cluster?: string;
        standalone?: boolean;
      };
      if (parsed?.cluster || typeof parsed?.standalone === "boolean") {
        return {
          ...base,
          cluster: parsed.cluster || base.cluster,
          standalone: typeof parsed.standalone === "boolean" ? parsed.standalone : base.standalone
        };
      }
    } catch {
      // ignore malformed metaJson
    }
  }

  return base;
}

export function resolveClusterLabel(cluster: string, isPlatformScope: boolean): string {
  if (cluster === "overview" || cluster === "platform") {
    return isPlatformScope ? "平台总览" : "工作台";
  }
  if (cluster === "real_estate") return "房地产销售平台";
  if (cluster === "governance") return "组织与管理";
  if (cluster === "delivery") return "开发与扩展";
  if (cluster === "audit") return "安全与审计";
  return APP_CLUSTER_LABELS[cluster] || cluster;
}
