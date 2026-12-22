import type { BudgetSnapshot } from "./plan";
import type * as Budget from "./workspace";

type History = Extract<
  NonNullable<Parameters<ReturnType<typeof Budget.mountBudgetYear>>[0]>,
  { months: unknown }
>["months"];
type DrawRows = ReturnType<typeof Budget.mountBudgetCategoryRows>;
type PlanOptions = Parameters<typeof Budget.createBudgetPlanController>[0];
type Scope = {
  profile: string;
  owner: string;
  person: string;
  version: number;
};

function element<Node extends HTMLElement = HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`The Budget workspace is missing ${id}.`);
  return node as Node;
}

export function createBudgetLifecycle({
  scope,
  active,
  today,
  categories,
  ...controls
}: Omit<PlanOptions, "session" | "status" | "refresh"> & {
  scope: () => Scope | undefined;
  active: () => boolean;
  today: () => string;
  categories: () => void;
}) {
  const monthField = element<HTMLInputElement>("budgetMonth");
  monthField.value = today().slice(0, 7);
  const status = element("budgetWorkspaceStatus");
  const yearDisclosure = element<HTMLDetailsElement>("budgetYearReview");
  const showEmpty = element<HTMLButtonElement>("budgetShowEmpty");
  let loaded: BudgetSnapshot | undefined;
  let plan: ReturnType<typeof Budget.createBudgetPlanController> | undefined;
  let rowView: DrawRows | undefined;
  let summaryView: ReturnType<typeof Budget.mountBudgetSummary> | undefined;
  let monthView: ReturnType<typeof Budget.mountBudgetMonth> | undefined;
  let yearView: ReturnType<typeof Budget.mountBudgetYear> | undefined;
  let actionsView: ReturnType<typeof Budget.mountBudgetActions> | undefined;
  let request = 0;
  let yearRequest = 0;
  let showEmptyCategories = false;
  let activeSelection: string | undefined;

  function session() {
    const ownerScope = scope();
    if (!ownerScope || !active()) return;
    const month = monthField.value;
    return {
      month,
      ...ownerScope,
      current: () => {
        const now = scope();
        return (
          active() &&
          now?.profile === ownerScope.profile &&
          now.version === ownerScope.version &&
          now.owner === ownerScope.owner &&
          monthField.value === month
        );
      },
    };
  }

  function render(data: BudgetSnapshot) {
    if (!rowView) return;
    loaded = data;
    plan?.render(data, rowView, showEmptyCategories);
    summaryView?.({ data });
  }

  function renderActions(loaded: boolean) {
    actionsView?.({
      source: controls.reviews.sources,
      reorder: () => plan?.reorder(),
      categories,
      allocate: () => plan?.add(element("budgetWorkspaceTable")),
      loaded,
      past: monthField.value < today().slice(0, 7),
    });
  }

  function clear() {
    request++;
    yearRequest++;
    loaded = undefined;
    controls.reviews.clear();
    plan?.clear();
    rowView?.(null);
    summaryView?.(null);
    yearView?.(null);
    renderActions(false);
  }

  function chooseMonth(value: string) {
    if (value === monthField.value) return;
    monthField.value = value;
    void enter();
  }

  async function enter() {
    const capture = session();
    if (!capture) return;
    const { month, profile, owner } = capture;
    const selection = JSON.stringify([profile, owner, month]);
    if (selection !== activeSelection) {
      clear();
      activeSelection = selection;
    }
    const generation = ++request;
    const current = () => generation === request && capture.current();
    try {
      status.textContent = "Loading budget…";
      const module = await import("./workspace");
      if (!current()) return;
      plan ??= module.createBudgetPlanController({
        ...controls,
        status,
        session,
        refresh: enter,
      });
      summaryView ??= module.mountBudgetSummary(
        element("budgetWorkspaceSummary"),
      );
      monthView ??= module.mountBudgetMonth(element("budgetMonthSlot"));
      actionsView ??= module.mountBudgetActions(element("budgetActions"));
      rowView ??= module.mountBudgetCategoryRows(
        element("budgetWorkspaceTable"),
      );
      monthView(month, chooseMonth);
      renderActions(false);
      const query = new URLSearchParams({ month, date: today() });
      const data = await module.readBudget<BudgetSnapshot>(
        profile,
        owner,
        `/api/budget-workspace?${query}`,
        controls.read,
      );
      if (!current()) return;
      status.textContent = "";
      render(data);
      renderActions(true);
      if (yearDisclosure.open) void reviewYear();
    } catch (error) {
      if (current())
        status.textContent =
          error instanceof Error ? error.message : String(error);
    }
  }

  async function reviewYear() {
    const capture = session();
    if (!capture || !yearDisclosure.open) return;
    const generation = ++yearRequest;
    const current = () =>
      generation === yearRequest && capture.current() && yearDisclosure.open;
    const year = capture.month.slice(0, 4);
    try {
      const { mountBudgetYear, readBudget } = await import("./workspace");
      if (!current()) return;
      yearView ??= mountBudgetYear(element("budgetYearTable"));
      const { months } = await readBudget<{ months: History }>(
        capture.profile,
        capture.owner,
        `/api/budget-workspace/history?year=${year}`,
        controls.read,
      );
      if (current()) yearView({ months, navigate: chooseMonth });
    } catch (error) {
      if (current())
        yearView?.({
          error: error instanceof Error ? error.message : String(error),
        });
    }
  }

  monthField.onchange = enter;
  yearDisclosure.ontoggle = reviewYear;
  showEmpty.onclick = () => {
    showEmptyCategories = !showEmptyCategories;
    showEmpty.textContent = showEmptyCategories
      ? "Hide empty categories"
      : "Show categories with no plan or activity";
    if (loaded) render(loaded);
  };

  document.addEventListener("pulse-bill-saved", () => {
    if (active()) void enter();
  });

  return { clear, enter };
}
