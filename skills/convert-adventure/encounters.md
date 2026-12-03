# Sub-skill: encounters (draft)

Convert each combat encounter. Data and procedure: `reference/pf1-encounters.json`.

1. APL and party size from the adventure (stated in its credits or introduction); the APL where the encounter happens.
2. The encounter's CR (printed, else from its creatures' XP, PF Table 12-2), its difficulty tier (CR - APL), the 4e target level (`mapping.tierMap`) and the budget for the adventure's designed party size.
3. Split the budget among the creatures by their PF XP shares; choose each one's level and rank (`mapping.steps`); find or build each (`monsters.md`).
4. Create the encounter on its place or event in the app (one per place, by the books' convention), with its target level (`Encounter.targetLevel`) so it can wait empty until its monsters are converted; traps and hazards as encounter traps; NPC combatants as NPC rows (NPCs themselves: `text.md`).
5. Roleplaying encounters with XP: a skill challenge or a quest. Story awards: quests (`mapping.storyAwards`).
6. Check the app's difficulty bar agrees with the intended tier.

Uncertain: the tier map past PF's table (CR - APL <= -2 or >= +4); ask the DM.
