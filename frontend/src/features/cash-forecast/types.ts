export type ForecastEvent = {
  id: string;
  date: string;
  label: string;
  amount: number;
  kind: string;
  estimated?: boolean;
  awaitingImport?: boolean;
  scheduledTransfer?: boolean;
  cardId?: string;
  parts?: { label: string; amount: number }[];
  balance: number;
};

export type ForecastDay = {
  date: string;
  openingBalance: number;
  incoming: number;
  outgoing: number;
  netChange: number;
  balance: number;
  intradayLow: number;
  sameDayPurchaseEffect?: number;
  events: ForecastEvent[];
};
export type Projection = {
  timeline: ForecastDay[];
  events: ForecastEvent[];
  minimum: number;
  minimumDate: string;
  endBalance: number;
  firstAtOrBelowZero: { date: string; label: string } | null;
};

export type PurchaseImpact = {
  amount: number;
  account: string;
  date: string | null;
  cashAmount: number | null;
  accountId: string;
  purchaseDate: string;
  estimated?: boolean;
  statementClose?: string | null;
  dueDate?: string | null;
  cashFlows?: { date: string; amount: number }[];
};

export type PayrollOccurrence = {
  date: string;
  amount: number;
  status: "recorded" | "scheduled" | "estimated" | "skipped";
  actualAmount?: number;
};

export type Forecast = Projection & {
  account: { name: string };
  start: string;
  end: string;
  buffer: number;
  bufferStatus?: {
    status: "above" | "at" | "below" | "negative" | "incomplete";
    difference: number;
  };
  baseline: Projection;
  startingBalance: number;
  balanceDate: string;
  includedThrough: string;
  verifiedCutoff: string;
  recordedBalance: number;
  recordedCash: number;
  activitySinceBalance: number;
  estimatedIncome: number;
  estimatedExpenses: number;
  snapshotDifference: number;
  reservedForLater: number;
  openingEstimates: {
    id: string | null;
    date: string;
    label: string;
    amount: number;
  }[];
  purchaseImpacts: PurchaseImpact[];
  afterHorizon?: ForecastEvent[];
  payrollPrediction?: {
    amount?: number;
    frequency?: string;
    basis?: string;
  } | null;
  payrollOccurrences?: PayrollOccurrence[];
  complete: boolean;
  unassignedBills: number;
  unassignedBillDetails?: {
    id: string;
    name: string;
    owner: string;
    paymentMethod: string;
    upcoming: { date: string; amount: number }[];
  }[];
  unscheduledCards: { name: string; reason: string }[];
  unscheduledObligations?: {
    id: string;
    label: string;
    amount: number;
    dueDate?: string;
  }[];
  dataWarnings?: string[];
  confirmedForecasts?: {
    id: string;
    date: string;
    label: string;
    transactionId?: string;
  }[];
};

export type ForecastAccount = {
  id: string;
  name: string;
  type: string;
  balance: number;
  balanceAsOf?: string;
  payFromAccountId?: string;
  archived?: boolean;
};

export type CashFlow = {
  id: string;
  label: string;
  amount: number;
  date: string;
  frequency: string;
  kind?: string;
  cardId?: string;
  feePercent?: number;
};

export type Setup = {
  accountId: string;
  days: number;
  buffer: number;
  incomeSource: "none" | "manual" | "payroll";
  payrollOwner?: string;
  payrollEmployer?: string;
  incomeAmount?: number;
  incomeDate?: string;
  incomeFrequency?: string;
  dailySpend?: number;
  dailyPayWith?: string;
  payWith?: string;
  cardId?: string;
  extra: CashFlow[];
  charges: CashFlow[];
  skippedOccurrences?: string[];
};

export type Purchase = {
  id: string;
  label?: string;
  amount: number;
  date: string;
  purchaseAccountId: string;
};
