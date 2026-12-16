import { Avatar } from "@base-ui/react/avatar";
import {
  Armchair,
  ArrowLeftRight,
  Banknote,
  Bike,
  BookOpen,
  Boxes,
  BriefcaseBusiness,
  Bus,
  CakeSlice,
  Car,
  CarTaxiFront,
  ChartNoAxesCombined,
  CircleDollarSign,
  Coffee,
  Coins,
  CreditCard,
  Droplets,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Hammer,
  HandCoins,
  Handshake,
  HeartPulse,
  House,
  Landmark,
  Laptop,
  Lightbulb,
  PawPrint,
  Percent,
  PiggyBank,
  Pill,
  Plane,
  Puzzle,
  Receipt,
  ReceiptText,
  Repeat2,
  Scale,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  SquareParking,
  Tag,
  Ticket,
  UserRound,
  Users,
  Utensils,
  Wallet,
  Wifi,
  Wine,
  Wrench,
  Zap,
} from "lucide-react";
import { Badge } from "./badge";
import {
  categoryPaint,
  financialColour,
  identityTint,
} from "./financial-colour";

export const categoryIconOptions = {
  Armchair,
  ArrowLeftRight,
  Banknote,
  Bike,
  BookOpen,
  Boxes,
  BriefcaseBusiness,
  Bus,
  CakeSlice,
  Car,
  CarTaxiFront,
  CircleDollarSign,
  Coffee,
  Coins,
  CreditCard,
  Droplets,
  Dumbbell,
  Fuel,
  Gamepad2,
  Gift,
  GraduationCap,
  Hammer,
  HandCoins,
  Handshake,
  HeartPulse,
  House,
  Landmark,
  Laptop,
  Lightbulb,
  PawPrint,
  Percent,
  Pill,
  Plane,
  Puzzle,
  Receipt,
  ReceiptText,
  Repeat2,
  Scale,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingBasket,
  Smartphone,
  SquareParking,
  Tag,
  Ticket,
  UserRound,
  Utensils,
  Wallet,
  Wifi,
  Wine,
  Wrench,
  Zap,
};
const legacyIconOptions = {
  Groceries: ShoppingBasket,
  Dining: Utensils,
  Health: HeartPulse,
  Fitness: Dumbbell,
  Bank: Landmark,
  Card: CreditCard,
  Home: House,
  Travel: Plane,
  Pets: PawPrint,
  Study: BookOpen,
  Shop: ShoppingBag,
  Transfer: ArrowLeftRight,
};

const iconKey = (name: string) =>
  name
    .trim()
    .replace(/^lucide[-:]\s*/i, "")
    .replace(/[-_\s]/g, "")
    .replace(/icon$/i, "")
    .toLowerCase();
const categoryIcons = new Map(
  Object.entries({ ...legacyIconOptions, ...categoryIconOptions }).map(
    ([name, Icon]) => [iconKey(name), Icon],
  ),
);

export type CategoryIdentity = {
  id?: string;
  name: string;
  group?: string;
  customIcon?: string;
  color?: string;
  identityColor?: string;
  iconName?: string;
  defaultIconName?: string;
  groupIcon?: string;
  defaultGroupIcon?: string;
};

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

function CategoryIcon({
  customIcon,
  iconName,
  defaultIconName,
  groupIcon,
  defaultGroupIcon,
}: Omit<CategoryIdentity, "name">) {
  if (
    customIcon &&
    !/^lucide[-:]/i.test(customIcon.trim()) &&
    /\P{ASCII}/u.test(customIcon)
  ) {
    return customIcon;
  }
  for (const name of [
    customIcon,
    iconName,
    defaultIconName,
    groupIcon,
    defaultGroupIcon,
  ]) {
    if (!name) continue;
    const Icon = categoryIcons.get(iconKey(name));
    if (Icon) return <Icon size={17} strokeWidth={2} />;
  }
  return <Tag size={17} strokeWidth={2} />;
}

export function CategoryGlyph(identity: Omit<CategoryIdentity, "name">) {
  return (
    <IdentityGlyph category color={identity.identityColor || identity.color}>
      <CategoryIcon {...identity} />
    </IdentityGlyph>
  );
}

export function CategoryLabel({ name, ...identity }: CategoryIdentity) {
  const colour = identity.identityColor || identity.color;
  return (
    <Badge
      appearance="category"
      style={isIdentityColour(colour) ? categoryPaint(colour) : undefined}
    >
      <span aria-hidden className="tw:flex tw:shrink-0 tw:items-center">
        <CategoryIcon {...identity} />
      </span>
      <span className="tw:min-w-0 tw:whitespace-normal tw:wrap-anywhere">
        {name}
      </span>
    </Badge>
  );
}

const accountStyles = {
  checking: [Landmark, financialColour("realized")],
  savings: [PiggyBank, financialColour("savings")],
  credit: [CreditCard, financialColour("card")],
  investment: [ChartNoAxesCombined, financialColour("investment")],
  cash: [Banknote, financialColour("income")],
  loan: [HandCoins, financialColour("yield")],
} as const;

export function AccountLabel({ name, type }: { name: string; type?: string }) {
  const [Icon, color] =
    type && Object.hasOwn(accountStyles, type)
      ? accountStyles[type as keyof typeof accountStyles]
      : [Wallet, "#65758c"];
  return (
    <span
      data-slot="account-label"
      className="tw:inline-flex tw:min-w-0 tw:max-w-full tw:items-center tw:gap-2"
    >
      <IdentityGlyph color={color}>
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
    ? ["#5472b6", "#b45187", "#487f65", "#9c6c35"]
    : ["#7d63ae", "#4e7d94", "#58845f", "#a06845"];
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
      role={owner ? "img" : undefined}
      aria-label={owner ? name : undefined}
      aria-hidden={owner ? undefined : true}
      title={owner ? name : undefined}
      style={
        !multiple
          ? identityTint(tone, true)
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
            .trim()
            .split(/\s+/)
            .slice(0, owner ? 1 : 2)
            .map((word) => Array.from(word)[0])
            .join("")
            .toLocaleUpperCase("en-CA") || "?"
        )}
      </Avatar.Fallback>
    </Avatar.Root>
  );
}
