import { localDay } from "@/utils/re-local-date";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import {
  listReOpportunities,
  listReProjects,
  listReTeamUsers,
  type ReOpportunitySummary,
  type ReProjectRow,
  type ReTeamUser
} from "@/api/modules/real-estate";

export type RePendingIntent =
  | { type: "SCHEDULE_VISIT"; opportunityId: number; projectCode?: string; unitLabel?: string }
  | { type: "CREATE_QUOTE"; opportunityId: number; projectId?: number; unitId?: number }
  | { type: "RECORD_RECEIPT"; orderId: number; projectId?: number }
  | { type: "CREATE_TICKET"; orderId: number; projectId?: number }
  | { type: "CREATE_REFERRAL"; salutation?: string; mobile?: string }
  | null;

export const useRealEstateStore = defineStore("realEstate", () => {
  const opportunities = ref<ReOpportunitySummary[]>([]);
  const projects = ref<ReProjectRow[]>([]);
  const teamUsers = ref<ReTeamUser[]>([]);

  const selectedProjectId = ref<number | undefined>(undefined);
  const selectedOpportunityId = ref<number | undefined>(undefined);
  const selectedOrderId = ref<number | undefined>(undefined);
  const pendingIntent = ref<RePendingIntent>(null);

  const selectedProject = computed(
    () => projects.value.find((p) => p.id === selectedProjectId.value) || null
  );
  const selectedOpportunity = computed(
    () => opportunities.value.find((o) => o.id === selectedOpportunityId.value) || null
  );

  const oppFilter = ref({
    subView: "list" as "list" | "pool",
    keyword: "",
    stage: "",
    scrollTop: 0
  });

  const workbenchFilter = ref({
    viewScope: "MY" as "MY" | "TEAM",
    calendarMode: "DAY" as "DAY" | "WEEK",
    activeDate: localDay()
  });

  const projectFilter = ref({
    keyword: "",
    viewMode: "LIST" as "LIST" | "WORKSPACE",
    unitViewMode: "MATRIX" as "MATRIX" | "TABLE",
    subView: "units" as "units" | "layers" | "model3d" | "map"
  });

  function consumeIntent<T extends NonNullable<RePendingIntent>["type"]>(
    type: T
  ): Extract<NonNullable<RePendingIntent>, { type: T }> | null {
    if (pendingIntent.value && pendingIntent.value.type === type) {
      const matched = pendingIntent.value as Extract<NonNullable<RePendingIntent>, { type: T }>;
      pendingIntent.value = null;
      return matched;
    }
    return null;
  }

  async function ensureOpportunities(force = false) {
    if (!force && opportunities.value.length > 0) return opportunities.value;
    opportunities.value = await listReOpportunities({ page: 1, size: 100 });
    return opportunities.value;
  }

  async function ensureProjects(force = false) {
    if (!force && projects.value.length > 0) return projects.value;
    projects.value = await listReProjects(true);
    return projects.value;
  }

  async function ensureTeamUsers(force = false) {
    if (!force && teamUsers.value.length > 0) return teamUsers.value;
    teamUsers.value = await listReTeamUsers();
    return teamUsers.value;
  }

  return {
    opportunities,
    projects,
    teamUsers,
    selectedProjectId,
    selectedOpportunityId,
    selectedOrderId,
    pendingIntent,
    selectedProject,
    selectedOpportunity,
    oppFilter,
    workbenchFilter,
    projectFilter,
    consumeIntent,
    ensureOpportunities,
    ensureProjects,
    ensureTeamUsers
  };
});
