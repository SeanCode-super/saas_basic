import { useEffect, useRef } from "react";
import Taro from "@tarojs/taro";
import { request } from "@/services/request";
import { estateViewScope, hasReAction, mobileWorkUrl } from "@/utils/re-navigation";
import { shareOrigin } from "@/utils/re-share";
import "./batch-a.scss";
import "./mobile-extra-a.scss";
import "./studio.scss";
import { mountStudio } from "../../../../packages/plugin-real-estate/src/web/acquisition/mount";

export default function ReMobileStudio() {
  const host = useRef<HTMLDivElement>(null);
  const scope = estateViewScope();
  useEffect(() => {
    if (!host.current) return;
    return mountStudio(host.current, {
      call: <T,>(path: string, body?: unknown) =>
        request<T>({
          url: "/api/real-estate/studio" + path,
          method: body === undefined ? "GET" : "POST",
          data: body,
          silent: true,
          timeout: path === "/compose" ? 90000 : undefined
        }),
      origin: shareOrigin(),
      canAi: hasReAction("ai"),
      canClaim: hasReAction("followup"),
      canPublish: hasReAction("share") || hasReAction("trade"),
      openCustomer: (id) => void Taro.navigateTo({ url: mobileWorkUrl("customers", "opportunities", id) })
    });
  }, [scope]);
  return <div ref={host} />;
}
