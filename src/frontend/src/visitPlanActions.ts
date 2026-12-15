import type { PlanVisitItem } from "./api";

export function groupPlanActions(actions: readonly PlanVisitItem[] = []) {
  const plans = new Map<number, { name: string; actions: PlanVisitItem[] }>();
  for (const action of actions) {
    const existing = plans.get(action.planId);
    if (existing) existing.actions.push(action);
    else plans.set(action.planId, { name: action.planName, actions: [action] });
  }
  return plans;
}
