import { Plus } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { Menu, MenuActions, menuItemClass } from "../../components/ui/menu";
import type { openRuleEditor } from "./rule-editor";

type RuleDraft = Parameters<typeof openRuleEditor>[0];
type Matcher = NonNullable<RuleDraft["match"]>;
type Actions = NonNullable<RuleDraft["set"]>;
type RuleValue = Matcher[string] | Actions[string];
type Rule = {
  id: string;
  name: string;
  enabled: boolean;
  match: Matcher;
  set: Actions;
  split?: RuleDraft["split"];
};
const fieldLabels: Record<string, string> = {
  merchant: "Original statement",
  merchantName: "Merchant",
  person: "Owner",
  amount: "Amount",
  hidden: "Hidden",
  reviewed: "Reviewed",
  goalId: "Savings goal",
};
function describe(fields: Record<string, RuleValue>) {
  return Object.entries(fields)
    .map(([key, value]) => {
      const name =
        fieldLabels[key] || key.charAt(0).toUpperCase() + key.slice(1);
      if (typeof value !== "object")
        return `${name} ${value === true ? "yes" : value === false ? "no" : value}`;
      const operator = value.operator
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .toLowerCase();
      const direction =
        "direction" in value && value.direction !== "any"
          ? `${value.direction} `
          : "";
      const upper =
        "upper" in value && value.upper !== undefined ? `–${value.upper}` : "";
      return `${name} ${direction}${operator} ${value.value}${upper}`;
    })
    .join(" · ");
}

type RuleActions = {
  edit: (rule?: Rule) => void;
  preview: (id: string) => void;
  toggle: (rule: Rule) => Promise<void>;
  remove: (id: string) => Promise<void>;
};
function Rules({
  initial,
  actions,
}: {
  initial: Rule[];
  actions: RuleActions;
}) {
  const [rules, setRules] = useState(initial);
  const [deletion, setDeletion] = useState<Rule>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function change(
    action: () => Promise<void>,
    update: (rows: Rule[]) => Rule[],
  ) {
    setBusy(true);
    setError("");
    try {
      await action();
      setRules(update);
      setDeletion(undefined);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section
      className="pulse-dashboard-ui tw:grid tw:gap-3"
      aria-labelledby="rules-heading"
    >
      <div className="tw:flex tw:items-center tw:justify-between tw:gap-2">
        <h2 className="pulse-heading" id="rules-heading">
          Transaction rules
        </h2>
        <Button variant="outline" onClick={() => actions.edit()}>
          <Plus aria-hidden /> Create rule
        </Button>
      </div>
      <p className="tw:m-0 tw:text-sm tw:text-subtle">
        Active rules run in order on future imports. Preview separately to apply
        a rule to saved transactions.
      </p>
      <ol
        className="tw:m-0 tw:list-none tw:divide-y tw:divide-line tw:p-0"
        aria-label="Rules in priority order"
      >
        {rules.map((rule, index) => (
          <li
            key={rule.id}
            className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center tw:gap-2 tw:py-2"
          >
            <div className="tw:min-w-0">
              <p className="tw:m-0 tw:wrap-anywhere">
                <strong>{rule.name}</strong>{" "}
                <span className="tw:text-xs tw:text-subtle">
                  · Priority {index + 1} · {rule.enabled ? "Active" : "Paused"}
                </span>
              </p>
              <p className="tw:m-0 tw:wrap-anywhere tw:text-sm">
                {describe(rule.match)}
              </p>
              <p className="tw:m-0 tw:wrap-anywhere tw:text-sm tw:text-subtle">
                {[
                  describe(rule.set),
                  rule.split &&
                    `${rule.split.baseCategory} and ${rule.split.feeCategory} split`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <div className="tw:flex tw:items-center">
              <Button
                variant="ghost"
                size="compact"
                onClick={() => actions.preview(rule.id)}
              >
                Preview
                <span className="tw:sr-only">
                  {" "}
                  {rule.name} on saved transactions
                </span>
              </Button>
              <MenuActions label={`Actions for ${rule.name}`}>
                <Menu.Item
                  className={menuItemClass}
                  onClick={() => actions.edit(rule)}
                >
                  Edit rule
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  disabled={busy}
                  onClick={() =>
                    void change(
                      () => actions.toggle(rule),
                      (rows) =>
                        rows.map((row) =>
                          row.id === rule.id
                            ? { ...row, enabled: !row.enabled }
                            : row,
                        ),
                    )
                  }
                >
                  {rule.enabled ? "Pause" : "Enable"}
                </Menu.Item>
                <Menu.Item
                  className={menuItemClass}
                  disabled={busy}
                  onClick={() => {
                    setError("");
                    setDeletion(rule);
                  }}
                >
                  Delete rule
                </Menu.Item>
              </MenuActions>
            </div>
          </li>
        ))}
      </ol>
      {!rules.length && <p>No rules yet.</p>}
      {error && !deletion && <p role="alert">{error}</p>}
      {deletion && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) setDeletion(undefined);
          }}
        >
          <DialogContent>
            <DialogTitle>Delete {deletion.name}?</DialogTitle>
            <DialogDescription>
              This rule will stop running on future imports. Saved transactions
              retain their current values.
            </DialogDescription>
            {error && <p role="alert">{error}</p>}
            <div className="tw:flex tw:gap-2">
              <Button
                variant="outline"
                className="tw:text-negative"
                disabled={busy}
                onClick={() =>
                  void change(
                    () => actions.remove(deletion.id),
                    (rows) => rows.filter((row) => row.id !== deletion.id),
                  )
                }
              >
                Delete rule
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => setDeletion(undefined)}
              >
                Cancel
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </section>
  );
}
export function mountRules(
  element: HTMLElement,
  rules: Rule[],
  actions: RuleActions,
) {
  const root = createRoot(element);
  root.render(<Rules initial={rules} actions={actions} />);
  return () => root.unmount();
}
