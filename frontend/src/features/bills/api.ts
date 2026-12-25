import type { FinancialCategory } from "../../components/financial/category-select";
import { today } from "../../components/financial/format";
import type { Agenda, Bill } from "./types";

export async function billsRequest<T>(
  path: string,
  owner: string,
  init?: RequestInit,
): Promise<T> {
  const url = new URL(path, location.origin);
  if (owner) url.searchParams.set("scopeOwner", owner);
  const response = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...init,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(result?.error ?? `Request failed (${response.status})`);
  return result;
}

export function loadAgenda(
  owner: string,
  days: string,
  signal: AbortSignal,
  history = "30",
) {
  return Promise.all([
    billsRequest<Agenda>(
      `/api/bills-agenda?date=${today()}&days=${days}&history=${history}`,
      owner,
      { signal },
    ),
    billsRequest<{ items: Bill[] }>("/api/bills", owner, { signal }),
    billsRequest<{ categories: FinancialCategory[] }>("/api/categories", "", {
      signal,
    }),
  ]);
}
