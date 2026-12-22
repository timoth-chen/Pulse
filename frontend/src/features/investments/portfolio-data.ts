import type { mountAccountEvidence } from "./account-evidence";
import type { mountInvestmentHistory } from "./history-chart";
import type { mountOtherAssets } from "./other-assets";
import type { included } from "./portfolio-composition.mjs";

type Evidence = Parameters<typeof mountAccountEvidence>[4];
type Composition = Parameters<typeof included>[0];
type DatedValue = Parameters<typeof mountInvestmentHistory>[1]["rows"][number];

export type InvestmentAccount = Evidence["account"] & {
  type: string;
  balance: number;
  owners?: string[];
  includeInOverview?: boolean;
  brokerAccountId?: string;
  investmentCash?: { valueCAD: number; date: string };
  investmentValuationMode?: string;
};

export type InvestmentHolding = Evidence["holdings"][number] &
  NonNullable<Composition["holdings"]>[number];

export type InvestmentPortfolio = {
  accounts: InvestmentAccount[];
  holdings: InvestmentHolding[];
  activities: (Evidence["activity"][number] & { accountId: string })[];
  snapshots: (DatedValue & {
    accountId: string;
    kind: string;
    contributions?: number;
  })[];
  rebuiltHistory: (Omit<NonNullable<Evidence["run"]>, "points"> & {
    accountId: string;
    points: (DatedValue & { gainCAD?: number | null })[];
  })[];
  summaries: {
    accountId: string;
    cash?: { valueCAD: number };
    review?: { rows?: unknown[] };
  }[];
  otherInvestments?: NonNullable<
    Parameters<ReturnType<typeof mountOtherAssets>>[0]
  >["items"] &
    NonNullable<Composition["otherInvestments"]>;
  quoteKeyConfigured?: boolean;
};
