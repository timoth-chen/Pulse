const { createHash } = require("node:crypto");
const { amounts } = require("../bills/cost");
const { agenda } = require("../bills/schedule");

function alertState(key, evidence, states, today) {
  const condition = createHash("sha256")
    .update(JSON.stringify(evidence))
    .digest("base64url");
  const saved = states.get(key);
  const current = saved?.condition === condition ? saved : null;
  const status =
    current?.status === "snoozed" && current.until_date <= today
      ? "active"
      : (current?.status ?? "active");
  return {
    key,
    condition,
    status,
    until: status === "snoozed" ? current.until_date : null,
  };
}

function dashboardAttention(view, today, addDays, isTransferTx, states) {
  const balanceDate = (a) =>
    a.transactionBalanceAnchor?.asOf || a.balanceAsOf || "";
  const staleAccounts = view.accounts
    .filter(
      (a) =>
        !a.archived &&
        a.includeInOverview !== false &&
        (!balanceDate(a) || balanceDate(a) < addDays(today, -14)),
    )
    .map((a) => ({
      id: a.id,
      name: a.name,
      balanceAsOf: balanceDate(a),
      state: alertState(`balance:${a.id}`, [balanceDate(a)], states, today),
    }));
  const review = view.transactions.filter(
    (t) => (t.reviewRequired || t.reviewAssignee) && !t.reviewed && !t.hidden,
  );
  const billsById = new Map(view.bills.map((bill) => [bill.id, bill]));
  const scheduled = new Set();
  for (const payment of view.billPayments || []) {
    const bill = billsById.get(payment.billId);
    if (
      !bill ||
      payment.source !== "transaction-match" ||
      !payment.transactionId
    )
      continue;
    const charge = amounts(bill, payment.dueDate);
    if (
      (bill.kind !== "variable" || charge.amountConfirmed) &&
      Math.round(charge.amount * 100) === Math.round(payment.amount * 100)
    )
      scheduled.add(payment.transactionId);
  }
  const unusual = unusualExpenses(
    view.transactions.filter((row) => !scheduled.has(row.id)),
    today,
    addDays,
    isTransferTx,
    new Set(review.map(({ id }) => id)),
  ).map((row) => ({
    ...row,
    state: alertState(
      `expense:${row.id}`,
      [row.date, row.category, row.amount],
      states,
      today,
    ),
  }));
  const bills = agenda(view, today, 30);
  return {
    billsNeedingConfirmation: bills.prioritized.filter(
      (row) => row.priority.state === "confirmation",
    ).length,
    statementReviews: bills.prioritized
      .filter((r) => r.status === "upcoming" && r.statement?.needsReview)
      .map((r) => ({
        id: r.id,
        name: r.name,
        chargeDate: r.date,
        statementDate: r.statement.date,
      })),
    staleAccounts,
    reviewTransactions: review.length,
    unusual,
  };
}

function alertUpdate(attention, { key, condition, action }, today, addDays) {
  const candidates =
    action === "acknowledge"
      ? attention.unusual
      : action === "snooze"
        ? attention.staleAccounts
        : [...attention.unusual, ...attention.staleAccounts];
  const current = candidates.find(
    ({ state }) => state.key === key && state.condition === condition,
  )?.state;
  if (!current) return undefined;
  if (action === "restore") return null;
  if (action === "acknowledge") return { status: "reviewed", until: null };
  return {
    status: "snoozed",
    until: current.until ?? addDays(today, 7),
  };
}

function unusualExpenses(transactions, today, addDays, isTransferTx, inReview) {
  const recentStart = addDays(today, -45);
  const historyStart = addDays(today, -225);
  const history = new Map();
  const recent = [];
  for (const transaction of transactions) {
    const { date, category, pending, hidden, amount } = transaction;
    if (
      date < historyStart ||
      date > today ||
      pending ||
      hidden ||
      amount >= 0 ||
      isTransferTx(transaction)
    )
      continue;
    if (date >= recentStart) {
      if (!inReview.has(transaction.id)) recent.push(transaction);
    } else {
      const peers = history.get(category);
      const cents = Math.round(Math.abs(amount) * 100);
      if (peers) peers.push(cents);
      else history.set(category, [cents]);
    }
  }
  const medianByCategory = new Map();
  for (const [category, peers] of history) {
    if (peers.length < 4) continue;
    peers.sort((a, b) => a - b);
    medianByCategory.set(category, peers[Math.floor(peers.length / 2)]);
  }
  return recent
    .flatMap(({ id, date, merchant, category, amount }) => {
      const median = medianByCategory.get(category);
      const cents = Math.round(Math.abs(amount) * 100);
      return median > 0 && cents >= 10_000 && cents >= median * 3
        ? [
            {
              id,
              date,
              merchant,
              category,
              amount: cents / 100,
              median: median / 100,
            },
          ]
        : [];
    })
    .sort((a, b) => b.amount - a.amount);
}

module.exports = { alertUpdate, dashboardAttention };
