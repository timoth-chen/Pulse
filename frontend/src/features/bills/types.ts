export type Account = {
  id: string;
  name: string;
  type: string;
  archived?: boolean;
};
export type Candidate = {
  key: string;
  name: string;
  amount: number;
  account: string;
  accountId: string;
  frequency: string;
  occurrences: number;
  lastDate: string;
  proposedDueDate: string;
  stale: boolean;
  variable: boolean;
  person: string;
  previousAmount?: number;
  lastAmount?: number;
};
export type Bill = {
  linkedLoanId?: string;
  reimbursementId?: string;
  coveredFrom?: string;
  insurancePolicy?: {
    premium: number;
    expiry: string;
    prepaid: number;
    journeyDiscount: number;
    liability: number;
    deductible: number;
    coverage: string;
    scenarioPremium: number;
  };
  lease?: {
    provider: string;
    identity: string;
    lessees: string[];
    buyoutAmount?: number | null;
    firstPayment?: string;
    payments?: number;
    signingTotal?: number;
    contractTotal?: number;
    annualKm?: number;
    deliveryKm?: number;
    maximumKm?: number;
    excessKm?: number;
    personalUseFrom?: string;
  } | null;
  id?: string;
  name: string;
  amount: number;
  kind?: string;
  direction?: "incoming" | "outgoing";
  settlementCounterparty?: string;
  category?: string;
  frequency?: string;
  nextDueDate?: string;
  person?: string;
  billGroup?: string;
  payFromAccountId?: string;
  paymentMethod?: string;
  providerDueDate?: string;
  providerEndOfMonth?: boolean;
  providerMethod?: string;
  chargeLeadBusinessDays?: number;
  processingFeePercent?: number;
  status?: string;
  startDate?: string;
  endDate?: string;
  statementDate?: string;
  matchMerchant?: string;
  detectionKey?: string;
  note?: string;
  budgetShares?: Record<string, number>;
  budgetFeePerson?: string;
  lastChargeAccount?: string;
  autopay?: boolean;
};

export type BillPriority = {
  label: string;
  rank: number;
  deadline: string;
  state:
    | "overdue"
    | "due-today"
    | "statement"
    | "confirmation"
    | "awaiting-bank-match"
    | "soon"
    | "scheduled"
    | "resolved";
};

export type AgendaRow = {
  id: string;
  billId?: string;
  name: string;
  date?: string;
  dueDate?: string;
  endDate?: string;
  baseAmount?: number;
  estimatedBase?: number;
  processingFee?: number;
  amountConfirmed?: boolean;
  category?: string;
  paymentType?: string;
  amount: number;
  status?: string;
  type?: string;
  kind?: string;
  group?: string;
  accountId?: string;
  estimate?: boolean;
  paymentMethod?: string;
  providerDueDate?: string;
  statementCloseDate?: string;
  transactionId?: string;
  direction?: "incoming" | "outgoing";
  settlementStatus?: "paid" | "partial" | "unpaid" | "asserted";
  settled?: number;
  offset?: number;
  timing?: "early" | "on-time" | "late";
  manualConfirmation?: { id?: string } | boolean;
  ownerConfirmedAsOf?: string;
  correction?: boolean;
  priority?: BillPriority;
  statement?: {
    date: string;
    needsReview: boolean;
    reviewed?: boolean;
    expected?: boolean;
  };
  note?: string;
};

export type TransferSchedule = {
  revision?: number;
  id: string;
  label: string;
  date: string | null;
  amount: number;
  category?: string;
  fromPerson?: string;
  toPerson?: string;
  contact?: string;
  frequency: import("../calendar/transfer-editor").Frequency;
  chargeAccountId?: string;
  processingFeePercent?: number;
  startDate?: string | null;
  endDate?: string | null;
  fromAccountId?: string;
  toAccountId?: string;
  obligationId?: string;
  note?: string;
  tags?: string;
};

export type TransferEntry = {
  id: string;
  date: string | null;
  label: string;
  amount: number;
  remaining: number;
  direction: "in" | "out" | "shared";
  fromPerson: string;
  toPerson: string;
  category: string;
  frequency: string;
  paid: boolean;
  settled: boolean;
  recorded: boolean;
  period?: string;
  processingFee?: number;
  counterpartPending?: boolean;
  ownerConfirmedAsOf?: string;
  cancelled: boolean;
  partial: boolean;
  transactionId: string | null;
  obligation?: string;
  transfer: TransferSchedule;
};

export type Agenda = {
  offsets?: AgendaRow[];
  corrections?: AgendaRow[];
  date: string;
  end: string;
  accounts: Account[];
  upcoming: AgendaRow[];
  prioritized?: AgendaRow[];
  paid: AgendaRow[];
  inactive: (Bill & { state: string })[];
  needsConfirmation: AgendaRow[];
  unscheduledBills: Bill[];
  unscheduledCards: { id: string; name: string; reason: string }[];
  lastChargeAccounts?: Record<string, string>;
  sharedTransfers: TransferEntry[];
};
