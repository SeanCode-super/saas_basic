import { http } from "@saas-basics/core-sdk/http";
import type { ApiResponse } from "@saas-basics/core-sdk/types";
export interface UnitReview {id:number;unitLabel:string;project:string;samples:number;changed:number;unknownReasons:number;priceReasons:number;layoutReasons:number;surroundingsReasons:number}
export interface SalesReport {timezone:string;due:number;fulfilled:number;cancelled:number;walkIns:number;attendancePercent:number|null;signed:number;rescinded:number;netSigned:number;units:UnitReview[]}
export interface PriceReview {id:number;unitLabel:string;oldTotal:number;totalPrice:number;status:string;note:string}
export interface PolicyRow {id:number;scopeLevel:string;orgNodeId?:number;policyKey:string;policyJson:string;status:string;reason?:string;effectiveFrom:string;effectiveUntil?:string;reviewedBy?:number}
export function readReview<T>(path:string,params?:Record<string,unknown>){return http.get<ApiResponse<T>>("/real-estate/"+path,{params}).then(r=>r.data.data);}
export function postReview<T>(path:string,data?:unknown,params?:Record<string,unknown>){return http.post<ApiResponse<T>>("/real-estate/"+path,data,{params}).then(r=>r.data.data);}
