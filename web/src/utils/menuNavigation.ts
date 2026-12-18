import type { MenuNavItem } from "@/stores/menu";

export function buildNavLink(item: Pick<MenuNavItem, "path" | "query">): string {
  const qs = new URLSearchParams(item.query || {}).toString();
  return qs ? `${item.path}?${qs}` : item.path;
}

export function menuPages(items: MenuNavItem[], parents: MenuNavItem[] = []): MenuNavItem[][] {
  return items.flatMap((item) => {
    const trail = [...parents, item];
    if (item.children.length > 0) return menuPages(item.children, trail);
    if (item.path && item.menuType !== "DIR" && item.menuType !== "DIRECTORY") return [trail];
    return [];
  });
}

export function firstMenuPage(item: MenuNavItem): MenuNavItem | undefined {
  for (const child of item.children) {
    const page = firstMenuPage(child);
    if (page) return page;
  }
  if (item.path && item.menuType !== "DIRECTORY" && item.menuType !== "DIR") return item;
  return undefined;
}

export function descendantPages(item: MenuNavItem): MenuNavItem[] {
  return menuPages(item.children).map((trail) => trail[trail.length - 1]);
}

export function isMenuExactActive(item: MenuNavItem, pathname: string, search: string): boolean {
  if (!item.path) return false;
  const pathMatches = pathname === item.path || (item.path !== "/" && pathname.startsWith(`${item.path}/`));
  if (!pathMatches) return false;
  const expected = Object.entries(item.query || {});
  if (expected.length === 0) return true;
  const params = new URLSearchParams(search);
  return expected.every(([key, value]) => (params.get(key) ?? "") === value);
}

export function isMenuSectionActive(item: MenuNavItem, pathname: string, search: string): boolean {
  return (
    isMenuExactActive(item, pathname, search) ||
    item.children.some((child) => isMenuSectionActive(child, pathname, search))
  );
}

export function matchMenuTrail(items: MenuNavItem[], pathname: string, search: string): MenuNavItem[] {
  const params = new URLSearchParams(search);
  let closest: MenuNavItem[] = [];
  for (const trail of menuPages(items)) {
    const page = trail[trail.length - 1];
    const prev = closest[closest.length - 1];
    if (pathname !== page.path && (page.path === "/" || !pathname.startsWith(`${page.path}/`))) continue;
    if (!Object.entries(page.query || {}).every(([key, value]) => (params.get(key) ?? "") === value)) continue;
    if (
      !prev ||
      page.path.length > prev.path.length ||
      (page.path === prev.path && Object.keys(page.query || {}).length > Object.keys(prev.query || {}).length)
    ) {
      closest = trail;
    }
  }
  return closest;
}
