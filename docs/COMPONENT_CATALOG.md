# Component catalogue

| Need | Current Pulse components | Approved migration default |
| --- | --- | --- |
| Buttons, input, select, disclosure, dialog | Native HTML and shared CSS | shadcn/ui on Base UI |
| Forms and validation | Native constraints and domain validators | React Hook Form and Zod |
| Charts | Apache ECharts for Dashboard and Cash Forecast | Apache ECharts, composed with shadcn/ui presentation |
| Lists and tables | Native lists and tables | TanStack Table, Virtual when measured |
| Notifications and overlays | Existing status, dialog and toast patterns | Sonner and shadcn/ui |
| Dates | `FinancialDate` using React DayPicker and Base UI Popover | Share `FinancialDate` for migrated financial forms |
| Icons | Existing SVG patterns and neutral fallback | Lucide React, verified licensed brands |

Use ECharts for new and migrated financial charts. Evaluate optional entries from the table when a use case warrants adoption. Reuse library options for axes, series, markers, tooltips and pointer interactions. Keep calculations in the finance domain and retain accessible keyboard navigation and text summaries. Legacy charts outside the Dashboard and Cash Forecast remain until their page is migrated. Purchase rows use shared date and amount fields and a Base UI account Select. The small account-type glyph is a generic SVG fallback without brand artwork. Record new exceptions here. Include the affected surfaces, preferred alternatives considered, rationale, verification and a retirement condition.

Cash Outlook and Cash Forecast share React controls, ECharts, purchase rows, and comparison metrics in `frontend/src/features/cash-forecast/`. Bills uses the shared financial rows, disclosures, buttons and form layout.

## Final Dashboard inventory

Feature paths are relative to `frontend/src/features/dashboard/` unless marked otherwise.

| Component | Actual implementation | Ownership and exception |
| --- | --- | --- |
| Top navbar and title | `frontend/src/app/shell/`, React Dashboard actions in `header.tsx` | Shared router stays compatible with legacy pages. Secondary Calendar and Customize actions use the Base UI Menu. |
| Financial profile | Base UI Toggle Group and Toggle in `frontend/src/app/profile-selector.tsx`; Base UI radio menu fallback | Direct named choices use pressed state, keyboard navigation and full accessible names. Narrow or crowded headers use the shared menu. Authentication remains independent. |
| Contextual navigation | Native anchors in `widgets/widget-ui.tsx`, Lucide directional icon | Browser navigation semantics and native keyboard activation. The shell handles ordinary same-tab navigation. |
| Financial rows and disclosures | Semantic lists, Base UI Button and native `details` in `widgets/widget-ui.tsx` | Exact amounts, natural multiline separation, inset keyboard focus and shared sizing. No duplicate row primitive for bills, activity, alert groups or legend categories. |
| Income and net worth | `widgets/summaries.tsx` | Server-calculated values, native summary layout and coverage disclosure. |
| Budget | `widgets/budget.tsx` and native progress | Actual workspace allocations and cents-based summary. Remaining or overage is primary. Native meters retain full accessible percentages and exact figures. Fixed, Flexible and Non-monthly use distinct Workspace totals. |
| Action Centre | `widgets/attention.tsx`, shared financial rows and native chevron disclosures | Urgent statements and flagged records hand off to their existing workflows. Base UI buttons manage profile- and scope-specific expense acknowledgment and balance snooze. Generic expense outliers are omitted from Dashboard. The scoped acknowledgment records are retained for future Transactions review. Keeps the saved `attention` layout key. |
| Bills, activity, holdings and savings | `widgets/household.tsx` | Shared financial rows and links, progressive disclosure and semantic progress. Money and secondary details remain text. |
| Spending and trend charts | ECharts in `charts/` with shared modular SVG runtime; chart widgets in `widgets/trends.tsx` and `widgets/spending-mix.tsx` | Native ECharts axes, pointer interaction and tooltip. Use text and table equivalents plus keyboard actions. |
| Optional report widgets | `widgets/reports.tsx` | Largest expenses and transaction breakdown keep their existing actions. Optional Sankey uses the same chart runtime. |
| Reporting dates | Base UI Popover and shared `FinancialDate` in `reporting/date-control.tsx` | ISO dates, Toronto today and explicit custom-range submission. |
| Dashboard layout | Base UI Dialog, dnd-kit and native controls in `layout/editor.tsx` | Keyboard, pointer and explicit move buttons. CSS Grid stretches the outer cards and keeps row heights natural. |
| Inline states | Native status/alerts and retry controls in `main.tsx` and shared forecast renderer | Keeps retry and scope versions. No competing toast, skeleton or error library. |
| Cash Outlook and Cash Forecast | `widgets/cash-outlook-slot.tsx` and `frontend/src/features/cash-forecast/` | Shared server forecast and scenario state. The amount input accepts validated grouped CAD paste and the chart keeps summary and keyboard navigation. |
| Expense and goal dialogs | React expense form in `features/transactions/expense-entry.tsx` with the existing dialog host and write bridge | Maintain one write path and preserve focus, Escape and financial updates. Retire through the corresponding approved migration. |

### Compatibility exceptions

- Forecast and Bills use Base UI dialogs, popovers and buttons. Simple forms use the shared date and currency fields, native selects, explicit labels, native validation and server-side monetary validation. Use the shared form layout.
- A neutral inline glyph is the fallback for forecast account types. Lucide supplies standard React interface icons. Brand assets require an available licence.
- `layout/dnd-kit-jsx.d.ts` maps aliases used by dnd-kit 6 to React 19’s JSX types. Remove it after the sortable dependency ships compatible declarations.
- Forecast and migrated reporting charts use the same SVG renderer. The preferred upstream chart/UI barrels remain in use.

### Shell, Bills and forecast controls

| Need | Component and ownership |
| --- | --- |
| Navigation and sidebar order | Native anchors and Base UI buttons in `app/shell`. Reuses dnd-kit for preference editing alongside explicit keyboard move controls. |
| Billing filters and editors | Base UI Popover and Dialog. Shared financial rows and native disclosure keep dates, amounts, shortcuts and inline editing together. |
| Currency entry | Standard numeric fields with cent precision in simple forms. Purchase amounts retain a labelled text input and existing validation for grouped CAD paste and exact decimal cents. Base UI Number Field was considered for generic number input. Native text preserves grouped paste and the required accepted syntax without adding a masked-input dependency. Revisit only if a maintained component satisfies the input and accessibility regressions. |
| Dates and small option sets | `components/ui/financial-date.tsx` provides the day grid, direct ISO or English date entry, bounds and mobile reflow. Small option sets retain labelled native selects for platform keyboard behavior. |
| Cash timeline | Semantic table with ECharts separately supplying the plotted data and pointer interactions. Use the adjacent assumptions and summary as text equivalents. |

## Dashboard widget widths

| Widgets | Supported layout choices | Constraint |
| --- | --- | --- |
| Cash Outlook and Follow the money | Full row | Forecast controls, milestone comparisons and the Sankey chart use the full available width. |
| Budget, Spending pace and outlook, Income & spending over time, By person & account | Standard, Wide | Rich breakdowns use at least half a row when columns are available. |
| Income & spending, Net worth, Action Centre, Upcoming bills, Recent activity, Spending mix, Investments, Savings, Largest expenses, Getting started | Narrow, Standard, Wide | Narrow uses a third of a row when the layout container reaches 66 rem. Standard uses half from 46 rem. |

Wide uses the full row. The defaults can use grouped compositions. Compact details use existing supported widget settings. Width choices and legacy value handling come from `public/layout-model.js`. Unsupported older values fall back per widget. Saving validates new preferences at the API boundary.

Upload history uses the shared financial row, Base UI Button and a scoped TanStack Query. It wraps file names, keeps actions alongside file status, and uses the existing review handoff. The legacy import form and review steps retain their controls until their migration covers CSV mapping, JSON cleanup and consent.

The Transactions summary uses a native description list inside the existing disclosure. Its React view reuses the server-filtered ledger totals and shared CAD and date formatters. The React table uses native table semantics and consumes the server-filtered page. TanStack Table’s manual server pagination and sorting were evaluated. The existing server paging, selection and specialized inline editors currently supply those functions. Revisit when selection and inline edits can move together with measured parity. [TanStack Table pagination](https://tanstack.com/table/latest/docs/framework/react/guide/pagination)

The maintained calendar owns day-grid navigation and accessible day labels. Its compact date buttons measure 34 CSS px with 36 CSS px cells to fit all seven columns and preserve spacing on narrow screens. The labelled input provides an equivalent entry path. Base UI owns popup positioning and focus. The existing Toronto-date helpers supply the date boundary, with ISO day strings across the API. Adopt another date library when time or interval parsing requires it. [DayPicker documentation](https://daypicker.dev/v9) · [DayPicker input guidance](https://daypicker.dev/v9/guides/input-fields)

### Cash Outlook control audit

| Control | Source and implementation | Decision |
| --- | --- | --- |
| Forecast duration | `cash-forecast/workspace.tsx` native select and `FinancialDate` for custom end | Keep the small native option set and standard calendar. Cash Forecast and Cash Outlook share the duration state. |
| Refresh | `workspace.tsx` Base UI Button and Lucide RefreshCw | Keep as an explicit retry or refresh alongside mutation-driven invalidation. |
| Advanced Setup | `workspace.tsx` quiet Base UI Button, `setup.tsx` Base UI Dialog | Retain the contextual action and shared focus management. |
| Purchase amount | `purchases.tsx` and `components/ui/currency-input.tsx` | Reuse the labelled CAD prefix, exact cent parsing and grouped paste. Native text and decimal keyboard avoid a second formatting engine. |
| Purchase date | `purchases.tsx` and `components/ui/financial-date.tsx` | Reuse DayPicker and Base UI Popover with an ISO date contract. |
| Payment account | `purchases.tsx` labelled native select populated from eligible scoped accounts | Retain platform selection for the bounded option set. Consider Base UI Combobox if search becomes necessary. |
| Add, edit, remove and reset purchase | `purchases.tsx` shared Base UI buttons and editor | Preserve one scenario controller and explicit form actions. |
| Balance breakdown and forecast assumptions | `details.tsx` and native disclosure | Preserve exact labels and amounts with the standard keyboard behavior. |
| Form validation | `purchases.tsx`, `setup.tsx` and server Forecast routes | Use native constraints and explicit errors. Introduce a schema form when cross-field validation creates shared complexity. |
| Daily chart interaction | `chart.tsx`, SVG ECharts and `details.tsx` | Use library tooltip and axis pointer, keyboard dates and an accessible event ledger. |

## Shared financial control ownership

| Source | Implementation and approved use |
| --- | --- |
| `frontend/src/components/ui/currency-input.tsx` | Native text field with decimal keyboard, a flex adornment, grouped paste, cent validation and separate positive or signed validation. Reviewed react-currency-input-field, whose typing normalization is unnecessary for this draft model. Keep user input editable and reject invalid precision explicitly. [Currency input package](https://www.npmjs.com/package/react-currency-input-field) |
| `frontend/src/components/ui/financial-date.tsx` | Base UI Popover, React DayPicker, native editable input and the shared Button. Toronto defines today and ISO calendar days cross the API boundary. [shadcn date picker](https://ui.shadcn.com/docs/components/base/date-picker) |
| `frontend/src/components/ui/select.tsx` | Base UI Select and Lucide chevron, with content sizing for reporting periods and wrapping for financial accounts. Audit keyboard operation in a browser and retain native selects on scopes or mapping forms where they meet the requirements. [Base UI Select](https://base-ui.com/react/components/select) |
| `frontend/src/components/ui/financial-month.tsx` | Base UI Popover, native year control and existing Button primitives. The installed day picker addresses days. This composition preserves arbitrary supported historical months and restricts future selection. |
| `frontend/src/components/ui/badge.tsx` | Shared semantic text span and design tokens. No interaction or custom focus behavior. |
| `frontend/src/features/dashboard/widgets/budget.tsx` | Native progress and shared semantic tokens. Keep accessible progress descriptions and exact signed ledger meaning when workspace variants are migrated. |
| `frontend/src/features/transactions/date-filter.tsx`, `frontend/src/features/transactions/bulk-actions.tsx` | Base UI Popover, shared FinancialDate and Button with Toronto date presets. The bulk toolbar uses the shared Base UI Dialog for selected-record confirmations. |
| `frontend/src/features/imports/mapping.tsx`, `frontend/src/features/imports/inline-editor.tsx` | Native selects for inspecting source mappings, shared Calendar and CurrencyInput for draft updates, and native text fields with category suggestions. Original source metadata remains intact. |

The native server-paged Transactions and Imports tables retain existing columns and local horizontal scrolling. TanStack Table would add state and integration work without changing filtering, financial sorting, export or paging ownership. Reevaluate when the remaining React search or table controllers need library-managed table state.
