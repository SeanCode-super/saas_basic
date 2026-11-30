<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import {
  createReTeamCoaching,
  getReCockpitOrgTree,
  getReCockpitOverview,
  saveReOrgTargets,
  type ReCockpitOverview,
  type ReOrgNodeItem,
  type ReOrgTreeResponse
} from "@/api/modules/real-estate";
import { useAuthStore } from "@/stores/modules/auth";
import { formatExactMoney } from "@/utils/re-money";

const router = useRouter();
const authStore = useAuthStore();

const canAnalytics = computed(() => authStore.hasPermission("biz_real_estate:analytics"));
const canTeam = computed(() => authStore.hasPermission("biz_real_estate:team"));
const canGovernance = computed(() => authStore.hasPermission("biz_real_estate:governance"));

const loading = ref(false);
const orgTree = ref<ReOrgTreeResponse | null>(null);
const selectedDeptId = ref<number | undefined>(undefined);
const periodMonth = ref(new Date().toISOString().slice(0, 7));
const overview = ref<ReCockpitOverview | null>(null);

// 目标拆解弹窗
const targetDialogVisible = ref(false);
const targetSaving = ref(false);
const parentTargetTotal = ref(0);
const targetRows = ref<
  Array<{ deptId: number; deptName: string; signedAmount: number; signedUnits: number; visitTarget: number }>
>([]);

// 陪访辅导弹窗
const coachDialogVisible = ref(false);
const coachForm = reactive({
  ownerUserId: 0,
  userName: "",
  title: "",
  dueDate: new Date(Date.now() + 86400_000).toISOString().slice(0, 10)
});

interface TreeNode extends ReOrgNodeItem {
  children: TreeNode[];
}

const nestedOrgTree = computed<TreeNode[]>(() => {
  const nodes = orgTree.value?.nodes || [];
  const map = new Map<number, TreeNode>();
  for (const n of nodes) map.set(n.id, { ...n, children: [] });
  const roots: TreeNode[] = [];
  for (const node of map.values()) {
    if (node.parentId && map.has(node.parentId)) {
      map.get(node.parentId)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
});

const breadcrumbs = computed(() => {
  const nodes = orgTree.value?.nodes || [];
  const map = new Map<number, ReOrgNodeItem>();
  for (const n of nodes) map.set(n.id, n);
  const trail: ReOrgNodeItem[] = [];
  let cursor = selectedDeptId.value;
  while (cursor && map.has(cursor)) {
    const cur = map.get(cursor)!;
    trail.unshift(cur);
    cursor = cur.parentId && map.has(cur.parentId) ? cur.parentId : undefined;
  }
  return trail;
});

const splitSumAmount = computed(() => targetRows.value.reduce((acc, r) => acc + Number(r.signedAmount || 0), 0));

async function loadTreeAndOverview() {
  loading.value = true;
  try {
    const [tree, ov] = await Promise.all([
      getReCockpitOrgTree(),
      getReCockpitOverview(selectedDeptId.value, periodMonth.value)
    ]);
    orgTree.value = tree;
    overview.value = ov;
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "加载组织指挥台失败");
  } finally {
    loading.value = false;
  }
}

async function drillToDept(deptId?: number) {
  selectedDeptId.value = deptId;
  await loadTreeAndOverview();
}

function openTargetDecompose() {
  if (!overview.value) return;
  const children = overview.value.childNodes || [];
  if (children.length > 0) {
    parentTargetTotal.value = Number(overview.value.kpis.targetSignedAmount || 0);
    targetRows.value = children.map((c) => ({
      deptId: c.deptId,
      deptName: c.deptName,
      signedAmount: Number(c.targetSignedAmount || 0),
      signedUnits: Number(c.targetSignedUnits || 0),
      visitTarget: 0
    }));
  } else if (overview.value.activeDeptId) {
    parentTargetTotal.value = Number(overview.value.kpis.targetSignedAmount || 0);
    targetRows.value = [
      {
        deptId: overview.value.activeDeptId,
        deptName: overview.value.activeDeptName,
        signedAmount: Number(overview.value.kpis.targetSignedAmount || 0),
        signedUnits: Number(overview.value.kpis.targetSignedUnits || 0),
        visitTarget: 0
      }
    ];
  } else {
    ElMessage.warning("当前组织范围暂无可拆解的部门节点");
    return;
  }
  targetDialogVisible.value = true;
}

function splitEvenly() {
  if (!targetRows.value.length || parentTargetTotal.value <= 0) return;
  const avg = Math.round((parentTargetTotal.value / targetRows.value.length) * 100) / 100;
  for (const r of targetRows.value) r.signedAmount = avg;
}

async function submitTargets() {
  targetSaving.value = true;
  try {
    await saveReOrgTargets(
      targetRows.value.map((r) => ({
        deptId: r.deptId,
        parentDeptId: selectedDeptId.value ?? null,
        periodMonth: periodMonth.value,
        signedAmount: Number(r.signedAmount || 0),
        signedUnits: Number(r.signedUnits || 0),
        visitTarget: Number(r.visitTarget || 0)
      }))
    );
    ElMessage.success(`${periodMonth.value} 多级组织目标已下发保存`);
    targetDialogVisible.value = false;
    await loadTreeAndOverview();
  } catch (e: any) {
    ElMessage.error(e?.response?.data?.message || e?.message || "保存目标失败");
  } finally {
    targetSaving.value = false;
  }
}

function openCoach(row: { userId: number; userName: string; quadrantTag: string }) {
  coachForm.ownerUserId = row.userId;
  coachForm.userName = row.userName;
  coachForm.title = row.quadrantTag.includes("陪访")
    ? `安排重点客户陪访与谈单复盘（${row.userName}）`
    : `1对1业绩辅导与客户盘点（${row.userName}）`;
  coachDialogVisible.value = true;
}

async function submitCoach() {
  if (!coachForm.title.trim()) {
    ElMessage.warning("请填写辅导或陪访事项");
    return;
  }
  await createReTeamCoaching({
    ownerUserId: coachForm.ownerUserId,
    title: coachForm.title.trim(),
    dueDate: coachForm.dueDate
  });
  ElMessage.success(`已向 ${coachForm.userName} 下发陪访/辅导任务`);
  coachDialogVisible.value = false;
}

function openFullScreen() {
  window.open("/real-estate-screen", "_blank");
}

function jumpPage(path: string) {
  void router.push(`/apps/real_estate/${path}`);
}

watch(periodMonth, () => {
  void loadTreeAndOverview();
});

onMounted(loadTreeAndOverview);
</script>

<template>
  <section v-loading="loading" class="re-cmd-root">
    <!-- 顶部指挥台操作条 -->
    <div class="re-cmd-header">
      <div>
        <h2>动态组织指挥台 · {{ overview?.activeDeptName || "管辖范围" }}</h2>
        <div class="re-breadcrumbs">
          <el-button v-if="orgTree?.companyWide" link size="small" type="primary" @click="drillToDept(undefined)">全租户</el-button>
          <template v-for="b in breadcrumbs" :key="b.id">
            <span class="re-sep">/</span>
            <el-button link size="small" type="primary" @click="drillToDept(b.id)">{{ b.deptName }}</el-button>
          </template>
        </div>
      </div>
      <div class="re-toolbar">
        <el-date-picker
          v-model="periodMonth"
          type="month"
          value-format="YYYY-MM"
          :clearable="false"
          style="width: 130px"
        />
        <el-button v-if="canTeam" type="primary" @click="openTargetDecompose">拆解下发月度目标</el-button>
        <el-button v-if="canAnalytics" type="success" plain @click="openFullScreen">打开全屏经营大屏 ↗</el-button>
        <el-button v-if="canGovernance" plain @click="jumpPage('settings/access')">角色与四维范围治理</el-button>
        <el-button @click="loadTreeAndOverview">刷新</el-button>
      </div>
    </div>

    <el-row :gutter="14">
      <!-- 左侧：无限层级动态组织树 -->
      <el-col :xs="24" :lg="5">
        <el-card shadow="never" class="re-org-card">
          <template #header>
            <div class="re-card-header">
              <strong>管辖组织架构树</strong>
              <el-tag size="small" type="info">{{ orgTree?.nodes.length || 0 }} 节点</el-tag>
            </div>
          </template>
          <div v-if="orgTree?.companyWide" style="margin-bottom: 8px">
            <el-button
              size="small"
              :type="!selectedDeptId ? 'primary' : 'default'"
              plain
              style="width: 100%"
              @click="drillToDept(undefined)"
            >
              全租户总览
            </el-button>
          </div>
          <el-tree
            v-if="nestedOrgTree.length"
            :data="nestedOrgTree"
            node-key="id"
            default-expand-all
            highlight-current
            :current-node-key="selectedDeptId"
            :props="{ label: 'deptName', children: 'children' }"
            @node-click="(node: TreeNode) => drillToDept(node.id)"
          >
            <template #default="{ data }">
              <span class="re-tree-node">
                <span>{{ data.deptName }}</span>
                <span class="re-muted">{{ data.memberCount }}人</span>
              </span>
            </template>
          </el-tree>
          <el-empty v-else :image-size="48" description="当前账号仅限本人数据范围" />
        </el-card>
      </el-col>

      <!-- 右侧：看（KPI + 漏斗 + 下级PK + 顾问四象限） + 调（待审批/异常直达） -->
      <el-col :xs="24" :lg="19">
        <!-- 待处理管理动作红点条（调） -->
        <el-card v-if="overview" shadow="never" style="margin-bottom: 12px">
          <div class="re-action-strip">
            <strong>待处理管理与干预事项：</strong>
            <el-button size="small" :type="overview.pendingActions.overdueOpportunities > 0 ? 'danger' : 'default'" plain @click="jumpPage('team/pipeline')">
              逾期未跟进 {{ overview.pendingActions.overdueOpportunities }}
            </el-button>
            <el-button size="small" :type="overview.pendingActions.pendingQuotes > 0 ? 'warning' : 'default'" plain @click="jumpPage('contracts/quotes')">
              待批报价折扣 {{ overview.pendingActions.pendingQuotes }}
            </el-button>
            <el-button size="small" :type="overview.pendingActions.pendingCoops > 0 ? 'warning' : 'default'" plain @click="jumpPage('team/cooperation')">
              待确认跨店联卖 {{ overview.pendingActions.pendingCoops }}
            </el-button>
            <el-button size="small" :type="overview.pendingActions.pendingLeaves > 0 ? 'warning' : 'default'" plain @click="jumpPage('oa/leave')">
              待批请假代班 {{ overview.pendingActions.pendingLeaves }}
            </el-button>
            <el-button size="small" :type="overview.pendingActions.pendingOrphans > 0 ? 'warning' : 'default'" plain @click="jumpPage('contracts/claims')">
              无主成交认领 {{ overview.pendingActions.pendingOrphans }}
            </el-button>
            <el-button size="small" :type="overview.pendingActions.openDisputes > 0 ? 'danger' : 'default'" plain @click="jumpPage('commissions/disputes')">
              佣金异议 {{ overview.pendingActions.openDisputes }}
            </el-button>
          </div>
        </el-card>

        <!-- 核心 KPI 指标卡（看） -->
        <el-row v-if="overview" :gutter="10" style="margin-bottom: 12px">
          <el-col :xs="12" :sm="8" :md="4">
            <el-card shadow="never" class="re-kpi-card">
              <div class="re-kpi-label">当月签约 GMV</div>
              <div class="re-kpi-val primary">{{ formatExactMoney(overview.kpis.signedGmv) }}</div>
              <div class="re-muted">签约 {{ overview.kpis.signedOrders }} 套 · 认购 {{ overview.kpis.subscribedOrders }}</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <el-card shadow="never" class="re-kpi-card">
              <div class="re-kpi-label">月度目标达成</div>
              <div class="re-kpi-val" :class="overview.kpis.achievementPct >= 80 ? 'success' : 'warning'">
                {{ overview.kpis.achievementPct }}%
              </div>
              <div class="re-muted">目标 {{ formatExactMoney(overview.kpis.targetSignedAmount) }}</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <el-card shadow="never" class="re-kpi-card">
              <div class="re-kpi-label">自销实收 / 代理费</div>
              <div class="re-kpi-val">{{ formatExactMoney(overview.kpis.cashReceived + overview.kpis.agencyFeeReceived) }}</div>
              <div class="re-muted">代理费 {{ formatExactMoney(overview.kpis.agencyFeeReceived) }}</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <el-card shadow="never" class="re-kpi-card">
              <div class="re-kpi-label">当月带看量</div>
              <div class="re-kpi-val">{{ overview.kpis.periodVisits }}</div>
              <div class="re-muted">活跃客户 {{ overview.kpis.activeOpportunities }}</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <el-card shadow="never" class="re-kpi-card">
              <div class="re-kpi-label">逾期风险客户</div>
              <div class="re-kpi-val danger">{{ overview.kpis.overdueOpportunities }}</div>
              <div class="re-muted">需及时介入督办</div>
            </el-card>
          </el-col>
          <el-col :xs="12" :sm="8" :md="4">
            <el-card shadow="never" class="re-kpi-card">
              <div class="re-kpi-label">计提 / 冲回佣金</div>
              <div class="re-kpi-val">{{ formatExactMoney(overview.kpis.accruedCommission) }}</div>
              <div class="re-muted">冲回 {{ formatExactMoney(overview.kpis.clawbackCommission) }}</div>
            </el-card>
          </el-col>
        </el-row>

        <!-- 动态下级组织横向 PK 榜（有子节点时自动出现，支持点击逐级下钻！） -->
        <el-card v-if="overview?.childNodes?.length" shadow="never" style="margin-bottom: 12px">
          <template #header>
            <div class="re-card-header">
              <strong>下级组织横向 PK 对比（点击任意组织即可继续向下钻取）</strong>
              <el-button v-if="canTeam" size="small" link type="primary" @click="openTargetDecompose">调整各下级月度目标 →</el-button>
            </div>
          </template>
          <el-table :data="overview.childNodes" size="small" border>
            <el-table-column label="下级组织" min-width="150">
              <template #default="{ row }">
                <el-button link type="primary" @click="drillToDept(row.deptId)">
                  {{ row.deptName }}
                  <el-tag v-if="row.childCount > 0" size="small" type="info" style="margin-left: 4px">{{ row.childCount }}子级</el-tag>
                </el-button>
              </template>
            </el-table-column>
            <el-table-column prop="memberCount" label="在编人数" width="85" />
            <el-table-column prop="activeOpportunities" label="活跃客" width="80" />
            <el-table-column label="逾期客" width="80">
              <template #default="{ row }">
                <el-tag v-if="row.overdueOpportunities > 0" type="danger" size="small">{{ row.overdueOpportunities }}</el-tag>
                <span v-else>0</span>
              </template>
            </el-table-column>
            <el-table-column prop="periodVisits" label="当月带看" width="85" />
            <el-table-column prop="signedOrders" label="签约套数" width="85" />
            <el-table-column label="签约 GMV" min-width="130">
              <template #default="{ row }"><strong>{{ formatExactMoney(row.signedGmv) }}</strong></template>
            </el-table-column>
            <el-table-column label="月度目标" min-width="125">
              <template #default="{ row }">{{ formatExactMoney(row.targetSignedAmount) }}</template>
            </el-table-column>
            <el-table-column label="达成率" width="120">
              <template #default="{ row }">
                <el-progress :percentage="Math.min(100, Number(row.achievementPct || 0))" :stroke-width="10" />
              </template>
            </el-table-column>
          </el-table>
        </el-card>

        <!-- 6 阶段转化漏斗条 -->
        <el-card v-if="overview" shadow="never" style="margin-bottom: 12px">
          <template #header><strong>全链路销售转化漏斗（{{ periodMonth }}）</strong></template>
          <div class="re-funnel-row">
            <div v-for="stage in overview.funnel" :key="stage.stageKey" class="re-funnel-box">
              <div class="re-muted">{{ stage.stageLabel }}</div>
              <div class="re-funnel-num">{{ stage.count }}</div>
              <div class="re-funnel-pct">转化 {{ stage.conversionPct }}%</div>
            </div>
          </div>
        </el-card>

        <!-- 团队成员效能与四象限诊断表 -->
        <el-card v-if="overview" shadow="never">
          <template #header>
            <div class="re-card-header">
              <strong>团队成员作战效能与四象限诊断（{{ overview.memberRankings.length }} 人）</strong>
              <span class="re-muted">自动识别需陪访辅导与缺客源员工，点击右侧直接干预</span>
            </div>
          </template>
          <el-table :data="overview.memberRankings" size="small" border>
            <el-table-column prop="userName" label="员工" width="110" />
            <el-table-column prop="deptName" label="所属组织" min-width="120" />
            <el-table-column prop="activeOpportunities" label="活跃客" width="75" />
            <el-table-column label="逾期客" width="75">
              <template #default="{ row }">
                <el-tag v-if="row.overdueOpportunities > 0" type="danger" size="small">{{ row.overdueOpportunities }}</el-tag>
                <span v-else>0</span>
              </template>
            </el-table-column>
            <el-table-column prop="periodVisits" label="当月带看" width="85" />
            <el-table-column prop="signedOrders" label="签约" width="65" />
            <el-table-column label="签约金额" min-width="125">
              <template #default="{ row }">{{ formatExactMoney(row.signedGmv) }}</template>
            </el-table-column>
            <el-table-column label="带看转化" width="85">
              <template #default="{ row }">{{ row.conversionPct }}%</template>
            </el-table-column>
            <el-table-column label="诊断象限" min-width="145">
              <template #default="{ row }">
                <el-tag
                  size="small"
                  :type="row.quadrantTag.includes('明星') ? 'success' : row.quadrantTag.includes('需陪访') ? 'warning' : row.quadrantTag.includes('需派单') ? 'danger' : 'info'"
                >
                  {{ row.quadrantTag }}
                </el-tag>
              </template>
            </el-table-column>
            <el-table-column v-if="canTeam" label="管理干预" width="145" fixed="right">
              <template #default="{ row }">
                <el-button size="small" link type="primary" @click="openCoach(row)">安排陪访/辅导</el-button>
              </template>
            </el-table-column>
          </el-table>
        </el-card>
      </el-col>
    </el-row>

    <!-- 多级目标批量拆解弹窗 -->
    <el-dialog v-model="targetDialogVisible" :title="`拆解下发 ${periodMonth} 组织目标`" width="680px">
      <div class="re-toolbar" style="margin-bottom: 12px; justify-content: space-between">
        <div>
          上级总目标（元）：
          <el-input-number v-model="parentTargetTotal" :min="0" :step="500000" style="width: 170px" />
          <el-button size="small" style="margin-left: 8px" @click="splitEvenly">按子组织均分</el-button>
        </div>
        <el-tag :type="splitSumAmount >= parentTargetTotal ? 'success' : 'warning'">
          当前已拆解合计：{{ formatExactMoney(splitSumAmount) }}
        </el-tag>
      </div>
      <el-table :data="targetRows" size="small" border>
        <el-table-column prop="deptName" label="组织节点" min-width="140" />
        <el-table-column label="签约金额目标（元）" width="180">
          <template #default="{ row }">
            <el-input-number v-model="row.signedAmount" :min="0" :step="100000" size="small" style="width: 155px" />
          </template>
        </el-table-column>
        <el-table-column label="签约套数" width="120">
          <template #default="{ row }">
            <el-input-number v-model="row.signedUnits" :min="0" size="small" style="width: 95px" />
          </template>
        </el-table-column>
        <el-table-column label="带看目标" width="120">
          <template #default="{ row }">
            <el-input-number v-model="row.visitTarget" :min="0" size="small" style="width: 95px" />
          </template>
        </el-table-column>
      </el-table>
      <template #footer>
        <el-button @click="targetDialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="targetSaving" @click="submitTargets">确认下发目标</el-button>
      </template>
    </el-dialog>

    <!-- 安排陪访 / 辅导弹窗 -->
    <el-dialog v-model="coachDialogVisible" :title="`安排陪访 / 辅导 · ${coachForm.userName}`" width="460px">
      <el-form label-position="top" size="small">
        <el-form-item label="辅导 / 陪访内容" required>
          <el-input v-model="coachForm.title" placeholder="如：周六下午陪访陈女士复看17栋1203" />
        </el-form-item>
        <el-form-item label="计划日期" required>
          <el-date-picker v-model="coachForm.dueDate" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="coachDialogVisible = false">取消</el-button>
        <el-button type="primary" @click="submitCoach">下发到员工工作台</el-button>
      </template>
    </el-dialog>
  </section>
</template>

<style scoped>
.re-cmd-header,
.re-card-header,
.re-toolbar,
.re-action-strip {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
}

.re-action-strip {
  justify-content: flex-start;
}

.re-cmd-header {
  margin-bottom: 14px;
}

.re-cmd-header h2 {
  margin: 0 0 4px;
}

.re-breadcrumbs {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
}

.re-sep {
  color: #94a3b8;
}

.re-tree-node {
  display: flex;
  justify-content: space-between;
  width: 100%;
  padding-right: 6px;
  font-size: 13px;
}

.re-kpi-card {
  text-align: left;
}

.re-kpi-label {
  font-size: 12px;
  color: #64748b;
  margin-bottom: 4px;
}

.re-kpi-val {
  font-size: 19px;
  font-weight: 700;
  color: #0f172a;
  margin-bottom: 2px;
}

.re-kpi-val.primary { color: #2563eb; }
.re-kpi-val.success { color: #16a34a; }
.re-kpi-val.warning { color: #d97706; }
.re-kpi-val.danger { color: #dc2626; }

.re-funnel-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
  gap: 10px;
}

.re-funnel-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 8px;
  padding: 10px 12px;
  text-align: center;
}

.re-funnel-num {
  font-size: 22px;
  font-weight: 700;
  color: #1e293b;
  margin: 4px 0;
}

.re-funnel-pct {
  font-size: 12px;
  color: #2563eb;
}

.re-muted {
  color: #64748b;
  font-size: 12px;
}
</style>
