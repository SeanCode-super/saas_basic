import { describe, expect, it } from "vitest";
import type { MenuNavItem } from "@/stores/modules/menu";
import { firstMenuPage, matchMenuTrail, menuPages } from "./menu-navigation";
import { estateDomains, getEstatePage, redirectLegacyProjectMap } from "@/config/real-estate-navigation";

function node(code: string, path: string, children: MenuNavItem[] = [], query: Record<string, string> = {}): MenuNavItem {
  return { id: 0, code, parentId: 0, title: code, path, query, children, menuType: children.length ? "DIRECTORY" : "MENU",
    navPosition: "AUTO", sortNo: 0, visible: true };
}

describe("authorized menu paths", () => {
  it("resolves a work record through all parent directories and handles shared paths with different queries", () => {
    const record = node("ticket", "/apps/real_estate/aftersales/tickets");
    const query = node("mine", record.path, [], {scope:"me"});
    const root = node("estate", "/apps/real_estate", [node("aftersales","",[record, query])]);
    expect(menuPages([root])).toHaveLength(2);
    expect(firstMenuPage(root)).toBe(record);
    expect(matchMenuTrail([root], record.path + "/16", {scope:"me"}).map(n=>n.code)).toEqual(["estate","aftersales","mine"]);
    expect(matchMenuTrail([root], record.path + "x", {})).toEqual([]);
    expect(matchMenuTrail([root], record.path + "/7", {}).slice(-1)[0]).toBe(record);
  });

  it("exposes project maps inside the project list across all three catalogs", () => {
    expect(estateDomains).toHaveLength(14);
    const paths = estateDomains.flatMap(group => group.pages.map(page => group.key + "/" + page.key));
    expect(paths).toHaveLength(74);
    expect(paths).toContain("analytics/rankings");
    expect(paths).toContain("projects/list");
    expect(paths).not.toContain("projects/map");
    expect(new Set(paths).size).toBe(paths.length);
    expect(getEstatePage("funds","invoices")?.action).toBe("fund_documents");
    expect(getEstatePage("customers","invoices")).toBeUndefined();
  });

  it("retains the project, tenant, filters and fragment from a retired map bookmark", () => {
    const path = "/apps/real_estate/projects/map";
    const id = "9007199254740997";
    const target = "/apps/real_estate/projects/list";
    const query = {tenantCode:"demo",mapCity:"天津",filter:["A","B"]};
    expect(redirectLegacyProjectMap(path + "/" + id, {...query,pin:"1",mapTab:"inventory"}, "#place"))
      .toEqual({path:target,query:{...query,pin:id,mapTab:"nearby"},hash:"#place",replace:true});
    expect(redirectLegacyProjectMap(path + "/", {recordId:id}, "")).toMatchObject({query:{pin:id,mapTab:"nearby"}});
    expect(redirectLegacyProjectMap(path, query, "")).toMatchObject({query});
    expect(redirectLegacyProjectMap(path + "/0", {pin:"bad"}, "")).toMatchObject({query:{}});
    expect(redirectLegacyProjectMap(path + "/9223372036854775808", {pin:"2"}, "")).toMatchObject({query:{}});
    expect(redirectLegacyProjectMap(target, query, "")).toBeUndefined();
  });
});
