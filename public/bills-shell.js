let billsModule;
let billsWorkspace;
let billRequest = 0;
let billsGeneration = 0;

async function renderBillsWorkspace(initialBill, target) {
  const generation = billsGeneration;
  if (!signedInUser) return;
  const profile = signedInUser.id, owner = selectedOwner;
  billsModule ||= import("/dashboard-assets/bills.js").catch((error) => {
    billsModule = null;
    throw error;
  });
  const { mountBills } = await billsModule;
  if (generation !== billsGeneration || owner !== selectedOwner || profile !== signedInUser?.id) return;
  billsWorkspace ||= mountBills($("bills-root"));
  billsWorkspace.render({
    active: activePulseView === "bills",
    profile,
    owner,
    defaultOwner: activeOwnerName() || signedInUser.name,
    people: scopeOwners.filter(({ value }) => value && !value.startsWith("__")).map(({ label }) => label),
    request: ++billRequest,
    initialBill,
    target,
    changed: () => {
      document.dispatchEvent(new Event("pulse:financial-records-changed"));
      document.dispatchEvent(new Event("pulse-bill-saved"));
    },
    repayments: openBudgetRepayments,
    openTransfer: openCalendarTransfer,
  });
  return billsWorkspace.refresh(profile, owner);
}

function loadBills(target) {
  return renderBillsWorkspace(undefined, target).catch((error) => {
    if (activePulseView === "bills") $("billsError").textContent = error.message;
  });
}

function editBill(bill) {
  return renderBillsWorkspace(bill);
}

function openBillStatementReview(id, date) {
  goView("bills", { id, date });
}

function clearBillsWorkspace() {
  billsGeneration++;
  billsWorkspace?.clear();
  $("billsError").textContent = "";
}
