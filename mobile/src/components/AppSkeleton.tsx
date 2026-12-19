import { View } from "@tarojs/components";
import "./ui-components.scss";

export interface AppSkeletonProps {
  type?: "list" | "card" | "banner" | "stats";
  count?: number;
}

export function AppSkeleton({ type = "list", count = 3 }: AppSkeletonProps) {
  return (
    <View className={`skeleton-wrapper type-${type}`}>
      {type === "stats" ? (
        <View className="skeleton-stats-grid">
          {[1, 2, 3, 4].map((i) => (
            <View key={i} className="skeleton-stat-cell shimmer" />
          ))}
        </View>
      ) : type === "banner" ? (
        <View className="skeleton-banner shimmer" />
      ) : (
        <View className="skeleton-list">
          {Array.from({ length: count }, (_, i) => i + 1).map((i) => (
            <View key={i} className="skeleton-card shimmer">
              <View className="skeleton-row top-row">
                <View className="skeleton-circle" style={{ flexShrink: 0 }} />
                <View className="skeleton-lines">
                  <View className="skeleton-line w-40" />
                  <View className="skeleton-line w-70" />
                </View>
              </View>
              <View className="skeleton-line w-100 mt-12" />
              <View className="skeleton-line w-60 mt-8" />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

export default AppSkeleton;
