# Technical debt

- Migrate remaining legacy financial charts to ECharts when their pages are updated. Cash Outlook and the Dashboard already share the modular ECharts bundle. See [catalogue](COMPONENT_CATALOG.md).
- Consolidate SPA load wrappers and owner-scoped reload wiring through feature-level state during migration.
- Expand reconciliation coverage for imported pending-to-posted transitions, overlapping statements and late/partial matches before large backfills. Preserve manual review for ambiguous matches.
- Verify operational backup and restore in a fresh directory with documents and attachments before household history imports.
- Move the shared Cash Outlook DOM surface and amount editing into React when migrating Cash Forecast. The global profile selector already uses the shared React shell entry. Keep the current forecast engine and test compact/full parity.
- Continue ECharts migration on other pages with hand-drawn charts. Add application-wide static analysis when more pages share the typed frontend and the architectural boundaries are stable.


| Boundary | Current limitation | Retirement or follow-up |
| --- | --- | --- |
| Backend migration | Root Express composition and most CommonJS domains remain in `lib/`. Dashboard is the first domain in `backend/src/modules/`. | Move domains with their approved feature phases. Add the strict backend build with the first runtime TypeScript module. |
| Static serving | Root `public/` still hosts the legacy shell, handwritten clients and generated Dashboard assets. | Move actual static assets after tracing legacy URLs, build output and the PWA cache. Retire each renderer after its last consumer migrates. |
| Budget partition | The Dashboard backend and legacy Budget Workspace both consume `public/budget-expense-sections.js`. | Move the single pure implementation to the shared boundary during the Budget migration. |
| Action Centre | The historical unusual-expense heuristic has no learned feedback across different transactions. Routine stale balances keep the existing 14-day criterion. | Revisit only if ordinary household use shows repeated low-value issues. Delivery to other surfaces and general notification history are deferred. |
| Deployment and assistive technology | Docker requires a reachable local engine. Automated Axe, keyboard and browser smoke checks provide partial accessibility evidence. | Verify container startup, VoiceOver or equivalent, and switch control when available. |
