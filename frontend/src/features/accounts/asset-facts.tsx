import { createRoot } from "react-dom/client";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";

type Details = {
  kind: "vehicle" | "property";
  identity: string;
  purchaseDate?: string;
  purchasePrice?: number | null;
  propertyType?: string;
  odometerKm?: number;
  odometerEstimated?: boolean;
  odometerDate?: string;
  personalUseEnds?: string;
  replacement?: string;
};
type Position = {
  recordedBalance: number;
  reportingBalance: number;
  outstanding: number;
  equity: number;
  valuationDate: string | null;
  valuationEvidence: string | null;
  loans: {
    id: string;
    name: string;
    recordedBalance: number;
    reportingBalance: number;
  }[];
};
type Facts = {
  assetPosition: Position | null;
  financedAsset: string | null;
  record: {
    assetDetails?: Details;
    ownershipShares?: Record<string, number>;
    reportingShares?: Record<string, number>;
    owners?: string[];
    assetAccountId?: string;
    renewalDate?: string;
    amortizationMonths?: number;
    mortgageTermMonths?: number;
  };
};
export function mountAssetFacts(
  host: HTMLElement,
  facts: Facts,
  open: (key: string) => void,
) {
  const root = createRoot(host);
  const { assetPosition: position, record, financedAsset } = facts;
  const details = record.assetDetails;
  const shares = record.ownershipShares || record.reportingShares;
  root.render(
    <section
      className="pulse-panel tw:grid tw:gap-3"
      aria-label="Asset and financing details"
    >
      <h2 className="tw:text-base tw:font-semibold">
        {position ? "Asset position" : "Financing details"}
      </h2>
      {details?.personalUseEnds && (
        <p className="tw:text-sm tw:text-subtle">
          {details.personalUseEnds <=
          new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Toronto",
          }).format(new Date())
            ? "Personal use ended"
            : "Personal use ends"}{" "}
          {dateText(details.personalUseEnds)}
          {details.replacement && ` · ${details.replacement}`}
        </p>
      )}
      {details && (
        <p className="tw:text-sm">
          {details.identity}
          {details.propertyType ? ` · ${details.propertyType}` : ""}
          {details.kind === "vehicle" && details.odometerKm != null && (
            <span className="tw:block tw:text-xs tw:text-subtle">
              {details.odometerEstimated ? "Approx. " : ""}
              {details.odometerKm.toLocaleString("en-CA")} km
              {details.odometerDate && ` · ${dateText(details.odometerDate)}`}
            </span>
          )}
        </p>
      )}
      {position && (
        <>
          <dl className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:gap-2 tw:text-sm">
            <dt>Recorded estimated value</dt>
            <dd className="tw:tabular-nums">
              {money(position.recordedBalance)}
            </dd>
            {position.recordedBalance !== position.reportingBalance && (
              <>
                <dt>Reporting allocation</dt>
                <dd className="tw:tabular-nums">
                  {money(position.reportingBalance)}
                </dd>
              </>
            )}
            <dt>Linked outstanding principal · current view</dt>
            <dd className="tw:tabular-nums">{money(position.outstanding)}</dd>
            <dt className="tw:font-semibold">
              Estimated equity · current view
            </dt>
            <dd className="tw:font-semibold tw:tabular-nums">
              {money(position.equity)}
            </dd>
            {details?.purchasePrice != null && (
              <>
                <dt>Purchase price</dt>
                <dd>{money(details.purchasePrice)}</dd>
              </>
            )}
            {details?.purchaseDate && (
              <>
                <dt>Purchase date</dt>
                <dd>{dateText(details.purchaseDate)}</dd>
              </>
            )}
          </dl>
          <p className="tw:text-xs tw:text-ink!">
            {position.valuationDate
              ? `Valued ${dateText(position.valuationDate)}`
              : "Valuation date missing"}{" "}
            · {position.valuationEvidence || "Valuation evidence not recorded"}
          </p>
          {position.loans.map((loan) => (
            <Button
              key={loan.id}
              variant="outline"
              className="tw:text-ink! tw:whitespace-normal"
              onClick={() => open(`loan:${loan.id}`)}
            >
              {loan.name} · {money(loan.reportingBalance)}
            </Button>
          ))}
        </>
      )}
      {financedAsset && (
        <Button
          variant="outline"
          className="tw:text-ink! tw:whitespace-normal"
          onClick={() => open(`account:${record.assetAccountId}`)}
        >
          {financedAsset}
        </Button>
      )}
      {record.renewalDate && (
        <p className="tw:text-sm">
          Mortgage renewal {dateText(record.renewalDate)}
        </p>
      )}
      {record.amortizationMonths && (
        <p className="tw:text-sm">
          Amortization {record.amortizationMonths} months
        </p>
      )}
      {record.mortgageTermMonths && (
        <p className="tw:text-sm">
          Mortgage term {record.mortgageTermMonths} months
        </p>
      )}
      {record.owners?.length && (
        <p className="tw:text-sm">
          {position ? "Legal owners" : "Contractual borrowers"}{" "}
          {record.owners.join(", ")}
        </p>
      )}
      {shares && Object.keys(shares).length > 0 ? (
        <div className="tw:grid tw:gap-1 tw:text-sm">
          <h3 className="tw:font-medium">Net Worth allocation</h3>
          <dl className="tw:grid tw:grid-cols-[1fr_auto] tw:gap-1">
            {Object.entries(shares).map(([person, percentage]) => (
              <div key={person} className="tw:contents">
                <dt>{person}</dt>
                <dd>{percentage}%</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : position && record.owners && record.owners.length > 1 ? (
        <p className="tw:text-xs tw:text-ink!">
          Explicit reporting percentages have not been recorded.
        </p>
      ) : null}
    </section>,
  );
  return () => root.unmount();
}
