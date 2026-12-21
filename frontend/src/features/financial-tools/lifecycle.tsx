import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { createRoot } from "react-dom/client";
import { dateText, today } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import type { mountPurchaseSavings } from "./purchase-savings";
import type { mountFinancialCalculators } from "./workspace-calculators";

const tools = [
  {
    key: "forecast",
    label: "Savings forecast",
    help: "Project contributions and assumed growth over multiple years.",
  },
  {
    key: "salary",
    label: "Income & tax",
    help: "Compare a salary change by adjusting annual gross pay, deductions and pay frequency.",
  },
  {
    key: "cpp",
    label: "CPP & EI",
    help: "Estimate when payroll deductions reach their yearly limits. Review the pensionable earnings and contribution fields against your latest pay stub.",
  },
  {
    key: "room",
    label: "TFSA & FHSA room",
    help: "Enter the opening room you verified, then add this year’s contributions and applicable withdrawals or transfers.",
  },
  {
    key: "saving",
    label: "Save for a purchase",
    help: "Enter the purchase total, how much you’ve set aside, and the number of months you have to save.",
  },
] as const;
type Tool = (typeof tools)[number]["key"];
type Calculator = ReturnType<typeof mountFinancialCalculators>;
type CalculatorContext = NonNullable<Parameters<Calculator>[0]>;
type Purchase = ReturnType<typeof mountPurchaseSavings>;
type PurchaseContext = NonNullable<Parameters<Purchase>[0]>;
type Scope = {
  profile: string;
  owner: string;
  person: string;
  ownerName: string;
  label: string;
  version: number;
};
type PayrollRecord = {
  payDate: string;
  employer: string;
  current: { gross: number };
  ytd: Record<string, number | null | undefined>;
  frequency?: number;
};
type Request = <T>(
  path: string,
  options?: { signal: AbortSignal },
) => Promise<T>;

export function createToolsLifecycle({
  navigation,
  ownerNote,
  instructions,
  panels,
  calculator,
  calculatorError,
  purchaseRoot,
  purchaseError,
  forecast,
  forecastHome,
  back,
  scope,
  active,
  payrollActive,
  read,
  saveGoal,
  loadForecast,
  leaveForecast,
  goTools,
  changed,
}: {
  navigation: HTMLElement;
  ownerNote: HTMLElement;
  instructions: HTMLElement;
  panels: Record<Tool, HTMLElement>;
  calculator: HTMLElement;
  calculatorError: HTMLElement;
  purchaseRoot: HTMLElement;
  purchaseError: HTMLElement;
  forecast: HTMLElement;
  forecastHome: HTMLElement;
  back: HTMLElement;
  scope: () => Scope | undefined;
  active: () => boolean;
  payrollActive: () => boolean;
  read: Request;
  saveGoal: (
    owner: string,
    body: Parameters<PurchaseContext["save"]>[0] & { person: string },
  ) => Promise<unknown>;
  loadForecast: () => Promise<void>;
  leaveForecast: () => void;
  goTools: () => void;
  changed: () => void;
}) {
  let selected: Tool = "salary";
  let revision = 0;
  let calculatorModule:
    | Promise<typeof import("./workspace-calculators")>
    | undefined;
  let purchaseModule: Promise<typeof import("./purchase-savings")> | undefined;
  let updateCalculator: Calculator | undefined;
  let updatePurchase: Purchase | undefined;
  let lastPurchase: PurchaseContext | undefined;
  let nav: ReturnType<typeof createRoot> | undefined;
  const loadCalculators = () =>
    (calculatorModule ??= import("./workspace-calculators").catch((reason) => {
      calculatorModule = undefined;
      throw reason;
    }));

  function paintNavigation() {
    nav ??= createRoot(navigation);
    nav.render(
      <ToggleGroup
        aria-label="Financial tools"
        value={[selected]}
        onValueChange={([value]) => {
          const choice = tools.find((tool) => tool.key === value);
          if (choice && choice.key !== selected) {
            selected = choice.key;
            void enter();
          }
        }}
        className="tw:flex tw:min-w-0 tw:flex-wrap tw:gap-1"
      >
        {tools.map((tool) => (
          <Toggle
            key={tool.key}
            value={tool.key}
            render={
              <Button
                variant={tool.key === selected ? "default" : "ghost"}
                size="compact"
                className="tw:whitespace-nowrap"
              />
            }
            data-financial-tool={tool.key}
          >
            {tool.label}
          </Toggle>
        ))}
      </ToggleGroup>,
    );
  }

  function pausePurchase() {
    if (lastPurchase) updatePurchase?.({ ...lastPurchase, active: false });
  }

  async function enter() {
    const context = scope();
    if (!context || !active()) return;
    const request = ++revision;
    const tool = selected;
    const scoped = [context.profile, context.owner] as const;
    const current = () =>
      request === revision &&
      active() &&
      tool === selected &&
      scope()?.version === context.version &&
      scope()?.profile === context.profile;
    const check = () => {
      if (!current())
        throw new Error("The owner view changed. Reopen this estimate.");
    };
    paintNavigation();
    for (const entry of tools)
      panels[entry.key].classList.toggle("hidden", entry.key !== tool);
    ownerNote.textContent = context.owner
      ? `Personal estimates for ${context.label}.`
      : "Personal scenarios. Choose an owner above to keep their inputs separate.";
    instructions.textContent =
      tools.find((entry) => entry.key === tool)?.help ?? "";
    if (tool !== "forecast" && forecast.parentElement !== forecastHome) {
      forecastHome.append(forecast);
      leaveForecast();
    }
    if (tool !== "saving") pausePurchase();
    if (tool === "saving" || tool === "forecast") updateCalculator?.(null);
    if (tool === "forecast") {
      panels.forecast.append(forecast);
      await loadForecast();
      return;
    }
    if (tool === "saving") {
      try {
        purchaseModule ??= import("./purchase-savings").catch((reason) => {
          purchaseModule = undefined;
          throw reason;
        });
        const { mountPurchaseSavings } = await purchaseModule;
        if (!current()) return;
        updatePurchase ??= mountPurchaseSavings(purchaseRoot);
        lastPurchase = {
          scope: JSON.stringify(scoped),
          active: true,
          async save(goal) {
            check();
            await saveGoal(context.owner, {
              ...goal,
              person: context.ownerName || "Household / Joint",
            });
            changed();
          },
        };
        updatePurchase(lastPurchase);
        purchaseError.textContent = "";
      } catch (reason) {
        if (current())
          purchaseError.textContent =
            reason instanceof Error
              ? reason.message
              : "The purchase estimate could not load.";
      }
      return;
    }
    panels[tool].append(calculator, calculatorError);
    calculatorError.textContent = "";
    try {
      const { mountFinancialCalculators } = await loadCalculators();
      if (!current()) return;
      updateCalculator ??= mountFinancialCalculators(calculator);
      updateCalculator({
        scope: scoped,
        owner: context.person,
        tool,
        async readPayroll(signal) {
          check();
          const [payroll, next] = await Promise.all([
            read<{
              records: Awaited<
                ReturnType<CalculatorContext["readPayroll"]>
              >["records"];
            }>("/api/payroll?year=2026", { signal }),
            read<Awaited<ReturnType<CalculatorContext["readPayroll"]>>["next"]>(
              `/api/funds-payroll-estimate?${new URLSearchParams({ owner: context.person, date: today() })}`,
              { signal },
            ),
          ]);
          check();
          return { records: payroll.records, next };
        },
        async readPortfolio(signal) {
          check();
          const result = await read<
            Awaited<ReturnType<CalculatorContext["readPortfolio"]>>
          >("/api/investments/portfolio", { signal });
          check();
          return result;
        },
      });
      calculatorError.textContent = "";
    } catch (reason) {
      if (current())
        calculatorError.textContent =
          reason instanceof Error
            ? reason.message
            : "The calculator could not load.";
    }
  }

  back.addEventListener("click", goTools);
  return {
    get selected() {
      return selected;
    },
    enter,
    leave() {
      revision++;
      if (forecast.parentElement !== forecastHome)
        forecastHome.append(forecast);
      pausePurchase();
      updateCalculator?.(null);
    },
    async openCpp(record: PayrollRecord) {
      const context = scope();
      if (!context) return;
      if (!record.payDate.startsWith("2026"))
        throw new Error(
          "The CPP calculator currently supports 2026 statements.",
        );
      const { supplyCppInputs } = await loadCalculators();
      if (
        !payrollActive() ||
        scope()?.version !== context.version ||
        scope()?.profile !== context.profile
      )
        return;
      const input: Record<string, string> = {
        gross: String(record.current.gross),
        nextDate: "",
      };
      for (const [field, key] of [
        ["cpp", "cpp"],
        ["cpp2", "cpp2"],
        ["ei", "ei"],
        ["earnings", "pensionableEarnings"],
      ])
        input[field] = String(record.ytd[key] ?? "");
      if (
        record.frequency !== undefined &&
        [12, 26, 52].includes(record.frequency)
      )
        input.frequency = String(record.frequency);
      supplyCppInputs(
        [context.profile, context.owner],
        input,
        `Copied from ${record.employer} · ${dateText(record.payDate)}. Enter the next pay date and verify the earnings and contribution fields.`,
      );
      selected = "cpp";
      goTools();
    },
  };
}
