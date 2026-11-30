export type EstateAccessIssue = "subscription" | "version" | "permission" | "service";

export function estateAccessIssue(code?: string, status?: number): EstateAccessIssue {
  if (code === "TENANT_APP_VERSION_UNAVAILABLE" || status === 404) return "version";
  if (code === "TENANT_FEATURE_NOT_SUBSCRIBED") return "subscription";
  if (status === 403 || code === "AUTH_FORBIDDEN") return "permission";
  return "service";
}

export const estateAccessMessages: Record<EstateAccessIssue, { title: string; detail: string }> = {
  subscription: { title: "当前空间未开通房地产销售平台", detail: "请联系管理员核对应用授权，或使用已开通企业的账号登录。" },
  version: { title: "房产服务版本需要更新", detail: "请联系平台管理员更新房产服务。更新完成后可以重新打开此页。" },
  permission: { title: "当前岗位无权访问此页", detail: "请联系企业管理员核对房产业务岗位和菜单授权。" },
  service: { title: "暂时无法连接房产服务", detail: "请检查网络后重试。如其他同事也无法打开，请联系平台管理员。" }
};

const linkParameters = new Set(["domain","page","tab","recordId","opportunityId","projectId","orderId","unitId",
  "assignmentId","visitId","building","saleable","intent","shareId"]);

export function localEstatePreview(configured: string | undefined, currentOrigin: string, path: string, mobile = false): string {
  if (!configured) return "";
  try {
    const origin = new URL(currentOrigin);
    const preview = new URL(configured);
    const loopback = (host: string) => ["localhost","127.0.0.1","[::1]"].includes(host);
    if (!loopback(origin.hostname) || !loopback(preview.hostname) || !["http:","https:"].includes(preview.protocol) ||
        preview.username || preview.password || origin.port === preview.port) return "";
    const target = new URL(path, origin);
    const allowed = mobile ? /^\/pages\/real-estate\/(?:projects|workbench|opportunities|finance|trade|queue|directory)$/ :
      /^\/apps\/real_estate(?:\/[a-z_]+){0,2}(?:\/\d+)?\/?$/;
    if (target.origin !== origin.origin || !allowed.test(target.pathname)) return "";
    const params = new URLSearchParams();
    for (const [key,value] of target.searchParams) if (linkParameters.has(key)) params.append(key,value);
    const safePath = target.pathname + (params.size ? "?" + params.toString() : "");
    return preview.origin + (mobile ? "/#" : "") + safePath;
  } catch { return ""; }
}
