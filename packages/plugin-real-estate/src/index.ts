import { createElement } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type { FrontendPluginManifest } from "@saas-basics/plugin-sdk";
import { EstateJobContextBar, type EstateJobContextUser } from "./web/EstateJobContextBar";
import { KnowledgeSyncSlotButton } from "./web/KnowledgeSyncSlotButton";
import { ReNotificationCenter } from "./web/ReNotificationCenter";
import { PublicStudio } from "./web/acquisition/PublicStudio";
import { RealEstateView } from "./web/RealEstateView";
import { ReExecutiveDashboard } from "./web/ReExecutiveDashboard";
import { prefetchRealEstateRoute } from "./web/reQueryCache";
import {
  FullPublicFloorPlanView,
  FullPublicShareView,
  FullRealEstateAccessIssue,
  FullRealEstateDataScreen,
  FullReWecomSidebarView
} from "./web/trade-governance";

export * from "./api";
export * from "./navigation";
export * from "./stores/estateJob";
export {
  KnowledgeSyncSlotButton,
  RealEstateView,
  ReExecutiveDashboard,
  FullRealEstateDataScreen as RealEstateDataScreenView,
  FullPublicShareView as PublicShareView,
  FullPublicFloorPlanView as PublicFloorPlanView,
  FullReWecomSidebarView as ReWecomSidebarView,
  FullRealEstateAccessIssue as RealEstateAccessIssue
};

export const realEstatePlugin: FrontendPluginManifest = {
  id: "real-estate",
  name: "房地产全案销售云插件",
  version: "2.0.0",
  appCode: "real_estate",
  prefetchRoute: (path, qc) => prefetchRealEstateRoute(path, qc as QueryClient),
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
      component: FullRealEstateAccessIssue
    },
    {
      path: "/real-estate-screen",
      title: "房产集团经营战情大屏",
      layout: "blank",
      component: FullRealEstateDataScreen
    },
    {
      path: "/public/re-studio/:token",
      title: "顾问选房手记",
      layout: "blank",
      public: true,
      component: PublicStudio
    },
    {
      path: "/share/:token",
      title: "家庭专属选房方案",
      layout: "blank",
      public: true,
      component: FullPublicShareView
    },
    {
      path: "/public/re-share/:token",
      title: "家庭专属选房方案",
      layout: "blank",
      public: true,
      component: FullPublicShareView
    },
    {
      path: "/floor-plan/:floorPlanId",
      title: "主力户型鉴赏",
      layout: "blank",
      public: true,
      component: FullPublicFloorPlanView
    },
    {
      path: "/public/re-floor-plan/:floorPlanId",
      title: "客户户型品鉴",
      layout: "blank",
      public: true,
      component: FullPublicFloorPlanView
    },
    {
      path: "/wecom-sidebar",
      title: "企微侧边栏",
      layout: "blank",
      component: FullReWecomSidebarView
    },
    {
      path: "/re/wecom-sidebar",
      title: "企微侧边栏",
      layout: "blank",
      component: FullReWecomSidebarView
    }
  ],
  slots: [
    {
      id: "re-notification-center",
      slot: "shell.notification.replace",
      order: 10,
      render: () => createElement(ReNotificationCenter)
    },
    {
      id: "re-job-context-topbar",
      slot: "shell.header.right",
      order: 5,
      render: (ctx) =>
        createElement(EstateJobContextBar, {
          compact: true,
          currentUser: ctx.currentUser as EstateJobContextUser | null | undefined,
          isSuperAdmin: ctx.isSuperAdmin,
          onUserUpdated: ctx.onUserUpdated
        })
    },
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
    "@/views/real_estate/RealEstateDataScreenView": async () => ({ default: FullRealEstateDataScreen }),
    "@/views/real_estate/RealEstateAccessIssue": async () => ({ default: FullRealEstateAccessIssue }),
    "@/views/real_estate/ReWecomSidebarView": async () => ({ default: FullReWecomSidebarView })
  }
};
