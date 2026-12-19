import type { MobileUser } from "@/services/api";
import { getMobileUserRaw } from "@/services/request";
import { useAuthStore } from "@/stores/auth";

export type MobilePermissionUser = Pick<
  Partial<MobileUser>,
  "tenantId" | "roleIds" | "permissions" | "featureFlags"
>;

export function isMobileSuperAdmin(user?: MobilePermissionUser | null): boolean {
  return Boolean(Number(user?.tenantId) === 1 && user?.roleIds?.includes(1));
}

export function hasMobilePermission(
  user: MobilePermissionUser | null | undefined,
  code: string
): boolean {
  if (!user || !code) return false;
  if (isMobileSuperAdmin(user)) return true;
  const permissions = user.permissions;
  if (!Array.isArray(permissions) || permissions.length === 0) return false;
  return (
    permissions.includes("*") ||
    permissions.includes("*:*:*") ||
    permissions.includes(code)
  );
}

export function hasMobileAnyPermission(
  user: MobilePermissionUser | null | undefined,
  codes: readonly string[]
): boolean {
  if (!user || !Array.isArray(codes) || codes.length === 0) return false;
  return codes.some((code) => hasMobilePermission(user, code));
}

export function hasMobileFeature(
  user: MobilePermissionUser | null | undefined,
  feature: string
): boolean {
  if (!user || !feature) return false;
  if (Number(user.tenantId) === 1) return true;
  const flags = user.featureFlags;
  if (!Array.isArray(flags) || flags.length === 0) return false;
  const prefixed = `saas.${feature}`;
  const dotPrefixed = `${prefixed}.`;
  return flags.some(
    (flag) =>
      flag === "*" ||
      flag === feature ||
      flag === prefixed ||
      flag.startsWith(dotPrefixed)
  );
}

export function getCurrentMobileUser(): MobileUser | null {
  return useAuthStore.getState().user ?? getMobileUserRaw<MobileUser>();
}

export function useMobileUser(): MobileUser | null {
  const storeUser = useAuthStore((s) => s.user);
  return storeUser ?? getMobileUserRaw<MobileUser>();
}
