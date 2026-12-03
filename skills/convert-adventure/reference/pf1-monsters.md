# Monsters, NPCs, traps and hazards

Draft guidance; the full procedure belongs to a later PF-to-4e monster skill. The encounter mapping (`pf1-encounters.json` `mapping`) decides each creature's **level and rank**; this page is about finding or building the creature.

## Level, rank and role

- **Level and rank** come from the creature's share of its encounter's 4e budget: about one standard monster's XP = standard, two = elite, four or five = solo, a quarter or less = minion (XP by level and rank: DMG p. 56; substitutions: DMG p. 59). Keep levels within party level -4 .. +5 (DMG p. 56); raise rank rather than level.
- **A creature outside any encounter** (an NPC who may fight): treat it as its own encounter at its CR (`pf1-encounters.json`), or ask the DM.
- **NPC CR** when only class levels are printed: class levels -1, NPC classes -2 (CRB pg. 397, https://aonprd.com/Rules.aspx?ID=252).
- **Role** by how it fights in PF: front-line melee = brute or soldier, mobile = skirmisher, hidden striker = lurker, ranged = artillery, debuffs and battlefield control = controller (DMG pp. 54-55 define the roles; this correspondence is judgment). A leader gets the leader keyword.

## Find or build

1. **A published 4e monster** at that level, rank and role with the same concept (`4e-find-precedents`: `search`/`fetch` the content pack). A close match one or two levels off can be adjusted (the app's level adjustment; templates and themes in encounters).
2. **A template** when the concept exists only at another rank: creature templates make an elite (DMG pp. 175-176); elites and solos from standard monsters follow DMG pp. 184-185 as revised by DMG2 p. 133 (`src/common/rules/benchmarks.ts`).
3. **Build one** with the `4e-author-content` skill (`scaffold`, `benchmarks`, `published-rules-v2`), keeping the PF creature's signature abilities as 4e powers, and review it with `4e-review-balance`.
4. **NPCs** get their creature as the NPC's own or a linked one (`Npc.creature`); never a PF stat block in notes.

## Traps, haunts, hazards

- A PF trap or haunt in an encounter takes its XP share like a creature and becomes a 4e trap or hazard of that level (a trap replaces a standard monster of the same level, DMG p. 59; trap XP uses the standard column, DMG p. 120). Standing alone, its CR vs APL gives its level as an encounter would.
- Perception to notice and Disable Device to disarm become 4e countermeasures (Perception, Thievery) with DCs by `pf1-dc.json`. Save DCs become attacks: level + 3 vs Fortitude, Reflex or Will (UPD p. 46, `src/common/rules/benchmarks.ts`).

## Diseases, poisons, curses

PF save-DC afflictions become 4e diseases (a track of stages, an Endurance check; `src/common/rules/diseases.ts`) or an effect; the DM has his own disease conversion for some, so ask first.
