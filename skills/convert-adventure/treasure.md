# Sub-skill: treasure (draft)

Convert the gold and valuables in each treasure. Data and procedure: `reference/pf1-treasure.json`. PF level N is 4e level N.

1. The party level where it is found and the module's party size.
2. Its PF value as a share of PF's treasure for that level: what Table 12-4's wealth grows by over the level, per PC, times the party size (`derived.pfTreasurePerLevel`; the GameMastery Guide, pg. 105, makes Table 12-4 the per-level target). The same share of 4e's treasure for the level (`derived.dnd4eLevelTreasure`, for the designed party size), in parcels.
3. Realize it as 4e money or parcels (`mapping.steps`); magic items through the items sub-skill.
4. In the app: one treasure record per treasure line, held by its place (`locationId`), event (`eventId`), quest (`questId`, a reward) or the NPC carrying it (`npcId`), one holder. Money is `money: { text, gp }`: `text` says what it is without the PF amounts ("a silver locket and a purse of coins"), `gp` the 4e value. Items get no treasure records yet (`items.md`). **Money in text** is converted the same way, plot sums included (taxes owed, a reward, a spending limit, a fare): the same share of the level's 4e treasure (the DM, 2026-12-11). Leave treasure-plan slots to the DM. Afterwards check the Rewards page: each level's gold and magic items against their budgets, and say in the report where the book is richer or poorer.

The total over a level should land near 4e's parcels for the level; a module much richer or poorer than PF's own budget stays so, by the same share.
