import Taro from "@tarojs/taro";
import { getCachedData, setCachedData } from "./warm-cache";

export type CustomerTab = "all" | "mine" | "pool" | "demands";
type Destination = { tab: CustomerTab; customerId?: number };

export function canReadPlatformCustomers(user: { permissions?: string[] } | null | undefined): boolean {
  return Boolean(
    user?.permissions?.some((p) => p === "*" || p === "*:*:*" || p === "crm:customer:query")
  );
}

export function openCrm(destination?: Destination): void {
  const tab = getCachedData<CustomerTab>("CRM_POOL_TAB", "pool");
  setCachedData("CRM_DESTINATION", destination ?? { tab });
  void Taro.switchTab({ url: "/pages/crm/customers" });
}

export function takeCrmDestination(): Destination | null {
  const target = getCachedData<Destination | null>("CRM_DESTINATION", null);
  setCachedData("CRM_DESTINATION", null);
  return target;
}

export function rememberPoolTab(tab: CustomerTab): void {
  if (tab === "pool" || tab === "demands") setCachedData("CRM_POOL_TAB", tab);
}
