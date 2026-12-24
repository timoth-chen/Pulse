# Pulse independent product acceptance

Review the [product issue register](PRODUCT_ISSUE_REGISTER.md), running release and accompanying synthetic archive using the [95/100 per-workspace framework](ROADMAP.md#independent-acceptance-framework). Leave the score and decision open until the independent review. Use an isolated fixture for edits and failures, and keep household records and personal screenshots outside the archive.

For each workspace, inspect light and dark views on desktop and mobile. Check visual hierarchy, financial readability, alignment, colour, reachable actions, keyboard focus, and visible feedback. Exercise the named action and inspect the resulting state. Where available, use the same view with an empty selection, a delayed read, and a rejected operation. Review the source and both owner views for money or classification changes. Record the release, route, theme, width, fixture and steps for each reproduced issue. Track preference or design suggestions separately from failures of a mandatory gate.

## Workspace checklist

| Workspace | Independently verify |
| --- | --- |
| Sign-in | Choose a synthetic profile, verify credential errors and keyboard focus recovery, and switch themes. |
| Dashboard | Check the reporting period and owner separately. Open an Action Centre item, customize a widget and confirm reflected financial changes with a synthetic write. |
| Cash Outlook and Cash Forecast | Inspect opening balance, money in, money out and closing balance. Open dense day evidence, switch owner, and verify a hypothetical purchase leaves recorded cash intact. |
| Bills | Distinguish estimated, confirmed, matched and overdue amounts. Change one occurrence and confirm the forecast includes it once. |
| Calendar | Inspect date and event chip bounds. Confirm a dated payment and create a synthetic planned transfer with the correct direction. |
| Transactions | Search, apply an account and date filter, sort, and load more pages. Verify the visible transaction anchor after Back, Forward, sidebar, Account Detail and closing a contextual view. Change owner or filters and verify the corresponding current list. Edit merchant, category, account and owner directly, including a rejected write and retry. Confirm keyboard access to the fully mounted table. |
| Transaction Detail | Copy the recorded statement, save tags, and review signed splits and the persistent reconciliation footer at 390 px. |
| Categories | Change family and subcategory colours. Verify inherited reset, readable glyphs and consistent identity across Ledger, Budget and Reports. |
| Rules | Preview the affected existing rows. Confirm the separate apply step and check source statement preservation. |
| Shared spending and Money owed | Check the difference between expenses, contributions, claims and reciprocal offsets, including both owners' totals. |
| Transfers | Verify account source and destination, planned versus posted states and owner-scoped visibility. |
| Receipts and attachments | Open the source from its transaction and verify valid links, unavailable source feedback and private scope. |
| Retail Orders | Verify order notes and line evidence attach to the original transaction and save through its Sheet. |
| Category Insight | Confirm the scope, date filters, gross spending, credits and evidence rows. |
| Merchant Insight | Confirm rename and filter semantics, chart labels and the original source text in evidence. |
| Group Insight | Reconcile the category rows and gross proportions with the selected group and owner. |
| Accounts and Net Worth | Reconcile recorded values, liabilities, scope and comparable coverage. Open a source record and review its observed balance date. |
| Account Detail | Open filters, verify activity and evidence tables, and correct a prior synthetic balance without changing the current balance or anchor. |
| Investment Account Detail | Inspect position and valuation provenance, cash and history, and verify read-only imported evidence. |
| Loan Detail | Check principal, payment schedule, linked asset and explicit treatment of unknown or zero APR. |
| Budget | Edit a plan amount and shared percentage. Exercise cancellation and retry. Reconcile planned, held and actual amounts by owner, including credits and zero-use tracks. |
| Cash Flow | Verify signed totals and income and spending proportions. Open scoped evidence for a selected period. |
| Reports | Save a profile scoping preference, change reporting periods, and open filtered evidence, CSV export and protected document review. Verify an unreadable synthetic response displays Retry and restores the report without a page-level crash. |
| Investments | Verify portfolio totals, allocation grouping, and owner-scoped account visibility. Expand holdings and operate quote confirmation on a synthetic stand-in. |
| Payroll | Verify a recorded statement, a matched deposit and year and employer controls. Exercise manual entry and Upload Pay Stub handoffs. |
| Imports | Inspect file, owner and destination mapping. Recover from an invalid preview and confirm staging, duplicate protection and explicit approval before posting. Compare both records for a changed authorization and overlapped identical purchases. Verify a cancelled decision leaves the source and ledger intact, a confirmed replacement settles the original once, and a separate purchase remains independently recorded. |
| Debt Payoff | Compare an earlier or larger payment and confirm that only applying the proposal writes a plan change. |
| Savings Goals | Exercise an allocation and withdrawal, and confirm they do not post spending. A confirmed synthetic purchase posts one expense. |
| Financial Calculators | Check inputs, rounding, source dates and empty states across salary, tax, pension and registered contribution scenarios. |
| Savings Forecast | Save a hypothetical scenario and verify that recorded balances and ledger totals stay separate. |
| Settings | Verify profile and layout persistence, theme, credentials, required verification states and keyboard focus. |

## External verification

- **Native Safari.** Native Safari verified synthetic profile selection, an owner change, opening and dismissing an anchored ledger editor, and daily cash balance evidence on desktop and at 390 px. The automated native picker kept Upload disabled for the synthetic CSV, including in an unfiltered HTML file input. Manually choose a synthetic bank CSV on an isolated fixture, verify the preview and explicitly approve, then confirm a single matching scoped ledger row. For SafariDriver coverage, enable Allow Remote Automation.
- **VoiceOver.** Safari’s native accessibility tree was available. VoiceOver activation and spoken output could not be confirmed. With the isolated fixture, enable VoiceOver and check landmarks, table navigation and the fully mounted option, dynamic balances, modal focus, rejected edits and status announcements.
- **Installed PWA.** Verify a previous installed cache upgrades to the latest release and that direct links and app launch use the same stylesheet. Chrome installed and launched a standalone app from the synthetic fixture in a temporary profile. The previous-version cache upgrade passed separately. Repeat installation and launch on the owner’s target devices.
- **Cardog.** The existing adapter returned a recent CAD quote with the required sample count for a public model prefix. Compare an approved household vehicle separately if needed.
- **Connected AI.** The connected cleanup adapter returned and validated a proposal for one fabricated row. Use a synthetic import to verify consent, review, explicit approval and unavailable-service recovery. Keep original household rows out of live verification.
- **Private provider connections.** IBKR Flex needs a dedicated test connection or independently authorized provider data. Existing scheduled or manual connections can import and persist financial records. Use a separate test connection and replay the reviewed source against a synthetic account.

Record a per-workspace score only after running the independent checks. Verify financial correctness, owner isolation, data integrity, important accessibility and critical workflow gates separately before acceptance.
