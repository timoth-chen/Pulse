# Interaction standards

## Purpose and common actions

Keep a visible control, heading, icon, divider or status only when it helps the user understand the state, navigate, act or avoid a financial mistake. Give common tasks a direct path of approximately three meaningful interactions from the relevant starting point. Treat opening a menu, selecting an item, applying a preset and confirming a change as meaningful interactions. Record the start state, actions, result and reason for longer paths when testing. Preserve explicit consent, confirmation, duplicate resolution and validation where extra steps protect financial records.

Keep global navigation and owner scope in the shared navbar. Place search, filters, sort and column controls at the table. Show selection count and bulk actions after selection. Use recognizable icons with accessible names for open, edit and drill-down actions. Keep searchable choices grouped when the grouping helps selection. Show the current value, empty and error states, keyboard navigation and focus return.

Lead a transaction detail surface with editable name, signed amount and current account, then the fields used most often. Place original source metadata, relationships and advanced actions in labeled disclosures or contextual menus. Keep one visible primary save action and keep unsaved changes together. A split draft shows the original total and reconciliation status, with the remaining amount while the draft is incomplete. Keep part owner, category and signed amount together and confirm replacing saved parts. Offer a relevant Chexy preset directly with its rate visible and allow amount, category, owner and note corrections before saving.

Give a Bills row recognizable category identity, date, payment account, signed amount and direct payment and amount actions. Omit statuses already conveyed by a section. Use a check for eligible payment confirmation, a pencil for amounts, and an ellipsis for secondary actions. Give icon-only actions accessible names and tooltips. Use concise text for card-payment review when the workflow differs from recording a payment. Use a compact anchored editor for a dated amount and a Sheet for schedule fields. Use the shared confirmation for Bills and Calendar. Offer E-transfers in Bills with the existing Calendar editor and clear views for one-time, recurring, unscheduled and settled entries. Import progress uses explicit completed, active, upcoming, attention and failure states. Read the CSV once for the inspection step when its header setting and owner still match.

Use [catalogued](COMPONENT_CATALOG.md) controls and native behavior for focus, keyboard, touch, selection, dialogs, dismissal and date entry. Give controls accessible names, predictable tab order and visible focus. Restore focus when removing a focused item. Provide clear empty, loading, stale and error states. Use polite announcements for asynchronous results.

Keep historical reporting dates separate from future forecast start. Compute previews from one input state and ignore superseded responses. Keep color and motion supplementary. Respect reduced motion and use brief, targeted transitions only. Test narrow and wide layouts and both themes.

Equivalent views share draft values, forecast period and financial results. Keep payment-account identity attached to each row and remove stale impact labels while updating. Keep input focus during recalculations and disclose payment details on demand. Use short status text for buffer and completeness, with critical warnings visible beside it. Test account changes, removal focus, keyboard editing, touch and date controls across both views.

On the Dashboard, preset changes apply immediately. Custom ranges require explicit submission. The view distinguishes dates still loading, unavailable reports with a retry, and empty histories. Dashboard layout changes are applied on save. Use pointer or touch drag, Up and Down on a focused reorder handle, or the explicit Move up and Move down buttons. Keep focus on the moved item and announce its new position.

## Two-action ledger editing

From a visible editable merchant, category, account or owner cell, open its anchored searchable selector and choose an existing value. Optional typing narrows the options. Selection closes the menu, submits just the changed field and keeps the current table view and focus. Clearly distinguish creating a merchant alias. Complex writes such as split drafts, amounts, bulk edits, rules, attachments and import commitments keep explicit confirmation.

Display merchant and category changes while the request is pending. Keep recorded account and owner identities until the server confirms their scope and classification. Announce pending and failure states, roll back rejected edits, and offer a retry. Serialise writes to the same row and permit independent rows to update separately. Refresh the affected row, filtered counts, totals and downstream financial views. If the edit changes membership of the current filters, explain the row's removal.

Keep Cash Outlook disclosure controls together above the content they toggle. Opening a disclosure keeps all trigger positions fixed. Use the same header, scrollable body and persistent footer anatomy for transaction Sheets. Group frequently edited fields before supporting evidence and advanced actions.

## Accessibility acceptance

Migrated UI must meet [WCAG 2.2 Level AA](https://www.w3.org/TR/WCAG22/). Verify visible focus that stays reachable around sticky UI, sensible focus return, keyboard and touch operation, labelled inputs and errors, and adequate contrast in both themes. Give drag actions an equivalent single-pointer control. Use 44px touch targets as Pulse's control baseline, with applicable WCAG minimums checked separately. Supply text or table equivalents where charts convey financial decisions. Check reflow and browser zoom, reduced motion, and status announcements through the [browser workflow](TESTING_STANDARDS.md#browser-and-accessibility-verification).

## Global navbar

Keep the page title and primary actions on the shared navbar. Put secondary Dashboard actions such as Calendar and Customize in an accessible overflow menu when space narrows. Use an associated header row for reporting controls that need room. Keep feature controls such as Cash Outlook duration and purchase simulation in their own card. Use a visible keyboard focus indicator, accessible names on icon-only actions and focus return on dismissal.

The financial scope selector is the rightmost control in the top navbar. Use a single-selection Base UI Toggle Group with the configured profile names and a text-labelled combined household choice. Show the current choice through pressed state, border and text weight. Support one-click selection and arrow-key focus. Collapse secondary page actions first. Use the Base UI radio menu as a fallback when available space or the number of profiles makes direct choices impractical. The menu trigger displays the current scope, including long names. Preserve the separate authentication command for switching sign-in identity. Keep the scope controls active while masking financial values, old account options and simulations during transitions.

## Financial lists and alerts

Use native list semantics and a common row composition. Put the primary label and secondary metadata on the start side, and align tabular amounts and supporting values to the end. Use minimum touch targets, content-driven row heights, strong wrapping and thin separators. Apply background changes to hover and focus states. Use contextual text links for navigation and semantic buttons for changes or in-place actions. Match title and link alignment across cards.

Use the shared native disclosure with a Lucide chevron for supplementary items. Keep time-sensitive statements first and visible individually in the Action Centre. Send each statement to its existing Bills review and send flagged transactions to the existing Transactions review filter. If the Action Centre is hidden, show a compact link to urgent statements on the Dashboard. Reconciliation or shortfall warnings stay with the affected projection.

The default Action Centre shows outstanding work and grouped balance reminders. Keep generic expense outliers outside the Dashboard presentation. “Snooze 7 days” defers a balance reminder until the displayed date. Snoozed balance reminders stay accessible through a disclosure with Restore. Save state per signed-in profile and owner scope. A source correction removes a resolved issue. Relevant condition changes can reopen an item. Preserve keyboard focus and announce state changes. When the list is clear, use a natural-height status in the default composition.


When a purchase scenario is active, compare before and after amounts supplied by the forecast for each affected milestone. Give the two low dates individually if they differ. A single shared date is enough where both projections use it. Keep each currency amount intact. Show opening cash and the close of the first day separately when that day includes scheduled activity.

## Forecast and Bills interactions

Cash Outlook and Cash Forecast share the active scenario and comparison labels. Keep purchase creation, editing and removal inside the scenario section. Put account, payroll and recurring flow settings in the Advanced setup dialog. The detailed view has expandable event and paycheque records.

Bills puts Add bill and Filters in the shared navbar. Bill details, inline editing, amount checks and payment status stay with each obligation. Statement review from Dashboard focuses the matching amount review action. A scoped view change clears prior results before the new owner data loads.

## Shared financial forms

Use a visible label and a calendar-day value for shared financial dates. Support keyboard calendar navigation and direct date entry, visible limits, invalid-state feedback and focus restoration. The shared picker operates on ISO day strings and uses Toronto to define today. Keep native dialogs where a compatibility bridge still owns modal lifecycle. [Component catalogue](COMPONENT_CATALOG.md#shell-bills-and-forecast-controls)

Use a labelled cent-precision currency input with grouped paste. Keep monetary signs and currency context visible, and validate the submitted value again on the server. Put primary and cancel actions in a consistent footer or row with the normal control height.

Cash Outlook offers the same timeline by chart and by a keyboard-accessible dated disclosure. Provide exact amounts and explain the verified opening and estimates in context. Action Centre’s balance action opens the observed amount and observation date. A successful save refreshes the condition directly.

Keep currency prefixes and calendar buttons in their own layout cells inside a single outlined control. Align labels above fields and keep required indicators adjacent to their labels when visible. When every field is required, visible asterisks may be omitted if validation and accessible semantics still identify required fields. The right-hand date icon opens the calendar and direct entry accepts a formatted date or ISO day. Native form validation and server validation both apply. Show ordinary financial dates in a human-readable form. Keep original import values intact and send canonical ISO days to the server.

Use one primary action and a ghost or outline secondary action. Align actions with inputs when natural sizes fit the container and wrap them at smaller widths. Verify intact labels, currency prefixes and date text at all supported widths.

## Settlement, attribution and personal dashboard controls

Show signed total, allocated amount and remaining amount before split inputs. Keep category and amount in the first row of each part and use disclosure for description, owner, tags, notes and its settlement target. Expose date, payment status, timing and traceable source in Bills. Use Money owed for one-off obligations, dated household commitments and the underlying payment history. Keep explicit confirmation for writes that reconcile multiple entries and for changes to recorded obligations.

Offer contextual rule creation after relevant edits with one Base UI Toast instance, a concise change description and a clear action. Maintain immediate cell feedback for ordinary edits and a persistent retry for rejected writes. The approved Menu presents category and rule actions and Transactions Manage navigation. Category choices use the shared resolved colour emoji and saved subcategory colour. Group headings use the parent identity. Preserve stored custom symbols until the user chooses a replacement.

Save dashboard card visibility, order, detail, default period and the default Net Worth account separately for each signed-in profile and owner view. Show the recommended Net Worth and Income & Spending cards only for unconfigured Rebekah views or a reset. Preserve the legacy saved layout as a fallback until the owner view is configured. Include attribution details from the same account and period source used in Accounts.


### Transaction detail and Calendar

Show the recorded original statement in the transaction summary with read-only wrapping and an accessible Copy action. Show missing source evidence explicitly. Keep the signed amount, account and category in the summary, editable fields in the sheet body and the Save action in the persistent footer. Show an active split before tags and notes. Add, create and remove tags through the shared Combobox. Tag assignments remain in the transaction draft until Save changes, and a rejected save preserves the draft for retry.

Keep Calendar day numbers in their own line. Show at most two named event chips per day at desktop widths and open the selected-day agenda from the remaining event count. Use compact movement indicators at mobile widths. Name the agenda scope and provide a return to the full month. Use the same payment and amount controls as Bills.


### Inline Budget planning

Activate a planned amount in its row to enter a replacement. Enter commits the selected month and Escape restores the recorded display. Keep the draft and show Retry after a rejected write. Expected income and planned expenses are editable. Received income and actual spending remain derived from financial records. Open the contextual shared editor when the same row contains plans for multiple owners.

Show shared bill percentage controls beside the category. Include the recurring household amount and the personal share preview. Offer common splits for two participants and custom percentages for any supported household. Confirm the full allocation and keep bill amount and schedule edits in their separate workflow. Show a review action when a negative spending row has a single eligible shared bill so the user can confirm whether a recorded credit is an advance.
