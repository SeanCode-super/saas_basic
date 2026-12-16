<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { ElMessage } from "element-plus";
import { Delete, MagicStick, Plus, Refresh } from "@element-plus/icons-vue";
import { upsertReProjectUnits } from "@/api/modules/real-estate";

interface FloorUnitTemplate {
  suffix: string;
  layoutText: string;
  areaSqm: number;
  baseTotalPrice: number;
  floorStepPrice: number;
  orientation: string;
}

interface EditableBatchUnit {
  buildingCode: string;
  unitNo: string;
  floorNo: number;
  roomNo: string;
  layoutText: string;
  areaSqm: number;
  totalPrice: number;
  filedPrice?: number;
  unitStatus: string;
  productType: string;
  orientation: string;
  phaseCode?: string;
  batchCode?: string;
}

const props = defineProps<{
  modelValue: boolean;
  projectId: number;
  projectName: string;
  buildings: string[];
  defaultBuilding?: string;
}>();

const emit = defineEmits<{
  (e: "update:modelValue", v: boolean): void;
  (e: "generated"): void;
}>();

const visible = computed({
  get: () => props.modelValue,
  set: (v: boolean) => emit("update:modelValue", v)
});

const saving = ref(false);
const showPastePrices = ref(false);
const pastePricesText = ref("");
const filterFloor = ref<number | undefined>(undefined);

const form = reactive({
  buildingCode: props.defaultBuilding || props.buildings[0] || "1栋",
  unitNo: "1",
  startFloor: 1,
  endFloor: 30,
  skipFloorsText: "",
  unitStatus: "AVAILABLE",
  productType: "RESIDENTIAL",
  phaseCode: "",
  batchCode: ""
});

const templates = ref<FloorUnitTemplate[]>([
  { suffix: "01", layoutText: "两室两厅一卫", areaSqm: 89, baseTotalPrice: 880000, floorStepPrice: 5000, orientation: "朝南" },
  { suffix: "02", layoutText: "三室两厅两卫", areaSqm: 115, baseTotalPrice: 1150000, floorStepPrice: 6000, orientation: "南北通透" },
  { suffix: "03", layoutText: "四室两厅两卫", areaSqm: 138, baseTotalPrice: 1420000, floorStepPrice: 8000, orientation: "南北通透" }
]);

const editableUnits = ref<EditableBatchUnit[]>([]);

function addTemplate() {
  const nextNum = String(templates.value.length + 1).padStart(2, "0");
  templates.value.push({
    suffix: nextNum,
    layoutText: "三室两厅两卫",
    areaSqm: 110,
    baseTotalPrice: 1100000,
    floorStepPrice: 5000,
    orientation: "南北通透"
  });
}

function removeTemplate(index: number) {
  if (templates.value.length <= 1) {
    ElMessage.warning("至少保留 1 个标准层户型模板");
    return;
  }
  templates.value.splice(index, 1);
}

function buildUnitsFromTemplate() {
  const bld = form.buildingCode.trim();
  const unitNo = form.unitNo.trim() || "1";
  const start = Math.max(1, Math.min(200, Number(form.startFloor) || 1));
  const end = Math.max(start, Math.min(200, Number(form.endFloor) || start));
  const skipSet = new Set<number>();
  form.skipFloorsText
    .split(/[,，\s]+/)
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0)
    .forEach((n) => skipSet.add(n));

  if (!bld) {
    ElMessage.warning("请先填写楼栋编号");
    return;
  }

  // 保留用户已手工微调过的价格（按房号匹配）
  const prevPriceMap = new Map(editableUnits.value.map((u) => [u.roomNo, { totalPrice: u.totalPrice, filedPrice: u.filedPrice }]));
  const out: EditableBatchUnit[] = [];
  for (let floor = start; floor <= end; floor++) {
    if (skipSet.has(floor)) continue;
    for (const tpl of templates.value) {
      const suffix = tpl.suffix.trim();
      if (!suffix) continue;
      const roomNo = `${floor}${suffix}`;
      const prev = prevPriceMap.get(roomNo);
      const calcPrice = Math.max(1, Math.round((Number(tpl.baseTotalPrice) || 0) + (floor - start) * (Number(tpl.floorStepPrice) || 0)));
      out.push({
        buildingCode: bld,
        unitNo,
        floorNo: floor,
        roomNo,
        layoutText: tpl.layoutText.trim() || "标准户型",
        areaSqm: Math.max(1, Number(tpl.areaSqm) || 90),
        totalPrice: prev ? prev.totalPrice : calcPrice,
        filedPrice: prev?.filedPrice,
        unitStatus: form.unitStatus,
        productType: form.productType,
        orientation: tpl.orientation.trim() || "南北通透",
        phaseCode: form.phaseCode.trim() || undefined,
        batchCode: form.batchCode.trim() || undefined
      });
    }
  }
  if (out.length > 500) {
    ElMessage.warning("单次生成上限 500 套，已截断前 500 套，建议分单元生成");
    editableUnits.value = out.slice(0, 500);
  } else {
    editableUnits.value = out;
  }
  filterFloor.value = undefined;
}

function resetPricesByTemplate() {
  editableUnits.value = [];
  buildUnitsFromTemplate();
  ElMessage.success("已按标准层模板与楼层差价重算全部房源价格");
}

function applyPastedPrices() {
  const lines = pastePricesText.value
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) {
    ElMessage.warning("请粘贴价格数据");
    return;
  }
  const byRoom = new Map(editableUnits.value.map((u) => [u.roomNo, u]));
  let matched = 0;

  // 支持两种格式：1) "房号\t总价[\t备案价]" 按房号精确匹配；2) 纯数字单列按行顺序填充
  const hasRoomKey = lines.some((l) => /[\t,，\s]+/.test(l));
  if (hasRoomKey) {
    for (const line of lines) {
      const cols = line.split(/[\t,，\s]+/).filter(Boolean);
      if (cols.length < 2) continue;
      const roomKey = cols[0].replace(/[^\dA-Za-z]/g, "");
      const price = Number(cols[1].replace(/[,¥￥]/g, ""));
      const filed = cols[2] ? Number(cols[2].replace(/[,¥￥]/g, "")) : undefined;
      const target = byRoom.get(roomKey);
      if (target && Number.isFinite(price) && price > 0) {
        target.totalPrice = Math.round(price);
        if (filed && Number.isFinite(filed) && filed > 0) {
          target.filedPrice = Math.round(filed);
        }
        matched++;
      }
    }
  } else {
    for (let i = 0; i < Math.min(lines.length, editableUnits.value.length); i++) {
      const price = Number(lines[i].replace(/[,¥￥]/g, ""));
      if (Number.isFinite(price) && price > 0) {
        editableUnits.value[i].totalPrice = Math.round(price);
        matched++;
      }
    }
  }

  if (matched > 0) {
    ElMessage.success(`已成功匹配并写入 ${matched} 套房源的一房一价`);
    showPastePrices.value = false;
    pastePricesText.value = "";
  } else {
    ElMessage.warning("未匹配到有效房号或价格，请检查格式（如：101  885000）");
  }
}

function removeEditableUnit(roomNo: string) {
  editableUnits.value = editableUnits.value.filter((u) => u.roomNo !== roomNo);
}

const displayedUnits = computed(() => {
  if (filterFloor.value == null) return editableUnits.value;
  return editableUnits.value.filter((u) => u.floorNo === filterFloor.value);
});

const floorOptions = computed(() => Array.from(new Set(editableUnits.value.map((u) => u.floorNo))).sort((a, b) => a - b));

watch(
  () => props.modelValue,
  (open) => {
    if (open) {
      if (props.defaultBuilding) form.buildingCode = props.defaultBuilding;
      editableUnits.value = [];
      buildUnitsFromTemplate();
    }
  }
);

async function submitBatch() {
  if (!editableUnits.value.length) {
    ElMessage.warning("请先生成一房一价房源列表");
    return;
  }
  if (editableUnits.value.some((u) => !(Number(u.totalPrice) > 0))) {
    ElMessage.warning("存在总价为空或小于等于 0 的房源，请核对一房一价表");
    return;
  }
  saving.value = true;
  try {
    await upsertReProjectUnits(props.projectId, {
      previewOnly: false,
      units: editableUnits.value.map((u) => ({
        buildingCode: u.buildingCode,
        unitNo: u.unitNo,
        floorNo: u.floorNo,
        roomNo: u.roomNo,
        layoutText: u.layoutText,
        areaSqm: u.areaSqm,
        totalPrice: Number(u.totalPrice),
        filedPrice: u.filedPrice && Number(u.filedPrice) > 0 ? Number(u.filedPrice) : undefined,
        unitStatus: u.unitStatus,
        productType: u.productType,
        orientation: u.orientation,
        phaseCode: u.phaseCode,
        batchCode: u.batchCode
      }))
    });
    ElMessage.success(`已按一房一价批量入库 ${editableUnits.value.length} 套房源`);
    emit("generated");
    visible.value = false;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "整栋批量入库失败");
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <el-dialog v-model="visible" width="1060px" top="4vh" destroy-on-close>
    <template #header>
      <div class="batch-head">
        <el-icon style="color: #2563eb"><MagicStick /></el-icon>
        <span>整栋批量生成房号（标准层模板 + 一房一价逐套核价）· {{ projectName }}</span>
      </div>
    </template>

    <!-- 1. 楼栋与楼层范围 -->
    <section class="batch-card">
      <div class="batch-card__head">
        <h4>1. 楼栋与楼层范围</h4>
        <el-button size="small" type="primary" :icon="Refresh" @click="buildUnitsFromTemplate">更新下方房号列表</el-button>
      </div>
      <el-row :gutter="10">
        <el-col :sm="5"><label class="batch-field"><span>楼栋编号 *</span><el-input v-model="form.buildingCode" placeholder="如 24栋" size="small" /></label></el-col>
        <el-col :sm="3"><label class="batch-field"><span>单元号</span><el-input v-model="form.unitNo" placeholder="1" size="small" /></label></el-col>
        <el-col :sm="3"><label class="batch-field"><span>起始层</span><el-input-number v-model="form.startFloor" :min="1" :max="200" :controls="false" size="small" style="width: 100%" /></label></el-col>
        <el-col :sm="3"><label class="batch-field"><span>结束层</span><el-input-number v-model="form.endFloor" :min="1" :max="200" :controls="false" size="small" style="width: 100%" /></label></el-col>
        <el-col :sm="5"><label class="batch-field"><span>跳过楼层（可选）</span><el-input v-model="form.skipFloorsText" placeholder="如 4,14,18" size="small" /></label></el-col>
        <el-col :sm="5">
          <label class="batch-field">
            <span>初始房态</span>
            <el-select v-model="form.unitStatus" size="small" style="width: 100%">
              <el-option value="AVAILABLE" label="可售" />
              <el-option value="OFF_SHELF" label="暂不销售" />
            </el-select>
          </label>
        </el-col>
      </el-row>
    </section>

    <!-- 2. 标准层每户户型模板 -->
    <section class="batch-card" style="margin-top: 10px">
      <div class="batch-card__head">
        <h4>2. 标准层每户户型与基准价模板（一键铺底后，下方支持一房一价逐套修改）</h4>
        <div class="batch-ops">
          <el-button size="small" plain @click="resetPricesByTemplate">按模板重算全部价格</el-button>
          <el-button size="small" type="primary" plain :icon="Plus" @click="addTemplate">增加一户</el-button>
        </div>
      </div>
      <el-table :data="templates" size="small" border>
        <el-table-column label="户号后缀" width="82"><template #default="{ row }"><el-input v-model="row.suffix" size="small" /></template></el-table-column>
        <el-table-column label="户型" min-width="130"><template #default="{ row }"><el-input v-model="row.layoutText" size="small" /></template></el-table-column>
        <el-table-column label="建面(㎡)" width="105"><template #default="{ row }"><el-input-number v-model="row.areaSqm" :min="1" :precision="2" :controls="false" size="small" style="width: 100%" /></template></el-table-column>
        <el-table-column label="起始层基准总价(元)" width="140"><template #default="{ row }"><el-input-number v-model="row.baseTotalPrice" :min="1" :precision="0" :controls="false" size="small" style="width: 100%" /></template></el-table-column>
        <el-table-column label="楼层差价(元/层)" width="130"><template #default="{ row }"><el-input-number v-model="row.floorStepPrice" :precision="0" :controls="false" size="small" style="width: 100%" /></template></el-table-column>
        <el-table-column label="朝向" width="105"><template #default="{ row }"><el-input v-model="row.orientation" size="small" /></template></el-table-column>
        <el-table-column label="删" width="52" align="center"><template #default="{ $index }"><el-button link type="danger" :icon="Delete" @click="removeTemplate($index)" /></template></el-table-column>
      </el-table>
    </section>

    <!-- 3. 一房一价逐套核价明细表 -->
    <section class="batch-card" style="margin-top: 10px">
      <div class="batch-card__head">
        <h4>3. 一房一价逐套核价表（共 <strong style="color: #2563eb">{{ editableUnits.length }}</strong> 套 · 每套总价/备案价/面积均可单独修改）</h4>
        <div class="batch-ops">
          <el-select v-model="filterFloor" clearable placeholder="按楼层筛选" size="small" style="width: 115px">
            <el-option v-for="fl in floorOptions" :key="fl" :label="`${fl} 层`" :value="fl" />
          </el-select>
          <el-button size="small" type="success" plain @click="showPastePrices = !showPastePrices">
            从 Excel 粘贴一房一价
          </el-button>
        </div>
      </div>

      <!-- 快捷粘贴 Excel 一房一价区 -->
      <div v-if="showPastePrices" class="batch-paste-box">
        <p>直接从 Excel 复制两列「<code>房号  在售总价</code>」（或三列「<code>房号  在售总价  备案价</code>」），也可仅复制单列总价按顺序覆盖：</p>
        <el-input
          v-model="pastePricesText"
          type="textarea"
          :rows="4"
          placeholder="示例：
101	865000	890000
102	1120000	1160000
201	882000	910000"
        />
        <div class="batch-paste-ops">
          <el-button size="small" @click="showPastePrices = false">取消</el-button>
          <el-button size="small" type="primary" @click="applyPastedPrices">一键匹配填入价格</el-button>
        </div>
      </div>

      <el-table :data="displayedUnits" size="small" border max-height="260">
        <el-table-column prop="floorNo" label="层" width="54" align="center" />
        <el-table-column prop="roomNo" label="房号" width="78" />
        <el-table-column label="户型" min-width="115">
          <template #default="{ row }"><el-input v-model="row.layoutText" size="small" /></template>
        </el-table-column>
        <el-table-column label="建面(㎡)" width="96">
          <template #default="{ row }"><el-input-number v-model="row.areaSqm" :min="1" :precision="2" :controls="false" size="small" style="width: 100%" /></template>
        </el-table-column>
        <el-table-column label="一房一价·在售总价(元)" width="155">
          <template #default="{ row }"><el-input-number v-model="row.totalPrice" :min="1" :precision="0" :controls="false" size="small" style="width: 100%" /></template>
        </el-table-column>
        <el-table-column label="折合单价" width="96" align="right">
          <template #default="{ row }">
            <span class="batch-unit-price">¥{{ row.areaSqm > 0 ? Math.round(row.totalPrice / row.areaSqm) : 0 }}/㎡</span>
          </template>
        </el-table-column>
        <el-table-column label="备案价(元，可选)" width="140">
          <template #default="{ row }"><el-input-number v-model="row.filedPrice" :min="1" :precision="0" :controls="false" placeholder="可选" size="small" style="width: 100%" /></template>
        </el-table-column>
        <el-table-column label="房态" width="96">
          <template #default="{ row }">
            <el-select v-model="row.unitStatus" size="small">
              <el-option value="AVAILABLE" label="可售" />
              <el-option value="OFF_SHELF" label="暂不售" />
            </el-select>
          </template>
        </el-table-column>
        <el-table-column label="删" width="50" align="center">
          <template #default="{ row }"><el-button link type="danger" :icon="Delete" @click="removeEditableUnit(row.roomNo)" /></template>
        </el-table-column>
      </el-table>
    </section>

    <template #footer>
      <el-button :disabled="saving" @click="visible = false">取消</el-button>
      <el-button type="primary" :loading="saving" :disabled="!editableUnits.length" @click="submitBatch">
        按一房一价一键入库（{{ editableUnits.length }} 套）
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.batch-head {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 16px;
  font-weight: 700;
}

.batch-card {
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
}

.batch-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 8px;
}

.batch-card__head h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 700;
}

.batch-ops {
  display: flex;
  align-items: center;
  gap: 8px;
}

.batch-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: var(--el-text-color-regular);
}

.batch-paste-box {
  margin-bottom: 10px;
  padding: 10px 12px;
  border-radius: 8px;
  background: #ffffff;
  border: 1px dashed #93c5fd;
}

.batch-paste-box p {
  margin: 0 0 6px;
  font-size: 12px;
  color: #475569;
}

.batch-paste-ops {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 8px;
}

.batch-unit-price {
  font-size: 12px;
  font-weight: 600;
  color: #1d4ed8;
  font-variant-numeric: tabular-nums;
}
</style>
