# Technical debt

- Migrate remaining legacy financial charts to ECharts when their pages are updated. Cash Outlook and the Dashboard already share the modular ECharts bundle. See [catalogue](COMPONENT_CATALOG.md).
- Consolidate SPA load wrappers and owner-scoped reload wiring through feature-level state during migration.
- Expand reconciliation coverage for imported pending-to-posted transitions, overlapping statements and late/partial matches before large backfills. Preserve manual review for ambiguous matches.
- Synthetic backup and recovery covers SQLite and its four sidecars. Verify the actual deployment’s complete private backup and recovery configuration before any large authorized household import.
- React owns both forecast surfaces. Retire the root mount and invalidation hooks after the remaining legacy route and write callers migrate. Keep compact/full parity coverage.
- Continue ECharts migration on other pages with hand-drawn charts. Add application-wide static analysis when more pages share the typed frontend and the architectural boundaries are stable.


| Boundary | Current limitation | Retirement or follow-up |
| --- | --- | --- |
| Backend migration | Root Express composition and shared CommonJS domains remain. The ledger page, ordering and CSV serialization are strict runtime TypeScript. | Type further route boundaries as their ownership and integration tests stabilize. |
| Static serving | Root `public/` still hosts the HTML, compatibility bridges, handwritten clients and generated React assets. | Move actual static assets after tracing legacy URLs, build output and the PWA cache. Retire each renderer after its last consumer migrates. |
| Budget partition | The Dashboard backend and legacy Budget Workspace both consume `public/budget-expense-sections.js`. | Move the single pure implementation to the shared boundary during the Budget migration. |
| Action Centre | The historical unusual-expense heuristic has no learned feedback across different transactions. Routine stale balances keep the existing 14-day criterion. | Revisit only if ordinary household use shows repeated low-value issues. Delivery to other surfaces and general notification history are deferred. |
| Deployment and assistive technology | Docker requires a reachable local engine. Automated Axe, keyboard and browser smoke checks provide partial accessibility evidence. | Verify container startup, VoiceOver or equivalent, and switch control when available. |

See the [Transactions and Imports boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries) for Transaction Sheet submission, separate Transfers and Shared spending workspaces, and remaining import wizard responsibilities. The ledger and staged review share direct Base UI choices. Staged drafts are still returned as snapshots, and exported ChatGPT cleanup and cross-feature owner/file routing retain classic adapters. The classic inline binding and transaction search remain for Accounts Detail. Fieldnotes was readable during a prior review. The latest Pages searches returned no result with limited content coverage, and no Spaces were visible. Synchronization remains pending.
