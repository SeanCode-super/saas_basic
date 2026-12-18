export interface RbacSubject {
  tenantId?: number | null;
  tenantCode?: string | null;
  permissions?: string[] | null;
  buttonPermissions?: string[] | null;
  featureFlags?: string[] | null;
}

export function isSuperAdminSubject(subject?: RbacSubject | null): boolean {
  if (!subject?.permissions) return false;
  return subject.permissions.some((code) => code === "*" || code === "*:*:*");
}

export function isPlatformTenantSubject(subject?: RbacSubject | null): boolean {
  if (!subject) return false;
  return (subject.tenantId ?? 0) === 1 || (subject.tenantCode || "").toLowerCase() === "platform";
}

export function subjectHasPermission(subject: RbacSubject | null | undefined, permissionCode?: string): boolean {
  if (!permissionCode) return true;
  if (!subject) return false;
  if (isSuperAdminSubject(subject)) return true;
  return subject.permissions?.includes(permissionCode) ?? false;
}

export function subjectHasButtonPermission(
  subject: RbacSubject | null | undefined,
  buttonPermissionCode?: string
): boolean {
  if (!buttonPermissionCode) return true;
  if (!subject) return false;
  if (isSuperAdminSubject(subject)) return true;
  if (subject.buttonPermissions?.includes("*")) return true;
  return subject.buttonPermissions?.includes(buttonPermissionCode) ?? false;
}

export function subjectHasFeature(subject: RbacSubject | null | undefined, featureFlag?: string): boolean {
  if (!featureFlag) return true;
  if (!subject) return false;
  return subject.featureFlags?.includes(featureFlag) ?? false;
}
