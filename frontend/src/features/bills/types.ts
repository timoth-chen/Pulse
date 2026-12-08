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
  id?: string;
  name: string;
  amount: number;
  kind?: string;
  category?: string;
  frequency?: string;
  nextDueDate?: string;
  person?: string;
  billGroup?: string;
  payFromAccountId?: string;
  paymentMethod?: string;
  providerDueDate?: string;
  providerEndOfMonth?: boolean;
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

export type AgendaRow = {
  id: string;
  billId?: string;
  name: string;
  date?: string;
  dueDate?: string;
  endDate?: string;
  baseAmount?: number;
  processingFee?: number;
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
  manualConfirmation?: unknown;
  statement?: {
    date: string;
    needsReview: boolean;
    reviewed?: boolean;
    expected?: boolean;
  };
  note?: string;
};

export type Agenda = {
  date: string;
  end: string;
  accounts: Account[];
  upcoming: AgendaRow[];
  paid: AgendaRow[];
  inactive: (Bill & { state: string })[];
  needsConfirmation: AgendaRow[];
  unscheduledCards: { id: string; name: string; reason: string }[];
  lastChargeAccounts?: Record<string, string>;
  sharedTransfers: {
    date: string;
    label: string;
    amount: number;
    fromPerson: string;
    toPerson: string;
  }[];
};
