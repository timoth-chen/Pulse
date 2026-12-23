# Testing standards

For a workspace change, operate each affected selector, editor, menu and disclosure in a browser. Check keyboard and pointer paths, current values, focus restoration, large lists, errors and retry. Capture open controls and complete save or cancel paths using synthetic records. Record meaningful actions for frequent tasks and retain additional actions required to protect financial data. Report browser engines, viewports and assistive technology exercised. Separate local or mocked cleanup results from connected AI verification.

Use independent cent arithmetic for household contributions, credits, signed splits and staged import reconciliation. Confirm cash moves as recorded and that posting, allocation and matching affect reports only once. Exercise representative ledger volume and measure its server and browser behavior before accepting a table architecture decision.

## Automated and financial verification

Use synthetic fixtures and isolated SQLite storage. Run `npm test`, the relevant regression suites, `npm run check:dashboard` for migrated code and `npm run build` for frontend assets. Exercise authorization and scope, duplicates, pending versus posted entries, statement boundaries, out-of-horizon obligations, future-only lows and same-day order where applicable. Check Toronto calendar behavior at month/year boundaries and daylight-saving changes. Verify reconciliation against subsequent imports, and exercise backup and restore before production imports.

## Browser and accessibility verification

For inline writes, measure opening, search and visible selection separately from the PUT response and targeted financial read. Use at least 3,900 synthetic ledger rows. Test keyboard editing, delayed requests on independent rows, rollback with retry, edits beyond the first page, selection and scope. Correct a staged import after row 500 and confirm it remains absent from the committed ledger until explicit submit.

Use Playwright against the running, isolated app and axe-core for automated accessibility checks. Include keyboard focus and return, pointer and touch, zoom/reflow, hover and disclosure equivalence, loading, empty and error recovery, and light/dark themes. Automated checks cover part of the [WCAG 2.2 AA requirement](INTERACTION_STANDARDS.md#accessibility-acceptance); record the manual checks and any unverified assistive-technology or browser coverage.

For Dashboard changes, run `npm run test:dashboard:browser`. It starts Express on loopback with an isolated database and uses installed Chrome or the explicitly selected Playwright channel. When requesting acceptance, capture all relevant states and use the approved viewport matrix for that review. Keep browser traces, screenshots, and recordings synthetic. Record tested paths, command results, known issues and blocked checks in [progress](PROGRESS.md).

## Independent forecast oracles

Write cash reconciliation fixtures with expected arithmetic calculated from source amounts and dates before comparing either forecast surface. Include record and occurrence identifiers, the verified snapshot, opening adjustments, posted rows, due dates, minimum amount and date, and end-of-period result. Verify actual versus estimated cash separately. Trace changed amounts, partial and delayed matches, repeated imports, card cycles, owner races and hypothetical side effects. Compact/full parity then checks that both consumers display the independently verified result.

Measure card outer bounds by visual row without making the app measure them at runtime. Check standard control dimensions, the profile’s top-row position, overflow-menu keyboard behavior and screenshot height in both themes. Record automated violations and manual checks separately.

For design acceptance, use an isolated fixture with long profile, account, merchant and category labels, large values, multiple planning groups, expenses beyond allocation, unallocated spending and missing intervals. Measure visible row and label bounds, adjacency, document overflow and natural outer card heights at every review width. Cover disclosure expansion, saved layouts and 200% equivalent reflow as well as automated accessibility checks. Verify the default direct profile controls and the menu fallback independently.


The final Dashboard review uses `node scripts/dashboard-acceptance.mjs` after the Vite build. It creates independent everyday and stress fixtures in temporary storage and captures both themes at 1920, 1440, 1280, 1024, 768, 430 and 390 CSS px. Set `PULSE_REVIEW_CROSS_BROWSER=1` when Playwright Firefox and WebKit are installed. Run the main browser suite as well for legacy, saved layout, error recovery, cash parity, keyboard and touch regressions. Record manual accessibility coverage separately.

For Action Centre, assert persisted review and snooze across a new sign-in session and owner scope, expiry on the Toronto calendar day, changed condition handling and source resolution. Compare the same-input Cash Outlook result and financial records before and after presentation-only state changes.

## Shared shell, Forecast and Bills fixtures

Run the maintained Dashboard Chrome regression plus the extended fixture review with `PULSE_REVIEW_PHASE23=1` and a distinct `PULSE_ACCEPTANCE_OUTPUT`. The extended review captures the full seven-width light and dark matrix for each migrated route for two synthetic households. Check amounts for clipping, record Axe findings and manual-review items, and exercise keyboard routes, dialogs and scoped profile controls. Enable `PULSE_REVIEW_CROSS_BROWSER=1` for the Firefox and WebKit smoke checks.

Compare projection milestones and their dates to explicit source-event ledgers. Validate individual payroll skip and restore across dates and compare posted records and verified balances after bill status actions. Keep the original reconciliation and compact/full parity tests. Document any unavailable browser, screen-reader or Docker capability with the verification results.

## Custom Dashboard verification

Use `PULSE_REVIEW_CUSTOM_LAYOUT=1` with the synthetic acceptance script. Capture customized and default rows for all seven widths in light and dark mode, including every optional widget. Verify pointer and keyboard reorder, move controls, cancel, save, reload and committed reset. Compare financial records and the projection before and after preference writes. Verify current scenario state when Cash Outlook is hidden and restored during the same session. Review complete currency ranges, text clipping, natural card heights, container reflow and Axe manual items.

Post and reverse a synthetic expense while the customized layout is active. Compare the report totals and forecast opening with independent cents arithmetic. Verify the rendered financial values, review count and activity. Keep scheduled bills, investments, savings and the active scenario intact.

Run `node scripts/phase4-browser.mjs` after the Vite build. Its fixtures verify preference isolation between signed-in profiles, keyboard handoff from upload history to a draft, staged and committed amounts, duplicate prevention, and rule application. Check filtered transaction summaries after an owner switch and at desktop and mobile widths. Exercise scoped writes, rejected edits and split integrity in the same synthetic ledger. Run scoped Axe checks for the summary and Upload history.

Dashboard reporting regressions should verify inclusive historical endpoints, partial groups, gaps versus recorded zero, history selectors, Budget’s independent month, and unchanged forecast and bill horizons. Independently reconcile Budget actual income, unmatched scheduled pay, planned spending and actual net. Verify that the selected Cash Outlook day reproduces the authoritative event ledger including closing and cumulative scenario values. Exercise false, stale and received-balance reminder outcomes with scoped persistence. AI cleanup tests use mocked connected responses and local payloads to reject an entire mixed batch when any suggestion touches a protected field.

Use `PULSE_PHASE4_MATRIX=1` with a dedicated `PULSE_PHASE4_OUTPUT` to verify the staged review and ledger at the seven review widths in both themes. Repeat with `PULSE_PHASE4_STRESS=1` and a separate directory. Verify both document width and access to the last column in its local scroller.

## Backup and recovery verification

Run `node scripts/verify-backup-restore.js` on an isolated directory. It invokes the supported backup command, restores into a fresh directory, runs SQLite integrity checking, and compares full synthetic records and sidecar bytes. Follow [backups and recovery](../README.md#backups-and-recovery) for private host configuration and consistent file capture. Keep backups and synthetic database binaries outside the acceptance package.

Visual acceptance must include close-ups of focused, invalid and populated shared financial controls. Check that long account labels remain inside the selector border, the currency prefix has its own space, and the date fits before its calendar button. Exercise default zero, exact, positive, negative and incomplete buffer conditions and a synthetic net spending credit. Review both themes and keep manual browser and assistive-technology checks separate from automated results.

## Signed settlement and net worth verification

Use separately computed expectations for signed cents, posted cash, obligation balances, future projections and economic reporting. Exercise splits with mixed signs, larger parts, mirrored flows, failed cent reconciliation, stale revisions, partial and advance amounts, future occurrences, two bank records, edits and reversal. Explicitly verify the remaining obligations after a failed write. Cover credits, waivers, history access and recurrence. Verify Cash Outlook and Can I Afford It before and after settlement using the same recorded cash. Test individual owner views and Everyone.

For attribution, vary opening and closing position coverage and account boundaries. Include realized loss, realized gain with reversal of prior unrealized gains, dividends, fees and FX. Verify that missing observations leave an unexplained residual and disclose limits. Verify that deleting a saved preference or resetting an owner view cannot overwrite another profile’s layout. The synthetic browser workflow is `node scripts/phase4-reconciliation.mjs`. Use the existing everyday and stress matrices for the adjacent workflows. Record unmatched requirements next to verified cases in the review.

Verify the recorded and adjusted positions for both sides of a claim at independently chosen dates. Confirm that only the recorded bank entry affects cash. Include a dated bill offset and a two-creditor reversal, as well as a posted settlement releasing the opposite participant's conservative reserve.

Edit and reload a parent colour and a subcategory override in the browser. Check inherited shade updates, stable sibling identities, reset to inherited and saved emoji. Check signed allocations at two through fifteen parts, both themes and the mobile Sheet footer. Verify the UI with the native browser and label Playwright engine runs, automated accessibility checks and assistive-technology sessions separately.
## Verification storage isolation

Create storage with `createVerificationDirectory` from `backend/src/database/verification-storage.js` before seeding, opening a Store in a Node test or running destructive verification. The directory is private, canonical, directly under the system temporary root and identified by a generated lease. The guard checks the resolved directory, lease, database, SQLite sidecars and legacy JSON before SQLite can open. It rejects symlinks, hard links and irregular files. Fixture cleanup checks the same lease and paths.

Use `startVerificationServer` from `scripts/verification-browser.mjs` with the exact expected synthetic profile IDs. Pass an empty array only when the scenario creates all profiles in a fresh fixture. The dedicated launcher requires explicit isolation, ignores project environment files and binds to a random loopback port. The startup process checks the expected synthetic identities before initializing the app. Send mutation checks only to the URL reported by that launched process. Backup verification also carries the fixture lease into the backup subprocess and checks the recovered identities before opening the restored Store.

During the prior review, a verification process was started with storage environment variables that Pulse does not read. It briefly opened `data/pulse.sqlite` and was stopped before browser requests were sent. The database and WAL modification times showed no observed writes during that attempt. Those observations do not establish that the process performed no reads or other SQLite initialization. Regression tests exercise unsafe configurations using temporary synthetic stand-ins.
## Financial colour and bill priority

Check the rendered category icon and tint for editable and linked ledger entries, saved custom identities, and positive expense refunds and card movements. Run both themes at the supported widths. Use Axe on the actual controls and check that the labels remain understandable without colour. For Bills compare the Dashboard, Calendar and the dedicated workspace with the same dated occurrence fixtures, including unchanged posted amounts, partial payments, cancellation and owner scope. Verify that overdue status and confirmation resolve from payment evidence and that Cash Outlook reserves the remaining obligation once.

Use the same saved identity inputs on the baseline and candidate. Include a legacy default pictograph, an unrecognized Lucide identifier with a valid category default, and a recognized spelling of an explicit icon preference. Sample the actual computed foreground and background in the browser's effective sRGB space. Verify matching Ledger and Budget glyphs, the Categories handoff, the parent move confirmation and preservation of the saved colour and category ID. Owner-switch tests should explicitly select the intended historical date range in each scoped view and read the active scope's saved layout.

Run `node scripts/final-consolidation-review.mjs <output-directory> [chromium|firefox|webkit]` against registered synthetic storage. The workflow measures Calendar day numbers and chips at all seven widths in each theme, and checks visible statement text, tag drafts, rejected writes, committed filters, scope isolation and shared reporting. Keep owner approval and native assistive technology checks separate from automated browser results.


Run `node scripts/budget-inline-review.mjs <output> [chromium|firefox|webkit]` for inline income, plan edits, shared allocation preview, Escape, rejected writes and Retry, Dashboard parity, persisted percentages and actual row bounds. Run `node scripts/investments-performance.mjs <output> [--stress]` on the baseline and candidate with identical fixtures and browser engines. Capture cold and warm summary, loaded account holdings, first chart, request timings, sort interaction and a simulated quote response while the recorded portfolio remains visible.


Verify historical observation corrections with an independently computed prior chart value, unchanged current account balance and unchanged transaction balance anchor. Reject stale revisions and other-owner writes. Preserve the original amount, source identity and date in the correction audit. Verify tax document upload and download from a registered synthetic directory, including the exact file bytes and owner-scoped lists. Use synthetic credentials and invitation tokens for sign-in workflows; exclude tokens and credentials from exported screenshots and evidence.

## Product-wide review evidence

For application-wide acceptance, derive the route and secondary-workflow inventory from the actual application. Use registered synthetic ordinary and stress fixtures. Capture settled full-resolution desktop and mobile screenshots in both themes for every workspace, including important open controls, confirmations, loading, empty, error and recovery states. Run the seven-width matrix and inspect internal geometry and financial text bounds. Review the images as complete compositions, record observed defects and recapture corrected views. Collect screenshots, index, labelled contact sheets, before-and-after comparisons, measured performance, financial expectations, browser results and unresolved cases in one synthetic-only review archive.

Run applicable regression, reconciliation, type, lint, build, backup and isolated container checks. Distinguish Chromium, Firefox, Playwright WebKit, native Safari and assistive-technology evidence. Use the independent acceptance framework per workspace and record missing gates explicitly. Keep the owner’s independent acceptance separate from self-review.

Sign-in review reloads the profile picker at each target theme and viewport, waits for fonts and compositor paint, then captures the visible viewport. Verify both avatar bounds and header identity, and include the full visible sign-in page in accessibility scans. For entity insights, delay the ledger response to verify evidence retrieval begins concurrently and the rendered category identity waits for the current scoped catalogue.

## Loaded ledger and asset verification

Use `scripts/ledger-scroll-profile.mjs` against the same ordinary and stress transaction fixtures for before-and-after comparisons. Compare repeated navigation, continuous wheel input, p95 frame intervals, long tasks, DOM counts, loaded rows, request activity and Account Detail activity. Keep tab acknowledgement distinct from useful route content. Report input and timing method differences. Exercise the `scripts/phase4-volume.mjs` keyboard, delayed failure and retry, selection, pagination, scoped Axe and fully mounted option on the proposed implementation.

Use `scripts/asset-ownership-review.mjs` to exercise individually and jointly owned vehicles and properties, financed and unfinanced vehicle cases, individual and shared leases, separate payment allocations, and linked future vehicle and property purchase plans. Check the recorded assets and liabilities, recompute scoped Net Worth and equity, verify that linked and lease payments reconcile to Budget, Calendar, Bills and Cash Outlook once, and operate the real forms. Confirm historic ownership evidence, maturity, owner isolation, validation, contributions, and that scenario previews preserve the actual ledger. Use `scripts/runtime-retirement-review.mjs` to verify that superseded script URLs and selector mounts are retired while the PWA cache and live workspace entry continue to load.
