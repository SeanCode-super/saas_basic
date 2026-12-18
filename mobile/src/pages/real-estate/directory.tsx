import { Text, View } from "@tarojs/components";
import { MobileHeader } from "@/components/MobileHeader";
import { nav } from "@/platform/bridge";

export default function ReDirectoryPage() {
  const links = [
    { label: "房产工作台", desc: "今日待办、带看与 AI 谈单副驾驶", url: "/pages/real-estate/workbench" },
    { label: "客户与公海池", desc: "私海跟进与公海一键抢客", url: "/pages/real-estate/opportunities" },
    { label: "在售项目与户型图", desc: "楼盘户型画廊与实时销控表", url: "/pages/real-estate/projects" },
    { label: "案场交易与签约", desc: "认购转签约与成交管理", url: "/pages/real-estate/trade" },
    { label: "资金与佣金台账", desc: "回款概览与个人业绩分佣", url: "/pages/real-estate/finance" },
    { label: "客资分配与派单", desc: "待派客资队列监控", url: "/pages/real-estate/dispatch" },
    { label: "团队经营汇总", desc: "在编团队与集团签约业绩", url: "/pages/real-estate/team" },
    { label: "认筹与开盘排号", desc: "开盘选房排号队列", url: "/pages/real-estate/queue" }
  ];

  return (
    <View className="m-page">
      <MobileHeader title="房地产销售云 · 全部应用" showBack />
      <View className="m-container">
        <View className="m-card m-col" style={{ gap: "0px", padding: "4px 14px" }}>
          {links.map((l, idx) => (
            <View
              key={l.url}
              className="m-row"
              style={{
                padding: "14px 0",
                borderBottom: idx === links.length - 1 ? "none" : "1px solid #f1f5f9"
              }}
              onClick={() => nav.to(l.url)}
            >
              <View className="m-col" style={{ gap: "2px" }}>
                <Text style={{ fontWeight: 600 }}>{l.label}</Text>
                <Text className="m-subtitle">{l.desc}</Text>
              </View>
              <Text className="m-subtitle">&gt;</Text>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}
