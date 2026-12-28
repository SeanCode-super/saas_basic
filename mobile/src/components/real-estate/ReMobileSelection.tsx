import { useEffect, useRef } from "react";
import Taro from "@tarojs/taro";
import { request } from "@/services/request";
import { hasReAction, mobileWorkUrl, estateViewScope } from "@/utils/re-navigation";
import { shareOrigin } from "@/utils/re-share";
import { mountSelection } from "../../../../packages/plugin-real-estate/src/web/selection/mount";
export default function ReMobileSelection({
  id,
  opportunities,
  panel
}: {
  id?: number;
  panel?: string;
  opportunities?: boolean;
}) {
  const host = useRef<HTMLDivElement>(null);
  const scope = estateViewScope();
  useEffect(() => {
    if (!host.current) return;
    function go(domain: string, page: string, id?: number, query = "") {
      void Taro.navigateTo({ url: mobileWorkUrl(domain, page, id) + query });
    }
    return mountSelection(host.current, {
      call: <T,>(url: string, data?: unknown) =>
        request<T>({
          url: "/api/real-estate" + url,
          method: data === undefined ? "GET" : "POST",
          data,
          silent: true,
          timeout: url.endsWith("interpret") || url.endsWith("/brief") ? 90000 : undefined
        }),
      origin: shareOrigin(),
      canShare: hasReAction("share"),
      canTrade: hasReAction("trade"),
      canVisit: hasReAction("visit"),
      canSave: hasReAction("followup"),
      canCreate: hasReAction("create"),
      initialId: id,
      opportunities,
      panel,
      project: (p) => go("projects", "materials", p),
      customer: (oid) => go("customers", "opportunities", oid),
      studio: () => go("work", "today"),
      shareHistory: (oid) => go("matching", "shares", undefined, "&opportunityId=" + oid),
      quote: (oid, p, u) =>
        go(
          "contracts",
          "quotes",
          undefined,
          "&intent=quote&opportunityId=" + oid + "&projectId=" + p + "&unitId=" + u
        ),
      visit: (oid, code, room) =>
        go(
          "visits",
          "schedule",
          undefined,
          "&intent=visit&opportunityId=" +
            oid +
            "&projectCode=" +
            encodeURIComponent(code) +
            "&unitLabel=" +
            encodeURIComponent(room)
        )
    });
  }, [id, scope, opportunities, panel]);
  return <div className="rp-mobile" ref={host} />;
}
