export const homeActions = {
  FOLLOW: ["visits", "followups", "记跟进"],
  OVERDUE: ["team", "pipeline", "查看逾期跟进"],
  VISIT: ["visits", "schedule", "确认到访"],
  ASSIGN: ["work", "today", "接受交接"],
  COACH: ["team", "coaching", "查看陪访安排"],
  PAYMENT: ["funds", "accounts", "核对到款"],
  COMMISSION: ["commissions", "payments", "复核佣金"]
} as const;
export interface HomeTask { kind: keyof typeof homeActions; recordId: number; reference: string; dueAt?: string }
export function visibleHomeTasks(tasks: HomeTask[], paths: Set<string>) {
  return tasks.filter(task => {
    const action = homeActions[task.kind];
    return action && paths.has(action[0]+"/"+action[1]);
  });
}
