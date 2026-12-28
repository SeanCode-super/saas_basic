import { useEffect, useRef } from "react";
import { request } from "@/services/request";
import { estateViewScope } from "@/utils/re-navigation";
import { mountAdvisorMemo } from "../../../../packages/plugin-real-estate/src/web/workbench/mountAdvisorMemo";

export default function ReMobileAdvisorMemo({ opportunity, onSaved }: { opportunity: number; onSaved: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const scope = estateViewScope();
  const refresh = useRef(onSaved);
  useEffect(() => {
    refresh.current = onSaved;
  }, [onSaved]);
  useEffect(() => {
    if (!host.current) return;
    return mountAdvisorMemo(host.current, {
      opportunity,
      onSaved: () => refresh.current(),
      call: <T,>(url: string, data?: unknown) => {
        if (scope !== estateViewScope()) return Promise.reject(new Error("空间已切换，请重新选择客户"));
        return request<T>({
          url: "/api/real-estate" + url,
          method: data === undefined ? "GET" : "POST",
          data,
          silent: true,
          timeout: 135000
        });
      }
    });
  }, [opportunity, scope]);
  return <div ref={host} />;
}
