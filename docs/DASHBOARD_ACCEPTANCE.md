# Dashboard acceptance review

This is a historical checkpoint record. Archive names below identify the original synthetic runs. Current release evidence and verification procedures are listed in [final household acceptance](FINAL_ACCEPTANCE.md) and [testing standards](TESTING_STANDARDS.md).

## December 21 runtime and daily cash review

The Cash Outlook preview and full Cash Forecast daily detail use one breakdown composition. The same synthetic cases ran in Chrome, Firefox and Playwright WebKit, with ten kinds of day across both themes and desktop and mobile. The cases include no movements, income, spending, mixed and dense days, a long credit card label, estimates, transfers and closing-balance risk. Browser assertions reconcile opening, signed flows, net change and closing against the forecast and check label and amount bounds. The review includes matching captures of the prior and current presentation.

The integrated Chrome stress sweep covered 30 workspaces and deep links at all seven widths in both themes. The focused Firefox and WebKit runs covered Dashboard, Accounts, Transactions, Budget, Investments, Payroll and Imports. Customized Dashboard, rejected transaction writes and retry, signed splits through 15 parts, scoped uploads and statement approvals have separate synthetic workflow evidence. The configured Dashboard and sidebar preferences also passed a same-input comparison against the prior model.

At 2,000 loaded rows the final integrated ledger mounted 37 rows and had no observed long tasks in three Chrome traces. The p95 frame intervals were 16.7–16.8 ms. The same-date baseline and integrated samples measured cold Transactions navigation at 202.9 and 203.3 ms, and median warm navigation at 80.8 and 81.6 ms. The 14-account portfolio sent no repeated portfolio request on warm navigation. The single integrated Investment sample took longer to show the cold history chart. Use the raw samples when evaluating further changes.

The [remaining runtime inventory](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage) records live compatibility consumers. Native Safari, assistive technology, live provider tests and independent owner acceptance are separate from this review.

## December 16 Budget Workspace

The Budget review ZIP (`Pulse-Budget-Workspace.zip`) covers the planned-month picker, year history, shared category icons and the mobile allocation form. The synthetic allocation changed Avery’s Groceries plan from $560.00 to $600.55. Household planned expenses increased by $40.55 and Morgan’s totals matched their baseline. A negative amount was rejected before the valid write. The amount retained its value when navigating away from the month and back. The year table rendered all 12 months. Chrome, Firefox and Playwright WebKit completed the guarded Bills, Calendar, Accounts and Budget replay at seven widths in both themes. The clean checkpoint passed 485 Node tests, and the working tree passed 488 including the three pre-existing Budget and Payroll tests. The production build, strict TypeScript, Biome, Docker health, served Budget model and synthetic backup recovery were verified.

The Budget row renderer and specialized dialogs are listed in the [compatibility inventory](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage). Independent acceptance, connected AI and native assistive checks remain open. The final Chrome ledger sample measured 114 ms for category selector paint and 110 ms for visible edit feedback on the 3,900-record fixture. Earlier baseline samples and the full timings are in the Phase 4 package.

## December 15 Accounts and Account Detail

The Accounts review ZIP (`Pulse-Accounts-and-Activity.zip`) shows the React account groups, balance chart, scoped Account Detail filters and shared transaction editor. The synthetic browser changed overview visibility and restored it. A two-action category edit persisted through the Account Detail activity refresh. A search left one row and recalculated its posted activity. Opening that transaction returned to the same account after closing the Sheet. The Account Detail table kept the amount and row action reachable at all seven widths in both themes. Missing investment evidence and its residual remained visible.

Group breakdown, allocation charts and specialized account editors retain their existing financial adapters. Independent acceptance remains open.

## December 15 Calendar and shared scheduling

Calendar and Bills use one React transfer editor. Calendar also opens the shared amount and payment forms directly from a dated occurrence. On the synthetic fixture, changing the bill from $191.24 to $198.76 in Calendar changed the Cash Outlook event to $198.76. Confirming payment moved the bill to its completed history and removed the future estimate. The prior $18.35 occurrence stayed in the opening estimate until matched. The common editor created and cancelled a $35.25 one-time transfer. A $26.50 undated transfer stayed outside the personal forecast. Scheduling it monthly from the 390 px editor produced two $26.50 forecast entries. Calendar rendered at all seven widths in both themes. The remaining shared chrome and iCalendar export use the shell adapter.

The Calendar review ZIP (`Pulse-Calendar-and-Scheduling.zip`) contains those interactions and the viewport evidence. Independent acceptance and wider recurrence and keyboard replay remain open.

## December 15 Bills actions and typed workflow hosts

This checkpoint continues from `6911f97`. The synthetic review ZIP (`Pulse-Phase-4-Bills-and-Workflow-Hosts.zip`) contains both badge treatments inside the ledger, Bills and Calendar interactions, the browser width matrices, and the measurement inputs and results. Independent scores remain open.

- The selected tinted treatment keeps the saved hue, improves category recognition in repeated rows and retains readable foregrounds. Contrast across five representative identities was 5.96:1–7.75:1 for the selected tint and 5.88:1–8.41:1 for the filled comparison. The synthetic cases include historical category IDs, a legacy parking symbol, a retired Lucide identifier, and saved icon and colour overrides. The shared registry resolved matching Transactions and Budget identities.
- Bills separates overdue obligations, past confirmations, statement reviews and future dates. A manual $18.35 confirmation moved immediately into Completed payments, removed the Dashboard reminder and reduced the Action Centre count by one. Calendar retained the awaiting-bank-match status. Cash Outlook kept a $18.35 opening estimate until posted evidence. A $125 posted credit settled the synthetic card payment and exposed its transaction from Completed payments. The dated $191.24 amount and the signed split and partial-allocation fixture also reconciled.
- TypeScript now owns ledger mounting, filter binding, pagination, selection and edit reconciliation. The typed Transaction Sheet owns the selected record lifecycle, split state, relationship actions and attachment composition. The React Imports host owns file feedback, wizard actions, approval and recovery. See the [remaining source and CSS inventory](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage).
- The working tree passed 488 Node tests. The 485 at `6911f97` exclude three pre-existing working-tree Budget and Payroll regressions. Chrome passed the everyday and stress workflows at seven widths in both themes. Firefox and Playwright WebKit passed the full ledger and import workflow. The production build, strict TypeScript, Biome, import tools, local Docker health and synthetic backup recovery passed.
- In the 3,900-record Chrome fixture, `6911f97` measured 122 ms from the category-open key to paint and 117 ms from choice to visible category. Candidate measurements were 114–128 ms and 114–126 ms respectively. The browser run includes a frame after the visible element is detected. Playwright's end-to-end observations were higher and varied with load. The roughly 100 ms target remains open.
- The remaining classic route and destination bridges are listed in the inventory. Native Safari, VoiceOver, connected AI and independent 95/100 acceptance remain open for this checkpoint.

## December 15 category identity and workflow review

The candidate continues from `ed87f36` on `codex/dashboard-modernization`. The synthetic review package is `outputs/Pulse-Phase-4-Expressive-Workflow-Review.zip`. It includes the same-input comparison, workspace evidence, source inventory, measurements, and remaining exit criteria. The independent review remains open.

The category comparison measured 6.79:1 through 9.02:1 contrast for five identities in both themes. Chromium, Firefox and WebKit verified the shared identity and ledger geometry. The fixture exercised a legacy parking glyph, an unavailable Lucide identifier and a saved colour. Chrome verified the Categories handoff and the effect of a confirmed parent move. Guarded browser workflows exercised dated amount changes and bill confirmation, signed mobile allocations, scoped transaction edits and rollback, and staged and committed imports beyond row 500.

The [architecture](ARCHITECTURE.md#transactions-and-imports-boundaries) identifies typed ownership and the classic request and host boundaries. The [retirement inventory](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage) tracks the remaining controllers and CSS. Calendar, Accounts and Budget Workspace migration follow the Phase 4 implementation gate.

## December 14 financial attribution and colour review

The colour and attribution review ZIP (`Pulse-Phase-4-Colour-and-Attribution-Review.zip`) includes synthetic browser evidence, a sanitized valuation investigation, independent arithmetic, test output, before-and-after measurements, a component inventory and per-workspace gate status. The development branch continues from `a26713d` and preserves unrelated Budget and Payroll edits.

In a read-only copy of the household database, the latest rolling month matched the screenshot’s savings and investment income. The current records did not reproduce the full historical breakdown. Cached verified pricing supported two of six comparable investment accounts. The other four need evidence for corporate actions, securities transfers, option expiry, return of capital or unmatched sale quantities and opening basis. Accounts shows dates and securities when the source supplies them. The remaining reconciliation residual stays visible. No household database, statement, account identifiers or private screenshots are in the package.

Transactions uses distinct Healthcare, Credit Card Payment and Parking & Tolls pills. Positive merchant refunds retain their expense category and the transaction row identifies the refund. Card payments remain neutral. The Net Worth breakdown gives each financial concept a separate identity and gives incomplete coverage a text label. Bills uses priority by default, and due-date order remains available. The Dashboard and Calendar read the same urgency state, while the forecast continues to consume the unsettled amount.

Chromium, Firefox and WebKit passed the targeted financial and colour workflows. The Dashboard passed 56 everyday, stress and customized viewport checks across seven widths and both themes. The ledger checked category and amount colour, clipping, wrapping and Axe in both themes. The 611-row staged-import and upload-history workflow passed. Signed splits from two through fifteen parts passed, and the split breakdown now sits above Notes and Tags in the Sheet. The local production build, 486 Node tests, TypeScript, Biome, Docker startup and health check, synthetic backup restoration and host import tools passed.

The final 3,900-row Chromium run recorded 23–34 ms for the first-page API responses. Category open, search and visible choice feedback took 161, 136 and 234 ms. A separate candidate run measured 236, 126 and 232 ms, and the prior phase recorded 171, 139 and 156 ms. The high-volume feedback target remains open. See [Technical debt](TECHNICAL_DEBT.md#phase-4-remaining-migration-and-accounting-coverage) for classic Transactions, Imports and Calendar responsibility still in use. VoiceOver, connected AI, remaining investment evidence and the independent 95/100 gate remain open. The connected account exposed no Wiki.

## December 13 defect-closure investigation

Verification now requires private synthetic SQLite fixtures and checks synthetic identities before server startup. The separate read-only household investigation used a private SQLite and WAL copy verified against source hashes. Its temporary copy was removed after analysis. Household records and preferences were excluded from browser fixtures and the review package.

The current personal view and its standard reporting windows did not reproduce the historical figures quoted in the defect brief. Both the reporting month and rolling month contained posted expense debits and credits with net expenses. This does not establish the causes of the older reported expense credit.

Five balance-only investment accounts had different opening and closing values but lacked signed activity and verified historical positions. Four had carried or unchanged recorded balances without investment evidence. Two had confirmed CAD trade history and saved symbol mappings. The saved reconstructions stopped before the report date, but suitable cached prices supported part of the previously missing unrealized change. Two statement-based accounts first appeared in the rolling window. Their new positions had closing value and cost basis, while opening basis and signed trades were absent. The new account balances remain coverage changes. Detailed evidence checks and account links are available in Accounts.

Recorded wealth change includes supported transfers across the comparable account set and changes in coverage. A residual remains after those movements, ledger activity and the supported investment results. The remaining difference cannot be allocated to market losses, spending or another source from the evidence available. The dashboard shows that residual with the verified growth contributions.

### Current review package

The defect-closure review ZIP (`Pulse-Phase-4-Defect-Closure-Review.zip`) contains the earlier synthetic baseline, current screenshots and accessibility evidence, exact financial examples, test logs, bundle measurements, controller ownership and per-workspace review notes.

| Workspace | Current checked evidence | Review still open |
| --- | --- | --- |
| Dashboard and Settings | Browser-rendered two-card personal Dashboard with loaded chart, independent scope preferences and revised growth summary. Native Safari reached the Dashboard and the bill amount editor. | Independent visual assessment and VoiceOver speech. |
| Cash Outlook | Single-occurrence edit changed cash by the exact charge difference. Calendar confirmation released that occurrence in the projection. A $100 linked obligation with $25 in posted payments contributed $75 to the forecast. | Additional ambiguous matching and interaction measurements. |
| Bills and Calendar | Confirmed and estimated amounts, single and series edits, direct payment confirmation, linked and cancelled e-transfers, matched scopes and distinct category treatment. Safari showed the saved $155.34 bill in Calendar. | Broader historical statement and transfer replay. |
| Transactions | Wrapped merchant and account text, including an unbroken account label, inside real ledger cells at seven widths in both themes. Signed split workflows from two through fifteen parts, including mixed signs and distinct categories. | High-volume feedback target and the remaining detail and route bridges. |
| Money owed | Linked posted allocations, date-scoped claims, reciprocal offsets and reversal, transfer plans and separate actual cash. | Further assistive-technology and cross-account replay. |
| Net Worth | Synthetic $1,480 opening position plus $810 of independently expected changes reconciled to $2,290. The separate $25 shared receivable produced a $2,315 adjusted position. Account-level evidence and explicit missing coverage remain accessible. | The older household screenshot cannot be reproduced from the present records and standard windows. |
| Imports | Scoped file inspection and stage transitions, duplicate decisions, staged edits, explicit commit, retry and recovery, and a 611-row browser review. | Live connected AI with approved synthetic credentials, additional historical source coverage and classic wizard handoffs. |

There were 484 passing Node regressions, a clean Biome and TypeScript check, a production build, a network-isolated Docker smoke test, and an independently readable synthetic backup restore. Chromium, Firefox and WebKit exercised the new workflows. The native Safari check used the macOS accessibility tree. VoiceOver speech and connected AI were outside the verified cases. The connected Pages account returned no Spaces for the shared Wiki.

In the 3,900-row local fixture, elapsed time for category search fell from 388 ms to 139 ms and visible post-choice feedback fell from 432 ms to 156 ms. Backend first-page reads were 26–35 ms. The revised interaction still exceeds 100 ms in this measured workload. The branch stays open for the independent 95/100 gate, the remaining controller handoffs, actual assistive-technology verification and remaining financial cases.

## Phase 4 closure candidate · Dec 13, 2026

This candidate continues from `b7a6102` on `codex/dashboard-modernization`. The review package (`Pulse-Phase-4-Final-Closure-Review.zip`) includes the original synthetic baseline, current browser captures, test transcripts, weighted assessments and reproduction commands.

### Financial and functional evidence

| Workspace | Verified evidence | Open review items |
| --- | --- | --- |
| Dashboard and Settings | Keyboard and pointer layout changes, independent profiles, two-card and detailed configurations, owner-scoped refresh and both themes at seven widths. Native Safari loaded the Dashboard and Categories. | Independent visual acceptance and VoiceOver. |
| Cash Outlook | Compact and full projection parity, zero-buffer states, $1,200 recorded cash preserved through signed reconciliation and the projected close falls from $2,250 to $1,200. The opposite participant reserves a known outgoing bill until its settlement. | Additional real-world manual matching evidence and independent approval. |
| Bills | Dated early, late, partial and advance settlement oracles, scoped funding, a two-process dispute over one occurrence and linked no-cash adjustment history. | Longer schedule revisions and broader manual-statement replay. |
| Transactions | Anchored category, account, owner and merchant edits, failed-write rollback, verified $178.06 Chexy example and mixed-sign splits at two, three, four, five, ten and fifteen parts. | Classic path and attachment handoffs remain. |
| Money owed | Outside expense, waiver, read isolation, a mutually confirmed $6 offset, independently verified recurring offset and a two-creditor reversal. | Additional dated history and cross-account reversal browser workflows. |
| Net Worth | Recorded versus adjusted history, equivalent-side household elimination, comparable account coverage, refunds and fees, gain and loss on sales, valuation gaps, asset revaluation, signed reconciling residuals and UI date/account filters. | Source histories without activity, basis or verified valuations remain incomplete. Older point-in-time versions depend on retained records. |
| Imports | Staged edits across 611 rows, ordinary retry and lost acknowledgement after an atomic commit, duplicate review and protected-field rejection. | Some classic cleanup and destination handoffs remain. Connected AI and a comprehensive overlapping-statement backfill are still open. |

### Valuation investigation

The currently accessible data was examined read-only. The reported positive expenses-and-fees figure could not be reproduced in the current personal view. Its current charge rows produced a negative net contribution. Independent tests verify a positive net credit when credits outweigh fees and charges. The UI labels that state as net expense credits. The unavailable unrealized result was reproduced. Some accounts lack complete activity records and confirmed opening evidence. Existing reconstructions on other accounts were outdated and ended before the selected closing date. The review fixtures include a verified sale and an absent-boundary case with a visible residual.

### Review status

All 477 Node regressions passed. Chromium completed the everyday and stress matrices at seven widths in both themes. Playwright Firefox and WebKit completed the Transactions and Imports workflows and Dashboard smoke checks. The production build, strict TypeScript, Biome, Docker startup and synthetic recovery passed. The review package has timings and static bundle sizes. The ordinary workflow met the approximate 100 ms feedback target in the captured run. The high-volume workflow exceeded that target.

The tested financial, owner-scope and storage checks passed. Independent scoring and comprehensive mandatory gate approval remain open. The review data is synthetic. The four screenshot descriptions were available in the specification, and the prior synthetic ZIP supplied the visual baseline images. The connected Pages account returned no Spaces or matching LLM Wiki or Fieldnotes page. Repository standards are current and Wiki synchronization remains pending.

## Phase 4 signed reconciliation and final UI review · Dec 12, 2026

The review uses isolated synthetic databases on temporary ports. The original branch checkpoint `5408954` is an ancestor of the current work. The active Budget and Payroll changes remained in the working tree. The review package is `outputs/Pulse-Phase-4-Final-Modernization-Review.zip`.

### Verified results

- All 468 Node regressions passed. The typed frontend and backend build, import tool checks, SQLite backup and restore and isolated Docker health check passed.
- The main Transactions and Imports workflows passed on Chromium, Firefox and Playwright WebKit. Chromium ran everyday and stress fixtures. Each matrix covered 390, 430, 768, 1024, 1280, 1440 and 1920 px in light and dark mode. The Dashboard suite covered both fixtures, custom layouts, mutation refresh, Action Centre lifecycle and owner scope.
- The signed browser fixture recorded one +$700 receipt with +$1,000 rent, +$50 internet, −$300 travel and −$50 dining. Cash Outlook showed $1,200 recorded cash before and after settlement. The closing forecast fell from $2,250 to $1,200 when the settled dated inflows were removed. Both bills were paid early. The stale split revision returned 409. The explicitly verified counterpart stayed in its own account and did not apply the claims a second time.
- Money owed exposed the settlement source, preserved both obligations and recorded a $4 waiver against a $10 manually documented expense share. A reciprocal $6 offset required the second creditor to confirm and cleared both obligations with no cash movement. The scoped view withheld the other account’s identifier and name in its transfer details. The synthetic Rebekah dashboard showed two recommended cards and saved a separate default account filter. The same recorded account valuations feed both Net Worth surfaces.
- Independent average-cost oracles reconcile appreciated and depreciated sales, a separate dividend, cash currency translation and an account-boundary transfer. Missing holding valuation evidence remains visible as an unexplained residual. The browser cleanup exchange rejected a protected amount edit, loaded a locally generated reply, applied the approved merchant and category and preserved the original amount and draft status.
- The isolated TanStack comparison used 3,900 synthetic rows. The native table used 11,596 fewer gzipped bytes in the static ledger closure. Its first render and loaded selection were faster in the paired runs. TanStack showed the tested optimistic edit 28 ms sooner. Retained the native table and documented the measured tradeoffs.

### Provisional workspace assessments

Scores below are a self-assessment using the [revised weights](ROADMAP.md#independent-acceptance-framework). The Git branch and evidence remain pending independent approval. An unverified gate does not become a pass when a score is high enough.

| Workspace | Score | Evidence and remaining gap |
| --- | ---: | --- |
| Dashboard and settings | 95 | Both fixture matrices, custom layouts and visible financial refresh pass. Native Safari and assistive technology still require direct verification. |
| Cash Outlook | 95 | Reconciliation and full/compact forecast fixtures pass. Older manual and linked credits have limited combined-workflow evidence. |
| Bills | 93 | Early, late, partial and advance amounts have independent examples. The new shared occurrence histories need deeper long-range and concurrency replay. |
| Transactions | 93 | Ledger, Sheet, splits and staged activity pass cross-browser workflows. Remaining classic routing and external transfer identification narrow the acceptance evidence. |
| Money owed | 92 | Outside expense, waiver, selected-scope source, paired settlement and a confirmed zero-cash reciprocal offset pass. Broader credit history and reversal evidence remain open. |
| Net Worth | 91 | Independent expected gains, losses, missing valuations, cash FX and boundary transfers pass. Shared receivable/payable inclusion and unsupported investment cases remain incomplete. |
| Imports | 91 | Staged edits, recovery, duplicates, 611 rows and the locally generated cleanup reply pass. Destination and commit coordination retain classic adapters, and a live connected cleanup request is unverified. |

The report does not clear the Phase 4 gates for comprehensive security coverage, all accounting edge cases or remaining controller retirement. The tested financial, integrity and owner-scope cases passed. The connected account returned no Spaces or matching Fieldnotes/LLM Wiki Page. Canonical standards remain in the repository. No production restart, live import, household financial mutation, deployment, merge or Phase 5 migration accompanied this review.

## Phase 4 component and workflow review · Dec 10, 2026

Synthetic evidence is packaged as `outputs/Pulse-Phase-4-Component-Overhaul-Review.zip`. The acceptance framework still applies separately to each workspace. The scores in earlier sections describe earlier checkpoints.

| Workspace | Evidence in this review | Independent assessment |
| --- | --- | --- |
| Dashboard | Seven widths and both themes in everyday and stress households. Custom layout, Action Centre, zero-usage tracks and an unapplied shared contribution are covered. | Awaiting owner review |
| Cash Forecast | Stable disclosures, native date formatting, explicit zero-buffer outcomes, negative-zero formatting and compact/full parity with identical inputs. | Awaiting owner review |
| Bills | Existing search, recurrence, reconciliation and forecast coordination remain covered by the Phase 2–3 matrix. | Awaiting owner review |
| Transactions | Direct selectors, rejected-write rollback and retry, scoped writes, account identities, saved views, rule preview, Sheet, Chexy and receipts. A separate high-volume run measures editing in a 3,900-row ledger. | Awaiting owner review |
| Imports | Mapping, duplicate resolution, protected rows, stage edits beyond row 500, manual cleanup proposals, commit retry, source identity and no premature ledger changes. | Awaiting owner review |

Phase 4 remains open while classic cross-feature upload routing, exported cleanup handling, remaining transfer workspace controllers and transaction detail submission still have live consumers. See [architecture boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries) and the [component catalogue](COMPONENT_CATALOG.md#phase-4-component-compliance). Native Safari returned a remote-automation requirement. VoiceOver and a live connected AI batch remain pending. This review does not use actual household transactions, credentials or source files. The user's previously reported contribution was left for an authorized household review.


## Dashboard regressions and Phase 4 workflow review · Dec 9, 2026

The regression review starts from `d8cba7d`, a descendant of `5408954`. The shared Cash Forecast setup could reject from its independent load into the main Dashboard handler, which replaced the whole Dashboard. A projection without the new buffer fields also could fail to render. Cash Outlook now keeps a local loading, error and retry state. An older response retains the chart and known figures with a status explanation. The synthetic browser exercise forces both conditions and verifies that Budget stays visible throughout.

### Independent financial checks

| Case | Expected amount and evidence |
| --- | --- |
| Explicit $87.50 advance before a posted charge | $2,736.83 planned − $0.00 actual = $2,736.83 remaining. Show $87.50 unapplied and an empty Fixed progress track. The original incoming bank movement stays +$87.50. Verified by synthetic browser and API. |
| Posted $175.00 bill with 50% shares | Each owner spends $87.50 once the sender’s advance or repayment covers their share. Combined spending is $175.00. For equal and opposite bank entries, the movement increases the receiving balance by $87.50 and decreases the sending balance by $87.50, a combined change of $0.00 before payment. |
| Payment after expense, above agreed share | $2,800.00 × 50% = $1,400.00 per owner. A linked $1,500.00 repayment applies $1,400.00 and leaves $100.00 unapplied. The underlying combined expense remains $2,800.00. |
| Merchant credit before spending | $2,736.83 − (−$87.50) = $2,824.33 remaining. Fixed progress stays visible at zero fill and the summary says net spending credit. |
| Advance in an earlier month | A December advance explicitly linked to January’s bill stays unapplied before the charge. Allocate January’s posted charge to January when it arrives. Without a specific target month, use the posting month and leave an unmatched portion unapplied. |
| Incoming record with no contribution link | Preserve the existing categorization until the receiving transaction, sending participant and relevant bill are identified. No date, name or amount rule infers that link. |
| Chexy parking charge at 1.75% | $178.06 ÷ 1.0175 rounds to a $175.00 base amount. The fee is $3.06. For a debit, the two ledger splits are −$175.00 and −$3.06. The browser verifies those values and saves the same signed total. The server also handles the positive sign and rejects requests for a transaction outside the requested owner view. |

The $87.50 household transfer was described by the owner. The examples and screenshots use synthetic records. A posted real contribution can be linked through the shared bill’s Manage shared contributions action after identifying the correct transaction, sender and bill month. The review did not reclassify a live transaction.

### Provisional workspace scores

| Criterion | Dashboard | Cash Forecast | Bills | Transactions | Imports |
| --- | ---: | ---: | ---: | ---: | ---: |
| Visual design and polish /15 | 14 | 14 | 14 | 13 | 13 |
| Component and library compliance /15 | 14 | 14 | 14 | 13 | 13 |
| Architecture and organization /15 | 14 | 14 | 13 | 11 | 11 |
| Information hierarchy /10 | 10 | 9 | 9 | 9 | 9 |
| Usability and interactions /15 | 14 | 14 | 13 | 13 | 12 |
| Responsive design /10 | 10 | 10 | 10 | 9 | 9 |
| Financial and chart presentation /10 | 9 | 9 | 9 | 10 | 9 |
| Accessibility /5 | 4 | 4 | 4 | 4 | 4 |
| Brand consistency /5 | 5 | 5 | 5 | 5 | 5 |
| **Total /100** | **94** | **93** | **91** | **87** | **85** |

- Dashboard uses shared visual rules and passed saved customization, financial source refresh, both themes and seven widths. The live contribution and independent manual review remain open.
- Cash Forecast shares the scenario, calculation and accessible chart presentation with Cash Outlook. Setup retry, same-input parity, negative state, threshold cases and both fixtures have direct evidence. The remaining shell integration and manual accessibility affect its score.
- Bills uses the shared UI, agenda and reconciliation rules. The fixture exercises statement review, declared and partial payments, and dependent refresh. Native review and the remaining calendar and Budget handoffs affect its score.
- Transactions uses shared editors, server-supplied financial facts, open-selector tests, explicit split arithmetic and a measured 3,900-record fixture. Query orchestration, rule and relationship dialogs, and some drawer controllers remain classic. Detailed browser evidence covers the exercised flows.
- Imports uses shared financial form controls and a scope-safe staged preview. Synthetic evidence covers mapping, duplicate choices, a retry and final submission, plus local proposal acceptance. File and owner routing and AI batch orchestration remain classic. Live connected AI and manual assistive technology remain unverified.

The branch remains in Phase 4. Independent acceptance requires each workspace to reach 95/100 and pass its mandatory gates. Manual VoiceOver or switch-control coverage, native Safari and full controller retirement remain open. Refer to the current [architecture](ARCHITECTURE.md#transactions-and-imports-boundaries) and [catalogue](COMPONENT_CATALOG.md#transactions-table-decision) for exact ownership and the table decision.

## Dashboard reporting and Phase 4 review · Dec 9, 2026

The Reporting period now controls the six historical report widgets. Grouping is independent. Budget, Net Worth history and portfolio history use their own periods. Cash Outlook keeps its existing independent forecast duration and displays an exact daily reconciliation. Action Centre opens a balance observation form and refreshes the stale condition from the saved record. [Dashboard reporting standard](DASHBOARD_REPORTING.md)

The React ledger, transaction editor fields, manual capture, staged preview and cleanup proposal comparison are available through the existing routes. The server validates and stages cleanup suggestions atomically. Bulk actions and expense capture live in the Transactions backend domain. [Architecture and remaining bridges](ARCHITECTURE.md#transactions-and-imports-boundaries)

### Independent financial examples

| Synthetic case | Source arithmetic | Verified result |
| --- | --- | --- |
| Current-month income | Posted payroll $1,512.50 + posted other income $75.00. A $5,000 internal transfer is excluded. Remaining unmatched pay $1,500.00. | Actual $1,587.50. Expected $3,087.50. |
| Current-month plan | $3,087.50 expected income less $1,600.00 planned. $1,587.50 actual income less $500.00 actual spending. | $1,487.50 planned surplus. $1,087.50 actual net. |
| Budget allocation | $2,897.78 available less $2,542.00 actual. $44.00 unallocated is included in actual. | $355.78 remaining. |
| Daily baseline · Jan 14 | $2,364.68 opening less posted or scheduled outflows of $310.28 and $197.21. | Incoming $0.00. Outgoing $507.49. Net −$507.49. Closing and intraday low $1,857.19. |
| Purchase comparison | $125.00 debited on the next day. | Same-day purchase impact −$125.00 on that day and $0.00 the following day. Cumulative difference remains −$125.00. |
| Stale balance | Previous checkpoint reused the prior observation date. Saving a new synthetic observation sets its account/date anchor. | Reminder clears through source state. Snoozing by itself preserves the entire forecast response. |
| Source identity | Capture or import a signed amount once, then retry, reconcile or reimport. | Source matching, duplicate prevention and partial split invariants are covered by the domain tests and synthetic browser flows. |

The arithmetic is checked in `tests/dashboard-periods.test.js`, `tests/forecast-reconciliation.test.js`, `scripts/dashboard-acceptance.mjs` and `scripts/phase4-browser.mjs`. The planned surplus compares expected income to the existing allocation. An integrated schedule-aware monthly spending forecast requires a shared Budget engine. Portfolio history is an observation series, while period returns require verified cash flows and valuations.

### Verification and remaining gates

The review ZIP includes logs, source inventories, financial evidence, and a visual baseline captured from `7bad560` against the same synthetic household. Review widths are 1920, 1440, 1280, 1024, 768, 430 and 390 CSS px. Browser evidence includes Chrome’s two-theme matrices for default and customized Dashboards, Cash Forecast and Bills, and Firefox and WebKit route smoke tests. The Phase 4 runs verify both themes and all seven widths for the ledger and staged review in both households. Table columns scroll within their region while the page fits. The two Phase 4 runs also cover upload, capture, scoped writes and local cleanup. The Node suite passed all 449 tests. Biome, strict frontend TypeScript, the Vite build, the synthetic Docker runtime and the import tooling check passed.

The verified CSV is a synthetic test fixture. Connected AI was tested with mocked responses, including protected-field rejection. No real import, production deployment, merge or independent acceptance occurred. Native Safari, VoiceOver and a live connected cleanup request are outside this evidence. Shared LLM Wiki synchronization is pending a destination. Repository documentation is current.

### Provisional self-assessment

| Category | Score |
| --- | ---: |
| Visual design and polish | 14/15 |
| UI component and library compliance | 13/15 |
| Code architecture and organization | 11/15 |
| Information hierarchy | 10/10 |
| Usability and interactions | 13/15 |
| Responsive design | 9/10 |
| Chart and financial presentation | 9/10 |
| Accessibility | 4/5 |
| Brand consistency | 5/5 |
| **Total** | **88/100** |

This is an implementation self-assessment against the 95/100 independent target. The remaining classic transaction and import controllers, backend TypeScript runtime evaluation and scope of manual accessibility checks keep the acceptance gate open. The repository’s finance, authorization and regression gates apply to every future migration increment. [Roadmap and acceptance framework](ROADMAP.md#independent-acceptance-framework)

Reviewed on Dec 7, 2026 on `codex/dashboard-modernization`. The implementation and regression results are available in the [modernization report](DASHBOARD_MODERNIZATION.md). The review uses independent synthetic fixtures and includes an annotated evidence index in the acceptance ZIP. Explicit owner acceptance remains pending.

## Customization recheck and Transaction summary

The recheck builds on Dashboard checkpoint `200c3c0` and the Phase 4 boundary at `5377882`. The updated review archive is `outputs/Pulse-Dashboard-Customization-Recheck.zip`. It includes the Action Centre in its open, snoozed and resolved states. The [widget width matrix](COMPONENT_CATALOG.md#dashboard-widget-widths) documents the supported layouts.

| Area | Verified result |
| --- | --- |
| Layout | Chrome captured 56 combinations across everyday and stress fixtures, default and customized layouts, seven widths and both themes. Geometry checks covered whole currency values, clipping, overflow and equal-height rows. Keyboard and pointer reorder, explicit move buttons, visibility, width, compact detail, save, cancel, reset and reload passed. |
| Financial state | The account, transaction, budget, bill, forecast setup and payroll snapshots matched before and after layout edits. Three active purchase scenarios survived hiding and restoring Cash Outlook in each fixture. A synthetic $1,234.56 chequing expense refreshed 12 transaction-dependent widgets. Upcoming Bills, Investments and Savings retained their source values. |
| Action Centre | Statement and transaction links opened their resolution workflows. Seven-day snooze, restoration and owner isolation passed. Resolving a statement, transaction and stale balance cleared their alerts. The forecast remained equal across presentation state changes. Expense acknowledgment history remained stored. |
| Phase 4 | A typed React ledger summary uses the existing filtered query. The Transactions backend module owns create, edit, delete, review and splits. Synthetic browser tests covered exact staged and posted amounts, duplicate prevention, rule creation and application, owner-scoped writes, rejected edits and split totals. |
| Verification | The isolated checkpoint passed 441 Node tests, Biome, strict frontend TypeScript and Vite. The working tree with the separate payroll and Wealthsimple fixes passed 443 Node tests, the Dashboard and Phase 4 Chrome suites, and isolated Docker build and runtime checks. Firefox and WebKit passed geometry and keyboard smoke at 1440 and 390 CSS px. All 16 scoped Dashboard Axe scans and the Transaction summary and Upload history scans reported zero automated violations. |

The 95/100 independent target remains open. Native Safari and manual assistive-technology verification are outstanding. The [Phase 4 inventory](ROADMAP.md#phase-4-inventory-and-unresolved-decisions) and [architecture](ARCHITECTURE.md#transactions-and-imports-boundaries) identify the remaining table, editor, bulk actions, category settings, expense capture and import-review controllers.

## Customization and Phase 4 start · Dec 8, 2026

The Dashboard customization checkpoint is `200c3c0`. Generic expense outlier controls are absent from Dashboard. Scoped acknowledgment history is retained. Bills and statement confirmation, stale balances and reviewable transactions use their existing resolution workflows. Cash reconciliation warnings remain with the projection.

The layout editor supports shared pointer and touch drag, arrow-key reorder on focused handles, explicit move buttons and width choices by widget. Unsupported legacy sizes use their widget defaults. The CSS container controls the grid and individual panels adapt to their own width. The [component catalogue](COMPONENT_CATALOG.md#dashboard-widget-widths) specifies full, standard and narrow constraints.

The everyday and stress fixtures each verified every widget in a customized arrangement. The matrix covers 56 full-page captures across default and customized layouts, both themes and seven widths. It exercises pointer and keyboard reordering, visibility, width, compact detail, saving, canceling, reset and reload. The forecast scenario survived hiding and restoring Cash Outlook in the same session. Account, transaction, bill, forecast setup and Dashboard records compared equal across layout changes. Profile preference isolation and owner-scoped lookup were verified separately.

438 Node tests, strict frontend TypeScript, Biome, Vite, the main Chrome regression, Firefox and WebKit targeted smoke checks, and local Docker verification passed. The matrix recorded 16 scoped Axe runs, and the separate Upload history check reported zero automated A or AA violations. Native Safari and manual assistive technology checks remain open. The independent acceptance target remains 95/100.

The first Phase 4 slice organizes Transactions and Imports under their backend domain paths and supplies React Upload history. The [Phase 4 inventory](ROADMAP.md#phase-4-inventory-and-unresolved-decisions) and [architecture](ARCHITECTURE.md) record the legacy table, editing, capture, bulk and import-review work that remains. The synthetic evidence archive is `outputs/Pulse-Customization-Phase-4-Review.zip`.

## Phase 2–3 handoff · Dec 8, 2026

The provisional independent Dashboard score was 91/100. The owner authorized implementation through the Phase 2–3 checkpoint. This handoff is for a new independent review against the [95/100 framework](ROADMAP.md#independent-acceptance-framework).

### What changed

- Generic expense outliers start closed and are absent from the active Action Centre count. “Looks right” persists for the transaction condition, profile and owner view. The rule uses recent amount and category history. It has no context for merchant recurrence, annual charges or planned purchases. Bills awaiting posted confirmation, statement amount review, flagged transactions and stale balances have routes to their source workflows. Forecast warnings stay next to the projection.
- One React shell supplies the shared sidebar, responsive navigation, title, theme and profile controls. The legacy router and authentication remain in place. Billing actions use the navbar. The global dark palette supplies charcoal surfaces, restrained indigo and semantic financial colours.
- Cash Outlook and Cash Forecast present the same independently calculated baseline and scenario balances with exact differences and separate dates where they differ. Dedicated Cash Forecast adds setup, timeline and dated paycheque exceptions. A write during a forecast request triggers a new calculation for both views while retaining the active scenario.
- Bills shares the domain agenda with Dashboard, preserves statement review and payment status, and shows past-due card obligations from the existing card estimates. Its editor remains accessible from the legacy Budget Workspace. Recording payment status leaves balances and bank transactions intact.
- The React workspaces replaced the old Bills and forecast renderers. The related server domains moved into `backend/src/modules/forecast/` and `backend/src/modules/bills/`. The moved modules run within the existing Express and SQLite application. The remaining legacy consumers and TypeScript transition are documented in the [architecture](ARCHITECTURE.md).

### Evidence

| Area | Result |
| --- | --- |
| Automated tests and build | 437 Node tests, strict frontend TypeScript, Biome and production Vite build passed. |
| Chrome | Everyday and stress fixtures passed all seven widths in both themes on Dashboard, Cash Forecast and Bills. The review captured 84 full-page matrix images plus interaction states and two recordings. |
| Accessibility | 24 scoped matrix scans and four interaction scans reported zero automated A or AA violations. Keyboard checks covered responsive navigation, scope switching, scenario editing, setup, payment status, statement review and preference editing. Manual Axe items are retained with the evidence. |
| Firefox and WebKit | Targeted desktop and 390px geometry passed on all three views. Profile controls passed keyboard smoke checks. |
| Financial | Independent replay proves a $175 scenario moves the low from $1,000 on Nov 23 to $825 on Nov 25. In the browser fixture, a single $2,850 paycheque was skipped and then restored. Its later occurrence remained scheduled and the restored timeline matched exactly. A $40.25 bill status write created no bank entry, duplicate confirmation was rejected and a foreign owner scope received 404. See the reconciliation ledgers and workflow evidence. |
| Container | Docker Desktop built the final image. The network-isolated container loaded a synthetic SQLite fixture, served compiled assets and returned the expected Dashboard, Bills and forecast responses. |
| Assets | The default Dashboard Vite JavaScript request set was 401,510 gzip bytes, up 30,891 from the previous review. The three-route set was 408,795 gzip bytes. The comparison records classic scripts separately. React and ECharts remain shared. Vite reports dependency-directive and large-chunk warnings. |

The acceptance archive is `outputs/Pulse-Phase-2-3-Acceptance.zip`. It includes the before/after dark comparison, visual matrices, source-cited technical inventory, financial source ledgers, verification logs and walkthroughs. All household records in the archive are synthetic.

### Self-assessment and open gates

| Category | Score |
| --- | ---: |
| Visual design and polish | 14/15 |
| UI component and library compliance | 15/15 |
| Code architecture and organization | 14/15 |
| Information hierarchy | 10/10 |
| Usability and interactions | 14/15 |
| Responsive design | 10/10 |
| Chart and financial presentation | 9/10 |
| Accessibility | 4/5 |
| Brand consistency | 5/5 |
| **Self-assessment** | **95/100** |

The automated financial, integrity, scope, regression and responsive checks passed. Independent design and mandatory gate review remain open. Native Safari WebDriver reported that Allow Remote Automation was disabled. VoiceOver and switch-control verification remain open. The schedule-aware monthly surplus still depends on Budget Workspace migration. The shared LLM Wiki destination remains unavailable in the current connection.

## Final acceptance evidence · Dec 8, 2026

Implementation is ready for independent review on `codex/dashboard-modernization`. The proposed score is 90/100, with financial correctness and data integrity required regardless of the score. Record the owner’s decision separately.

### Dashboard and Budget

Cash Outlook and reporting keep each signed CAD amount intact. Metric tiles use available width to reflow, while financial rows let long labels and actions wrap. Shared native disclosures use Lucide chevrons. Grid rows still take the height of the tallest card. The Spending Mix chart and its legend sit side by side when the card has room, shortening the row shared with Investments and Savings. The compact empty Action Centre gets its own row in the default composition. Saved layout identifiers, widths, visibility and ordering remain supported.

Budget leads with remaining or overspent dollars. Fixed, Flexible and Non-monthly use their respective Workspace values. Progress shows the exact usage and amount through accessible labels, including overspending above 100%. The configured amount is visible separately when scheduled bills contribute to the plan. Category detail identifies owner, plan group and scheduled contributions. Unallocated expenses appear once in total spending.

The everyday fixture verifies $2,670.00 configured, $227.78 from scheduled bills, $2,542.00 spent, $355.78 remaining and $44.00 unallocated within spending. The category detail includes examples under, near and over allocation across two owners and the household.

### Needs Attention audit and Action Centre

| Previous source | Audit and disposition |
| --- | --- |
| Statement reviews | The 30-day Bills agenda surfaces upcoming variable payments whose statement has arrived and whose amount remains unchecked. The previous reminder opened the bill editor. The Action Centre opens and focuses the existing review in Bills. Confirming the current occurrence there clears the alert. |
| Flagged transactions | The existing review filter is useful for uncertain records. The old summary omitted assignee-only flags. The Action Centre includes both kinds of flags and opens the existing Transactions workflow. Source review or hiding clears the corresponding item. |
| Unusual expenses | The historical rule compares posted, visible expense activity in the last 45 days with at least four earlier observations in its category, up to 225 days back. It flags amounts of at least $100 and three times the category median. Opening the old row changed no state and the same expense could repeat. The Action Centre shows the comparison amount and persists “Looks right”. Changes to date, amount or category can reopen the issue. |
| Balance reminders | The old 14-day rule flagged overview accounts with missing or old balance dates. It was a routine data-quality reminder, independent of the forecast result. Group these reminders and use the verified observation when available. Snooze for seven Toronto calendar days. A fresh balance resolves the reminder. |
| Cash reconciliation and shortfall | Needs Attention generated no independent forecast reconciliation warning. Cash Outlook and Cash Forecast already present their shared engine’s findings next to the result. Keep those warnings there, including unmatched estimates and ambiguous evidence. |

SQLite stores acknowledgment and snooze separately from financial records and scopes both to signed-in profile and selected owner view. Reviewed and snoozed items remain accessible through a disclosure. Restore makes the item active. Resolution follows the financial source, so resolving a statement or updating an account removes the issue in every view where the source condition clears. Statement review and flagged transaction resolution use their existing application state. Acknowledgment and snooze leave the same-input baseline, forecast estimates, purchases and all their payment impacts intact.

Keep Action Centre in the default Dashboard under its existing layout key. Statement and transaction workflows justify that placement, and the all-clear panel stays short. Defer navbar notifications, additional outlier heuristics, automated financial predictions and generalized alert history until actual use warrants them.

### Verification and review package

- 436 Node tests passed, including 16 focused Dashboard, alert and independent reconciliation checks. Biome, strict TypeScript, production Vite build and the main Chrome Dashboard browser regression passed.
- Chrome captured both synthetic fixtures at 1920, 1440, 1280, 1024, 768, 430 and 390 CSS px in light and dark. The 28 combinations passed monetary geometry, row overlap, equal outer card height, viewport overflow and rightmost profile checks. A 720px viewport also passed as an equivalent layout reflow check for 200% zoom at 1440px. The profile selector stayed direct at 768px and above and used the menu in the four-choice phone fixtures. The main browser suite independently exercised compact direct selection.
- The Action Centre browser workflow covered keyboard actions, a new sign-in session, reload, a different profile, an owner switch, an out-of-scope write, direct bill review and source resolution. Unit tests verified snooze expiry, restoring an issue and materially changed conditions. Transaction writes and owner switch races still passed in compact and full forecast views.
- Eight Dashboard Axe scans at desktop and mobile found zero automated violations. Accessible trees and automated manual-review flags are in the package. Playwright Firefox and WebKit passed desktop/mobile geometry and profile keyboard smoke. VoiceOver, full assistive-technology coverage and native Safari remain unverified.
- Docker CLI was available, but the Docker daemon socket was absent. Container startup and deployment remain unverified. Known Vite warnings about dependency directives and a large chunk remain. The legacy Cash Forecast editor still lacks an individual payroll-occurrence skip control.
- The connected Pages search did not return the shared LLM Wiki, and the connection listed no Spaces. The local standards are canonical pending synchronization. See the [progress index](PROGRESS.md#final-dashboard-acceptance-pass).
- Open `outputs/Pulse-Dashboard-Final-Acceptance.zip` for the captures, comparative viewer, short walkthrough, audit, directory trees, remaining legacy consumers, bundle measurement, fixtures and verification logs. The stress seed is reproducible from the included script. Prior synthetic stress captures and the V2 reference are included for context. The prior and current fixtures differ, particularly in active scenarios, so height comparisons across passes are descriptive.

## Design acceptance refinement · Dec 8, 2026

The shared financial rows now use natural height, wrapping, separators, aligned metadata and tabular amounts. Upcoming Bills, Recent Activity, Spending Mix and expanded alerts use the same pattern. Two synthetic statements needing review remained visible, while routine account and unusual-expense lists exposed additional records on demand. Card navigation uses text links.

The Budget card now shows overall, fixed and variable/non-monthly allocation, spending, remaining or overage and progress. Category families with the same name carry distinct owner and plan-group labels. Workspace spending is counted once, and unallocated spending is identified within the overall figure. Net Worth qualifies changes when new observations alter account coverage. Spending Pace shows the projected income assumption, and the historical chart uses blank values for intervals lacking records.

Direct Base UI profile choices are visible on desktop and tablet and on narrow screens when two short labels fit. Crowded mobile headers use a radio menu. Owner transition masking and the shared Cash Outlook calculations, simulations and live updates passed browser regression.

| Width | Revised stress-fixture height | Profile control in four-choice fixture |
| --- | ---: | --- |
| 1920 | 3,090 px | Direct |
| 1440 | 3,090 px | Direct |
| 1280 | 3,088 px | Direct |
| 1024 | 3,482 px | Direct |
| 768 | 5,256 px | Direct |
| 430 | 5,884 px | Menu fallback |
| 390 | 6,165 px | Menu fallback |

The same stress fixture previously measured 2,870 px at 1440px and 5,583 px at 390px. Multiline labels and the restored budget summaries use more vertical space. The wide commitments composition puts Budget beside Needs Attention and aligns Bills with Recent Activity below them. Geometry checks passed at all 14 viewport/theme combinations and at 200% equivalent reflow. Axe found zero automated violations in both themes at 1440px and 390px.

The full Node suite passed 433 tests. Biome, strict TypeScript, the Vite build and synthetic Chrome regression passed. The shared ECharts runtime is 4,490 gzip bytes smaller, and the measured default route uses 915 fewer gzip bytes overall. Vite’s dependency and chunk-size warnings remain. Cross-browser screen-reader and switch-control testing remains open. The shared Cash Forecast bridge remains documented.

Review `outputs/Pulse-Dashboard-Design-Acceptance.zip` for the comparison captures, individual widgets, full architecture trees and line counts, component inventory and verification evidence. Explicit acceptance remains pending.

## Final refinement submitted Dec 8, 2026

| Finding | Result |
| --- | --- |
| Verified balance cutoff | The opening uses the verified snapshot and applies posted activity once. A newer unrelated transaction leaves an earlier unmatched payroll estimate in place. A new verified snapshot supersedes covered activity. |
| Actual versus estimated | A source-qualified paycheque replaces its estimate at the posted amount. Identified partial bills retain the outstanding amount. Ambiguous matches are flagged. The review package has eight hand-calculated fixture comparisons and daily ledgers. |
| Live writes and owner scope | Browser-tested a $200 chequing write and deletion with three active scenario purchases. Both forecast views verified refreshed figures against the same baseline. Owner transitions covered slow, failed, cached, superseded and missing setup responses. |
| Card timing and scenarios | Independently verified two card cycles, a recorded transfer/payment, an unpaid prior statement and debit/card scenario impacts. No scenario modified the original records. |
| Header and controls | The active name and selected radio entry are visible in the shared Base UI profile menu. The profile stays rightmost beside the Dashboard actions at all tested widths. Calendar and Customize collapse into an overflow menu. |
| Layout | Equal-height visual rows use native Grid stretching. The budget card spans the commitments area. Custom visibility, width and ordering remain editable, and original disclosures remain accessible. |

| Viewport | Previous correction | Final height | Control baseline |
| --- | ---: | ---: | ---: |
| 1920 | 2,576 px | 2,527 px | 40 px |
| 1440 | 2,576 px | 2,527 px | 40 px |
| 1280 | 2,576 px | 2,527 px | 40 px |
| 1024 | 3,071 px | 3,073 px | 40 px |
| 768 | 4,553 px | 4,556 px | 40 px |
| 430 | 4,899 px | 4,869 px | 44 px |
| 390 | 4,995 px | 4,965 px | 44 px |

Light and dark heights matched. The seven widths had zero page-level horizontal overflow. At 1440px, Income & Spending and Net Worth both measured 342px, Upcoming Bills and Recent Activity 326px, each trend 440px, and each Spending Mix/Investments/Savings card 391px. V2 was 2,902px in light and 3,195px in dark at 1440px. The preceding 4,334px version and the final 2,527px version are documented in the comparison package. The live fixture spanned a date rollover between reviews.

**Verified** · 431 Node tests, strict TypeScript, Biome, Vite production build, Chrome browser regression, 14 full-page captures, and scoped accessibility and input checks. Full-page axe reported zero automated violations at 1440px light/dark and 390px light. Follow-up Cash Outlook SVG text checks measured 6.35:1 in light and 7.94:1 in dark. Docker CLI was installed but the Docker Engine socket was unavailable. Cross-browser screen reader and switch-control coverage remains outstanding.

**Outstanding** · The retained shared Cash Forecast bridge still owns purchase fields, setup and advanced details. Individual payroll skips can be saved through forecast setup data, while the classic editor lacks a per-occurrence control. Ambiguous matches, unrecorded spending and one-sided card payment records can require further reconciliation. Saved custom layouts with unusually tall neighboring cards may still create intentional whitespace. Independent visual scoring and explicit product acceptance remain open.

The self-contained synthetic review is in `outputs/Pulse-Dashboard-Final-Review.zip`. It includes the prior-use screenshots, original design references, theme tokens, walkthrough, architecture and component inventory, verification logs and financial evidence.

## Corrections submitted for independent review

The engineering modernization is provisionally accepted. Product and UI acceptance remains pending. The corrections and evidence are on the same feature branch.

| Finding | Verification of the revised implementation |
| --- | --- |
| DASH-AC-01 | The owner transition masks the current page and disables its controls immediately. Both forecast surfaces discard the old results, account selections and simulation draft before awaiting the new scope. The transition generation rejects obsolete setup and forecast work. A failed account request keeps the page masked and offers Retry. Chrome regression covered slow reads, rapid switching with an older completed forecast delivered last, same-scope cached reporting data, server failure and retry, and owners without forecast setup. Both the Dashboard and dedicated Cash Forecast were exercised. On the held Morgan Demo fixture, the selected owner was visible while the prior forecast DOM and purchase-account options were empty. |
| DASH-AC-02 | Reporting, Customize, Expense, forecast-duration and forecast-refresh controls all measured 40 CSS px at 1024 and 768, and 44 CSS px at 430 and 390, in both themes. The decorative refresh SVG is excluded from the accessible name. The named Refresh forecast action is keyboard-accessible in both forecast surfaces. |

### Visual refinements

At wide desktop sizes, Budget now shares a compact commitments area with Needs Attention, Upcoming Bills and Recent Activity. The two trends sit together, and the spending mix and savings and investment values share another row. These compositions apply when the saved order makes the relevant widgets adjacent and they have no explicit width override. Stored order, visibility, widths and detail settings are preserved. Budget progress and exact amounts share one line, and additional budget and bill rows remain available in disclosures. The synthetic budget expanded from five displayed rows to all nine. Alerts remain visible.

On mobile, Cash Outlook has a top-of-page jump link, and Expense sits in the reporting toolbar, freeing the bottom-right corner for content and controls. Net Worth uses a wider, shorter chart with its exact dated values still available. Cash Outlook uses the shared control, surface and type tokens in both views. Diamonds remain on the steps, with purchase amounts and dates available on hover, touch and keyboard. Use the arrow keys to explore days or Page Up and Page Down to jump to purchase impacts. The independent 60-day default and multi-card simulations passed regression.

| Viewport | Previous review height | Revised height | Difference |
| --- | ---: | ---: | ---: |
| 1920 | 4,334 px | 2,576 px | −1,758 px |
| 1440 | 4,334 px | 2,576 px | −1,758 px |
| 1280 | 4,334 px | 2,576 px | −1,758 px |
| 1024 | 4,300 px | 3,071 px | −1,229 px |
| 768 | 5,396 px | 4,553 px | −843 px |
| 430 | 5,706 px | 4,899 px | −807 px |
| 390 | 5,831 px | 4,995 px | −836 px |

Light and dark heights matched at every width on the same synthetic fixture. The original 1440px V2 light reference is 2,902 px and the dark reference is 3,195 px. All 14 revised captures had zero page-level horizontal overflow. Scoped axe reported zero violations in desktop dark and mobile light. Manual contrast checks remain outside that result. The before/after matrix, raw measurements, scope reproduction and marker evidence are in the local `outputs/Pulse-Dashboard-Acceptance-Corrections.zip` package.

The full test suite, strict TypeScript and Biome, Vite build and isolated Chrome regression passed. Independent UI acceptance, wider assistive-technology testing and the existing Cash Forecast migration limitations remain open.

## Original review evidence

The following findings and observations describe the pre-correction review and are retained for comparison.

## Confirmed bugs

| ID | Severity | Observed behavior and evidence | Acceptance action |
| --- | --- | --- | --- |
| DASH-AC-01 | High | During an Everyone → Morgan Demo switch, the owner control showed Morgan selected and the page became busy, while Cash Outlook continued showing Everyone’s chart and unchanged metrics. Reproduced by holding the new owner’s Accounts response. The prior chart cleared after the switch completed and Morgan showed the setup-required state. Evidence is in `screenshots/states/16-owner-transition-stale-forecast.png` and `evidence/manual-probes.json` in the ZIP. | Clear or mask prior-scope forecast figures immediately when the selection changes. Verify rapid switches, slow fetches, failed fetches and lack of saved setup. Treat this as a financial presentation defect within the shared household view. |

## Standards violations

| ID | Severity | Observed behavior | Acceptance action |
| --- | --- | --- | --- |
| DASH-AC-02 | Low | The reporting-date and Customize controls were 36 CSS px high at 1024 and 768 CSS px. The desktop Pulse baseline is 40 CSS px. The adjacent forecast-duration control measured 40 px, and all three measured 44 px at 430, 390 and 320 CSS px. The measured controls exceeded WCAG’s 24 CSS px minimum target size. | Apply the shared control height consistently at the tablet breakpoints and remeasure. |

## Self-audit by area

| Area | Assessment |
| --- | --- |
| Hierarchy and density | Net Worth, Income & Spending and Cash Outlook read clearly above budgeting and activity. Two-column rows balance the compact lists and wider charts. When related cards have different heights, the unmatched space under the shorter card is visible. |
| Alignment and typography | Inter Variable and tabular amounts make comparisons easy. Currency values, card headers and disclosures are consistently aligned. The legacy shell and embedded forecast retain some distinct button treatments and sizing. |
| Financial formatting | CAD amounts use grouping and cents. Signed cash flow and scenario differences retain their signs. Recorded amounts, projected values and estimated statement effects have distinct labels. The earliest reference and current Dashboard both displayed the synthetic December totals of $5,550.00 income, $2,388.73 spending and $3,161.27 net. |
| Chart readability | The wide Cash Outlook plot makes baseline and purchase effects distinguishable. Solid and dashed lines plus diamonds supplement colour. The keyboard slider and hover tooltip expose amounts. Several narrow charts show fewer axis ticks, with disclosures available for exact values. The synthetic Net Worth jump reflects the fixture’s dated observations. |
| Card and component consistency | The React reporting widgets share button variants, typographic hierarchy, chart setup and disclosure patterns. Forecast disclosures and purchase editing are visibly denser because they still come from the shared classic-script surface. |
| Mobile usability and reflow | No persistent viewport overflow at the seven requested widths or in the additional settled 320px probe. At 320px, a wide table stays within its horizontal-scroll container. The 390px layout dialog stayed within the viewport and its list scrolled. |
| Accessibility | Scoped axe scans of the Dashboard in desktop dark and mobile light, plus the desktop layout dialog, reported zero violations. Axe flagged manual contrast checks and an inconclusive refresh-icon name check. Spot measurements of forecast axes and the duration control reached at least 6.35:1 against the measured solid surfaces. Escape returned focus to both date and layout triggers. Manual screen-reader and cross-browser conformance were outside the evidence. |
| Historical date controls | Presets, a submitted custom range and keyboard dismissal worked. The range change made zero forecast requests. Current-month budget pacing and historical reporting remained separate in the regression suite. |
| Cash Outlook and shared state | Verified 60-day default, 90-day duration, an immediate chequing purchase and two deferred card purchases, hover, keyboard interaction and statement detail. The isolated regression passed compact/full parity and edit, remove and reset flows. The owner-switch defect is noted above. |
| Custom logic and CSS | Reporting uses the shared server calculation modules and ECharts runtime. The legacy bridge still owns the forecast DOM and purchase editing. Date display, loading and styling glue exist across both stacks. The compatibility scope is documented in the [catalogue](COMPONENT_CATALOG.md). |

## Subjective design concerns

- At wider widths, the shorter summary card leaves visible space alongside Net Worth. Check whether the added breathing room feels deliberate in daily use.
- The 390px toolbar wraps the date control onto its own row, and the mobile page puts Cash Outlook below both summaries. The wider layouts give the forecast more immediate space. Choose the intended mobile priority during acceptance.
- The 390px expense shortcut stays visible while scrolling. Its visual weight can compete with a nearby chart or action even when reflow and target dimensions pass.

## Outstanding limitations

- The review used Chrome with pointer, keyboard and emulated touch. VoiceOver, other assistive technologies, Safari and Firefox need separate verification for a broad accessibility claim.
- Native system select popups are outside the webpage capture. The screenshots show the reporting popover, forecast selection before and after, and the displayed payment-account selections.
- Cash Outlook’s shared DOM controls and the legacy shell remain active compatibility boundaries. Their future migration requires a separate approval and same-input parity.
- An isolated synthetic database supplied all newly captured records. The local Docker daemon was unavailable in the modernization pass and the container route was outside this acceptance verification.
- The [shared Wiki synchronization list](PROGRESS.md#dashboard-acceptance-review) is pending a reachable destination.

The original acceptance review was an audit. The correction pass above changed presentation and request handling while retaining the shared financial calculation engine. The next migration still requires explicit acceptance.

## Phase 4 refinement and engineering review

The refinement continues on `codex/dashboard-modernization` from `5408954`. The review package contains synthetic before and after images, control close-ups, walkthroughs, build and verification results, and the remaining controller inventory. The supplied text described household screenshots. The prior synthetic captures reproduced the visual issues and the report uses those captures for comparison.

| Area | Verified evidence |
| --- | --- |
| Budget | The isolated fixed allocation of $2,736.83 and a posted $87.50 expense credit reproduce −$87.50 net spending and $2,824.33 remaining. The browser labels the result as a net spending credit. The source of the household value remains unverified. |
| Cash | The server uses the projected minimum in cents. The threshold examples include $146.66 above the default $0.00, equal to $146.66, and $3.34 below $150.00. A synthetic purchase of $146.67 leaves a projected low of −$0.01. The stress case shows negative balance and incomplete forecast together. |
| Dashboard | Everyday and stress fixtures, both themes and all seven widths. Both saved custom layouts included the optional widgets. Checked scoped transaction refresh, same-input compact/full forecast parity, source-based Action Centre resolution, geometry, keyboard interaction and scoped Axe. |
| Transactions and Imports | Chrome verified both themes and all seven widths for both synthetic households, including scope isolation, date and facet filters, bulk edit confirmation, staged merchant and date edits, unique match decisions, upload through commit, expense capture, rule creation and application, and local cleanup review. |
| Engineering | 451 Node regressions, Biome, strict frontend and backend TypeScript, production build, isolated Docker startup, import tool availability and a synthetic SQLite and sidecar recovery. |
| Additional browsers | Playwright Firefox and WebKit verified Dashboard, Forecast and Bills at 1440 and 390 px with a keyboard smoke test. Native Safari WebDriver reported that the Develop setting Allow Remote Automation is disabled. VoiceOver and live connected AI remain unverified. |

### Remaining exit criteria

The remaining Transactions query adapter, searchable cell editors, edit submission, split and attachment workflows, rule dialogs and drill-down still depend on classic controllers. Imports still uses the classic upload wizard for file and owner routing, step transitions, batch cleanup and commit. Unsynchronized Fieldnotes documents older assumptions. Independent design and accessibility review remains open. [Architecture and retirement boundaries](ARCHITECTURE.md#transactions-and-imports-boundaries)

### Provisional self-assessment

| Category | Score |
| --- | ---: |
| Visual design and polish | 14/15 |
| UI component and library compliance | 14/15 |
| Code architecture and organization | 12/15 |
| Information hierarchy | 9/10 |
| Usability and interactions | 13/15 |
| Responsive design | 9/10 |
| Chart and financial presentation | 9/10 |
| Accessibility | 4/5 |
| Brand consistency | 5/5 |
| **Total** | **89/100** |

This is an implementation self-assessment. Phase 4 and its 95/100 independent acceptance gate remain open. The source and regression checks passed for exercised cases. Full retirement and assistive-technology coverage remain mandatory. [Acceptance framework](ROADMAP.md#independent-acceptance-framework)

## Cross-workspace review December 16

This review compares the clean `ddf1270` checkpoint with the refinement on the same ordinary and stress synthetic fixtures. The working tree started with 488 passing tests after the clean checkpoint’s 485. The new category preference regression brings the working total to 489. The review archive includes both themes, seven-width measurements, the two-width before and after full-page captures, workflow close-ups, source inventories, and raw and compressed asset measurements.

The shared ledger retains its native React table. The measured horizontal anchors cover editable, locked, pending, linked, split, refund and transfer rows. The scoped attachment check verifies that another profile’s partial view receives no attachment metadata and returns 404 when requesting the attachment list. Both ledgers use the same category identity and maintain direct editing and rejection recovery. The synthetic card review treats an outstanding balance as requiring review, then shows the posted payment under Completed payments after the balance is fully covered. Bills and Calendar use the same occurrence and dated amount state.

Accounts allocation and breakdown use shared ECharts over scoped balances. Budget’s quick allocation and category rows use shared controls with the existing allocation models. Investment evidence reconciles $50 realized gain, $10 unrealized loss, $9 dividends, $6 interest, and $55 of net funding separately. The synthetic payroll fixture projects $800 on the same date in Payroll and Cash Outlook. The review identifies the remaining classic hosts for advanced financial forms, investments, payroll import verification and the typed Imports workflow.

Native Safari Remote Automation is disabled on the review Mac. VoiceOver and a live connected cleanup run remain unverified. The two household screenshots listed in the brief were unavailable in the attachment. Independent scoring and the 95/100 gate remain an owner decision. [Framework](ROADMAP.md#independent-acceptance-framework)
