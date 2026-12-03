# Items: a 4e item for a PF one

Draft guidance. Numbers: `pf1-treasure.json` (`dnd4e.magicItemValue`, `derived`), the app's `src/common/rules/items.ts`.

## Classify the PF item

| PF item | 4e treatment |
|---------|--------------|
| Coins, gems, art objects, valuables "worth N gp" | Money: convert the value by `pf1-treasure.json` `mapping`. 4e parcels express money as coins, gems or art too (DMG p. 126) |
| Potions, elixirs, alchemical items, scrolls of spells, wand charges | 4e consumables (potions, elixirs, alchemical items) of about the party level, counted at their market price inside a monetary parcel (DMG p. 126; the app counts them toward gold, `treasureShare`). At most three to five potions per level (DMG p. 126). A PF scroll of a utility spell can become a ritual scroll (PHB p. 299) |
| Permanent magic items (weapons, armor, rings, wondrous items) | A 4e magic item parcel (below) |
| Mundane and masterwork gear | Usually nothing; mundane 4e gear only if the PCs need it |
| Plot items (artifacts, keys, books central to the story) | Keep as a story object. If it should have powers, a 4e artifact (DMG p. 164: artifacts have a level but no price and do not count as treasure) |

## Level of a converted magic item

1. Convert its PF price to a 4e value by the treasure mapping (share of the level's PF treasure, same share of 4e's).
2. Take the item level whose market value (PHB p. 223, RC p. 278) is nearest that value.
3. Found treasure is normally party level +1 to +4 (the DMG's item parcels, pp. 126-129). An item that lands at or below the party level is a minor item (the app counts it toward gold); one above +4 is a deliberate outlier: ask the DM.
4. A PF "+N" weapon or armor is not a 4e "+N": 4e enhancement follows item level (+1 at levels 1-5 ... +6 at 26-30, PHB p. 225). Pick the level first; the bonus follows.

## Choosing the item

- **Thematic match first**: search the content pack for an item with the same function or concept (`search` with an item kind; the `4e-find-precedents` skill), at or near the level from step 2. Several items come in versions at several levels; pick the version at that level.
- **Function over name**: a PF *ring of sustenance* and a 4e item with a similar name may do different things; match what it does at the table.
- **Custom item** when nothing fits and the item matters to the story: build it with the `4e-author-content` skill at the chosen level (`benchmarks` with `kind: "item"` gives the price and enhancement ladder; effects need precedents). Note the source only in its description if the DM wants it; never a PF field.

Uncertain: the value-to-level step is the DM's relative-position method applied to items; the books give no PF conversion.
