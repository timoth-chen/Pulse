import type { CategoryIdentity } from "../../components/financial/financial-identity";
import type { Preset } from "./reporting/dates";

type Dates = { from: string; to: string };
export type Reporting = Dates & { preset: Preset; anchor: string };
type Period = { range: string; start: string; end: string; label: string };
type Total = { label: string; total: number };
export type Transaction = {
  id: string;
  date: string;
  merchant: string;
  category: string;
  categoryIdentity?: CategoryIdentity;
  amount: number;
  pending?: boolean;
};
export type AlertState = {
  key: string;
  condition: string;
  status: "active" | "reviewed" | "snoozed";
  until: string | null;
};
export type AlertAction = "acknowledge" | "snooze" | "restore";
export type BudgetAmounts = {
  planned: number;
  available: number;
  actual: number;
  remaining: number;
};
export type BudgetCategory = BudgetAmounts & {
  id: string;
  name: string;
  owner: string;
  kind: string;
  identity?: {
    groupColor: string;
    groupEmoji: string;
  };
  children: {
    name: string;
    identity?: CategoryIdentity;
    planned: number;
    actual: number;
    scheduled?: boolean;
    coverage: "category" | "group" | "allowance" | "unallocated";
  }[];
};
export type Goal = {
  id: string;
  name: string;
  currentAmount: number;
  targetAmount: number;
};
type PacePoint = {
  date: string;
  actual: number | null;
  target: number | null;
  projected: number | null;
};

export type {
  Layout,
  WidgetId,
  WidgetWidth,
  WidgetWidths,
} from "../../../../shared/layout-preferences.mjs";
export type Action =
  | {
      type: "navigate";
      view:
        | "accounts"
        | "investments"
        | "transactions"
        | "bills"
        | "budgets"
        | "goals"
        | "calendar"
        | "import";
    }
  | { type: "transaction" | "account" | "bill" | "update-balance"; id: string }
  | { type: "review" | "expense" }
  | { type: "statement"; id: string; statementDate: string }
  | { type: "category"; label: string; from: string; to: string }
  | { type: "goal"; goal: Goal };

export type DashboardReport = {
  period: Period;
  prevAnchor: string;
  nextAnchor: string;
  income: number;
  spending: number;
  net: number;
  savingsRate: number;
  count: number;
  transfersExcluded: number;
  transfersMoved: number;
  partnerBalances: { debtor: string; creditor: string; amount: number }[];
  spendingGroups: (Total & {
    groupColor?: string;
    groupEmoji?: string;
  })[];
  spendingMonth: Period;
  incomeByPerson: Total[];
  spendingByPerson: Total[];
  byAccount: Total[];
  largest: Transaction[];
  sankey: { sources: Total[]; destinations: Total[]; deficit: number };
  movements?: {
    incoming: number;
    outgoing: number;
    grossSpending: number;
    refunds: number;
    insurance: number;
    otherCredits: number;
    sharedReceived: number;
    sharedSent: number;
    advances: number;
    internalIn: number;
    internalOut: number;
    cardPayments: number;
    investmentIn: number;
    investmentOut: number;
  };
  trend: {
    label: string;
    start: string;
    end: string;
    partial: boolean;
    income: number;
    spending: number;
    hasRecords: boolean;
    expenseRefunds?: number;
  }[];
  trendGrouping: string;
  trendGroupings: string[];
  budgetSummary: {
    overall: BudgetAmounts;
    fixed: BudgetAmounts;
    nonFixed: BudgetAmounts;
    other: (BudgetAmounts & { kind: string })[];
    categories: BudgetCategory[];
    configuredAllocation: number;
    scheduledBillAllocation: number;
    unallocatedSpending: number;
    unappliedContributions?: number;
  };
  budgetMonth: string;
  budgetIncome: {
    actual: number;
    expected: number | null;
    remaining: number | null;
    plannedSurplus: number | null;
    actualNet: number;
  };
  monthlyOutlook: {
    asOf: string;
    actualSpending: number;
    actualIncome: number;
    projectedSpending: number;
    hasRecords: boolean;
    budgetTarget: number;
    method: string;
    spendingPace: PacePoint[];
  };
  attention: {
    billsNeedingConfirmation: number;
    statementReviews: {
      name: string;
      id: string;
      chargeDate: string;
      statementDate: string;
    }[];
    reviewTransactions: number;
    flexReports?: number;
    investmentIssues?: { id: string; name: string; detail: string }[];
    staleAccounts: {
      id: string;
      name: string;
      balanceAsOf: string;
      state?: AlertState;
    }[];
    unusual: (Transaction & { median: number; state?: AlertState })[];
  };
  netWorthSummary: {
    previous: {
      start: string;
      end: string;
      change: number | null;
      growth: WorthGrowth;
    } | null;
    account: string;
    accountOptions: { value: string; label: string }[];
    attribution: NetWorthAttribution;
    value: number;
    assets: number;
    liabilities: number;
    period: string;
    latestValuation: string | null;
    staleCount: number;
    undatedCount: number;
    change: number | null;
    accountCoverage: { added: number; removed: number };
    history: { date: string; value: number }[];
  };
};

export type WorthGrowth = {
  income: number;
  expenses: number;
  savings: number;
  rate: number | null;
  realized: number | null;
  unrealized: number | null;
  yield: number | null;
  fx: number | null;
  investment: number | null;
  other: number;
  partial: boolean;
};

export type NetWorthAttribution = {
  growth?: WorthGrowth;
  movementDetails?: { excludedLoans: number; earlierExpenses: number };
  balances?: { total: number; available: number; comparable: number };
  savings?: Pick<
    NonNullable<DashboardReport["movements"]>,
    | "grossSpending"
    | "refunds"
    | "insurance"
    | "otherCredits"
    | "sharedReceived"
    | "sharedSent"
  >;
  accounts?: {
    key: string;
    name: string;
    opening: { date: string; amount: number; source?: string } | null;
    closing: { date: string; amount: number; source?: string } | null;
    change: number | null;
    incoming: number;
    outgoing: number;
    supported: number;
    unexplained: number | null;
    components: Record<string, number>;
  }[];
  opening: number | null;
  closing: number | null;
  openingDate: string | null;
  closingDate: string | null;
  change: number | null;
  changePercent: number | null;
  coverageChange?: number;
  comparableChange?: number;
  explained?: number;
  unexplained: number | null;
  shared: {
    opening: { receivables: number; payables: number; net: number } | null;
    closing: { receivables: number; payables: number; net: number };
    adjustedOpening: number | null;
    adjustedClosing: number | null;
    change: number | null;
    movement: number | null;
  } | null;
  warnings: string[];
  rows: {
    id: string;
    kind: string;
    label: string;
    categoryIdentity?: CategoryIdentity;
    amount: number;
    sourceCount: number;
    sources: {
      id: string;
      date: string;
      name: string;
      transactionId?: string;
      account?: string;
      activityId?: string;
      amount?: number;
    }[];
  }[];
  investmentCoverage?: {
    accounts: number;
    realized: number;
    unrealized: number;
    issues?: string[];
    details: {
      account: string;
      name: string;
      realized?: boolean;
      unrealized?: boolean;
      missingOpening?: boolean;
      missingClosing?: boolean;
      lastActivity?: string | null;
      reconstructionThrough?: string | null;
      brokerThrough?: string;
      brokerOpening?: string;
      unchangedPositions?: boolean;
      historyIssues: string[];
      evidenceIssues?: { message: string; date: string; security?: string }[];
      tradeCount?: number;
      movementCount?: number;
      currencies?: string[];
      mappedPrices?: number;
      estimates?: ({ value: number; difference: number } | null)[];
      observations?: ({
        date: string;
        amount: number;
        source: string;
      } | null)[];
    }[];
  };
};

export type DashboardHome = {
  recent: Transaction[];
  recentCategoryIdentity?: Record<string, CategoryIdentity>;
  upcoming: {
    id: string;
    date: string;
    name: string;
    amount: number;
    type: string;
    direction?: "incoming" | "outgoing";
    categoryIdentity?: CategoryIdentity;
    paymentMethod: string;
    estimate: boolean;
    priority?: import("../bills/types").BillPriority;
  }[];
  accountCount: number;
  investments: {
    value: number;
    gain: number | null;
    accounts: {
      id: string;
      name: string;
      value: number;
      valuedAsOf: string | null;
    }[];
  };
  goals: Goal[];
};
