# Engineering standards

## Adopted stack

| Layer | Standard |
| --- | --- |
| Migrated frontend | React, strict TypeScript, Vite, and Tailwind CSS |
| UI and server state | shadcn/ui on Base UI, Lucide React, and TanStack Query |
| Financial charts | Apache ECharts, with one shared runtime for migrated surfaces |
| Backend and persistence | Express on supported Node.js LTS, SQLite and incremental strict TypeScript at domain boundaries |
| Quality | Biome formatting, linting and import organization, TypeScript checking, Node test runner, Playwright, and axe-core |

See [architecture](ARCHITECTURE.md) for the current ownership boundaries and the [component catalogue](COMPONENT_CATALOG.md) for reusable implementations. Keep framework packages inside the feature that uses them. Add other tools from previously considered options only when the work needs them.

## Library-first development

Review the official shadcn/Base UI examples for anatomy, spacing, states and interaction. Compose the supported trigger, overlay, input, list and footer with shared tokens. The allowed default for a feature is existing components and Tailwind utilities. Inventory handwritten component CSS, specify its active consumer and remove it when shared composition covers the behavior.

Check the catalogue and official library components before implementing or changing a control. Reuse an approved component, configure supported props and variants, compose approved components and use Tailwind utilities with central tokens in that order. Extend a shared component only when its existing options cannot meet the need. A new component or handwritten CSS requires a documented gap in these options. Connect components through tokens and stable interfaces.

Apply this check when revising existing custom controls as well. Compare official supported [Badge](https://ui.shadcn.com/docs/components/base/badge), [Combobox](https://ui.shadcn.com/docs/components/base/combobox), [Sheet](https://ui.shadcn.com/docs/components/base/sheet) and [Base UI Collapsible](https://base-ui.com/react/components/collapsible) patterns for affected compositions. Retain a native or custom composition when it serves a specific financial or compatibility need and record the consumer. Evaluate adoption by keyboard behaviour, financial data integrity, interaction time and maintenance cost.

Use supported component composition and theme tokens for every modernized surface. Remove unused custom controls and handwritten component CSS once their callers migrate. Keep a justified exception traceable to its source, consumer, accessible behavior, verification and retirement condition. Evaluate complex table libraries against the source that performs filtering, sorting, paging, grouping, selection and persistence. Preserve server ownership of financial facts and measure representative interaction latency before adopting a second table state model.

Before adding a dependency, verify maintenance status, licence, accessibility, runtime compatibility, transitive dependencies, bundle cost, and known vulnerabilities. Use the package manager and update its lockfile. Reuse packages that already meet the need. For an adopted dependency record the use case and verification in the catalogue or decision log. Document justified deviations from the standard in the [catalogue](COMPONENT_CATALOG.md), with scope, reason, alternatives, verification and a retirement condition.

## API, state and integrity

Validate inputs at the server boundary, perform authentication and authorization on the server, and return stable, typed contracts with actionable errors. Keep financial rules and side effects in shared server modules. Preserve compatibility for live callers and existing records. Document and test any intentional contract or calculation change.

Store remote data in TanStack Query with keys that distinguish signed-in profile, owner view, date range and relevant filters. Cancel or ignore superseded work. Invalidate only affected reads after a successful write. Keep UI drafts local and derive display values from the current response. Prevent prior-scope values from appearing under a new scope.

Use integer minor units for arithmetic, stable identifiers, transactional updates, and replay-safe operations where applicable. Preserve import provenance and review state. Follow the [financial rules](FINANCIAL_RULES.md) and [testing standards](TESTING_STANDARDS.md) before changing persistence, reporting, or forecasts.

Run the project's configured Biome checks, strict type checks, build and relevant tests before handing off a change. Keep incremental migration gates in the [roadmap](ROADMAP.md).

## Ownership and exceptions

The [architecture](ARCHITECTURE.md) assigns ownership for features, shared primitives, routes and financial domains. Start with the catalogue, shadcn/ui, Base UI and installed approved packages. Check upstream behavior and accessibility before replacing a native or library pattern. Use native semantics for short lists, simple disclosures, labels and fields when they already satisfy the use case. For justified custom UI, record the unmet need, approved alternatives considered, accessibility coverage, owner and retirement condition in the [catalogue](COMPONENT_CATALOG.md). dnd-kit is the approved Dashboard layout editing implementation.

After a successful financial write, invalidate the signed-in profile’s affected report queries across overlapping owner views, discard superseded forecast responses and recompute each visible forecast surface. Reopening a surface should use the current inputs and fresh financial results. Keep hypothetical state local to the current owner scope and verify it survives same-scope recalculation. Use stable account IDs before legacy name matching.

## Cleanup and bundle measurement

Check imports and legacy consumers before removing code, CSS, dependencies or generated entry points. Preserve active typed handoffs and compatibility with existing records. Use comments to explain domain rules and interoperability constraints. Use the smallest stable upstream imports and measure relevant production assets in raw and gzip bytes before and after changes. Record which code is requested by the default route and identify costs paid only by optional views. Prefer shared renderers when consumers have verified equivalent behavior. Reject code-splitting changes that increase the default route payload without a demonstrated benefit.

Remove obsolete selectors and overrides in the checkpoint that retires their last consumer. Audit dynamic classes, focus and other interactive states, responsive states and both themes before deletion. Count authored files, selector entries and bytes before and after a cleanup and compare relevant synthetic screenshots. Keep theme tokens, global foundations and third-party integrations clearly owned. For each retained handwritten component group, document its active consumer, why approved variants or utilities are insufficient, whether the rule is legitimate or legacy and how it can be removed safely.

When evaluating a build warning, compare supported versions with a separate dependency installation and keep the original lockfile and dependencies available for exact-release verification. Test a chart import change against the actual registered series, renderers and interaction features, and measure loading on the same route and fixture. Align a local managed release with the verified container Node version through a Pulse-local binary when needed.

`frontend/public/` owns source asset bytes. Express serves these files at stable URLs. Keep the Express HTML document and PWA manifest and worker in `public/`. Vite owns `public/dashboard-assets/`. Review service-worker cache entries and preserved static URLs from an isolated production build, and keep synthetic artifacts outside the source tree. The application stylesheet entry imports foundations and feature-owned presentation, and the HTML shell links the generated stylesheet. Test retired URLs and old worker caches. Include the HTML entry during Tailwind scanning in local and Docker builds.

## Feature migration standards

Use `frontend/src/features/` and `backend/src/modules/` for active feature migrations. Move dependencies with their real owners, keep related calculations in one domain and use shared contracts only across genuine boundaries. Preserve legacy consumers until their parity checks pass. Record exceptions and retirement conditions in the catalogue and test directory moves through direct startup, packaged builds and the affected operational scripts.

Return actionable errors, validate financial scope and protect existing records. Store review presentation preferences independently from posted activity or financial reconcilers. Use synchronous, atomic persistence for an Action Centre state change, and invalidate the corresponding scoped report cache.

Use the existing server-side financial aggregations for reporting and table summaries. Consider a presentation library when its primitives simplify interaction, keyboard behavior or maintenance. Record the implementation actually imported by source, retained alternatives and retirement conditions in the catalogue. Assess lazy-entry bytes and shared compressed assets after adding or retiring a feature. [Component catalogue](COMPONENT_CATALOG.md)

Compile existing and new erasable backend TypeScript with `npm run build:backend`. Run strict frontend and backend checks with `npm run check:dashboard`. Verify the compiled CommonJS module from an isolated Express and SQLite runtime, including the production container. Keep source-only Node 24 entry points working where operational scripts invoke them directly. Verify private backup and restore before large imports, including source files and saved preferences.

### Table dependency evaluation

When evaluating a new table dependency, build a working isolated alternative. Keep the fixture, server pagination, renderer, editors, permissions and viewport equivalent. Report raw and gzip entry sizes and the deduplicated static module closure. Time page rendering, scope changes, loaded selection, open and persist, delayed errors and rollback. Keep the dependency out of the production lockfile while the evaluation is open. Attach enough source and run information for the reviewer to reproduce the comparison.

## Product-wide performance and ownership

Profile workspaces with comparable ordinary and stress fixtures. Record repeated cold and warm navigation, useful summary paint, interaction feedback, request counts and duplicates, backend duration and relevant asset costs. Distinguish provider latency from application latency. For ledger interaction budgets, report input-to-paint, driver wall time, loopback request-to-first-byte and targeted reconciliation separately. Target approximately 100 ms for routine interaction feedback, 150 ms for cached sheets, 200 ms for warm navigation, 500 ms for cached summaries and 1–1.5 seconds for useful cold workspaces when feasible. Preserve financial scope, source dates, error recovery and security while optimizing measured bottlenecks.

Keep frontend features and backend domains discoverable. Retire superseded classic controllers, dependencies and handwritten component CSS when the last consumer verifies equivalent behavior. Record necessary foundations, tokens, integration styles and compatibility exceptions with consumers and retirement conditions. Remove a handwritten rule when a shared variant or utility meets the same need. Keep native browser behavior, accessibility, library integration and financial geometry where they need explicit styles. Order generic selectors before state variants when the cascade permits. Document warnings that arise from deliberate precedence or from disjoint components, and keep their verification evidence.

## Product acceptance after modernization

Pulse serves the typed application and the single built stylesheet. Treat the migration history as historical evidence. Use the [acceptance checklist](PRODUCT_ACCEPTANCE.md) to verify actual workflows, reproduce defects and distinguish automated evidence from native browser and assistive technology results. Capture failing browser errors with the active route, browser setup, recent requests and stack. Use source maps in isolated verification builds. Carry prior findings into the [issue register](PRODUCT_ISSUE_REGISTER.md) and document verified constraints on remaining warnings. Preserve the [95/100 framework](ROADMAP.md#independent-acceptance-framework) and record the owner’s independent results separately.

## Verified checkpoints

Inspect Git status and the intended diff at each meaningful verified implementation boundary. Run the relevant verification, preserve unrelated user changes, and commit the completed work with a descriptive message. Push to the verified configured modernization branch and confirm the remote ref contains the intended commit. Record the local and remote commit IDs, or the precise push failure. Keep household databases, credentials, private evidence, temporary fixtures and review archives outside Git. Separate authorization is required for merges, deployment and destructive actions. Preserve remote history.
