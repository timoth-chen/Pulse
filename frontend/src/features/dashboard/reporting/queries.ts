import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AlertAction,
  AlertState,
  DashboardHome,
  DashboardReport,
  Reporting,
} from "../types";
import { reportParams } from "./dates";

async function dashboardRequest<T>(
  path: string,
  owner: string,
  params: Record<string, string>,
  init: RequestInit,
): Promise<T> {
  const query = new URLSearchParams({
    ...params,
    ...(owner ? { scopeOwner: owner } : {}),
  });
  const response = await fetch(`${path}?${query}`, init);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(
      typeof payload?.error === "string"
        ? payload.error
        : `Request failed (${response.status})`,
    );
  }
  return response.json();
}

export function useDashboardQueries(
  profile: string,
  owner: string,
  reporting: Reporting,
  widgetPeriods: {
    grouping: string;
    budgetMonth: string;
    worthPeriod: string;
    worthAccount: string;
  },
) {
  const params = { ...reportParams(reporting), ...widgetPeriods };
  const report = useQuery<DashboardReport>({
    queryKey: ["dashboard", profile, owner, "report", params],
    refetchOnWindowFocus: true,
    placeholderData: (previous, query) =>
      query?.queryKey[1] === profile && query.queryKey[2] === owner
        ? previous
        : undefined,
    queryFn: ({ signal }) =>
      dashboardRequest<DashboardReport>("/api/dashboard", owner, params, {
        signal,
      }),
  });
  const home = useQuery({
    queryKey: ["dashboard", profile, owner, "home"],
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      dashboardRequest<DashboardHome>(
        "/api/dashboard/home",
        owner,
        {},
        { signal },
      ),
  });
  return { report, home };
}

export function useAlertUpdate(profile: string, owner: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      state,
      action,
    }: {
      state: AlertState;
      action: AlertAction;
    }) =>
      dashboardRequest<{ ok: true }>(
        "/api/dashboard/alert-state",
        owner,
        {},
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key: state.key,
            condition: state.condition,
            action,
          }),
        },
      ),
    onSettled: () =>
      client.invalidateQueries({
        queryKey: ["dashboard", profile, owner, "report"],
      }),
  });
}

export function useInvestmentHistory(
  profile: string,
  owner: string,
  period: string,
) {
  return useQuery({
    queryKey: ["dashboard", profile, owner, "investment-history", period],
    refetchOnWindowFocus: true,
    queryFn: ({ signal }) =>
      dashboardRequest<{
        history: { date: string; value: number }[];
        coverage: { added: number; removed: number };
      }>("/api/dashboard/investment-history", owner, { period }, { signal }),
  });
}
