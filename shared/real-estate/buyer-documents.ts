export const buyerKinds: Record<string,string> = {IDENTITY:"身份证明",AUTHORIZATION:"委托授权书",QUALIFICATION:"购房资格材料",MORTGAGE:"按揭预审材料"};
export const buyerPurposes: Record<string,string> = {TRADE:"合同核验",MORTGAGE:"按揭及资金核验",SERVICE:"签后办证"};
export const buyerReviews: Record<string,string> = {PENDING:"待核验",PASSED:"已通过",MISSING:"待补材料",REJECTED:"未通过",NOT_APPLICABLE:"无需按揭"};
export const buyerRoles: Record<string,string> = {PRIMARY:"主买受人",CO_BUYER:"共有人",AGENT:"委托代理人"};
export interface BuyerDocumentGrant {id:number;userId:number;staffName:string;purpose:string;allowedUntil:string;}
export interface BuyerDocumentItem {id:number;buyerRef:string;kind:string;mediaType:string;bytes:number;status:string;uploadedAt:string;purposes:string[];grants:BuyerDocumentGrant[];}
export interface ContractBuyer {ref:string;name:string;role:string;}
export interface BuyerReview {buyerRef:string;qualification:string;mortgageReview:string;missing:string;}
export interface BuyerDocumentsPanel {canManage:boolean;buyers:ContractBuyer[];items:BuyerDocumentItem[];reviews:BuyerReview[];}
export const materialStatus:Record<string,string>={ACTIVE:"有效",REVOKED:"已撤回",BUYER_REMOVED:"原买受人已变更"};

export interface BuyerDocumentAccess {orderId:number;orderNo:string;purpose:string;expires:string;}
