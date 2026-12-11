# Sub-skill: items (draft)

Convert each PF item the PCs can gain. Guidance: `reference/pf1-items.md`; values: `reference/pf1-treasure.json`.

**Items are the DM's to choose** (the DM, 2026-12-11: "item conversions require human curation"). The base build makes **no item records and no item treasure**, not even an obvious match. `plan.md` lists every item the PCs can gain (consumables and plot items too) with where it is, its PF value, its 4e level (step 2) and value, and two or three candidate 4e items from the content pack with how each compares (level, price, function); the DM picks in a later pass, and adjustments toward the 4e budget are proposed per item. `content.json` keeps them only in a `_items` list.

1. Classify it: money, consumable, permanent magic item, mundane gear, plot item.
2. Money and consumables go through the treasure sub-skill. A permanent item gets a 4e level from its value (share of the level's treasure), normally party level +1 to +4.
3. Pick a thematic 4e item at that level from the content pack; else build a custom one with `4e-author-content`.
4. Place it as treasure on its place, event or quest, filling a slot of the level's treasure plan where one fits.
