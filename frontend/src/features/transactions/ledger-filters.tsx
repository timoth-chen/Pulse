import { X } from "lucide-react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";

const fields = [
  ["q", "searchBox", "Search"],
  ["category", "fCategory", "Category"],
  ["person", "fPerson", "Owner"],
  ["account", "fAccount", "Account"],
  ["minAmount", "txMinAmount", "Minimum"],
  ["maxAmount", "txMaxAmount", "Maximum"],
  ["from", "txFrom", "From"],
  ["to", "txTo", "To"],
  ["review", "txReview", "Review"],
  ["status", "txStatus", "Status"],
] as const;

const facetLabels: Record<string, string> = {
  categories: "Categories",
  merchants: "Merchants",
  accounts: "Accounts",
  tags: "Tags",
  goals: "Goals",
  owners: "Owners",
};

type Context = {
  facets: Record<string, string[]>;
  merchant: string;
  categoryGroup: string;
  range?: { from: string; to: string } | null;
};
type Actions = {
  readContext: () => Context;
  applySavedContext: (
    context: Pick<Context, "merchant" | "range" | "facets">,
  ) => void;
  closeInsight: () => void;
  clearMerchant: () => void;
  clearRange: () => void;
  clearFacet: (key: string, value: string) => void;
  clearCategoryInsight: () => void;
  refresh: () => void;
  reset: () => void;
};

export function connectLedgerFilters(
  host: HTMLElement,
  review: HTMLElement,
  actions: Actions,
) {
  const root = createRoot(host);
  const control = (id: string) =>
    document.getElementById(id) as HTMLInputElement | HTMLSelectElement;
  return {
    applySaved(saved: Record<string, string>, refresh = true) {
      let facets: Record<string, string[]> = {};
      try {
        const parsed: unknown = JSON.parse(saved.facets || "{}");
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          facets = Object.fromEntries(
            Object.entries(parsed).filter(
              ([, value]) =>
                Array.isArray(value) &&
                value.every((item) => typeof item === "string"),
            ),
          );
        }
      } catch {
        // Older saved views may have no valid facet payload.
      }
      actions.applySavedContext({
        merchant: saved.merchant || "",
        range:
          saved.chartFrom && saved.chartTo
            ? { from: saved.chartFrom, to: saved.chartTo }
            : null,
        facets,
      });
      for (const [key, id] of fields) control(id).value = saved[key] || "";
      control("txSort").value = saved.sort || "date-desc";
      if (!control("txSort").value) control("txSort").value = "date-desc";
      if (saved.includePending !== undefined) {
        const pending = control("summaryIncludePending");
        if (pending instanceof HTMLInputElement)
          pending.checked = saved.includePending === "true";
      }
      if (refresh) actions.refresh();
    },
    params() {
      const { merchant, categoryGroup, facets, range } = actions.readContext();
      return new URLSearchParams({
        ...Object.fromEntries(
          fields.map(([key, id]) => [key, control(id).value]),
        ),
        merchant,
        categoryGroup,
        sort: control("txSort").value,
        includePending: String(
          (control("summaryIncludePending") as HTMLInputElement).checked,
        ),
        chartFrom: range?.from ?? "",
        chartTo: range?.to ?? "",
        facets: JSON.stringify(facets),
      });
    },
    render() {
      const { facets, merchant, range } = actions.readContext();
      const chips = fields.flatMap(([, id, label]) => {
        const element = control(id);
        if (!element.value) return [];
        const name =
          element instanceof HTMLSelectElement
            ? (element.selectedOptions[0]?.textContent ?? element.value)
            : element.value;
        return [
          {
            key: id,
            label: `${label}: ${name}`,
            clear() {
              element.value = "";
              if (id === "fCategory") actions.clearCategoryInsight();
              if (id === "searchBox") actions.clearMerchant();
            },
          },
        ];
      });
      const active = [
        ...chips,
        ...Object.entries(facets).flatMap(([key, values]) =>
          values.map((value) => ({
            key: JSON.stringify([key, value]),
            label: `${facetLabels[key] ?? key}: ${key === "goals" ? "Linked goal" : value}`,
            clear: () => actions.clearFacet(key, value),
          })),
        ),
        ...(merchant && !control("searchBox").value
          ? [
              {
                key: "merchantInsight",
                label: `Merchant: ${merchant}`,
                clear: actions.closeInsight,
              },
            ]
          : []),
        ...(range
          ? [
              {
                key: "chartRange",
                label: `Period: ${range.from} – ${range.to}`,
                clear: actions.clearRange,
              },
            ]
          : []),
      ];
      review.setAttribute(
        "aria-pressed",
        String(control("txReview").value === "needs-review"),
      );
      root.render(
        active.length > 0 && (
          <div className="tw:my-3 tw:flex tw:flex-wrap tw:items-center tw:gap-2">
            {active.map(({ key, label, clear }) => (
              <Button
                key={key}
                type="button"
                size="compact"
                variant="outline"
                className="tw:h-auto tw:min-h-8 tw:max-w-full tw:whitespace-normal tw:wrap-anywhere"
                aria-label={`Remove filter ${label}`}
                onClick={() => {
                  clear();
                  actions.refresh();
                }}
              >
                {label} <X aria-hidden size={13} />
              </Button>
            ))}
            <Button
              id="clearAllTxFilters"
              type="button"
              size="compact"
              variant="link"
              onClick={actions.reset}
            >
              Clear all
            </Button>
          </div>
        ),
      );
      return active.length ? String(active.length) : "";
    },
  };
}
