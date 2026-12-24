# Technical debt

Pulse's [architecture](ARCHITECTURE.md) describes current ownership. The [product acceptance checklist](PRODUCT_ACCEPTANCE.md) tracks independent evaluation. The [product issue register](PRODUCT_ISSUE_REGISTER.md) keeps confirmed corrections, justified warnings and outstanding verification together. The [progress index](PROGRESS.md) and [Dashboard acceptance history](DASHBOARD_ACCEPTANCE.md) retain dated implementation evidence.

## Current engineering limits

| Area | Current boundary | Follow-up |
| --- | --- | --- |
| Imports | Server staging reconciles source rows and protects original statements, source identity, owner and amount. Repeated in-file source rows have distinct occurrence keys. A pending record requires explicit posted evidence. | Overlapping weak sources and changed authorizations require a manual match or separate-purchase decision. A file that repeats the same name and exact indistinguishable rows provides no further occurrence evidence. An amount linked to a split or settlement needs its existing allocation reviewed before replacement. |
| Reporting and holdings | Dated financial history may have incomplete comparable coverage or unrealized position evidence. Exact recorded values, calculations and residuals remain visible. | Review affected financial sources on a case-by-case basis. Preserve traceable assumptions. |
| Shared application and server | Typed feature lifecycles use stable HTML mount points and scoped requests. Express composes domain routes and SQLite. Some verified CommonJS models remain the source for operational and runtime callers. | Type or extract a boundary when an actual change benefits from it. Keep the existing request, storage and calculation contracts. |
| Action Centre | Unusual-expense detection excludes exact matched verified charges and actively flagged expenses. Routine stale balances keep their existing age threshold. | Consider better feedback after observing repeated low-value results in household use. |
| Backup | The isolated backup test restores SQLite and private attachment, import, Payroll and Investment document sidecars. | Verify the host's recovery configuration before large authorized imports. |
| Dense financial views | The shared native ledger uses TanStack Virtual. Long investment, account and payroll evidence retains purposeful density. | Use same-fixture input-to-paint, row count, restore position and browser traces to investigate a measured regression. |

## Phase 4 remaining migration and accounting coverage

This anchor remains for historical links. The browser migration and stylesheet retirement are complete. React features own ledger, imports, reports, investments and other workspace presentation. The typed shell owns route, session, owner and cross-workspace handoffs. The old public controllers and stylesheets and the flat server library directory are retired. The single Vite stylesheet, service worker and genuine native HTML controls remain in use.

## Application route and workflow inventory

The current direct and contextual workspace checks are listed in [Product acceptance](PRODUCT_ACCEPTANCE.md#workspace-checklist). Earlier packages and the [progress index](PROGRESS.md) preserve checkpoints by date.

## Authored stylesheet ownership after consolidation

The [component catalogue](COMPONENT_CATALOG.md#authored-stylesheet-ownership) records native financial controls, ledger stickiness, import comparisons, chart integration and responsive shell ownership. The final cleanup reduced Biome's 20 warnings to four. The following rules preserve application-wide browser behavior.

| Source | Active consumer and requirement | Alternative and retirement condition |
| --- | --- | --- |
| [native.css, visibility](../frontend/src/app/native.css#L40) | Route mounts, shell slots and native hidden import controls must stay out of layout and keyboard traversal while inactive. Flex and grid declarations would otherwise override ordinary hiding. | Browser-default hiding and a plain utility lose to component display rules. Retire this override after every host can guarantee hiding through its controlling component or the cascade. |
| [native.css, animation](../frontend/src/app/native.css#L73) | With reduced motion enabled, profile arrival and other animations, including pseudo-elements, honor the operating system preference. | Per-component overrides need complete coverage of authored and library keyframes. Retire the blanket rule only with equivalent verified coverage. |
| [native.css, transition](../frontend/src/app/native.css#L74) | With reduced motion enabled, the sidebar, buttons and overlays skip transitions even when their styles specify timing. | Setting motion tokens alone leaves literal durations and framework styles. Retire when the affected standard controls and application styles all honor reduced motion. |
| [native.css, scrolling](../frontend/src/app/native.css#L75) | With reduced motion enabled, document and scroll-container styles resolve to immediate scrolling. | A root-only default leaves independently styled scroll containers. Retire when every smooth-scrolling consumer honors the preference locally. |

## External verification and deferred improvements

Run native Safari, VoiceOver, an installed desktop or mobile PWA and other approved provider tests as separate evidence. Playwright WebKit and Axe results cover their respective engines and automated rules. Use the [current acceptance checklist](PRODUCT_ACCEPTANCE.md#external-verification) for blockers and the independent procedure. Avoid introducing speculative controls, research features or classifications until there is a concrete user need.
