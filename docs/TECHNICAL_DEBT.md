# Technical debt

- Migrate remaining legacy financial charts to ECharts when their pages are updated. Cash Outlook and the Dashboard already share the modular ECharts bundle. See [catalogue](COMPONENT_CATALOG.md).
- Consolidate SPA load wrappers and owner-scoped reload wiring through feature-level state during migration.
- Expand reconciliation coverage for imported pending-to-posted transitions, overlapping statements and late/partial matches before large backfills. Preserve manual review for ambiguous matches.
- Synthetic backup and recovery covers SQLite and its four sidecars. Verify the actual deployment’s complete private backup and recovery configuration before any large authorized household import.
- React owns both forecast surfaces. Retire the root mount and invalidation hooks after the remaining legacy route and write callers migrate. Keep compact/full parity coverage.
- Continue ECharts migration on other pages with hand-drawn charts. Add application-wide static analysis when more pages share the typed frontend and the architectural boundaries are stable.
- The 3,900-row ledger still exceeds the approximately 100 ms interaction feedback target. Retain the native table while separately measuring local render, keyboard dispatch, server write and targeted reconciliation costs.


| Boundary | Current limitation | Retirement or follow-up |
| --- | --- | --- |
| Backend migration | Root Express composition and shared CommonJS domains remain. The ledger page, ordering and CSV serialization are strict runtime TypeScript. | Type further route boundaries as their ownership and integration tests stabilize. |
| Static serving | Root `public/` still hosts the HTML, compatibility bridges, handwritten clients and generated React assets. | Move actual static assets after tracing legacy URLs, build output and the PWA cache. Retire each renderer after its last consumer migrates. |
| Budget partition | The pure model lives in `lib/budget-expense-sections.js`. Its existing public path is a compatibility link. | Retire the browser link when the typed Budget rows consume the shared contract directly. |
| Action Centre | The historical unusual-expense heuristic has no learned feedback across different transactions. Routine stale balances keep the existing 14-day criterion. | Revisit only if ordinary household use shows repeated low-value issues. Delivery to other surfaces and general notification history are deferred. |
| Deployment and assistive technology | Docker requires a reachable local engine. Automated Axe, keyboard and browser smoke checks provide partial accessibility evidence. | Verify container startup, VoiceOver or equivalent, and switch control when available. |

See the [Transactions and Imports boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries) for Transaction Sheet submission, separate Transfers and Shared spending workspaces, and remaining import wizard responsibilities. The ledger and staged review share direct Base UI choices. Staged drafts are still returned as snapshots, and exported ChatGPT cleanup and cross-feature owner/file routing retain classic adapters. The classic transaction inline binding and transaction search have been retired from Account Detail. Fieldnotes was readable during a prior review. The latest Pages searches returned no result with limited content coverage, and no Spaces were visible. Synchronization remains pending.

## Phase 4 remaining migration and accounting coverage

| Classic source | Live consumer and responsibility | Phase owner and retirement condition |
| --- | --- | --- |
| `public/transactions.js` | Connects the typed ledger and Sheet to the application globals for scoped requests, Tags, navigation, filters and entity insights. | Phase 4 Transactions. Move the top-level route context, entity insights and tag input before removing this adapter. Verify rollback, rules, attachments, transfers and shared allocations. |
| `public/router.js` | Application route switch. Delegates Transactions paths and deep-link resolution to the typed feature and provides scoped APIs and shell navigation. | Shared shell. Retain until typed feature routing can enter and exit the remaining classic routes. |
| `public/import-wizard.js` | Presents destination and interpretation controls, links the optional cleanup panels and adapts staged request callbacks. The typed feature owns file selection, stage transitions and the React action footer. | Phase 4 Imports. Migrate the remaining destination and interpretation markup after checking all upload types and their shared handoffs. |
| `public/transaction-import-ui.js` | Imports mapping, duplicate decisions, exported cleanup exchange and staged API adapters. | Phase 4 Imports. Move the scoped callbacks and their stage lifecycle after exercising stale mapping, old-draft cleanup and overlapping imports. |
| `public/upload-center.js` | Imports, Accounts, Payroll, Investments and receipt handoffs. Provides live navigation and destination API callbacks for typed upload routing. | Phase 4 for the remaining receipt and upload UI. Retain the destination callbacks through the corresponding workspace migrations. |
| `public/cash-calendar.js` | Adapter supplies scoped API access, shell navigation, mutation refresh and iCalendar download. The React Calendar owns the month, shared transfer form and inline actions. | Shared shell migration. Move routing and export callbacks when their last classic consumers migrate. |
| `public/pulse-design.css` and `public/styles.css` | Active overlap groups are listed below. The typed Sheet, footer, filter chips and staged inline editor use shared components and utilities. | Keep the named layout groups while their active markup depends on them. |

The typed owner controller supersedes `public/import-owner.js`. Committed CSV and investment activity routing and the corresponding user notice are handled in the typed Imports workflow. The shim presents older destination functions through callbacks.

| Remaining selector group | Active consumer and reason | Retirement condition |
| --- | --- | --- |
| `public/styles.css` · `.transaction-table`, `.transaction-row`, `.tx-check`, `.tx-merchant`, `.tx-category`, `.tx-account`, `.tx-owner`, `.tx-money`; `public/pulse-design.css` · `.transaction-split-breakdown` | Shared semantic table on Transactions and Account Detail. Grid reflow and column constraints keep wrapped text and row actions reachable. | Continue moving table reflow to shared component utilities and verify both surfaces before removing shared rules. |
| `public/pulse-design.css` and `public/styles.css` · `#transactionListControls`, `#transactionFilterTools`, `.list-controls-actions`, `.sticky-list-controls` | Classic toolbar hosts. Align search, date, facets and bulk controls below the shared navbar. | Move toolbar positioning and responsive control order into the typed ledger workspace. |
| `public/styles.css` · `.upload-center`, `.upload-context-grid`, `.bank-advanced`; `public/pulse-design.css` · `.provider-match-review .match-bulk`, `.match-view-controls` | Imports file shell, account and owner input layout, and staged duplicate review. | Replace the shell and mapping hosts with typed shared components and verify decision and approval states at all widths. |
| `public/pulse-design.css` · `#view-calendar .calendar-toolbar` | Shared navbar still rehomes Calendar actions from this host. | Remove when shell navigation owns these actions. |
| `public/styles.css` and `public/pulse-design.css` · `.budget-workspace-grid`, `.budget-table-row`, `.budget-family`, `.budget-expense-plan`, `.budget-quick-add` and `.budget-progress` | Live Budget category and partition rows, progress bars and quick category allocation. | Replace the remaining row and quick-add markup with React and shared financial components, then verify zero-use tracks, both scopes and responsive amounts. |

Retired `public/transaction-scroll.js`, `public/transaction-inline.js`, `public/transaction-search.js`, the `#txTable` merchant-cell and overflow overrides, `.upload-file-zone`, `.upload-primary-actions`, the old file label and drop icon rules, and the old footer button overrides. Calendar removed the custom month grid, event chips, row alignment, inline picker, priority and transfer editor selectors. The typed ledger host controls the scroll sentinel. The shared Tailwind utilities in the ledger scroll region and import file and footer hosts replace those selectors.

The React account roster and activity filters retire the old account row, sparkline, activity table and positioned filter selectors. Account editing, credit statement and investment evidence surfaces retain the legacy account form and detail styles. The breakdown and allocation charts still use their classic renderers.

Budget removed its duplicate hidden plan renderers, native visible month control and the retired summary, inline amount and split styles. `public/budget-workspace.js` remains responsible for category row rendering, advanced forms, source approval and repayable bill actions.

Recorded and adjusted Net Worth now share the existing dated account and obligation engines. The current record set governs historical recalculation. A retrospective deletion or edit preserves the source audit where one exists, but the application does not provide a versioned view of every earlier report. Some historical portfolios lack complete cost basis or boundary prices. Unknown bank counterparties remain open pending recorded evidence or user confirmation.
