export type WorkflowUser = {
  tenantId?: number;
  roleIds?: number[];
  featureFlags?: string[];
  permissions?: string[];
};

export function workflowAccess(user?: WorkflowUser | null) {
  const flags = user?.featureFlags || [];
  const enabled =
    Number(user?.tenantId) === 1 ||
    flags.some(
      (flag) =>
        flag === "*" ||
        flag === "workflow" ||
        flag === "saas.workflow" ||
        flag.startsWith("saas.workflow.")
    );
  const permissions = user?.permissions || [];
  const admin = Number(user?.tenantId) === 1 && user?.roleIds?.includes(1);
  const has = (code: string) =>
    enabled &&
    Boolean(admin || permissions.includes("*") || permissions.includes("*:*:*") || permissions.includes(code));
  const tasks = has("workflow:task:query");
  return {
    tasks,
    mine: tasks || has("workflow:instance:query"),
    handle: tasks && has("workflow:task:write"),
    apply: has("workflow:instance:write") && has("workflow:definition:query")
  };
}
