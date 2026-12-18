import catalog from "../../../server/saas-basics-module-real-estate/src/main/resources/real-estate-navigation.json";

export interface EstatePageDef {
  key: string;
  label: string;
  action: string;
}

export interface EstateDomainDef {
  key: string;
  label: string;
  icon: string;
  pages: EstatePageDef[];
}

export const estateDomains: EstateDomainDef[] = catalog.domains as EstateDomainDef[];

export function getEstateDomain(domain: string): EstateDomainDef | undefined {
  return estateDomains.find((d) => d.key === domain);
}

export function getEstatePage(domain: string, page: string): EstatePageDef | undefined {
  return getEstateDomain(domain)?.pages.find((p) => p.key === page);
}

export const estateLegacyTargets: Readonly<Record<string, readonly string[]>> = {
  workbench: ["work/today"],
  opportunities: ["customers/families"],
  projects: ["projects/list"],
  match: ["matching/recommendations"],
  trade: ["contracts/orders", "onsite/filings"],
  opening: ["onsite/registrations", "contracts/claims"],
  finance: ["funds/receipts", "funds/invoices", "commissions/payments", "commissions/mine"],
  after_sales: ["aftersales/handover"],
  group: ["team/roster", "aftersales/handover", "analytics/group", "settings/access"]
};
