import { mixChart } from "../../components/charts/options";
import { Plot } from "../../components/charts/presentation";
import { dateText, money } from "../../components/financial/format";

export type Allocation = {
  total: number;
  slices: { key: string; label: string; percent: number; value: number }[];
  unpriced: number;
  negativeCAD: number;
  sectorSources: {
    symbol: string;
    provider: string;
    url: string;
    asOf?: string;
    checkedDate?: string;
    estimated?: boolean;
  }[];
};

export function InvestmentAllocation({
  model,
  label,
  sector,
}: {
  model: Allocation;
  label: string;
  sector: boolean;
}) {
  if (!model.total)
    return (
      <p className="tw:text-sm tw:text-subtle">
        No positive recorded values to chart.
      </p>
    );
  const notes = [
    model.unpriced > 0 && `${model.unpriced} holdings awaiting prices`,
    model.negativeCAD > 0 &&
      `${money(model.negativeCAD)} in negative values shown outside this chart`,
    model.slices.some(({ key }) => key.startsWith("unitemized:")) &&
      "Unitemized account values included",
  ].filter(Boolean);
  const swatch = (index: number) => index % 10;
  return (
    <section className="pulse-dashboard-ui tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)] tw:gap-3">
      <div>
        <h3 className="pulse-heading">Current allocation</h3>
        <strong className="tw:text-xl tw:tabular-nums">
          {money(model.total)}
        </strong>
      </div>
      <div className="tw:grid tw:min-w-0 tw:grid-cols-[minmax(0,1fr)] tw:items-center tw:gap-3 tw:md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Plot
          title={`Investment allocation by ${label.toLowerCase()}`}
          options={(palette) =>
            mixChart(
              model.slices.map(({ key, value }) => ({
                label: key,
                total: value,
              })),
              (key) =>
                swatch(model.slices.findIndex((slice) => slice.key === key)),
              palette,
              (key) =>
                model.slices.find((slice) => slice.key === key)?.label || key,
            )
          }
        />
        <ul className="tw:m-0 tw:min-w-0 tw:list-none tw:divide-y tw:divide-line tw:p-0">
          {model.slices.map(({ key, label, percent, value }, index) => (
            <li
              key={key}
              className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto_auto] tw:items-center tw:gap-2 tw:py-2 tw:text-sm"
            >
              <span className="tw:flex tw:min-w-0 tw:items-center tw:gap-2 tw:wrap-anywhere">
                <span
                  aria-hidden
                  className="tw:size-2.5 tw:shrink-0 tw:rounded-full"
                  style={{
                    background: `var(--dash-series-${swatch(index) + 1})`,
                  }}
                />
                {label}
              </span>
              <span className="tw:text-end tw:text-subtle tw:tabular-nums">
                {percent.toFixed(1)}%
              </span>
              <strong className="tw:text-end tw:tabular-nums">
                {money(value)}
              </strong>
            </li>
          ))}
        </ul>
      </div>
      {notes.length > 0 && (
        <p className="tw:m-0 tw:text-xs tw:text-subtle">{notes.join(" · ")}</p>
      )}
      {sector && model.sectorSources.length > 0 && (
        <details className="tw:text-sm">
          <summary className="tw:cursor-pointer">
            Sector sources and dates
          </summary>
          <ul className="tw:mt-2 tw:list-none tw:space-y-1 tw:p-0">
            {model.sectorSources.map(
              ({ symbol, provider, url, asOf, checkedDate, estimated }) => (
                <li key={JSON.stringify([symbol, url])}>
                  <strong>{symbol}</strong> ·{" "}
                  {estimated ? "Estimated exposure · " : ""}
                  <a href={url} target="_blank" rel="noreferrer">
                    {provider}
                  </a>
                  {asOf
                    ? ` · Weights as of ${dateText(asOf)}`
                    : checkedDate
                      ? ` · Checked ${dateText(checkedDate)}`
                      : ""}
                </li>
              ),
            )}
          </ul>
        </details>
      )}
    </section>
  );
}
