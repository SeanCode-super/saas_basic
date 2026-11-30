import { computed } from "vue";
import { useRoute } from "vue-router";
import { getEstatePage } from "@/config/real-estate-navigation";
import { useAuthStore } from "@/stores/modules/auth";
import { useMenuStore } from "@/stores/modules/menu";

export function useRePageAccess() {
  const auth = useAuthStore();
  const menu = useMenuStore();
  return (handle: string) => {
    const [domain, page] = handle.split("/");
    const definition = getEstatePage(domain, page);
    return !!definition && auth.hasPermission("biz_real_estate:" + definition.action)
      && menu.enabledMenus.some(entry => entry.visible && entry.appCode === "real_estate"
        && entry.menuType === "MENU" && entry.routePath === "/apps/real_estate/" + handle);
  };
}

export function useReWorkPage() {
  const route = useRoute();
  const domain = computed(() => String(route?.params?.domain || ""));
  const page = computed(() => String(route?.params?.page || ""));
  const handle = computed(() => domain.value && page.value ? domain.value + "/" + page.value : "");
  const recordId = computed(() => {
    const value = Number(route?.params?.recordId);
    return Number.isSafeInteger(value) && value > 0 ? value : undefined;
  });
  const pageLabel = computed(() => getEstatePage(domain.value, page.value)?.label || "");
  return {route, domain, page, handle, pageLabel, recordId};
}
