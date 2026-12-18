import { describe, expect, it } from "vitest";
import { resolveRouteTagTitle } from "./tag-title";

describe("resolveRouteTagTitle", () => {
  it("resolves home route and disambiguates multi-section routes", () => {
    expect(resolveRouteTagTitle({ path: "/dashboard" })).toBe("控制台首页");
    expect(resolveRouteTagTitle({ path: "/tenant/package" })).toBe("租户 · 套餐配额");
    expect(resolveRouteTagTitle({ path: "/iam/data-scope" })).toBe("IAM · 数据权限");
    expect(resolveRouteTagTitle({ path: "/erp", query: { tab: "purchase" } })).toBe("ERP · 采购履约管理");
  });
});
