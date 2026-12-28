import storage from "../backend/src/database/storage.js";
import dates from "../backend/src/modules/forecast/dates.js";
import { seedCompletion } from "./mandatory-completion-fixtures.mjs";
import history from "../backend/src/modules/investments/investment-history.js";

function seedPortfolio(db, today, person) {
  const id = "review-portfolio";
  const day = offset => dates.addDays(today, offset);
  const account = {
    id, name: "Demo portfolio", type: "investment", person, currency: "CAD",
    balance: 410, balanceAsOf: today, investmentActivityBaseline: { openingCash: 300 },
    investmentCash: { date: today, valueCAD: 170 },
  };
  db.accounts.push(account);
  db.holdings.push({ id: "demo-holding", accountId: id, person, name: "Synthetic equity",
    symbol: "SYN", currency: "CAD", shares: 2, averageCost: 80, costBasis: 160,
    lastPrice: 120, currentValue: 240, priceDate: today, mode: "shares" });
  db.investmentActivities.push(
    { id: "demo-purchase", accountId: id, person, date: day(-44), currency: "CAD",
      activityType: "Trade", subType: "BUY", netCashAmount: -240,
      raw: { symbol: "SYN", quantity: 3, unit_price: 79.5, commission: 1.5 } },
    { id: "demo-sale", accountId: id, person, date: day(-12), currency: "CAD",
      activityType: "Trade", subType: "SELL", netCashAmount: 105,
      raw: { symbol: "SYN", quantity: -1, unit_price: 106, commission: 1 } },
    { id: "demo-dividend", accountId: id, person, date: day(-4), currency: "CAD",
      activityType: "Dividend", netCashAmount: 5, raw: { symbol: "SYN" } },
  );
  history.storeSeries(db, { providerSymbol: "SYN", currency: "CAD", points: [
    { date: day(-44), close: 80 }, { date: day(-35), close: 90 },
    { date: day(-29), close: 90 }, { date: day(-22), close: 90 },
    { date: day(-15), close: 90 }, { date: day(-12), close: 106 },
    { date: day(-6), close: 115 }, { date: today, close: 120 },
  ] });
  db.investmentHistoryRuns.push(history.build(db,id,{
    end: today, mappings: [{ symbol: "SYN", providerSymbol: "SYN", currency: "CAD" }],
  },{today}));
  db.balanceHistory.push(
    { key: "account:"+id, group:"investments", person, at:day(-35)+"T12:00:00Z", balanceCents:33000 },
    { key: "account:"+id, group:"investments", person, at:today+"T12:00:00Z", balanceCents:41000 },
  );
}

function seedGrowth(db, today, person) {
  const day = offset => dates.addDays(today, offset);
  const current = new Date(today);
  current.setUTCDate(1);
  current.setUTCMonth(current.getUTCMonth() - 1);
  const lastDay = new Date(current);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  current.setUTCDate(Math.min(Number(today.slice(-2)), lastDay.getUTCDate()));
  const opening = dates.addDays(current.toISOString().slice(0,10), -1);
  const previous = dates.addDays(opening, (Date.parse(opening) - Date.parse(today)) / 86400000);
  const broker = db.accounts.find(row => row.id === "broker");
  broker.investmentActivityBaseline = { openingCash: 0 };
  broker.investmentHistorySettings = { mappings: [{ symbol: "GROW", providerSymbol: "GROW", currency: "CAD" }] };
  db.investmentActivities.push({
    id: "growth-buy", accountId: broker.id, person, date: day(-150), currency: "CAD",
    activityType: "Trade", netCashAmount: -45000, raw: { symbol: "GROW", quantity: 100 },
  });
  history.storeSeries(db, { providerSymbol: "GROW", currency: "CAD", points: [
    { date: day(-150), close: 450 }, { date: previous, close: 480 },
    { date: opening, close: 465 }, { date: today, close: 438.1554 },
  ] });
  const holding = db.holdings.find(row => row.account === broker.name);
  if (holding) Object.assign(holding, { accountId:broker.id, symbol: "GROW", shares: 100, averageCost: 450,
    costBasis: 45000, lastPrice: 438.1554, currentValue: 43815.54, priceDate: today, currency: "CAD" });
  const portfolio = db.accounts.find(row => row.id === "review-portfolio");
  if (portfolio) {
    const points = db.historicalSeries.find(row => row.id === "SYN|CAD").points;
    points.unshift({ date: previous, close: 80 });
    db.investmentActivities.find(row => row.id === "demo-purchase").date = day(-90);
    db.investmentHistoryRuns = [history.build(db,portfolio.id,{
      end: today, mappings: [{ symbol: "SYN", providerSymbol: "SYN", currency: "CAD" }],
    },{today})];
  }
  const cash = db.accounts.find(row => row.id === "avery-cash");
  for (const [id, date, amount, category] of [
    ["prior-pay", opening, 5000, "Paychecks"], ["prior-expense", opening, -3800, "Groceries"],
  ]) db.transactions.push({id, accountId:cash.id, account:cash.name, date, amount, category, person, merchant:"Demo "+id, source:"synthetic"});
  db.balanceHistory = [];
  for (const account of db.accounts) {
    const group = account.type === "investment" ? "investments" : account.type === "credit" ? "credit" : "cash";
    const movement = (from, to) => db.transactions.filter(t => t.accountId === account.id && t.date > from && t.date <= to && !t.pending)
      .reduce((sum, row) => sum + row.amount, 0) * (group === "credit" ? -1 : 1);
    const middle = account.id === broker.id ? 46500 : account.id === portfolio?.id ? 330 : account.balance - movement(opening, today);
    const first = account.id === broker.id ? 48000 : account.id === portfolio?.id ? 300 : middle - movement(previous, opening);
    for (const [date, amount] of [[previous, first], [opening, middle], [today, account.balance]]) {
      db.balanceHistory.push({key:"account:"+account.id, group, person:account.person, at:date+"T12:00:00Z", balanceCents: Math.round(amount*100)});
    }
  }
}

export function seedConsolidated(directory, today, { interactive = true, growth = false } = {}) {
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
      seedPortfolio(db, today, avery);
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
    if (growth) seedGrowth(db, today, avery);
    store.save(db);
    return { avery, morgan, due, cash, other };
  } finally {
    store.close();
  }
}
