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
      void Taro.navigateBack();
    } else {
      void Taro.switchTab({ url: "/pages/index/index" });
    }
  };

  const openDirectory = () => {
    const pages = Taro.getCurrentPages();
    if (pages.length > 1 && pages[pages.length - 2]?.route === "pages/real-estate/directory") {
      void Taro.navigateBack();
    } else {
      void Taro.navigateTo({ url: "/pages/real-estate/directory" });
    }
  };

  return (
    <View className="ds-nav-bar">
      <Button className="ds-nav-back" onClick={handleBack}>
        <AppIcon name="chevron-left" size={20} color="#1f2329" />
        <Text>{backLabel || "返回"}</Text>
      </Button>
      <Text className="ds-nav-title">{title}</Text>
      {active !== "directory" ? (
        <Button className="ds-nav-right" onClick={openDirectory}>
          全部业务
        </Button>
      ) : (
        <View style={{ width: "56px" }} />
      )}
    </View>
  );
}

export default ReMobileNav;
