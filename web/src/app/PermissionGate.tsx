import type * as React from "react";
import { useAuthStore } from "@/stores/auth";

export interface PermissionGateProps {
  permission?: string;
  button?: string;
  feature?: string;
  platformOnly?: boolean;
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

export function PermissionGate({
  permission,
  button,
  feature,
  platformOnly,
  fallback = null,
  children
}: PermissionGateProps) {
  const hasPermission = useAuthStore((s) => s.hasPermission);
  const hasButtonPermission = useAuthStore((s) => s.hasButtonPermission);
  const hasFeature = useAuthStore((s) => s.hasFeature);
  const isPlatformTenant = useAuthStore((s) => s.isPlatformTenant);

  if (platformOnly && !isPlatformTenant()) return <>{fallback}</>;
  if (permission && !hasPermission(permission)) return <>{fallback}</>;
  if (button && !hasButtonPermission(button)) return <>{fallback}</>;
  if (feature && !hasFeature(feature)) return <>{fallback}</>;

  return <>{children}</>;
}
