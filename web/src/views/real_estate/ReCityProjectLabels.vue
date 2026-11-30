<script lang="ts">
import type { ProjectDirectoryItem } from "../../../../shared/real-estate/project-directory";

export interface ProjectPixel { projectId: number; x: number; y: number }
interface LabelProject {
  id: number; name: string; meta: string; inventory: string; price: string; hasStock: boolean; hasPrice: boolean; hasModel: boolean;
}
interface CardBounds { left: number; right: number; top: number; bottom: number }
interface Placement { left: number; top: number; below: boolean; tailLeft: number; tip: number; bounds: CardBounds }
interface Group { anchor: ProjectPixel; placement: Placement; projects: LabelProject[] }
</script>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { projectInventoryLabel, projectMapPriceLabel, projectSaleModeLabel, projectSaleStatusLabel } from "../../../../shared/real-estate/project-directory";

const props = defineProps<{
  items: ProjectDirectoryItem[]; positions: ProjectPixel[]; selectedId?: number | null; width: number; height: number;
}>();
const emit = defineEmits<{ select: [id: number] }>();
const surface = ref<HTMLElement>();
const chooser = ref<HTMLElement>();
const openId = ref<number>();
const cardHeight = 76;
const tailHeight = 9;
const cardWidth = computed(() => Math.min(props.width > 580 ? 192 : 172, Math.max(0, props.width - 8)));
const projects = computed(() => {
  const indexed = new Map<number, LabelProject>();
  for (const p of props.items) {
    const meta = [p.district?.trim() || p.city?.trim(), projectSaleModeLabel(p.saleMode), projectSaleStatusLabel(p.saleStatus)]
      .filter(Boolean).join(" · ");
    indexed.set(p.projectId, {
      id: p.projectId, name: p.projectName, meta, inventory: projectInventoryLabel(p), price: projectMapPriceLabel(p),
      hasStock: p.totalUnitCount > 0 && p.availableUnitCount > 0, hasPrice: Number(p.minTotalPrice) > 0 || Number(p.maxTotalPrice) > 0,
      hasModel: p.hasModel === true
    });
  }
  return indexed;
});

function clamp(value: number, min: number, max: number) { return Math.max(min, Math.min(max, value)); }

function place(point: ProjectPixel): Placement {
  const w = cardWidth.value;
  const margin = Math.min(4, point.x, props.width - point.x);
  const left = clamp(point.x - w / 2, margin, props.width - w - margin);
  const below = point.y < cardHeight + tailHeight + 3;
  const top = below ? point.y + tailHeight : point.y - tailHeight - cardHeight;
  const tailLeft = clamp(point.x - left - 9, 0, w - 18);
  // Collision geometry includes the pointer; opposing callouts near a viewport edge can touch even when their pins are far apart.
  const bounds = { left: left - 4, right: left + w + 4, top: Math.min(point.y, top) - 4,
    bottom: Math.max(point.y, top + cardHeight) + 4 };
  return { left, top, below, tailLeft, tip: point.x - left - tailLeft, bounds };
}

function cells(bounds: CardBounds) {
  const keys: string[] = [];
  for (let x = Math.floor(bounds.left / 204); x <= Math.floor(bounds.right / 204); x++) {
    for (let y = Math.floor(bounds.top / 92); y <= Math.floor(bounds.bottom / 92); y++) keys.push(x + "," + y);
  }
  return keys;
}

function overlaps(a: CardBounds, b: CardBounds) {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

const groups = computed(() => {
  const buckets = new Map<string, Group[]>();
  const result: Group[] = [];
  const visible = props.positions.filter(p => p.x >= 0 && p.x <= props.width && p.y >= 0 && p.y <= props.height);
  // A selected nearby project becomes the actual pin, even if another project shares the group at this zoom.
  visible.sort((a,b) => Number(b.projectId === props.selectedId) - Number(a.projectId === props.selectedId) || a.projectId - b.projectId);
  for (const p of visible) {
    const project = projects.value.get(p.projectId);
    if (!project) continue;
    const placement = place(p);
    const keys = cells(placement.bounds);
    let match: Group | undefined;
    for (const key of keys) {
      match = buckets.get(key)?.find(group => overlaps(group.placement.bounds, placement.bounds));
      if (match) break;
    }
    if (match) { match.projects.push(project); continue; }
    const group = { anchor: p, placement, projects: [project] };
    for (const key of keys) {
      const bucket = buckets.get(key);
      if (bucket) bucket.push(group); else buckets.set(key, [group]);
    }
    result.push(group);
  }
  return result;
});

const active = computed(() => groups.value.find(g => g.anchor.projectId === openId.value && g.projects.length > 1));
const chooserStyle = computed(() => {
  const group = active.value;
  if (!group) return {};
  const w = Math.min(288, Math.max(0, props.width - 12));
  const h = Math.min(312, Math.max(0, props.height - 16), 45 + group.projects.length * 64);
  const bottom = group.placement.bounds.bottom + 2;
  const top = bottom + h <= props.height - 8 ? bottom : clamp(group.placement.bounds.top - 2 - h, 8, props.height - h - 8);
  return { width: w + "px", maxHeight: h + "px", left: clamp(group.anchor.x - w / 2, 6, props.width - w - 6) + "px", top: top + "px" };
});

function cardStyle(group: Group) {
  const { left, top, tailLeft, tip } = group.placement;
  return { left: left + "px", top: top + "px", "--tail-left": tailLeft + "px", "--tip": tip + "px" };
}
function summary(project: LabelProject) {
  return [project.name, project.meta, project.inventory, project.price, project.hasModel && "有 3D 沙盘"].filter(Boolean).join("，");
}
function accessibleName(group: Group) {
  const first = group.projects[0];
  return group.projects.length > 1 ? first.name + "附近，查看 " + group.projects.length + " 个楼盘"
    : [first.name, first.inventory, first.price, first.meta, first.hasModel && "有 3D 沙盘", "查看楼盘资料"].filter(Boolean).join("，");
}
function focusAnchor(id: number) {
  const group = groups.value.find(g => g.projects.some(p => p.id === id));
  if (group) surface.value?.querySelector<HTMLButtonElement>('[data-anchor="' + group.anchor.projectId + '"]')?.focus({ preventScroll: true });
}
function close(restore = false) {
  const id = openId.value;
  openId.value = undefined;
  if (restore && id !== undefined) void nextTick(() => focusAnchor(id));
}
function choose(project: LabelProject) {
  const returnFocus = chooser.value?.contains(document.activeElement);
  close();
  emit("select", project.id);
  if (returnFocus) void nextTick(() => {
    if (document.activeElement === document.body || surface.value?.contains(document.activeElement)) focusAnchor(project.id);
  });
}
async function open(group: Group, toggle = true) {
  if (group.projects.length === 1) { choose(group.projects[0]); return; }
  if (toggle && openId.value === group.anchor.projectId) { close(true); return; }
  openId.value = group.anchor.projectId;
  await nextTick();
  chooser.value?.querySelector<HTMLElement>("[data-project-choice]")?.focus({ preventScroll: true });
}
function contextKey(event: KeyboardEvent, action: () => void) {
  if (event.key !== "ContextMenu" && !(event.shiftKey && event.key === "F10")) return;
  event.preventDefault(); event.stopPropagation(); action();
}
function outside(event: Event) {
  if (openId.value !== undefined && event.target instanceof Node && !surface.value?.contains(event.target)) close();
}
function moveChoice(event: KeyboardEvent) {
  if (!chooser.value || !["ArrowUp","ArrowDown","Home","End"].includes(event.key)) return;
  const choices = [...chooser.value.querySelectorAll<HTMLButtonElement>("[data-project-choice]")];
  const index = choices.indexOf(document.activeElement as HTMLButtonElement);
  if (index < 0) return;
  const next = event.key === "Home" ? 0 : event.key === "End" ? choices.length - 1
    : (index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length;
  event.preventDefault(); choices[next]?.focus();
}
watch(active, value => { if (!value) openId.value = undefined; });
onMounted(() => document.addEventListener("pointerdown", outside));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside));
</script>

<template>
  <div ref="surface" class="project-labels" role="group" aria-label="楼盘位置"
       :style="{ '--pin-width': cardWidth + 'px', '--pin-height': cardHeight + 'px' }">
    <button v-for="group in groups" :key="group.anchor.projectId" type="button" class="map-card"
            :data-anchor="group.anchor.projectId" :style="cardStyle(group)"
            :class="{ selected: group.anchor.projectId === selectedId, below: group.placement.below }"
            :aria-label="accessibleName(group)" :aria-current="group.anchor.projectId === selectedId || undefined"
            :aria-expanded="group.projects.length > 1 ? openId === group.anchor.projectId : undefined"
            :title="group.projects.length > 1 ? accessibleName(group) : summary(group.projects[0])"
            @click="open(group)" @contextmenu.prevent.stop="open(group, false)" @keydown="contextKey($event, () => open(group, false))">
      <span class="pin-heading"><strong>{{ group.projects[0].name }}</strong>
        <span v-if="group.projects.length > 1" class="pin-count" aria-hidden="true">{{ group.projects.length }} 盘<span class="chevron" /></span>
      </span>
      <span class="pin-meta">{{ group.projects[0].meta }}</span>
      <span class="pin-facts"><span class="pin-stock" :class="{ available: group.projects[0].hasStock }">{{ group.projects[0].inventory }}</span>
        <span v-if="group.projects[0].hasPrice" class="pin-price priced">{{ group.projects[0].price }}</span>
        <span v-else-if="group.projects.length > 1" class="pin-action">选楼盘</span>
        <span v-else-if="group.projects[0].hasModel" class="pin-action">3D 沙盘</span>
        <span v-else class="pin-action">看资料<span class="action-chevron" aria-hidden="true">›</span></span>
      </span>
      <span class="pin-tail" aria-hidden="true" />
    </button>

    <div v-if="active" ref="chooser" class="nearby-projects" role="group" aria-label="附近楼盘" :style="chooserStyle"
         @keydown.esc.stop.prevent="close(true)" @keydown="moveChoice">
      <header><strong>附近 {{ active.projects.length }} 个楼盘</strong><button type="button" aria-label="关闭附近楼盘" @click="close(true)">×</button></header>
      <div class="nearby-list">
        <button v-for="p in active.projects" :key="p.id" type="button" data-project-choice
                :aria-label="summary(p)" :aria-current="p.id === selectedId || undefined" :title="summary(p)"
                @click="choose(p)" @contextmenu.prevent.stop="choose(p)" @keydown="contextKey($event, () => choose(p))">
          <span class="choice-copy"><strong>{{ p.name }}</strong><span class="choice-meta">{{ p.meta }}</span></span>
          <span class="choice-data"><span class="choice-stock" :class="{ available: p.hasStock }">{{ p.inventory }}</span><span v-if="p.price">{{ p.price }}</span></span>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.project-labels { position:absolute; inset:0; z-index:410; overflow:hidden; color:var(--sb-text-primary); font:inherit; pointer-events:none; }
.map-card,.nearby-projects { box-sizing:border-box; pointer-events:auto; }
.map-card {
  --line:var(--sb-border-strong); --paper:var(--re-map-paper); --band:var(--re-map-band);
  position:absolute; display:flex; flex-direction:column; align-items:stretch; gap:0;
  width:var(--pin-width); height:var(--pin-height); padding:0; border:1px solid var(--line); border-radius:var(--sb-radius-control);
  background:var(--paper); color:var(--sb-text-primary); text-align:left; font:inherit; cursor:pointer;
  box-shadow:var(--sb-shadow-md);
}
.pin-heading { display:flex; align-items:center; gap:6px; padding:6px 9px 0; min-width:0; }
.pin-heading strong,.pin-meta,.pin-stock,.pin-price,.choice-copy strong,.choice-meta,.choice-data span {
  overflow:hidden; text-overflow:ellipsis; white-space:nowrap;
}
.pin-heading strong { flex:1; min-width:0; font-size:16px; font-weight:700; line-height:21px; }
.pin-count { display:inline-flex; align-items:center; gap:4px; flex:none; color:var(--sb-badge-primary-text); font-size:11px; font-weight:650; line-height:18px; }
.chevron { display:inline-block; width:5px; height:5px; border-right:1.5px solid currentcolor; border-bottom:1.5px solid currentcolor; transform:translateY(-1px) rotate(45deg); }
.map-card[aria-expanded="true"] .chevron { transform:translateY(1px) rotate(225deg); }
.pin-meta { padding:0 9px 5px; min-height:17px; color:var(--sb-text-muted); font-size:12px; line-height:17px; }
.pin-facts { display:flex; align-items:center; justify-content:space-between; gap:6px; flex:1; min-height:0; min-width:0; padding:2px 9px; border-top:1px solid var(--sb-primary-border); border-radius:0 0 calc(var(--sb-radius-control) - 1px) calc(var(--sb-radius-control) - 1px); background:var(--band); }
.pin-stock,.pin-price,.pin-action { color:var(--sb-text-muted); font-size:12.5px; font-variant-numeric:tabular-nums; line-height:17px; }
.pin-stock { flex:none; max-width:100%; font-weight:600; }
.pin-stock.available,.choice-stock.available { color:var(--sb-text-primary); }
.pin-price { min-width:0; text-align:right; }
.pin-price.priced { color:var(--sb-text-primary); font-weight:600; }
.pin-action { display:inline-flex; align-items:center; gap:4px; flex:none; white-space:nowrap; color:var(--sb-badge-primary-text); font-weight:600; }
.action-chevron { font:600 16px/15px system-ui,sans-serif; }
.pin-tail { position:absolute; top:calc(100% - 1px); left:calc(var(--tail-left) - 1px); width:18px; height:10px; background:var(--line); clip-path:polygon(0 0,100% 0,var(--tip) 100%); }
.pin-tail::after { content:""; position:absolute; inset:0 1px 2px; background:var(--band); clip-path:polygon(0 0,100% 0,calc(var(--tip) - 1px) 100%); }
.map-card.below .pin-tail { top:auto; bottom:calc(100% - 1px); transform:scaleY(-1); }
.map-card.below .pin-tail::after { background:var(--paper); }
.map-card:hover,.map-card[aria-expanded="true"] { --line:var(--sb-primary-color); box-shadow:var(--sb-shadow-lg); }
.map-card.selected { --line:var(--sb-primary-color); --paper:var(--sb-primary-color); z-index:1; color:var(--sb-on-primary, var(--sb-stage-bg)); }
.map-card.selected .pin-meta,.map-card.selected .pin-count { color:var(--sb-on-primary, var(--sb-stage-bg)); }
.map-card:focus-visible,.nearby-projects button:focus-visible { outline:3px solid var(--sb-primary-color); outline-offset:2px; z-index:2; }
.nearby-projects { position:absolute; z-index:3; display:flex; flex-direction:column; overflow:hidden; border:1px solid var(--sb-border-strong); border-radius:var(--sb-radius-glass-md); background:var(--re-map-paper); box-shadow:var(--sb-shadow-lg); }
.nearby-projects header { display:flex; align-items:center; justify-content:space-between; min-height:38px; padding:2px 4px 2px 12px; border-bottom:1px solid var(--sb-border-color); }
.nearby-projects header strong { font-size:13px; font-weight:650; }
.nearby-projects button { border:0; color:inherit; background:transparent; font:inherit; cursor:pointer; }
.nearby-projects header button { width:36px; height:34px; font-size:21px; line-height:1; border-radius:6px; }
.nearby-list { overflow:auto; overscroll-behavior:contain; }
.nearby-list button { display:flex; align-items:center; justify-content:space-between; gap:10px; width:100%; min-height:60px; padding:7px 11px; text-align:left; }
.nearby-list button+button { border-top:1px solid var(--sb-border-subtle); }
.nearby-list button:hover,.nearby-projects header button:hover,.nearby-list button[aria-current="true"] { background:var(--re-map-hover); }
.nearby-list button:focus-visible { outline-offset:-3px; }
.choice-copy,.choice-data { display:flex; flex-direction:column; min-width:0; }
.choice-copy { flex:1; }
.choice-copy strong { font-size:14px; line-height:21px; font-weight:650; }
.choice-meta,.choice-data span { color:var(--sb-text-muted); font-size:11.5px; line-height:17px; }
.choice-data { flex:0 1 auto; max-width:48%; text-align:right; }
.choice-data .choice-stock { font-weight:650; }
</style>
