# Pulse interface direction

Historical design pass. For current and target rules, use [Design system](DESIGN_SYSTEM.md) and [Interaction standards](INTERACTION_STANDARDS.md).

Pulse brings one household's accounts, spending and investments into view.

Character: calm, precise, reassuring. Neutral ledger-like surfaces and restrained blue controls leave colour to financial charts and meaningful state. Amounts align consistently; ownership stays visible. Existing features and section order remain intact.

This pass originally consolidated the shared presentation in the former public visual stylesheet. The current theme tokens, browser foundations and feature styles are linked from the [component catalogue](COMPONENT_CATALOG.md#authored-stylesheet-ownership). The pass retained IBM Plex Sans, the Pulse mark and the existing financial presentation.

Changes follow the Unslop pass order: spacing, colour, icons, copy, typography, layout, component details, visuals, motion. Profile selection now gives immediate status feedback without the decorative arrival animation. Charts remain the main visual content.

Validation covers dashboard, accounts, transactions, imports and investments on desktop and mobile, with no page overflow or browser errors. The existing automated suite passes 309 tests.

Design workflow credit: **Unslop by Damir Sokolovsky**, https://github.com/heydamir/unslop, licensed CC BY 4.0. The neutral ledger direction was adapted for Pulse; no generated imagery was required.
