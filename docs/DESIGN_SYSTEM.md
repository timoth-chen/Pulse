# Design system

Use shared tokens and existing component variants for spacing, sizing, state and color. Prefer compact composition, restrained separators, visible focus and established currency and date formats. Use themed Tailwind utilities for layout in new React features. Record the purpose and retirement condition for new compatibility selectors or CSS covering behavior the shared components cannot express. Keep the financial surface readable when an editor, disclosure, progress indicator or error appears.

Use Slate neutrals and Indigo for primary actions. Centralize light/dark background, surface, foreground, muted text, borders, primary/secondary actions, accent, positive, negative, warning, destructive, focus, chart, sidebar and selection tokens. The application theme and Tailwind token bridge live in `frontend/src/app/theme.css`. Dashboard layout uses `frontend/src/features/dashboard/dashboard.css`. Shared financial display, form and ECharts presentation styles are owned by the corresponding component directories. The public stylesheets supply active HTML and financial layout rules. Reserve amber for hypothetical cash effects or warnings and distinguish series by shape or line style.

Use Inter Variable, tabular amounts, readable body sizes and restrained weights. Use consistent control heights, 4px spacing increments, modest radii and shadows, visible focus and comfortable touch targets. Prefer hierarchy and alignment to nested cards, empty decoration, badges or gradients. Follow [interaction standards](INTERACTION_STANDARDS.md).

Borrow precision and disclosure from Apple, density and keyboard behavior from Linear, account hierarchy from Monarch Money, and table discipline from Stripe. Pulse uses its own layout and assets.

Use Lucide for interface controls, account types and financial relationship indicators. Use the shared colour emoji registry for financial category identity. Use verified licensed institution/network assets only when available. Otherwise use the same neutral card glyph and the full account name. Identify accounts by stable IDs, including separate cards at one institution.

Apply these standards to every page and control during the future overhaul. Use the [migration coverage checklist](ROADMAP.md#application-wide-modernization-coverage) to review both light and dark themes and every responsive layout.

Use the same component patterns across compact and full views of a feature. Baseline desktop controls are 40px, with 44px touch targets where space is constrained. Use consistent padding, borders, focus and disabled states. Align financial metric labels and use tabular currency figures. Use indigo solid lines, amber dashed scenario lines, matching diamond purchase markers and a quieter dashed zero reference in cash forecasts.

### Daily cash balance

Cash Outlook and Cash Forecast put the selected date above Opening balance, Money in, Money out, Net change and Closing balance. Use the forecast's daily totals and one right-aligned column of tabular, unbroken currency amounts. Give labels room to wrap and indent movements beneath their corresponding total. Use income and expense colours for signed flow, treat the opening amount as context and give the closing amount the strongest emphasis. Apply the cash-risk colour and a text explanation when the closing amount is negative or below the forecast buffer.

Identify recorded statement payments, estimates, scheduled transfers and other authorized movements with concise text. Preview the most relevant movements on the chart and keep the full day accessible through the detail action and keyboard Enter. At narrow widths, retain the daily equation and keep the preview clear of the fixed navbar. Verify amounts, label bounds and actual detail interactions with empty, mixed, dense and adverse days in both themes.

Display CAD with grouped thousands and two decimal places. Currency inputs keep typing undisturbed and format outside active editing. Keep date values in ISO calendar-day form. Use concise local date labels (for example, Nov 30, 2026) and let native date fields use the browser locale. Use the approved Base UI Select where field width, clear indication or long financial account names benefit. Let long labels wrap within the trigger and options.

Use primary buttons for the main action, outline or ghost buttons for secondary actions, quiet links for navigation and accessible icon buttons for compact repeated actions. Give destructive actions a semantic treatment. Keep essential amounts and warnings visible. Place assumptions and secondary payment details in disclosures; keep chart tooltips compact and amounts unbroken.

Dashboard uses the application-owned Slate/Indigo tokens in `frontend/src/app/theme.css`, Tailwind's `tw:` prefix, Inter Variable and tabular numerals. Default priority is Income & Spending, Net Worth and full-width Cash Outlook. Reporting, upcoming commitments and goals follow in a responsive grid. The layout editor keeps saved ordering and visibility and offers compact details and flexible widths. Cash Outlook occupies the full width for its chart and purchase controls.

Use semantic series colours with text legends or data tables. Time-series data uses UTC timestamps for ISO calendar days. Charts use library axes, automatic ticks and resize handling. Spending mix names and totals stay visible, and refunds have an explicit label. Budget and savings amounts remain visible beside their progress meters.


## Responsive coverage

Review wide desktop, laptop, tablet landscape and portrait, and narrow phone layouts in both themes. Controls and values must remain readable and operable without page-level horizontal scrolling. Use intentional local scrolling where dense tables require it, and check long labels, large amounts, and open overlays. Apply the [accessibility acceptance criteria](INTERACTION_STANDARDS.md#accessibility-acceptance) and [browser checks](TESTING_STANDARDS.md#browser-and-accessibility-verification).

## Equal-height card rows

Align the top edges of cards and let each card size to its contents when density differs. Cards with comparable content may share a height. Keep chart dimensions independent from adjacent cards and let disclosures and errors expand naturally. Preserve saved order, visibility and widths, and verify the actual composition at each breakpoint.

Dashboard grid placement follows the saved widget order. A synthetic layout with Cash Outlook between a narrow Income & spending card and standard Net Worth was evaluated at 390, 768, 1024 and 1440 px. Dense grid placement moved Net Worth above Cash Outlook at both desktop widths and delayed Cash Outlook by about 320 px. Keep ordered placement so the visual and keyboard sequences follow the saved layout.

Compact widget navigation links can use the catalogued 32px desktop link variant where space is bounded. The mobile variant provides a 44px target. Keep header actions, forecast controls and primary actions on the standard control baseline.

## Financial lists and contextual actions

Keep financial rows flat. Use separator lines, a primary label, muted metadata and end-aligned tabular amounts. Let long words and secondary lines wrap. Row height grows with the content. An interactive row keeps the card’s baseline spacing and uses a quiet hover and inset keyboard focus. Use consistent small plain-text context links for Accounts, Bills, Budget, Holdings, Savings and Transactions. Use [interaction standards](INTERACTION_STANDARDS.md#financial-lists-and-alerts) for row semantics and alerts.


## Monetary reflow

Use tabular CAD with the sign, currency symbol, digits and cents in one text run. Let amount columns and metric tiles reflow when their natural text width exceeds available space. Labels and metadata may wrap and financial row actions can move to another line. Keep headline sizes readable and use full amounts in accessible values and disclosures. Verify both ordinary and extreme synthetic figures at the card's actual available width.


## Global dark surfaces

The dark palette uses charcoal application chrome, a neutral elevated surface and a quieter hover surface. The shared dark values live in `frontend/src/app/theme.css`. React card, tool and focus tokens reference the same semantic values. Indigo identifies active controls and the baseline forecast. Amber identifies purchase scenarios and warnings. Red and emerald carry financial meaning. Inputs, dialogs, menus, tables, chart grids and tooltips inherit the same surface, text and border hierarchy. Light mode keeps its existing palette. Verify ordinary and stress fixtures in both themes.

Use `--surface` (`#17181b`) for the dark canvas and header, `--shell-sidebar` (`#141518`) for navigation, `--surface-elevated` (`#222327`) for panels and dialogs, and `--surface-muted` (`#2b2d32`) for hover and quieter content. Use `--text` (`#f1f1f4`), `--text-2` (`#c2c3ca`) and `--text-3` (`#a1a4af`) for the text hierarchy. `--border` and `--border-strong` distinguish separators and interactive outlines. The active accent uses `--accent` (`#aeb5ff`). Use `--positive`, `--danger` and `--scenario` for the corresponding financial series and values.

## Container-responsive widgets

The dashboard's available inline size determines how many columns fit. A standard widget can share a row when at least 46 rem is available. Supported narrow widgets can share a three-column row when at least 66 rem is available. Narrow preferences use a standard span at intermediate widths, and all cards use the available row at the smallest widths. Apply container queries to internal layout changes, use intrinsic sizing for financial amounts and preserve semantic order in the grid. Fonts, chart legends, metric groupings and buttons must fit the widget's own width. Keep labels wrap-capable and amounts intact. Charts resize through their shared ECharts integration.

Keep top alignment in the shared grid. Let disclosures grow their card and use equivalent text or tabular data alongside charts. The supported minimum for an inline card is approximately 21 rem, provided by the grid thresholds. Test the existing 390 px baseline even when the sidebar or surrounding content changes available width.

Use one separator per boundary between summaries, disclosures and financial rows. Keep adjacent disclosures in one shared composition. Put concise period labels and a widget’s independent selector beside its heading or supporting text. [Dashboard reporting periods](DASHBOARD_REPORTING.md)

## Separators and contextual controls

Use text for recognizable navigation. Use Lucide for action icons with consistent optical size and accessible names. Use chevrons for selection and hierarchy and ellipses for contextual menus. Ordinary links can use concise text. Transaction status labels stay with the merchant as supplementary metadata. Use shared avatar fallbacks and meaningful category icons for editable and locked rows. Account cells display the stored row's account and keep linked destinations in related transaction details.

Input, date, category and currency adornments share one outline and one focus treatment. Dropdowns anchor in an overlay so the page stays stable. Show matching transaction metadata above the sticky control row, and derive its top offset from the rendered navbar height.

Use whitespace, typography and alignment for related metrics, progress indicators and disclosures. Reserve a dedicated header track for contextual menus. When financial section summaries stack at narrow widths, place their progress track and end-aligned amount labels below the header, and keep CAD values on one line within the padded content bounds. Add one separator only where a boundary changes the task, information group or reading position. Shared disclosures have no border by default. Keep subtle lines between list or table rows when they help scanning. Keep form controls, dialogs and other interactive boundaries identifiable. Present each widget as one surface with natural internal height.

Place compact independent selectors in a widget or chart header. Use a visible dropdown indicator and an accessible name. A short selector sizes to its content and keeps the standard 40px control height, with the 44px mobile baseline. Financial month controls display a readable month and year while keeping the canonical month value.

Use semantic progress tokens for income (green), overall allocation (indigo), fixed expenses (blue), flexible expenses (amber), non-monthly expenses (teal), and overspending (red). Keep exact amounts and explicit progress labels in both themes. Clamp the painted fill to its range and use summary text to communicate overage or net credits. Use the same roles and tokens when migrating Budget Workspace.

A status badge communicates one short condition. Use semantic success, warning and danger tones with text. Put supporting numbers in a nearby disclosure when readers already have the key amounts in the surrounding view.

## Financial table geometry and split hierarchy

Use a fixed desktop column model for the shared semantic ledger. Equivalent merchant avatar and text starts, category badge starts, account icon and text starts, owner centres, amount text ends and details controls must align horizontally within one CSS pixel across ordinary, pending, linked, split, refund and transfer rows. Align amounts at the end with tabular numerals. Give optional relationship and annotation icons their own space outside the single amounts line. Preserve geometry during hover, focus, selection and anchored editing. Keep keyboard focus visible with a compact outline. Wrap long labels, including unbroken account names, within their columns. At narrow widths use a consistent row grid with explicit tracks for amounts and row actions. Verify actual text and control bounds in Transactions and Account Detail.

Place signed allocation totals before editing fields. Keep the reconciliation summary visible while navigating a long split and preserve the Sheet's explicit Save footer. Use shared choice, currency, button and disclosure controls. Give each part's accessible fields unique names while keeping visible labels shared. Show owner and explicit links on the allocation row. Use a disclosure for secondary fields. Keep compact attribution figures visible with details and source history in a disclosure. Indicate incomplete coverage in the affected measure.

## Financial identity

Use a category’s full-colour emoji and saved colour in every workspace. Use the parent category identity for group summaries and the subcategory identity for individual classifications. Manage the family colour, the emoji and optional subcategory colour overrides in Categories. The central registry derives a shade from the parent hue and the category’s original identity using bounded lightness and saturation variants. Moving within a list or adding a sibling leaves existing shades intact. A parent colour edit updates inheriting children. A saved override remains until reset. Render native Apple Color Emoji first, followed by available Segoe UI Emoji and Noto Color Emoji. Present Unicode glyphs at consistent optical sizes and keep adjacent category text available to assistive technology. The application uses installed fonts. [Noto Color Emoji licence](https://github.com/googlefonts/noto-emoji/blob/main/LICENSE)

Use the shared badge with medium-weight 14 px labels, a 17 px emoji, moderate corner rounding and a 32 px minimum height. Wrap labels within their column. Read configured emoji first, then compatible older saved Lucide identifiers or custom emoji, then the specific default and parent identity. An unavailable identifier falls back through the registry. An explicit default reset uses the registry default. Preserve the saved identifiers, legacy symbols, colours and the classification references. Legacy system-supplied symbols resolve through current defaults.

Use account type and verified institution metadata for account identity, and retain the displayed account name. Use verified merchant assets or stable initials. Use recognizable individual and shared owner avatars with accessible labels. Keep those identities separate from financial status, direction, settlement and selection. Give status pills rounded ends and short labels.

## Expressive financial colour

Pulse uses colour to help people recognize categories, understand financial movement and prioritize decisions. Choose distinct saturated accents and use softer supporting tones where the content needs less emphasis. Evaluate the entire composition for hierarchy, legibility and personality. Shared variants can use tinted or filled backgrounds, readable coloured labels, filled icons, distinctive chart series and stronger selected states. There is no fixed colour count.

The shared theme defines concept tokens for income, expenses, savings, investments, dividends and interest, realized results, unrealized changes, internal transfers, household transfers, external transfers, card payments, shared contributions, urgency and missing evidence. Financial results have separate positive and negative roles. An expense refund remains in its expense family, and a signed card payment remains a card payment. Use signed figures, explicit status text and supporting labels for meaning. Maintain owner and category identity through account icons, avatars, ledger pills, Spending Mix and other reports.

Use purposeful colour across Budget progress, Cash Outlook, the Net Worth breakdown, Bills, Calendar, relationships, alerts and important actions. In both light and dark themes verify text contrast, visible focus, selection and the ability to tell adjacent families apart. Use the shared tokens, existing component variants and Tailwind utilities. Keep saved colours intact by adapting the foreground and tint against each theme's surface. Use the same roles across workspaces.

Use the shared category presentation variants with the same registry and resolved colours. Fully rounded pills with medium-weight wrapping text serve ledger scanning and direct cell editing. Budget, Categories, compact selectors, Transaction Detail and reporting use plain category text, full-colour emoji and a subtle colour indicator. Chart bars and compact Calendar event chips retain their distinct functional roles. The pill and glyph keep category hue and vary the tint in OKLCH within theme-specific lightness and chroma bounds. Validate the rendered foreground against its tint using the browser's effective colour in both themes. The colour emoji is rendered independently from the badge’s foreground colour.

Stack Income and Spending breakdowns and let each take its natural height. Keep emoji, name, bar, amount and percentage in independent tracks. A gross composition bar starts at the left and uses the displayed share of its section total. Show credits in their own list and use a diverging chart only for signed comparisons. Use the category registry for plotted identity and financial tokens for uncategorized series.

Use the approved Pulse families: indigo (#4338CA), emerald (#047857), blue (#1D4ED8), golden yellow (#CA8A04), orange (#C2410C), violet (#6D28D9), teal (#0F766E), cyan (#0E7490) and red (#B91C1C). Use supporting shades from the same family in each theme, with dark ink on yellow surfaces. Use a saturated red fill for spending and deduction charts and a lighter red foreground for readable dark-theme financial text. Application-owned defaults exclude hot pink, bright pink, fuchsia and saturated magenta across category identity, charts, status, progress, Calendar, account and avatar treatments. Preserve explicitly configured colours, including legacy overrides, until the user chooses Reset to default or Reset to inherited colour.

Food & drink and Income use emerald, Transport uses blue, Home uses violet, Shopping uses orange, Health & wellbeing uses red, Lifestyle uses golden yellow, Financial uses indigo, Learning & work uses teal and Transfers uses cyan. The existing category hierarchy determines inherited shades. Use violet for investment and pension concepts, teal for savings and orange for card charges. Keep those roles independent of spending outcome and payment status.

## Product-wide quality

Aim for the care, clarity and predictability of polished consumer applications such as Apple Wallet, Health and Calendar while retaining Pulse’s own brand. Use purposeful whitespace, comfortable density, precise financial alignment, coherent typography and progressive disclosure. Keep indigo for brand and interaction and the shared semantic palette for financial meaning. Give equivalent financial controls and classifications a consistent presentation across workspaces.

Constrain Settings, focused calculators and a single-loan plan to reading widths that suit their content. Let dense ledgers, detailed charts and multi-account views use the wider grid. Keep supplementary analysis actions after the primary calculator. Review whole workspace compositions in light and dark, on desktop and mobile, with both ordinary and stress data. Keep compact cards at their natural height when content differs. Preserve saved dashboard order and widths. Keep the three-action routine workflow standard, readable financial evidence and explicit confirmations for consequential changes. Verify focus, loading, empty, error and recovery states as part of design review.

Place optional ledger metadata in a stable column with the shared anchored preview. Keep merchant text, amounts, account identities, owner avatars and row actions within consistent track bounds. Compact ledger layout responds to its actual container width. Annotated and unannotated equivalent rows retain equal height.
