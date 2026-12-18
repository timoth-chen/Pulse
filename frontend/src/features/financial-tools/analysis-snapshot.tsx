import {
  QueryClient,
  QueryClientProvider,
  useQuery,
} from "@tanstack/react-query";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { Button, buttonVariants } from "../../components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "../../components/ui/dialog";
import { SelectField } from "../../components/ui/financial-fields";
import type { SelectOption } from "../../components/ui/select";
import { dateText } from "../dashboard/reporting/format";

type Snapshot = {
  scope: { owner: string };
  generatedAt: string;
  instructions: string;
  manifest: { counts: Record<string, number> };
  coverage: {
    firstTransaction?: string;
    lastTransaction?: string;
    warnings: string[];
  };
};
type Options = {
  profile: string;
  owner: string;
  owners: SelectOption[];
  read: (owner: string, signal: AbortSignal) => Promise<Snapshot>;
  download: (owner: string) => string;
  close: () => void;
};
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 0, gcTime: 0 } },
});
const counts = [
  ["accounts", "Accounts"],
  ["transactions", "Transactions"],
  ["holdings", "Holdings"],
  ["investmentActivities", "Investment activities"],
  ["bills", "Bills"],
  ["payroll", "Pay stubs"],
];
function Analysis({ profile, owner, owners, read, download, close }: Options) {
  const [selected, setSelected] = useState(
    !owner || owners.some((option) => option.value === owner)
      ? owner
      : "__choose__",
  );
  const [status, setStatus] = useState("");
  const result = useQuery({
    queryKey: ["financial-analysis-export", profile, selected],
    enabled: selected !== "__choose__",
    queryFn: ({ signal }) => read(selected, signal),
  });
  const data = result.data;
  async function copy() {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(
        `Please analyze my full financial situation using the attached Pulse JSON snapshot for ${data.scope.owner}.\n\n${data.instructions}`,
      );
      setStatus(
        "Prompt copied. Attach the downloaded snapshot JSON file in your chosen assistant.",
      );
    } catch {
      setStatus(
        "Clipboard access is unavailable. The analysis instructions are also included in the JSON file.",
      );
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <DialogContent>
        <div className="tw:pr-8">
          <DialogTitle>Your full financial picture</DialogTitle>
          <DialogDescription>
            Prepare a dated snapshot of selected financial records for your own
            review.
          </DialogDescription>
        </div>
        <div className="tw:grid tw:min-h-0 tw:gap-3 tw:overflow-y-auto tw:pr-1">
          <div className="pulse-financial-form">
            <SelectField
              label="Include"
              value={selected}
              change={(owner) => {
                setSelected(owner);
                setStatus("");
              }}
              options={[
                ...(selected === "__choose__"
                  ? [
                      {
                        value: "__choose__",
                        label: "Choose a person or Everyone",
                      },
                    ]
                  : []),
                { value: "", label: "Everyone · household picture" },
                ...owners.filter((option) => option.value),
              ]}
            />
          </div>
          {result.error ? (
            <div className="tw:grid tw:justify-items-start tw:gap-2">
              <p role="alert" className="tw:m-0 tw:text-negative">
                {result.error.message}
              </p>
              <Button variant="outline" onClick={() => void result.refetch()}>
                Retry
              </Button>
            </div>
          ) : data ? (
            <>
              <dl className="tw:m-0 tw:grid tw:grid-cols-2 tw:gap-3 tw:sm:grid-cols-3">
                {counts.map(([key, label]) => (
                  <div className="tw:min-w-0" key={key}>
                    <dt className="tw:text-sm tw:text-subtle">{label}</dt>
                    <dd className="tw:m-0 tw:font-semibold tw:tabular-nums">
                      {(data.manifest.counts[key] ?? 0).toLocaleString("en-CA")}
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="tw:m-0 tw:text-sm tw:text-subtle">
                {data.scope.owner} · {dateText(data.generatedAt.slice(0, 10))} ·
                CAD
                {data.coverage.firstTransaction && data.coverage.lastTransaction
                  ? ` · Activity ${dateText(data.coverage.firstTransaction)} – ${dateText(data.coverage.lastTransaction)}`
                  : ""}
              </p>
              <details open={!!data.coverage.warnings.length}>
                <summary className="tw:cursor-pointer tw:font-medium tw:text-sm">
                  Data coverage{" "}
                  {data.coverage.warnings.length
                    ? `· ${data.coverage.warnings.length} items`
                    : ""}
                </summary>
                {data.coverage.warnings.length ? (
                  <ul className="tw:ps-4 tw:text-sm tw:text-subtle">
                    {data.coverage.warnings.map((warning) => (
                      <li className="tw:py-1" key={warning}>
                        {warning}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="tw:text-sm tw:text-subtle">
                    No missing dates or unpriced holdings were detected in saved
                    records. Imported activity may be incomplete.
                  </p>
                )}
              </details>
            </>
          ) : selected === "__choose__" ? (
            <p className="tw:m-0 tw:text-sm tw:text-subtle">
              Choose a named owner or Everyone to prepare the snapshot.
            </p>
          ) : (
            <p role="status" className="tw:m-0 tw:text-sm tw:text-subtle">
              Preparing the financial overview…
            </p>
          )}
          <details className="tw:border-t tw:border-line tw:pt-2">
            <summary className="tw:cursor-pointer tw:text-sm tw:font-medium">
              What the snapshot includes
            </summary>
            <p className="tw:text-sm tw:text-subtle">
              Saved transactions, account and loan balances, holdings,
              investment activity, bills, payroll figures, budget plans, notes
              and original transaction descriptions.
            </p>
            <p className="tw:text-sm tw:text-subtle">
              Credentials, sessions, drafts and original document files are
              excluded. This downloads a local JSON file. You can choose where
              to attach it.
            </p>
          </details>
          {status && (
            <p role="status" className="tw:m-0 tw:text-sm tw:text-subtle">
              {status}
            </p>
          )}
        </div>
        <div className="tw:flex tw:flex-wrap tw:justify-end tw:gap-2">
          <Button
            variant="outline"
            disabled={!data}
            onClick={() => void copy()}
          >
            Copy analysis prompt
          </Button>
          {data ? (
            <a
              className={buttonVariants({ variant: "default" })}
              href={download(selected)}
              download
            >
              Download full snapshot
            </a>
          ) : (
            <Button disabled>Download full snapshot</Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
export function openAnalysisSnapshot(props: Omit<Options, "close">) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    if (host.isConnected) {
      root.unmount();
      host.remove();
    }
  };
  root.render(
    <QueryClientProvider client={client}>
      <Analysis {...props} close={close} />
    </QueryClientProvider>,
  );
  return close;
}
export function mountAnalysisEntry(
  host: HTMLElement,
  settings: boolean,
  open: () => void,
) {
  const root = createRoot(host);
  root.render(
    <div
      className={`tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 ${settings ? "tw:py-3" : "pulse-panel tw:mb-3"}`}
    >
      <div className="tw:min-w-0">
        <h3 className="tw:m-0 tw:text-base">
          {settings ? "Analyze your finances" : "Your full financial picture"}
        </h3>
        <p className="tw:m-0 tw:text-sm tw:text-subtle">
          Prepare saved financial records for a whole-picture review.
        </p>
      </div>
      <Button onClick={open}>Prepare AI snapshot</Button>
    </div>,
  );
}
