# Technical debt

- Migrate remaining legacy financial charts to ECharts when their pages are updated. Cash Outlook and the Dashboard already share the modular ECharts bundle. See [catalogue](COMPONENT_CATALOG.md).
- Consolidate SPA load wrappers and owner-scoped reload wiring through feature-level state during migration.
- Expand reconciliation coverage for imported pending-to-posted transitions, overlapping statements and late/partial matches before large backfills. Preserve manual review for ambiguous matches.
- Synthetic backup and recovery covers SQLite and its four sidecars. Verify the actual deployment’s complete private backup and recovery configuration before any large authorized household import.
- React owns both forecast surfaces. Retire the root mount and invalidation hooks after the remaining legacy route and write callers migrate. Keep compact/full parity coverage.
- Continue ECharts migration on other pages with hand-drawn charts. Add application-wide static analysis when more pages share the typed frontend and the architectural boundaries are stable.
- Keep the Calendar transfer editor bridge until its shared account choices, owner scopes, date and recurrence controls, and obligation picker have equivalent typed feature ownership. Bills uses that editor for the same schedules.
- The 3,900-row ledger still exceeds the approximately 100 ms interaction feedback target. Retain the native table while separately measuring local render, keyboard dispatch, server write and targeted reconciliation costs.


| Boundary | Current limitation | Retirement or follow-up |
| --- | --- | --- |
| Backend migration | Root Express composition and shared CommonJS domains remain. The ledger page, ordering and CSV serialization are strict runtime TypeScript. | Type further route boundaries as their ownership and integration tests stabilize. |
| Static serving | Root `public/` still hosts the HTML, compatibility bridges, handwritten clients and generated React assets. | Move actual static assets after tracing legacy URLs, build output and the PWA cache. Retire each renderer after its last consumer migrates. |
| Budget partition | The Dashboard backend and legacy Budget Workspace both consume `public/budget-expense-sections.js`. | Move the single pure implementation to the shared boundary during the Budget migration. |
| Action Centre | The historical unusual-expense heuristic has no learned feedback across different transactions. Routine stale balances keep the existing 14-day criterion. | Revisit only if ordinary household use shows repeated low-value issues. Delivery to other surfaces and general notification history are deferred. |
| Deployment and assistive technology | Docker requires a reachable local engine. Automated Axe, keyboard and browser smoke checks provide partial accessibility evidence. | Verify container startup, VoiceOver or equivalent, and switch control when available. |

See the [Transactions and Imports boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries) for Transaction Sheet submission, separate Transfers and Shared spending workspaces, and remaining import wizard responsibilities. The ledger and staged review share direct Base UI choices. Staged drafts are still returned as snapshots, and exported ChatGPT cleanup and cross-feature owner/file routing retain classic adapters. The classic inline binding and transaction search remain for Accounts Detail. Fieldnotes was readable during a prior review. The latest Pages searches returned no result with limited content coverage, and no Spaces were visible. Synchronization remains pending.

## Phase 4 remaining migration and accounting coverage

| Classic source | Live consumer and responsibility | Phase owner and retirement condition |
| --- | --- | --- |
| `public/transactions.js` | Main Transactions ledger host and Sheet body. Connects filters, pagination, split setup, detail reads and financial relationship writes to typed components. Direct entry and Sheet browser-history state are typed. | Phase 4 Transactions. Remove after one typed owner handles the ledger query/filter state and complete Sheet lifecycle, including rollback, rules, attachments, transfers and shared allocations. |
| `public/router.js` | Current application route switch and pathname dispatch. Sends transaction IDs to the scoped detail reader and handles browser Back. | Shell compatibility. Remove its Transactions branch when React owns workspace routes and old links stay addressable. |
| `public/transaction-inline.js` and `public/transaction-search.js` | Account Detail transaction entries and its older edit/search controls. The first file also maps filter chips in the classic Transactions shell. | Accounts migration for Account Detail, Phase 4 for Transactions filter chips. Replace the chips and exercise the account-detail consumers before deleting the files. |
| `public/import-wizard.js` | Imports shell reads host controls, handles file selection and wizard transitions, and attaches typed progress, proposal and submit views. | Phase 4 Imports. Replace after typed ownership covers the file and draft lifecycle from input through approved commit, retry and return. |
| `public/transaction-import-ui.js` | Imports inspection and mapping bridge, saved duplicate decisions, exported cleanup exchange and draft updates. | Phase 4 Imports. Replace after typed cleanup, inspection and mapping cover stale file scopes and overlapping imports. |
| `public/upload-center.js` | Imports and Accounts, Payroll, Investments and receipt handoff. Provides host navigation and active destination APIs for typed upload routing. | Phase 4 for incoming handoff, destination migration for each workspace's presentation. Retire the handoff once file routes, destination refresh and modal return preserve owner, account and draft isolation. |
| `public/cash-calendar.js` | Calendar renders month and day events and provides the e-transfer editor shared by Bills. The React Bills workspace owns dated bill amounts and confirmation. | Calendar migration for the month renderer, shared scheduling for the Bills editor bridge. Retire after scope, recurrence, linked obligations, eligibility and forecast invalidation are equivalent. |
| `public/pulse-design.css` | Classic ledger hosts, Calendar layout and input positioning. Calendar uses shared semantic CSS variables for event identity and urgency. | Keep active layout rules until their DOM consumers migrate. Retire rules when their last live selector is removed. |

The typed owner controller supersedes `public/import-owner.js`. Committed CSV and investment activity routing and the corresponding user notice are handled in the typed Imports workflow. The shim presents older destination functions through callbacks.

Recorded and adjusted Net Worth now share the existing dated account and obligation engines. The current record set governs historical recalculation. A retrospective deletion or edit preserves the source audit where one exists, but the application does not provide a versioned view of every earlier report. Some historical portfolios lack complete cost basis or boundary prices. Unknown bank counterparties remain open pending recorded evidence or user confirmation.
