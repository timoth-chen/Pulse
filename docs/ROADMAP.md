# Roadmap

## Incremental migration sequence

| Phase | Scope and exit condition |
| --- | --- |
| 1 · Dashboard acceptance | Complete design, interaction, financial and engineering review. The independent target is 95/100, with financial correctness and data integrity mandatory. |
| 2 · Shared application shell | Migrate navigation, profile controls, authentication integration and layout. Preserve legacy URLs and page operation while shell consumers are replaced. |
| 3 · Cash Outlook, Cash Forecast and Bills | Migrate the shared legacy forecast and related bill surfaces together. Preserve one forecast engine and evaluate TypeScript for the moved backend modules. Include Calendar callers in the dependency audit. |
| 4 · Transactions and Imports | Migrate editing, filtering, taxonomy, transaction review, import staging, provenance and the Dashboard expense integration. Establish strict backend typing with the read-only ledger boundary. Exit requires retiring superseded controllers with verified scope, financial and accessibility parity. |
| 5 · Accounts and Budget | Migrate accounts, balance updates, allocations, Budget Workspace and their server ownership. Consolidate the cross-boundary Budget partitioning contract. |
| 6 · Investments, Savings and Reporting | Migrate remaining financial surfaces and their backend domains. Assign or migrate remaining tools such as Payroll, Payoff and Calendar according to the financial consumers established in earlier phases. |
| 7 · Legacy retirement | Remove superseded browser scripts, CSS, adapters and dependencies after their final consumers have verified parity. Relocate direct static assets and complete the serving transition. |
| 8 · Architecture verification | Verify the production build, deployment and backups, frontend/backend ownership, financial integrity, accessibility, security and performance. |

Each phase includes frontend and backend ownership, typed contracts or a documented deferred boundary, and an independent check of the financial rules it touches. Use the [architecture](ARCHITECTURE.md) for target paths and retirement conditions. Real imports, merges and deployment require separate authorization.

## Application-wide modernization coverage

Inventory and migrate every existing page and component. Follow the [approved stack](ENGINEERING_STANDARDS.md) and the [component catalogue](COMPONENT_CATALOG.md). Verify parity by page before removing a legacy implementation.

- Charts: pie/donut, bar, line/area, sparklines and Sankey diagrams, including legends, axes, tooltips and interactions.
- Layout and styling: grids, widths/heights, cards and containers, navigation, typography, colours, icons and institution symbols, borders and radii, spacing, alignment and responsive layouts.
- Controls and data: buttons, icon buttons, all inputs including money inputs, dropdowns and searchable selectors, calendars and date pickers, tables and transaction lists. Standardize number, percentage, currency and date formatting.
- Behaviour: form validation and submission, loading/error/empty states, hover/pressed/focus/disabled states, keyboard, touch, motion, accessibility and light/dark parity.

Use React, strict TypeScript, Vite, Tailwind, shadcn/ui with accessible primitives, Apache ECharts and the other approved libraries for standard functionality. Apply the Dashboard reference implementation to each page as it is migrated.

## Dashboard acceptance gate

The Dashboard uses the [adopted architecture](ARCHITECTURE.md). Its [implementation report](DASHBOARD_MODERNIZATION.md) records completed verification. An acceptance review and an explicit owner decision are required before starting the next migration. Findings remain open until resolved or knowingly accepted. A provisional independent Dashboard assessment of 91/100 and the subsequent owner instruction authorize the verified Dashboard checkpoint and phases 2–3.

Once authorized, migrate one coherent feature boundary at a time. Inventory its routes, UI states, and financial semantics. Reuse the shared components and calculation engines, compare equivalent results against the legacy path, and run regression and accessibility checks before retiring old rendering. The shared shell, Cash Forecast and Bills are ready for independent review. The owner authorized this Phase 4 increment. Independent review and the remaining migration boundaries below govern the next step.

For each approved migration, start from the [feature and domain boundaries](ARCHITECTURE.md), [navbar standards](INTERACTION_STANDARDS.md#global-navbar) and [equal-height grid rules](DESIGN_SYSTEM.md#equal-height-card-rows). Keep the narrow routing and invalidation bridge until the remaining classic consumers migrate. Retire presentation code after both forecast views verify parity.


## Independent acceptance framework

| Category | Weight |
| --- | ---: |
| Visual design and polish | 15% |
| Usability and workflow efficiency | 20% |
| Perceived responsiveness | 10% |
| Library and component consistency | 10% |
| Engineering architecture | 15% |
| Information hierarchy | 10% |
| Responsive design | 5% |
| Financial presentation | 10% |
| Accessibility | 5% |

The minimum independent score is 95/100 per workspace. Score Dashboard and settings, Cash Outlook, Bills, Transactions, Money owed, Net Worth, Imports, Calendar, Accounts, Account Detail, Budget, Investments and Payroll separately. Verify mandatory pass/fail gates separately. Review financial correctness, data integrity, owner isolation, import reconciliation, protected provenance, split arithmetic, availability of Cash Outlook, household contribution treatment, critical workflows, meaningful loading and error states, regression tests, critical accessibility, clipping and overlap, a single financial engine, justified UI and CSS exceptions, and canonical repository architecture. A self-assessment documents evidence and limitations. Independent acceptance remains an owner decision.

## Phase 4 inventory and unresolved decisions

| Existing workflow | Current boundary and migration obligation |
| --- | --- |
| Ledger, filters, search and entity drill-down | The React table, summary and inline editors share owner-scoped data. The typed workspace owns query requests and page reconciliation. The typed host manages filter binding and paging. The typed entity lifecycle owns route state, concurrent evidence retrieval and scope cancellation. The remaining request adapter supplies scoped filter and authenticated operations. Preserve URLs, search syntax and exports during shared shell migration. |
| Transaction detail and manual capture | React renders editor fields and split drafts. The typed expense and rule lifecycles own scoped choice retrieval, cancellation, confirmation and refresh. The Sheet, scoped receipt picker, contextual transfer and contribution linking and rule editor are typed. Typed components submit the detail draft and present Account transfers and Money owed. The typed Sheet host coordinates scoped requests, relationship actions, splits and attachments. Adapters supply cross-workspace navigation and the existing tag input binding. Preserve one recorded ledger and invalidate dependent views after writes. |
| Review, bulk actions and rules | Keep review assignment, exclusion, source-specific cleanup, selective bulk changes and rule preview/apply. Define the optional outlier filter before adding it. |
| CSV and JSON | Keep header mapping, account and owner validation, investment routing, export identity, review drafts, corrected rows and imported source provenance. JSON app exports and AI cleanup response JSON have different permissions and data handling. |
| Deduplication and source reconciliation | Test one-to-one source matching, within-window pending transitions, manual capture reconciliation, gross and split fee pairs and retries. Preserve already cleaned fields and attachment identity. |
| Optional AI-assisted cleanup | The connected consent, availability, retry and structured proposal presentation are typed. Preserve manual export/import and retire its classic coordinator after parity. Keep credentials and original file data out of synthetic artifacts. |
| Backend | Transactions owns ledger reads and writes. Imports owns staging, account mapping, source reconciliation and AI route composition. Keep the Express contracts during migration. Start the TypeScript evaluation with a read-only ledger contract and verify its Node and Docker runtime before converting financial writes. |

Two product choices remain for later UI work. Decide where the optional expense outlier filter belongs and how it should explain its rule. Measure selection, inline editing and scrolling parity before retiring the table controller. The initial safe migration can proceed independently of these decisions.

Phase 4 has verified implementation checkpoints. Calendar and scheduled transfers, Accounts, Budget, reporting, Savings, Settings, tools, and sign-in each have separate implementation and review evidence. The [source inventory](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage) identifies the remaining route, destination and layout adapters. The [review](DASHBOARD_ACCEPTANCE.md) records browser, financial and external verification status. Independent acceptance remains an explicit owner decision.

## Product-wide quality checkpoints

Review every existing workspace and secondary workflow from the actual route inventory, preserving saved configuration and authoritative financial engines. Use the [product-wide quality standard](DESIGN_SYSTEM.md#product-wide-quality), [review evidence standard](TESTING_STANDARDS.md#product-wide-review-evidence) and [verified checkpoint policy](ENGINEERING_STANDARDS.md#verified-checkpoints). Complete coherent migrations and retire superseded code only after the affected workflows verify parity. Keep the per-workspace 95/100 independent acceptance target and mandatory gates open until the owner reviews the evidence.
