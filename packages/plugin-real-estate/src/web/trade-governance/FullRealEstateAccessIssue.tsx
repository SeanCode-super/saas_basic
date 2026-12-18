import { useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { isPlatformTenantSubject } from "@saas-basics/shared-domain";
import { Button, Input } from "@saas-basics/ui";
import {
  estateAccessMessages,
  localEstatePreview,
  type EstateAccessIssue
} from "../../../../../shared/real-estate/workspace-access";
import { useCurrentAuth } from "./_shared";
import "./FullPublicPages.css";

export function FullRealEstateAccessIssue() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, hasPermission } = useCurrentAuth();

  const [changingSpace, setChangingSpace] = useState(false);
  const [company, setCompany] = useState("");
  const [companyError, setCompanyError] = useState("");
  const [retrying, setRetrying] = useState(false);

  const issue = useMemo<EstateAccessIssue>(() => {
    const code = String(searchParams.get("reason") || "");
    return Object.prototype.hasOwnProperty.call(estateAccessMessages, code)
      ? (code as EstateAccessIssue)
      : "service";
  }, [searchParams]);

  const text = estateAccessMessages[issue];
  const canManage = isPlatformTenantSubject(user) && hasPermission("tenant:write");
  const returnTo = String(searchParams.get("returnTo") || "");

  const preview = useMemo(() => {
    if (issue !== "version") return "";
    const configured = (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_ESTATE_PREVIEW_URL;
    return localEstatePreview(configured, window.location.origin, returnTo);
  }, [issue, returnTo]);

  const switchCompany = (e: FormEvent) => {
    e.preventDefault();
    const code = company.trim();
    if (!/^[a-z0-9][a-z0-9_-]*$/i.test(code) || code === user?.tenantCode) {
      setCompanyError("请填写另一个企业的编号。");
      return;
    }
    const target = returnTo || "/apps/real_estate/projects";
    navigate(`/login?tenant=${encodeURIComponent(code)}&redirect=${encodeURIComponent(target)}`);
  };

  const retry = () => {
    if (retrying) return;
    setRetrying(true);
    try {
      const target = /^\/apps\/real_estate(?:\/|$)/.test(returnTo) ? returnTo : "/apps/real_estate/projects";
      navigate(target, { replace: true });
    } finally {
      setRetrying(false);
    }
  };

  return (
    <section className="estate-access-message" aria-live="polite">
      <h1>{text.title}</h1>
      <p>
        {user?.tenantName || user?.tenantCode || "当前空间"} ·{" "}
        {preview
          ? "这台电脑已备好新版。登录后会回到刚才的页面，新增或修改的资料保存在本机副本中。"
          : text.detail}
      </p>
      <div className="estate-access-actions">
        {preview && (
          <a
            href={preview}
            className="inline-flex h-8 items-center rounded-lg bg-brand px-3.5 text-xs font-medium text-brand-fg no-underline hover:opacity-90"
          >
            打开本机新版
          </a>
        )}
        <Button variant={preview ? "outline" : "primary"} size="sm" loading={retrying} onClick={retry}>
          {preview ? "重试原入口" : "重新打开"}
        </Button>
        {canManage && issue === "subscription" && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => navigate(`/tenant/apps?tenantId=${user?.tenantId ?? ""}`)}
          >
            查看应用授权
          </Button>
        )}
        {(issue === "subscription" || issue === "permission") && (
          <Button variant="outline" size="sm" onClick={() => setChangingSpace((v) => !v)}>
            使用其他企业账号
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => navigate("/")}>
          返回首页
        </Button>
      </div>

      {changingSpace && (
        <form className="estate-change-company" onSubmit={switchCompany}>
          <label htmlFor="estate-company" className="text-xs font-medium text-fg-secondary">
            企业编号
          </label>
          <Input
            id="estate-company"
            value={company}
            onChange={(e) => {
              setCompany(e.target.value);
              setCompanyError("");
            }}
            placeholder="企业管理员提供的编号"
            className="w-[210px]"
          />
          <Button type="submit" variant="primary" size="sm">
            前往企业登录
          </Button>
          {companyError && (
            <span role="alert" className="text-xs text-rose-600">
              {companyError}
            </span>
          )}
        </form>
      )}
    </section>
  );
}

export default FullRealEstateAccessIssue;
