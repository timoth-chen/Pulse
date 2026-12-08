import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { Check, ChevronDown, Users } from "lucide-react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { Button } from "../components/ui/button";
import { Menu, MenuPopup, menuItemClass } from "../components/ui/menu";

type Scope = { value: string; label: string };
type ProfileSelectorProps = {
  owner: string;
  scopes: Scope[];
  onSelect: (scope: string) => void;
};

function ScopeIcon({ scope }: { scope: Scope }) {
  return (
    <span
      aria-hidden
      className="tw:grid tw:size-6 tw:shrink-0 tw:place-items-center tw:rounded-full tw:bg-quiet tw:text-xs tw:font-semibold"
    >
      {scope.value && scope.value !== "__joint__" ? (
        scope.label
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((word) => word.charAt(0).toUpperCase())
          .join("")
      ) : (
        <Users aria-hidden />
      )}
    </span>
  );
}

function ProfileSelector({ owner, scopes, onSelect }: ProfileSelectorProps) {
  const household = { value: "", label: "Everyone" };
  const choices = [household, ...scopes];
  const selected = choices.find((scope) => scope.value === owner) ?? household;

  return (
    <div
      className="pulse-profile-control"
      data-many={choices.length > 6}
      data-dense={choices.length > 4}
      data-compact={
        choices.length <= 2 &&
        choices.every((scope) => scope.label.length <= 14)
      }
    >
      <ToggleGroup
        className="pulse-profile-segments"
        aria-label="Financial profiles"
        value={[`scope:${owner}`]}
        onValueChange={([value]) => {
          if (value !== undefined) onSelect(value.slice("scope:".length));
        }}
      >
        {choices.map((scope) => (
          <Toggle
            key={scope.value}
            value={`scope:${scope.value}`}
            type="button"
            aria-label={`View ${scope.label}`}
            title={scope.value ? scope.label : "Everyone · combined household"}
            className="pulse-profile-option"
            data-long={scope.label.length > 22}
          >
            {!scope.value || scope.value === "__joint__" ? (
              <Users aria-hidden size={15} />
            ) : null}
            <span>{scope.label}</span>
          </Toggle>
        ))}
      </ToggleGroup>
      <div className="pulse-profile-menu">
        <Menu.Root modal={false}>
          <Menu.Trigger
            render={
              <Button variant="outline" className="pulse-profile-trigger" />
            }
            id="activeProfile"
            aria-label={`Financial profile: ${selected.label}`}
            title={selected.label}
          >
            <ScopeIcon scope={selected} />
            <span className="pulse-profile-menu-name">{selected.label}</span>
            <ChevronDown aria-hidden />
          </Menu.Trigger>
          <MenuPopup aria-label="Financial profiles">
            <Menu.RadioGroup value={owner} onValueChange={onSelect}>
              {choices.map((scope) => (
                <Menu.RadioItem
                  key={scope.value}
                  value={scope.value}
                  closeOnClick
                  className={menuItemClass}
                  aria-label={`View ${scope.label}`}
                >
                  <ScopeIcon scope={scope} />
                  <span className="tw:flex-1">{scope.label}</span>
                  <Menu.RadioItemIndicator
                    keepMounted
                    className="tw:w-4 tw:data-unchecked:invisible"
                  >
                    <Check aria-hidden />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </MenuPopup>
        </Menu.Root>
      </div>
    </div>
  );
}

export function mountProfileSelector(element: HTMLElement) {
  const root = createRoot(element);
  return (props: ProfileSelectorProps) =>
    flushSync(() => root.render(<ProfileSelector {...props} />));
}
