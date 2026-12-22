type PortfolioAccount = {
  id: string;
  name: string;
  person?: string;
  type?: string;
  registeredType?: string;
  balance?: number | null;
  balanceAsOf?: string;
  includeInOverview?: boolean;
  investmentCash?: { valueCAD?: number | null };
};

type SectorSource = {
  provider: string;
  url: string;
  asOf?: string;
  checkedDate?: string;
  estimated?: boolean;
};
type Holding = {
  id: string;
  accountId: string;
  name: string;
  currentValue?: number | null;
  costBasis?: number | null;
  assetType?: string;
  sector?: string;
  sectorSource?: SectorSource;
  sectorBreakdown?: { sector: string; weight: number }[];
  symbol?: string;
  providerSymbol?: string;
  isin?: string;
  currency?: string;
  companyProfile?: { sector?: string };
};
type Linked = { accountId: string };
type Snapshot = Linked & { kind: string; date: string; valueCAD: number };
type OtherInvestment = {
  id: string;
  accountId?: string;
  name: string;
  person?: string;
  kind: string;
  canInclude?: boolean;
  includeInOverview?: boolean;
  marketValueCAD?: number | null;
  costBasisCAD?: number | null;
  valuationDate?: string;
  valuations?: { date: string; valueCAD: number }[];
};

const finite = (value: number | null | undefined): value is number =>
  Number.isFinite(value);
const cents = (value: number) => Math.round(value * 100) / 100;

export function included<
  Data extends {
    accounts?: PortfolioAccount[];
    holdings?: Holding[];
    snapshots?: Snapshot[];
    summaries?: Linked[];
    rebuiltHistory?: Linked[];
    otherInvestments?: OtherInvestment[];
  },
>(data: Data) {
  const accounts = (data.accounts || [])
    .filter((account) => account.includeInOverview !== false)
    .map((account) => ({ ...account }));
  const holdings = [...(data.holdings || [])];
  const snapshots = [...(data.snapshots || [])];
  for (const item of data.otherInvestments || []) {
    const marketValue = item.marketValueCAD;
    if (
      !item.canInclude ||
      !item.includeInOverview ||
      !finite(marketValue) ||
      accounts.some(({ id }) => id === item.accountId)
    )
      continue;
    const id = item.accountId || `other:${item.id}`;
    const silver = item.kind === "silver";
    accounts.push({
      id,
      name: item.name,
      person: item.person,
      type: "other",
      balance: marketValue,
      balanceAsOf: item.valuationDate,
    });
    holdings.push({
      id: `other:${item.id}`,
      accountId: id,
      name: item.name,
      currentValue: marketValue,
      costBasis: item.costBasisCAD ?? null,
      assetType: silver ? "Precious metals" : "Defined benefit pension",
      sector: silver ? "Precious metals" : "Pension",
      currency: "CAD",
    });
    for (const valuation of item.valuations || [])
      snapshots.push({
        kind: "account",
        accountId: id,
        date: valuation.date,
        valueCAD: valuation.valueCAD,
      });
    if (item.valuationDate)
      snapshots.push({
        kind: "account",
        accountId: id,
        date: item.valuationDate,
        valueCAD: marketValue,
      });
  }
  const ids = new Set(accounts.map(({ id }) => id));
  const visible = <T extends Linked>(rows: T[] = []) =>
    rows.filter(({ accountId }) => ids.has(accountId));
  return {
    ...data,
    accounts,
    holdings: visible(holdings),
    snapshots: visible(snapshots),
    summaries: visible(data.summaries),
    rebuiltHistory: visible(data.rebuiltHistory),
  };
}

export const groups = [
  ["holding", "Holdings"],
  ["account", "Account"],
  ["type", "Asset type"],
  ["accountType", "Account type"],
  ["sector", "Sector"],
  ["currency", "Currency"],
];

export function accountType(account: PortfolioAccount) {
  const name = String(account.registeredType || account.name || "");
  for (const type of [
    "TFSA",
    "FHSA",
    "RRSP",
    "RRIF",
    "LIRA",
    "RESP",
    "DPSP",
    "RSP",
    "ESP",
    "EPSP",
  ]) {
    if (new RegExp(`\\b${type}\\b`, "i").test(name)) return type;
  }
  if (/non.?registered|taxable/i.test(name)) return "Non-registered";
  if (/pension/i.test(name)) return "Pension";
  return "Other investment account";
}

type Slice = { key: string; label: string; value: number };

export function allocation(
  data: { accounts: PortfolioAccount[]; holdings: Holding[] },
  {
    accountId = null,
    group = "holding",
  }: { accountId?: string | null; group?: string } = {},
) {
  if (!groups.some(([key]) => key === group)) group = "holding";
  const accounts = data.accounts.filter(
    (account) => !accountId || account.id === accountId,
  );
  const entries: Slice[] = [];
  const sectorSources = new Map<string, SectorSource & { symbol: string }>();
  let unpriced = 0,
    negative = 0;
  for (const account of accounts) {
    const accountHoldings = data.holdings.filter(
      (holding) => holding.accountId === account.id,
    );
    if (group === "account") {
      const balance = Number(account.balance);
      if (balance > 0)
        entries.push({ label: account.name, key: account.id, value: balance });
      else if (balance < 0) negative += Math.abs(balance);
      continue;
    }
    let itemized = 0;
    for (const holding of accountHoldings) {
      const value = holding.currentValue;
      if (!finite(value)) {
        unpriced++;
        continue;
      }
      if (value <= 0) {
        negative += Math.abs(value);
        continue;
      }
      itemized += value;
      const title = holding.symbol || holding.name;
      const source = holding.sectorSource;
      const breakdown = holding.sectorBreakdown;
      if (group === "sector" && source?.url?.startsWith("https://"))
        sectorSources.set(`${title}|${source.url}`, {
          symbol: title,
          ...source,
        });
      if (
        group === "sector" &&
        Array.isArray(breakdown) &&
        breakdown.length &&
        breakdown.every(
          ({ sector, weight }) =>
            typeof sector === "string" &&
            Number.isFinite(weight) &&
            weight >= 0,
        ) &&
        Math.abs(breakdown.reduce((sum, { weight }) => sum + weight, 0) - 100) <
          0.05
      ) {
        let left = cents(value);
        breakdown.forEach(({ sector, weight }, index) => {
          const part =
            index === breakdown.length - 1
              ? left
              : cents((value * weight) / 100);
          left = cents(left - part);
          if (part > 0)
            entries.push({ label: sector, key: sector, value: part });
        });
        continue;
      }

      const currency = holding.currency || "Unknown";
      let label: string, key: string | undefined;
      switch (group) {
        case "holding":
          label = title + (holding.currency ? ` · ${holding.currency}` : "");
          key = `${holding.providerSymbol || holding.symbol || holding.isin || holding.name}|${currency}`;
          break;
        case "type":
          label = holding.assetType || "Unknown asset type";
          break;
        case "sector":
          label =
            holding.sector ||
            holding.companyProfile?.sector ||
            (holding.assetType === "ETF"
              ? "Fund sectors unavailable"
              : "Unknown sector");
          break;
        case "currency":
          label = currency;
          break;
        default:
          label = accountType(account);
      }
      entries.push({ label, key: key || label, value });
    }
    const cash = account.investmentCash?.valueCAD;
    const classification =
      group === "accountType" ? accountType(account) : undefined;
    if (finite(cash) && cash > 0) {
      itemized += cash;
      entries.push({
        label:
          classification ||
          (group === "currency" ? "Cash · CAD equivalent" : "Cash"),
        key: classification || "cash",
        value: cash,
      });
    } else if (finite(cash) && cash < 0) {
      negative += Math.abs(cash);
    }
    const residual = Number(account.balance || 0) - itemized;
    if (residual > 0.02)
      entries.push({
        label: classification || `Unitemized · ${account.name}`,
        key: classification || `unitemized:${account.id}`,
        value: residual,
      });
  }
  const byKey = new Map<string, Slice>();
  for (const entry of entries) {
    const previous = byKey.get(entry.key);
    if (previous) previous.value += entry.value;
    else byKey.set(entry.key, { ...entry });
  }
  const slices = [...byKey.values()]
    .map((entry) => ({ ...entry, value: cents(entry.value) }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
  const total = cents(slices.reduce((sum, slice) => sum + slice.value, 0));
  return {
    slices: slices.map((slice) => ({
      ...slice,
      percent: total ? (slice.value / total) * 100 : 0,
    })),
    total,
    unpriced,
    negativeCAD: cents(negative),
    group,
    accounts: accounts.length,
    sectorSources: [...sectorSources.values()],
  };
}
