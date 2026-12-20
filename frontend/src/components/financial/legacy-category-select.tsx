import { ChevronDown } from "lucide-react";
import { createRoot, type Root } from "react-dom/client";
import { Button } from "../ui/button";
import { ChoicePicker } from "../ui/choice-picker";
import { type CategoryIdentity, CategoryLabel } from "./financial-identity";

type CatalogEntry = CategoryIdentity & {
  groupEmoji?: string;
  groupColor?: string;
};

class CategorySelectHost extends HTMLElement {
  #root?: Root;
  #release?: () => void;

  connect(select: HTMLSelectElement, catalog: () => CatalogEntry[]) {
    this.#root = createRoot(this);
    const refresh = () => {
      const entries = catalog();
      const options = Array.from(select.options, (option) => {
        const name = option.text.replace(/ · (expense|income)$/, "");
        const parent = option.dataset.targetType === "parent";
        const identity = entries.find((entry) =>
          parent
            ? entry.group === name
            : entry.name === name || entry.name === option.value,
        );
        const label = parent ? `${name} · group total` : name;
        return {
          value: option.value,
          label,
          group:
            option.dataset.group ||
            (option.parentElement instanceof HTMLOptGroupElement
              ? option.parentElement.label
              : identity?.group),
          content: identity ? (
            <CategoryLabel
              presentation="plain"
              {...identity}
              name={name}
              {...(parent
                ? {
                    resolvedEmoji: identity.groupEmoji,
                    identityColor: identity.groupColor,
                  }
                : {})}
            />
          ) : undefined,
        };
      });
      const current = options[select.selectedIndex];
      this.#root?.render(
        <ChoicePicker
          value={select.value}
          label="Categories"
          choices={options}
          trigger={
            <Button
              type="button"
              variant="outline"
              disabled={select.disabled}
              aria-label={select.getAttribute("aria-label") || "Category"}
              className="tw:h-auto! tw:min-h-control tw:w-full tw:justify-between tw:whitespace-normal"
            >
              <span>
                {current?.content ?? current?.label ?? "Choose category"}
              </span>
              <ChevronDown aria-hidden />
            </Button>
          }
          onOpen={() => select.dispatchEvent(new Event("pulse-category-open"))}
          choose={(value) => {
            select.value = value;
            select.dispatchEvent(new Event("input", { bubbles: true }));
            select.dispatchEvent(new Event("change", { bubbles: true }));
            refresh();
          }}
        />,
      );
    };
    const observer = new MutationObserver(refresh);
    observer.observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
    select.addEventListener("change", refresh);
    this.#release = () => {
      observer.disconnect();
      select.removeEventListener("change", refresh);
    };
    refresh();
  }

  disconnectedCallback() {
    queueMicrotask(() => {
      if (this.isConnected) return;
      this.#release?.();
      this.#root?.unmount();
      this.#root = undefined;
    });
  }
}

customElements.define("pulse-legacy-category-select", CategorySelectHost);

export function mountLegacyCategorySelect(
  select: HTMLSelectElement,
  catalog: () => CatalogEntry[],
) {
  if (!select.isConnected) return;
  const host = document.createElement(
    "pulse-legacy-category-select",
  ) as CategorySelectHost;
  host.className = "pulse-dashboard-ui tw:block tw:min-w-0";
  select.before(host);
  host.connect(select, catalog);
  select.classList.add("sr-only");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
}
