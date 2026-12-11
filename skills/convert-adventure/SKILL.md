---
name: convert-adventure
description: Convert a published Pathfinder 1e adventure (a PDF the DM owns) into a D&D 4e adventure in the 4e DM Dashboard, through the app's MCP server. Builds the base the DM then refines with an agent - the book's text and structure as places, maps, events, NPCs and art; numbers with direct 4e equivalents (DCs, skills, encounter difficulty, gold); 4e placeholders for the rest (empty encounters with a target level, custom items) - after the DM approves a plan.
---

The DM points this skill at an adventure PDF. You read it, plan the 4e adventure with the DM, then build it in the running dashboard through its MCP server (`docs/AUTHORING.md`, "Adventure tools"), so every record goes through the app's own save path while the DM watches. Without the server in your client, the same tools run from the dashboard repository: `nix develop -c npm run --silent authoring -- <tool> args.json` (or `-` for stdin). The tools for this skill are `convert:pdf`, `convert:build` and `convert:audit` (`tools/convert/`).

## Scope: a base, not a finished conversion

Conversion always needs the DM's executive decisions. **Automate the numbers that have one objective answer; never choose content** (the DM, 2026-12-11): creatures and treasure items are the DM's picks, from candidates and comparisons you propose. This skill builds the base they start from:

- **Transcribe** the book's written details into app records: places (tree, maps, keys, pins), events, Parts, NPCs, connections, quests, art. The book's exact text.
- **Convert every number and rule with a direct 4e equivalent**: DCs and skills, locks, saves (as attacks), hazard damage, terrain, objects, contests, HP thresholds (`mechanics.md`); an encounter's difficulty (as its target encounter level); money, loot and plot sums alike (`treasure.md`); story awards (quests).
- **Build skill challenges** for scenes the book runs as a series of checks (a contest, a negotiation, a chase): `encounters.md`.
- **Leave 4e placeholders** for what is the DM's to choose: an encounter holds only its target level (its "Creatures" prose stays in its notes); an NPC has no creature; **no items at all** (no item records, no item treasure): `plan.md` lists each item with its 4e level, value and candidate equivalents for the DM to pick from.

Afterwards the DM works with an agent on specific tasks: creatures (`monsters.md`: per encounter, options proposed, the DM picks; an encounter's creatures may change heavily while keeping its theme), items (`items.md`), treasure adjustments toward the 4e budget (proposed per item). Don't start those unasked.

## Hard rules (the DM's)

1. **The app knows nothing of conversion.** Never add "to convert" marks, placeholder kinds, source-system fields or conversion metadata to the app or its data. A note in content is fine (an item's description); nothing first-class.
2. **Store only final 4e content.** No PF DCs, CRs, XP, stat blocks, stat lines or gp amounts in the adventure. Convert, and save the result.
3. **Book text and images are private.** They go only into the DM's data (through the app) and the private working folder beside the PDF. Never into a repository, a skill, a test, a commit, or anything shared.
4. **Cite every rules claim** by book and page, or URL; never from memory. Pathfinder 1e: aonprd.com (Archives of Nethys). D&D 4e: the books in `4eBooks/` (`nix shell nixpkgs#poppler-utils -c pdftotext -f N -l N "<pdf>" -`) and the app's `src/common/rules/`. The reference tables (`reference/`) are cited already.
5. **The DM's data is real.** Write only through the MCP tools, never `~/.config/4e-dm-dashboard` directly. Don't write any adventure but the one this conversion made. Ask before creating or opening an adventure (it changes what the dashboard shows).
6. **PF level N is 4e level N**, always. The adventure stays at the book's level throughout, the party levelling at its end (the Arc's `endLevel`), unless the book itself levels the party mid-way: no level mark because converted 4e XP would level them sooner. **Check the source**: never invent facts about the book.
7. **The party size is the book's** ("four 3rd-level characters": `partySize` 4), and every budget uses it.
8. Ask the DM rather than guess where a choice changes the game. The DM prefers forgiving, derived structure and terse text.

## The flow

1. **Extract** (`extract.md`) into the working folder beside the PDF (`~/Downloads/<book>/`): the text in reading order, the art, the maps with their printed keys' positions.
2. **Read** the whole text (the art at a glance: `convert:pdf contact`). Write `content.json` in the working folder: the adventure's structure with readable ids, every paragraph assigned to its record, every number converted (`text.md` for the structure and text rules; `dcs.md`, `mechanics.md`, `encounters.md`, `treasure.md`, `items.md` for the numbers).
3. **Check** (`nix develop -c npm run --silent convert:check -- "<working folder>/content.json"`): no errors. Then **plan** (`plan.md`): write `plan.md` in the working folder and show the DM a summary in chat: Arc and Parts with levels, the place tree and maps, events with Where and When, NPCs, encounters with target levels, treasure, items, and every judgment call you made or need. **Stop and wait for the DM's approval.** Apply their answers to `content.json`.
4. **Build** (`build.md`) through the MCP tools, in dependency order, checking each call's warnings.
5. **Audit** (`audit.md`): every paragraph of the book is in a record or deliberately left out, read-aloud text unchanged, no PF numbers left, `check_adventure` clean. Fix what you can.
6. **Report** to the DM: what was built, what was left out and why, the placeholders waiting for later passes, and what only the DM can do in the dashboard (Find rooms on each battle map, Grid… where none is found).

Fix what the DM changes in the dashboard into your files if you build again; never undo a DM edit.

## Principles

- **Relative position** (the DM's method) for every PF number: where it falls in Pathfinder's own tables for the party level, then the 4e value at the same position (`reference/`).
- **No book prose** in this skill or the repository: procedures, numbers and short labels only.
- Mark anything uncertain as uncertain in `plan.md`; keep a list of open questions there.
- The working folder is the DM's: keep it tidy and readable (`README.md` there says what each file is). It survives the session; the scratchpad does not.
