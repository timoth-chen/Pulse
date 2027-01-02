import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "../ui/button";
export function Empty({ children }: { children: ReactNode }) {
  return <p className="tw:py-3 tw:text-sm tw:text-subtle">{children}</p>;
}

export function Metric({
  label,
  children,
  detail,
  tone,
}: {
  label: string;
  children: ReactNode;
  detail?: string;
  tone?: number;
}) {
  const color =
    tone === undefined || tone === 0
      ? ""
      : tone > 0
        ? "tw:text-positive"
        : "tw:text-negative";
  return (
    <div className="tw:grid tw:min-w-0 tw:content-start tw:gap-1">
      <dt className="tw:text-xs tw:font-medium tw:text-subtle">{label}</dt>
      <dd className={`pulse-amount pulse-money ${color}`}>{children}</dd>
      {detail && <dd className="tw:text-xs tw:text-subtle">{detail}</dd>}
    </div>
  );
}

export function Disclosure({
  label,
  children,
  initiallyOpen,
}: {
  label: string;
  children: ReactNode;
  initiallyOpen?: boolean;
}) {
  return (
    <details
      open={initiallyOpen}
      className="pulse-disclosure tw:mt-1 tw:text-sm tw:text-subtle"
    >
      <summary>
        <ChevronRight size={16} aria-hidden />
        <span>{label}</span>
      </summary>
      <div className="tw:mt-1">{children}</div>
    </details>
  );
}

export function LedgerRow({
  name,
  detail,
  value,
  valueDetail,
  open,
  action,
  tone,
  swatch,
  icon,
}: {
  name: string;
  detail?: string;
  value?: string;
  valueDetail?: ReactNode;
  open?: () => void;
  action?: ReactNode;
  tone?: number;
  swatch?: string;
  icon?: ReactNode;
}) {
  const contents = (
    <>
      <span className="pulse-financial-description">
        {icon}
        {swatch && (
          <span
            aria-hidden
            className="pulse-financial-swatch"
            style={{ background: swatch }}
          />
        )}
        <span className="pulse-financial-labels">
          <strong>{name}</strong>
          {detail && <small>{detail}</small>}
        </span>
      </span>
      {value !== undefined && (
        <span className="pulse-financial-value">
          <strong
            className={`pulse-money ${
              tone === undefined || tone === 0
                ? ""
                : tone < 0
                  ? "tw:text-negative"
                  : "tw:text-positive"
            }`}
          >
            {value}
          </strong>
          {valueDetail && <small>{valueDetail}</small>}
        </span>
      )}
      {open && value === undefined && (
        <ChevronRight className="tw:text-subtle" aria-hidden />
      )}
    </>
  );
  return (
    <li className="pulse-financial-item" data-action={!!action}>
      {open ? (
        <Button variant="ghost" onClick={open} className="pulse-financial-row">
          {contents}
        </Button>
      ) : (
        <div className="pulse-financial-row">{contents}</div>
      )}
      {action}
    </li>
  );
}

export function DisclosedRows<T>({
  rows,
  visibleCount,
  label,
  singular,
  render,
}: {
  rows: T[];
  visibleCount: number;
  label: string;
  singular: string;
  render: (row: T) => ReactNode;
}) {
  const remaining = rows.slice(visibleCount);
  return (
    <>
      <ul>{rows.slice(0, visibleCount).map(render)}</ul>
      {remaining.length > 0 && (
        <Disclosure
          label={`Show ${remaining.length} more ${remaining.length === 1 ? singular : label}`}
        >
          <ul>{remaining.map(render)}</ul>
        </Disclosure>
      )}
    </>
  );
}
