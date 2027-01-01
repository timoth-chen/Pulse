"use strict";
const { createHash } = require("node:crypto");
const { canonical, matches } = require("../accounts/account-names");
const { ownerKey, recordOwners } = require("../../app/owner-scope");
const { sourcePending, confirm } = require("../transactions/posting-status");

const norm = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const cents = (row) => Math.round(row.amount * 100);
const daysApart = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 86400000;
const fingerprint = (value) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");
const ownerSignature = (db, row) =>
  recordOwners(row, db).map(ownerKey).sort().join("|");
const posted = (row) =>
  !row.pending && (row.sourceHasPending || Boolean(row.bankPostedDate));

function sameAccount(db, incoming, saved) {
  const account = (id) => db.accounts.find((item) => item.id === id);
  const left = account(incoming.accountId);
  const right = account(saved.accountId);
  return left && right
    ? left.id === right.id
    : canonical(db, left?.name || incoming.account) ===
        canonical(db, right?.name || saved.account);
}

function matchingNames(saved, source) {
  const names = new Set(
    [source.merchant, source.originalStatement].map(norm).filter(Boolean),
  );
  return [
    saved.displayName,
    saved.merchant,
    saved.originalName,
    saved.originalStatement,
  ].some((name) => names.has(norm(name)));
}

function pendingEvidence(db, saved, row) {
  const { original, transaction } = row;
  return Boolean(
    sourcePending(saved) &&
      posted(original) &&
      sameAccount(db, transaction, saved) &&
      ownerSignature(db, saved) === ownerSignature(db, transaction) &&
      cents(original) &&
      Math.sign(cents(saved)) === Math.sign(cents(original)),
  );
}

function replacementAllowed(db, saved, row) {
  if (!pendingEvidence(db, saved, row)) return false;
  if (cents(saved) === cents(row.original)) return true;
  return (
    !saved.splits?.length &&
    !saved.goalId &&
    !(db.reimbursements || []).some(
      (item) => item.transactionId === saved.id,
    ) &&
    !(db.repaymentAllocations || []).some(
      (item) => item.transactionId === saved.id,
    ) &&
    !(db.billPayments || []).some((item) => item.transactionId === saved.id) &&
    !(db.transferLinks || []).some(
      (item) =>
        item.fromTransactionId === saved.id ||
        item.toTransactionId === saved.id,
    )
  );
}

function replacementRevision(db, saved) {
  return JSON.stringify([
    saved.pending,
    saved.postingStatusOverride,
    saved.amount,
    saved.accountId || saved.account,
    ownerSignature(db, saved),
    saved.date,
    saved.bankPostedDate,
    saved.originalStatement,
    saved.originalName,
    saved.merchant,
  ]);
}

function wealthsimpleComponents(original, nearby) {
  // Older exports may represent one bank movement as separate category rows.
  // Only propose bounded, same-day groups. A sum alone cannot prove identity.
  const candidates = [];
  const amount = cents(original);
  const daily = new Map();
  for (const saved of nearby) {
    const date = saved.bankPostedDate || saved.date;
    if (!(daysApart(date, original.bankPostedDate || original.date) <= 1) ||
        saved.pending || saved.hidden || saved.transferLinkId || saved.splits?.length ||
        saved.monarchId?.startsWith("wealthsimple:") || saved.importSources?.some(source => source.provider === "wealthsimple") ||
        Math.sign(cents(saved)) !== Math.sign(amount) || Math.abs(cents(saved)) >= Math.abs(amount)) continue;
    if (!daily.has(date)) daily.set(date, []);
    daily.get(date).push(saved);
  }
  for (const [date, entries] of daily) {
    const byAmount = new Map();
    for (const [index, entry] of entries.entries()) {
      const value = cents(entry);
      if (!byAmount.has(value)) byAmount.set(value, []);
      byAmount.get(value).push(index);
    }
    const add = (indexes) => {
      if (candidates.length >= 20) return;
      candidates.push({
        ids: indexes.map(index => entries[index].id),
        label: "Possible existing components · " + date,
        amount: original.amount, date, suggested: false,
      });
    };
    for (const [index, entry] of entries.entries()) {
      const remaining = amount - cents(entry);
      for (const next of byAmount.get(remaining) || []) {
        if (next > index) add([index, next]);
      }
      // Limit three-part searches on unusually busy days.
      if (entries.length > 80) continue;
      for (let next = index + 1; next < entries.length; next++) {
        for (const last of byAmount.get(remaining - cents(entries[next])) || []) {
          if (last > next) add([index, next, last]);
        }
      }
      if (candidates.length >= 20) return candidates.slice(0, 20);
    }
  }
  return candidates;
}

// An earlier export can be replayed after its component rows were consolidated.
// The audit event still identifies the source, provided the bank parent survives.
function consolidatedSources(db, visible) {
  const parents = new Map(visible.filter(row => !row.scopePartial).map(row => [row.id, row]));
  const sources = new Map();
  for (const event of db.transactionEvents || []) {
    if (event.kind !== "import-consolidation" || !event.before?.monarchId) continue;
    const parent = parents.get(event.transactionId);
    const source = event.before;
    if (!parent || parent.pending || parent.hidden ||
        !sameAccount(db, parent, source) ||
        ownerSignature(db, parent) !== ownerSignature(db, source)) continue;
    sources.set(source.monarchId, source);
  }
  return sources;
}

function isConsolidated(db, sources, row) {
  const saved = sources.get(row.original?.monarchId);
  return Boolean(saved && !row.original.pending &&
    saved.date === row.original.date && cents(saved) === cents(row.original) &&
    sameAccount(db, row.transaction, saved) &&
    ownerSignature(db, row.transaction) === ownerSignature(db, saved));
}

function candidateMatches(db, row, transactions) {
  const { original, transaction, providerSource } = row;
  const nearby = transactions.filter(
    (saved) =>
      !saved.scopePartial &&
      saved.entrySource !== "manual-capture" &&
      sameAccount(db, transaction, saved) &&
      ownerSignature(db, saved) === ownerSignature(db, transaction),
  );
  const candidates = [];
  for (const saved of nearby) {
    const distance = daysApart(saved.date, original.date);
    const named = matchingNames(saved, original);
    const stable = !providerSource.weak && hasSource(saved, providerSource.key);
    const replace =
      pendingEvidence(db, saved, row) &&
      (stable || distance <= (named ? 30 : 14));
    if (
      !replace &&
      (distance > 3 ||
        cents(saved) !== cents(original) ||
        !Number.isFinite(distance))
    )
      continue;
    candidates.push({
      ids: [saved.id],
      label: (saved.displayName || saved.merchant) + " · " + saved.date,
      amount: saved.amount,
      date: saved.date,
      suggested: !providerSource.weak && !replace && distance === 0 && named,
      ...(replace && {
        replacement: true,
        blocked: !replacementAllowed(db, saved, row),
        revision: replacementRevision(db, saved),
      }),
    });
  }
  if (providerSource.key?.startsWith("wealthsimple:chequing:") && !original.pending && posted(original)) {
    candidates.push(...wealthsimpleComponents(original, nearby));
  }
  if (/chexy/i.test(original.originalStatement || "")) {
    const candidatesOnDate = nearby.filter(
      (saved) =>
        saved.date === original.date &&
        Math.sign(saved.amount) === Math.sign(original.amount),
    );
    const fees = candidatesOnDate.filter(
      (saved) =>
        saved.category === "Financial Fees" ||
        /chexy.*fee|fee.*chexy/i.test(saved.originalName || saved.merchant),
    );
    for (const fee of fees)
      for (const base of candidatesOnDate) {
        if (
          base.id === fee.id ||
          base.category === "Financial Fees" ||
          base.pending ||
          fee.pending
        )
          continue;
        if (
          cents(base) + cents(fee) === cents(original) &&
          Math.abs(
            Math.round(Math.abs(base.amount) * 1.75) - Math.abs(cents(fee)),
          ) <= 1
        ) {
          if (candidates.some(candidate => candidate.ids.length === 2 &&
              candidate.ids.includes(base.id) && candidate.ids.includes(fee.id))) continue;
          candidates.push({
            ids: [base.id, fee.id],
            label: "Existing bill + separate fee · " + base.date,
            amount: base.amount + fee.amount,
            date: base.date,
          });
        }
      }
  }
  return candidates.sort(
    (a, b) =>
      Number(b.suggested) - Number(a.suggested) ||
      Number(Boolean(b.replacement)) - Number(Boolean(a.replacement)),
  );
}

function annotate(db, stage, input, visible = db.transactions) {
  if (!input?.provider) return;
  stage.provider = input.provider;
  stage.providerKind = input.kind;
  stage.providerMappings = input.mappings;
  stage.statementFingerprint = input.statementFingerprint;
  const consumed = new Set();
  for (const [i, row] of stage.rows.entries()) {
    const meta = input.meta[i];
    if (meta.raw) row.providerSource = meta;
    if (row.pulseId || row.error || row.excluded) continue;
    row.providerSource = meta;
    row.recognized = meta.investment || row.recognized;
    if (meta.excluded) {
      row.include = false;
      row.excluded = true;
      row.matchReason = "Source status is not completed or pending";
      continue;
    }
    const collection = meta.investment
      ? db.investmentActivities || []
      : db.transactions;
    const matched = collection.filter(
      (item) => item.providerKey === meta.key || hasSource(item, meta.key),
    );
    const needsReplacement =
      !meta.investment &&
      matched.some(
        (saved) =>
          cents(saved) !== cents(row.original) &&
          visible.some((item) => item.id === saved.id && !item.scopePartial) &&
          pendingEvidence(db, saved, row),
      );
    if (
      !needsReplacement &&
      (matched.length ||
        consumed.has(meta.key) ||
        (meta.legacyReplay && known(db, meta.legacyKey)))
    ) {
      row.duplicate = true;
      row.include = false;
      continue;
    }
    consumed.add(meta.key);
    if (meta.weak) {
      row.transaction.dedupeKey = fingerprint(["statement-row", meta.key]);
      row.duplicate = false;
      row.include = true;
    }
    if (meta.investment || (row.duplicate && !needsReplacement)) continue;
    // A funded purchase may sit wholly or partly in another owner's allocation.
    // Check its original statement identity without returning that allocation.
    const scopedOverlap = meta.weak && meta.legacyKey && db.transactions.some(saved =>
      saved.splits?.length && hasSource(saved,meta.legacyKey) &&
      saved.date===row.original.date && cents(saved)===cents(row.original) &&
      sameAccount(db,row.transaction,saved) &&
      ownerSignature(db,saved)===ownerSignature(db,row.transaction) &&
      !visible.some(item=>item.id===saved.id && !item.scopePartial));
    if (scopedOverlap) {
      row.include=false;
      row.excluded=true;
      row.error="This bank row may overlap a saved allocation. Choose Everyone in Import for and keep the original account and owner.";
      continue;
    }
    const candidates = candidateMatches(db, row, visible).filter(
      (candidate) =>
        !needsReplacement ||
        (candidate.replacement &&
          matched.some((saved) => saved.id === candidate.ids[0])),
    );
    if (needsReplacement) {
      row.duplicate = false;
      row.sameSourceReplacement = true;
    }
    if (candidates.length) {
      row.existingCandidates = candidates.slice(0, 20);
      row.existingReviewRequired = true;
      row.include = false;
      row.possibleMatches = [
        ...new Set(candidates.flatMap((candidate) => candidate.ids)),
      ];
      row.matchReason = candidates.some((candidate) => candidate.replacement)
        ? "Compare the posted charge with the pending authorization before replacing it."
        : "Compare the saved transaction with this statement before deciding whether it is a separate purchase.";
    }
  }
}

function choose(db, stage, decisions, visible = db.transactions) {
  if (stage.status !== "staged" || !Array.isArray(decisions))
    throw Error("Choose matching decisions for a staged import.");
  const permitted = new Set(
    visible.filter((row) => !row.scopePartial).map((row) => row.id),
  );
  const seen = new Set();
  const decisionsByRow = new Map(stage.rows.map((row) => [row.id, row]));
  const planned = decisions.map((decision) => {
    const row = decisionsByRow.get(decision.rowId);
    if (
      !row?.existingReviewRequired ||
      !["match", "new", "skip"].includes(decision.choice) ||
      seen.has(row.id)
    )
      throw Error("Invalid matching decision.");
    seen.add(row.id);
    if (decision.choice === "new" && row.sameSourceReplacement)
      throw Error(
        "This source identifies the same saved transaction. Confirm its replacement or skip the row.",
      );
    const candidate =
      decision.choice === "match"
        ? row.existingCandidates[decision.candidateIndex]
        : null;
    if (
      decision.choice === "match" &&
      (!candidate ||
        candidate.blocked ||
        candidate.ids.some((id) => !permitted.has(id)))
    )
      throw Error("Choose a saved match in this owner view.");
    return { row, decision, candidate };
  });
  const occupied = new Set(
    stage.rows
      .filter((row) => !seen.has(row.id) && row.existingDecision === "match")
      .flatMap((row) => row.matchedExistingIds || []),
  );
  for (const { candidate } of planned)
    for (const id of candidate?.ids || []) {
      if (occupied.has(id))
        throw Error(
          "A saved transaction cannot match more than one source row. Keep the additional purchase separate.",
        );
      occupied.add(id);
    }
  for (const { row, decision, candidate } of planned) {
    row.existingDecision = decision.choice;
    row.matchedExistingIds = candidate?.ids || [];
    row.include = decision.choice === "new" && !row.error && !row.excluded;
  }
}

function plan(db, stage, visible = db.transactions) {
  const consolidated = consolidatedSources(db, visible);
  const permitted = new Set(
    visible.filter((row) => !row.scopePartial).map((row) => row.id),
  );
  const byId = new Map(
    db.transactions
      .filter((row) => permitted.has(row.id))
      .map((row) => [row.id, row]),
  );
  const bindings = [],
    used = new Set(),
    usedKeys = new Set();
  for (const row of stage.rows) {
    if (row.include && !row.duplicate && isConsolidated(db, consolidated, row))
      throw Error("This source has already been consolidated. Prepare a fresh preview.");
    if (row.existingReviewRequired && !row.existingDecision)
      throw Error("Review possible existing transactions before saving.");
    if (row.sameSourceReplacement && row.existingDecision === "new")
      throw Error("Review the posted replacement before saving.");
    if (
      !row.existingReviewRequired &&
      !row.captureReviewRequired &&
      row.include &&
      !row.error &&
      !row.duplicate &&
      row.providerSource &&
      !row.providerSource.investment &&
      !known(db, row.providerSource.key) &&
      candidateMatches(db, row, visible).length
    )
      throw Error(
        "A new possible saved match appeared after this preview. Prepare a fresh review.",
      );
    if (row.existingDecision !== "match") continue;
    const targets = row.matchedExistingIds.map((id) => byId.get(id));
    const candidate = row.existingCandidates?.find(
      (item) =>
        item.ids.length === targets.length &&
        item.ids.every((id, index) => id === row.matchedExistingIds[index]),
    );
    if (!targets.length || targets.some((item) => !item))
      throw Error("A selected saved match changed. Prepare a fresh preview.");
    if (candidate?.replacement) {
      if (
        targets.length !== 1 ||
        !replacementAllowed(db, targets[0], row) ||
        replacementRevision(db, targets[0]) !== candidate.revision
      )
        throw Error(
          "The pending authorization changed. Prepare a fresh preview.",
        );
    } else if (
      targets.some(
        (item) =>
          !sameAccount(db, row.transaction, item) ||
          ownerSignature(db, item) !== ownerSignature(db, row.transaction) ||
          daysApart(item.date, row.original?.date || row.transaction.date) > 3,
      ) ||
      targets.reduce((sum, item) => sum + cents(item), 0) !==
        cents(row.original || row.transaction)
    ) {
      throw Error("A selected saved match changed. Prepare a fresh preview.");
    }
    const key = row.providerSource.key;
    assertSourceTarget(db, key, targets);
    if (usedKeys.has(key))
      throw Error("This source row can only be matched once.");
    usedKeys.add(key);
    for (const transaction of targets) {
      if (used.has(transaction.id))
        throw Error(
          "A saved transaction is matched more than once. Review the choices.",
        );
      used.add(transaction.id);
      bindings.push({
        transaction,
        key,
        ...(candidate?.replacement && { replacement: row }),
      });
    }
  }
  return bindings;
}

function apply(db, stage, bindings) {
  let replacements = 0;
  for (const { transaction, key, replacement } of bindings) {
    transaction.importSources ||= [];
    if (!transaction.importSources.some((source) => source.key === key))
      transaction.importSources.push({
        key,
        provider: stage.provider,
        importId: stage.id,
      });
    if (replacement) {
      const { original } = replacement;
      transaction.pendingAuthorization = {
        amount: transaction.amount,
        date: transaction.date,
        merchant: transaction.originalName || transaction.merchant,
        statement: transaction.originalStatement,
        account: transaction.account,
        accountId: transaction.accountId,
        person: transaction.person,
      };
      transaction.amount = original.amount;
      confirm(transaction, original);
      replacements++;
    }
  }
  for (const mapping of stage.providerMappings || []) {
    const account = db.accounts.find((item) => item.id === mapping.accountId);
    if (!account) throw Error("Mapped account no longer exists.");
    account.sourceIdentifiers ||= [];
    if (
      !account.sourceIdentifiers.some(
        (item) =>
          item.provider === mapping.provider &&
          item.kind === mapping.kind &&
          item.source === mapping.source,
      )
    )
      account.sourceIdentifiers.push({ ...mapping });
  }
  return replacements;
}

function hasSource(transaction, key) {
  return (
    transaction.monarchId === key ||
    transaction.importSources?.some((source) => source.key === key)
  );
}

function assertSourceTarget(db, key, targets) {
  const saved = db.transactions.filter((transaction) =>
    hasSource(transaction, key),
  );
  if (
    saved.length &&
    (saved.length !== targets.length ||
      !saved.every((transaction) => targets.includes(transaction)))
  )
    throw Error(
      "This source row was already saved to a different transaction. Prepare a fresh review.",
    );
}

function known(db, key) {
  return db.transactions.some((transaction) => hasSource(transaction, key));
}

function statementIdentity(db, stage) {
  const rows = stage.rows.map(({ original }) => [
    db.accounts.find((account) => matches(account, original.account))?.id ||
      original.account,
    original.date,
    original.bankPostedDate,
    original.amount,
    original.originalStatement || original.merchant,
    original.monarchId,
    original.sourceOwner || original.person,
    original.sourceHasPending,
    original.pending,
  ]);
  return fingerprint([stage.filename, rows]);
}

function bankInput(db, stage, evidence) {
  const statementFingerprint = statementIdentity(db, stage);
  const legacyReplay = (db.transactionImports || []).some(
    (prior) =>
      prior.status === "committed" &&
      prior.provider === "bank" &&
      !prior.statementFingerprint &&
      prior.filename === stage.filename &&
      prior.rows?.length === stage.rows.length &&
      statementIdentity(db, prior) === statementFingerprint,
  );
  const counts = new Map();
  return {
    provider: "bank",
    kind: "transactions",
    mappings: [],
    statementFingerprint,
    meta: stage.rows.map(({ original }, index) => {
      const accountId = db.accounts.find((account) =>
        matches(account, original.account),
      )?.id;
      const signature = JSON.stringify([
        accountId || original.account,
        original.date,
        original.amount,
        original.originalStatement || original.merchant,
      ]);
      const hash = createHash("sha256").update(signature).digest("hex");
      const ordinal = (counts.get(hash) || 0) + 1;
      counts.set(hash, ordinal);
      const legacyKey = "bank-row:" + hash + ":" + ordinal;
      const raw = evidence?.[index];
      return original.monarchId
        ? { key: original.monarchId, accountId, investment: false, raw }
        : {
            key: legacyKey + ":statement:" + statementFingerprint,
            legacyKey,
            legacyReplay,
            weak: true,
            accountId,
            investment: false,
            raw,
          };
    }),
  };
}

function wealthsimpleStatementInput(db, stage, input) {
  if (input.kind === "investment") return input;
  const statementFingerprint = statementIdentity(db, stage);
  const legacyReplay = (db.transactionImports || []).some(
    (prior) =>
      prior.status === "committed" &&
      prior.provider === input.provider &&
      !prior.statementFingerprint &&
      prior.filename === stage.filename &&
      prior.rows?.length === stage.rows.length &&
      statementIdentity(db, prior) === statementFingerprint,
  );
  return {
    ...input,
    statementFingerprint,
    meta: input.meta.map((meta) => ({
      ...meta,
      legacyKey: meta.key,
      legacyReplay,
      weak: true,
      key: meta.key + ":statement:" + statementFingerprint,
    })),
  };
}

function comparisons(stage, visible) {
  const byId = new Map(
    visible.filter((row) => !row.scopePartial).map((row) => [row.id, row]),
  );
  return stage.rows
    .filter((row) => row.existingReviewRequired)
    .map((row) => ({
      rowId: row.id,
      candidates: row.existingCandidates.map((candidate) => ({
        transactions: candidate.ids
          .map((id) => byId.get(id))
          .filter(Boolean)
          .map((saved) => ({
            id: saved.id,
            merchant: saved.displayName || saved.merchant,
            originalStatement:
              saved.originalStatement || saved.originalName || saved.merchant,
            date: saved.date,
            bankPostedDate: saved.bankPostedDate,
            pending: saved.pending,
            amount: saved.amount,
            account: saved.account,
            person: saved.person,
            owners: saved.owners,
            category: saved.category,
            tags: saved.tags || "",
            notes: saved.notes || "",
            splits: saved.splits || [],
          })),
      })),
    }));
}

function bulkDecisions(stage, action) {
  if (!["match", "new", "skip"].includes(action))
    throw Error("Choose a bulk decision.");
  const pending = stage.rows.filter(
    (row) => row.existingReviewRequired && !row.existingDecision,
  );
  if (action !== "match")
    return pending
      .filter((row) => action === "skip" || !row.sameSourceReplacement)
      .map((row) => ({ rowId: row.id, choice: action }));
  const occupied = new Set(
    stage.rows
      .filter((row) => row.existingDecision === "match")
      .flatMap((row) => row.matchedExistingIds || []),
  );
  const counts = new Map();
  for (const row of pending)
    for (const candidate of row.existingCandidates)
      for (const id of candidate.ids) counts.set(id, (counts.get(id) || 0) + 1);
  return pending
    .filter(
      (row) =>
        row.existingCandidates.length === 1 &&
        !row.existingCandidates[0].replacement &&
        row.existingCandidates[0].suggested !== false &&
        row.existingCandidates[0].ids.every(
          (id) => !occupied.has(id) && counts.get(id) === 1,
        ),
    )
    .map((row) => ({ rowId: row.id, choice: "match", candidateIndex: 0 }));
}

module.exports = {
  annotate,
  choose,
  plan,
  apply,
  known,
  bankInput,
  wealthsimpleStatementInput,
  comparisons,
  bulkDecisions,
  consolidatedSources,
  isConsolidated,
};
