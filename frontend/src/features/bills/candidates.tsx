import { useQuery } from "@tanstack/react-query";
import { Disclosure, LedgerRow } from "../../components/financial/display";
import { dateText, money } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { billsRequest } from "./api";
import { FormStatus } from "./rows";
import type { Bill, Candidate } from "./types";

export function RecurringCandidates({
  queryKey,
  owner,
  edit,
}: {
  queryKey: readonly string[];
  owner: string;
  edit: (bill: Bill) => void;
}) {
  const query = useQuery({
    queryKey: [...queryKey, "patterns"],
    queryFn: ({ signal }) =>
      billsRequest<{ candidates: Candidate[] }>(
        "/api/recurring-candidates",
        owner,
        { signal },
      ),
    enabled: false,
  });
  const candidates = query.data?.candidates;
  return (
    <Disclosure label="Find recurring patterns">
      <Button
        variant="outline"
        disabled={query.isFetching}
        onClick={() => query.refetch()}
      >
        {query.isFetching ? "Checking history…" : "Check transaction history"}
      </Button>
      {query.isError && <FormStatus>{query.error.message}</FormStatus>}
      {candidates?.length === 0 && (
        <p>No untracked recurring patterns found.</p>
      )}
      {candidates && candidates.length > 40 && (
        <p>Showing the 40 most recent patterns.</p>
      )}
      <ul>
        {candidates?.slice(0, 40).map((candidate) => (
          <LedgerRow
            key={candidate.key}
            name={candidate.name}
            value={money(candidate.amount)}
            detail={`${candidate.account} · ${candidate.occurrences} observed dates · Last seen ${dateText(candidate.lastDate)}${candidate.stale ? " · Verify still active" : ""}${candidate.variable ? " · Amount varies" : ""}`}
            action={
              <Button
                variant="outline"
                onClick={() =>
                  edit({
                    name: candidate.name,
                    amount: candidate.amount,
                    frequency: candidate.frequency,
                    nextDueDate: candidate.proposedDueDate,
                    kind: candidate.variable ? "variable" : "fixed",
                    payFromAccountId: candidate.accountId,
                    person: candidate.person,
                    matchMerchant: candidate.name,
                    detectionKey: candidate.key,
                  })
                }
              >
                Review
              </Button>
            }
          />
        ))}
      </ul>
    </Disclosure>
  );
}
