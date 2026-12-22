# Dashboard reporting periods

## Widget audit

The historical Reporting period defaults to the current calendar month in Toronto. Presets include day, week, month, quarter and year. A custom period includes both endpoints. Financial owner scope applies to every applicable widget. Signed-in profile also controls saved layout, Action Centre preferences and Cash Outlook setup. Optional widgets retain their existing layout IDs.

| Widget | Before this revision | Effective period and control | Financial basis and source |
| --- | --- | --- | --- |
| Income & spending | Historical preset | Reporting period | Posted scoped amounts in `report.js`. Headline totals with net income. |
| Income & spending over time | Historical preset with implicit grouping | Reporting period and its own grouping control | Same posted totals grouped on the server by `reporting-trend.js`. Historical shape and coverage. |
| Spending mix | Historical preset | Reporting period | Posted category amounts in `report.js`. Composition by category. |
| Largest expenses | Historical preset | Reporting period | Posted ranked expenses with transaction links in `report.js`. Individual records behind the totals. |
| By person & account | Historical preset | Reporting period | Posted owner and account breakdown in `report.js`. Scope and attribution. |
| Follow the money | Historical preset | Reporting period | Recorded flow in `report.js`. Visual breakdown of eligible reporting activity. |
| Net worth | Latest value and fixed recent history | Latest recorded position with its own history period, default 1 month | Dated assets and liabilities in `backend/src/modules/accounts/overview.js` through `report.js`. |
| Cash Outlook | Independent forecast | Next 60 days by default with duration in Cash Forecast | Dated funding balance, posted activity, scheduled cash, estimates and optional scenarios in `funds-setup.js` and `cash-plan.js`. |
| Budget | Current month | Independent Budget Workspace month, default current | Actuals and spending allocations in `report.js`. Reconciled expected income in `budget-income.js`. |
| Spending pace and outlook | Current-month straight-line spending | Current Toronto month through today | Recorded spending and income plus a labelled daily-pace spending estimate in `report.js`. |
| Upcoming bills | Next 30 days | Next 30 days, up to eight agenda items | Shared Bills agenda in `dashboardHome`. Scheduled amounts and estimates. |
| Recent activity | Most recent eight | Latest eight scoped records, including pending where present | Ledger rows via `dashboardHome`. Each row carries its actual date and status. |
| Investments | Latest account balances and holding count | Current portfolio with its own recorded history period, default 3 months | Recorded included investment account balances via `dashboardHome` and investment-only history. |
| Savings | Latest goals | Current scoped goal progress | Recorded savings values from `dashboardHome`. |
| Action Centre | Current unresolved conditions | Current scope with independent snooze and state lifecycle | Source records and Bills evidence via `attention.js`. |
| Getting started | Current onboarding | Current scope and saved layout | React onboarding actions in `main.tsx`. |

The listed Dashboard server files live in `backend/src/modules/dashboard/` except the Forecast files, which live in `backend/src/modules/forecast/`. `server.js` validates dates and scope for `/api/dashboard`, `/api/dashboard/home` and `/api/dashboard/investment-history`. UI composition is in `frontend/src/features/dashboard/main.tsx`, with report parameters and profile isolation in `reporting/queries.ts`. Scope changes fetch separately keyed results. Choosing a historical period leaves the Budget month, forecast duration, active purchase scenario and upcoming Bills horizon intact.

## Trend grouping and coverage

Auto uses daily for 1–31 days, weekly for 32–90 days, monthly through one calendar year, quarterly through three calendar years and yearly after three years. Manual choices are bounded for usable density. Daily is available up to 90 days, weekly up to 420 days and monthly up to eight years. Weeks begin on Monday. Chart buckets intersect the selected reporting dates, and partial buckets keep their actual start and end dates. A bucket with eligible records that net to zero displays zero. A bucket without records has a gap, and a gap cannot establish that all activity was imported.

## Budget and Spending Pace

When posted charges leave a linked shared contribution unapplied, show its amount separately from Budget spending and progress. The period uses the contribution’s posting date for the unapplied disclosure and the explicitly linked bill month for allocation. Keep a configured track visible for zero usage and genuine net credits. [Financial rules](FINANCIAL_RULES.md#shared-household-contributions)

Planned and available with rollover are separate. Fixed, Flexible and Non-monthly retain the Budget Workspace’s grouping and allocations. Actual income and spending use posted activity through Toronto today. Actual net is actual income less actual spending. For a configured current month, expected income is actual income plus unmatched future scheduled or estimated payroll from the same Forecast setup. Planned surplus is expected income less the planned spending allocation. Missing setup, unresolved payroll or a historical month leaves expected income and planned surplus unavailable. This approach projects configured payroll and includes other income after it posts. A complete Budget Workspace income-plan engine and scheduled remaining expenses are needed for a schedule-aware monthly outlook.

Spending Pace divides recorded month-to-date spending by elapsed Toronto calendar days and multiplies by days in the current month. Its daily-pace estimate is sensitive to lump-sum and non-monthly spending. Cash Outlook remains the schedule-based cash projection for the selected funding account.

## Net worth and investments

Net Worth shows the latest scoped recorded position, total assets and total liabilities. History has a separate setting and discloses coverage changes, stale accounts and undated accounts. Keep the current headline visible as the history window changes.

The Net Worth history control can follow the Dashboard reporting period for a specific historical date range. Its account boundary remains independent. A historical period compares the preceding close with the selected close when both observations are supported. Account coverage and shared balance effects are reported separately from recorded change. The growth summary reports partial valuation or activity coverage alongside the affected measure and links to recorded source details.

Investments shows the latest included investment balances by account and the reported valuation dates. Account balances supply the portfolio total. Holdings supply the unrealized gain or loss for tracked positions when their recorded cost basis is complete. History uses recorded values, can cover fewer accounts than the current total and remains distinct from investment returns. Verified period performance requires dated flows and a supported return methodology.

## Updating a stale balance

Action Centre opens a scoped account-balance form with a blank amount and an explicit observation date. Saving a valid observation replaces the account’s verified anchor and refreshes recorded and projected cash. The reminder resolves from the source condition. Cancelling or a failed write leaves the reminder and forecast as they were. Snooze is a separate presentation action.

Spending Pace is optional in newly initialized layouts. Explicitly saved layouts preserve their existing visibility settings. The Net Worth, portfolio and grouping controls are compact and independent, and Budget shows its selected month once in the header.
