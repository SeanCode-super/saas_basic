import { useEffect, useState } from "react";
import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
import { Button } from "@saas-basics/ui";
import { TianshuLogo } from "@/components/brand/TianshuLogo";
import { useAuthStore } from "@/stores/auth";
import { WorkspaceButton } from "./WorkspaceButton";
import { historyPage, historySize, type HistoryPage } from "../../../../shared/real-estate/read-only-history";
import type { ProgressPage } from "../../../../shared/real-estate/subscription";

export function ReadOnlyHome({ name }: { name: string }) {
  const { logout, hasPermission } = useAuthStore();
  const allowed = hasPermission("biz_real_estate:query");
  const [query, setQuery] = useState({ page: 1 });
  const [result, setResult] = useState<HistoryPage | null>();
  useEffect(() => {
    if (!allowed) return;
    let current = true;
    void http.get<ApiResponse<ProgressPage>>("/real-estate/opportunities/paged", {
      params: { page: query.page, size: historySize }
    }).then(res => {
      if (current) setResult(historyPage(res.data.data, query.page));
    }).catch(() => { if (current) setResult(null); });
    return () => { current = false; };
  }, [allowed, query]);
  const move = (page: number) => { setResult(undefined); setQuery({ page }); };
  return <div className="h-screen overflow-auto bg-surface-subtle text-sm text-fg">
    <header className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-5 py-3">
      <TianshuLogo size={24} showText />
      <div className="ml-auto"><WorkspaceButton /></div>
      <Button variant="ghost" size="sm" onClick={() => void logout()}>安全退出登录</Button>
    </header>
    <main className="mx-auto grid max-w-4xl gap-4 px-5 py-6">
      <h1 className="break-all text-lg font-semibold">{name} · 服务已到期</h1>
      <p className="text-fg-secondary">当前只能查看已有商机进度。请从右上角「我的工作区」切换空间或查看续费信息。</p>
      {allowed && <section className="grid gap-3 rounded-xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between"><h2 className="font-semibold">商机进度</h2>
          <Button size="xs" variant="outline" disabled={result === undefined} onClick={() => move(query.page)}>刷新</Button></div>
        {!result ? <p role="status">{result === null ? "读取失败，请检查网络后刷新。" : "正在读取…"}</p> :
          !result.rows.length ? <p>本页暂无可查看的商机。</p> :
            <table className="w-full text-left text-xs"><thead className="text-fg-muted"><tr>
              <th>商机编号</th><th>阶段</th><th>创建时间</th></tr></thead>
              <tbody>{result.rows.map(row => <tr className="border-t border-line" key={row.code}>
                <td className="break-all py-3">{row.code}</td><td>{row.stage}</td><td>{row.time}</td></tr>)}</tbody></table>}
        {(query.page > 1 || result?.more) && <div className="flex items-center justify-end gap-3">
          <Button size="xs" variant="outline" disabled={query.page === 1} onClick={() => move(query.page - 1)}>上一页</Button>
          第 {query.page} 页
          <Button size="xs" variant="outline" disabled={!result?.more} onClick={() => move(query.page + 1)}>下一页</Button>
        </div>}
      </section>}
    </main>
  </div>;
}
