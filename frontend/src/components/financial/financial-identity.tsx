import { Avatar } from "@base-ui/react/avatar";
import {
  Banknote,
  ChartNoAxesCombined,
  CreditCard,
  HandCoins,
  Landmark,
  PiggyBank,
  Users,
  Wallet,
} from "lucide-react";
import { Badge } from "../ui/badge";
import {
  categoryBar,
  categoryPaint,
  financialColour,
  identityTint,
} from "./financial-colour";

export type CategoryIdentity = {
  id?: string;
  name: string;
  group?: string;
  color?: string;
  identityColor?: string;
  resolvedEmoji?: string;
  defaultEmoji?: string;
};

export function CategoryEmoji({ emoji = "🏷️" }: { emoji?: string }) {
  return (
    <span
      aria-hidden
      data-slot="category-emoji"
      className="tw:inline-grid tw:size-5 tw:shrink-0 tw:place-items-center tw:text-[17px] tw:leading-none tw:font-normal tw:[font-family:'Apple_Color_Emoji','Segoe_UI_Emoji','Noto_Color_Emoji',emoji]"
    >
      {emoji}
    </span>
  );
}

const hex = /^#[0-9a-f]{6}$/i;
const isIdentityColour = (colour?: string): colour is string =>
  !!colour && (hex.test(colour) || /^var\(--finance-[a-z]+\)$/.test(colour));

export function IdentityGlyph({
  color,
  children,
  category = false,
}: {
  color?: string;
  children: React.ReactNode;
  category?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={`tw:grid tw:shrink-0 tw:place-items-center tw:rounded-md tw:bg-quiet tw:text-ink ${category ? "tw:size-7" : "tw:size-6"}`}
      style={
        isIdentityColour(color)
          ? category
            ? categoryPaint(color)
            : identityTint(color)
          : undefined
      }
    >
      {children}
    </span>
  );
}

export function CategoryGlyph(identity: Omit<CategoryIdentity, "name">) {
  return (
    <IdentityGlyph category color={identity.identityColor || identity.color}>
      <CategoryEmoji emoji={identity.resolvedEmoji || identity.defaultEmoji} />
    </IdentityGlyph>
  );
}

export function CategoryLabel({
  name,
  presentation = "pill",
  ...identity
}: CategoryIdentity & { presentation?: "pill" | "plain" }) {
  const colour = identity.identityColor || identity.color;
  if (presentation === "plain")
    return (
      <span
        data-category-presentation="plain"
        className="tw:inline-flex tw:min-w-0 tw:max-w-full tw:items-center tw:gap-1.5 tw:text-sm"
      >
        <CategoryEmoji
          emoji={identity.resolvedEmoji || identity.defaultEmoji}
        />
        {isIdentityColour(colour) && (
          <span
            aria-hidden
            data-slot="category-indicator"
            className="tw:size-1.5 tw:shrink-0 tw:rounded-full"
            style={{ backgroundColor: categoryBar(colour) }}
          />
        )}
        <span className="tw:min-w-0 tw:whitespace-normal tw:wrap-anywhere">
          {name}
        </span>
      </span>
    );
  return (
    <Badge
      appearance="category"
      style={isIdentityColour(colour) ? categoryPaint(colour) : undefined}
    >
      <CategoryEmoji emoji={identity.resolvedEmoji || identity.defaultEmoji} />
      <span className="tw:min-w-0 tw:whitespace-normal tw:wrap-anywhere">
        {name}
      </span>
    </Badge>
  );
}

const accountStyles = {
  checking: [Landmark, "realized"],
  savings: [PiggyBank, "savings"],
  credit: [CreditCard, "card"],
  investment: [ChartNoAxesCombined, "investment"],
  cash: [Banknote, "income"],
  loan: [HandCoins, "yield"],
} as const;

function accountIdentity(type?: string) {
  return type && Object.hasOwn(accountStyles, type)
    ? accountStyles[type as keyof typeof accountStyles]
    : ([Wallet, "recorded"] as const);
}

export const accountColour = (type?: string) =>
  financialColour(accountIdentity(type)[1]);

export function AccountLabel({
  name,
  type,
  subdued,
}: {
  name: string;
  type?: string;
  subdued?: boolean;
}) {
  const [Icon] = accountIdentity(type);
  return (
    <span
      data-slot="account-label"
      className="tw:inline-flex tw:min-w-0 tw:max-w-full tw:items-center tw:gap-2"
    >
      <IdentityGlyph color={subdued ? undefined : accountColour(type)}>
        <Icon size={15} strokeWidth={1.75} />
      </IdentityGlyph>
      <span className="tw:min-w-0 tw:whitespace-normal tw:wrap-anywhere">
        {name}
      </span>
    </span>
  );
}

export function FinancialAvatar({
  name,
  image,
  owner = false,
}: {
  name: string;
  image?: string;
  owner?: boolean;
}) {
  const multiple =
    owner && (/joint|household/i.test(name) || /\s&\s|,/.test(name));
  const accents = owner
    ? (["realized", "investment", "income", "card-charge"] as const)
    : (["investment", "refund", "savings", "yield"] as const);
  const tone =
    accents[
      ([...name.toLowerCase()].reduce(
        (hash, letter) => hash * 31 + letter.charCodeAt(0),
        0,
      ) >>>
        0) &
        3
    ];
  return (
    <Avatar.Root
      data-financial-avatar={owner ? "owner" : "merchant"}
      role={owner ? "img" : undefined}
      aria-label={owner ? name : undefined}
      aria-hidden={owner ? undefined : true}
      title={owner ? name : undefined}
      style={
        !multiple
          ? identityTint(financialColour(tone), true)
          : identityTint(financialColour("household"), true)
      }
      className="tw:inline-grid tw:size-7 tw:shrink-0 tw:place-items-center tw:overflow-hidden tw:rounded-full tw:bg-quiet tw:text-xs tw:font-medium tw:text-ink"
    >
      {image && (
        <Avatar.Image
          src={image}
          alt=""
          loading="lazy"
          className="tw:size-5 tw:object-contain"
        />
      )}
      <Avatar.Fallback>
        {multiple ? (
          <Users aria-hidden size={15} />
        ) : (
          name
            .split(/\s+/)
            .map((word) => word.replace(/^[^\p{L}\p{N}]+/u, ""))
            .filter(Boolean)
            .slice(0, owner ? 1 : 2)
            .map((word) => Array.from(word)[0])
            .join("")
            .toLocaleUpperCase("en-CA") || "?"
        )}
      </Avatar.Fallback>
    </Avatar.Root>
  );
}
