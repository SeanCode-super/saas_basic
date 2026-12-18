import { startTransition, useMemo } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { ControlSurface, SegmentedTabs } from "@saas-basics/ui";
import { IAM_TABS, resolveIamRouteState, type IamTabKey, type SecuritySubTab } from "./iamMeta";
import { IamUsersSection } from "./sections/IamUsersSection";
import { IamRolesSection } from "./sections/IamRolesSection";
import { IamMenusSection } from "./sections/IamMenusSection";
import { IamPermissionsSection } from "./sections/IamPermissionsSection";
import { IamDataScopeSection } from "./sections/IamDataScopeSection";
import { IamSecuritySection } from "./sections/IamSecuritySection";
import { IamPermissionInspector } from "./components/IamPermissionInspector";
import { IamPermissionMatrix } from "./components/IamPermissionMatrix";

export interface IamViewProps {
  defaultTab?: IamTabKey;
  defaultSecuritySubTab?: SecuritySubTab;
}

export default function IamView({ defaultTab, defaultSecuritySubTab }: IamViewProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const resolved = useMemo(
    () =>
      resolveIamRouteState({
        pathname: location.pathname,
        searchParams,
        defaultTab,
        defaultSecuritySubTab
      }),
    [location.pathname, searchParams, defaultTab, defaultSecuritySubTab]
  );

  const handleTabChange = (nextTab: IamTabKey) => {
    const meta = IAM_TABS.find((t) => t.key === nextTab);
    if (meta) {
      startTransition(() => navigate(meta.canonicalPath));
    }
  };

  return (
    <ControlSurface
      title="账号与权限中心"
      actions={
        <SegmentedTabs
          value={resolved.tab}
          onChange={handleTabChange}
          options={IAM_TABS.map((t) => ({ value: t.key, label: t.label }))}
        />
      }
    >
      {resolved.tab === "users" && <IamUsersSection />}
      {resolved.tab === "roles" && <IamRolesSection />}
      {resolved.tab === "menus" && <IamMenusSection />}
      {resolved.tab === "permissions" && <IamPermissionsSection />}
      {resolved.tab === "data-scope" && <IamDataScopeSection />}
      {resolved.tab === "matrix" && <IamPermissionMatrix onSelectRole={() => navigate("/iam/role")} />}
      {resolved.tab === "inspector" && <IamPermissionInspector />}
      {resolved.tab === "security" && <IamSecuritySection defaultSubTab={resolved.securitySubTab} />}
    </ControlSurface>
  );
}
