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

The [component catalogue](COMPONENT_CATALOG.md#authored-stylesheet-ownership) records native financial controls, ledger stickiness, import comparisons, chart integration and responsive shell ownership. The five application-wide important declarations enforce hidden hosts and the system reduced-motion preference. The quality audit preserves necessary native input, keyboard focus, compact rail, chart and responsive conditional rules. It documents individual remaining Biome warnings with the matching selectors and reasons. Reevaluate a rule when its consuming component or verified behavior changes.

## External verification and deferred improvements

Run native Safari, VoiceOver, an installed desktop or mobile PWA and other approved provider tests as separate evidence. Playwright WebKit and Axe results cover their respective engines and automated rules. Use the [current acceptance checklist](PRODUCT_ACCEPTANCE.md#external-verification) for blockers and the independent procedure. Avoid introducing speculative controls, research features or classifications until there is a concrete user need.
