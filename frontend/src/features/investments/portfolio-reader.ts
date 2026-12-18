import { QueryClient } from "@tanstack/react-query";

const client = new QueryClient({
  defaultOptions: {
    queries: { retry: false, staleTime: 15_000, gcTime: 120_000 },
  },
});

const portfolioKey = (profile: string, owner: string) =>
  ["investment-portfolio", profile, owner] as const;

export function cachedInvestmentPortfolio<T>(profile: string, owner: string) {
  return client.getQueryData<T>(portfolioKey(profile, owner));
}

export async function readInvestmentPortfolio<T>({
  profile,
  owner,
  fresh,
  fetch,
}: {
  profile: string;
  owner: string;
  fresh?: boolean;
  fetch: () => Promise<T>;
}) {
  const queryKey = portfolioKey(profile, owner);
  if (fresh) await client.invalidateQueries({ queryKey, refetchType: "none" });
  return client.fetchQuery({ queryKey, queryFn: fetch });
}

export function invalidateInvestmentPortfolios() {
  void client.invalidateQueries({
    queryKey: ["investment-portfolio"],
    refetchType: "none",
  });
}

export const loadCashEditor = () => import("./cash-editor");
export const loadHoldingEditor = () => import("./holding-editor");

export const loadImportReview = () => import("./import-review");

export const loadReconstruction = () => import("./reconstruction");

export const loadOtherAssets = () => import("./other-assets");
export const loadMarketSettings = () => import("./market-settings");

export const loadAccountEvidence = () => import("./account-evidence");

export const loadPriceHistory = () => import("./history-settings");

export const loadInvestmentPresentation = () => import("./presentation");
