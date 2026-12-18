"use strict";

const { accountSummary } = require("../../../../lib/investment-review");
const { stale } = require("../../../../lib/investment-history");
const { present } = require("../../../../lib/other-investments");
const { matches } = require("../../../../lib/account-names");

function groupByAccount(rows) {
  const groups = new Map();
  for (const row of rows) {
    const group = groups.get(row.accountId) ?? [];
    group.push(row);
    groups.set(row.accountId, group);
  }
  return groups;
}

function portfolio(view, source, profile) {
  const accounts = view.accounts.filter(({ type }) => type === "investment");
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const holdings = view.holdings.map((holding) => {
    // Older holdings may have only the recorded account name. Resolve a unique
    // match across the source accounts before checking the visible scope.
    const candidates = !holding.accountId && holding.account
      ? source.accounts.filter((account) => matches(account, holding.account))
      : [];
    const legacyAccount = candidates.length === 1 && accountById.has(candidates[0].id)
      ? candidates[0]
      : null;
    return {
      ...holding,
      ...(legacyAccount ? { accountId: legacyAccount.id } : {}),
      currency: holding.currency || "CAD",
      mode: holding.mode || "legacy",
    };
  });
  const holdingIds = new Set(holdings.map(({ id }) => id));
  const activities = view.investmentActivities || [];
  const holdingsByAccount = groupByAccount(holdings);
  const activityByAccount = groupByAccount(activities);
  const balanceSnapshots = (view.balanceHistory || []).flatMap((record) => {
    const accountId = record.key?.replace("account:", "");
    if (record.deleted || !accountById.has(accountId)) return [];
    return [{
      kind: "account",
      accountId,
      date: record.at.slice(0, 10),
      valueCAD: record.balanceCents / 100,
      source: "Imported balance history",
    }];
  });
  return {
    otherInvestments: (view.otherInvestments || []).map((item) => present(source, item)),
    summaries: accounts.map((account) =>
      accountSummary(account, holdingsByAccount.get(account.id) ?? [], activityByAccount.get(account.id) ?? []),
    ),
    holdings,
    activities,
    accounts,
    rebuiltHistory: (source.investmentHistoryRuns || [])
      .filter(({ accountId }) => accountById.has(accountId))
      .map((run) => ({ ...run, stale: stale(source, accountById.get(run.accountId), run) })),
    snapshots: [
      ...balanceSnapshots,
      ...source.investmentSnapshots.filter(({ holdingId, accountId, kind }) =>
        holdingIds.has(holdingId) || (kind === "account" && accountById.has(accountId)),
      ),
    ],
    quoteKeyConfigured: Boolean(process.env.ALPHAVANTAGE_API_KEY),
    fx: source.marketRates.find(({ pair }) => pair === "USDCAD") || null,
    imports: source.investmentImports.filter((item) =>
      item.userId === profile && accountById.has(item.accountId),
    ).map(({ text, positions, ...item }) => item),
  };
}

module.exports = { portfolio };
