import { Plot } from "../../../components/charts/presentation";
import {
  dateText,
  money,
  signedMoney,
} from "../../../components/financial/format";
import type { DashboardReport, WorthGrowth } from "../types";

type Summary = DashboardReport["netWorthSummary"];

function explanation(growth: WorthGrowth, change: number) {
  const { savings, investment, partial } = growth;
  const saved =
    savings < 0
      ? `You spent ${money(-savings)} more than you earned`
      : savings > 0
        ? `You saved ${money(savings)}`
        : "Net savings were zero";
  if (investment === null) return `${saved}. Investment return is unavailable.`;
  const returnText =
    investment < 0
      ? `investments lost ${money(-investment)}`
      : investment > 0
        ? `investments gained ${money(investment)}`
        : "investment return was zero";
  if (partial)
    return `${saved}. The supported investment return was ${signedMoney(investment)}.`;
  if (savings * investment < 0 && !growth.other) {
    const offset = change === 0 ? "fully offset" : "partly offset";
    if (Math.abs(savings) >= Math.abs(investment)) {
      return savings > 0
        ? `Your savings of ${money(savings)} ${offset} investment losses of ${money(-investment)}.`
        : `You overspent by ${money(-savings)}. Investment gains of ${money(investment)} ${offset} that shortfall.`;
    }
    return investment > 0
      ? `Investment gains of ${money(investment)} outweighed ${money(-savings)} in overspending.`
      : `${saved}, but investment losses of ${money(-investment)} were larger.`;
  }
  return `${saved} and ${returnText}.`;
}

function difference(value: number | null, prior: number | null, rate = false) {
  if (value === null || prior === null) return "—";
  const delta = Math.round((value - prior) * 100) / 100;
  return rate ? `${delta > 0 ? "+" : ""}${delta} pp` : signedMoney(delta);
}

function Metrics({
  title,
  rows,
}: {
  title: string;
  rows: [string, number | null, number | null][];
}) {
  return (
    <section className="tw:min-w-0">
      <h3 className="tw:text-sm tw:font-semibold">{title}</h3>
      <dl className="tw:mt-1 tw:grid tw:gap-1 tw:text-sm tw:tabular-nums">
        {rows.map(([label, value, prior], index) => {
          const rate = label === "Savings rate";
          return (
            <div
              key={label}
              className="tw:grid tw:grid-cols-[minmax(0,1fr)_auto] tw:items-center tw:gap-1"
            >
              <dt className="tw:text-subtle">{label}</dt>
              <dd className="tw:m-0 tw:text-right tw:whitespace-nowrap">
                <strong
                  className={
                    index === 0 && value
                      ? value < 0
                        ? "tw:text-negative"
                        : "tw:text-positive"
                      : ""
                  }
                >
                  {value === null
                    ? "—"
                    : rate
                      ? `${value}%`
                      : index === 0 || title === "Investments"
                        ? signedMoney(value)
                        : money(value)}
                </strong>
                <span className="tw:block tw:text-xs tw:text-subtle">
                  <span className="tw:sr-only">
                    Change from previous period{" "}
                  </span>
                  {difference(value, prior, rate)}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function Growth({ summary }: { summary: Summary }) {
  const { previous, attribution, staleCount, undatedCount } = summary;
  const { growth, unexplained, change } = attribution;
  const prior = previous?.growth;
  const comparable = growth && !growth.partial && !prior?.partial;
  const compare = (
    value: number,
    previousValue: number,
    higher: string,
    lower: string,
  ) => {
    const delta = Math.round((value - previousValue) * 100) / 100;
    return delta === 0
      ? ""
      : `${money(Math.abs(delta))} ${delta > 0 ? higher : lower}`;
  };
  const comparison =
    growth && prior
      ? [
          compare(growth.income, prior.income, "more income", "less income"),
          compare(
            growth.expenses,
            prior.expenses,
            "more spending",
            "less spending",
          ),
          comparable &&
            growth.investment !== null &&
            prior.investment !== null &&
            compare(
              growth.investment,
              prior.investment,
              "better returns",
              "worse returns",
            ),
        ]
          .filter(Boolean)
          .join(" · ")
      : "";
  const movements: [string, number | null][] = [
    ["Savings", growth?.savings ?? null],
    ["Investments", growth?.investment ?? null],
    ["Other", growth?.other || null],
    ["Unexplained", unexplained || null],
  ];
  const status = [
    growth?.partial && "Partial attribution",
    growth?.other && `Other changes ${signedMoney(growth.other)}`,
    unexplained && `Unexplained ${signedMoney(unexplained)}`,
    (staleCount || undatedCount) && "Check balance dates",
  ]
    .filter(Boolean)
    .join(" · ");
  const gaps = attribution.accounts?.filter((item) => item.unexplained) ?? [];
  const gap = gaps.length === 1 ? gaps[0] : undefined;
  return (
    <section
      aria-label="Growth breakdown"
      data-worth-growth
      className="tw:min-w-0 tw:text-sm"
    >
      <p className="tw:font-medium tw:leading-5 tw:min-h-10">
        {growth && change !== null
          ? explanation(growth, change)
          : "Add opening and closing balances to explain this period."}
      </p>
      <div className="tw:min-h-10 tw:text-xs tw:leading-5 tw:text-subtle">
        <p>
          {status ||
            (growth ? "Period movement reconciled" : "Attribution unavailable")}
          {gap &&
            gap.unexplained === unexplained &&
            ` · Check ${gap.name} in Accounts`}
        </p>
        <p>
          {previous
            ? `Compared with ${dateText(previous.start)} – ${dateText(previous.end)} · Net worth ${difference(change, previous.change)}`
            : "No comparable prior period"}
        </p>
        {comparison && <p>{comparison}</p>}
      </div>
      <div className="tw:mt-2 tw:grid tw:gap-4 tw:@min-[40rem]:grid-cols-2 tw:overflow-x-auto">
        <Metrics
          title="Savings"
          rows={[
            ["Net savings", growth?.savings ?? null, prior?.savings ?? null],
            ["Income", growth?.income ?? null, prior?.income ?? null],
            ["Net expenses", growth?.expenses ?? null, prior?.expenses ?? null],
            ["Savings rate", growth?.rate ?? null, prior?.rate ?? null],
          ]}
        />
        <Metrics
          title="Investments"
          rows={[
            [
              growth?.partial ? "Partial return" : "Total return",
              growth?.investment ?? null,
              comparable ? (prior?.investment ?? null) : null,
            ],
            [
              "Realized gain or loss",
              growth?.realized ?? null,
              comparable ? (prior?.realized ?? null) : null,
            ],
            [
              "Unrealized change",
              growth?.unrealized ?? null,
              comparable ? (prior?.unrealized ?? null) : null,
            ],
            [
              "Dividends and interest",
              growth?.yield ?? null,
              comparable ? (prior?.yield ?? null) : null,
            ],
          ]}
        />
      </div>
      <p className="tw:mt-1 tw:text-xs tw:text-subtle">
        Changes below each value · pp = percentage points · — unavailable
      </p>
      <Plot
        title="Contributions to net worth change"
        options={(palette) => {
          const data = movements.filter(([, value]) => value !== null);
          const limit = Math.max(
            1,
            ...data.map(([, value]) => Math.abs(value ?? 0)),
          );
          return {
            grid: { top: 4, bottom: 4, left: 90, right: 6 },
            xAxis: { type: "value", min: -limit, max: limit, show: false },
            yAxis: {
              type: "category",
              inverse: true,
              data: data.map(([label]) => label),
              axisLine: { onZero: true, lineStyle: { color: palette.muted } },
              axisTick: { show: false },
              axisLabel: { color: palette.ink, fontSize: 11 },
            },
            tooltip: {
              trigger: "item",
              valueFormatter: (value) => signedMoney(Number(value)),
            },
            series: [
              {
                type: "bar",
                barMaxWidth: 12,
                data: data.map(([, value]) => ({
                  value,
                  itemStyle: {
                    color:
                      value === 0
                        ? palette.muted
                        : value && value < 0
                          ? palette.spending
                          : palette.income,
                  },
                })),
              },
            ],
          };
        }}
      />
    </section>
  );
}
