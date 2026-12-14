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

export type CategoryIdentity = {
  name: string;
  group?: string;
  customIcon?: string;
  color?: string;
  identityColor?: string;
  iconName?: string;
  groupIcon?: string;
};

const hex = /^#[0-9a-f]{6}$/i;
function identityStyle(color?: string) {
  return color && hex.test(color)
    ? {
        color: `color-mix(in srgb, ${color} 68%, var(--dash-ink))`,
        backgroundColor: `color-mix(in srgb, ${color} 21%, var(--dash-panel))`,
      }
    : undefined;
}

export function IdentityGlyph({
  color,
  children,
}: {
  color?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      aria-hidden
      className="tw:grid tw:size-6 tw:shrink-0 tw:place-items-center tw:rounded-md tw:bg-quiet tw:text-ink"
      style={identityStyle(color)}
    >
      {children}
    </span>
  );
}

export function CategoryGlyph({
  customIcon,
  color,
  identityColor,
  iconName,
  groupIcon,
}: Omit<CategoryIdentity, "name">) {
  const chosen = customIcon?.startsWith("lucide:")
    ? customIcon.slice(7)
    : iconName || groupIcon || "";
  const Icon = Object.hasOwn(categoryIconOptions, chosen)
    ? categoryIconOptions[chosen as keyof typeof categoryIconOptions]
    : Object.hasOwn(legacyIconOptions, chosen)
      ? legacyIconOptions[chosen as keyof typeof legacyIconOptions]
      : Tag;
  return (
    <IdentityGlyph color={identityColor || color}>
      {customIcon && !customIcon.startsWith("lucide:") ? (
        customIcon
      ) : (
        <Icon size={15} strokeWidth={1.75} />
      )}
    </IdentityGlyph>
  );
}

export function CategoryLabel({ name, ...identity }: CategoryIdentity) {
  return (
    <span className="tw:inline-flex tw:min-w-0 tw:max-w-full tw:items-center tw:gap-2 tw:text-sm tw:font-normal">
      <CategoryGlyph {...identity} />
      <span className="tw:min-w-0 tw:whitespace-normal tw:wrap-anywhere">
        {name}
      </span>
    </span>
  );
}

const accountStyles = {
  checking: [Landmark, "#4878b5"],
  savings: [PiggyBank, "#31856f"],
  credit: [CreditCard, "#8457b0"],
  investment: [ChartNoAxesCombined, "#926a31"],
  cash: [Banknote, "#5c8348"],
  loan: [HandCoins, "#986253"],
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
          ? { ...identityStyle(tone), color: "var(--dash-ink)" }
          : undefined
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
