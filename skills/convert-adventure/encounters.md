# Sub-skill: encounters (draft)

Convert each combat encounter. Data and procedure: `reference/pf1-encounters.json`. PF level N is 4e level N.

1. APL and party size from the adventure (stated in its credits or introduction); the APL where the encounter happens.
2. The encounter's CR (printed, else from its creatures' XP, PF Table 12-2), its difficulty tier (CR - APL), the 4e target level (`mapping.tierMap`) and the budget for the adventure's designed party size.
3. Split the budget among the creatures by their PF XP shares; choose each one's level and rank (`mapping.steps`); find or build each (`monsters.md`).
4. Create the encounter on its place or event in the app (one per place, by the books' convention), with its target level (`Encounter.targetLevel`) so it can wait empty until its monsters are converted; traps and hazards as encounter traps; NPC combatants as NPC rows (NPCs themselves: `text.md`).
5. Roleplaying encounters with XP: a skill challenge or a quest. Story awards: quests (`mapping.storyAwards`).
6. Check the app's difficulty bar agrees with the intended tier.

Uncertain: the tier map past PF's table (CR - APL <= -2 or >= +4); ask the DM.

## Open question: a lone creature in an easy encounter

A single PF creature takes the whole budget, so the share rule makes it a solo even when the encounter is easy (a CR 3 golem alone against APL 4 becomes a solo of level 2). The DM has not decided. Ask, per encounter or once for the adventure:

| Option | Gains | Costs |
|--------|-------|-------|
| **Solo** of lower level (budget / 5 per level) | Keeps the encounter's level and the fiction (one creature). Solos are "designed to appear as single opponents against a group of PCs" and "function as a group of monsters" (DMG p. 55) | A low-level solo is a long fight: solo HP is high (x4, DMG2 p. 133), so an easy PF fight can drag in 4e |
| **Elite** of higher level (budget / 2) | Shorter fight; an elite counts as two monsters (DMG p. 55), so it comes out several levels higher than a solo of the same XP (the golem: elite level 7 against solo level 2) | Alone it is outnumbered in actions (one turn against the party's five), so it may be easier than its XP says; its level may leave the window for an easy encounter (DMG p. 56: threats in easy encounters down to four below the party) |
| **Standard** creature, plus allies to fill the budget (minions, a second creature) | Closest to 4e's usual mix of roles (DMG p. 56) | Changes the book's scene: creatures it doesn't have |
| **Standard** creature alone, under budget | Exactly the book's scene | Trivial in 4e (one standard monster against a party is far below even an easy encounter's XP) |

The trade-offs on fight length and action economy are judgment, not rules text.
