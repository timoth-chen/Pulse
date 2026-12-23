# Component catalogue

## Component reuse and customization

Inspect the catalogue and the approved shadcn/Base UI implementations before changing any control. Reuse an existing component, customize supported props and variants, compose existing components, then use Tailwind utilities and central tokens. Extend the shared implementation only when necessary. Record any remaining custom component or CSS with its active consumer, the unmet need, its verification and the conditions for safe retirement. This standard applies to buttons, fields, selectors, overlays, badges, tables, tooltips, progress indicators and tabs. Financial compositions may combine the existing primitives.

| Need | Current Pulse components | Approved migration default |
| --- | --- | --- |
| Buttons, input, select, disclosure, dialog | Native HTML and shared CSS | shadcn/ui on Base UI |
| Forms and validation | Native constraints and domain validators | React Hook Form and Zod |
| Charts | Apache ECharts for Dashboard and Cash Forecast | Apache ECharts, composed with shadcn/ui presentation |
| Lists and tables | Native lists and tables | TanStack Table, Virtual when measured |
| Notifications and overlays | Existing status, dialog and toast patterns | Sonner and shadcn/ui |
| Dates | `FinancialDate` using React DayPicker and Base UI Popover | Share `FinancialDate` for migrated financial forms |
| Icons | Native full-colour category emoji, Lucide interface controls and fallback identity icons | Verified licensed brands |

Use ECharts for new and migrated financial charts. Evaluate optional entries from the table when a use case warrants adoption. Reuse library options for axes, series, markers, tooltips and pointer interactions. Keep calculations in the finance domain and retain accessible keyboard navigation and text summaries. Legacy charts outside the Dashboard and Cash Forecast remain until their page is migrated. Purchase rows use shared date and amount fields and a Base UI account Select. The small account-type glyph is a generic SVG fallback without brand artwork. Record new exceptions here. Include the affected surfaces, preferred alternatives considered, rationale, verification and a retirement condition.

Cash Outlook and Cash Forecast share React controls, ECharts, purchase rows, and comparison metrics in `frontend/src/features/cash-forecast/`. Bills uses the shared financial rows, disclosures, buttons and form layout.

The [daily cash balance](DESIGN_SYSTEM.md#daily-cash-balance) uses one semantic description-list builder for the shared ECharts tooltip and expanded React details. ECharts requires a native DOM node for its HTML formatter. The builder uses Tailwind utilities and the shared theme tokens. The expanded details use the same row composition with the full day of evidence.

Direct transaction entry uses the shared Dialog, account Select, category picker, financial date and currency field. Account Detail uses the shared Menu for its import destinations. Accounts and Account Detail use Base UI Tabs for balance overview and recorded history with shared Button variants. The library owns the tab and panel relationships. Its typed frame uses shared buttons and keeps the chart, ledger, loan and card evidence in named mounts. The Accounts overview uses a Base UI Popover and the shared Button, Badge and DecimalInput in `features/accounts/overview-controls.tsx`. The popover owns collision handling, outside dismissal and focus restoration. Its side offset clears the shared header. The filter uses short native selectors with accessible labels. The Accounts chart and roster share the same filter state.

`DecimalInput` renders a native number input for cent and share precision, keeps the applicable form bounds, and formats valid values on blur. Accounts uses DecimalInput for its filter bounds. The ledger lifecycle uses the formatter for its static amount filters. Currency fields that accept grouped CAD text use `CurrencyInput`.

## Final Dashboard inventory

Feature paths are relative to `frontend/src/features/dashboard/` unless marked otherwise.

| Component | Actual implementation | Ownership and exception |
| --- | --- | --- |
| Top navbar and title | `frontend/src/app/shell/`, React Dashboard actions in `header.tsx` | Shared router stays compatible with legacy pages. Secondary Calendar and Customize actions use the Base UI Menu. |
| Financial profile | Base UI Toggle Group and Toggle in `frontend/src/app/profile-selector.tsx`; Base UI radio menu fallback | Direct named choices use pressed state, keyboard navigation and full accessible names. Narrow or crowded headers use the shared menu. Authentication remains independent. |
| Contextual navigation | Native anchors in `widgets/widget-ui.tsx`, Lucide directional icon | Browser navigation semantics and native keyboard activation. The shell handles ordinary same-tab navigation. |
| Financial rows and disclosures | Semantic lists, Base UI Button and native `details` in `components/financial/display.tsx` | Exact amounts, natural multiline separation, inset keyboard focus and shared sizing. No duplicate row primitive for bills, activity, alert groups or legend categories. |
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
| Dates and small option sets | `components/financial/financial-date.tsx` provides the day grid, direct ISO or English date entry, bounds and mobile reflow. Small option sets retain labelled native selects for platform keyboard behavior. |
| Cash timeline | Semantic table with ECharts separately supplying the plotted data and pointer interactions. Use the adjacent assumptions and summary as text equivalents. |

## Dashboard widget widths

| Widgets | Supported layout choices | Constraint |
| --- | --- | --- |
| Cash Outlook and Follow the money | Full row | Forecast controls, milestone comparisons and the Sankey chart use the full available width. |
| Budget, Spending pace and outlook, Income & spending over time, By person & account | Standard, Wide | Rich breakdowns use at least half a row when columns are available. |
| Income & spending, Net worth, Action Centre, Upcoming bills, Recent activity, Spending mix, Investments, Savings, Largest expenses, Getting started | Narrow, Standard, Wide | Narrow uses a third of a row when the layout container reaches 66 rem. Standard uses half from 46 rem. |

Wide uses the full row. The defaults can use grouped compositions. Compact details use existing supported widget settings. Width choices and legacy value handling come from `shared/layout-preferences.mts`. Unsupported older values fall back per widget. Saving validates new preferences at the API boundary.

Upload History uses the shared financial row, Base UI Button and a scoped TanStack Query. It wraps file names, keeps actions alongside file status, and uses the existing review handoff. React renders the wizard step indicator, cleanup decisions and final submit, with existing consent and write adapters. [Architecture boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries)

The Transactions summary uses a native description list inside the existing disclosure. Its React view reuses the server-filtered ledger totals and shared CAD and date formatters. The React table uses native table semantics and consumes the server-filtered page. TanStack Table’s manual server pagination and sorting were evaluated. The existing server paging, selection and specialized inline editors currently supply those functions. Revisit when selection and inline edits can move together with measured parity. [TanStack Table pagination](https://tanstack.com/table/latest/docs/framework/react/guide/pagination)

The maintained calendar owns day-grid navigation and accessible day labels. Its compact date buttons measure 34 CSS px with 36 CSS px cells to fit all seven columns and preserve spacing on narrow screens. The labelled input provides an equivalent entry path. Base UI owns popup positioning and focus. The existing Toronto-date helpers supply the date boundary, with ISO day strings across the API. Adopt another date library when time or interval parsing requires it. [DayPicker documentation](https://daypicker.dev/v9) · [DayPicker input guidance](https://daypicker.dev/v9/guides/input-fields)

### Cash Outlook control audit

| Control | Source and implementation | Decision |
| --- | --- | --- |
| Forecast duration | `cash-forecast/workspace.tsx` native select and `FinancialDate` for custom end | Keep the small native option set and standard calendar. Cash Forecast and Cash Outlook share the duration state. |
| Refresh | `workspace.tsx` Base UI Button and Lucide RefreshCw | Keep as an explicit retry or refresh alongside mutation-driven invalidation. |
| Advanced Setup | `workspace.tsx` quiet Base UI Button, `setup.tsx` Base UI Dialog | Retain the contextual action and shared focus management. |
| Purchase amount | `purchases.tsx` and `components/financial/currency-input.tsx` | Reuse the labelled CAD prefix, exact cent parsing and grouped paste. Native text and decimal keyboard avoid a second formatting engine. |
| Purchase date | `purchases.tsx` and `components/financial/financial-date.tsx` | Reuse DayPicker and Base UI Popover with an ISO date contract. |
| Payment account | `purchases.tsx` labelled native select populated from eligible scoped accounts | Retain platform selection for the bounded option set. Consider Base UI Combobox if search becomes necessary. |
| Add, edit, remove and reset purchase | `purchases.tsx` shared Base UI buttons and editor | Preserve one scenario controller and explicit form actions. |
| Balance breakdown and forecast assumptions | `details.tsx` and native disclosure | Preserve exact labels and amounts with the standard keyboard behavior. |
| Form validation | `purchases.tsx`, `setup.tsx` and server Forecast routes | Use native constraints and explicit errors. Introduce a schema form when cross-field validation creates shared complexity. |
| Daily chart interaction | `chart.tsx`, SVG ECharts and `details.tsx` | Use library tooltip and axis pointer, keyboard dates and an accessible event ledger. |

## Shared financial control ownership

| Source | Implementation and approved use |
| --- | --- |
| `frontend/src/components/financial/currency-input.tsx` | Native text field with decimal keyboard, a flex adornment, grouped paste, cent validation and separate positive or signed validation. Reviewed react-currency-input-field, whose typing normalization is unnecessary for this draft model. Keep user input editable and reject invalid precision explicitly. [Currency input package](https://www.npmjs.com/package/react-currency-input-field) |
| `frontend/src/components/financial/financial-date.tsx` | Base UI Popover, React DayPicker, native editable input and the shared Button. Toronto defines today and ISO calendar days cross the API boundary. Empty date fields show the ISO entry format explicitly until a date is chosen. [shadcn date picker](https://ui.shadcn.com/docs/components/base/date-picker) |
| `frontend/src/components/ui/select.tsx` | Base UI Select and Lucide chevron, with content sizing for reporting periods and wrapping for financial accounts. Audit keyboard operation in a browser and retain native selects on scopes or mapping forms where they meet the requirements. [Base UI Select](https://base-ui.com/react/components/select) |
| `frontend/src/components/financial/financial-month.tsx` | Base UI Popover, native year control and existing Button primitives. The installed day picker addresses days. This composition preserves arbitrary supported historical months and restricts future selection. |
| `frontend/src/components/ui/badge.tsx` | shadcn-style Badge variant with CVA and Tailwind tokens. Shared rounded status labels in Cash Outlook, Bills, Money owed, the ledger and import review. |
| `frontend/src/features/dashboard/widgets/budget.tsx` | Native progress and shared semantic tokens. Keep accessible progress descriptions and exact signed ledger meaning when workspace variants are migrated. |
| `frontend/src/features/transactions/date-filter.tsx`, `frontend/src/features/transactions/bulk-actions.tsx` | Base UI Popover, shared FinancialDate and Button with Toronto date presets. The bulk toolbar uses the shared Base UI Dialog for selected-record confirmations. |
| `frontend/src/components/financial/category-select.tsx` | Grouped Base UI Combobox for the transaction Sheet, split parts and rule actions. It shares an adorned outline with FinancialDate and renders in the owning dialog where needed. [Base UI Combobox](https://base-ui.com/react/components/combobox) |
| `frontend/src/features/transactions/inline-editor.tsx` | Base UI Combobox for merchant, category, account and owner through ChoicePicker. The options query uses profile and owner scope. Amount uses a Popover with the shared signed field and explicit Save. |
| `frontend/src/features/transactions/split-editor.tsx` | Shared category, currency and Button fields, with native per-part notes and owner controls. React owns the draft. Preview uses the server fee function and the existing sidebar saves validated parts together. |
| `frontend/src/features/transactions/rule-preview.tsx` | Base UI Dialog, shared buttons and scoped TanStack Query. Shows the existing-transaction before and after values, a retry, and the exact set of IDs subject to an explicit confirmation. The typed rule editor uses the shared Dialog, Tabs, Switch and financial controls. |
| `frontend/src/features/imports/mapping.tsx`, `frontend/src/features/imports/inline-editor.tsx`, `frontend/src/features/imports/progress.tsx` | Labeled native source mapping selects, shared Calendar, CurrencyInput and grouped CategorySelect for draft updates, and shadcn buttons for step navigation. Original source metadata remains intact. |
| `frontend/src/features/imports/workflow.tsx` | Cleanup choice, selected record counts, explicit batch accept/reject, and final submission with pending and error states. Validated server responses provide counts and saved results. |
| `frontend/src/features/imports/stage-flow.mts` | Shared typed counts, duplicate ordering, eligibility and stage transition rules. Replaces the classic `public/import-flow-model.js` implementation. |

### Transactions table decision

| Capability | Existing source and adoption test |
| --- | --- |
| Pagination, filtering and sorting | `backend/src/modules/transactions/read-routes.js` filters the full scoped ledger before sorting and paging. TanStack Table would use its manual modes. Preserve explicit fetch lifecycle, append behavior and matching export totals either way. |
| Selection and visibility | `ledger.tsx` uses stable transaction IDs and renders loaded-row selection, while the bridge coordinates bulk scope and React owns column preferences. TanStack Table can provide those models. Its selected-row models see the loaded page and off-page IDs still need controlled state. |
| Groups, reordering and resizing | Date separators in `ledger.tsx` express ongoing chronological periods across pages. The current workflow has no user column reordering or resizing requirement. Reevaluate headless column features when these become product requirements. |
| Accessibility and editing | Keep native table semantics, per-field accessible names, shared Base UI editors and the visible Open action. Headless table state does not replace those controls or their keyboard checks. |
| Virtualization | Each server response currently renders at most 200 rows. The synthetic 3,900-row run verifies initial render, filtering, sorting, selection and another page. Reevaluate scroll windowing against measured long-scroll memory and focus behavior. |

Retain the semantic table and consume 200 rows per server response. The typed workspace and shared menu cover current paging and column preferences. TanStack Table manual models would retain the server query lifecycle, cross-page selection model and date grouping. Reconsider if column reordering or virtualized scrolling becomes a verified need. [TanStack pagination](https://tanstack.com/table/v8/docs/guide/pagination) · [TanStack sorting](https://tanstack.com/table/v8/docs/guide/sorting) · [TanStack row selection](https://tanstack.com/table/v8/docs/guide/row-selection)

### Phase 4 compatibility styling

The transaction table uses Tailwind utilities for its scroll region, merchant name wrapping and busy state. The Sheet uses Base UI Dialog and shared editor components. React owns the import file guidance and action footer. The destination controls and responsive table reflow retain the compatibility selectors listed in the [technical debt inventory](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage). Verify both themes and all seven widths before removing those remaining selectors. [shadcn Sheet](https://ui.shadcn.com/docs/components/base/sheet)

### Authored stylesheet ownership

Base UI Select and category Combobox share their panel and option styling through Tailwind utility classes in `components/ui/choice-styles.ts`. The financial month picker uses those panel utilities and a local month grid. The date picker retains its DayPicker integration rules.

| Group and owner | Active consumers and purpose | Status and removal boundary |
| --- | --- | --- |
| Foundations and theme in `public/styles.css`, theme aliases and backdrop in `public/pulse-design.css` | Express HTML, native financial fields, legacy dialogs, theme chrome and CSS-only status styles. Typed tokens also reference some of the public theme variables. | Active foundations and compatibility rules. Consolidate token authority after checking both themes and remove per-control overrides as the static consumers adopt shared components. |
| Shell, navbar, sidebar and sign-in layout in both public stylesheets | React inserts navigation, profile and appearance controls into the HTML shell. Public CSS aligns those slots and account-detail actions across widths and handles pinned and expanded sidebar states. | Active integration. Move layout ownership to the typed shell before removing its structural selectors. Account filter geometry now uses Base UI. |
| Transaction and reporting layout in both public stylesheets | The shared ledger uses a static sticky-toolbar and scroll host. Report and entity routes retain shared table and chart wrappers. | Compatibility. Remove alongside the corresponding typed host after testing fixed columns, zoom, scope, keyboard and filter recovery. |
| Accounts, Budget, Investments, Payroll and Imports layout in both public stylesheets | Classic outer workspaces surround typed editors, summaries and rows. Legacy account notes, valuation and import hosts still use shared form grids and layout. | Compatibility. Remove per workspace after migration and visual parity, including staged import and approval, evidence layouts and rejected financial writes. |
| Cash forecast and calendar integration in `public/pulse-design.css` | Responsive chart and control geometry spans the dedicated forecast and the dashboard slot. The forecast risk markers and calendar date controls read the same theme. | Active cross-workspace presentation. Move selector-level layout to the owning feature before removing it. Keep shared tokens for the risk and closing-balance states. |
| Application theme and feature layout | `frontend/src/app/theme.css` supplies tokens, Tailwind and global focus. Dashboard owns its grid in `frontend/src/features/dashboard/dashboard.css`. | Shared display and chart styles have their own component files. Native meters retain supported engine pseudo-elements for semantic fill and track colours. |
| Financial labels, grids, text adornments, select trigger and DayPicker integration in `frontend/src/components/financial/form.css` | Shared financial forms, currency inputs, category comboboxes, date calendars and account Select triggers. The selectors preserve label alignment, grouped focus and invalid states under the public element cascade. | Active shared styling. Replace the field and trigger rules with shared variants after consumers move off conflicting public form rules. DayPicker sizing tokens and table resets remain while the installed picker relies on them. |

## Phase 4 component compliance

| Reference | Pulse source and verified composition |
| --- | --- |
| [Base UI Combobox](https://base-ui.com/react/components/combobox) | `components/ui/choice-picker.tsx` uses one trigger, anchored portal, focused search, grouped options and a current-value indicator. The ledger and staged review share this composition. |
| [shadcn Sheet](https://ui.shadcn.com/docs/components/base/sheet) | `features/transactions/sheet.tsx` uses Base UI Dialog for a right-edge overlay with a scrollable body and persistent save footer. Lucide Ellipsis, Flag and Close share Button variants. |
| [shadcn Avatar](https://ui.shadcn.com/docs/components/base/avatar) and [Lucide](https://lucide.dev/guide/react) | `components/financial/financial-identity.tsx` uses Avatar image and fallback slots, the shared category emoji registry and Lucide account-type icons. Saved Lucide category preferences resolve to a compatible emoji. |
| [shadcn Data Table](https://ui.shadcn.com/docs/components/base/data-table) | `features/transactions/ledger.tsx` uses a native table with stable row IDs, named selection, date grouping and supported column visibility. `workspace.ts` uses TanStack Query for scoped server pages. |
| [Base UI Toggle Group](https://base-ui.com/react/components/toggle-group) | `features/cash-forecast/details.tsx` keeps a single row of disclosure controls above the active section. |
| [Base UI Tabs](https://base-ui.com/react/components/tabs) | `features/transactions/rule-editor.tsx` uses Tabs for settings and an existing-transaction preview, followed by an explicit Save and a separate historical application confirmation. |

The staged import page still receives the server draft snapshot. Its typed projection materializes 100 visible rows per page. Use provider/source mapping to change account assignment before staging. Existing-transaction IDs, provider mappings, source-derived account identity, and reconciliation candidates remain protected by their current server contracts.

## Phase 4 transaction and reconciliation components

| Surface | Approved implementation |
| --- | --- |
| Budget Workspace | Shared financial month picker, semantic year table, native progress, and shared currency inputs. Scoped amounts use the existing allocation endpoints. Multi-owner changes and percentage splits keep explicit confirmation. |
| Calendar scheduling | React month grid with shared Base UI buttons and financial status badges. The Bills amount and payment forms are shared with Calendar. The transfer editor uses the shared dialog, category, currency, date and selector components. |
| Accounts | Shared account labels, owner avatars, accessible visibility switches, ECharts balance history and shared semantic Account Detail activity table. Filters use Base UI Popover and the financial category, date and currency controls. |
| Ledger and import rows | Semantic HTML table, shared Base UI Checkbox, `FinancialAvatar`, `CategoryLabel`, shared anchored editors |
| Categories and Rules | Base UI Menu, Collapsible, Dialog and shared financial fields. A labelled native colour input commits parent colour. Categories offers a searchable colour emoji picker and a preview of the shared identity. |
| Money owed and account transfers | Shared Dialog, Select, CurrencyInput, FinancialDate and Disclosure |
| Transaction split | Signed CurrencyInput, CategorySelect and Base UI Collapsible. The labelled grouped occurrence selector retains the visible due date and outstanding amount. |
| Rule suggestion | Base UI Toast with one replaceable notice, action and dismiss controls |
| Net Worth | Shared growth rows and ECharts on the Dashboard. Accounts owns detailed attribution, observations, source drill-down and valuation diagnostics. |
| Bills amount and payment | Shared CurrencyInput, FieldSelect, Base UI Popover and Dialog. Full template editing uses the existing Sheet. Calendar opens the same payment confirmation. |
| Financial concept colour and bill urgency | Semantic theme tokens and shared Badge, CategoryLabel and IdentityGlyph. The server supplies stable bill ranks and readable urgency labels. Calendar and Bills use the same badge composition and server urgency states. |
| Direct transaction entry | React form, shared CategorySelect, signed CurrencyInput and FinancialDate. The native dialog host provides modality for the active classic Account Detail and global Add actions. |
| E-transfers | Shared financial rows and a Base UI Select in Bills. The existing Calendar transfer editor serves both entry points while its account and scheduling handoffs remain in the classic shell. |

The native table remains the production choice. The isolated TanStack prototype uses the same JSX renderer and server pagination. Compare the synthetic measurements and emitted JavaScript in the Phase 4 review. Add a table dependency when a measured workflow needs capabilities that the present accessible renderer cannot provide efficiently.
| Composition | Source and reused implementation | Exception or active bridge |
| --- | --- | --- |
| Category glyph, merchant and owner avatars, account identity | `backend/src/modules/categories/identity.cts`, `backend/src/modules/categories/settings.js`, and `frontend/src/components/financial/financial-identity.tsx`. Native emoji, Lucide account icons, Base UI Avatar and theme tokens. | The shared glyph renders directly in Budget family headings, reports and the ledger. The previous glyph portal is retired. Visible category selectors use the shared typed CategorySelect and ChoicePicker. The native observer and legacy wrapper have been retired. Account Detail activity uses the same category badge and anchored editor as Transactions. |
| Category management and selectors | `frontend/src/features/categories/manager.tsx`, `frontend/src/components/financial/category-select.tsx` and `choice-picker.tsx`. Base UI Collapsible, Menu, Dialog and Combobox, with native colour inputs. | Use a browser-native colour picker for exact hex values. Category identities persist through existing Express category routes. |
| Compact signed allocations | `frontend/src/features/transactions/split-editor.tsx`. Shared currency input, ChoicePicker, Select, Button and Badge inside the Base UI Sheet. | Financial reconciliation and dated settlement suggestions are domain-specific. `detail-session.ts` owns the selected Sheet lifecycle and `detail-layout.tsx` composes its persistent footer. Existing actions still invoke scoped classic request adapters. |
| Net worth, Bills and Money owed | `frontend/src/features/dashboard/widgets/net-worth-attribution.tsx`, `frontend/src/features/bills/rows.tsx`, and `frontend/src/features/transactions/money-owed.tsx`. Shared financial rows, badges, avatars, disclosures and ECharts history. | Source links and approval actions use native links and Base UI controls. Account coverage and adjusted net worth share recorded observation evidence. |
| Import progression, review and recovery | `frontend/src/features/imports/progress.tsx`, `review.tsx`, `workflow.tsx` and `upload-routing.ts`. Shared Button, Badge, Checkbox, Combobox and TanStack Query. | Ordered list with `aria-current=step` expresses the existing workflow. The classic shell owns route handoff to existing Payroll, Accounts and Investments destinations. |

For compact control and overlay composition, use the [shadcn Base Badge](https://ui.shadcn.com/docs/components/base/badge), [shadcn Base Sheet](https://ui.shadcn.com/docs/components/base/sheet), [Base UI Popover](https://base-ui.com/react/components/popover) and [Base UI Collapsible](https://base-ui.com/react/components/collapsible) examples.


## Cross-workspace refinements

| Composition | Source and approved controls | Active compatibility boundary |
| --- | --- | --- |
| Category emoji | `backend/src/modules/categories/identity.cts` and `lib/category-emoji.json` resolve category and parent preferences. `CategoryEmoji`, `CategoryLabel` and `CategoryGlyph` render an Apple-first system font stack and the shared identity tokens. | Older Lucide identifiers and known legacy metadata remain readable. The browser selects an installed colour font. Noto Color Emoji is the open-licence fallback on systems that provide it. |
| Shared ledger | `features/transactions/ledger.tsx` composes native columns and Tailwind reflow with shared avatars, buttons and anchored editors. | `features/transactions/presentation.mts` supplies bounded Note and Tags previews and merchant identity for both ledgers. The shared typed Base UI Popover in `ledger.tsx` owns annotation positioning and interaction. |
| Bill actions | `features/bills/rows.tsx`, `occurrence-amount.tsx` and `components/ui/action-tooltip.tsx` compose shared Button, Base UI Tooltip and Popover, and the existing confirmation Dialog. | The scoped schedule and card statement engines remain authoritative. Calendar aggregates eligible scheduled pay and payment rows for the day heading. |
| Budget category rows | `features/budget/category-rows.tsx` uses shared Button, CategoryLabel and native progress. `quick-allocation.tsx` uses ChoicePicker, CurrencyInput and the existing scoped allocation endpoint. `public/budget-workspace.js` supplies the plan partitions, data and existing allocation actions. | Budget family and expense disclosures, advanced forms and approvals still have classic consumers. Remove the portal and old row grid at the workspace rendering boundary when those consumers migrate. |
| Accounts charts | `features/accounts/overview-charts.tsx` renders server-provided balance breakdown and allocation groups through shared ECharts, Select and a native value table. | The Accounts route adapter supplies scoped chart models and applies account filters. Account editing, statement evidence and valuation workflows still use the classic detail controller. |
| Investment charts | `features/investments/history-chart.tsx` and `allocation-chart.tsx` use the shared ECharts runtime, date and value options, legend tokens and native value tables. | `features/investments/presentation.tsx` owns chart tabs, portfolio totals, and account disclosures. The scoped `public/investments.js` and `investment-history.js` adapters supply chart models and lifecycle. The custom host disposes React and ECharts when replaced. The former investment visualization controller is retired. |
| Payroll review summary | `features/payroll/insights.tsx` renders expected and recorded pay evidence using the existing schedule and statement responses and the shared ECharts runtime. | `public/payroll.js` still owns scoped fetching, editing, import review, matching and detailed deduction and contribution evidence. Remove the rendering callback when Payroll owns the complete route. |


### Cash Outlook day details

`features/cash-forecast/chart-tooltip.ts` uses ECharts' supported HTML formatter with native, themed label-and-value rows. It measures the movement preview against available chart height, keeps authoritative totals visible and opens the existing dated Daily balances disclosure for the complete source. A compact native text action is necessary inside the ECharts-managed DOM; chart Enter provides the equivalent keyboard action. The old tooltip CSS was removed.

### Shared category presentation, transaction tags and report breakdowns

| Surface | Implementation | Active consumers and retirement conditions |
| --- | --- | --- |
| Category labels | `components/financial/financial-identity.tsx`, the category Badge variant in `components/ui/badge.tsx`, and the identity resolver in `backend/src/modules/categories/identity.cts` | React ledger, Account Detail, Schedule, Categories, Imports and financial widgets. The Budget glyph host remains while classic allocation forms are active. |
| Transaction tags | `features/transactions/tag-picker.tsx` composes Base UI Combobox with Badge and Button, mounted by `editor-fields.tsx` | Transactions and Account Detail write through the same Sheet. The classic tag picker and its styles are retired. |
| Original statement | `features/transactions/detail-layout.tsx` | Shared Sheet summary owns the read-only presentation and copy feedback. The persisted financial metadata remains server-owned. |
| Calendar and Bills | `features/calendar/workspace.tsx` and `features/bills/{rows,occurrence-amount,payment}.tsx` | Calendar uses a semantic day button grid and responsive event markers. The existing Calendar adapter owns scoped loading, transfer integration and calendar export. |
| Category breakdown | `features/reporting/category-breakdown.tsx` | The React component shares semantic lists, emoji and category text with independent horizontal bars. This compact chart uses CSS tracks to keep whole rows keyboard-actionable. Cash Flow and Reports use existing classic chart navigation, filters and drill-down endpoints. |


### Budget planning and shared category controls

The Budget plan controller uses the existing CurrencyInput, ChoicePicker, menus and review dialogs. React receives typed allocation and transaction evidence, while native disclosure and progress supply the year review and financial tracks. Tailwind owns year review spacing and the two navbar slots use the shared shell positioning.

| Surface | Approved implementation | Compatibility boundary |
| --- | --- | --- |
| Budget sections and rows | `features/budget/category-rows.tsx` uses shared Menu and Button, semantic disclosures, progress and CategoryLabel. | The classic shell supplies scoped data, family order and remaining workflows. |
| Budget amount and share editing | `features/budget/plan-editor.tsx` uses CurrencyInput, Base UI Popover and Button. `advanced-allocation.tsx` composes the shared Dialog, ChoicePicker and FieldSelect. | `lib/budget-share-cents.mjs` supplies the same rounding for preview and persisted allocation. Server models validate actual scope and plan limits. |
| Category search | `components/financial/category-search.mts` owns normalized category and group search, including purpose aliases. CategorySelect and anchored ledger choices consume it directly. | The former drawer picker, compatibility custom element, body-wide observer and classic search script are retired. The hidden transaction filter field remains as a state bridge. |
| Investments | `features/investments/` uses shared Dialog, FinancialDate, FieldSelect and Checkbox for holding edits, document approval and reconstruction. Cash uses CurrencyInput. Holding quantities, unit prices and exchange rates use labelled numeric inputs to retain precision. `portfolio-reader.ts` holds scoped Query state. | Typed account disclosures, portfolio composition, holdings and settings retain scoped route adapters. Reconstruction submits the server preview token after explicit confirmation. |
| Import setup and balance mapping | `features/imports/setup.tsx` uses Base UI Collapsible and Checkbox. Native selects support the OS picker and explicit option values for CSV interpretation and repeated account mappings. `balance-review.tsx` and `receipt-review.tsx` use shared controls and explicit approval. | The upload shell supplies scope and destination callbacks. Retain local table scrolling and native mappings while the table exposes many account choices at once. |
| Payroll statements | `features/payroll/statement-editor.tsx` and `statement-lists.tsx` use shared Dialog, FinancialDate, FieldSelect, Checkbox, Button and Badge. Native numeric fields keep two rows of values comparable and preserve missing amounts and precision. | Payroll overview, contribution and deduction presentation and original-statement viewer use typed components; the CPP handoff connects existing scoped source data. The reviewed statement uses the established authenticated validation and commit routes. |
| Observed account balance | `features/accounts/observed-balance.tsx` uses shared Dialog, FinancialDate and CurrencyInput. | The Dashboard reminder supplies the account and the existing scoped endpoint confirms the recorded observation. Account creation, specialized credit and loan edits, and historical observations use shared financial editors. A historical correction holds the source date fixed. |

### Loan plans, account evidence and Budget reviews

Debt Payoff and Account Detail share the loan editor in `frontend/src/features/loans/loan-editor.tsx`. Account creation, statements and vehicle evidence use the shared Financial Date, CAD amount and choice fields. The vehicle section hands off to the observed-balance editor for a manually recorded value. Budget review uses the Base UI dialog and shares Financial Month for explicit allocation months. Group order supports named keyboard-accessible moves. These surfaces use shared controls and Tailwind utilities.

### Reporting views and entity trends

Reports and Cash Flow use shared Financial Date, FieldSelect, the ECharts chart and values table, and Base UI evidence dialogs. Entity insights use the same chart runtime and feed selected periods into the existing ledger. Sankey groups conserve cents. Gross income and gross spending remain the denominators for the category breakdown.

### Holdings, Payroll and Savings evidence

Investment evidence uses the shared menu, financial fields, values tables and chart runtime. Payroll contribution review distinguishes reported year-to-date amounts from reconstructed statement totals. Savings Goals and the purchase planner use the same goal endpoints and shared CAD controls. The Financial Tools forecast preserves the existing end-of-month contribution model and uses the shared ECharts renderer.


### Calculators, security and purchase evidence

The salary, CPP/EI, registered contribution room and emergency cushion workspaces use shared CAD, date, choice and progress controls. Tax document review and financial snapshot download compose the shared Dialog. Settings uses the shared Switch, based on the official [shadcn Base UI composition](https://ui.shadcn.com/docs/components/base/switch), with a visible track and a 44 px interaction target. Native credential and file inputs preserve browser autocomplete and file selection. The typed profile picker and sign-in lifecycle retain the animated avatar arrival feedback, native credential inputs and shared password and PIN dialogs. Account rewards, historical observations and welcome offers use shared financial fields and the observed-balance dialog. Receipt and retail metadata use the existing transaction editor, with the same explicit Save changes action. Global expense entry uses the shared Dialog, financial fields and category selector; its floating mobile trigger remains a shell integration.


Investment History and Allocation use the official [shadcn Base UI tab composition](https://ui.shadcn.com/docs/components/base/tabs) with existing Buttons and FieldSelect. Stored chart grouping and open account choices survive navigation. The expanded account mounts evidence on demand and the chart panel retains its history when switching tabs. Portfolio totals use a two-column layout with the principal balance across both columns at narrow widths.

### Route coordination and accessible financial editing

The typed header lifecycle positions classic workspace controls on route transitions, with a ResizeObserver limited to header geometry. The compact page-actions disclosure and remaining native Account filters retain their actual live DOM controls until those workspaces own their final shared primitives. The disclosure contains form actions and is kept as a native `details` composition.

The typed shell owns history restoration, cancellation and owner view transitions. Scope feedback masks the financial workspace and its contextual header actions while leaving owner selection reachable for a superseding choice. The visible retry action restores the requested scope after a rejected read. Entity insight lifecycle preserves the category filter across owner changes, cancels superseded evidence reads, and opens the shared category editor directly. The category form uses the existing labelled financial SelectField for Financial type and parent moves. Classic feature callbacks still supply the DOM hosts and their existing scoped read and write operations until the corresponding workspace migrates. The shared ledger keeps its semantic native table and direct editors. Visually hidden review and details headers expose column meaning. Amount and Budget plan triggers include their displayed monetary value in the accessible name. The Transaction Sheet account picker names the current account and shows a Lucide dropdown affordance. Dashboard composition groups align cards at their natural height using the same Tailwind alignment as the enclosing grid.

The responsive entity insight composition constrains its ECharts host and controls to the available grid track. The loan workspace uses its available column when only one loan is visible. The shared holding edit button includes the recorded symbol in its accessible name when displayed. The mobile sidebar removes offscreen navigation from keyboard traversal and restores it on open. Financial tool selection uses the existing Base UI ToggleGroup composition with shared Buttons and wraps at constrained widths. The typed route lifecycle moves the shared forecast surface between its dedicated route and the tools view and preserves scoped calculation drafts. These changes reuse existing components and utilities.

Cash Flow and Reports use a flexible metric row with intrinsic financial text bounds and unbroken amounts, verified against stress values. Cash Flow, Reports and entity insight charts use the shared compact CAD axis formatter; financial details preserve exact amounts. They use the shared reporting fields inside a native disclosure that defaults to open on desktop and closed on narrow phones. The summary retains the active date range, account and category. Save, tax documents and export actions stay accessible outside the filter disclosure.

The mobile expense shortcut uses the shared navbar Button and Lucide ReceiptText icon. It appears on the workspaces that previously provided a floating expense action, while Dashboard, Transactions and Cash Forecast use their existing expense actions. The obsolete floating control styles and excess bottom inset have been retired. Bills retains distinct bill-add and expense actions, with its page actions on the second mobile row. The loan card uses the shared progress track and an ordinary card heading, keeping its internal alignment independent of the global header.

Bills summary and navbar use shared Button and layout utilities in `features/bills/main.tsx`. Cash Outlook and Cash Forecast purchase forms use named container-responsive Tailwind utility tracks, shared date/currency/select fields, and existing financial disclosures. Their two feature stylesheets have been retired. The shared financial-form stylesheet still supplies legacy-compatible form input, calendar and list selectors to both classic and typed hosts; remove each after its consumers adopt the corresponding shared control composition.

The ledger date and facet selectors retain [Base UI Popover](https://base-ui.com/react/components/popover) and Dialog anatomy, shared [Button](https://ui.shadcn.com/docs/components/base/button) variants and the [Badge](https://ui.shadcn.com/docs/components/base/badge) identity variant. Their layout and bulk action spacing use Tailwind utilities. Native numeric inputs still need the existing blur-formatting integration until their consumers use the currency field.

Transaction and account activity annotation previews use the shared Button and [Base UI Popover](https://base-ui.com/react/components/popover). A stable metadata column keeps relationship, refund, attachment, note and tag indicators aligned, with an accessible combined trigger and separate readable preview labels. The compact layout responds to its table container. This retires the handwritten annotation tooltip.

Shared financial controls and formatting are owned by `frontend/src/components/financial/`. Shared ECharts runtime, generic history and composition charts, legends and values tables reside in `frontend/src/components/charts/`. The Dashboard-specific chart projections retain their own feature directory. The financial form CSS remains with its shared controls while native and legacy-compatible hosts use its documented cascade.

Calendar and Bills share the typed transfer editor and occurrence controls. The Calendar lifecycle owns their scoped mount, refresh and iCalendar download, and the typed expense lifecycle opens the existing shared expense Dialog and prepares receipt files. Both retire their original classic script hosts.

The retirement audit removed selectors for the superseded native account, expense and forecast editors, old transaction facet and pending controls, prior sidebar layout editor, and retired header IDs. Live shared selector branches, native financial input foundations and contextual controls remain under the documented compatibility conditions.

Transaction rules use the typed lifecycle for the rule editor, existing-record preview and Base UI Toast suggestion. Navigating away or changing owner closes both the editor and preview and invalidates pending requests. Account and transaction ledger edits use the same rule suggestion.

Categories and transaction rules reuse the existing Base UI Menu composition through the shared MenuActions control. The independent Manage menu and route-specific category, rules, transfers, Money owed and purchase components mount lazily through the typed auxiliary lifecycle. The staged Imports review uses the same shared controls and review table with the selected importing person and central staged snapshot revision.

### Measured loaded-ledger windowing

Transactions and Account Detail retain the native table, financial cells and existing server filters, selection and editing. With at least 150 loaded records, `ledger-window.ts` uses [TanStack Virtual](https://tanstack.com/virtual/latest/docs/api/virtualizer) to mount a measured, overscanned range of date headings and transaction rows. Native table spacer rows preserve scroll geometry. The accessibility row indices describe the loaded logical table, focused and active/pending/error editor rows remain mounted, and the Columns menu (or Account Detail control) provides an explicit fully mounted alternative. No financial pagination, allocation, selection or aggregation moves into the window. The library is pinned to 3.15.4 after an isolated comparison, with its core as the only additional transitive dependency and no audit advisories in the production dependency tree.

### Owned assets, financing and leases

Accounts and the shared loan editor use `components/financial/ownership-shares.tsx` for labelled participant checkboxes and explicit reporting percentages, alongside existing FinancialDate, AmountField and SelectField controls. Account Detail uses the shared panel, CAD formatter and contextual account links to show recorded value, scoped outstanding principal, equity, valuation evidence and ownership. Bills retains its existing schedule and independent Budget payment share editor, with a disclosure for linked loan or lease information. The native numeric percentage fields retain the existing two-decimal form behavior. These controls use shared Base UI primitives and Tailwind layout with no additional component CSS.

Savings Goals offers the existing Disclosure and shared financial controls for optional future vehicle or property purchase assumptions. The goal card uses a semantic description list for price, down payment, financing requirement and entered lender/payment assumptions. `Simulate down payment` opens the existing Cash Outlook purchase panel with a temporary goal-labelled scenario; the existing account, duration and purchase edit/remove controls continue to own the interaction.

Investments uses shared Button variants for holdings, uploads and quote/provider settings. The portfolio and individual account disclosures share Base UI tabs, recorded-value tables and ECharts. Account evidence mounts when the account is opened and the current profile and owner still match. The navbar retains the shared contextual toolbar placement rules. The retired Investments toolbar overrides are removed.

Imports reuses the shared Button and Checkbox for screenshot extraction and the remembered CSV format. File selection stays native for file picker, drag-and-drop, MIME filtering and access to the original File object. Upload progress and preparation remain in the existing wizard controls. The comparison table and native upload-history disclosure serve review and source evidence.

### Standard control reuse after runtime retirement

| Control group | Active standard | Remaining native or composed cases |
| --- | --- | --- |
| Buttons, switches and checkboxes | Shared shadcn-style Button, Base UI Switch and Checkbox. Investments actions, screenshot consent and remembered CSV mapping use them. | Native document hooks still serve shell mount actions and browser file selection. Common financial confirmations stay in the owning form. |
| Text, signed amounts, date and period entry | Shared financial fields, CurrencyInput, FinancialDate and FinancialMonth. | Native credential and file fields retain browser input, autofill and file picker behavior. CSV mapping and short period pickers retain bounded native selects. |
| Selects, comboboxes and menus | Shared Select, ChoicePicker, CategorySelect and MenuActions. | Existing native mapping cells preserve source/destination association and labels. |
| Popovers, dialogs and sheets | Base UI overlays and shared financial compositions. | Account, Budget, import review and Transaction Sheet use the same focus and dismissal model. Financial commit buttons stay explicit. |
| Badges, tabs, tooltips and progress | Shared badge states, Base UI Tabs and Tooltip, native progress information and shared visual tokens. | Account and portfolio tabs use generated relationships. Plan and wizard progress communicate amounts or stage in text. Distinct financial categories keep their saved visual identities. |
| Tables, disclosures and evidence | Semantic native React financial tables, existing financial disclosure, ECharts where visualization adds information. | Native transaction and review tables retain header navigation, native row associations and explicit context. The ledger windows loaded rows with TanStack Virtual. Native details exposes compact history and focused financial evidence. |

The application header uses stable route-specific hosts for feature-owned actions and navigation. Its compact action disclosure keeps mixed workflow controls and existing feature roots mounted, supports Escape and outside dismissal, and leaves direct profile choices on the same row as the page title. The same action region stays inline at wide widths. Add Activity uses the shared Button and expense lifecycle.

Transactions uses the shared field variant for native search and the existing date, facets and saved-view components for filtering. Saved filters still read the same values and selected labels. Internal field controls are hidden with native semantics. Account Detail and CSV mapping use local utility layouts. CSV mapping retains native select and table semantics for source evidence.
