# Decisions

- **2026-11-30 · Apache ECharts is the financial chart standard.** This superseded Recharts and the temporary Cash Outlook SVG exception. ECharts 6.1.0 is Apache-2.0, works with the vanilla runtime and supports modular imports under Vite/React. The first implementation used the locally served upstream common bundle, about 240 KB gzip. The December 7 decision below replaced it with the shared Vite runtime. Use the upstream options and renderer for all new financial charts. Keep balances and event ordering in the forecast domain. A shaded difference band is deferred because a zero-based area or manually generated polygon could misrepresent sign changes and steps.

- **Approved · 2026-11-30:** library-first engineering, Slate/Indigo design and incremental migration to the [target stack](ENGINEERING_STANDARDS.md).
- **Historical exception, superseded on 2026-11-30:** retain the existing stepped SVG and native controls. Put stable account identity and exact purchase dates in an accessible detail list. See [catalogue](COMPONENT_CATALOG.md).
- **Proposed naming:** Cash Forecast describes the baseline and comparison more broadly than Funds Check. Keep existing navigation labels until a separate naming decision.

- **2026-12-07 · Migrate the Dashboard inside the existing shell.** Use React 19, strictly checked TypeScript, Vite, prefixed Tailwind, shadcn/ui with Base UI, TanStack Query, Lucide and dnd-kit for layout sorting. Keep the existing router, authentication, owner selection, Express and SQLite. The ECharts runtime is built once and shared between React charts and the existing forecast.
- **2026-12-07 · Keep saved Dashboard layouts.** Use the documented priority for default layouts. Normalize missing widgets in stored layouts and preserve custom order, visibility, widths and detail levels. Preferences updates can save one layout section at a time.

- **2026-12-08 · Separate verified cash snapshots from the posted-activity cutoff.** Reconcile scheduled cash independently of whether the ledger has applied subsequent posted records. The [financial rules](FINANCIAL_RULES.md#forecast-reconciliation-and-date-cutoffs) define the cutoff and revised arithmetic.
- **2026-12-08 · Share the financial profile and page action header.** Use the existing authenticated shell and Base UI scope menu. Group React code by feature and organize forecast routes and domain modules together. See [architecture](ARCHITECTURE.md) and the [interaction standards](INTERACTION_STANDARDS.md#global-navbar).


- **Dec 8, 2026 · Restore direct financial scope selection.** Direct named Base UI toggles supersede the dropdown-first decision. Keep the radio menu as a responsive fallback. Follow the [navbar standard](INTERACTION_STANDARDS.md#global-navbar).
- **Dec 8, 2026 · Use one ECharts SVG renderer for Dashboard and Cash Forecast.** Both views keep the registered series and interactions. Production measurements and the rejected Sankey split are in the design acceptance review.

- **Dec 8, 2026 · Adopt explicit frontend and backend source boundaries.** Keep the single root build, Express and SQLite. Move feature modules incrementally and type backend boundaries as their consumers migrate. Keep the legacy shell and forecast bridge active until their scheduled phases.
- **Dec 8, 2026 · Keep a small Action Centre in the default Dashboard.** Preserve the saved layout identifier. Store state for expense acknowledgments and balance snoozes by profile and owner scope. Statement and transaction resolution remain owned by their sources. Leave forecast warnings with the projection.

## Phase 2–3 shell and financial migration

Use one React shell for the whole application and share one forecast feature across Cash Outlook and Cash Forecast. Keep the router and auth bridges until unmigrated pages can use typed integration. Organize Forecast and Bills domain logic under their backend modules. Preserve their CommonJS consumers during relocation and introduce a strict backend runtime build in a separately verified increment.

Generic expense outliers remain optional with persistent acknowledgment. Spending Pace shows observed spending pace and recorded income. A schedule-aware monthly income and expense view remains dependent on Budget Workspace migration.

## Transactions table architecture · Dec 11, 2026

Keep the shared semantic React table and its server-side query and pagination. The isolated TanStack Table 8.21.3 prototype rendered the same 3,900 synthetic rows through the same 200-row pages and inline controls. The prototype exercised selection, ordering, filtering, edits and rollback. In the paired runs the native table rendered in 578 ms and selected loaded rows in 263 ms. TanStack rendered in 643 ms and selected loaded rows in 342 ms. TanStack showed the tested inline update in 208 ms compared with 236 ms for the native table. The prototype added 11,596 gzipped bytes to the static ledger dependency closure and duplicated column and selection state adapters. Retain the native implementation. Reevaluate if a concrete workflow needs table features the existing renderer cannot supply efficiently.

## Financial identity and ledger geometry · Dec 16, 2026

Use the shared category registry for full-colour emoji and inherited subcategory shades with saved overrides. Prefer the native Apple Color Emoji font and use the available platform colour font elsewhere. Keep Lucide for interface, account and relationship icons. Resolve older category preferences at read time and retain stored category identifiers and values. Keep the semantic React ledger with fixed desktop columns and explicit mobile tracks. Equivalent content stays on the same horizontal alignment even when optional indicators are present. [Design system](DESIGN_SYSTEM.md#financial-identity)


## Architecture retirement and presentation verification · Dec 19–20, 2026

Use the nine approved financial colour families and centralized theme semantics. Preserve configured category and subcategory colours and native emoji, and preserve the owner’s saved Dashboard layouts. Use the revised recommended layout for unconfigured views and explicit resets. Keep gross composition and signed outcomes separate in the shared reporting models.

Place scoped asynchronous feature lifecycle ownership beside the corresponding typed UI and leave the authenticated request adapter only while its existing classic callers remain. Start entity insight evidence and ledger retrieval from one filter snapshot. Commit category presentation after the scoped ledger catalogue is reconciled and invalidate both when a superseded scope or ledger error makes the evidence unavailable. Evaluate normal and deliberately delayed read conditions using the same synthetic input.

Capture sign-in from a fresh paint at each theme and viewport, including visible avatar bounds, header identity and a full-page accessibility scan. Keep per-workspace independent acceptance distinct from the engineering self-review.
