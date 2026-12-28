import { useEffect, useRef } from "react";
import Taro from "@tarojs/taro";
import { request } from "@/services/request";
import { estateViewScope, hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import { mountIntake } from "../../../../packages/plugin-real-estate/src/web/projects/mountIntake";

export default function ReProjectIntake(props: { close: () => void; refresh: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const scope = estateViewScope();
  const canOcr = hasReAction("ai");
  useEffect(() => {
    if (!host.current) return;
    return mountIntake(host.current, {
      canOcr,
      call: async <T,>(path: string, data?: unknown) => {
        if (scope !== estateViewScope()) throw new Error("当前空间已变化，请重开建盘页面");
        const response = await request<T>({
          url: "/api/real-estate" + path, method: data === undefined ? "GET" : "POST",
          data, silent: true, timeout: 90000
        });
        if (scope !== estateViewScope()) throw new Error("当前空间已变化，请重开建盘页面");
        return response;
      },
      close: () => latest.current.close(),
      refresh: () => latest.current.refresh(),
      openProject: (id) => {
        latest.current.close();
        void Taro.navigateTo({ url: mobileWorkUrl("projects", "inventory", id) });
      }
    });
  }, [scope, canOcr]);
  return <div ref={host} />;
}
