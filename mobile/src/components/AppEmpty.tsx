import { Button, Text, View } from "@tarojs/components";
import { AppIcon } from "./AppIcon";
import "./ui-components.scss";

export interface AppEmptyProps {
  type?: "data" | "task" | "search" | "network";
  title?: string;
  desc?: string;
  actionText?: string;
  onAction?: () => void;
}

export function AppEmpty({ type = "data", title = "", desc = "", actionText = "", onAction }: AppEmptyProps) {
  const resolvedIcon =
    type === "task" ? "clipboard" : type === "search" ? "search" : type === "network" ? "database" : "box";
  const resolvedColor = type === "task" ? "#3b82f6" : type === "network" ? "#ef4444" : "#94a3b8";
  const defaultTitle =
    type === "task"
      ? "暂无待办审批任务"
      : type === "search"
        ? "未搜索到匹配项"
        : type === "network"
          ? "网络服务连接异常"
          : "暂无相关数据记录";
  const defaultDesc =
    type === "task"
      ? "当前没有流转中的待审单据，保持高效轻松！"
      : type === "search"
        ? "请尝试调整搜索关键词或重置筛选条件"
        : type === "network"
          ? "请检查网络连接或稍后点击重试"
          : "企业空间中暂无更多业务条目";

  return (
    <View className="empty-state">
      <View className="empty-icon-wrap">
        <AppIcon name={resolvedIcon} size={48} color={resolvedColor} />
      </View>
      <Text className="empty-title">{title || defaultTitle}</Text>
      <Text className="empty-desc">{desc || defaultDesc}</Text>
      {actionText ? (
        <Button className="empty-btn" onClick={onAction}>
          {actionText}
        </Button>
      ) : null}
    </View>
  );
}

export default AppEmpty;
