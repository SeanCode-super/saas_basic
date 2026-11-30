import { getCachedData, setCachedData } from "./warm-cache";

export type CustomerTab = "all" | "mine" | "pool" | "demands";
type Destination = { tab: CustomerTab; customerId?: number };

export function canReadPlatformCustomers(user: {permissions?:string[]} | undefined) {
  return Boolean(user?.permissions?.some(p => p==="*" || p==="*:*:*" || p==="crm:customer:query"));
}

export function openCrm(destination?: Destination) {
  const tab = getCachedData<CustomerTab>("CRM_POOL_TAB", "pool");
  setCachedData("CRM_DESTINATION", destination ?? { tab });
  uni.switchTab({ url: "/pages/crm/customers" });
}

export function takeCrmDestination() {
  const target = getCachedData<Destination | null>("CRM_DESTINATION", null);
  setCachedData("CRM_DESTINATION", null);
  return target;
}

export function rememberPoolTab(tab: CustomerTab) {
  if (tab === "pool" || tab === "demands") setCachedData("CRM_POOL_TAB", tab);
}
