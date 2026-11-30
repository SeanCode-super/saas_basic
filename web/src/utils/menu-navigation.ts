import type { MenuNavItem } from "@/stores/modules/menu";

export function menuPages(items: MenuNavItem[], parents: MenuNavItem[] = []): MenuNavItem[][] {
  return items.flatMap((item) => {
    const path = [...parents, item];
    if (item.children.length) return menuPages(item.children, path);
    if (item.path && item.menuType !== "DIR" && item.menuType !== "DIRECTORY") return [path];
    return [];
  });
}

export function firstMenuPage(item: MenuNavItem): MenuNavItem | undefined {
  for (const child of item.children) {
    const page = firstMenuPage(child);
    if (page) return page;
  }
  if (item.path && item.menuType !== "DIRECTORY" && item.menuType !== "DIR") return item;
}

export function matchMenuTrail(items: MenuNavItem[], path: string, query: Record<string, unknown>): MenuNavItem[] {
  let closest: MenuNavItem[] = [];
  for (const trail of menuPages(items)) {
    const page = trail[trail.length - 1];
    const prev = closest[closest.length - 1];
    if (path !== page.path && (page.path === "/" || !path.startsWith(page.path + "/"))) continue;
    if (!Object.entries(page.query).every(([key, value]) => String(query[key] ?? "") === value)) continue;
    if (!prev || page.path.length > prev.path.length ||
        (page.path === prev.path && Object.keys(page.query).length > Object.keys(prev.query).length)) closest = trail;
  }
  return closest;
}
