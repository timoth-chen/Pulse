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

`public/transactions.js` still owns route handoffs, legacy merchant/tag integration, nested attachment and contribution requests and scope-aware refresh. `public/transaction-inline.js` and `public/transaction-search.js` still serve account-detail transactions. Keep those callers working until account-detail migration proves parity. The main Transactions ledger, Sheet submission, category and rule lists, Money owed and account-transfer forms are typed. They use a thin classic shell for current navigation and ownership.

`public/transaction-import-ui.js`, `public/import-wizard.js`, `public/import-owner.js` and the cross-feature parts of `public/upload-center.js` still coordinate destination scope, cleanup draft routing, commit/recovery and older upload history. Typed routing validates and dispatches the selected file for CSV, balances, payroll, investments and attachments. The staged review, row editors, matching controls, history and submit presentation are shared typed components. Retire the classic controller responsibilities once typed routing verifies file, owner and account handoffs, interrupted saves and multiple large batches. Keep Balance, Investments and Payroll routing paired with their established source workflows.

Recorded and adjusted Net Worth now share the existing dated account and obligation engines. The current record set governs historical recalculation. A retrospective deletion or edit preserves the source audit where one exists, but the application does not provide a versioned view of every earlier report. Some historical portfolios lack complete cost basis or boundary prices. Unknown bank counterparties remain open pending recorded evidence or user confirmation.

The import-owner script is retired. Typed upload routing owns the owner and account options and the shared submit coordinator reads an interrupted draft by ID before showing a retry. The remaining classic host scripts still coordinate some route handoffs and shell layout. Retire them once typed ownership has parity for connected cleanup, long-running batches, attachments, balance drafts, Investments and Payroll. Classic Budget and Account Detail category surfaces still need the shared Lucide display composition.
