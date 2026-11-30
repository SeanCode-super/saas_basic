import { ref } from "vue";
import { estateViewScope } from "./re-navigation";

// Keep even a confirmed empty result visible during a refresh of the same view.
export function estateReadState() {
  const ready = ref(false);
  let scope = "", revision = 0;
  function begin(...filters: unknown[]) {
    const view = estateViewScope();
    const next = JSON.stringify([view, ...filters]);
    const ticket = ++revision;
    const changed = scope !== next;
    if (changed) ready.value = false;
    scope = next;
    const current = () => revision === ticket && view === estateViewScope();
    return { changed, current, confirm() { if (current()) ready.value = true; } };
  }
  return { ready, begin };
}
