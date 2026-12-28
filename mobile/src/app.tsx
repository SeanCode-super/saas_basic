import { PropsWithChildren, useEffect } from "react";
import Taro from "@tarojs/taro";
import { Button, Text, View } from "@tarojs/components";
import { MobileFloatingAiOrb } from "@/components/MobileFloatingAiOrb";
import { currentMobileSession, EPOCH_KEY, getMobileLoginEpoch, getMobileToken } from "@/services/request";
import { currentMobileWorkspace } from "@/services/workspaces";
import { useAuthStore } from "@/stores/auth";
import { bumpSessionGeneration } from "@/utils/warm-cache";
import { hasOfflineGrant, wipeReOfflineSnapshotsOnRevoke } from "@/utils/re-offline-cache";
import { clearVolatileDrafts, syncReDrafts } from "@/utils/re-offline-sync";
import { nav, ui } from "@/platform/bridge";
import "./app.scss";

async function registerOfflineShell() {
  if (process.env.TARO_ENV !== "h5" || process.env.NODE_ENV !== "production" ||
      !globalThis.navigator?.serviceWorker || !window.isSecureContext) return;
  const url = new URL("./mobile-shell.js", window.location.href);
  const previous = await navigator.serviceWorker.getRegistration();
  if (previous && (previous.active || previous.waiting || previous.installing)?.scriptURL !== url.href) return;
  await navigator.serviceWorker.register(url.href, { updateViaCache: "none" });
}

export default function App({ children }: PropsWithChildren) {
  const { bootstrap, expire, bootstrapped, offline, issue, token } = useAuthStore();

  useEffect(() => {
    const expired = () => {
      Taro.eventCenter.trigger("estate-access-lost", "permission");
      clearVolatileDrafts();
      expire();
      nav.reLaunch("/pages/login/login");
    };
    const denied = () => {
      clearVolatileDrafts();
      wipeReOfflineSnapshotsOnRevoke();
      bumpSessionGeneration();
    };
    const expiredOffline = () => {
      if (useAuthStore.getState().offline) {
        useAuthStore.setState({ issue: "离线授权已失效，请联网重新验证" });
      }
    };
    const inspect = () => {
      if (!currentMobileSession() && typeof window !== "undefined") {
        window.location.replace(window.location.pathname + "#/pages/index/index");
        window.location.reload();
      }
    };
    const storage = (event: StorageEvent) => {
      if (event.key === EPOCH_KEY || event.key === null) inspect();
    };
    let reconnecting = false;
    const reconnect = async () => {
      if (reconnecting || !getMobileToken() || !currentMobileSession()) return;
      reconnecting = true;
      try {
        await useAuthStore.getState().refreshUser();
        if (await syncReDrafts()) ui.toast("已同步，请在销售日程核对草稿结果");
        Taro.eventCenter.trigger("re-workspace-reconnected");
      } catch (err: any) {
        if (err?.code !== "STALE_SESSION") ui.toast(err?.message || "网络未恢复，稍后重试");
      } finally { reconnecting = false; }
    };
    const network = ({ isConnected }: { isConnected: boolean }) => {
      if (isConnected) void reconnect();
      else useAuthStore.setState({ offline: true });
    };
    Taro.onNetworkStatusChange?.(network);
    Taro.eventCenter.on("mobile-session-expired", expired);
    Taro.eventCenter.on("estate-access-lost", denied);
    Taro.eventCenter.on("re-offline-expired", expiredOffline);
    if (typeof window !== "undefined") {
      window.addEventListener("storage", storage);
      window.addEventListener("pageshow", inspect);
      window.addEventListener("online", reconnect);
    }
    const timer = setInterval(() => {
      if (getMobileToken()) hasOfflineGrant();
    }, 15_000);
    void bootstrap();
    void registerOfflineShell().catch(() => console.warn("当前浏览器暂时无法安装离线页面"));
    return () => {
      clearInterval(timer);
      Taro.offNetworkStatusChange?.(network);
      Taro.eventCenter.off("mobile-session-expired", expired);
      Taro.eventCenter.off("estate-access-lost", denied);
      Taro.eventCenter.off("re-offline-expired", expiredOffline);
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", storage);
        window.removeEventListener("pageshow", inspect);
        window.removeEventListener("online", reconnect);
      }
    };
  }, [bootstrap, expire]);

  useEffect(() => { clearVolatileDrafts(); }, [token]);
  const kind = currentMobileWorkspace()?.kind;
  const pilot = kind === "PERSONAL" || kind === "TEAM";
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.body.classList.toggle("mobile-advisor-space", pilot);
    return () => { document.body.classList.remove("mobile-advisor-space"); };
  }, [pilot]);

  // Taro needs its page instances mounted on the first render.
  return (
    <>
      {children}
      {(!bootstrapped || issue) && (
        <View className="m-container" style={{ position: "fixed", inset: 0, zIndex: 99999, background: "#f8fafc" }}>
          <View className="m-card m-col">
            <Text>{issue || "正在核实登录空间…"}</Text>
            {issue && <>
              <Button type="primary" onClick={() => void bootstrap()}>重新验证</Button>
              <Button onClick={() => { expire(); nav.reLaunch("/pages/login/login"); }}>退出登录</Button>
            </>}
          </View>
        </View>
      )}
      {bootstrapped && token && !issue && !offline && !pilot && kind !== "PLATFORM" && <MobileFloatingAiOrb key={getMobileLoginEpoch()} />}
    </>
  );
}
