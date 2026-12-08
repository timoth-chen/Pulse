# Component catalogue

| Need | Current Pulse components | Approved migration default |
| --- | --- | --- |
| Buttons, input, select, disclosure, dialog | Native HTML and shared CSS | shadcn/ui on Base UI |
| Forms and validation | Native constraints and domain validators | React Hook Form and Zod |
| Charts | Apache ECharts for Dashboard and Cash Forecast | Apache ECharts, composed with shadcn/ui presentation |
| Lists and tables | Native lists and tables | TanStack Table, Virtual when measured |
| Notifications and overlays | Existing status, dialog and toast patterns | Sonner and shadcn/ui |
| Dates | Native date field and shared calendar helpers | React DayPicker and timezone-aware date-fns |
| Icons | Existing SVG patterns and neutral fallback | Lucide React, verified licensed brands |

Use ECharts for new and migrated financial charts. Evaluate optional entries from the table when a use case warrants adoption. Reuse library options for axes, series, markers, tooltips and pointer interactions. Keep calculations in the finance domain and retain accessible keyboard navigation and text summaries. Legacy charts outside the Dashboard and Cash Forecast remain until their page is migrated. Purchase rows use native inputs and selects. The small account-type glyph is a generic SVG fallback without brand artwork. Record new exceptions here. Include the affected surfaces, preferred alternatives considered, rationale, verification and a retirement condition.

Cash Outlook and Cash Forecast share the forecast renderer, native controls, currency formatting, account icon treatment, and purchase rows in `public/funds-quick.js`, and the chart in `public/funds-chart.js`. The full view adds the transaction timeline and setup editor. Existing Pulse button variants and native `details` remain the default.

## Final Dashboard inventory

Feature paths are relative to `frontend/src/features/dashboard/` unless marked otherwise.

| Component | Actual implementation | Ownership and exception |
| --- | --- | --- |
| Top navbar and title | Existing shell in `public/compact-shell.js`, React page actions in `header.tsx` | Shared router stays compatible with legacy pages. Secondary Calendar and Customize actions use the Base UI Menu. |
| Financial profile | Base UI Toggle Group and Toggle in `frontend/src/app/profile-selector.tsx`; Base UI radio menu fallback | Direct named choices use pressed state, keyboard navigation and full accessible names. Narrow or crowded headers use the shared menu. Authentication remains independent. |
| Contextual navigation | Native anchors in `widgets/widget-ui.tsx`, Lucide directional icon | Browser navigation semantics and native keyboard activation. The shell handles ordinary same-tab navigation. |
| Financial rows and disclosures | Semantic lists, Base UI Button and native `details` in `widgets/widget-ui.tsx` | Exact amounts, natural multiline separation, inset keyboard focus and shared sizing. No duplicate row primitive for bills, activity, alert groups or legend categories. |
| Income and net worth | `widgets/summaries.tsx` | Server-calculated values, native summary layout and coverage disclosure. |
| Budget | `widgets/budget.tsx` and native progress | Actual workspace allocations and cents-based summary. Remaining or overage is primary. Native meters retain full accessible percentages and exact figures. Fixed, Flexible and Non-monthly use distinct Workspace totals. |
| Action Centre | `widgets/attention.tsx`, shared financial rows and native chevron disclosures | Urgent statements and flagged records hand off to their existing workflows. Base UI buttons manage profile- and scope-specific expense acknowledgment and balance snooze. Generic expense outliers are available through a closed optional disclosure outside the active alert list. Keeps the saved `attention` layout key. |
| Bills, activity, holdings and savings | `widgets/household.tsx` | Shared financial rows and links, progressive disclosure and semantic progress. Money and secondary details remain text. |
| Spending and trend charts | ECharts in `charts/` with shared modular SVG runtime; chart widgets in `widgets/trends.tsx` and `widgets/spending-mix.tsx` | Native ECharts axes, pointer interaction and tooltip. Use text and table equivalents plus keyboard actions. |
| Optional report widgets | `widgets/reports.tsx` | Largest expenses and transaction breakdown keep their existing actions. Optional Sankey uses the same chart runtime. |
| Reporting dates | Base UI Popover and native date fields in `reporting/date-control.tsx` | ISO dates, Toronto today and explicit custom-range submission. |
| Dashboard layout | Base UI Dialog, dnd-kit and native controls in `layout/editor.tsx` | Keyboard, pointer and explicit move buttons. CSS Grid stretches the outer cards and keeps row heights natural. |
| Inline states | Native status/alerts and retry controls in `main.tsx` and shared forecast renderer | Keeps retry and scope versions. No competing toast, skeleton or error library. |
| Cash Outlook and Cash Forecast | `widgets/cash-outlook-slot.tsx`, `public/funds-quick.js`, `public/funds-chart.js`, `public/funds-plan.js` | Shared server forecast and scenario state. Native legacy purchase fields accept grouped CAD paste and retain summary and keyboard chart navigation. Retire these adapters together during the Cash Forecast migration. |
| Expense and goal dialogs | Existing native dialogs and financial write paths in `public/expense-capture.js` and `public/app.js` | Maintain one write path and preserve focus, Escape and financial updates. Retire through the corresponding approved migration. |

### Compatibility exceptions

- The shared Cash Forecast DOM surface keeps purchase account identity, setup, controls and forecast parity across both views. Preserve the shared renderer until its last legacy consumer is migrated. Record both compact/full parity and keyboard verification when it changes.
- A neutral inline glyph is the fallback for forecast account types. Lucide supplies standard React interface icons. Brand assets require an available licence.
- `layout/dnd-kit-jsx.d.ts` maps aliases used by dnd-kit 6 to React 19’s JSX types. Remove it after the sortable dependency ships compatible declarations.
- Forecast and migrated reporting charts use the same SVG renderer. The preferred upstream chart/UI barrels remain in use. No new package is required.
