import { createElement } from "react";
import type { FrontendPluginManifest } from "@saas-basics/plugin-sdk";
import { KnowledgeSyncSlotButton } from "./web/KnowledgeSyncSlotButton";
import { RealEstateView } from "./web/RealEstateView";
import { RealEstateDataScreenView } from "./web/RealEstateDataScreenView";
import { ReExecutiveDashboard } from "./web/ReExecutiveDashboard";
import {
  PublicFloorPlanView,
  PublicShareView,
  RealEstateAccessIssue,
  ReWecomSidebarView
} from "./web/PublicPages";

export * from "./api";
export * from "./navigation";
export * from "./stores/estateJob";
export { KnowledgeSyncSlotButton, RealEstateView, RealEstateDataScreenView, ReExecutiveDashboard };

export const realEstatePlugin: FrontendPluginManifest = {
  id: "real-estate",
  name: "房地产全案销售云插件",
  version: "2.0.0",
  appCode: "real_estate",
  routes: [
    {
      path: "/apps/real_estate",
      title: "房地产销售平台",
      layout: "console",
      component: RealEstateView
    },
    {
      path: "/apps/real_estate/:section",
      title: "房地产销售平台",
      layout: "console",
      component: RealEstateView
    },
    {
      path: "/apps/real_estate/:domain/:page",
      title: "房地产销售平台",
      layout: "console",
      component: RealEstateView
    },
    {
      path: "/apps/real_estate/:domain/:page/:recordId",
      title: "房地产销售平台",
      layout: "console",
      component: RealEstateView
    },
    {
      path: "/real-estate-unavailable",
      title: "访问校验",
      layout: "console",
      component: RealEstateAccessIssue
    },
    {
      path: "/real-estate-screen",
      title: "房产集团经营战情大屏",
      layout: "blank",
      component: RealEstateDataScreenView
    },
    {
      path: "/share/:token",
      title: "家庭专属选房方案",
      layout: "blank",
      public: true,
      component: PublicShareView
    },
    {
      path: "/floor-plan/:token",
      title: "主力户型鉴赏",
      layout: "blank",
      public: true,
      component: PublicFloorPlanView
    },
    {
      path: "/public/re-floor-plan/:token",
      title: "客户户型品鉴",
      layout: "blank",
      public: true,
      component: PublicFloorPlanView
    },
    {
      path: "/wecom-sidebar",
      title: "企微侧边栏",
      layout: "blank",
      component: ReWecomSidebarView
    }
  ],
  slots: [
    {
      id: "re-kb-sync-btn",
      slot: "ai.knowledge.header-actions",
      order: 10,
      render: () => createElement(KnowledgeSyncSlotButton)
    },
    {
      id: "re-executive-dashboard",
      slot: "dashboard.override",
      order: 10,
      render: (ctx) => createElement(ReExecutiveDashboard, { ctx })
    }
  ],
  viewResolvers: {
    "@/views/real_estate/RealEstateView": async () => ({ default: RealEstateView }),
    "@/views/real_estate/RealEstateDataScreenView": async () => ({ default: RealEstateDataScreenView }),
    "@/views/real_estate/RealEstateAccessIssue": async () => ({ default: RealEstateAccessIssue })
  }
};
