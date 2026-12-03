# Sub-skill: DCs (draft)

Convert every skill check DC in the adventure. Data and procedure: `reference/pf1-dc.json`.

1. For each check, note the skill, the DC and the party level where it happens (the Part's level, or the place's or event's derived level in the app).
2. Map the skill (`skills.map`) and the DC (`mapping.steps`): PF position among easy / medium / hard of Ultimate Intrigue's freeform DCs for that level, the same position in the 4e DC by Level table (RC p. 126).
3. Write the 4e check into the note: a tier ("a moderate Insight check") where it lands within 1 of one, else the tier with an adjustment. When the app has DC objects (a proposal), insert one with that tier; a fixed DC only for a deliberate wall or a fixed-by-rule DC.
4. Saving throws, concentration and caster level checks are not DCs in 4e (`mapping.notTheseDcs`): hand them to the monsters / traps sub-skill or drop them.
5. A ladder of DCs (knowledge or research tables) keeps its rungs: convert each rung; merge rungs that land on the same 4e DC.

Never write the PF DC anywhere.
