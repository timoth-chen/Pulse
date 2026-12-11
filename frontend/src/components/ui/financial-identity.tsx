import { Avatar } from "@base-ui/react/avatar";
import {
  ArrowLeftRight,
  Bike,
  BookOpen,
  Bus,
  Car,
  Coffee,
  CreditCard,
  Dumbbell,
  Fuel,
  Gift,
  HeartPulse,
  House,
  Landmark,
  PawPrint,
  Plane,
  ShoppingBag,
  ShoppingBasket,
  Tag,
  Users,
  Utensils,
  Wallet,
} from "lucide-react";

export const categoryIconOptions = {
  Groceries: ShoppingBasket,
  Dining: Utensils,
  Coffee,
  Fuel,
  Health: HeartPulse,
  Fitness: Dumbbell,
  Car,
  Bus,
  Bike,
  Bank: Landmark,
  Card: CreditCard,
  Home: House,
  Travel: Plane,
  Pets: PawPrint,
  Gift,
  Study: BookOpen,
  Shop: ShoppingBag,
  Transfer: ArrowLeftRight,
  Wallet,
  Tag,
};

const categoryIcons = {
  Groceries: ShoppingBasket,
  "Restaurants & Eating out": Utensils,
  "Coffee Shops": Coffee,
  Gas: Fuel,
  Healthcare: HeartPulse,
  Medical: HeartPulse,
  Fitness: Dumbbell,
  "Parking & Tolls": Car,
  "Public Transit": Bus,
  Biking: Bike,
  "Auto Payment": Car,
  "Auto Maintenance": Car,
  "Taxi & Ride Shares": Car,
  "Financial Fees": Landmark,
  "Credit Card Payment": CreditCard,
  Payment: CreditCard,
  Rent: House,
  "Travel & Vacation": Plane,
  Pets: PawPrint,
  Gifts: Gift,
  Uncategorized: Tag,
};
const groupIcons = {
  "Food & drink": Utensils,
  Home: House,
  Transport: Car,
  Shopping: ShoppingBag,
  "Health & wellbeing": HeartPulse,
  Lifestyle: Gift,
  Financial: Landmark,
  "Learning & work": BookOpen,
  Income: Wallet,
  Transfers: ArrowLeftRight,
  Fixed: Landmark,
  Flexible: ShoppingBag,
  "Non-monthly": BookOpen,
};

export function CategoryLabel({
  name,
  group,
  customIcon,
  color,
}: {
  name: string;
  group?: string;
  customIcon?: string;
  color?: string;
}) {
  const chosen = customIcon?.startsWith("lucide:") ? customIcon.slice(7) : "";
  const Icon =
    (Object.hasOwn(categoryIconOptions, chosen)
      ? categoryIconOptions[chosen as keyof typeof categoryIconOptions]
      : undefined) ??
    (Object.hasOwn(categoryIcons, name)
      ? categoryIcons[name as keyof typeof categoryIcons]
      : undefined) ??
    (group && Object.hasOwn(groupIcons, group)
      ? groupIcons[group as keyof typeof groupIcons]
      : undefined) ??
    Tag;
  return (
    <span className="tw:inline-flex tw:min-w-0 tw:items-center tw:gap-2 tw:text-sm tw:font-normal">
      <span
        aria-hidden
        className="tw:grid tw:size-6 tw:shrink-0 tw:place-items-center tw:rounded-md tw:bg-quiet tw:text-ink"
        style={
          color && /^#[0-9a-f]{6}$/i.test(color)
            ? {
                backgroundColor: `color-mix(in srgb, ${color} 23%, var(--surface-elevated))`,
              }
            : undefined
        }
      >
        {customIcon && !chosen ? (
          customIcon
        ) : (
          <Icon size={15} strokeWidth={1.75} />
        )}
      </span>
      <span className="tw:wrap-anywhere">{name}</span>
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
  const accents = ["#639ad2", "#bd7bbc", "#6bad96", "#c88e49"];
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
        owner && !multiple
          ? {
              backgroundColor: `color-mix(in srgb, ${tone} 25%, var(--surface-elevated))`,
            }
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
          name.trim().charAt(0).toLocaleUpperCase("en-CA") || "?"
        )}
      </Avatar.Fallback>
    </Avatar.Root>
  );
}
