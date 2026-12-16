<script setup lang="ts">
import { computed, onMounted, reactive, ref } from "vue";
import { ElMessage, ElMessageBox } from "element-plus";
import {
  Check,
  Delete,
  Edit,
  OfficeBuilding,
  Plus,
  Refresh,
  Switch
} from "@element-plus/icons-vue";
import BaseCard from "@/components/base/BaseCard.vue";
import {
  applyOrganizationMigration,
  createOrgUnit,
  createOrganization,
  deleteOrgUnit,
  deleteOrganization,
  fetchOrgPositions,
  fetchOrgUnits,
  fetchOrganizations,
  transitionOrgUnit,
  transitionOrganization,
  updateOrgUnit,
  updateOrganization,
  type OrgLifecycleStatus,
  type OrgPositionRow,
  type OrgUnitRow,
  type OrganizationRow
} from "@/api/modules/organization";

interface OrgUnitTreeNode extends OrgUnitRow {
  children: OrgUnitTreeNode[];
  positionCount: number;
}

const loading = ref(false);
const migrating = ref(false);
const submitting = ref(false);
const searchKeyword = ref("");

const organizations = ref<OrganizationRow[]>([]);
const orgUnits = ref<OrgUnitRow[]>([]);
const orgPositions = ref<OrgPositionRow[]>([]);
const selectedOrgPublicId = ref<string>("");

const orgDialogVisible = ref(false);
const orgDialogMode = ref<"create" | "edit">("create");
const orgForm = reactive({
  publicId: "",
  organizationCode: "",
  displayName: "",
  description: "",
  remark: "",
  validFrom: new Date().toISOString(),
  expectedVersion: 0
});

const unitDialogVisible = ref(false);
const unitDialogMode = ref<"create" | "edit">("create");
const unitForm = reactive({
  publicId: "",
  organizationPublicId: "",
  parentUnitPublicId: "",
  unitCode: "",
  displayName: "",
  sortOrder: 10,
  remark: "",
  validFrom: new Date().toISOString(),
  expectedVersion: 0
});

const filteredOrganizations = computed(() => {
  const kw = searchKeyword.value.trim().toLowerCase();
  if (!kw) return organizations.value;
  return organizations.value.filter(
    (item) =>
      item.displayName.toLowerCase().includes(kw) ||
      item.organizationCode.toLowerCase().includes(kw)
  );
});

const selectedOrganization = computed(() =>
  organizations.value.find((item) => item.publicId === selectedOrgPublicId.value) ?? organizations.value[0] ?? null
);

const unitsForSelectedOrg = computed(() => {
  const orgId = selectedOrganization.value?.publicId;
  if (!orgId) return [];
  return orgUnits.value
    .filter((u) => u.organizationPublicId === orgId)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
});

const unitTreeData = computed<OrgUnitTreeNode[]>(() => {
  const posCountMap = new Map<string, number>();
  for (const pos of orgPositions.value) {
    if (pos.orgUnitPublicId) {
      posCountMap.set(pos.orgUnitPublicId, (posCountMap.get(pos.orgUnitPublicId) ?? 0) + 1);
    }
  }
  const nodeMap = new Map<string, OrgUnitTreeNode>();
  for (const unit of unitsForSelectedOrg.value) {
    nodeMap.set(unit.publicId, {
      ...unit,
      positionCount: posCountMap.get(unit.publicId) ?? 0,
      children: []
    });
  }
  const roots: OrgUnitTreeNode[] = [];
  for (const unit of unitsForSelectedOrg.value) {
    const node = nodeMap.get(unit.publicId)!;
    if (unit.parentUnitPublicId && nodeMap.has(unit.parentUnitPublicId)) {
      nodeMap.get(unit.parentUnitPublicId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
});

const unitCountByOrg = computed(() => {
  const map = new Map<string, number>();
  for (const u of orgUnits.value) {
    map.set(u.organizationPublicId, (map.get(u.organizationPublicId) ?? 0) + 1);
  }
  return map;
});

function statusTagType(status: string): "success" | "info" | "warning" | "danger" {
  switch (status) {
    case "ACTIVE":
      return "success";
    case "DRAFT":
      return "warning";
    case "INACTIVE":
      return "info";
    default:
      return "danger";
  }
}

function statusLabel(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "已启用";
    case "DRAFT":
      return "草稿";
    case "INACTIVE":
      return "已停用";
    case "ARCHIVED":
      return "已归档";
    default:
      return status;
  }
}

async function loadAll() {
  loading.value = true;
  try {
    const [orgPage, unitPage, posPage] = await Promise.all([
      fetchOrganizations(1, 200),
      fetchOrgUnits(1, 200),
      fetchOrgPositions(1, 200).catch(() => ({ records: [] as OrgPositionRow[] }))
    ]);
    organizations.value = orgPage.records ?? [];
    orgUnits.value = unitPage.records ?? [];
    orgPositions.value = posPage.records ?? [];
    if (
      !selectedOrgPublicId.value ||
      !organizations.value.some((o) => o.publicId === selectedOrgPublicId.value)
    ) {
      selectedOrgPublicId.value = organizations.value[0]?.publicId ?? "";
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "加载集团法人与标准组织数据失败";
    ElMessage.error(msg);
  } finally {
    loading.value = false;
  }
}

async function handleSyncFromLegacy() {
  migrating.value = true;
  try {
    const summary = await applyOrganizationMigration();
    ElMessage.success(
      `已同步传统部门树至标准组织模型（新增人员绑定 ${summary.userBindingsCreated} 条，双读核验一致 ${summary.dualReadMatches} 条）`
    );
    await loadAll();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "同步标准组织模型失败";
    ElMessage.error(msg);
  } finally {
    migrating.value = false;
  }
}

function openCreateOrg() {
  orgDialogMode.value = "create";
  orgForm.publicId = "";
  orgForm.organizationCode = "";
  orgForm.displayName = "";
  orgForm.description = "";
  orgForm.remark = "";
  orgForm.validFrom = new Date().toISOString();
  orgForm.expectedVersion = 0;
  orgDialogVisible.value = true;
}

function openEditOrg(row: OrganizationRow) {
  orgDialogMode.value = "edit";
  orgForm.publicId = row.publicId;
  orgForm.organizationCode = row.organizationCode;
  orgForm.displayName = row.displayName;
  orgForm.description = row.description ?? "";
  orgForm.remark = row.remark ?? "";
  orgForm.validFrom = row.validFrom || new Date().toISOString();
  orgForm.expectedVersion = row.version;
  orgDialogVisible.value = true;
}

async function submitOrg() {
  if (!orgForm.organizationCode.trim() || !orgForm.displayName.trim()) {
    ElMessage.warning("请填写公司编码与公司名称");
    return;
  }
  submitting.value = true;
  try {
    if (orgDialogMode.value === "create") {
      const created = await createOrganization({
        organizationCode: orgForm.organizationCode.trim(),
        displayName: orgForm.displayName.trim(),
        description: orgForm.description.trim() || undefined,
        remark: orgForm.remark.trim() || undefined,
        validFrom: orgForm.validFrom
      });
      await transitionOrganization(created.publicId, {
        targetStatus: "ACTIVE",
        expectedVersion: created.version
      });
      selectedOrgPublicId.value = created.publicId;
      ElMessage.success("法人主体已创建并启用");
    } else {
      await updateOrganization(orgForm.publicId, {
        organizationCode: orgForm.organizationCode.trim(),
        displayName: orgForm.displayName.trim(),
        description: orgForm.description.trim() || undefined,
        remark: orgForm.remark.trim() || undefined,
        validFrom: orgForm.validFrom,
        expectedVersion: orgForm.expectedVersion
      });
      ElMessage.success("法人主体信息已更新");
    }
    orgDialogVisible.value = false;
    await loadAll();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "保存法人主体失败";
    ElMessage.error(msg);
  } finally {
    submitting.value = false;
  }
}

async function handleToggleOrgStatus(row: OrganizationRow) {
  const nextStatus: OrgLifecycleStatus = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
  try {
    await transitionOrganization(row.publicId, {
      targetStatus: nextStatus,
      expectedVersion: row.version
    });
    ElMessage.success(`已将「${row.displayName}」切换为${statusLabel(nextStatus)}`);
    await loadAll();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "切换状态失败";
    ElMessage.error(msg);
  }
}

async function handleDeleteOrg(row: OrganizationRow) {
  await ElMessageBox.confirm(`确认删除法人主体「${row.displayName}」吗？`, "删除确认", {
    type: "warning"
  });
  await deleteOrganization(row.publicId, row.version);
  ElMessage.success("法人主体已删除");
  await loadAll();
}

function openCreateUnit(parentUnitPublicId = "") {
  if (!selectedOrganization.value) {
    ElMessage.warning("请先选择或新建一家公司主体");
    return;
  }
  unitDialogMode.value = "create";
  unitForm.publicId = "";
  unitForm.organizationPublicId = selectedOrganization.value.publicId;
  unitForm.parentUnitPublicId = parentUnitPublicId;
  unitForm.unitCode = "";
  unitForm.displayName = "";
  unitForm.sortOrder = (unitsForSelectedOrg.value.length + 1) * 10;
  unitForm.remark = "";
  unitForm.validFrom = new Date().toISOString();
  unitForm.expectedVersion = 0;
  unitDialogVisible.value = true;
}

function openEditUnit(row: OrgUnitRow) {
  unitDialogMode.value = "edit";
  unitForm.publicId = row.publicId;
  unitForm.organizationPublicId = row.organizationPublicId;
  unitForm.parentUnitPublicId = row.parentUnitPublicId ?? "";
  unitForm.unitCode = row.unitCode;
  unitForm.displayName = row.displayName;
  unitForm.sortOrder = row.sortOrder ?? 10;
  unitForm.remark = row.remark ?? "";
  unitForm.validFrom = row.validFrom || new Date().toISOString();
  unitForm.expectedVersion = row.version;
  unitDialogVisible.value = true;
}

async function submitUnit() {
  if (!unitForm.unitCode.trim() || !unitForm.displayName.trim()) {
    ElMessage.warning("请填写部门编码与部门名称");
    return;
  }
  submitting.value = true;
  try {
    if (unitDialogMode.value === "create") {
      const created = await createOrgUnit({
        organizationPublicId: unitForm.organizationPublicId,
        parentUnitPublicId: unitForm.parentUnitPublicId || undefined,
        unitCode: unitForm.unitCode.trim(),
        displayName: unitForm.displayName.trim(),
        sortOrder: unitForm.sortOrder,
        remark: unitForm.remark.trim() || undefined,
        validFrom: unitForm.validFrom
      });
      await transitionOrgUnit(created.publicId, {
        targetStatus: "ACTIVE",
        expectedVersion: created.version
      });
      ElMessage.success("组织单元（部门）已创建并启用");
    } else {
      await updateOrgUnit(unitForm.publicId, {
        unitCode: unitForm.unitCode.trim(),
        displayName: unitForm.displayName.trim(),
        sortOrder: unitForm.sortOrder,
        remark: unitForm.remark.trim() || undefined,
        validFrom: unitForm.validFrom,
        expectedVersion: unitForm.expectedVersion
      });
      ElMessage.success("组织单元已更新");
    }
    unitDialogVisible.value = false;
    await loadAll();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "保存组织单元失败";
    ElMessage.error(msg);
  } finally {
    submitting.value = false;
  }
}

async function handleToggleUnitStatus(row: OrgUnitRow) {
  const nextStatus: OrgLifecycleStatus = row.status === "ACTIVE" ? "INACTIVE" : "ACTIVE";
  await transitionOrgUnit(row.publicId, {
    targetStatus: nextStatus,
    expectedVersion: row.version
  });
  ElMessage.success(`部门「${row.displayName}」已${statusLabel(nextStatus)}`);
  await loadAll();
}

async function handleDeleteUnit(row: OrgUnitRow) {
  await ElMessageBox.confirm(`确认删除部门「${row.displayName}」吗？`, "删除确认", {
    type: "warning"
  });
  await deleteOrgUnit(row.publicId, row.version);
  ElMessage.success("部门已删除");
  await loadAll();
}

onMounted(() => {
  void loadAll();
});

defineExpose({
  loadAll,
  openCreateOrg
});
</script>

<template>
  <div class="std-org-workbench" v-loading="loading">
    <div class="std-org-toolbar">
      <div class="std-org-toolbar__info">
        <span class="std-org-pill">双层标准组织架构</span>
        <span class="std-org-desc">
          明确区分 <strong>公司法人主体（org_organization）</strong> 与 <strong>下属部门树（org_unit）</strong>，支持集团多法人独立编制与传统部门树一键同步。
        </span>
      </div>
      <div class="std-org-toolbar__actions">
        <el-button :icon="Refresh" @click="loadAll">刷新</el-button>
        <el-button :icon="Switch" :loading="migrating" @click="handleSyncFromLegacy">
          从部门树一键同步
        </el-button>
        <el-button type="primary" :icon="Plus" @click="openCreateOrg">
          新建公司主体
        </el-button>
      </div>
    </div>

    <div class="std-org-grid">
      <!-- 左侧：法人主体列表 -->
      <BaseCard class="std-org-pane">
        <template #header>
          <div class="pane-header">
            <span class="pane-title">
              <el-icon><OfficeBuilding /></el-icon>
              集团法人 / 公司主体 ({{ organizations.length }})
            </span>
          </div>
        </template>

        <el-input
          v-model="searchKeyword"
          clearable
          size="small"
          placeholder="搜索公司名称或编码..."
          class="pane-search"
        />

        <div v-if="filteredOrganizations.length === 0" class="pane-empty">
          <p>暂无标准法人主体数据</p>
          <small>可点击右上角「从部门树一键同步」自动导入现有部门，或直接「新建公司主体」。</small>
        </div>

        <div v-else class="org-entity-list">
          <div
            v-for="org in filteredOrganizations"
            :key="org.publicId"
            class="org-entity-item"
            :class="{ 'is-active': selectedOrganization?.publicId === org.publicId }"
            @click="selectedOrgPublicId = org.publicId"
          >
            <div class="org-entity-item__head">
              <strong class="org-entity-item__name">{{ org.displayName }}</strong>
              <el-tag size="small" :type="statusTagType(org.status)">
                {{ statusLabel(org.status) }}
              </el-tag>
            </div>
            <div class="org-entity-item__meta">
              <span>编码：{{ org.organizationCode }}</span>
              <span>{{ unitCountByOrg.get(org.publicId) ?? 0 }} 个部门</span>
            </div>
            <div class="org-entity-item__ops" @click.stop>
              <el-button link size="small" type="primary" :icon="Edit" @click="openEditOrg(org)">
                编辑
              </el-button>
              <el-button link size="small" :icon="Check" @click="handleToggleOrgStatus(org)">
                {{ org.status === "ACTIVE" ? "停用" : "启用" }}
              </el-button>
              <el-button
                v-if="org.status !== 'ACTIVE'"
                link
                size="small"
                type="danger"
                :icon="Delete"
                @click="handleDeleteOrg(org)"
              >
                删除
              </el-button>
            </div>
          </div>
        </div>
      </BaseCard>

      <!-- 右侧：所选公司的部门树 -->
      <BaseCard class="std-org-pane">
        <template #header>
          <div class="pane-header">
            <span class="pane-title">
              {{ selectedOrganization ? `「${selectedOrganization.displayName}」下属部门树` : "公司下属部门树" }}
              ({{ unitsForSelectedOrg.length }})
            </span>
            <el-button
              v-if="selectedOrganization"
              size="small"
              type="primary"
              :icon="Plus"
              @click="openCreateUnit('')"
            >
              新建一级部门
            </el-button>
          </div>
        </template>

        <div v-if="!selectedOrganization" class="pane-empty">
          <p>请先在左侧选择一家公司主体</p>
        </div>

        <div v-else-if="unitTreeData.length === 0" class="pane-empty">
          <p>该公司下尚未建立部门</p>
          <el-button type="primary" plain size="small" :icon="Plus" @click="openCreateUnit('')">
            创建首个部门
          </el-button>
        </div>

        <el-table
          v-else
          :data="unitTreeData"
          row-key="publicId"
          default-expand-all
          border
          size="small"
        >
          <el-table-column prop="displayName" label="部门名称" min-width="180" />
          <el-table-column prop="unitCode" label="部门编码" width="140" />
          <el-table-column label="关联岗位" width="90" align="center">
            <template #default="{ row }">{{ row.positionCount }}</template>
          </el-table-column>
          <el-table-column prop="sortOrder" label="排序" width="70" align="center" />
          <el-table-column label="状态" width="90" align="center">
            <template #default="{ row }">
              <el-tag size="small" :type="statusTagType(row.status)">
                {{ statusLabel(row.status) }}
              </el-tag>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="210" fixed="right">
            <template #default="{ row }">
              <el-button link size="small" type="primary" @click="openCreateUnit(row.publicId)">
                加子部门
              </el-button>
              <el-button link size="small" @click="openEditUnit(row)">编辑</el-button>
              <el-button link size="small" @click="handleToggleUnitStatus(row)">
                {{ row.status === "ACTIVE" ? "停用" : "启用" }}
              </el-button>
              <el-button
                v-if="row.status !== 'ACTIVE'"
                link
                size="small"
                type="danger"
                @click="handleDeleteUnit(row)"
              >
                删除
              </el-button>
            </template>
          </el-table-column>
        </el-table>
      </BaseCard>
    </div>

    <!-- 新建/编辑公司主体弹窗 -->
    <el-dialog
      v-model="orgDialogVisible"
      :title="orgDialogMode === 'create' ? '新建公司法人主体' : '编辑公司法人主体'"
      width="480px"
    >
      <el-form label-position="top">
        <el-form-item label="公司编码" required>
          <el-input v-model="orgForm.organizationCode" placeholder="例如：HQ_CORP 或 SH_BRANCH" />
        </el-form-item>
        <el-form-item label="公司全称" required>
          <el-input v-model="orgForm.displayName" placeholder="例如：天枢科技集团有限公司" />
        </el-form-item>
        <el-form-item label="主体简介">
          <el-input v-model="orgForm.description" type="textarea" :rows="2" placeholder="可选：主营业务或法人实体说明" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="orgForm.remark" placeholder="可选备注" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="orgDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitOrg">保存</el-button>
      </template>
    </el-dialog>

    <!-- 新建/编辑部门单元弹窗 -->
    <el-dialog
      v-model="unitDialogVisible"
      :title="unitDialogMode === 'create' ? '新建组织单元（部门）' : '编辑组织单元（部门）'"
      width="480px"
    >
      <el-form label-position="top">
        <el-form-item label="部门编码" required>
          <el-input v-model="unitForm.unitCode" placeholder="例如：RD_CENTER 或 SALES_EAST" />
        </el-form-item>
        <el-form-item label="部门名称" required>
          <el-input v-model="unitForm.displayName" placeholder="例如：研发中心 / 华东销售部" />
        </el-form-item>
        <el-form-item label="排序号">
          <el-input-number v-model="unitForm.sortOrder" :min="0" :max="9999" />
        </el-form-item>
        <el-form-item label="备注">
          <el-input v-model="unitForm.remark" placeholder="可选备注" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="unitDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submitUnit">保存</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped lang="scss">
.std-org-workbench {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.std-org-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 12px 16px;
  background: var(--sb-surface-subtle, #f8fafc);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  border-radius: 12px;
}

.std-org-toolbar__info {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
}

.std-org-pill {
  padding: 3px 10px;
  font-size: 12px;
  font-weight: 600;
  color: #1d4ed8;
  background: #dbeafe;
  border-radius: 999px;
}

.std-org-desc {
  font-size: 13px;
  color: var(--sb-text-secondary, #475569);
}

.std-org-toolbar__actions {
  display: flex;
  gap: 8px;
}

.std-org-grid {
  display: grid;
  grid-template-columns: minmax(280px, 360px) minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}

.pane-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.pane-title {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 600;
}

.pane-search {
  margin-bottom: 10px;
}

.pane-empty {
  padding: 28px 12px;
  font-size: 13px;
  color: var(--sb-text-muted, #64748b);
  text-align: center;

  p {
    margin: 0 0 8px;
    font-weight: 500;
    color: var(--sb-text-primary, #1e293b);
  }
}

.org-entity-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.org-entity-item {
  padding: 10px 12px;
  cursor: pointer;
  background: var(--sb-surface-card, #ffffff);
  border: 1px solid var(--sb-border-subtle, #e2e8f0);
  border-radius: 10px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;

  &:hover {
    border-color: #93c5fd;
  }

  &.is-active {
    background: #eff6ff;
    border-color: #3b82f6;
    box-shadow: 0 4px 12px -6px rgba(37, 99, 235, 0.35);
  }
}

.org-entity-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.org-entity-item__name {
  font-size: 14px;
  color: var(--sb-text-primary, #0f172a);
}

.org-entity-item__meta {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--sb-text-muted, #64748b);
}

.org-entity-item__ops {
  display: flex;
  gap: 4px;
  padding-top: 6px;
  margin-top: 6px;
  border-top: 1px dashed var(--sb-border-subtle, #e2e8f0);
}

@media (max-width: 960px) {
  .std-org-grid {
    grid-template-columns: 1fr;
  }
}
</style>
