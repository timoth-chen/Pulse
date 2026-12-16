# Design system

Use shared tokens and existing component variants for spacing, sizing, state and color. Prefer compact composition, restrained separators, visible focus and established currency and date formats. Use themed Tailwind utilities for layout in new React features. Record the purpose and retirement condition for new compatibility selectors or CSS covering behavior the shared components cannot express. Keep the financial surface readable when an editor, disclosure, progress indicator or error appears.

Use Slate neutrals and Indigo for primary actions. Centralize light/dark background, surface, foreground, muted text, borders, primary/secondary actions, accent, positive, negative, warning, destructive, focus, chart, sidebar and selection tokens. The migrated Dashboard and shared React primitives use `frontend/src/features/dashboard/theme.css`. The existing shell and legacy controls use `public/pulse-design.css`, with older base styles in `public/styles.css`. Reserve amber for hypothetical cash effects or warnings and distinguish series by shape or line style.

Use Inter Variable, tabular amounts, readable body sizes and restrained weights. Use consistent control heights, 4px spacing increments, modest radii and shadows, visible focus and comfortable touch targets. Prefer hierarchy and alignment to nested cards, empty decoration, badges or gradients. Follow [interaction standards](INTERACTION_STANDARDS.md).

Borrow precision and disclosure from Apple, density and keyboard behavior from Linear, account hierarchy from Monarch Money, and table discipline from Stripe. Pulse uses its own layout and assets.

Use Lucide as the target icon set. Use verified licensed institution/network assets only when available. Otherwise use the same neutral card glyph and the full account name. Identify accounts by stable IDs, including separate cards at one institution.

Apply these standards to every page and control during the future overhaul. Use the [migration coverage checklist](ROADMAP.md#application-wide-modernization-coverage) to review both light and dark themes and every responsive layout.

Use the same component patterns across compact and full views of a feature. Baseline desktop controls are 40px, with 44px touch targets where space is constrained. Use consistent padding, borders, focus and disabled states. Align financial metric labels and use tabular currency figures. Use indigo solid lines, amber dashed scenario lines, matching diamond purchase markers and a quieter dashed zero reference in cash forecasts.

Display CAD with grouped thousands and two decimal places. Currency inputs keep typing undisturbed and format outside active editing. Keep date values in ISO calendar-day form. Use concise local date labels (for example, Nov 30, 2026) and let native date fields use the browser locale. Use the approved Base UI Select where field width, clear indication or long financial account names benefit. Let long labels wrap within the trigger and options.

Use primary buttons for the main action, outline or ghost buttons for secondary actions, quiet links for navigation and accessible icon buttons for compact repeated actions. Give destructive actions a semantic treatment. Keep essential amounts and warnings visible. Place assumptions and secondary payment details in disclosures; keep chart tooltips compact and amounts unbroken.

Dashboard uses the scoped Slate/Indigo tokens in `frontend/src/features/dashboard/theme.css`, Tailwind's `tw:` prefix, Inter Variable and tabular numerals. Default priority is Income & Spending, Net Worth and full-width Cash Outlook. Reporting, upcoming commitments and goals follow in a responsive grid. The layout editor keeps saved ordering and visibility and offers compact details and flexible widths. Cash Outlook occupies the full width for its chart and purchase controls.

Use semantic series colours with text legends or data tables. Time-series data uses UTC timestamps for ISO calendar days. Charts use library axes, automatic ticks and resize handling. Spending mix names and totals stay visible, and refunds have an explicit label. Budget and savings amounts remain visible beside their progress meters.


## Responsive coverage

Review wide desktop, laptop, tablet landscape and portrait, and narrow phone layouts in both themes. Controls and values must remain readable and operable without page-level horizontal scrolling. Use intentional local scrolling where dense tables require it, and check long labels, large amounts, and open overlays. Apply the [accessibility acceptance criteria](INTERACTION_STANDARDS.md#accessibility-acceptance) and [browser checks](TESTING_STANDARDS.md#browser-and-accessibility-verification).

## Equal-height card rows

Grid items in the same visual row stretch to the natural height of the tallest card. Use CSS Grid stretching and let the card fill its grid item. Align headers, padding and contextual links using shared tokens. Keep chart sizes responsive and independent of the surrounding card height. Give wide, single-column and separately spanned cards their own natural sizing. Allow disclosures and errors to expand the row. Clamp the amount of initial detail with a usable disclosure when a long list would dominate neighboring cards. Preserve saved order, visibility and widths, and verify the actual row composition at each breakpoint.

Compact widget navigation links can use the catalogued 32px desktop link variant where space is bounded. The mobile variant provides a 44px target. Keep header actions, forecast controls and primary actions on the standard control baseline.

## Financial lists and contextual actions

Keep financial rows flat. Use separator lines, a primary label, muted metadata and end-aligned tabular amounts. Let long words and secondary lines wrap. Row height grows with the content. An interactive row keeps the card’s baseline spacing and uses a quiet hover and inset keyboard focus. Use consistent small plain-text context links for Accounts, Bills, Budget, Holdings, Savings and Transactions. Use [interaction standards](INTERACTION_STANDARDS.md#financial-lists-and-alerts) for row semantics and alerts.


## Monetary reflow

Use tabular CAD with the sign, currency symbol, digits and cents in one text run. Let amount columns and metric tiles reflow when their natural text width exceeds available space. Labels and metadata may wrap and financial row actions can move to another line. Keep headline sizes readable and use full amounts in accessible values and disclosures. Verify both ordinary and extreme synthetic figures at the card's actual available width.


## Global dark surfaces

The dark palette uses charcoal application chrome, a neutral elevated surface and a quieter hover surface. The shared dark values live in `public/pulse-design.css`. React card, tool and focus tokens reference the same semantic values. Indigo identifies active controls and the baseline forecast. Amber identifies purchase scenarios and warnings. Rose and green carry financial meaning. Inputs, dialogs, menus, tables, chart grids and tooltips inherit the same surface, text and border hierarchy. Light mode keeps its existing palette. Verify ordinary and stress fixtures in both themes.

Use `--surface` (`#17181b`) for the dark canvas and header, `--shell-sidebar` (`#141518`) for navigation, `--surface-elevated` (`#222327`) for panels and dialogs, and `--surface-muted` (`#2b2d32`) for hover and quieter content. Use `--text` (`#f1f1f4`), `--text-2` (`#c2c3ca`) and `--text-3` (`#a1a4af`) for the text hierarchy. `--border` and `--border-strong` distinguish separators and interactive outlines. The active accent uses `--accent` (`#aeb5ff`). Use `--positive`, `--danger` and `--scenario` for the corresponding financial series and values.

## Container-responsive widgets

The dashboard's available inline size determines how many columns fit. A standard widget can share a row when at least 46 rem is available. Supported narrow widgets can share a three-column row when at least 66 rem is available. Narrow preferences use a standard span at intermediate widths, and all cards use the available row at the smallest widths. Apply container queries to internal layout changes, use intrinsic sizing for financial amounts and preserve semantic order in the grid. Fonts, chart legends, metric groupings and buttons must fit the widget's own width. Keep labels wrap-capable and amounts intact. Charts resize through their shared ECharts integration.

Keep row stretching from the shared grid. Let disclosures grow a row and use equivalent text or tabular data alongside charts. The supported minimum for an inline card is approximately 21 rem, provided by the grid thresholds. Test the existing 390 px baseline even when the sidebar or surrounding content changes available width.

Use one separator per boundary between summaries, disclosures and financial rows. Keep adjacent disclosures in one shared composition. Put concise period labels and a widget’s independent selector beside its heading or supporting text. [Dashboard reporting periods](DASHBOARD_REPORTING.md)

## Separators and contextual controls

Use text for recognizable navigation. Use Lucide for action icons with consistent optical size and accessible names. Reserve chevrons for selection and hierarchical movement, ellipses for contextual menus and link arrows for real navigation. Transaction status labels stay with the merchant as supplementary metadata. Use shared avatar fallbacks and meaningful category icons for editable and locked rows. Account cells display the stored row's account and keep linked destinations in related transaction details.

Input, date, category and currency adornments share one outline and one focus treatment. Dropdowns anchor in an overlay so the page stays stable. Show matching transaction metadata above the sticky control row, and derive its top offset from the rendered navbar height.

Use whitespace, typography and alignment for related metrics, progress indicators and disclosures. Add one separator only where a boundary changes the task, information group or reading position. Shared disclosures have no border by default. Keep subtle lines between list or table rows when they help scanning. Keep form controls, dialogs and other interactive boundaries identifiable. Present each widget as one surface with natural internal height.

Place compact independent selectors in a widget or chart header. Use a visible dropdown indicator and an accessible name. A short selector sizes to its content and keeps the standard 40px control height, with the 44px mobile baseline. Financial month controls display a readable month and year while keeping the canonical month value.

Use semantic progress tokens for income (green), overall allocation (indigo), fixed expenses (blue), flexible expenses (amber), non-monthly expenses (teal), and overspending (red). Keep exact amounts and explicit progress labels in both themes. Clamp the painted fill to its range and use summary text to communicate overage or net credits. Use the same roles and tokens when migrating Budget Workspace.

A status badge communicates one short condition. Use semantic success, warning and danger tones with text. Put supporting numbers in a nearby disclosure when readers already have the key amounts in the surrounding view.

## Financial table geometry and split hierarchy

Use a stable column model for shared ledger and import tables. Left-align text, right-align amounts, apply tabular numerals and give repeated selection and status controls fixed widths. Wrap meaningful merchant and account names within their columns. On narrow viewports confine horizontal scrolling to the table and keep the page edge clear. Display a separate relationship icon only for verified links and give it an accessible name. Keep owner and merchant avatars visually distinct through verified images, initials and shared ownership symbols.

Place signed allocation totals before editing fields. Keep the reconciliation summary visible while navigating a long split and preserve the Sheet's explicit Save footer. Use shared choice, currency, button and disclosure controls. Give each part's accessible fields unique names while keeping visible labels shared. Show owner and explicit links on the allocation row. Use a disclosure for secondary fields. Keep compact attribution figures visible with details and source history in a disclosure. Indicate incomplete coverage in the affected measure.

## Financial identity

Use the parent category identity for group summaries and the subcategory identity for individual classifications. Each has an independently configurable icon and colour managed in Categories. Use strongly tinted shared category badges with medium-weight 14 px labels, 17 px category icons, a minimum 32 px height and moderately rounded corners in transaction tables. Allow text to wrap within its column. Use the shared glyph where an adjacent label identifies the category. Resolve a recognized saved icon first, then the specific category default, parent icon and generic tag. Preserve custom symbols, category IDs, colours and historical classifications.

Use account type and verified institution metadata for account identity, and retain the displayed account name. Use verified merchant assets or stable initials. Use recognizable individual and shared owner avatars with accessible labels. Keep those identities separate from financial status, direction, settlement and selection. Give status pills rounded ends and short labels.

## Expressive financial colour

Pulse uses colour to help people recognize categories, understand financial movement and prioritize decisions. Choose distinct saturated accents and use softer supporting tones where the content needs less emphasis. Evaluate the entire composition for hierarchy, legibility and personality. Shared variants can use tinted or filled backgrounds, readable coloured labels, filled icons, distinctive chart series and stronger selected states. There is no fixed colour count.

The shared theme defines concept tokens for income, expenses, savings, investments, dividends and interest, realized results, unrealized changes, internal transfers, household transfers, external transfers, card payments, shared contributions, urgency and missing evidence. Financial results have separate positive and negative roles. An expense refund remains in its expense family, and a signed card payment remains a card payment. Use signed figures, explicit status text and supporting labels for meaning. Maintain owner and category identity through account icons, avatars, ledger pills, Spending Mix and other reports.

Use purposeful colour across Budget progress, Cash Outlook, the Net Worth breakdown, Bills, Calendar, relationships, alerts and important actions. In both light and dark themes verify text contrast, visible focus, selection and the ability to tell adjacent families apart. Use the shared tokens, existing component variants and Tailwind utilities. Keep saved colours intact by adapting the foreground and tint against each theme's surface. Use the same roles across workspaces.

The shared category pill and glyph derive the display hue from the saved identity or the category default. Theme lightness and chroma bounds provide readable foregrounds and recognizable tints. Validate the rendered foreground against its tint using the browser's effective colour in both themes. The resolved icon accepts known legacy Lucide spellings, identifies legacy default symbols and falls back through specific category and parent defaults. Preserve an explicitly saved custom pictograph.
