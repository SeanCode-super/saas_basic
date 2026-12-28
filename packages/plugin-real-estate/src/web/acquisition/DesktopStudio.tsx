import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { Button, Input, Textarea, WorkspaceDrawer, SegmentedTabs } from "@saas-basics/ui";
import { ChartNoAxesColumn, Inbox, Megaphone, PenTool, Store } from "lucide-react";
import { StudioLauncher } from "./StudioLauncher";
import type { StudioProps } from "./studio";
import { studioTabs, type StudioUI } from "./studio-ui";
import "../workbench/workbench.css";

async function call<T>(path: string, body?: unknown) {
  const url = "/real-estate/studio" + path;
  const result =
    body === undefined
      ? await http.get<ApiResponse<T>>(url)
      : await http.post<ApiResponse<T>>(url, body, path === "/compose" ? { timeout: 90000 } : {});
  return result.data.data;
}

const desktop: StudioUI = {
  Button,
  Input,
  Textarea,
  card: "rs-block re-tk-card",
  pairPosition: "preview",
  Entry: ({ count, open }) => (
    <section className="re-ai-daily-card" aria-label="顾问获客">
      <div className="re-ad-head" style={{ marginBottom: 0 }}>
        <div className="re-ad-identity">
          <div className="re-ad-emblem">
            <Megaphone className="h-4 w-4" />
          </div>
          <div className="re-ad-title">顾问获客</div>
        </div>
        <div className="re-ad-actions">
          <Button size="xs" variant="primary" onClick={() => open("内容创作")}>
            <PenTool size={14} />
            去创作
          </Button>
          <Button size="xs" variant="soft" onClick={() => open("咨询接待")}>
            <Inbox size={14} />
            {count ? count + " 条待接手" : "咨询接待"}
          </Button>
          <Button size="xs" onClick={() => open("我的店铺")}>
            <Store size={14} />
            我的店铺
          </Button>
          <Button size="xs" onClick={() => open("作品效果")}>
            <ChartNoAxesColumn size={14} />
            作品效果
          </Button>
        </div>
      </div>
    </section>
  ),
  Panel: ({ tab, select, pending, onClose, children }) => (
    <WorkspaceDrawer
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="顾问获客"
      width="860px"
    >
      <div className="re-studio re-tk-root rs-desktop">
        <SegmentedTabs
          size="sm"
          value={tab}
          onChange={select}
          className="self-start shrink-0"
          options={studioTabs.map((value) => ({
            value,
            label: value,
            badge: value === "咨询接待" && pending ? pending : undefined
          }))}
        />
        {children}
      </div>
    </WorkspaceDrawer>
  )
};

export function DesktopStudio(props: Omit<StudioProps, "call" | "origin">) {
  return <StudioLauncher {...props} ui={desktop} call={call} origin={window.location.origin} />;
}
