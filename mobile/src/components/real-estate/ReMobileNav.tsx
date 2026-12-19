import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import "./home-components.scss";

export interface ReMobileNavProps {
  active: string;
  title: string;
  backLabel?: string;
  onReturn?: () => void;
}

export function ReMobileNav({ active, title, backLabel, onReturn }: ReMobileNavProps) {
  const handleBack = () => {
    if (onReturn) {
      onReturn();
      return;
    }
    const pages = Taro.getCurrentPages();
    if (pages.length > 1) {
      void Taro.navigateBack().catch(() => {
        void Taro.switchTab({ url: "/pages/index/index" });
      });
    } else {
      void Taro.switchTab({ url: "/pages/index/index" });
    }
  };

  const openDirectory = () => {
    const pages = Taro.getCurrentPages();
    const prev = pages[pages.length - 2] as any;
    const prevRoute = String(prev?.route || prev?.path || prev?.$taroPath || "")
      .split("?")[0]
      .replace(/^\/+/, "");
    if (pages.length > 1 && prevRoute === "pages/real-estate/directory") {
      void Taro.navigateBack().catch(() => {
        void Taro.navigateTo({ url: "/pages/real-estate/directory" });
      });
    } else {
      void Taro.navigateTo({ url: "/pages/real-estate/directory" });
    }
  };

  const hasCustomBack = Boolean(backLabel && backLabel !== "返回");

  return (
    <View className="ds-nav-bar">
      <Button
        className={`ds-nav-back${hasCustomBack ? " is-pill" : " is-circle"}`}
        aria-label={backLabel || "返回"}
        onClick={handleBack}
      >
        <AppIcon name="chevron-left" size={18} strokeWidth={2.2} color="#1f2329" />
        {hasCustomBack ? <Text className="ds-nav-back-label">{backLabel}</Text> : null}
      </Button>
      <Text className="ds-nav-title">{title}</Text>
      {active !== "directory" ? (
        <Button className="ds-nav-right" onClick={openDirectory}>
          <AppIcon name="grid" size={14} strokeWidth={1.9} color="#1f2329" />
          <Text>业务</Text>
        </Button>
      ) : (
        <View style={{ width: "34px" }} />
      )}
    </View>
  );
}

export default ReMobileNav;
