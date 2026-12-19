import { ReactNode } from "react";
import { Text, View } from "@tarojs/components";
import { AppIcon } from "@/components/AppIcon";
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
    <View className="m-header" style={{ minHeight: "48px" }}>
      <View className="m-header-left" style={{ gap: "10px" }}>
        {showBack && (
          <View
            className="ds-nav-back"
            style={{ marginLeft: "-4px", cursor: "pointer" }}
            onClick={() => nav.back()}
          >
            <AppIcon name="chevron-left" size={20} color="#1f2329" />
            <Text style={{ fontSize: "15px", fontWeight: 500, color: "#1f2329" }}>返回</Text>
          </View>
        )}
        <View className="m-header-title-wrap" style={{ gap: "1px" }}>
          <Text
            className="m-title"
            style={{
              fontSize: "16.5px",
              fontWeight: 600,
              color: "#1f2329",
              letterSpacing: "-0.02em",
              lineHeight: 1.25
            }}
          >
            {title}
          </Text>
          {subtitle && (
            <Text
              className="m-subtitle"
              style={{
                fontSize: "12px",
                color: "#8f959e",
                lineHeight: 1.3
              }}
            >
              {subtitle}
            </Text>
          )}
        </View>
      </View>
      {right ? (
        <View style={{ flexShrink: 0, display: "flex", alignItems: "center" }}>{right}</View>
      ) : null}
    </View>
  );
}
