import { today } from "../../components/financial/format";
import type { Bill } from "../bills/types";
import type { Transfer } from "./transfer-editor";
import type { mountCalendarWorkspace, mountTransferEditor } from "./workspace";

type Workspace = ReturnType<typeof mountCalendarWorkspace>;
type Context = Parameters<Workspace["render"]>[0];
type CalendarData = NonNullable<Parameters<Workspace["render"]>[1]>;
type Scope = {
  profile: string;
  owner: string;
  person: string;
  name: string;
  version: number;
};
type Read = <T>(url: string) => Promise<T>;
type Write = (url: string, changes: unknown) => Promise<unknown>;
const access = (scope: Scope) =>
  JSON.stringify([scope.profile, scope.owner, scope.version]);

const calendarText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[;,]/g, "\\$&");
function foldCalendarLine(line: string) {
  const encoder = new TextEncoder();
  let result = "";
  let bytes = 0;
  for (const character of line) {
    const size = encoder.encode(character).length;
    if (bytes + size > 75) {
      result += "\r\n ";
      bytes = 1;
    }
    result += character;
    bytes += size;
  }
  return result;
}

export function createCalendarLifecycle({
  month,
  status,
  days,
  navigation,
  exportButton,
  addTransfer,
  addBill,
  editBill,
  transferHost,
  scope,
  view,
  read,
  post,
  put,
  changed,
  refreshBills,
}: {
  month: HTMLInputElement;
  status: HTMLElement;
  days: HTMLElement;
  navigation: HTMLElement;
  exportButton: HTMLButtonElement;
  addTransfer: HTMLButtonElement;
  addBill: HTMLButtonElement;
  editBill: (bill: Bill) => Promise<void>;
  transferHost: HTMLElement;
  scope: () => Scope | undefined;
  view: () => string;
  read: Read;
  post: Write;
  put: Write;
  changed: () => void;
  refreshBills: () => Promise<unknown>;
}) {
  let pending: Promise<typeof import("./workspace")> | undefined;
  let workspace: Workspace | undefined;
  let editor: ReturnType<typeof mountTransferEditor> | undefined;
  let scopeKey = "";
  let data: CalendarData | undefined;
  let loadedMonth = "";
  let selectedDate = "";
  let request = 0;
  let editorRequest = 0;

  function loadModule() {
    pending ??= import("./workspace").catch((reason) => {
      pending = undefined;
      throw reason;
    });
    return pending;
  }
  function currentScope(key: string) {
    const current = scope();
    return current && access(current) === key;
  }
  function clear() {
    request++;
    closeEditor();
    data = undefined;
    selectedDate = "";
    loadedMonth = "";
    scopeKey = "";
    exportButton.disabled = true;
    status.textContent = "";
  }
  function closeEditor() {
    editorRequest++;
    editor?.close();
  }
  function showError(reason: unknown) {
    status.textContent =
      reason instanceof Error
        ? reason.message
        : "Calendar could not load. Try again.";
  }
  async function refreshAfterWrite(key: string) {
    changed();
    if (!currentScope(key)) return;
    await enter();
    if (currentScope(key) && view() === "bills") await refreshBills();
  }
  function context(owner: Scope): Context {
    const key = access(owner);
    const check = () => {
      if (!currentScope(key))
        throw Error("The owner view changed. Reopen Calendar to edit.");
    };
    const write = async (url: string, changes: unknown) => {
      check();
      await put(url, changes);
      await refreshAfterWrite(key);
    };
    return {
      profile: owner.profile,
      owner: owner.owner,
      month: month.value,
      today: today(),
      selectedDate,
      nav: navigation,
      onMonth(value, date = "") {
        month.value = value;
        selectedDate = date;
        void enter();
      },
      onDate(date) {
        selectedDate = date;
        workspace?.render(
          context(owner),
          loadedMonth === month.value ? data : undefined,
        );
      },
      async onBill(id, dueDate, date, amount) {
        check();
        await post(`/api/bills/${encodeURIComponent(id)}/pay`, {
          dueDate,
          date,
          amount,
        });
        await refreshAfterWrite(key);
        if (currentScope(key))
          status.textContent =
            "Payment confirmed. See Completed payments in Bills.";
      },
      onEditBill(id) {
        void openBill(id);
      },
      async onCorrectBill(id, paymentId, transactionId) {
        check();
        await post(
          `/api/bills/${encodeURIComponent(id)}/payments/${encodeURIComponent(paymentId)}/correct`,
          { transactionId },
        );
        await refreshAfterWrite(key);
      },
      onBillAmount(id, dueDate, amount, applyTo) {
        return write(`/api/bills/${encodeURIComponent(id)}/occurrence-amount`, {
          dueDate,
          amount,
          applyTo,
        });
      },
      onTransfer(id, setDate) {
        const row = [
          ...(data?.transfers || []),
          ...(data?.unscheduled || []),
        ].find((item) => item.id === id);
        if (row) void openTransfer(row, setDate);
      },
      onInline(id, field, value) {
        return write(`/api/cash-calendar/transfers/${encodeURIComponent(id)}`, {
          [field]: value,
          revision:
            data?.transfers.find((row) => row.id === id)?.revision ??
            data?.unscheduled.find((row) => row.id === id)?.revision,
        });
      },
      async onTransferPayment(id, date, paid) {
        try {
          await write(
            "/api/cash-calendar/transfers/" +
              encodeURIComponent(id) +
              "/occurrence",
            { date, paid },
          );
        } catch (reason) {
          if (currentScope(key)) showError(reason);
        }
      },
    };
  }
  async function enter() {
    const owner = scope();
    if (!owner) return;
    const key = access(owner);
    if (scopeKey !== key) {
      clear();
      scopeKey = key;
    }
    const revision = ++request;
    const current = () => revision === request && currentScope(key);
    if (!month.value) month.value = today().slice(0, 7);
    const state = context(owner);
    exportButton.disabled = true;
    try {
      const { mountCalendarWorkspace } = await loadModule();
      if (!current()) return;
      workspace ??= mountCalendarWorkspace(days);
      workspace.render(state, loadedMonth === state.month ? data : undefined);
      status.textContent = "Loading calendar…";
      const next = await workspace.read(state, read);
      if (!current()) return;
      data = next;
      loadedMonth = state.month;
      exportButton.disabled = !next.events.length;
      status.textContent = "";
      workspace.render(context(owner), next);
    } catch (reason) {
      if (current()) showError(reason);
    }
  }
  async function openBill(id?: string) {
    const owner = scope();
    if (!owner) return;
    const key = access(owner);
    const revision = ++editorRequest;
    try {
      const bill = id
        ? (await read<{ items: Bill[] }>("/api/bills")).items.find(
            (item) => item.id === id,
          )
        : {
            name: "",
            amount: 0,
            person: owner.person || owner.name,
            nextDueDate: selectedDate,
          };
      if (
        revision !== editorRequest ||
        !currentScope(key) ||
        view() !== "calendar"
      )
        return;
      if (!bill)
        throw Error("This bill is unavailable in the selected owner view.");
      await editBill(bill);
    } catch (reason) {
      if (currentScope(key)) showError(reason);
    }
  }
  addBill.onclick = () => void openBill();
  async function openTransfer(existing?: Transfer, setDate = false) {
    const owner = scope();
    if (!owner) return;
    const key = access(owner);
    if (scopeKey !== key) {
      clear();
      scopeKey = key;
    }
    const activeView = view();
    const revision = ++editorRequest;
    const current = () =>
      revision === editorRequest && currentScope(key) && activeView === view();
    try {
      if (!data) await enter();
      if (!current() || !data) return;
      const { mountTransferEditor } = await loadModule();
      if (!current()) return;
      editor ??= mountTransferEditor(transferHost);
      const date = activeView === "calendar" ? selectedDate : "";
      const endpoint =
        "/api/cash-calendar/transfers" +
        (existing ? `/${encodeURIComponent(existing.id)}` : "");
      const authorize = () => {
        if (!current())
          throw Error(
            "The owner view changed. Reopen the transfer to continue.",
          );
      };
      editor.open({
        existing,
        setDate,
        date,
        profile: owner.name,
        owner: owner.person,
        options: data,
        close: closeEditor,
        async save(payload) {
          authorize();
          if (existing) await put(endpoint, payload);
          else await post(endpoint, payload);
          if (current() && payload.date) {
            month.value = payload.date.slice(0, 7);
            selectedDate = payload.date;
          }
          await refreshAfterWrite(key);
        },
        async cancel() {
          authorize();
          await post(`${endpoint}/cancel`, {});
          await refreshAfterWrite(key);
        },
      });
    } catch (reason) {
      if (current()) showError(reason);
    }
  }

  addTransfer.onclick = () => {
    void openTransfer();
  };
  document.addEventListener("pulse-bill-saved", () => {
    if (view() === "calendar") void enter();
    else {
      data = undefined;
      exportButton.disabled = true;
    }
  });
  exportButton.onclick = () => {
    const owner = scope();
    if (
      !owner ||
      access(owner) !== scopeKey ||
      !data?.events.length ||
      loadedMonth !== month.value
    )
      return;
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Pulse//Cash Calendar//EN",
      "CALSCALE:GREGORIAN",
    ];
    for (const [index, event] of data.events.entries()) {
      lines.push(
        "BEGIN:VEVENT",
        `UID:${month.value}-${index}-${stamp}@pulse-calendar`,
        `DTSTAMP:${stamp}`,
        `DTSTART;VALUE=DATE:${event.date.replace(/-/g, "")}`,
        `SUMMARY:${calendarText(event.label)}`,
        `DESCRIPTION:${calendarText(event.kind)}`,
        "END:VEVENT",
      );
    }
    lines.push("END:VCALENDAR", "");
    const url = URL.createObjectURL(
      new Blob([lines.map(foldCalendarLine).join("\r\n")], {
        type: "text/calendar;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `pulse-calendar-${month.value}.ics`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  return { enter, openTransfer, closeEditor, clear };
}
