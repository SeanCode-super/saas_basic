import { useEffect } from "react";
import { getReMenuBadges } from "../api/real-estate";

/**
 * 房产侧栏菜单红点同步器（挂载在 shell.header.right 插槽，零视觉占位）。
 * 定时拉取 `/real-estate/workbench/menu-badges` 并派发 `re-badges-updated`，
 * 与归档版 NotificationCenter.vue 的行为保持 1:1 一致。
 */
export function ReMenuBadgesSync() {
  useEffect(() => {
    let cancelled = false;

    const refresh = async () => {
      try {
        const res = await getReMenuBadges();
        if (!cancelled) {
          window.dispatchEvent(new CustomEvent("re-badges-updated", { detail: res?.badges || {} }));
        }
      } catch {
        // 静默容错，避免非房产空间或未授权岗位报错
      }
    };

    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 45_000);

    const onRefreshRequest = () => {
      void refresh();
    };
    window.addEventListener("re-badges-refresh", onRefreshRequest);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("re-badges-refresh", onRefreshRequest);
    };
  }, []);

  return null;
}
