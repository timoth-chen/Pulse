import { useState } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { dateText, signedMoney } from "../../components/financial/format";
import { Checkbox } from "../../components/ui/checkbox";

const fields = [
  ["date", "Date"],
  ["merchant", "Description"],
  ["amount", "Amount"],
  ["debit", "Money out"],
  ["credit", "Money in"],
  ["account", "Account"],
  ["person", "Owner"],
  ["id", "Source transaction ID"],
] as const;
type Column = (typeof fields)[number][0];
type Columns = Partial<Record<Column, string>>;
type Source = {
  source: string;
  type: string;
  rowCount: number;
  suggestedAccountId?: string;
};
type Account = {
  id: string;
  type: string;
  name: string;
  owners?: string[];
  person?: string;
  sourceIdentifiers?: { provider: string; kind: string; source: string }[];
};
export type Inspection = {
  kind?: string;
  suggestedAccountId?: string;
  bank: {
    headers: string[];
    columns: Columns;
    samples: string[][];
    hasHeader: boolean;
    dateFormat?: string;
    amountSign?: string;
  };
  preset?: { columns: Columns; dateFormat?: string; amountSign?: string };
  accounts: Account[];
  sources: Source[];
};
type Mapping = {
  columns: Columns;
  accountMap: Record<string, string>;
  rememberFormat: boolean;
};

export type MappingSample = {
  rows: {
    line: number;
    date: string;
    description: string;
    amount: number | null;
    error: string;
  }[];
};

type SampleState = MappingSample | { message: string; pending?: boolean };

function MappingPreview({ state }: { state: SampleState }) {
  return (
    <section aria-label="Mapping preview" className="tw:min-w-0">
      <h4 className="tw:mb-2">Mapping preview</h4>
      <div aria-live="polite" aria-atomic="true">
        {"message" in state ? (
          <p
            className="tw:m-0 tw:text-sm tw:text-subtle"
            aria-busy={state.pending}
          >
            {state.message}
          </p>
        ) : (
          <ul className="tw:m-0 tw:grid tw:list-none tw:gap-2 tw:p-0 tw:text-sm">
            {state.rows.map(({ line, date, description, amount, error }) => (
              <li
                className="tw:flex tw:flex-wrap tw:items-start tw:justify-between tw:gap-x-3 tw:gap-y-1"
                key={line}
              >
                <div className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere">
                  <span className="tw:block tw:font-medium">{description}</span>
                  <span className="tw:text-subtle">{dateText(date)}</span>
                </div>
                {error || amount === null ? (
                  <span className="tw:font-medium tw:text-negative">
                    {error || "Amount unavailable"}
                  </span>
                ) : (
                  <div className="tw:text-end">
                    <span className="tw:block tw:font-medium tw:whitespace-nowrap tw:tabular-nums">
                      {signedMoney(amount)}
                    </span>
                    <span className="tw:text-subtle">
                      {amount < 0
                        ? "Money out"
                        : amount > 0
                          ? "Money in"
                          : "No movement"}
                    </span>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

function headingKey(value: string) {
  return value.trim().toLowerCase().replace(/[_-]+/g, " ");
}

function ColumnMapping({
  info,
  mapping,
  change,
}: {
  info: Inspection;
  mapping: Mapping;
  change: (result: Mapping) => void;
}) {
  const { headers, samples } = info.bank;
  const [columns, setColumns] = useState(mapping.columns);
  return fields.map(([key, label]) => (
    <label
      className="tw:m-0 tw:grid tw:min-w-0 tw:items-center tw:gap-x-3 tw:gap-y-1 tw:text-[13px] tw:max-[500px]:grid-cols-[minmax(6rem,1fr)_minmax(0,2fr)]"
      key={key}
    >
      <span>
        {label}
        {(key === "date" || key === "merchant") && (
          <span className="tw:block tw:text-xs tw:text-subtle">Required</span>
        )}
      </span>
      <select
        className="tw:min-w-0 tw:w-full"
        data-bank-column={key}
        aria-label={label}
        required={key === "date" || key === "merchant"}
        value={columns[key] ?? ""}
        onChange={(event) => {
          const next = { ...columns, [key]: event.currentTarget.value };
          setColumns(next);
          change({ ...mapping, columns: next });
        }}
      >
        <option value="">
          {key === "account" || key === "person"
            ? `Selected ${label.toLowerCase()}`
            : "Not in this file"}
        </option>
        {[...new Set(headers)].filter(Boolean).map((header) => (
          <option key={header}>{header}</option>
        ))}
      </select>
      {columns[key] && (
        <small className="tw:wrap-anywhere tw:font-normal tw:text-subtle tw:max-[500px]:col-start-2">
          {samples[0]?.[headers.indexOf(columns[key])]}
        </small>
      )}
    </label>
  ));
}

function SourceMapping({
  info,
  mapping,
  change,
}: {
  info: Inspection;
  mapping: Mapping;
  change: (result: Mapping) => void;
}) {
  const [accountMap, setAccountMap] = useState(mapping.accountMap);
  const accounts = info.accounts.filter(({ type }) => type === "investment");
  if (info.kind !== "investment")
    return <h4>Wealthsimple {info.kind} transactions detected</h4>;
  return (
    <>
      <h4>Match investment accounts</h4>
      <p>
        Choose a destination for each source. Imported activity stays separate
        from spending.
      </p>
      <div className="tw:my-5 tw:grid tw:items-start tw:gap-x-6 tw:gap-y-4.5 tw:min-[601px]:grid-cols-2">
        {info.sources.map((source) => {
          const account = accounts.find(
            ({ id }) => id === accountMap[source.source],
          );
          return (
            <label
              key={source.source}
              className="tw:m-0 tw:flex tw:min-w-0 tw:flex-col tw:gap-[7px] tw:text-[13px]"
            >
              {source.type} · {source.rowCount || 0} activities · …
              {source.source.slice(-4)}
              <select
                className="tw:min-w-0"
                data-provider-account={source.source}
                value={account?.id ?? ""}
                required
                onChange={(event) => {
                  const next = {
                    ...accountMap,
                    [source.source]: event.currentTarget.value,
                  };
                  setAccountMap(next);
                  change({ ...mapping, accountMap: next });
                }}
              >
                <option value="">Choose existing investment account</option>
                {accounts.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
              {account && (
                <small>
                  Owner ·{" "}
                  {account.owners?.length
                    ? account.owners.join(" & ")
                    : account.person || "Not set"}
                </small>
              )}
            </label>
          );
        })}
      </div>
    </>
  );
}

function SourceSample({
  info,
  change,
}: {
  info: Inspection;
  change: (remember: boolean) => void;
}) {
  const { headers, samples } = info.bank;
  const [remember, setRemember] = useState(true);
  return (
    <>
      <h4>{info.preset ? "Saved column mapping" : "Match your columns"}</h4>
      <p className="tw:my-2 tw:text-sm tw:text-subtle">
        Confirm the suggested date, description and amount columns. If the file
        separates payments and deposits, match Money out and Money in. Date,
        Description and an amount mapping are required.
      </p>
      <section
        className="source-sample"
        aria-label="Scrollable source sample"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The scroll region must be reachable by keyboard.
        tabIndex={0}
      >
        <table aria-label="Source sample">
          <thead>
            <tr>
              {headers.map((header, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: Source columns can repeat and retain file order.
                <th key={index} scope="col">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {samples.map((row, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: Preview records preserve row order and can be identical.
              <tr key={index}>
                {headers.map((_, col) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: A column is its original position in the file.
                  <td key={col}>{row[col] || "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      <label
        id="rememberBankFormatLabel"
        htmlFor="rememberBankFormat"
        className="tw:my-4 tw:flex tw:items-start tw:gap-2.5 tw:text-[13px]"
      >
        <Checkbox
          id="rememberBankFormat"
          aria-labelledby="rememberBankFormatLabel"
          checked={remember}
          onCheckedChange={(checked) => {
            setRemember(checked);
            change(checked);
          }}
        />
        Remember this format
      </label>
    </>
  );
}

export function mountImportMapping(
  columns: HTMLElement,
  source: HTMLElement,
  preview: HTMLElement,
  onChange: () => void,
) {
  const columnRoot = createRoot(columns);
  const sourceRoot = createRoot(source);
  const previewRoot = createRoot(preview);
  let revision = 0;
  let current: Mapping = { columns: {}, accountMap: {}, rememberFormat: false };
  return {
    read: () => current,
    sample(state: SampleState | null) {
      preview.hidden = state === null;
      previewRoot.render(state && <MappingPreview state={state} />);
    },
    render(info: Inspection | null) {
      revision++;
      current = {
        columns: {},
        accountMap: {},
        rememberFormat: !!info && !info.kind,
      };
      if (info?.kind === "investment") {
        const allowed = new Set(
          info.accounts
            .filter(({ type }) => type === "investment")
            .map(({ id }) => id),
        );
        current.accountMap = Object.fromEntries(
          info.sources.map(({ source, suggestedAccountId }) => [
            source,
            suggestedAccountId && allowed.has(suggestedAccountId)
              ? suggestedAccountId
              : "",
          ]),
        );
      }
      if (info && !info.kind) {
        const suggested = { ...info.bank.columns, ...info.preset?.columns };
        current.columns = Object.fromEntries(
          fields.map(([key]) => [
            key,
            info.bank.headers.find(
              (header) =>
                headingKey(header) === headingKey(suggested[key] ?? ""),
            ) ?? "",
          ]),
        );
      }
      const update = (mapping: Partial<Mapping>) => {
        current = { ...current, ...mapping };
        onChange();
      };
      flushSync(() => {
        columnRoot.render(
          info && !info.kind ? (
            <ColumnMapping
              key={revision}
              info={info}
              mapping={current}
              change={({ columns }) => update({ columns })}
            />
          ) : null,
        );
        sourceRoot.render(
          info &&
            (info.kind ? (
              <SourceMapping
                key={revision}
                info={info}
                mapping={current}
                change={({ accountMap }) => update({ accountMap })}
              />
            ) : (
              <SourceSample
                key={revision}
                info={info}
                change={(rememberFormat) => update({ rememberFormat })}
              />
            )),
        );
      });
    },
  };
}
