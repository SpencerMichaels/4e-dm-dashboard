---
name: convert-adventure
description: Convert a published Pathfinder 1e adventure (a PDF the DM owns) into a D&D 4e adventure in the 4e DM Dashboard, through the app's MCP server. Builds the base the DM then refines with an agent - the book's text and structure as places, maps, events, NPCs and art; numbers with direct 4e equivalents (DCs, skills, encounter difficulty, gold); 4e placeholders for the rest (empty encounters with a target level, custom items) - after the DM approves a plan.
---

The DM points this skill at an adventure PDF. You read it, plan the 4e adventure with the DM, then build it in the running dashboard through its MCP server (`docs/AUTHORING.md`, "Adventure tools"), so every record goes through the app's own save path while the DM watches. Without the server in your client, the same tools run from the dashboard repository: `nix develop -c npm run --silent authoring -- <tool> args.json` (or `-` for stdin). The tools for this skill are `convert:pdf`, `convert:build` and `convert:audit` (`tools/convert/`).

## Scope: a base, not a finished conversion

Conversion always needs the DM's executive decisions. This skill builds the base they start from:

- **Transcribe** the book's written details into app records: places (tree, maps, keys, pins), events, Parts, NPCs, connections, quests, art. The book's exact text.
- **Convert numbers and enums with direct 4e equivalents**: DCs and skills, an encounter's difficulty (as its target encounter level), gold and valuables, story awards.
- **Leave sensible 4e placeholders** for what has no direct equivalent: an encounter holds only its target level (no creatures: the "Creatures" prose stays in its notes); a unique or PF-only item is a custom adventure item with its name and description, mechanics left for later; an NPC has no creature.

Afterwards the DM works with an agent on specific tasks: NPC creatures, monsters (`monsters.md`), unique items (`items.md`), close parallels from the content pack. Don't start those unasked.

## Hard rules (the DM's)

1. **The app knows nothing of conversion.** Never add "to convert" marks, placeholder kinds, source-system fields or conversion metadata to the app or its data. A note in content is fine (an item's description); nothing first-class.
2. **Store only final 4e content.** No PF DCs, CRs, XP, stat blocks, stat lines or gp amounts in the adventure. Convert, and save the result.
3. **Book text and images are private.** They go only into the DM's data (through the app) and the private working folder beside the PDF. Never into a repository, a skill, a test, a commit, or anything shared.
4. **Cite every rules claim** by book and page, or URL; never from memory. Pathfinder 1e: aonprd.com (Archives of Nethys). D&D 4e: the books in `4eBooks/` (`nix shell nixpkgs#poppler-utils -c pdftotext -f N -l N "<pdf>" -`) and the app's `src/common/rules/`. The reference tables (`reference/`) are cited already.
5. **The DM's data is real.** Write only through the MCP tools, never `~/.config/4e-dm-dashboard` directly. Don't write any adventure but the one this conversion made. Ask before creating or opening an adventure (it changes what the dashboard shows).
6. **PF level N is 4e level N**, always.
7. Ask the DM rather than guess where a choice changes the game. The DM prefers forgiving, derived structure and terse text.

## The flow

1. **Extract** (`extract.md`) into the working folder beside the PDF (`~/Downloads/<book>/`): the text in reading order, the art, the maps with their printed keys' positions.
2. **Read** the whole text. Write `content.json` in the working folder: the adventure's structure with readable ids, every paragraph assigned to its record, every number converted (`text.md` for the structure and text rules; `dcs.md`, `encounters.md`, `treasure.md`, `items.md` for the numbers).
3. **Plan** (`plan.md`): write `plan.md` in the working folder and show the DM a summary in chat: Arc and Parts with levels, the place tree and maps, events with Where and When, NPCs, encounters with target levels, treasure, items, and every judgment call you made or need. **Stop and wait for the DM's approval.** Apply their answers to `content.json`.
4. **Build** (`build.md`) through the MCP tools, in dependency order, checking each call's warnings.
5. **Audit** (`audit.md`): every paragraph of the book is in a record or deliberately left out, read-aloud text unchanged, no PF numbers left, `check_adventure` clean. Fix what you can.
6. **Report** to the DM: what was built, what was left out and why, the placeholders waiting for later passes, and what only the DM can do in the dashboard (Find rooms on each battle map, Grid… where none is found).

Fix what the DM changes in the dashboard into your files if you build again; never undo a DM edit.

## Principles

- **Relative position** (the DM's method) for every PF number: where it falls in Pathfinder's own tables for the party level, then the 4e value at the same position (`reference/`).
- **No book prose** in this skill or the repository: procedures, numbers and short labels only.
- Mark anything uncertain as uncertain in `plan.md`; keep a list of open questions there.
- The working folder is the DM's: keep it tidy and readable (`README.md` there says what each file is). It survives the session; the scratchpad does not.
