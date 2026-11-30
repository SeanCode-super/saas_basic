import { computed, ref } from "vue";
import { defineStore } from "pinia";
import { fetchWorkspaceRoles, type AuthCurrentUser, type WorkspaceRoleView } from "@/api/modules/auth";

export const estateRoleViewKey = "sb-estate-role-view:";
type Identity = Pick<AuthCurrentUser, "tenantId" | "userId">;

export const useEstateJobStore = defineStore("estate-job", () => {
  const roles = ref<WorkspaceRoleView[]>([]);
  const selectedId = ref(0);
  const error = ref("");
  const ready = ref(false);
  const selected = computed(() => roles.value.find(role => role.id === selectedId.value));
  const visibleCodes = computed(() => selected.value && new Set(selected.value.menus));
  let identity = "";
  let pending: Promise<void> | undefined;
  let generation = 0;

  function clear() {
    generation++;
    pending = undefined;
    identity = "";
    roles.value = [];
    selectedId.value = 0;
    error.value = "";
    ready.value = false;
  }

  function select(id: number) {
    selectedId.value = roles.value.some(role => role.id === id) ? id : 0;
    if (identity) localStorage.setItem(estateRoleViewKey + identity, String(selectedId.value));
  }
  function readSelection() {
    selectedId.value = Number(localStorage.getItem(estateRoleViewKey + identity)) || 0;
  }
  async function load(user: Identity, force = false) {
    const current = user.tenantId + ":" + user.userId;
    if (current !== identity) {
      generation++;
      pending = undefined;
      ready.value = false;
      identity = current;
      roles.value = [];
      readSelection();
    }
    if (pending) return pending;
    if (!force && ready.value) return;
    error.value = "";
    const request = ++generation;
    pending = fetchWorkspaceRoles("real_estate").then(result => {
      if (generation !== request) return;
      roles.value = result;
      readSelection();
      if (selectedId.value && !selected.value) select(0);
      ready.value = true;
    }).catch((reason: unknown) => {
      if (generation !== request) return;
      error.value = reason instanceof Error ? reason.message : "岗位信息暂时无法加载";
      roles.value = [];
      ready.value = false;
    }).finally(() => {
      if (request === generation) pending = undefined;
    });
    return pending;
  }
  function needsSelection(user: Identity) {
    return Number(localStorage.getItem(estateRoleViewKey + user.tenantId + ":" + user.userId)) > 0;
  }
  function allows(menu: { appCode?: string | null; menuCode: string; menuType: string }) {
    if (menu.appCode !== "real_estate" || !selectedId.value || menu.menuType !== "MENU") return true;
    return visibleCodes.value?.has(menu.menuCode) ?? false;
  }
  return { roles, ready, selected, selectedId, error, load, readSelection, select, needsSelection, allows, clear };
});
