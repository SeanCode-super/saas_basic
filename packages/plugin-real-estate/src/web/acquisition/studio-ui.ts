import type { ComponentPropsWithoutRef, ComponentType, ReactNode } from "react";

export const studioTabs = ["内容创作", "我的店铺", "作品效果", "咨询接待"] as const;
export type StudioTab = (typeof studioTabs)[number];

export type StudioAction = ComponentPropsWithoutRef<"button"> & {
  variant?: "primary" | "outline" | "soft" | "link" | "dangerOutline";
  size?: "sm" | "xs";
};

export type StudioEntryProps = {
  count: number | undefined;
  open: (tab: StudioTab) => void;
};

export type StudioPanelProps = {
  tab: StudioTab;
  select: (tab: StudioTab) => void;
  pending: number;
  onClose: () => void;
  children: ReactNode;
};

// The console and Taro H5 use different component libraries and React versions.
export interface StudioUI {
  Entry: ComponentType<StudioEntryProps>;
  Panel: ComponentType<StudioPanelProps>;
  Button: ComponentType<StudioAction>;
  Input: ComponentType<ComponentPropsWithoutRef<"input">>;
  Textarea: ComponentType<ComponentPropsWithoutRef<"textarea">>;
  card: string;
  bodyClass?: string;
  pairPosition: "topic" | "preview";
}
