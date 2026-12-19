import { getDashboardOverview } from "../repositories/dashboard.repository.ts";

export function getUserDashboard(userId: number) {
  return getDashboardOverview(userId);
}
