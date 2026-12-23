# Pulse agent instructions

Read this file first for any coding-agent task in this repository. Use these canonical documents for the work in scope.

| Work | Read first |
| --- | --- |
| Any code or dependency change | [Engineering standards](docs/ENGINEERING_STANDARDS.md), [architecture](docs/ARCHITECTURE.md), [component catalogue](docs/COMPONENT_CATALOG.md) and [testing standards](docs/TESTING_STANDARDS.md) |
| User interface | [Design system](docs/DESIGN_SYSTEM.md) and [interaction and accessibility standards](docs/INTERACTION_STANDARDS.md) |
| Financial records, calculations, imports or forecasts | [Financial rules](docs/FINANCIAL_RULES.md) |
| Product direction, handoff or migration | [Product vision](docs/PRODUCT_VISION.md), [roadmap](docs/ROADMAP.md), [decisions](docs/DECISIONS.md) and [progress index](docs/PROGRESS.md) |

Preserve user work and data. Use a development branch for major changes and isolated synthetic storage for testing and review artifacts. Obtain separate authorization for real imports, destructive operations, merges and deployment. Record justified component or dependency exceptions in the catalogue. Verify compact/full financial parity and use shared patterns where surfaces serve the same feature.

For reporting periods and widget independence, use the [Dashboard reporting standard](docs/DASHBOARD_REPORTING.md). Follow the [Dashboard modernization report](docs/DASHBOARD_MODERNIZATION.md) and the [acceptance gate](docs/ROADMAP.md#dashboard-acceptance-gate) before starting another page migration.

Use the [independent forecast verification](docs/TESTING_STANDARDS.md#independent-forecast-oracles) for calculation changes and the [global navbar](docs/INTERACTION_STANDARDS.md#global-navbar) and [grid rules](docs/DESIGN_SYSTEM.md#equal-height-card-rows) for page migration.

Review the [financial list and alert patterns](docs/INTERACTION_STANDARDS.md#financial-lists-and-alerts), [budget presentation and reporting coverage](docs/FINANCIAL_RULES.md#dashboard-budget-progress-and-reporting-coverage) and [cleanup and bundle guidance](docs/ENGINEERING_STANDARDS.md#cleanup-and-bundle-measurement) when changing the Dashboard.


Place modern frontend code under `frontend/src/` and adopt `backend/src/modules/` for backend domains moved with an approved feature. Keep Express/SQLite entry points and legacy consumers compatible during migration. Follow the [target architecture and retirement conditions](docs/ARCHITECTURE.md#target-structure) and the [migration sequence](docs/ROADMAP.md#incremental-migration-sequence).

Use scoped Action Centre persistence independently of financial records, and verify source resolution and same-input forecast parity. Use both everyday and stress fixtures for Dashboard acceptance. See the [financial rules](docs/FINANCIAL_RULES.md#action-centre-and-financial-state) and [testing standards](docs/TESTING_STANDARDS.md).


Use the [95/100 independent acceptance framework](docs/ROADMAP.md#independent-acceptance-framework) and verify each mandatory gate. Keep Dashboard, Cash Forecast and Bills aligned with the documented forecast and reconciliation rules.

Use the [Dashboard width matrix](docs/COMPONENT_CATALOG.md#dashboard-widget-widths) and [container-responsive layout rules](docs/DESIGN_SYSTEM.md#container-responsive-widgets) for customized Dashboard or reusable financial UI. Verify a saved custom layout with every widget, including supported width preferences and the compact/full forecast state.
Use a synthetic transaction write to verify that the visible customized widgets refresh from their financial sources.

Follow the [three-action usability standard](docs/INTERACTION_STANDARDS.md#purpose-and-common-actions) for frequent workflows and keep necessary financial confirmations. Open controls and carry out the actual task in a browser. Use approved components and shared financial controls before adding any new primitive or component stylesheet. Record each justified exception in the [catalogue](docs/COMPONENT_CATALOG.md).

Keep [shared household contributions](docs/FINANCIAL_RULES.md#shared-household-contributions) separate from ordinary expense refunds. Preserve recorded cash, verify personal and combined totals, and keep configured progress tracks visible at zero usage. Verify each workspace independently against the [acceptance framework](docs/ROADMAP.md#independent-acceptance-framework).

When changing financial controls or status presentation, follow the [shared financial forms](docs/INTERACTION_STANDARDS.md#shared-financial-forms) and [visual hierarchy](docs/DESIGN_SYSTEM.md#separators-and-contextual-controls) standards. Capture and inspect close-ups of populated and invalid controls in addition to the viewport matrix. Use the [backup and recovery verification](docs/TESTING_STANDARDS.md#backup-and-recovery-verification) before large imports.

Use official shadcn/Base UI compositions as the visual and interaction references. Use shared controls and tokens, and record remaining CSS or primitive exceptions with their consumers. Existing merchant, category, account and owner edits in Transactions take two actions from the cell. Show one anchored selector and commit on choice. Use optimistic display only where it preserves financial meaning, reconcile against the current scoped results and restore the prior value after a rejected write. Keep explicit financial confirmations for complex work. See the [component catalogue](docs/COMPONENT_CATALOG.md#phase-4-component-compliance) and [interaction standards](docs/INTERACTION_STANDARDS.md#two-action-ledger-editing).

Use [expressive financial colour](docs/DESIGN_SYSTEM.md#expressive-financial-colour) across Pulse. Choose distinct, centralized concept colours in both themes and apply them confidently to pills, icons, surfaces, charts, progress, navigation and selection where they improve recognition. Preserve saved category identities. Derive financial meaning from verified classification and lifecycle, keep it separate from signed outcomes, and communicate critical states in text. Verify contrast and the full composition in light and dark.

For signed allocations, dated bill settlement, shared obligations and net worth attribution, follow the [financial reconciliation rules](docs/FINANCIAL_RULES.md#signed-allocations-and-occurrence-settlement). Keep the posted bank parent authoritative. Verify cash, spending, obligations and valuations independently. Use explicit relationships for settlements and preserve one allocation authority when both bank sides are present. Use profile and owner view together for dashboard query keys and saved settings. Preserve configured layouts and apply recommended layouts only to unconfigured views and explicit resets.

Use the [independent acceptance framework](docs/ROADMAP.md#independent-acceptance-framework) for every changed workspace. Include baseline, fixture inputs and computed expectations in the review package. Measure normal and delayed browser workflows on the same data when comparing a component dependency. Record any uncovered mandatory case and leave the independent approval to the owner.

Use the [financial identity standards](docs/DESIGN_SYSTEM.md#financial-identity) for every affected surface. Categories owns parent colour families, deterministic inherited subcategory shades, optional subcategory overrides and emoji choices. Preserve stored visual preferences and support reset to the current inherited shade. Use parent identity for an aggregate and the specific identity for classifications. Keep ownership, direction, relationship, status and interaction visibly distinct and understandable without colour. Before introducing or retaining a custom control, inspect shared Pulse components and compatible official shadcn/Base UI compositions. Document genuine exceptions in the [component catalogue](docs/COMPONENT_CATALOG.md).

Review the actual application in both themes with representative and stress data. Operate the changed workflows and inspect the resulting states. Verify signed splits at two, three, four, five, ten and fifteen parts, including a readable persistent reconciliation summary and reachable explicit Save action at 390 px. Compare the financial source and both individual views against independent expected values.

Use the registered synthetic storage fixtures and the dedicated verification launcher described in [Testing standards](docs/TESTING_STANDARDS.md#verification-storage-isolation). Use synthetic stand-ins for rejection tests and keep any separately authorized read-only review of household data outside verification processes and exported review artifacts.

Verify real text bounds in ledger cells at every supported width, including unbroken account labels, owner avatars and row actions. Keep dated bill amounts, Calendar confirmations and planned e-transfers on the shared financial rules. Show brief Dashboard attribution and keep evidence drill-down in Accounts.

Test shared category identities with saved colours, legacy symbols, renamed categories and unavailable icon identifiers. Preserve the stored values and verify the resolved icon and foreground in Transactions and Budget. Apply bill priority from shared occurrence evidence and distinguish an unknown past payment, an asserted payment awaiting its bank match, and a verified overdue obligation. Use the [Phase 4 exit criteria](docs/ROADMAP.md#phase-4-inventory-and-unresolved-decisions) before starting Calendar, then Accounts and Budget.

Use native full-colour emoji for financial categories and Lucide for interface, account and relationship icons. Resolve parent and subcategory identity from the shared registry, preserve saved preferences, and use the same emoji and colour across every financial surface. Give equivalent ledger cells the same horizontal bounds within one CSS pixel. Use concise accessible actions, omit statuses already expressed by their section, and keep direct profile choices at the desktop navbar edge when space allows. Use expressive theme tokens, approved components and Tailwind utilities. Retire unused controllers and component CSS after their final live consumers migrate. See the [design system](docs/DESIGN_SYSTEM.md#financial-identity), [interaction standards](docs/INTERACTION_STANDARDS.md#financial-lists-and-alerts) and [component catalogue](docs/COMPONENT_CATALOG.md).

Let Dashboard cards size to their contents where information density differs. Keep Calendar dates and event chips in separate tracks and test their internal bounds. Keep the transaction’s recorded statement immediately visible and read-only with a copy action. Save tag edits in the shared Transaction Detail Sheet with the other transaction changes. Use gross spending for composition percentages and show signed expense credits separately. See the [design system](docs/DESIGN_SYSTEM.md), [interaction standards](docs/INTERACTION_STANDARDS.md) and [financial rules](docs/FINANCIAL_RULES.md).

In Budget, place routine plan amounts in their financial cells and open the shared currency editor on activation. Confirm on Enter, support Escape and keep rejected drafts available for retry. Share percentages use a compact editor with an explicit allocation preview and confirmation. Refresh owner-scoped totals from the Budget model after the write. Present gross composition in stacked Income and Spending sections with left-origin bars proportional to the displayed gross share. Show credits separately. Profile Investments using recorded values and isolated fixtures, including cold and warm navigation and delayed quote refresh.

Keep Imports setup and review separate from posting. Preserve the selected importing person, file, account mapping and explicit approval through each workflow. Discard responses from superseded selections. Verify transaction amounts and investment conversions against the synthetic source, and check that no ledger entry or holding is created before confirmation. See [Transactions and Imports boundaries](docs/ARCHITECTURE.md#transactions-and-imports-boundaries).

Reuse the shared loan editor and authoritative payoff preview in Account Detail and Debt Payoff. Keep payment comparisons read-only until the user applies the new amount. Distinguish missing APR from confirmed zero interest. Require an explicit bill month and sender for shared contribution links, and preserve the source transaction.

Use the shared reporting workspace and category identities for Cash Flow, Reports and entity insights. Preserve gross proportions, expense credits, net totals and explicit reporting dates in evidence drill-downs. Keep saved report configurations profile-scoped and all financial reads owner-scoped.

In Savings Goals, allocating or withdrawing earmarked money changes the goal only. An explicit purchase records one posted expense with its funding account and changes the allocation by the same amount. Treat a calculated savings forecast as a scenario, and preserve exact source dates and evidence for payroll and investment history.


Use the shared observed-balance editor for historical corrections. Correct only a prior stored observation and preserve its date, source identity, previous amount, current balance and financial anchor. Reject stale revisions and owner-scope conflicts. Use synthetic PDF and sign-in fixtures when verifying tax documents, credentials, PINs and invitation redemption. Keep credential values and private invitation tokens out of review artifacts. Purchase references and item notes belong to the original transaction and use its shared Sheet save action.


Keep the Investments portfolio totals on a responsive shared layout with readable unbroken CAD values. Preserve saved History or Allocation and allocation grouping, owner-scoped account expansion and visibility. Mount individual account evidence on demand. Compare the same 14-account stress portfolio and confirm that cached warm navigation issues no repeated portfolio request. Verify the entire workspace-content accessibility scan alongside the seven-width geometry matrix.

Treat Apple-level clarity, alignment, responsiveness and purposeful detail as a product-quality aspiration. Preserve Pulse’s indigo identity, expressive semantic colours, category families, saved overrides and full-colour emoji. Review complete workspace compositions, including loading, empty, error and recovery states. Prefer shared library components and Tailwind utilities, and eliminate unnecessary handwritten component CSS after verifying its consumers. Apply the [product-wide quality standards](docs/DESIGN_SYSTEM.md#product-wide-quality) and [verification evidence](docs/TESTING_STANDARDS.md#product-wide-review-evidence).

When adding or changing UI, inspect the [component catalogue](docs/COMPONENT_CATALOG.md) and approved shadcn/Base UI implementations first. Reuse an existing component, configure supported props and variants, compose approved components, and apply Tailwind utilities and central tokens in that order. Extend a shared component when necessary. Write a new component or stylesheet only for a documented need those options cannot reasonably meet.

Remove obsolete CSS in the checkpoint that retires its final controller, component or layout. Check dynamic classes, interaction states, breakpoints and both themes. Record the consumer, rationale, legitimacy and retirement condition for retained handwritten component CSS. Measure authored selector counts and file sizes and compare the affected visual states. See [cleanup and bundle measurement](docs/ENGINEERING_STANDARDS.md#cleanup-and-bundle-measurement).

At each meaningful verified implementation boundary, inspect the working tree and the intended diff, preserve unrelated user changes, run appropriate tests, commit and push to the configured modernization branch. Verify the intended remote commit and report both commit IDs. Keep credentials, household data and review archives out of Git. Never force-push, merge into main or deploy without separate authorization. See [verified checkpoints](docs/ENGINEERING_STANDARDS.md#verified-checkpoints).

Use the [daily cash balance](docs/DESIGN_SYSTEM.md#daily-cash-balance) composition in Cash Outlook and Cash Forecast. Reuse authoritative forecast totals and verify the complete daily equation, movement evidence, risk text and tooltip bounds in both themes.

Use the shared Dialog and Menu for transaction entry and account import handoffs. Reuse the shared precision fields and validate keyboard dismissal, valid cent formatting and rejected drafts in the actual workflow.

Use the [approved Pulse colour families](docs/DESIGN_SYSTEM.md#expressive-financial-colour) across application-owned defaults in both themes. Exclude hot pink, bright pink, fuchsia and saturated magenta. Preserve explicit saved identity colours, provide default and inherited reset actions, and use golden yellow and orange confidently with readable foregrounds. Keep parent families and deterministic inherited shades, signed financial outcomes, status, ownership and interaction roles distinct.

Use context-specific [category presentation](docs/DESIGN_SYSTEM.md#expressive-financial-colour). Keep rounded pills in the transaction ledger and compact event chips for scheduling. Use the shared plain emoji-and-text variant for Budget, Categories, reporting and compact financial selectors. Test internal summary and row bounds after expanding groups and scrolling. Cash Outlook date detail must fit the chart and preserve opening, movements, totals and closing, with the complete selected day available by an explicit action.

Measure the loaded ledger with the same ordinary and stress data before and after a rendering or dependency change. Preserve native table semantics, day order, complete loaded selection, scoped financial totals, anchored editing, keyboard traversal and the fully mounted option. Validate scroll frames, main-thread tasks, request activity and delayed failure recovery with the [loaded ledger verification](docs/TESTING_STANDARDS.md#loaded-ledger-and-asset-verification).

Use the [asset ownership and financing rules](docs/FINANCIAL_RULES.md#explicit-asset-ownership-financing-and-lease-commitments) when changing valuation, loan links, lease commitments or purchase plans. Keep recorded asset value, debt, ownership percentages, contractual participants, Budget payment shares and actual contributions independently reconcilable. Keep Savings Goal purchase assumptions and Cash Outlook previews separate from recorded financial facts. Verify both personal views, the household view and the original recorded evidence with synthetic data.

For ledger performance reviews, measure activation-to-paint separately from Playwright wall time, server response and targeted reconciliation. Keep the same fixture, viewport and row configuration. Use the observed bottleneck to decide whether a production change is needed.

Keep the typed bootstrap as the sole browser application entry. Use the shell request and feature lifecycle boundaries for navigation, owner scope and financial refresh. Retire obsolete public scripts and their CSS together, including service-worker precache references. Verify the old URLs return 404 and an installed previous cache upgrades successfully. Follow the [engineering standards](docs/ENGINEERING_STANDARDS.md#cleanup-and-bundle-measurement).

Render contextual header actions in stable shell slots. Keep feature roots and open-control ownership stable across viewport changes. Verify the profile edge, inside and outside dismissal, sidebar keyboard focus, and real workspace handoffs before retiring header styles.

Keep global Pulse theme tokens in `frontend/src/app/theme.css`. Keep widget layout, financial form and display behavior, chart integration and shell composition with their owning components. Retain generated entry URLs only for traced application, PWA or operational consumers. Measure the first useful route separately from total generated assets.

Keep backend financial models with their owning domains. Cross-domain financial rules belong in `backend/src/financial/`, browser and server contracts in `shared/`, and operational adapters in `backend/src/infrastructure/`. Keep Express composition in `server.js` and preserve the existing authorizations, request contracts and arithmetic during path changes.

Use the application theme as the single authored stylesheet entry and keep presentation with its owning workspace or shared component. Keep the built stylesheet linked before browser bootstrap. Verify retiring public stylesheet URLs and installed-cache upgrades from an isolated production build.

Treat classic runtime, public stylesheet and flat backend library retirement as completed. Use the [product acceptance checklist](docs/PRODUCT_ACCEPTANCE.md) for the next phase. Verify and repair reproduced defects, preserve financial behavior, and record outstanding native-browser and assistive-technology checks separately from automated results.

Keep the [product issue register](docs/PRODUCT_ISSUE_REGISTER.md) current during acceptance work. Use source-mapped isolated builds for intermittent browser errors. Preserve repeated statement rows, require explicit posted evidence and keep valuation gaps and unknown funding visible.
