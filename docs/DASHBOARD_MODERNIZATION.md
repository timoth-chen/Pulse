# Dashboard modernization

The [December 9 regression review](DASHBOARD_ACCEPTANCE.md#dashboard-regressions-and-phase-4-workflow-review--dec-9-2026) records Cash Outlook recovery, independently calculated shared contribution cases, and the progress track verification. The [financial rules](FINANCIAL_RULES.md#shared-household-contributions) define the required contribution link and distinguish ordinary expense credits.

Branch `codex/dashboard-modernization` starts from local `39247a0` and carries forward the existing uncommitted Cash Outlook work. The reference brief was supplied with the Phase 1 request. Use [progress](PROGRESS.md) to reach the project standards. The current reporting rules and Phase 4 review build on this Phase 1 report. [Dashboard reporting standard](DASHBOARD_REPORTING.md) · [Acceptance evidence](DASHBOARD_ACCEPTANCE.md)

## Checklist

| Requirement | Status | Verification |
| --- | --- | --- |
| Local context, standards, prior Cash Outlook and baseline | VERIFIED | 421 baseline tests passed. Desktop and mobile baseline screenshots captured from synthetic SQLite data. |
| React, strict TypeScript, Vite, library-first controls and incremental Express integration | VERIFIED | The production build and migrated-scope checks pass. The existing shell opens the new Dashboard and legacy pages in Chrome. |
| Calendar shortcut, historical presets, custom date ranges and owner selection | VERIFIED | Keyboard and touch date controls, prior/next period, month-end boundaries and household versus owner figures checked. Dates produced zero forecast requests. |
| Income & Spending, Net Worth, Budget and Needs Attention | VERIFIED | October totals and Accounts net worth matched expected results. Verified Net Worth chart and history table, budget rows, and stale-balance warnings. |
| Spending Pace, Income & Spending Over Time, Spending Mix and optional reporting widgets | VERIFIED | Exercised responsive ECharts renders, signed series, category drill-down, Sankey, largest expenses and owner/account breakdown. |
| Upcoming Bills, Recent Activity, Investments and Savings | VERIFIED | Verified bounded household response, destination navigation, native progress and the savings-spend dialog. |
| Cash Outlook | VERIFIED | 60-day default, 30/90/180-day forecasts, cheque and two card purchases, keyboard chart exploration, edit/remove/reset and identical figures in the dedicated forecast. The existing suite covers statement dates and future-only minima. |
| Customization and persisted preferences | VERIFIED | Verified explicit moves and keyboard drag, visibility, width and compact controls. Existing custom order is preserved and the sidebar is saved independently. |
| Empty, loading, error, warning, responsive and theme coverage | VERIFIED | Chrome workflow checked 1440/1024/768/390px in both themes, separate touch context, retry after a synthetic failure, and empty-state sample loading. Dashboard-scoped axe reported zero violations at desktop and mobile sizes. |
| Backend and cleanup | VERIFIED | Reporting contracts and finance modules retained. Bounded household response removes full transaction and loan reads from the widget path. Obsolete Dashboard renderers and selectors removed. |
| Data protection and legacy regression | VERIFIED | No real database used. Accounts, Transactions, Reports, Budget, Investments, Bills, Savings, Settings, Calendar and Cash Forecast opened in synthetic Chrome smoke tests. |
| Quality, dependency checks and independent review | VERIFIED | 422/422 tests, Biome, strict TypeScript, Vite build, `git diff --check`, zero npm audit findings and one independent static review completed. |
| Permanent project standards | VERIFIED | Architecture, decisions, catalogue, design, interaction, financial rules, testing, roadmap and debt docs updated. |
| Shared LLM Wiki update | BLOCKED | No matching Page or Space was available through the connected account and no local Wiki path was found. |
| Local Docker build | BLOCKED | Docker CLI is installed. The local daemon socket was unavailable. The native Vite/Express startup path was verified. |

## Architecture and implementation

Before this phase, classic scripts generated Dashboard widgets and SVG charts and moved the result through DOM wrappers. The Dashboard now uses a React feature under `frontend/src/features/dashboard/`, typed API responses, TanStack Query, scoped Tailwind tokens, Inter and Lucide. shadcn/ui patterns on Base UI provide buttons, popovers and dialogs. dnd-kit supports custom ordering. Existing Express authentication, routes, account views and SQLite remain in use.

Income & Spending and Net Worth lead the default layout. Cash Outlook spans the grid to give its chart and purchase controls room. Spending Pace also spans the default desktop grid so recorded spending, budget and projected values have the same scale and enough width. Saved layouts can adjust this width. Chart options, labels and disclosures share the Dashboard typography and colours. Financial details remain available as text and tables.

Dashboard bars, line and donut plots and the optional flow chart now use ECharts and share the built ECharts runtime with Cash Forecast. Custom SVG reporting plots, chart redraw code, late DOM widget reordering, and redundant date controls were removed. The existing shared Cash Outlook form and saved setup editor remain behind a compatibility bridge. They keep one scenario session and one forecast calculation engine across both pages.

## Financial and performance evidence

- The October household fixture matched the original Dashboard at **$5,800.00 income**, **$2,665.59 spending**, **$3,134.41 net cash flow** and **54% savings rate**. Net Worth matched Accounts before synthetic balance edits.
- Reporting now shifts months from their canonical start to protect month-end navigation. Current spending pace uses the current month’s budget even while viewing history and keeps future-dated ledger entries outside recorded month-to-date. Cash Outlook continues to project from its own dates.
- Household widget reads fell from **five requests and 18,396 bytes to one request and 2,162 bytes** on the same sample fixture. The ECharts runtime is about **209 kB gzip**, compared with about **240 kB gzip** for the old locally served common bundle. The React Dashboard has additional frontend weight, about **139 kB gzip** for its entry and initial shared JS/CSS before the chart runtime. The layout editor adds about **19 kB gzip** when opened. These are fixture response and build sizes, not end-user latency results.

## Evidence and resume

- Commands: `npm test`, `npm run check:dashboard`, `npm run build`, `npm run test:dashboard:browser`, `npm audit` and `git diff --check`.
- Screenshots: `outputs/dashboard-modernization/before-desktop.png`, `before-mobile.png`, `after-desktop.png`, `after-mobile.png`, `after-mobile-top.png` and `after-cash-outlook.png`. Outputs are local and ignored by Git.
- Primary changes: `frontend/src/features/dashboard/`, `frontend/src/components/ui/`, `public/dashboard-shell.js`, `backend/src/modules/dashboard/report.js` and `server.js`. Shell, preferences and forecast integration: `public/app.js`, `index.html`, `owner-scope.js`, `header-page-controls.js`, `personal-layout.js`, `layout-model.js`, `layout-drag.js`, `funds-quick.js`, `funds-plan.js`, `funds-chart.js`, `cash-calendar.js`, `styles.css`, `pulse-design.css` and `sw.js`. Build and verification: `vite.config.mts`, `tsconfig.json`, `biome.json`, package files, Docker files, `tests/dashboard.test.js`, `tests/layout.test.js`, `tests/funds-chart-ui.test.js` and `scripts/dashboard-browser.mjs`.
- Resume by running the commands above on the development branch. Keep the original Cash Outlook work and rerun compact/full parity for any changes to forecast controls or account scope.
- Next phase: migrate the dedicated Cash Forecast and Bills screens, including their shared Cash Outlook form and currency controls. Use the Dashboard catalogue and retain the existing finance engines. Connect the shared Wiki when its destination is available and rerun the container check when the daemon is available.


## Acceptance status

The [Dashboard acceptance review](DASHBOARD_ACCEPTANCE.md) adds the requested viewport matrix and interactive evidence. It records an owner-transition defect and a control sizing inconsistency. The [acceptance gate](ROADMAP.md#dashboard-acceptance-gate) requires an explicit owner decision before any related page migration.

## Final refinement checkpoint

The React entry points now use `frontend/src/app/`, `frontend/src/components/ui/` and `frontend/src/features/dashboard/`. The primary Dashboard actions and reporting controls use shared header slots. The profile menu is available throughout the app. Natural grid stretching aligns cards in the same row while saved layouts continue to control order, visibility, detail and width.

The independent cash review corrected the verified balance cutoff, write-triggered refresh, payroll amount reconciliation, partial bill reconciliation, signed credit and statement rollover behavior. See the [financial rules](FINANCIAL_RULES.md), [acceptance findings](DASHBOARD_ACCEPTANCE.md) and [progress](PROGRESS.md). The classic Cash Forecast renderer remains shared and a separate authorized migration is required to retire it.

## Final acceptance pass

Current React code lives under `frontend/src/` and Dashboard reporting under `backend/src/modules/dashboard/`. See the [final acceptance findings](DASHBOARD_ACCEPTANCE.md#final-acceptance-evidence--dec-8-2026) for the Action Centre, Budget, typography and updated scope of verification.

## Design acceptance refinement

See the [latest acceptance findings](DASHBOARD_ACCEPTANCE.md#design-acceptance-refinement--dec-8-2026) for the restored direct profile controls, shared financial list treatment, Budget Workspace summaries, coverage refinements and stress verification. The user acceptance gate remains open.
