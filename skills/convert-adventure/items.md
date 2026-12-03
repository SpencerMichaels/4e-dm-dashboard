# Sub-skill: items (draft)

Convert each PF item the PCs can gain. Guidance: `reference/pf1-items.md`; values: `reference/pf1-treasure.json`.

**The base build** gives each item a 4e level (step 2) and links a published 4e item only where one is a direct equivalent (a healing potion, a plain magic weapon or armor of the level: `search`, then the treasure's `item: { compendiumId }`). Anything else, and every plot item, is a **placeholder**: a custom adventure item (`create_draft` with `kind: "item"`, `name` as the book names it, `level`, and a description of what it is in the book's words, without PF mechanics), referenced by its treasure (`item: { itemId }`). Its mechanics are a later pass with the DM (step 3, `4e-author-content`). List the placeholders and the candidates you saw in `plan.md`.

1. Classify it: money, consumable, permanent magic item, mundane gear, plot item.
2. Money and consumables go through the treasure sub-skill. A permanent item gets a 4e level from its value (share of the level's treasure), normally party level +1 to +4.
3. Pick a thematic 4e item at that level from the content pack; else build a custom one with `4e-author-content`.
4. Place it as treasure on its place, event or quest, filling a slot of the level's treasure plan where one fits.
