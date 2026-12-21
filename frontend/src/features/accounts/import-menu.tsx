import { Upload } from "lucide-react";
import { createRoot } from "react-dom/client";
import { Button } from "../../components/ui/button";
import { Menu, MenuPopup, menuItemClass } from "../../components/ui/menu";

type Destination = "transactions" | "balances" | "investments";
const choices: { kind: Destination; label: string }[] = [
  { kind: "transactions", label: "Import transactions" },
  { kind: "balances", label: "Import balance history" },
  { kind: "investments", label: "Import holdings or statement" },
];

export function mountAccountImportMenu(
  host: HTMLElement,
  accountType: string,
  open: (kind: Destination) => void,
) {
  const root = createRoot(host);
  root.render(
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            type="button"
            variant="outline"
            size="compact"
            aria-label="Import into this account"
          />
        }
      >
        <Upload aria-hidden />
        Import
      </Menu.Trigger>
      <MenuPopup>
        {choices
          .filter(
            ({ kind }) =>
              kind !== "investments" || accountType === "investment",
          )
          .map(({ kind, label }) => (
            <Menu.Item
              key={kind}
              className={menuItemClass}
              onClick={() => open(kind)}
            >
              {label}
            </Menu.Item>
          ))}
      </MenuPopup>
    </Menu.Root>,
  );
  return () => root.unmount();
}
