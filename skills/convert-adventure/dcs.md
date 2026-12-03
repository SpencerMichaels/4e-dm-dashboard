# Sub-skill: DCs (draft)

Convert every skill check DC in the adventure. Data and procedure: `reference/pf1-dc.json`. PF level N is 4e level N.

1. For each check, note the skill, the DC and the party level where it happens (the Part's level, or the place's or event's derived level in the app).
2. Map the skill (`skills.map`) and the DC (`mapping.steps`): its position among easy / medium / hard of Ultimate Intrigue's freeform DCs for that level (an influence or discovery check of Ultimate Intrigue's influence system: among its base, +5 and +10 DCs), then the same position in the 4e DC by Level table (RC p. 126).
3. Write the 4e check into the note: a tier ("a moderate Insight check") where it lands within 1 of one, else the tier with an adjustment ("hard +2"). When the app has DC objects (a proposal), insert one with that tier; a fixed DC only for a fixed-by-rule DC.
4. Saving throws, concentration and caster level checks are not DCs in 4e (`mapping.notTheseDcs`): hand them to the monsters / traps sub-skill or drop them.
5. A ladder of DCs (knowledge or research tables) keeps its rungs: convert each rung; merge rungs that land on the same 4e DC.

PF1 has no general table of level-based DCs with a ladder of adjustments (that is Pathfinder 2e's, GM Core p. 52): `pf.searched` lists what was found. Never write the PF DC anywhere.
