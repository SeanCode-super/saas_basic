<script setup lang="ts">
import { computed, reactive, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { ElMessage } from "element-plus";
import { listReNotifications, markAllReNotificationsRead, markReNotificationRead } from "@/api/modules/real-estate";
import { useMenuStore } from "@/stores/modules/menu";
import {
  createInboxPager,
  initialInboxState,
  reminderDate,
  reminderDestination,
  type Reminder,
  type ReminderDestination
} from "../../../../shared/real-estate/notifications";

const props = withDefaults(
  defineProps<{
    recordId?: number;
    revision?: number;
    embedded?: boolean;
    pageSize?: number;
  }>(),
  {
    embedded: false,
    pageSize: 5
  }
);

const emit = defineEmits<{ read: []; navigate: [path: string, query?: Record<string, string>] }>();
const menu = useMenuStore();
const router = useRouter();
const paths = computed(
  () =>
    new Set(
      menu.enabledMenus
        .filter((item) => item.visible && item.appCode === "real_estate")
        .map((item) => item.routePath?.replace("/apps/real_estate/", "") || "")
    )
);

const state = reactive(initialInboxState());
const inbox = createInboxPager(state, listReNotifications, markReNotificationRead);
const currentPage = ref(1);

watch(
  () => [props.recordId, props.revision, state.unread],
  () => {
    currentPage.value = 1;
    void inbox.load(props.recordId);
  },
  { immediate: true }
);

const entries = computed(() =>
  state.rows.map((row) => ({ row, destination: reminderDestination(row.target, paths.value, row) }))
);
const unreadCount = computed(() => entries.value.filter((e) => !e.row.readFlag).length);
const effectivePageSize = computed(() => Math.max(1, props.pageSize || (props.embedded ? 4 : 5)));
const totalPages = computed(() => Math.max(1, Math.ceil(entries.value.length / effectivePageSize.value)));

watch(totalPages, (pages) => {
  if (currentPage.value > pages) {
    currentPage.value = pages;
  }
});

const pagedEntries = computed(() => {
  const size = effectivePageSize.value;
  const start = (currentPage.value - 1) * size;
  return entries.value.slice(start, start + size);
});

function shortDate(row: Reminder) {
  const full = reminderDate(row);
  return full.length >= 16 ? full.slice(5, 16) : full;
}

async function open(destination: ReminderDestination) {
  const path =
    "/apps/real_estate/" +
    destination.domain +
    "/" +
    destination.page +
    (destination.recordId ? "/" + destination.recordId : "");
  await router.push({ path, query: destination.query });
  emit("navigate", path, destination.query);
}

async function mark(row: Reminder) {
  if (await inbox.markRead(row, props.recordId)) {
    emit("read");
    window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
    ElMessage.success("已标为已读");
  }
}

async function markAllRead() {
  await markAllReNotificationsRead();
  emit("read");
  window.dispatchEvent(new CustomEvent("re-refresh-reminders"));
  ElMessage.success("全部提醒已标为已读");
  currentPage.value = 1;
  await inbox.load(props.recordId);
}

async function loadMoreHistory() {
  const prevCount = entries.value.length;
  await inbox.load(props.recordId, true);
  if (entries.value.length > prevCount) {
    currentPage.value = Math.floor(prevCount / effectivePageSize.value) + 1;
  }
}
</script>

<template>
  <section class="re-inbox-shell" :class="embedded ? 'is-embedded' : 'is-card base-card'">
    <header v-if="!embedded" class="inbox-head">
      <div class="inbox-title-group">
        <strong class="inbox-heading">{{ recordId ? "提醒详情" : "智能提醒中心" }}</strong>
        <span v-if="!recordId && unreadCount > 0" class="inbox-count-pill">{{ unreadCount }} 未读</span>
      </div>
      <div class="inbox-tools">
        <label v-if="!recordId" class="unread-filter">
          <input v-model="state.unread" type="checkbox" />
          <span>只看未读</span>
        </label>
        <el-button
          v-if="!recordId && unreadCount > 0"
          size="small"
          link
          type="primary"
          @click="markAllRead"
        >
          全部已读
        </el-button>
        <el-button size="small" :disabled="state.busy" @click="inbox.load(recordId)">刷新</el-button>
      </div>
    </header>

    <div v-if="embedded" class="embedded-bar">
      <div class="embedded-title">
        <span>消息提醒记录</span>
        <span v-if="unreadCount > 0" class="inbox-count-pill">{{ unreadCount }} 未读</span>
      </div>
      <label v-if="!recordId" class="unread-filter is-compact">
        <input v-model="state.unread" type="checkbox" />
        <span>只看未读</span>
      </label>
    </div>

    <div class="inbox-body-wrap">
      <el-alert v-if="state.error" :title="state.error" type="error" :closable="false">
        <el-button link type="primary" @click="inbox.load(recordId)">重新读取</el-button>
      </el-alert>

      <div v-else-if="!entries.length" class="inbox-empty" role="status">
        <span>
          {{
            state.busy
              ? "正在读取提醒…"
              : recordId
                ? "找不到这条提醒，或当前账号无权查看。"
                : state.unread
                  ? "暂无未读提醒"
                  : "还没有收到提醒"
          }}
        </span>
      </div>

      <div v-else class="inbox-list">
        <article
          v-for="{ row, destination } in pagedEntries"
          :key="row.id"
          class="inbox-row"
          :class="{ clickable: Boolean(destination), 'is-unread': !row.readFlag }"
          @click="destination && open(destination)"
        >
          <div class="inbox-row-top">
            <div class="inbox-row-heading">
              <span class="state-dot" :class="{ 'is-unread': !row.readFlag }" />
              <strong class="row-title" :class="{ 'is-read': row.readFlag }">{{ row.title }}</strong>
            </div>
            <span v-if="!row.readFlag" class="unread-tag">未读</span>
          </div>

          <p v-if="row.sanitizedBody" class="inbox-body">{{ row.sanitizedBody }}</p>

          <div class="inbox-foot">
            <div class="inbox-meta">
              <time :datetime="row.sentAt || row.createdAt" :title="reminderDate(row)">{{ shortDate(row) }}</time>
              <span v-if="destination && row.target?.reference" class="inbox-ref">
                · {{ row.target.kind === "OPPORTUNITY" ? "客户 " : "" }}{{ row.target.reference }}
              </span>
            </div>
            <div v-if="destination || !row.readFlag" class="inbox-actions" @click.stop>
              <el-button v-if="destination" size="small" link type="primary" @click="open(destination)">
                {{ destination.label }}
              </el-button>
              <el-button
                v-if="!row.readFlag"
                size="small"
                link
                :disabled="state.marking.includes(row.id)"
                @click="mark(row)"
              >
                标为已读
              </el-button>
            </div>
          </div>
        </article>
      </div>

      <div v-if="entries.length > 0 && (totalPages > 1 || state.more)" class="inbox-pager">
        <div class="pager-left">
          <span class="pager-summary">共 {{ entries.length }}{{ state.more ? "+" : "" }} 条</span>
          <el-button
            v-if="state.more && currentPage === totalPages"
            size="small"
            link
            type="primary"
            :loading="state.busy"
            @click="loadMoreHistory"
          >
            加载更早
          </el-button>
        </div>
        <el-pagination
          v-model:current-page="currentPage"
          :page-size="effectivePageSize"
          :total="entries.length"
          size="small"
          background
          layout="prev, pager, next"
          :pager-count="5"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.re-inbox-shell.is-card {
  margin-bottom: 12px;
  overflow: hidden;
}

.re-inbox-shell.is-embedded {
  margin-top: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--el-border-color-lighter, #ebeef5);
}

.inbox-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 18px;
  background: var(--sb-tier2-header-bg, transparent);
  border-bottom: 1px solid var(--sb-border-subtle, var(--el-border-color-lighter, #ebeef5));
}

.inbox-heading {
  font-size: 15px;
  font-weight: 600;
  color: #0f172a;
}

.is-card .inbox-body-wrap {
  padding: 8px 14px 12px;
}

.inbox-title-group,
.embedded-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.embedded-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 2px 4px 6px;
}

.embedded-title {
  font-size: 12px;
  font-weight: 600;
  color: #64748b;
}

.inbox-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 1px 7px;
  border-radius: 99px;
  font-size: 11px;
  font-weight: 600;
  background: #eff6ff;
  color: #2563eb;
}

.inbox-tools {
  display: inline-flex;
  align-items: center;
  gap: 10px;
}

.unread-filter {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 13px;
  color: #475569;
  cursor: pointer;
  user-select: none;
}

.unread-filter.is-compact {
  font-size: 12px;
}

.unread-filter input {
  width: 14px;
  height: 14px;
  accent-color: var(--el-color-primary);
  cursor: pointer;
}

.inbox-list {
  display: flex;
  flex-direction: column;
}

.inbox-row {
  padding: 9px 8px;
  border-bottom: 1px solid #f1f5f9;
  border-radius: 6px;
  transition: background-color 0.15s ease;
}

.inbox-row:last-child {
  border-bottom: 0;
}

.inbox-row.clickable {
  cursor: pointer;
}

.inbox-row.clickable:hover {
  background: #f8fafc;
}

.inbox-row-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.inbox-row-heading {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.state-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  flex-shrink: 0;
  background: #cbd5e1;
}

.state-dot.is-unread {
  background: #2563eb;
}

.row-title {
  font-size: 13.5px;
  font-weight: 600;
  color: #0f172a;
  line-height: 1.4;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-title.is-read {
  font-weight: 500;
  color: #475569;
}

.unread-tag {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 500;
  color: #2563eb;
  background: #eff6ff;
  padding: 1px 6px;
  border-radius: 4px;
}

.inbox-body {
  margin: 4px 0 0 13px;
  font-size: 12.5px;
  color: #64748b;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.inbox-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 5px 0 0 13px;
  flex-wrap: wrap;
}

.inbox-meta {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: #94a3b8;
  min-width: 0;
}

.inbox-ref {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 150px;
}

.inbox-actions {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}

.inbox-actions .el-button {
  margin-left: 0;
  padding: 0 2px;
  height: auto;
  font-size: 12px;
}

.inbox-empty {
  padding: 28px 12px;
  text-align: center;
  font-size: 13px;
  color: #94a3b8;
}

.is-embedded .inbox-empty {
  padding: 14px 8px;
  font-size: 12px;
}

.inbox-pager {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  padding-top: 10px;
  border-top: 1px solid #f1f5f9;
  flex-wrap: wrap;
}

.pager-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.pager-summary {
  font-size: 12px;
  color: #94a3b8;
}
</style>
