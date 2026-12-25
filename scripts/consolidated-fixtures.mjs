import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import { seedCompletion } from "./mandatory-completion-fixtures.mjs";

export function seedConsolidated(directory, today, { interactive = true } = {}) {
  const { avery, morgan, due } = seedCompletion(directory, today);
  const store = new storage.Store(directory);
  try {
    const db = store.load();
    const cash = db.accounts.find(account => account.id === "completion-cash");
    const other = { ...cash, id: "peer-cash", name: "Synthetic Sender Cash", person: morgan };
    db.accounts.push(other);
    for (const account of [cash, other]) {
      db.balanceHistory.push({
        id: "history-" + account.id, key: "account:" + account.id, group: "cash",
        balanceCents: 75000, at: dates.addDays(today, -35) + "T12:00:00Z", person: account.person,
      });
      const userId = db.users.find(user => user.name === account.person).id;
      db.fundsSetups = db.fundsSetups.filter(row => row.userId !== userId || row.scope !== account.person);
      db.fundsSetups.push({
        id: "test-" + userId, userId, scope: account.person, accountId: account.id,
        days: 30, buffer: 0, incomeSource: "none", extra: [], charges: [],
      });
    }
    const bill = (id, name, amount, category) => ({
      id, name, amount, category, person: avery, payFromAccountId: cash.id,
      frequency: "one-time", status: "active", nextDueDate: due, scheduleAnchorDate: due,
    });
    db.bills.push(bill("utility", "Demo Hydro", 100, "Utilities"));
    for (const item of [bill("demo-rent", "Demo Rent", 1000, "Rent"), bill("demo-web", "Demo Internet", 50, "Utilities")]) {
      db.bills.push({ ...item, direction: "incoming", settlementCounterparty: morgan });
    }
    for (const [id, merchant, amount, category] of [["demo-travel", "Demo Travel", 300, "Travel & Vacation"], ["demo-meal", "Demo Dining", 50, "Dining Out"]]) {
      db.reimbursements.push({ id, merchant, amount, category, date: today, creditor: morgan, debtor: avery, source: "outside-account" });
    }
    const entry = (id, merchant, amount, category, creditKind) => ({
      id, merchant, originalStatement: merchant, amount, category, creditKind, date: today,
      person: avery, accountId: cash.id, account: cash.name, source: "synthetic",
    });
    db.transactions.push(
      entry("insurance", "Demo Health Plan", 140, "Healthcare", "insurance"),
      entry("refund", "Demo Store", 20, "Groceries", "merchant-refund"),
      entry("purchase", "Demo Store", -175, "Groceries"),
    );
    if (interactive) {
      db.transactions.push(entry("bulk-receipt", "Demo settlement", 700, "Transfer"));
      db.scheduledTransfers.push({
        id: "mirror", revision: 1, label: "Demo household transfer", amount: 1000, date: due,
        frequency: "once", fromPerson: morgan, toPerson: avery, fromAccountId: other.id, toAccountId: cash.id,
        paidDates: [], note: "Separate example for editing the same transfer from both views.",
      });
      db.transactionRules.push({
        id: "demo-rule", name: "Demo store purchases", enabled: true,
        match: { merchant: "Demo Store" }, set: { category: "Groceries" },
      });
    }
    store.save(db);
    return { avery, morgan, due, cash, other };
  } finally {
    store.close();
  }
}
