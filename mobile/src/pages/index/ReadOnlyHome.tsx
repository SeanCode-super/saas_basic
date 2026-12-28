import { useEffect, useState } from "react";
import { Button, Text, View } from "@tarojs/components";
import Taro from "@tarojs/taro";
import { nav, ui } from "@/platform/bridge";
import { request } from "@/services/request";
import { useAuthStore } from "@/stores/auth";
import { hasReAction } from "@/utils/re-navigation";
import { historyPage, historySize, type HistoryPage } from "../../../../shared/real-estate/read-only-history";
import type { ProgressPage } from "../../../../shared/real-estate/subscription";

export function ReadOnlyHome({ name, revision }: { name: string; revision: number }) {
  const { logout } = useAuthStore();
  const allowed = hasReAction("query");
  const [query, setQuery] = useState({ page: 1 });
  const [result, setResult] = useState<HistoryPage | null>();
  useEffect(() => {
    void Taro.hideTabBar().catch(() => {});
    return () => { void Taro.showTabBar().catch(() => {}); };
  }, []);
  useEffect(() => {
    if (!allowed) return;
    let current = true;
    void request<ProgressPage>({ url: "/api/real-estate/opportunities/paged", silent: true,
      params: { page: query.page, size: historySize }
    }).then(data => { if (current) setResult(historyPage(data, query.page)); })
      .catch(() => { if (current) setResult(null); });
    return () => { current = false; };
  }, [allowed, query, revision]);
  const move = (page: number) => { setResult(undefined); setQuery({ page }); };
  const exit = async () => {
    if (!await ui.confirm("退出登录", "确定退出当前账号吗？")) return;
    await logout();
    nav.reLaunch("/pages/login/login");
  };
  return <View className="ds-tab-page">
    <View className="ds-feishu-bar"><Text className="m-title">{name}</Text>
      <Button className="m-btn m-btn-soft" onClick={() => nav.to("/pages/profile/workspaces")}>我的空间</Button></View>
    <View className="m-container">
      <View className="m-card m-col" style={{ gap: "8px" }}>
        <Text className="m-title">服务已到期</Text>
        <Text>当前只能查看已有商机进度。请从「我的空间」切换空间或查看续费信息。</Text>
      </View>
      {allowed && <View className="m-card m-col" style={{ gap: "12px" }}>
        <View className="m-row"><Text className="m-title">商机进度</Text>
          <Button className="m-btn m-btn-soft" disabled={result === undefined} onClick={() => move(query.page)}><Text style={{ color: "#215ad3", fontSize: "13px" }}>刷新</Text></Button></View>
        {!result ? <Text>{result === null ? "读取失败，请检查网络后刷新。" : "正在读取…"}</Text> :
          !result.rows.length ? <Text>本页暂无可查看的商机。</Text> :
            result.rows.map(row => <View className="m-col" key={row.code}>
              <Text style={{ wordBreak: "break-all" }}>{row.code}</Text>
              <Text className="m-subtitle">{row.stage} · 创建于 {row.time}</Text>
            </View>)}
        {(query.page > 1 || result?.more) && <View className="m-row">
          <Button className="m-btn m-btn-soft" disabled={query.page === 1} onClick={() => move(query.page - 1)}><Text style={{ color: "#215ad3", fontSize: "13px" }}>上一页</Text></Button>
          <Text>第 {query.page} 页</Text>
          <Button className="m-btn m-btn-soft" disabled={!result?.more} onClick={() => move(query.page + 1)}><Text style={{ color: "#215ad3", fontSize: "13px" }}>下一页</Text></Button>
        </View>}
      </View>}
      <Button className="m-btn m-btn-outline m-btn-block" onClick={() => void exit()}>退出登录</Button>
    </View>
  </View>;
}
