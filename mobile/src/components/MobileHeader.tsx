import { ReactNode } from "react";
import { Text, View } from "@tarojs/components";
import { nav } from "@/platform/bridge";

export function MobileHeader({
  title,
  subtitle,
  showBack = false,
  right
}: {
  title: string;
  subtitle?: string;
  showBack?: boolean;
  right?: ReactNode;
}) {
  return (
    <View className="m-header">
      <View className="m-header-left">
        {showBack && (
          <View className="m-back-btn" onClick={() => nav.back()}>
            <Text>返回</Text>
          </View>
        )}
        <View className="m-header-title-wrap">
          <Text className="m-title">{title}</Text>
          {subtitle && <Text className="m-subtitle">{subtitle}</Text>}
        </View>
      </View>
      {right ? <View style={{ flexShrink: 0 }}>{right}</View> : null}
    </View>
  );
}
