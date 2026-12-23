import {
  ArrowDownToLine,
  ArrowLeftRight,
  Banknote,
  BarChart3,
  Calculator,
  CalendarDays,
  ChartNoAxesCombined,
  CircleDollarSign,
  CreditCard,
  House,
  Landmark,
  Moon,
  PieChart,
  ReceiptText,
  Settings,
  SlidersHorizontal,
  Sun,
  Target,
  TrendingUp,
} from "lucide-react";
import { type MouseEvent, useState } from "react";
import { Button } from "../../components/ui/button";

export type SidebarOrder = { order: string[]; hidden: string[] };
export type Link = { id: string; label: string; href: string };
export type Theme = "light" | "dark";

const icons = new Map([
  ["dashboard", House],
  ["accounts", Landmark],
  ["transactions", ArrowLeftRight],
  ["funds", CreditCard],
  ["budgets", BarChart3],
  ["bills", ReceiptText],
  ["calendar", CalendarDays],
  ["import", ArrowDownToLine],
  ["cashflow", ChartNoAxesCombined],
  ["payroll", Banknote],
  ["investments", TrendingUp],
  ["goals", Target],
  ["payoff", CircleDollarSign],
  ["reports", PieChart],
  ["tools", Calculator],
  ["settings", Settings],
]);

export function NavigationLink({
  item,
  active,
  hidden,
  navigate,
}: {
  item: Link;
  active: boolean;
  hidden?: boolean;
  navigate: (id: string) => void;
}) {
  const Icon = icons.get(item.id) ?? TrendingUp;
  return (
    <a
      href={item.href}
      data-view={item.id}
      className={`tab${active ? " active" : ""}`}
      hidden={hidden}
      aria-current={active ? "page" : undefined}
      aria-label={item.label}
      title={item.label}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        navigate(item.id);
      }}
    >
      <Icon aria-hidden />
      <span>{item.label}</span>
    </a>
  );
}

export function ThemeButtons({ onCustomize }: { onCustomize?: () => void }) {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.dataset.theme === "light" ? "light" : "dark",
  );
  function switchTheme(next: Theme) {
    document.documentElement.dataset.theme = next;
    const header = getComputedStyle(document.documentElement)
      .getPropertyValue("--shell-header")
      .trim();
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", header);
    try {
      localStorage.setItem("hf-theme", next);
    } catch {
      /* Private browsing may disable storage. */
    }
    setTheme(next);
  }
  return (
    <>
      <fieldset className="theme-switch" aria-label="Colour theme">
        {(
          [
            ["light", Sun, "Light theme"],
            ["dark", Moon, "Dark theme"],
          ] as const
        )
          .filter(([id]) => !onCustomize || id !== theme)
          .map(([id, Icon, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={theme === id}
              aria-label={label}
              title={label}
              onClick={() => switchTheme(id)}
            >
              <Icon aria-hidden />
            </button>
          ))}
      </fieldset>
      {onCustomize && (
        <Button
          variant="ghost"
          size="icon"
          className="layout-sidebar-edit"
          aria-label="Customize sidebar"
          title="Customize sidebar"
          onClick={onCustomize}
        >
          <SlidersHorizontal aria-hidden />
        </Button>
      )}
    </>
  );
}
