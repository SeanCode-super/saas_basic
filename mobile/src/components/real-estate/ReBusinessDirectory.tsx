import { useMemo, useState } from "react";
import { Button, Input, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { AppIcon } from "@/components/AppIcon";
import { mobileWorkUrl, type ReDomain, type ReDomainPage } from "@/utils/re-navigation";
import { openMobileMenuRoute } from "@/utils/mobile-menus";
import { openCrm } from "@/utils/crm-navigation";
import "./home-components.scss";

const DOMAIN_ICONS: Record<string, string> = {
  work: "clock",
  customers: "users",
  visits: "visit",
  projects: "building",
  matching: "search",
  onsite: "scan",
  contracts: "clipboard",
  funds: "wallet",
  commissions: "chart",
  aftersales: "chat",
  team: "users",
  oa: "workflow",
  analytics: "chart",
  settings: "settings"
};

export interface ReBusinessDirectoryProps {
  groups: ReDomain[];
  integratedPool: boolean;
}

export function ReBusinessDirectory({ groups, integratedPool }: ReBusinessDirectoryProps) {
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState("");

  const visible = useMemo(() => {
    const term = search.trim();
    return groups
      .map((group) => ({
        ...group,
        pages: group.pages.filter((page) => (group.label + page.label).includes(term))
      }))
      .filter((group) => group.pages.length > 0);
  }, [groups, search]);

  const openPage = (domain: string, page: ReDomainPage) => {
    if (integratedPool && domain === "customers" && page.key === "pool") {
      openCrm({ tab: "demands" });
    } else if (page.routePath) {
      openMobileMenuRoute(page.routePath);
    } else {
      void Taro.navigateTo({ url: mobileWorkUrl(domain, page.key) });
    }
  };

  return (
    <View className="estate-directory">
      <View className="directory-search">
        <AppIcon name="search" size={17} />
        <Input
          value={search}
          className="search-input"
          placeholder="搜索房产业务"
          confirmType="search"
          onInput={(e) => setSearch(e.detail.value)}
        />
        {search ? (
          <Button className="clear-search" onClick={() => setSearch("")}>
            <AppIcon name="close" size={14} />
          </Button>
        ) : null}
      </View>

      {!visible.length && (
        <Text className="directory-empty">
          {search ? "没有匹配的房产业务" : "当前岗位尚未分配房产业务"}
        </Text>
      )}

      {visible.map((group) => {
        const isOpen = expanded === group.key || Boolean(search.trim());
        return (
          <View key={group.key} className="directory-domain">
            <Button
              className="domain-toggle"
              onClick={() => setExpanded(expanded === group.key ? "" : group.key)}
            >
              <AppIcon name={group.icon || DOMAIN_ICONS[group.key] || "building"} size={18} />
              <Text>{group.label}</Text>
              <Text className="domain-count">{group.pages.length} 项</Text>
              <View className={`domain-arrow${isOpen ? " opened" : ""}`}>
                <AppIcon name="chevron-right" size={14} />
              </View>
            </Button>
            {isOpen && (
              <View className="domain-items">
                {group.pages.map((page) => (
                  <Button
                    key={page.menuCode || page.key}
                    className="domain-page"
                    onClick={() => openPage(group.key, page)}
                  >
                    <Text>{page.label}</Text>
                    <AppIcon name="chevron-right" size={14} />
                  </Button>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}

export default ReBusinessDirectory;
