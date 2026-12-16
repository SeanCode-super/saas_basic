import catalog from "../../../server/saas-basics-module-real-estate/src/main/resources/real-estate-navigation.json";
import { request } from "./request";
export const reDomains=catalog.domains;
export type ReMenu = {menuCode?:string; routePath?:string; visible:boolean; status:string};
export function hasReAction(action:string) {
  try {
    const raw=uni.getStorageSync("sb_current_user"),user=typeof raw==="string"?JSON.parse(raw):raw;
    return Array.isArray(user?.permissions) && user.permissions.some((p:string)=>p==="*" || p==="*:*:*" || p==="biz_real_estate:"+action);
  } catch {return false;}
}
export function accessiblePages(menus:ReMenu[]){
  const paths=new Set(menus.filter(m=>m.visible && m.status==="ENABLED").map(m=>m.routePath));
  return reDomains.map(d=>({...d,pages:d.pages.filter(p=>paths.has("/apps/real_estate/"+d.key+"/"+p.key))})).filter(d=>d.pages.length);
}
export type WorkspaceRole = {id:number; name:string; department?:string; menus:string[]};
export function currentReUser() {
  const raw=uni.getStorageSync("sb_current_user");
  try { return typeof raw==="string" ? JSON.parse(raw) : raw; } catch {return undefined;}
}
function roleKey(){const u=currentReUser();return "re-view-role:"+u?.tenantId+":"+u?.userId;}
export const getReRoleId=()=>Number(uni.getStorageSync(roleKey())) || 0;
export function estateViewScope() {
  const user = currentReUser();
  return JSON.stringify([uni.getStorageSync("sb_login_epoch"), user?.tenantId, user?.userId ?? user?.id, getReRoleId(),
    [...(user?.roleIds || [])].sort(), [...(user?.permissions || [])].sort(), [...(user?.featureFlags || [])].sort()]);
}
export function setReRoleId(id:number){
  if (id === getReRoleId()) return;
  uni.setStorageSync(roleKey(),id);uni.$emit("re-workspace-role-change");
}
export function estateAccessDenied(error: any) {
  return error?.statusCode === 401 || error?.statusCode === 403 ||
    ["AUTH_FORBIDDEN","AUTH_UNAUTHORIZED","TENANT_FEATURE_NOT_SUBSCRIBED","TENANT_APP_VERSION_UNAVAILABLE"].includes(error?.code);
}
async function readNavigation(scope:string, currentMenus?: ReMenu[]) {
  const [menus,roles]=await Promise.all([
    currentMenus ?? request<ReMenu[]>({url:"/api/iam/menus/current",silent:true}),
    request<WorkspaceRole[]>({url:"/api/auth/workspace-roles",params:{appCode:"real_estate"},silent:true})
  ]);
  if(scope !== estateViewScope()) throw new Error("岗位已变更");
  const active=roles.find(r=>r.id===getReRoleId());
  if(!active && getReRoleId())setReRoleId(0);
  const allowed=active?new Set(active.menus):null;
  return {groups:accessiblePages(allowed?menus.filter(m=>m.menuCode && allowed.has(m.menuCode)):menus),roles,active};
}
const navigationRequests = new Map<string, ReturnType<typeof readNavigation>>();
export function workspaceNavigation(currentMenus?: ReMenu[]) {
  const scope = estateViewScope();
  const running = navigationRequests.get(scope);
  if (running) return running;
  const next = readNavigation(scope, currentMenus).finally(() => navigationRequests.delete(scope));
  navigationRequests.set(scope, next);
  return next;
}
export async function loadReDirectory(){return (await workspaceNavigation()).groups;}
export function mobileWorkUrl(domain:string,page:string,id?:string|number){
  if(domain==="projects" && page==="map")return mobileWorkUrl("projects","list")+(Number.isSafeInteger(Number(id)) && Number(id)>0?"&mapFocus="+Number(id)+"&mapTab=nearby":"");
  const link=domain+"/"+page;
  const native: Record<string,[string,string?]>={
    "work/today":["workbench","today"],"work/calendar":["workbench","today"],"work/tasks":["workbench","today"],
    "customers/families":["opportunities"],"customers/opportunities":["opportunities"],"customers/pool":["workbench","pool"],"customers/dispatch":["dispatch"],
    "visits/schedule":["workbench","today"],"oa/leave":["workbench","leave"],
    "projects/list":["projects"],"projects/inventory":["projects"],"projects/materials":["projects"],"projects/checks":["projects"],"projects/pricing":["projects"],
    "matching/recommendations":["projects"],"matching/shares":["projects"],
    "funds/expenses":["finance","expenses"],"contracts/orders":["trade","orders"],"contracts/buyers":["trade","orders"],"contracts/quotes":["trade","quotes"],"contracts/claims":["trade","orphan"],
    "onsite/holds":["trade","holds"],"commissions/mine":["finance","ledgers"],"commissions/disputes":["finance","disputes"],
    "team/roster":["team"],"team/pipeline":["team","opportunities"],"team/coaching":["team"],"analytics/targets":["team"],"analytics/rankings":["team"]
  };
  const target=native[link];
  return "/pages/real-estate/"+(target?.[0] || "queue")+"?domain="+encodeURIComponent(domain)+"&page="+encodeURIComponent(page)
    +(target?.[1]?"&tab="+target[1]:"")+(id?"&recordId="+encodeURIComponent(id):"");
}
