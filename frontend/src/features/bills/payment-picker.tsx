import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { dateText, signedMoney } from "../../components/financial/format";
import { Button } from "../../components/ui/button";
import { ChoicePicker } from "../../components/ui/choice-picker";
import { billsRequest } from "./api";

type Payment = {
  id: string;
  date: string;
  amount: number;
  account?: string;
  merchant: string;
  displayName?: string;
  hidden?: boolean;
  scopePartial?: boolean;
  transferLinkId?: string;
};

export function PaymentPicker({
  name,
  direction,
  scope,
}: {
  name: string;
  direction: "in" | "out" | "shared";
  scope: { profile: string; owner: string };
}) {
  const [open, setOpen] = useState(false);
  const query = useQuery({
    queryKey: ["bills", scope.profile, scope.owner, "posted-payments"],
    enabled: open,
    queryFn: ({ signal }) =>
      billsRequest<{ transactions: Payment[] }>(
        "/api/transactions?status=posted&limit=200",
        scope.owner,
        { signal },
      ),
  });
  const choices = (query.data?.transactions ?? [])
    .filter(
      (row) =>
        !row.hidden &&
        !row.scopePartial &&
        !row.transferLinkId &&
        row.amount !== 0 &&
        (direction === "shared" || row.amount > 0 === (direction === "in")),
    )
    .map((row) => ({
      value: row.id,
      label: row.displayName || row.merchant,
      detail: [signedMoney(row.amount), dateText(row.date), row.account]
        .filter(Boolean)
        .join(" · "),
    }));
  return (
    <ChoicePicker
      label="recent payments"
      value=""
      choices={choices}
      loading={query.isPending}
      error={query.error?.message}
      retry={() => void query.refetch()}
      onOpen={() => setOpen(true)}
      onClose={() => setOpen(false)}
      choose={(id) => {
        location.assign(`/transactions/${encodeURIComponent(id)}`);
      }}
      trigger={
        <Button
          variant="outline"
          size="compact"
          aria-label={`Match payment for ${name}`}
        >
          Match payment
        </Button>
      }
    />
  );
}
