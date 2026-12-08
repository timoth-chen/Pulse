import { QueryClient } from "@tanstack/react-query";
import type { Forecast, ForecastAccount, Setup } from "./types";

export const forecastQueryClient = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: 0 } },
});
export async function forecastRequest<T>(
  path: string,
  scope: string,
  method: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(
    `${path}${scope ? `${path.includes("?") ? "&" : "?"}scopeOwner=${encodeURIComponent(scope)}` : ""}`,
    {
      method,
      signal,
      headers: { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    },
  );
  const json = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(json?.error ?? `Request failed (${response.status})`);
  return json;
}

export function requestForecast(
  profile: string,
  scope: string,
  revision: number,
  body: unknown,
) {
  return forecastQueryClient.fetchQuery({
    queryKey: ["forecast", profile, scope, revision, body],
    queryFn: ({ signal }) =>
      forecastRequest<Forecast>(
        "/api/funds-setup/check",
        scope,
        "POST",
        body,
        signal,
      ),
  });
}

export function cancelForecastRequests() {
  void forecastQueryClient.cancelQueries({ queryKey: ["forecast"] });
}

export function updatePayrollOccurrence(
  scope: string,
  date: string,
  skip: boolean,
) {
  return forecastRequest<{ setup: Setup }>(
    "/api/funds-setup/payroll-occurrence",
    scope,
    "PUT",
    { date, skip },
  );
}

export async function loadForecastSetup(profile: string, scope: string) {
  return forecastQueryClient.fetchQuery({
    queryKey: ["forecast-setup", profile, scope],
    queryFn: async ({ signal }) => {
      const [accounts, state] = await Promise.all([
        forecastRequest<{ items: ForecastAccount[] }>(
          "/api/accounts",
          scope,
          "GET",
          undefined,
          signal,
        ),
        forecastRequest<{ setup: Setup | null }>(
          "/api/funds-setup",
          scope,
          "GET",
          undefined,
          signal,
        ),
      ]);
      return {
        accounts: accounts.items.filter((row) => !row.archived),
        setup: state.setup,
      };
    },
  });
}

export function saveForecastSetup(scope: string, setup: Setup) {
  return forecastRequest<{ setup: Setup }>(
    "/api/funds-setup",
    scope,
    "PUT",
    setup,
  );
}
