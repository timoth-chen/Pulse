import { sections } from "../../../../shared/budget-expense-sections.mjs";
import { describe } from "./progress-model.mjs";
import type * as Budget from "./workspace";

type Summary = NonNullable<
  Parameters<ReturnType<typeof Budget.mountBudgetSummary>>[0]
>["data"];
type History = Extract<
  NonNullable<Parameters<ReturnType<typeof Budget.mountBudgetYear>>[0]>,
  { months: unknown }
>["months"];
type DrawRows = ReturnType<typeof Budget.mountBudgetCategoryRows>;
type Actions = Omit<
  Parameters<ReturnType<typeof Budget.mountBudgetActions>>[0],
  "past" | "loaded"
>;
type Scope = { profile: string; owner: string; version: number };

function element<Node extends HTMLElement = HTMLElement>(id: string) {
  const node = document.getElementById(id);
  if (!node) throw new Error(`The Budget workspace is missing ${id}.`);
  return node as Node;
}

export function createBudgetLifecycle<Data extends Summary>({
  scope,
  active,
  today,
  read,
  actions,
  publish,
  reset,
}: {
  scope: () => Scope | undefined;
  active: () => boolean;
  today: () => string;
  read: <Response>(url: string) => Promise<Response>;
  actions: Actions;
  publish: (data: Data, draw: DrawRows) => void;
  reset: () => void;
}) {
  const monthField = element<HTMLInputElement>("budgetMonth");
  const status = element("budgetWorkspaceStatus");
  const yearDisclosure = element<HTMLDetailsElement>("budgetYearReview");
  const showEmpty = element<HTMLButtonElement>("budgetShowEmpty");
  let loaded: Data | undefined;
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
          monthField.value === month
        );
      },
    };
  }

  function render(data: Data) {
    if (!rowView) return;
    loaded = data;
    publish(data, rowView);
    summaryView?.({ data });
  }

  function renderActions(loaded: boolean) {
    actionsView?.({
      ...actions,
      loaded,
      past: monthField.value < today().slice(0, 7),
    });
  }

  function clear() {
    request++;
    yearRequest++;
    loaded = undefined;
    reset();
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
      const data = await module.readBudget<Data>(
        profile,
        owner,
        `/api/budget-workspace?${query}`,
        read,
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
        read,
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

  return {
    clear,
    enter,
    progress: describe,
    sections,
    refreshPresentation() {
      if (loaded) render(loaded);
    },
    get data() {
      return loaded;
    },
    get showEmpty() {
      return showEmptyCategories;
    },
  };
}
