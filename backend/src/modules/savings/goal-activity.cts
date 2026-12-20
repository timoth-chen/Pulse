type Goal = {
  id: string;
  person?: string;
  name: string;
  currentAmount: number | string;
};
type Account = { id: string; name: string; person?: string };
type Input = Partial<
  Record<
    | "date"
    | "amount"
    | "accountId"
    | "note"
    | "merchant"
    | "category"
    | "person",
    unknown
  >
>;
type Id = () => string;

const round = (value: unknown) => Math.round((Number(value) || 0) * 100) / 100;
const validDate = (value: unknown): value is string =>
  typeof value === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

function prepareAllocation(
  goal: Goal | undefined,
  account: Account | undefined,
  body: Input,
  id: Id,
) {
  const amount = Math.round(Number(body.amount) * 100) / 100;
  const date = String(body.date || "");
  if (
    !goal ||
    !Number.isFinite(amount) ||
    amount === 0 ||
    Math.abs(amount) > 1e12 ||
    !validDate(date)
  ) {
    throw new Error("Enter a valid goal, date and nonzero contribution.");
  }
  if (Number(goal.currentAmount) + amount < 0)
    throw new Error("A withdrawal cannot exceed this goal’s balance.");
  if (body.accountId && !account) throw new Error("Account not found.");
  return {
    goalAmount: round(Number(goal.currentAmount) + amount),
    event: {
      id: id(),
      goalId: goal.id,
      person: goal.person || "",
      date,
      amount: round(amount),
      accountId: account?.id || "",
      note: String(body.note || "").slice(0, 2000),
      kind: amount > 0 ? "contribution" : "withdrawal",
    },
  };
}

function preparePurchase(
  goal: Goal,
  account: Account | undefined,
  body: Input,
  actor: string,
  id: Id,
  now: () => string,
) {
  const amount = round(body.amount);
  const { merchant, date, category } = body;
  if (
    !account ||
    !Number.isFinite(Number(body.amount)) ||
    amount <= 0 ||
    amount > round(goal.currentAmount)
  )
    throw new Error(
      "Choose an account and an amount within the goal’s available balance.",
    );
  if (
    typeof merchant !== "string" ||
    !merchant.trim() ||
    typeof category !== "string" ||
    !category.trim() ||
    !validDate(date)
  )
    throw new Error("Enter a merchant, category and valid date.");
  const transactionId = id();
  return {
    goalAmount: round(Number(goal.currentAmount) - amount),
    transaction: {
      id: transactionId,
      date,
      merchant: merchant.trim(),
      category: category.trim(),
      account: account.name,
      accountId: account.id,
      person:
        (typeof body.person === "string" && body.person) ||
        goal.person ||
        account.person ||
        actor,
      amount: -amount,
      notes: `Spent from goal: ${goal.name}`,
      goalId: goal.id,
      isTransfer: false,
      source: "manual",
      addedBy: actor,
      createdAt: now(),
      dedupeKey: transactionId,
    },
    event: {
      id: id(),
      goalId: goal.id,
      person: goal.person || "",
      date,
      amount: -amount,
      kind: "purchase",
      transactionId,
      accountId: account.id,
      note: merchant,
    },
  };
}

module.exports = { prepareAllocation, preparePurchase };
