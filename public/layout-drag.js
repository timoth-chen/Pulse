let layoutEditing = false,
  layoutBeforeEdit = null,
  layoutDrag = null,
  layoutScrollFrame = 0;
const sidebarNav = document.querySelector("nav.tabs");
const layoutBar = document.createElement("div");
layoutBar.className = "layout-body-editor hidden";
layoutBar.innerHTML =
  '<div><strong>Arrange sidebar</strong><span>Drag pages to reorder.</span></div><div><button data-layout-options>Visibility</button><button data-layout-cancel-inline>Cancel</button><button class="primary" data-layout-save-inline>Save</button></div><p role="status"></p>';
sidebarNav.insertBefore(layoutBar, sidebarNav.querySelector("[data-view]"));

function stopBodyLayoutEditing() {
  cancelAnimationFrame(layoutScrollFrame);
  layoutEditing = false;
  layoutDrag = null;
  document.body.classList.remove(
    "layout-dragging",
    "layout-editing",
    "layout-editing-sidebar",
  );
  layoutBar.classList.add("hidden");
  sidebarNav.querySelectorAll(".layout-drag-handle").forEach((node) => {
    node.remove();
  });
}

sidebarCustomize.onclick = () => {
  if (layoutEditing) return;
  layoutBeforeEdit = structuredClone(personalLayout);
  layoutEditing = true;
  document.body.classList.add("layout-editing", "layout-editing-sidebar");
  if (innerWidth <= 900) document.body.classList.add("sidebar-open");
  layoutBar.classList.remove("hidden");
  layoutBar.querySelector("[role=status]").textContent = "";
  for (const id of personalLayout.sidebar.order) {
    const link = sidebarNav.querySelector(`[data-view="${id}"]`);
    if (link) link.prepend(dragHandle(id));
  }
};
layoutBar.querySelector("[data-layout-options]").onclick = () =>
  openLayoutEditor("sidebar");
layoutBar.querySelector("[data-layout-cancel-inline]").onclick = () => {
  applyPersonalLayout(
    PulseLayout.mergeSection(personalLayout, layoutBeforeEdit, "sidebar"),
  );
  stopBodyLayoutEditing();
};
layoutBar.querySelector("[data-layout-save-inline]").onclick = async () => {
  const button = layoutBar.querySelector("[data-layout-save-inline]");
  button.disabled = true;
  try {
    const saved = await put("/api/preferences/layout", {
      layout: personalLayout,
      section: "sidebar",
    });
    applyPersonalLayout(saved.layout);
    stopBodyLayoutEditing();
  } catch (error) {
    layoutBar.querySelector("[role=status]").textContent = error.message;
  } finally {
    button.disabled = false;
  }
};

function dragHandle(id) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "layout-drag-handle";
  button.textContent = "⠿";
  button.title = "Drag to move. Use arrow keys to reorder.";
  button.setAttribute(
    "aria-label",
    `Move ${PulseLayout.sidebar.find((row) => row[0] === id)[1]}`,
  );
  button.onclick = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };
  button.onpointerdown = (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    layoutDrag = { button, y: event.clientY };
    cancelAnimationFrame(layoutScrollFrame);
    layoutScrollFrame = requestAnimationFrame(scrollLayoutDrag);
    document.body.classList.add("layout-dragging");
    button.parentElement.classList.add("layout-being-dragged");
  };
  button.onpointermove = (event) => {
    if (layoutDrag?.button !== button) return;
    layoutDrag.y = event.clientY;
    const targetId = document
      .elementFromPoint(event.clientX, event.clientY)
      ?.closest("nav [data-view]")?.dataset.view;
    const order = personalLayout.sidebar.order,
      from = order.indexOf(id),
      to = order.indexOf(targetId);
    if (to < 0 || from === to) return;
    order.splice(from, 1);
    order.splice(to, 0, id);
    applyPersonalLayout(personalLayout);
    try {
      button.setPointerCapture(event.pointerId);
    } catch {}
  };
  button.onpointerup = button.onpointercancel = () => {
    cancelAnimationFrame(layoutScrollFrame);
    document.body.classList.remove("layout-dragging");
    button.parentElement.classList.remove("layout-being-dragged");
    layoutDrag = null;
  };
  button.onkeydown = (event) => {
    if (
      !["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)
    )
      return;
    event.preventDefault();
    const order = personalLayout.sidebar.order,
      from = order.indexOf(id);
    const to = from + (["ArrowUp", "ArrowLeft"].includes(event.key) ? -1 : 1);
    if (to < 0 || to >= order.length) return;
    [order[from], order[to]] = [order[to], order[from]];
    applyPersonalLayout(personalLayout);
    button.focus();
  };
  return button;
}

function scrollLayoutDrag() {
  if (!layoutDrag || !layoutEditing) return;
  const bounds = sidebarNav.getBoundingClientRect();
  const y = layoutDrag.y;
  if (y < bounds.top + 55) sidebarNav.scrollTop -= 12;
  else if (y > bounds.bottom - 55) sidebarNav.scrollTop += 12;
  layoutScrollFrame = requestAnimationFrame(scrollLayoutDrag);
}
