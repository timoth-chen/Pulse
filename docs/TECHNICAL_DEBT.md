# Technical debt

- Migrate remaining legacy financial charts to ECharts when their pages are updated. Cash Outlook and the Dashboard already share the modular ECharts bundle. See [catalogue](COMPONENT_CATALOG.md).
- Consolidate SPA load wrappers and owner-scoped reload wiring through feature-level state during migration.
- Expand reconciliation coverage for imported pending-to-posted transitions, overlapping statements and late/partial matches before large backfills. Preserve manual review for ambiguous matches.
- Synthetic backup and recovery covers SQLite and its four sidecars. Verify the actual deployment’s complete private backup and recovery configuration before any large authorized household import.
- React owns both forecast surfaces. Retire the root mount and invalidation hooks after the remaining legacy route and write callers migrate. Keep compact/full parity coverage.
- Continue ECharts migration on other pages with hand-drawn charts. Add application-wide static analysis when more pages share the typed frontend and the architectural boundaries are stable.


| Boundary | Current limitation | Retirement or follow-up |
| --- | --- | --- |
| Backend migration | Root Express composition and shared CommonJS domains remain. The read-only ledger page contract is the first strict runtime TypeScript module. | Type further route boundaries as their ownership and integration tests stabilize. |
| Static serving | Root `public/` still hosts the HTML, compatibility bridges, handwritten clients and generated React assets. | Move actual static assets after tracing legacy URLs, build output and the PWA cache. Retire each renderer after its last consumer migrates. |
| Budget partition | The Dashboard backend and legacy Budget Workspace both consume `public/budget-expense-sections.js`. | Move the single pure implementation to the shared boundary during the Budget migration. |
| Action Centre | The historical unusual-expense heuristic has no learned feedback across different transactions. Routine stale balances keep the existing 14-day criterion. | Revisit only if ordinary household use shows repeated low-value issues. Delivery to other surfaces and general notification history are deferred. |
| Deployment and assistive technology | Docker requires a reachable local engine. Automated Axe, keyboard and browser smoke checks provide partial accessibility evidence. | Verify container startup, VoiceOver or equivalent, and switch control when available. |

See the [Transactions and Imports boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries) for the classic facets, editors, rule controls and import wizard still requiring React ownership. Fieldnotes was readable locally, and the connected Pages search located no matching Wiki. Synchronization remains pending.
