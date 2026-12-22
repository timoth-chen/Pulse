import { request } from "./browser-session";

const financialWrite =
  /^(?:\/api\/(?:transactions(?:[/?]|$)|expenses(?:[/?]|$)|budget-workspace\/repayment(?:[/?]|$)|bills(?:[/?]|$)|reimbursements(?:[/?]|$)|transfer-links(?:[/?]|$)|transfers(?:[/?]|$)|accounts(?:[/?]|$))|\/api\/(?:transaction-imports|balance-imports)\/[^/?]+\/commit(?:\?|$))/;

async function send<T>(path: string, method: string, payload?: unknown) {
  const data = await request<T>(path, {
    method,
    body: method === "DELETE" ? undefined : JSON.stringify(payload || {}),
  });
  if (financialWrite.test(path))
    document.dispatchEvent(new Event("pulse:financial-records-changed"));
  return data;
}

export const workspaceRequests = {
  read: request,
  write: <T>(path: string, value?: unknown) => send<T>(path, "POST", value),
  update: <T>(path: string, value: unknown) => send<T>(path, "PUT", value),
  remove: <T>(path: string) => send<T>(path, "DELETE"),
};
