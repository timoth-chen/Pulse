# Architecture

## Frontend, backend and shared boundaries

Pulse uses one root npm project, one Express process and SQLite. The active organization is shown below.

| Location | Ownership |
| --- | --- |
| `frontend/src/app/shell/` | Shared React navigation, active route, browser session and owner scope, page title, theme and sidebar layout. The profile selector and its session state live at the shell boundary. |
| `frontend/src/components/ui/` | Styled library primitives |
| `frontend/src/components/financial/` | Shared CAD and Toronto calendar formatting, account and category identity, signed monetary fields, date/month controls, category selectors, financial metrics, disclosures and rows |
| `frontend/src/components/charts/` | Shared modular ECharts runtime, lazy chart presentation, legends, accessible values tables and generic financial chart options |
| `frontend/src/features/dashboard/` | Dashboard composition, widgets, reporting, charts, layout and feature styles |
| `frontend/src/features/cash-forecast/` | Shared Cash Outlook and Cash Forecast, scenario lifecycle, setup, comparison metrics and ECharts presentation |
| `frontend/src/features/bills/` | Bills agenda, filters, schedule editor, statement review and payment status |
| `frontend/src/features/transactions/` | Ledger lifecycle, saved filter context, scoped summary, transaction editor, direct expense capture, auxiliary tools, rules and purchase evidence |
| `frontend/src/features/categories/` | Category manager, parent and subcategory identity controls and explicit taxonomy changes |
| `frontend/src/features/budget/` | Scoped month selection and refresh, year review, summary, sections, progress presentation, direct amount and split editing, and the advanced allocation dialog. The existing Budget model supplies canonical figures. |
| `frontend/src/features/investments/` | Scoped portfolio cache and disclosure lifecycle, ECharts history and allocation, and evidence components. The existing portfolio models supply recorded value and funding series. |
| `frontend/src/features/payroll/` | Scoped year, employer and statement selection, expected and recorded pay, draft and manual review, matching and document handoffs. Statements and schedules remain owned by the Payroll domain. |
| `frontend/src/features/imports/` | File selection, setup, draft recovery, upload routing, history and explicit approval for transaction, investment, balance, payroll and receipt destinations |
| `backend/src/modules/reporting/` | Cash Flow and Reports aggregation, scoped route registration and typed saved configuration validation |
| `backend/src/modules/categories/` | Category identity resolution, settings, lifecycle and authenticated category routes. The shared classification and signed summary in `backend/src/modules/categories/categories.js` consume compiled identity when available and retain the source-only Node entry point. |
| `backend/src/modules/transactions/` | Ledger read and write routes, query, statistics, review, rules, attachments and transaction validation |
| `backend/src/modules/imports/` | File inspection, CSV staging, cleanup and AI routes, reconciliation, commit and upload history |
| `backend/src/modules/forecast/` and `backend/src/modules/bills/` | Forecast and bill routes, scheduling, projection and reconciliation |
| `backend/src/modules/dashboard/` | Dashboard reports, budget projection of Workspace data, spending pace and Action Centre conditions |
| `server.js` | Express composition, shared request and persistence bindings, remaining cross-domain routes and static serving |
| `backend/src/modules/loans/` | Scoped payoff and comparison routes, amortization plan and posted-payment ledger replay |
| `backend/src/modules/investments/` | Portfolio projection, holdings and document history, valuation and reconstruction, Flex imports, quote and silver provider adapters |
| `backend/src/database/` | SQLite schema, serialized records, transaction and revision authority, scoped alert preferences, backup and fixture lease guards |
| `backend/src/financial/` | Server-side financial rules shared across domains, including Canadian business-day calculations. |
| `backend/src/infrastructure/` | Local extraction tools for document and import processing. |
| `frontend/public/` | Source-owned logos, merchant marks, local fonts, background artwork and the review prompt served at stable URLs |
| `public/` | Express HTML entry, PWA manifest and worker, and Vite build output |
| `tests/` and `scripts/` | Domain and integration regressions, isolated fixtures and browser workflows |

Keep feature-specific files together. Use descriptive kebab-case filenames and TSX for JSX. Extract shared UI only when multiple features use it. Features depend on shared primitives and typed APIs. A backend module may contain its route adapter, domain logic, validation and persistence integration when those responsibilities exist. Prefer direct calls between explicit module entry points.

### Target structure

```text
pulse/
├── frontend/
│   ├── public/                 # Directly served, static assets
│   ├── src/
│   │   ├── app/                # Shell, routes and providers
│   │   ├── components/         # Shared UI, layout, financial, chart and form components
│   │   └── features/           # Dashboard, Cash Forecast, Bills, Transactions, Imports,
│   │                           # Accounts, Budgets, Investments, Savings and Reporting
│   └── tests/                  # When frontend-only suites warrant it
├── backend/
│   ├── src/
│   │   ├── app/                # Express composition
│   │   ├── config/             # Server environment configuration
│   │   ├── database/           # SQLite lifecycle and persistence
│   │   ├── middleware/         # Shared authentication and request policy
│   │   └── modules/           # Domain-owned routes, validation and calculation entry points
│   ├── migrations/             # When persistence adopts separately managed migrations
│   └── tests/                  # Domain and API tests as they move with their modules
├── shared/                     # Cross-boundary contracts and validation, when needed
├── docs/
├── scripts/
├── tests/
│   └── e2e/                    # Cross-boundary scenarios as the suites are reorganized
├── AGENTS.md
├── package.json
├── Dockerfile
└── README.md
```

Create directories when they have owners and contents. Place reusable hooks, services, types and styles next to their consumers until another feature needs them. Keep SQLite, credentials and financial calculations in server-owned modules. Root `shared/` is reserved for genuinely cross-boundary schemas, validation or contracts. Backend routes remain authoritative for validation and authorization. Financial display types can stay feature-local until a shared contract has a consumer on both sides.

For a verified existing-database restart, `PULSE_REQUIRE_EXISTING_DB=1` opens only an initialized, compatible SQLite database. Express tests its startup data updates against an in-memory copy and stops if any update is pending. Take and verify a private SQLite backup before switching releases. Set `PULSE_BUILD_REVISION` to the full commit ID used to build the served assets. `/health` includes the release when supplied. Normal first-run setup and subsequent authorized application writes use the existing storage contract. A verified local restart may set `PULSE_PROVIDER_STARTUP_DELAY_MS` for up to ten minutes so scheduled provider writes wait until the schema, revision and assets are checked. The delay applies to automatic vehicle checks and IBKR Flex only. It preserves saved schedules and leaves explicit provider actions available.

### Incremental backend TypeScript

Use strict TypeScript for new typed backend modules and convert existing modules with the feature that owns them when the module boundary is stable. Move and verify an existing domain first if relocation and conversion would make regressions hard to isolate. Introduce a separate strict Node/Express build configuration with the first runtime TypeScript module. Compile to JavaScript compatible with the current CommonJS entry point. Type the request boundary and explicit domain inputs first, validate received values at runtime, and preserve endpoint payloads and existing SQLite records. Continue to run the existing CommonJS callers and Node tests throughout the transition. Adopt a consolidated production build after verifying development, container and existing script entry points. Keep the Node entry point, data path and database bootstrap in place until their related migrations can verify those consumers.

## Browser runtime and retired entry points

Express serves `public/index.html` for sign-in and all workspace routes. The React shell renders shared navigation, the title, responsive navigation and profile controls. The typed sign-in lifecycle owns profile choice, credential retry, invitation redemption and profile arrival feedback. The typed browser session owns initialization, the signed-in profile, authenticated requests and the shared owner state. The Authentication backend domain owns the existing sign-in routes and strict credential and PIN validation service, with compiled and source-only entry points. The typed owner lifecycle owns scope initialization, preference application, scope revision checks, control masking, cache invalidation coordination and retry. The typed route controller delegates scoped workspace refresh through each registered feature entry. `frontend/src/app/shell/workspace-runtime.ts` registers feature entry, scoped refresh and cross-workspace actions. The typed layout lifecycle owns profile preferences for both sidebar and owner-specific Dashboard layouts. The typed Dashboard lifecycle owns lazy mounting, scoped invalidation, customization and cross-workspace actions. The React shell owns contextual action visibility, the compact action disclosure, and measured sticky-header height. Workspace action mount points stay in the navbar at every width. The signed-out theme control and signed-in sidebar theme control render in their own permanent hosts. The typed Accounts controls own search, sort, filter state and the anchored popover. The typed Accounts roster and charts share that state. Route entry and account-detail rendering explicitly update it. Vite emits stable bootstrap, shell, session, Dashboard, Forecast and Bills resources needed by the application or the PWA precache. The other workspaces load through their owning dynamic imports. The generated directory is `public/dashboard-assets/`. App-owned theme tokens feed Tailwind with the `tw:` prefix and existing shared control styles.

| Active runtime boundary | Current consumers | Preservation requirements |
| --- | --- | --- |
| HTML mount hosts and authored global styles | Express document and shared foundations. The bootstrap, session and feature lifecycles are in `frontend/src/`. | Maintain URLs, sign-in, owner transitions, keyboard access, theme and saved preferences. |
| Dashboard, Forecast, Bills and Reporting | Typed feature lifecycles own scoped cancellation, invalidation and evidence handoffs. Calendar and Budget use the shared Bills lifecycle for statement and editor requests. | Keep compact and full forecasts in sync with the existing financial model. |
| Transactions, Categories and Imports | Typed workspace lifecycles open shared native tables, anchored choices, the Transaction Sheet and the existing financial approval controls. Imports loads on route entry or from an upload action. | Confirm review, provenance, duplicate handling and scoped refresh after writes. |
| Accounts, Payoff, Budget and Investments | Typed lifecycles own the valuation editors, report scopes, loan previews, plan edits and portfolio evidence. | Preserve recorded value, financing, history, and explicit Budget approval. |
| Settings, Financial Analysis and Tax Documents | Profile-bound settings, scoped snapshot preparation and Reports document review. Reporting owns tax document validation and private sidecar persistence. | Preserve the request, credential and owner boundaries. |
| Assets, manifest, service worker and Vite outputs | Express serves source assets from `frontend/public/` at existing URLs. Vite owns generated assets in `public/dashboard-assets/`. The PWA manifest and worker are directly served from `public/`. | Exercise old cache upgrades, production builds and Docker when changing static paths. |
| Account and Imports domains | Accounts owns overview, historical evidence and vehicle valuation adapters. Imports owns balance staging, list and approval, including the module used by setup and Upload History. | Keep read scopes, explicit approval, rollback and existing record formats stable. |
| Savings domain (`backend/src/modules/savings`) | Owns goal and scenario route registration, typed allocation and purchase preparation, goal events, Cushion calculation and scoped forecast handoff. | The generic CRUD and persistence composition remain shared with the Express entry point. |
| `server.js` | Express and SQLite process entry, middleware, existing authentication and shared record operations, route registration, static serving and shutdown. | Keep compatible endpoint and storage contracts. Domains own scoped handlers and calculations. |

`shared/budget-expense-sections.mts` owns expense partitioning for Budget, Dashboard and flexible-pool calculations. Vite includes this typed model in the Budget lifecycle. The server uses the same model from its Dashboard summary and flexible budget pool. The typed Budget review lifecycle owns scoped source approval, expense drill-down, group order, contribution linking and allocation removal. It checks the profile, month and active route around the existing server requests. The Dashboard section of preferences saves independently of sidebar preferences. TanStack Query keys include signed-in profile, owner and report parameters. Action Centre presentation preferences are persisted separately from financial records.

## Shared Cash Outlook and Cash Forecast

Both views use the same scenario, selected scope, duration state, `/api/funds-setup/check` result and ECharts runtime. The server starts from the selected funding account and reconciles posted and estimated movements before calculating baseline and hypothetical scenarios. See the [financial rules](FINANCIAL_RULES.md).

The feature lifecycle lazily mounts the shared forecast, refreshes the active route after financial writes, rejects superseded route and owner requests, and rolls the date. The feature coordinator shares its typed queries, purchases, comparison metrics and chart across two mounted React surfaces. Cash Forecast adds the cash timeline, individual paycheque exceptions and setup. The reused server engine independently executes the baseline and hypothetical scenario. Scope changes invalidate in-flight projections and clear active scenarios.

Bills uses the same agenda and statements for its workspace and Dashboard. It refreshes scoped queries and notifies the forecast and Dashboard after writes. Budget retains the existing authorized shared-bill editor handoff. The root Express composition still owns generic CRUD and authentication. The CommonJS forecast and Bills modules were relocated together with their consumers and independent tests. A runtime TypeScript conversion was deferred to a separately verified increment under the policy above.

Occurrence pricing lives in the Bills domain. Calendar and Cash Outlook consume the dated amount and outstanding payment state emitted there. The Bills e-transfer list consumes the same schedules as Calendar. The shared Calendar and Bills editor uses the common schedule model, with account and owner access validated by the existing server routes. Scheduled claims and bills continue to use the existing settlement records.

## Dashboard customization boundaries

The Dashboard feature uses a named container and CSS Grid for widget placement. Individual panels use their own measured container for internal layout. The preference model shares supported widths with the editor and the server validator. Unsupported saved settings fall back by widget while preserving valid order, visibility and detail preferences. The forecast bridge keeps the same mounted forecast surface when its Dashboard presentation becomes hidden or moves.

## Calendar and scheduling boundaries

The Calendar React workspace renders month navigation, dated lists and unscheduled transfers. Its TanStack Query keys include profile, owner view, month and as-of date. Calendar and Bills share the transfer editor, dated amount form and payment confirmation dialog. Planned transfer dates, recurrence, account eligibility and linked obligations still use the existing Express and SQLite rules. The classic shell adapter supplies shared navigation, invalidation and calendar export. A manually asserted bill payment is distinct from a posted matched payment on both surfaces.

## Accounts and Account Detail boundaries

Scoped Accounts, Account Detail and activity options are read through one profile-and-owner TanStack Query client. Accounts renders groups and visibility controls in React. Account Detail shares the semantic transaction table, anchored inline editors, category identities and Sheet with Transactions. Account-specific filters are stored per profile, owner view and account. Balance performance and history render as an ECharts series and an accessible table over existing dated balance records. The typed Accounts lifecycle owns overview reads, chart switching, net worth export and account editing. The typed Payoff lifecycle owns loan reads, previews and editing. The typed Account Detail lifecycle composes observed balance corrections, loan projections, credit statements, rewards, vehicle evidence and the shared transaction ledger. The remaining Investments renderer connects through its scoped evidence handoff.

## Budget Workspace boundaries

React owns planning month selection, scoped monthly and yearly reads, the summary, year history and the inline allocation and share forms. Inline changes keep the owner and month active at the start of the edit and write through the existing atomic endpoints. Multiple allocations and bill shares use an explicit confirmation. The typed Budget feature owns the category plan projection, quick and advanced allocation, source review, repayments and scoped group ordering. The Budget route uses the shared server partition model and existing API contracts. The budget figures remain authoritative in the existing Express and SQLite contracts.

The Investments feature owns its historical valuation, funding and portfolio-allocation models in `history-model.mts` and `portfolio-composition.mts`. The lazy portfolio presentation uses the same models for portfolio and account views. The server remains responsible for recorded balances, financial activity and provider provenance.

## Transactions and Imports boundaries

The typed Imports destination lifecycle resolves the importing person, scoped accounts and receipt lookup. It ignores responses after a newer destination, route or owner scope takes over. The typed Imports workspace mounts setup and staged review and passes financial files to the selected destination through explicit callbacks.

Imports setup stores destination, importing person, account, owner override and CSV interpretation in typed feature state. The file input and shell still delegate to destination workspace callbacks. The investment-import dialog receives a staged source and an explicit commit callback. A statement, position list and bank transaction draft each retain their own established server commit paths.

The Imports domain owns source matching, capture reconciliation, staging, cleanup proposals and commit. Transactions owns ledger query and statistics, transaction create, edit, delete and review, split validation, rules and attachment routing. Express keeps authentication and database persistence at the composition root. Explicit owner scope applies to transaction writes, including split and delete. Edits validate before changing the stored record.

The React ledger and summary consume one scoped server response. React owns facet and date-filter interaction, rendered selection, individual review buttons and bulk confirmations, searchable inline editing, transaction editor fields, split drafts, existing-transaction rule preview and confirmation, and expense capture. The split preview and final save share the existing server rules. The typed ledger workspace manages page reads, request scope and targeted row reconciliation. The ledger prefetches one profile-and-owner TanStack Query cache for merchant and account options. Opening a selector uses that cache without subscribing every row. React owns column preferences, the Sheet layout and fields, receipt upload, saved filter management, shared contribution confirmation, in-Sheet transfer and shared purchase forms, and rule condition editing. The typed detail session tracks the selected record, scope and nested React mounts. The typed detail request adapter owns transaction writes, attachments, contribution links and relationship requests. The typed ledger host mounts the table, summary, date, facet, saved-view and bulk controls. It owns filter input binding, selection, paging, the scroll sentinel, and the edit-to-reconciliation handoff. Route exit and owner transitions clear open filter controls. The filter controller restores saved views, validates legacy facet payloads and binds the pending-summary control. The typed filter lifecycle owns the underlying values. Authenticated requests come from the shared browser session and stable toolbar mount points live in the HTML document. The typed Sheet host composes the layout, splits, attachments and financial relationships. The typed shell supplies navigation, entity and profile scope callbacks. The typed Sheet owns the scoped tag catalogue and tag draft, and submits the assignment through the transaction write route. Account Detail shares the React ledger inline editors. A scope change clears the ledger and its editors. Bulk writes and manual expense capture are domain routes in `backend/src/modules/transactions/`. The typed transaction rule lifecycle owns editor and existing-row preview requests, scope and route cancellation, saved-rule refresh and the post-edit suggestion. The typed expense lifecycle owns scoped account and category choices, receipt preparation, capture submission, remembered payment account and refresh handoff. The shared shell supplies authenticated requests and navigation.

The retired split card, hidden transfer form and direct-entry submission previously lived in `public/app.js` and `public/index.html`. The React direct-entry form uses the shared date, category and signed currency controls and opens through the global Add action or Account Detail. `features/transactions/navigation.ts` resolves Transactions paths and owns the selected Sheet history and return path. `ledger-filters.tsx` builds query parameters from the current controls and renders removable chips. The application router delegates through scope-aware readers and shell callbacks.

React owns the step indicator, CSV column and investment account mapping, duplicate and capture reconciliation decisions, row inclusion, inline draft corrections, cleanup review controls and final submit with an actionable retry state. React renders Upload History and a paged staged table over the typed draft projection. `stage-flow.mts` provides counts and batch eligibility. `wizard-state.mts` owns transitions, mapping invalidation, draft adoption and the active operation. The typed wizard host owns file selection feedback, stage advancement and the React footer, including the approval and recovery control. Typed Imports composition supplies destination and interpretation controls, and the shell supplies scoped requests and destination refresh. React owns connected AI consent, availability, retry, merchant lookup sources and screenshot verification. The server validates cleanup proposals before staging the whole batch. Draft UI clears when the owner changes.

CSV inspection is reused during a single upload when the selected file and header setting agree. The typed upload module owns reading, inspection, file routing and encoding. `features/imports/workflow.tsx` owns final approval, commit recovery and the committed CSV or investment activity destination. It calls the existing Accounts, Investments or Transactions navigation through typed callbacks. A preparation result advances the workflow only when it matches the profile, owner, file and relevant mapping. Destination approvals report completion explicitly.

Imports uses one Upload History view. The hidden transaction-only history and its secondary file-upload entry have been removed. CSV and screenshot drafts refresh the unified history.

Bill occurrence urgency is a read model in `backend/src/modules/bills/priority.js` and `schedule.js`. The Dashboard, Bills, Calendar and Action Centre receive the same occurrence state and label. Calendar keeps chronological placement. The forecast continues to use the existing settlement and outstanding amount engines.

The runtime TypeScript ledger module is `backend/src/modules/transactions/ledger-page.cts`. The strict backend configuration compiles it to `backend/dist/modules/transactions/ledger-page.cjs`. After applying owner scope and filters, the CommonJS read route delegates sorting, CSV serialization and pagination to it. Export source identity is resolved once through a transaction ID lookup. Node 24 can load the erasable source directly in a source-only checkout. The production build and Docker use compiled output. Transaction writes and import commits retain the existing authorization and persistence boundaries.

## Signed reconciliation and personalized reporting

History reads derive account coverage and recorded position from dated account snapshots. Net Worth evaluates the existing claim and occurrence engines for independent opening and closing shared balances. Account-filtered reporting uses the selected account boundary. Household totals eliminate reciprocal claims. Money owed and Bills retain the effective dates of both creditor-confirmed adjustments when a no-cash offset is reversed.

The Categories domain owns its API routes, taxonomy mutations and strict TypeScript identity resolution in `backend/src/modules/categories/`. It resolves parent families and inherited subcategory shades with saved overrides. The existing CommonJS classification and signed summary in `backend/src/modules/categories/categories.js` use the compiled resolver in packaged builds and the native Node source when no build is present. Finance calculations derive transaction kind from the classification contract. React displays category, account, merchant and owner identity through the shared financial identity components. The lazy glyph entry renders the same category icons in the existing Budget host. Cash Flow and Reports share the lazy category breakdown in `frontend/src/features/reporting/category-breakdown.tsx` and share the signed cent aggregation in `backend/src/modules/reporting/cash-flow.js`. The typed Reporting workspace owns the timeline, filters, report drill-down, Sankey composition and navigation.

Imports keeps typed destination and file state. Its lifecycle coordinates native file selection and typed shell callbacks for each cross-feature handoff. The typed commit coordinator resolves an ambiguous result by reading the same scoped draft. SQLite owns the atomic commit and prevents a second ledger import.

The Transactions write boundary validates all parts before saving a parent and its audit event. Bills derives paid status and outstanding amounts from authoritative allocations and legacy verified matches. The existing reimbursements collection holds one-off and off-ledger obligations with audited adjustments. Money owed consumes dated shared Bills occurrences and one-off records. A paired transfer keeps one settlement source. Cash Outlook reads posted sums and unsettled schedules. Each relationship retains its source identifiers and date.

`backend/src/modules/accounts/net-worth-attribution.js` consumes the same scoped balance history as the account overview. It reconciles known cash and investment activity, then returns the residual and coverage. Accounts and Dashboard use the same attribution component. Dashboard preferences persist by profile and selected owner view, independently of financial records and the sidebar.


### Route dispatch and Investments portfolio

The shell’s `frontend/src/app/shell/routes.ts` owns route paths, deep-link classification and URL construction. `route-controller.ts` owns browser history, navigation cancellation, workspace activation and lifecycle dispatch, account and ledger route entry and scoped deep-link reads. `workspace-runtime.ts` composes the route controller with typed feature lifecycles and explicit request, navigation and state callbacks. Route restoration enters the correct feature directly, avoiding a redundant ledger or account overview request. The server still maps deep links to the HTML shell.

The Investments view's portable read projection lives in `backend/src/modules/investments/portfolio.js`. The route reports scope and projection timing. The typed Investments reader uses profile and owner query keys, a 15-second freshness window and explicit invalidation after eligible writes. Navigation paints typed recorded portfolio totals before lazily building account details. Typed account disclosures retain expansion through a scoped refresh. Base UI tabs retain the history panel and render allocation from the existing authoritative model. Quote refresh and IBKR configuration use separate actions. The typed Investments workspace owns holding, cash, alternative asset, price history and reconstruction editors, and accepts a staged import from the Upload Centre. Portfolio and Account Detail share the same lazy account evidence composition. The existing financial engines serve dated holdings, funding and reconciliation. The typed Investment Cash Editor owns dated cash entry. The portfolio projection resolves a unique name-only legacy holding against the complete account registry and then checks the visible account scope. The stored record and valuation remain authoritative. See [financial rules](FINANCIAL_RULES.md#legacy-investment-holding-attribution).


### Financial tools, authentication and recorded observations

The financial tool calculation model is `frontend/src/features/financial-tools/model.mts`. Its inputs and results retain the existing tax-rate and payroll evidence rules. The calculator, cushion, snapshot and tax document views use typed feature components and the authenticated routes; settings and sign-in retain a small session and route adapter. The account observation correction boundary is `backend/src/modules/accounts/historical-observations.js`. It permits only prior stored observations visible in the account history, and checks owner scope, original timestamp, expected cents and correction revision. It updates the recorded value with a previous-amount audit, preserving its source identity, date, current balance and anchor. Transaction-ledger, payment-ledger and synthesized chart points remain calculated. Receipt and retail evidence use the existing purchase metadata field and normal transaction Sheet write route.

Shared financial presentation and chart consumers now import directly from their owning component boundaries. Dashboard retains its report-specific projections, widget navigation and composition. Accounts, Investments, Payroll, Bills, reporting and calculators use the same shared formatting and chart runtime. The shared financial identity components render category glyphs in the typed features.

Calendar uses the typed feature lifecycle for owner and month reads, transfer editor cancellation, explicit bill and transfer writes and iCalendar export. The Bills domain owns Calendar routes and the scheduled-transfer calculation service in `backend/src/modules/bills/`. Bills and the forecast funding model consume the same service for transfer occurrences and linked obligations.

Entity insight evidence and its lazy chart module start concurrently with the ledger read from the same filter snapshot. The insight commits after the scoped ledger catalogue is reconciled, and a superseded or rejected ledger request invalidates the paired evidence presentation.

The Transactions auxiliary lifecycle owns selection, scoped category and rule lists, money owed, transfers, purchase evidence and export. The Manage menu, Categories manager, rule list and movement panels load independently. The Imports review lifecycle owns staged summary and preview mounting, reads and draft patch ordering for the selected importing person. The typed Imports workspace owns selected file, selected person, setup, duplicate and cleanup decisions, explicit approval and destination handoffs. The browser bootstrap starts the existing typed session and lazily loads the shell. The shell uses a shared authenticated request port that dispatches financial refresh after successful writes. The case of concurrent row and proposal changes is verified against one staged snapshot authority. The unused category glyph portal and native category selector adapter are retired. Transactions retains the hidden native category filter field for compatibility with its typed filter lifecycle and existing navigation callers. The typed selectors own visible interaction and category search.

## Asset ownership, financing and contractual commitments

The next asset increment extends Accounts, Loans and Bills. Existing `other` accounts already represent recorded non-cash asset values, and vehicle evidence applies a dated observed value through the existing account valuation workflow. Loans carry recorded principal, APR, payment dates and principal reconciliation. Bills already support start/end dates, recurring occurrences, `linkedLoanId` deduplication, and independently confirmed budget payment percentages. Savings Goals and purchase scenarios already distinguish earmarked funds and hypothetical cash events from recorded assets.

The remaining boundaries are explicit asset identity and financing relationships, reporting ownership allocation, and lease contract evidence. An owned vehicle or property remains an `other` account with optional typed asset metadata and an authoritative dated account balance. Multiple loans may reference the same asset by stable account ID. The loan retains its full recorded principal and its own contractual borrowers and payment schedule. A lease is a dated recurring Bill, with contract identity, provider and any optional buyout information. Its schedule remains the authoritative commitment. An optional buyout is informational or a separate purchase scenario until explicitly acquired. Ownership and liability reporting shares are validated against household profiles and total exactly 100%. Bill payment percentages continue to use the existing Budget allocation and actual settlement evidence.

Personal Net Worth reporting must allocate recognized asset and liability values from explicit recorded shares, using integer cents and a deterministic residual allocation. Combined household and joint reporting retain each recorded asset and debt once. The actual account and loan detail always retains the full recorded balance. Historical attribution requires the ownership information recorded with its observation. Existing joint records without configured percentages retain established behavior and are identified as having no explicit allocation. No historic percentages, purchase prices or provider valuations are inferred. An ownership allocation update does not post cash or change the original statement balance. Shared payment schedules, actual contributions and reimbursements continue to reconcile through the independent Bills, Budget and shared obligations engines.

Use the existing account, loan, observation and bill routes for persisted financial records. The Accounts module registers overview, detail and historical correction routes and owns period normalization, the Overview projection and observation evidence. Express supplies the current scoped data and persistence callbacks. Keep frontend asset metadata and contract controls in Accounts, Debt Payoff and Bills. Reuse the established purchase and savings scenarios for future down payments. Changes require synthetic verification of existing and new scopes, historical observations, explicit links, lease maturity, loan reconciliation and actual-versus-planned Net Worth before expanding the workflow. Do not automatically migrate existing household records.

The implementation resides in `backend/src/modules/accounts/asset-ownership.cts`, reused from the existing account, loan, Bill, valuation history and Net Worth routes. Account Detail exposes the scoped asset position with linked principal, estimated equity and valuation evidence. Accounts and Debt Payoff reuse shared participant and percentage fields. Bills uses distinct lease contract metadata and the existing authoritative recurring schedule. The linked loan schedule authority is retained across owner scopes for deduplication even when that view does not contain the payer’s bill. Future purchases remain in the existing Cash Outlook scenario and Savings Goals workflows. The browser lifecycle still supplies the named Accounts and loan editor hosts; no migration of stored records is required.

Future vehicle and property purchase assumptions may be saved on the existing Savings Goal as optional `purchasePlan` metadata. The goal’s amount and date are the down payment and planned acquisition date. Expected purchase price, optional lender rate, financing term and entered payment estimate remain scenario inputs. The goal’s linked savings account remains its allocation reference. The typed Savings lifecycle opens Cash Outlook with a temporary, goal-identified down-payment simulation using the configured cash funding account in the same profile and owner scope. Repeated previews replace the same goal’s simulation. The horizon extends within the existing one-year forecast limit when required. An absent setup retains the pending preview until the user saves the setup. These operations use the existing forecast purchase projection and do not create a loan, owned asset, bill or ledger record.

## Backend domain ownership

The flat server library directory has retired. Accounts owns account identity and ledger synchronization. Bills owns card dates, statements and payment migration rules. Budget owns allocations and estimates. Payroll owns records, local extraction and forecasting. Movements owns transfers and claims, Transactions owns splits and Chexy fee allocation, and Planning owns planning and scenario models. Authentication and persistence retain their existing settings and schema contracts. The profile and layout API lives under the application scope boundary. The browser and backend share the category emoji registry and cent allocator through `shared/`.

The relocated CommonJS implementations retain the existing Node 24 source path, financial arithmetic and operational callers. Established strict TypeScript request and domain contracts stay with their owners. Move or type a shared contract when a live boundary benefits from it.

## Browser stylesheet entry

The HTML shell loads the Vite stylesheet before bootstrap. The application theme imports the owned browser, shell, financial and feature styles. Express serves generated CSS at `/dashboard-assets/dashboard.css`. The public `/styles.css` and `/pulse-design.css` resources have retired. The worker precaches the single built stylesheet and upgrades previous installed caches. Docker includes the HTML shell in the build stage so Tailwind sees utility classes on static feature hosts.

## Browser session ownership

The `session` entry owns authentication startup, sign-in handoff, profile state and the authenticated request policy in `frontend/src/app/shell/browser-session.ts`. The typed shell, owner lifecycle and request transport read the same owner scope and version. An owner change can supersede an in-flight scoped read or preview. Writes retain the scope captured when sent and are never automatically repeated. Typed feature lifecycles read the signed-in profile and owner scope and refresh through the shared post-write policy. The service worker is the sole authored script in root `public/`. The classic browser controllers, flat server library directory and two public CSS entry points are retired.
