---
name: convert-adventure
description: DRAFT. Convert a published Pathfinder 1e adventure (a PDF the DM owns) into a D&D 4e adventure in the 4e DM Dashboard, working through the app's MCP server. Umbrella for the per-kind sub-skills (DCs, encounters, monsters, items, treasure, text). Not usable yet: the MCP tools for adventures do not exist.
---

**Status: draft.** This skill describes the planned flow and holds its reference data. Complete it when the authoring MCP server has tools for adventures (places, maps and keys, connections, Arcs, Parts, events and their links, level marks, NPCs, quests, treasure, images). Until then only the reference tables (`reference/`) and the content tools that exist today (`4e-author-content`, `4e-find-precedents`, `4e-review-balance`) are usable.

## The flow

The DM points the skill at an adventure PDF. An agent reads it and builds the adventure in the running app through its MCP server, so every record goes through the app's own save path while the DM watches and corrects.

1. **Survey.** Read the whole PDF. Note its stated party level and size and its XP track (in the credits or introduction), its parts, places and maps, events, NPCs, encounters, treasure. PF level N is 4e level N, always (the DM).
2. **Structure.** Adventure, Arcs and Parts, places (the tree, maps, keys, pins), connections, events with Where and links, NPCs: `text.md`.
3. **Numbers**, each by its sub-skill, at the party level where it happens:
   - DCs: `dcs.md` (data: `reference/pf1-dc.json`)
   - encounters: `encounters.md` (data: `reference/pf1-encounters.json`)
   - monsters, traps and hazards: `monsters.md` (guidance: `reference/pf1-monsters.md`)
   - treasure: `treasure.md` (data: `reference/pf1-treasure.json`)
   - items: `items.md` (guidance: `reference/pf1-items.md`)
4. **Review** with the DM in the app; fix what the DM changes, never undo it.

## Principles

- **The app knows nothing of conversion.** Store only final 4e content: no PF values, "original DC" notes, flags, placeholder kinds or side files. The mapping is done here and its result saved.
- **Relative position** (the DM's method): for any PF number (a DC, a CR, a gp amount), find where it falls in Pathfinder's own tables for the intended party level, then take the 4e value at the same relative position.
- **Levels map number for number**: a PF party of level N is a 4e party of level N; every table is read at that level on both sides.
- **Cite every rules number** by book and page or URL; never from memory. Pathfinder 1e: Archives of Nethys (aonprd.com) is canonical; d20pfsrd only where AoN lacks something, and say so. D&D 4e: the books (the app's `src/common/rules/` already cites them).
- **No book prose** in the repository or in this skill: numbers and short labels only. The book's own text goes into the DM's private adventure data.
- Mark anything uncertain as uncertain, and ask the DM rather than guess where the choice changes the game.
