# Conversion reference data

Tables for converting Pathfinder 1e adventures to D&D 4e, for the `convert-adventure` skill and its sub-skills. One file per topic:

| File | Contents |
|------|----------|
| `pf1-dc.json` | PF1 DC tables (Ultimate Intrigue: freeform check DCs by level; influence DCs by APL with +5 and +10), what PF1 lacks, 4e DC by Level, the mapping, a PF-to-4e skill table |
| `pf1-encounters.json` | PF1 encounter design (CR vs APL), XP by CR, advancement, NPC CR, story awards; 4e encounter levels, XP by level and rank, budgets, quests; the mapping |
| `pf1-treasure.json` | PF1 wealth by level and treasure per level (GameMastery Guide: Table 12-4 is the per-level target), treasure per encounter and by CR, NPC gear; derived treasure per level in both games; 4e parcels and item values; the mapping |
| `pf1-items.md` | Choosing a 4e item for a PF one: levels by value, thematic matches, custom items |
| `pf1-monsters.md` | Monsters, NPCs, traps and hazards: level, rank and role from the encounter mapping; finding or building the 4e creature |

## Sources

- **Pathfinder 1e: Archives of Nethys, aonprd.com** (the official PRD, with book and page). Every PF number cites the book and page AoN gives and the aonprd.com URL. d20pfsrd.com is used only where AoN lacks something (nowhere so far). Where AoN and Paizo's older legacy PRD differ, the file says so and uses AoN.
- **D&D 4e: the books** (`4eBooks/`), mostly through the app's rules modules (`src/common/rules/`, `vendor/4e-kit/src/vocab.ts`), which cite them and were checked against the pages. Later books supersede earlier ones (the Rules Compendium's DC table over the DMG's).
- Numbers and short labels only; no book prose. Paraphrases are marked as such.

## Conventions

- JSON tables keyed by level or CR as strings; columns named in a `columns` array.
- `source` objects: `book`, `page`, `table`, `url` (PF) or `app` (the module holding the same numbers).
- `derived` sections are computed from the printed tables by a stated formula; `uncertain` says what is a model or a judgment rather than a printed rule.
- Each mapping has `method`, `steps` and a generic `workedExample`. Worked examples from a specific published adventure stay out of the repository.

The JSON files were generated from the tables above by a script (typed from AoN and the app's modules); edit them directly, keeping the numbers cited.

Files are named by source system (`pf1-`): another system's tables go beside them (`pf2-...`, `dg-...`), and the 4e side can be split out into its own file once a second source needs it.
