# Pulse product issue register

Scope starts at `1febba505e00c36857fe1251db351dac96f97fe2`. Use the [product acceptance checklist](PRODUCT_ACCEPTANCE.md) for independent exercise and record the release, fixture, theme and viewport with any new finding. Approval remains with the independent reviewer.

| ID | Workspace and severity | Original evidence and root cause | Resolution and verification | Checkpoint | Current status |
| --- | --- | --- | --- | --- | --- |
| IMP-01 | Imports · High | On an overlapping bank file, the second legitimate purchase with the same source fields as a saved purchase was discarded. The generic key ignored occurrence within a statement. | Distinct in-file occurrences keep distinct keys. The first key is compatible with prior imports. Synthetic SQLite approval retained both purchases, a different merchant and the other owner’s account. A replay posted zero. See `transaction-workflow.test.js` and `import-api.json`. | `ad1bdc2` | Fixed and verified |
| IMP-02 | Imports · High | A confirmed posted row with a changed description and date could bind to a pending purchase without clearing the authorization. A blank status could also act as posted evidence. | Use explicit posted status and matching signed cents in the selected scope. Confirm a changed identity through the existing match review. Keep the original row and the separate posted date and statement. Tests cover blank status, changed amount, partial scope, refused approval, retry and in-place settlement. | `ad1bdc2` | Fixed and verified |
| IMP-03 | Imports · High | Two staged approvals could attach one provider source to different saved purchases if one approval completed before the other. | Revalidate source ownership by saved transaction IDs before applying. An unchanged same-target replay is safe. See `import-match-review.test.js`. | `ad1bdc2` | Fixed and verified |
| IMP-04 | Imports · Medium | Identifier-free subsets could share an occurrence key, and a posted charge could differ from the pending authorization. | Reuse the staged comparison to confirm a pending replacement or keep a separate purchase. Weak statement occurrences require explicit matching across files. Recheck scope, links, source identity, and current authorization at approval. Synthetic restaurant, fuel, hotel, FX, overlap, retry, and competing approvals preserve one authoritative amount and original evidence. Identical rows within the same named statement and protected allocations still require the documented source or allocation evidence. | `f7620e8` | Fixed and verified |
| INV-01 | Investments · High | Missing prices and explicitly unknown reconstructed funding could render as continuous valuations and a gain after funding. A stale build could also supply the visible historical gain. | Keep valuation gaps and funding nulls, preserve reported balances, and label stale reconstruction and missing CAD values or book costs. See `investment-chart.test.js`, `investment-history.test.js` and the actual Investments and Account Detail routes. | Investments and presentation checkpoint | Fixed and verified |
| INV-02 | Investments and Net Worth · Medium | Source statements may omit opening holdings, cost basis, lifetime contributions, daily prices or FX. | The models retain verified dated evidence, missing-coverage notices, and unallocated residuals independently. The portfolio omits the gain comparison when recorded inputs are insufficient. See `investment-history.test.js`, `investment-chart.test.js` and `net-worth-attribution.test.js`. | Investments and presentation checkpoint | Justified legitimate implementation |
| DASH-01 | Dashboard · Medium | An exact matched fixed bill and an expense already queued for review could also appear as unusual spending. | Use linked fixed or explicitly confirmed statement amounts to filter expected charges. Give pending review priority over a duplicate unusual action. Keep unconfirmed variable outliers. See `dashboard-alerts.test.js`. | Investments and presentation checkpoint | Fixed and verified |
| NAV-01 | Transactions · Medium | Transactions reset to the top after leaving for Accounts. The virtualizer measured the hidden table and the route reloaded the first page instead of reusing the loaded list. | Restore the scoped query snapshot and remeasure the revealed table before aligning its anchor. The 3,900-row browser fixture exercises 2,000 loaded desktop rows and 600 filtered mobile rows, date and sort restoration, Back and Forward, sidebar, Transaction Account Detail, Rules and owner invalidation. See `phase4-volume.mjs` and `ledger-volume.json`. | Ledger return checkpoint | Fixed and verified |
| WEB-01 | Firefox · Medium | One historical navigation run reported `can't access property "find", e is undefined`. That artifact has a message and route-suite assertion with no component stack. | The final source-mapped build passed eight additional cycles with alternating late or aborted report requests, empty ledger searches, quick navigation, owner changes, Back, Forward and reload. The route suite separately verified unreadable-response recovery in Firefox, Chrome and Playwright WebKit. The original error remains unreproduced. Capture the page, requests and chunk stack if it recurs. | Final cleanup checkpoint | Open and unresolved |
| WEB-02 | Reports and shared requests · High | Playwright WebKit crashed at `data?.accounts.map` in the Reports workspace. The common response handler turned unreadable HTTP successes into empty objects. The controlled reproduction sends invalid JSON with status 200. | Reject an unreadable response before publishing it to a workspace. Reports presents its existing Retry action. Mutation confirmations remain separate and advise checking the saved result before retrying. The three-engine navigation regression exercises a fresh report, invalid response and recovery. | Browser response recovery checkpoint | Fixed and verified |
| CSS-01 | Shared presentation · Medium | The baseline had 47 Biome warnings. Audit covered shell and avatar states, native fields, ledger, Cash Outlook and Imports. | Remove obsolete positional profile and hidden arrival-text styles and overlapping form, import and ledger rules. The archive records both raw reports and the selectors, declarations and consumers for each retained warning. | Investments and presentation checkpoint | Fixed and verified |
| CSS-02 | Native visibility, reduced motion and scoped controls · Low | After the first cleanup, 31 Biome warnings remained. The previous release reduced these to 20. | Remove redundant rules, put base and variant styles in cascade order and share the CSS override for native and route hiding. Four precedence declarations remain, with exact consumers, alternatives and retirement conditions in [Technical debt](TECHNICAL_DEBT.md#authored-stylesheet-ownership-after-consolidation). Both synthetic fixtures passed the seven-width, two-theme matrix. | Final cleanup checkpoint | Justified legitimate implementation |
| QA-01 | Dashboard verification · Medium | The layout and browser reviews depended on the retired browser globals `selectedOwner` and `window.api`. The acceptance check also assumed both synthetic utility due dates would stay in the current month. | Read the rendered owner scope, perform synthetic financial writes through authenticated fixture requests and issue the workspace's existing refresh notification. Compute the independent expected bill allocation in cents from each fixture date. Both fixture sizes passed customized layouts, saved widths, compact Bills and refreshed widgets. The forecast smoke check exercised an in-flight write and retained scenario parity. | Dashboard verification repair checkpoints | Fixed and verified |
| BUILD-01 | Vite and PWA · Medium | Vite could not resolve four live root assets during the build because its configured public directory was disabled. | Let Vite resolve `frontend/public` and preserve the Express root URLs without a duplicate copy. The v319 upgrade test verifies current CSS and bootstrap assets, prior-cache removal including v318, preservation of unrelated caches and exclusion of API responses. | Investments and presentation checkpoint, rechecked at final cleanup | Fixed and verified |
| BUILD-02 | Vite and Rolldown · Low | Upstream client directive notices for Base UI, TanStack Query, Lucide and other dependency entry files. The hosted application has one client bundle boundary. | Vite 8.4.5 alone still produced 311 notices. The combined compatible dependency trial produced 333. Keep the pinned versions and published directives. | Ledger return and stylesheet checkpoint | Justified legitimate implementation |
| PERF-01 | Chart engine · Low | The shared ECharts runtime exceeds Vite's generic 500 kB minified warning threshold. | All registered series, SVG renderer and interaction features have live consumers. The shared chunk is cached across financial plots. The same-fixture route sample and exact raw and gzip byte comparison are in the archive. | Ledger return and stylesheet checkpoint | Justified legitimate implementation |
| ENV-01 | SQLite runtime · Low | Local Node 24.9 emitted an experimental diagnostic when it opened SQLite. | Pulse-local Node 24.24.0 matches the container and opens the existing SQLite API without the earlier diagnostic. Verify the local launcher, database integrity and isolated restore. The global Node installation retains its original version. | Local runtime | Fixed and verified |
| SEC-01 | Dependency audit · High | The audit requirement included production and development transitive advisories. | The npm registry response reported zero advisory findings for the lockfile. Check authenticated synthetic scope and unauthorized import approval separately. | Independent review | Verified not applicable |
| EXT-01 | Native Safari · Medium | SafariDriver returned HTTP 500 with Allow Remote Automation disabled. | Native Safari passed profile sign-in, owner switch, ledger merchant editor opening and Escape, and forecast day evidence on desktop and at 390 px. The native picker kept Upload disabled for the synthetic CSV in two locations, including with a bare unfiltered HTML file input. Native import approval remains pending. Playwright WebKit has separate evidence. | Final cleanup checkpoint | Blocked by an external dependency or required authorization |
| EXT-02 | VoiceOver · High | The native UI connection timed out in the previous review. This pass connected to Safari and observed its accessibility tree, but could not confirm activation or spoken feedback from VoiceOver. | Use VoiceOver to verify ledger reading order, dialogs, invalid submissions, focus restoration and live announcements. Use the separate Axe results for automated coverage. | Final cleanup checkpoint | Blocked by an external dependency or required authorization |
| EXT-03 | Physical-device PWA · Medium | Desktop Chrome installation and launch passed. A physical target device under the owner's control was unavailable. | Add Pulse from the target device, launch from its icon, follow a deep link and check update, offline and reconnect behavior with a synthetic instance. | Independent review | Blocked by an external dependency or required authorization |
| EXT-04 | IBKR Flex · Medium | No verified test connection with synthetic-only data was supplied. Configured connections can post provider records. | Replay a reviewed test export, verify account mapping and source rows, and use a separately authorized provider test connection for retrieval. | Independent review | Blocked by an external dependency or required authorization |
| EXT-05 | Connected AI and Cardog · Medium | The first synthetic no-lookup response included a merchant classification code. | `18ba1a5` aligned the live schema with the selected mode. The synthetic retry accepted one proposal. Cardog accepted a recent CAD quote for a public model prefix. Keep consent and mode-specific tests in `connected-mcc.test.js` and `merchant-lookup.test.js`. | `18ba1a5` | Fixed and verified |
| EXT-06 | Independent acceptance · High | Per-workspace scores and assistive-device gates require an independent review. | Use the [workspace checklist](PRODUCT_ACCEPTANCE.md) and current synthetic artifacts. | Independent review | Open and unresolved |

## Final handoff verification · December 24, 2026

| ID | Current result | Status |
| --- | --- | --- |
| PWA-01 | The cached shell shows connection status and a Retry button. Cold Chromium startup and warm navigation at 390 and 1440 px recovered the session and route without reload. The browser also exercised interrupted ledger reads, retained owner and filters, checked a committed write after its response was aborted, and distinguished server failure from expired sign-in. The v320 cache upgrade preserved unrelated storage and excluded API data. See `pwa-recovery-review.mjs` and `runtime-retirement-review.mjs`. | Fixed and verified in Chromium. Physical-device check tracked under EXT-03. |
| EXT-02 | Spoken VoiceOver still needs a listener on the Mac. Use the native Safari ledger, dialogs, invalid field, and focus-return procedure in [Product acceptance](PRODUCT_ACCEPTANCE.md#voiceover-on-the-mac). Chromium Axe checked the new recovery panel in both tested layouts. | Blocked by assistive verification availability |
| EXT-03 | Prior desktop standalone installation remains recorded. The v320 Chromium worker and recovery path passed the synthetic replay. On the target device, upgrade the same synthetic origin from v319, cold-launch its Transactions deep link offline, then reconnect and confirm recovery without reload. Verify the existing saved session and switch owner. [Physical-device procedure](PRODUCT_ACCEPTANCE.md#pwa-on-a-physical-device) | Blocked by physical-device availability |
| EXT-04 | Scheduled and manual connected sync apply a validated report under the configured account-owner authorization. Conflicting account/date/cash evidence is rejected and the original is archived before applying. The shared Imports review now approves independently uploaded XML. Chromium verified preview, exact bytes, pre-approval isolation, CAD 43 reconciliation and duplicate rejection. Dedicated authorized live retrieval is still pending. [Import matrix](IMPORT_COMPATIBILITY.md) | Local workflows verified. Live retrieval blocked by required provider authorization. |
| EXT-06 | The acceptance supplement retains ordinary and stress workspace evidence. Review the changed Session, Dashboard, Transactions, Imports and Investments flows with the same [independent workspace checklist](PRODUCT_ACCEPTANCE.md#workspace-checklist) and gates. Per-workspace scores and approval remain open. | Open |
| WEB-01 | The Firefox stress route regression completed on the candidate. The original December 24 source-mapped pressure evidence remains attached to the historical issue. If it recurs, capture the route, request lifecycle and source-mapped component stack. | Open and unresolved |

## Historical import verification · December 24, 2026

| ID | Finding and verification | Status |
| --- | --- | --- |
| IMP-05 | An IBKR statement can identify separate accounts in report sections without a position-row account column. The old parser accepted the distinct symbols across both accounts. It also turned a blank price into zero. The replay verifies the mixed report rejection, an absent price or CAD FX, explicit approval and duplicate staged-copy rejection. See `af1d402` and `investments.test.js`. | Fixed and verified |
| IMP-06 | Retained Rogers import mappings used `Reference Number`. The shared wizard offered no source transaction ID field and omitted it from saved mappings. Chromium now verifies the recovered shape, confirms the signed purchase and posting date, reuses the saved reference and skips the repeat. See `aacfe6f`. | Fixed and verified |
| INV-03 | A holdings approval missing required FX could return an error after mutating the in-memory portfolio. Financial changes now publish only after valuation succeeds. The regression retries the same draft with confirmed FX and reconciles CAD 28 in positions plus CAD 10 cash to CAD 38. | Fixed and verified |
| INV-04 | A saved investment statement could appear in Investments while Accounts and Net Worth omitted the same historical observation. The read projection now includes approved dated statement evidence for its recorded owner while preserving same-day recorded balance evidence and the current anchor. The synthetic Sun Life replay verifies Morgan, Avery and Everyone. | Fixed and verified |
| IMP-07 | Some original institution CSVs and historical workbook conversion details remain unavailable. The compatibility matrix lists evidenced source shapes, successful replays and the files still needed. | Open source coverage |
| EXT-02, EXT-03, EXT-04, EXT-06 | Spoken VoiceOver, physical-device PWA, authorized live Flex retrieval and independent per-workspace acceptance remain open. Isolated Chromium verified cache v320 to v321. | External checks outstanding |

## Supplied-source import verification

| ID | Finding and verification | Status |
| --- | --- | --- |
| IMP-08 | The exact TD single-row file could be read as a header, generic defaults gave Amex purchases the wrong sign, and Scotia and Rogers needed source-specific directions or references. Original-layout Chromium approvals, date and cents checks, replay, and representative Firefox imports passed. | Fixed and verified |
| IMP-09 | Wealthsimple tags were retained only as raw evidence, and a chequing withdrawal with an explicit card-payment statement could appear as ordinary spending. The ledger now retains the tags. It classifies the card-payment debit, offers only eligible card links and keeps screenshots with matching saved debits in explicit review. | Fixed. Synthetic PNG, JPEG and WebP approval passed. Original connected extraction open. |
| INV-05 | The IBKR holdings workflow accepted a full CSV without explaining the scope of approval. The preview now identifies sections retained in the original, shows the source closing date when available and checks configured broker identity. The 18 original positions passed Chromium approval and replay rejection. | Holdings verified. Full CSV activity reconstruction remains unsupported. |

## Independent acceptance · December 25, 2026

| ID | Severity | Reproduction and correction | Status |
| --- | --- | --- | --- |
| RPT-01 | High | Category, merchant and group insights bypassed the financial projection used by the ledger. In a browser fixture, a CAD 87.50 shared parking advance reduced reported net spending from CAD 155 to CAD 67.50 and inflated refunds from CAD 20 to CAD 107.50. The insights now use the ledger's classified and scoped read. The portfolio of records in the fixture is preserved, including the signed bank amount and statement. The receiving and household charts and summaries agree with the ledger. The other owner has no ledger movement from that bank entry. See `scripts/entity-insight-review.mjs`. | Fixed in candidate. Running baseline still reproduces the defect. |
| IMP-10 | Medium | Five selected CSV mapping labels clipped at 390 px in the synthetic Rogers workflow. Narrow layouts now use a label beside one full-width mapping per row, with wrapping samples and shorter account and owner fallback labels. The browser verifies selected-text bounds in eight theme and width combinations, exact signed cents, source identity, explicit approval and replay. See `scripts/historical-import-review.mjs`. | Fixed in candidate |
| EXT-01 | Medium | Safari 27.2 WebDriver reported that Allow Remote Automation is disabled. In a native private window, the candidate nevertheless mapped, reviewed and approved one fabricated CAD −18.27 bank row. The confirmation showed one new row, the receiving owner could see it and the other owner could not. Playwright WebKit passed separate navigation and recovery checks. | Native desktop import verified. Native mobile and spoken VoiceOver remain open. |
| WEB-01 | Medium | Fresh source-mapped Firefox stress navigation, superseded reads and unreadable response recovery completed with zero page errors. The historical failure remains intermittent and unreproduced. | Open |

## Final acceptance gap closure

| ID | Severity | Finding and evidence | Status |
| --- | --- | --- | --- |
| IMP-11 | Medium | The selected CSV columns previously showed raw samples without the parsed date or signed amount. The mapping step now previews up to three rows with the same conversion and validation as staging. The browser verified sign changes, invalid mapping recovery, superseded responses, seven widths in both themes and one explicit CAD −42.10 approval. | Fixed in candidate |
| OPS-01 | High | The host SQLite backup omitted protected tax documents and their metadata. The preceding release failed the expanded restore fixture at the missing tax companion. The candidate backs up the tax folder and reopens its scoped metadata and exact PDF bytes in an isolated host and container restore. | Fixed in candidate |
| SEC-02 | Medium | Malformed JSON reached the generic server error path, which logged a parser error. Invalid JSON now receives a short 400 response, oversized bodies receive 413, and unreadable cookies do not establish a session. The API audit exercised anonymous session gates and representative profile, instance and resource boundaries. | Fixed in candidate |
| WEB-03 | Verification | Firefox exited during Axe evaluation of the mapping preview. The ordinary Firefox mapping, approval and replay workflow passed separately. Chromium and Playwright WebKit completed the full mapping Axe matrix. | Firefox automated scan remains open |

## Final release recovery rehearsal

| Case | Observation | Verification | Status |
| --- | --- | --- | --- |
| OPS-02 | IBKR Flex settings are stored beside SQLite. The backup captured the database and document folders while omitting the Flex connection file. | Include a private `.sqlite.ibkr-flex.json` companion when settings exist. The synthetic restore checks mode 0600 and matches the exact bytes. | Fixed in candidate |

## Mandatory workflow implementation

| Area | Change and verification | Status |
| --- | --- | --- |
| Docker context | Release builds use a checked commit archive. The synthetic canary test rejects committed protected material and verifies exclusion of local staging files. | Implemented |
| Bill history | Manual assertions and posted links can be corrected separately. Synthetic checks cover recurrence, partial payments, shared credits, and concurrent correction. | Implemented |
| Connected Flex | Manual and scheduled retrieval prepare pending drafts. The common approval path applies reconciled evidence after confirmation. | Authorized live connection verification remains open |
| Reports | Profile-owned configurations support in-place changes, copying and confirmed deletion. Stale edits are rejected. | Implemented |
| Protected tax documents | Details can be corrected, PDF bytes replaced and active documents removed. A synthetic restore reopened the updated version. | Implemented |
| Firefox mapping | The stable workflow passed computed contrast and accessibility-tree checks. The scoped Axe frame traversal still crashed on this Firefox environment. | Full Firefox Axe coverage remains open |

See [workflow behavior and release operation](MANDATORY_COMPLETION.md).

## Consolidated owner corrections

| Area | Verification and remaining evidence |
| --- | --- |
| Dashboard | The period summary stays fixed through hover and grouping. Weekly monthly views end at the observation cutoff. Explicit expense credits and shared payments have separate totals. The accounting source is required to distinguish an insurance reimbursement from an unspecified credit. |
| Net worth | Growth opens in a bounded dialog with account observations, attributed activity and individual differences. Reconciliation retains uncovered amounts. Missing statements and prices remain open evidence. |
| Bills | A shared transfer has one schedule and opposite personal directions. The posted side and the unverified counterpart stay distinct. Partial payments reduce the expected amount. Reversal retains the bank entry. Import feedback counts prior links for duplicate source rows. |
| Household settlements | The signed four-part receipt, later sender link, interruption, retry, stale revision and isolated backup restoration have dedicated synthetic checks. A second case reopens two obligations after an allocation is removed. |
| Transactions | Rule creation is available from the ledger and transaction detail. The searchable merchant selector supports a new name. The preview counts matches and actual changes. The sheet retains the original statement, credit type, allocation summary and explicit Save. |
| Acceptance | Physical-device, spoken VoiceOver, connected provider and independent owner checks remain open. Promotion requires the agreed release gates and separate authorization. |

## Remaining mandatory acceptance

| Area | Result and open evidence |
| --- | --- |
| Bills | A local PDF or image can be reviewed in Bills before creating a bill, changing one dated amount, applying a card statement, attaching the source or rejecting the extraction. The original stays retrievable by its importing profile. One approval can succeed per draft. A statement provides an obligation and a separate posted transaction supplies payment evidence. |
| Net worth | Recorded silver valuations must agree with both dated observations. Investment coverage shows matching-date estimates separately from recorded amounts. Missing basis and positions still require broker evidence. |
| Recovery | The backup includes loan evidence and the imports directory. A restored candidate must retain original documents, outstanding amounts, saved report revisions, tax versions and pending Flex reviews. Earlier releases can misinterpret partial payments. |
| Browser and release | Full in-page Firefox checks cover Bills, document review and Dashboard. The Transactions overlay still needs separate verification. Native Safari, physical devices, spoken VoiceOver, authorized providers and independent approval remain release gates. |

## Statement and household reconciliation

| Area | Verified behavior and open evidence |
| --- | --- |
| Dashboard | Growth breakdown expands inline with account reconciliation. The recommended order places Action Centre with Budget after Cash Outlook. Explicit layouts keep their saved order. |
| Investments | A reviewed statement can preserve broker-reported native basis and a reconciled closing NAV separately from execution history. Historical evidence leaves later positions intact. Unchanged shares and verified closing prices support period change independently of earlier cost-basis gaps. |
| Bills | The local reader identifies supported Canadian card statement layouts. Explicit review is required. A signed allocation can link an eligible scheduled household occurrence without posting a counterpart. |
| Acceptance | Native Safari, physical devices, spoken VoiceOver, authorized live integrations and independent approval remain open. |

## Investment evidence and mobile review

The expanded investment history stretched the document to 483 px at a 390 px viewport. The account now uses the available container width, with compact labelled values for trades and broker costs on narrow screens and native tables on wide screens. Execution rows use source identities to distinguish trades on the same date. The synthetic portfolio showed all prices, fees, cash values and gain percentages at seven widths with no clipped cells. The v329 worker replaces v328.

Native Safari verified inline growth, account reconciliation, existing and new merchant selection, a preview and explicit application. Repeat keyboard focus after Escape and the future CSV import. The native chooser kept Upload disabled in this run. Spoken VoiceOver, physical devices, live providers and independent review remain open.

## Owner-confirmed settlements

A dated bill or transfer can carry an explicit owner confirmation as of the review date. An undated one-time transfer retains its original schedule. The recorded bank evidence takes precedence. Bills and Calendar display the owner confirmation separately from bank evidence. Forecasts exclude the confirmed instance, while later occurrences continue normally. The Dashboard no longer requests confirmation for these covered items.

The synthetic regression checks scope, future dates, history, bank matching and actual cash. The browser review covered both personal views and the confirmed bill and transfer labels at 390 and 1440 px in Chromium, Firefox and WebKit. Independent acceptance and the production hold remain in effect.

## Household settlement rounding

The split editor supports one signed rounding difference below one dollar alongside scheduled household allocations. The bank total remains authoritative. Personal attribution includes this amount in shared payments while the original obligations retain their amounts. Unallocated differences remain visible. A synthetic browser save verified the receipt, the two closed occurrences and the rounding label at 390 and 1440 px. The regression also checks the personal residual, household coverage and spending.

## Net worth · Linked payments across reporting dates

The attribution model cancelled a linked card payment whenever both accounts were selected, even when only one side posted in the period. The model now checks both posting dates and includes a single visible side as a boundary transfer. A synthetic card payment verified the credit-only day, debit-only day and combined period in personal and household views. Each reconciled to zero unexplained movement with zero spending. The existing filtered-account and signed-settlement checks also passed.

## Imports · Card payments and older component rows

The Wealthsimple withdrawal format used a bank name without a card-payment suffix. The Rogers credit used an automatic payment label. The import now identifies both formats and links a unique posted pair in either order after approval. The check uses the issuer, ownership, signed cents and posting dates. Competing payments remain unlinked.

The Wealthsimple review now offers possible two- and three-row matches from the same account on the same or adjacent day. These groups require individual confirmation. Replaying an older component whose consolidation is recorded in the ledger history cannot add it again while the original parent remains active. Regression checks cover repeated amounts, source replay, stale previews and owner isolation.

## Dashboard · Inline growth layout

The default overview stayed at half width above expanded Net Worth because a nested relational selector was invalid. At 1440 px the overview measured 587 px against a 1190 px content area. The adjacent sibling selector now follows the open growth details directly. The browser regression checks full width on expansion and the original width on collapse. Explicit width preferences retain their existing selectors.

## December 28 acceptance

The recommended Dashboard uses a stable Net Worth row, always-visible signed components and a separate account evidence view. The new geometry test checks loading, period changes, selections, forecast actions, reminders, failures and recovery. The owner review remains open.

The ledger now exposes a scoped posting-status menu. The audit event preserves manual changes and bank confirmation retains the original authorization. An updated loan anchor preserves earlier installment observations. The outstanding evidence and native browser gates are tracked in [the acceptance ledger](FINAL_ACCEPTANCE_LEDGER.md).

## December 29 · Calendar, Bills, Budget and ledger

A saved bill confirmation could leave the payment dialog open. The editor now reloads the authoritative agenda after the write. Browser verification covered a saved confirmation, reopening, scheduling, cancellation and a four-part payment with an allocation-specific tag. Ledger text bounds now wrap within their cells at narrow component widths.

A later silver refresh used to remove the evidence for an earlier capture. The valuation path now retains the original dated quote and validates it against the original observation. Verified shared charges use the personal allocation for Budget, with funding and reimbursement evidence visible separately. The financial tests cover below-target and above-target bills, prior-period preservation and an undated external commitment.

## January 2 · Targeted production follow-up

| Issue | Correction and verification |
| --- | --- |
| Existing signed settlement failed to save | Scheduled transfers can retain Transfer or use the linked payment's configured purpose category. The same settlement validation preserves dates, direction, counterparties, expenses and cent limits. The transaction sheet brings the rejection into view and keeps the draft. |
| Rolling Net Worth dropped brokerage attribution | A saved Flex statement can substantiate both captured balances when its dated NAV, cash, posted activity and position evidence agree. Account reconciliation shows observation and broker dates and prioritizes accounts with residuals. December and annual reports retain their existing calculation paths. |
| Cash Outlook flagged unrelated bills | Missing accounts are evaluated against the forecast account's possible payers and outstanding occurrences. The forecast lists actionable gaps with the existing bill editor. Undated outgoing commitments are reserved separately, while undated incoming commitments remain outside projected cash. |
