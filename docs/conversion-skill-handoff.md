# Handoff: adventure conversion skills (Pathfinder 1e → 4e)

For an agent building the skills that convert a published adventure (a PDF) into a 4e adventure in the 4e DM Dashboard. Pathfinder 1e first; other systems may come later, so keep system-specific parts in their own files.

Written 2026-12-02 from the work on *The Midnight Mirror* (TMM), the one conversion done so far, which was done by hand-run scripts rather than a skill.

**Status (2026-12-02, later):** built. The MCP server has adventure tools (`docs/AUTHORING.md`, "Adventure tools"), `tools/convert/` has `convert:pdf`, `convert:build` and `convert:audit`, and `skills/convert-adventure/` describes the flow. The DM's decisions: the skill builds a base (transcription, direct-equivalent numbers, 4e placeholders such as empty encounters with a target level and custom item placeholders), the DM approves a plan before anything is built, the private extraction lives beside the PDF (`~/Downloads/<book>/`), and conversions are tried in a temporary userData before the DM's own. The open items below are partly answered by that.

## The goal

The DM points a conversion skill at a PDF. An AI agent reads it and builds the adventure in the running app through the app's MCP server, so every record goes through the app's own save path while the DM watches and corrects. The result should let the DM run the game without the printed book.

There are sub-skills per kind of content (text and structure, encounters, monsters, items, treasure, DCs), coordinated by an umbrella skill.

## Hard rules (the DM's)

1. **The app has no notion of conversion.** It deals only in 4e content. Never add "to convert" marks, placeholder kinds, source-system fields or conversion metadata to the app or its data. A conversion tool may leave a note in content (an item's description, for instance), nothing first-class.
2. **Store only final 4e content.** Never keep the source's originals (PF DCs, stat blocks, CRs, gp amounts) in the adventure. Convert separately and save the result. TMM's `_pf-statblocks.json` is a leftover from before this rule, to be deleted once its content has been converted; don't repeat it.
3. **Book text and images are private.** They go only into the DM's own data (`~/.config/4e-dm-dashboard`, through the app) and private working folders. Never put them in this repo, tests, skills, commits or anything shared. Skills and reference files contain procedures, numbers and short labels only.
4. **Cite every rules claim** by book and page, or URL, and never from memory. **For PF1e, aonprd.com (Archives of Nethys, the full official PRD) is the canonical source.** 4e books are in `4eBooks/`; read them with `nix shell nixpkgs#poppler-utils -c pdftotext -f N -l N "<pdf>" -`.
5. **The DM's data is real.** Never write `~/.config/4e-dm-dashboard` directly while the app is running. Writing through the app's MCP server is the intended path. Any direct data fix requires the app to be closed and a backup first in the repo's gitignored `.backups/userdata/<date>/`. Never put files in the home folder.
6. Builds and tests only in the Nix shell: `nix develop -c <cmd>`, never `nix develop path:.`. UI tests use hidden windows and invented content (see AGENTS.md).

## Conversion method for numbers (the DM's)

For any number from the source (a DC, an encounter's CR, an amount of gold), find **where it falls in the source system's own tables for the intended party level**: its relative difficulty or share. Then take **the 4e value at the same relative position**.

- **DC:** PF DC → PF difficulty band for that level → the 4e DC tier (easy/moderate/hard, with adjustments) → the 4e DC at the note's level. DCs in notes are planned as level-relative objects (memory `dc-objects`; proposal pending): the agent should record the tier, not just the number, once that exists.
- **Encounter:** PF CR against the party's APL → relative difficulty → a 4e **target encounter level** (DMG pp. 56-57: easy 1-2 levels below the party, standard the party's level or +1, hard +2 to +4; XP budget = party size × XP of a monster of that level). Encounters can carry `Encounter.targetLevel` (being built now) and stay empty until their monsters are converted.
- **Gold and treasure:** PF gp as a share of PF's expected treasure for that level → the same share of 4e's parcels for that level (DMG pp. 125-129).

Reference data for all of this is being written now to `skills/convert-adventure/reference/` (PF tables from aonprd.com, the 4e tables, the mapping procedures with worked examples), together with `skills/convert-adventure/SKILL.md` and sub-skill stubs. Start from those files once they are committed. Check `git log -- skills/convert-adventure` first. The app's own 4e rules are already coded with citations in `src/common/rules/`: `challengeDc` (DC by level, RC p. 126), `treasure.ts` (parcels), `rewards.ts` (XP), `benchmarks.ts` (monster math).

## Where things are

- **AGENTS.md** is the canonical description of the app. Read at least these sections:
  - Locations (tree, maps, keys)
  - Rooms on battle maps (grid, Find rooms, blocks, exits)
  - Story events (Where, When, links)
  - The Story page (Arcs, Parts)
  - Story data (derived levels, level marks)
  - NPCs, including creatures, alternate names and companions
  - Rewards by level, and Quests and skill challenges
  - Notes and entity links (`[Name](kind:id)` in Markdown)
  - The play dashboard: what the DM sees at the table, and therefore where content must land to be useful
- **Data model:** `src/common/types/` and `src/common/` (adventure records, `story.ts`, `story-events.ts`, `location-tree.ts`, `location-map.ts`, `npcs.ts`). Data is human-readable JSON, one file per record, under `adventures/<id>/` (`locations/`, `events/`, `event-links/`, `parts/`, `arcs/`, `npcs/`, `encounters/`, `quests/`, `treasure/`, `connections/`, `items/`, `creatures/`, `traps/`, `diseases/`, `assets/images/`).
- **The MCP server:** `tools/authoring/` (`tools.ts`, `cli.ts`; usage in `docs/AUTHORING.md`). Today it authors compendium entries (creatures, items, traps, diseases, templates, themes) in the open adventure or the Library, with working copies, versions and comments.
  - **It has no tools for adventures yet:** none for places, maps, keys and pins, connections, Arcs, Parts, events, event links, level marks, NPCs, quests, treasure or images. Extending it is the step before the skill can work (memory `midnight-mirror-demo`: "plan the MCP extension as its own step").
  - Expect to design these tools with the DM. They must go through the app's own save handlers (main process: `src/main/ipc/*-handlers.ts`, `adventure-store.ts`) so the open app updates live.
- **Existing skills:** `skills/4e-author-content`, `4e-find-precedents` and `4e-review-balance`. Follow their format and reuse them. Monster conversion should build on `4e-author-content` and `4e-find-precedents`: find a close published 4e monster at the equivalent relative level, or build one with the benchmarks, as an elite, solo or minion where fitting.

## TMM: what was done and the private working files

- **The adventure:** TMM is in the DM's data as adventure `f_lu4Z8Lm0Ap` in `~/.config/4e-dm-dashboard/adventures/`. You may **read** it. Don't write it: a data pass on it (treasure, encounters, NPCs) is planned in another session.
- **Private working files:** `/tmp/claude-1000/-home-smichaels-Projects-tabletop-dashboard/90550238-70fe-4544-aeab-915f47a5a8d6/scratchpad/mm/`. This is a session scratchpad and may be cleaned up; ask the DM whether it was moved somewhere permanent.
  - `README.md` describes the extraction. **Read it:** it is the best example of what an extraction needs to capture and the judgment calls involved, such as reading order, sidebars, floors of one map and printed vs PDF page numbers.
  - `content.json` is the structured extraction:
    - adventure: background, summary, conclusion, sidebars;
    - Parts;
    - 59 places with key, parent, map position, read-aloud and text;
    - 10 events;
    - 32 NPCs;
    - items, the disease, the tables, the appendix.
  - `images.json` and `img/` hold the maps, art and portraits, with soft masks composited.
  - The scripts that built it are in `work/`, using `pdftohtml -xml`.
  - `build2.cjs`, `postprocess.cjs`, `apply4.sh` and `item-description.cjs` turned the extraction into app records by writing JSON directly. The skill should do the same steps **through MCP** instead.
  - `audit.md` (and `audit/`) is a page-by-page audit of the PDF against the app data, 2026-12-02. It is the checklist of what a conversion must not lose.
- **The DM's notes on TMM:** memory file `~/.claude/projects/-home-smichaels-Projects-tabletop-dashboard/memory/midnight-mirror-demo.md` has the DM's review and decisions. The rules below come from it.

## Conversion rules learned on TMM

**Text**
- Use the book's **exact text** for read-aloud boxes, area descriptions and events.
- **Never rewrite text inside read-aloud boxes.** The TMM link pass replaced words inside two of them (G1's "vault", G13's "manor") with link names, and the audit caught it.
- Every mention of an NPC or a place in entity text becomes an `@`-link (`[Name](kind:id)`), never a self-link. Key mentions ("A8") are **replaced** by the reference; the app displays it as "Sitting Room (A8)".
- No leading heading that repeats the entity's own name or key.
- Book page references ("see page 5") become links to what that page covers. They are removed when they point to the entity itself, and kept only when they cite another book.
- A place's text holds facts about the place. Sentences about the plot (what the PCs do, motives, the route, the order of play) move verbatim to the event where that happens. Room mechanics (Development, DCs) stay with the room.
- Lore, rumour and knowledge tables live with their subject (Karpad Lore in Karpad's description), not as events.
- Stat blocks never belong in freeform text. They go on the NPC's creature or the encounter's monsters, converted. The narrative "Creatures:" paragraphs stay.
- Notes can't render tables or images yet (1 rolled table in TMM), so keep a table as a Markdown list for now and tell the DM.

**Places**
- Places nest by what is physically inside what.
- A **separate plane or demiplane** reached from a room goes under the setting's root, not inside that room: the House of Night sat inside A17 and made chips and lists unwieldy. A connection links it to the room ("Portal").
- Keys are as printed. Maps go on the place that holds them. Pins sit on the printed key's position (`mapPos`, 0-1), and the app's Find rooms then works from those pins.
- **Group rooms** (one key naming several rooms) need a `mapSeeds` point in each.
- **Floors** of one building drawn on one image are not separate places when the map is shared; see the README's notes.
- **Connections:**
  - Use them only for ways between different maps, or between places on a sketch (no image).
  - On an image map, the map already shows movement. Same-map connections are almost never needed: at most a hidden way the drawing doesn't show.
  - Never add stairs the map draws, or relationships like "mirror image" (that's lore, it goes in text).
  - A two-way passage is ONE connection.
  - A link between a place and its own descendant is valid only as an entrance (the way in and where you land), never as an exit "to outside".

**Story**
- Structure:
  - one Arc for the adventure (its end level from its advancement);
  - Parts as the book's parts;
  - events for scenes and plot beats, numbered in story order;
  - "leads to" links between events.
- **Where** (`StoryEvent.where`) is where an event **happens**, not every place its text mentions. "The Collapse" mentioned G12, G1 and A17 but happens anywhere in the House of Night, so its Where is the House of Night. Usually one place. Leave it empty when it happens wherever the party is.
- **When** only for events tied to a time or a trigger outside the map. Giving every event a When broke the frontier (all "follow the party").
- Story awards (XP) become quests on their event (Minor/Moderate/Major, `rewards.ts`).

**NPCs**
- One record each, with:
  - its place, which is where it is now;
  - its attitude (PF2e's five, since 4e has none);
  - `knownAs` if the party meets it under another name;
  - its portrait;
  - Background (the book's introducing text);
  - Tactics (the book's tactics and morale prose; this field is being built now);
  - its creature, converted (a linked published 4e monster or an own one);
  - the treasure it carries (`Treasure.npcId`, being built now).
- **Corpses are dead NPCs:** TMM marked three found bodies as alive, and they showed as present people.
- An NPC no event links lands in "Not in the story yet", so link NPCs from the events they appear in.

**Encounters, treasure, items**
- Each book encounter becomes an Encounter at its place or event, with its target encounter level from the CR conversion. Monsters come later, through the monster skill.
- Each treasure line becomes a Treasure record at its place, event, quest or NPC:
  - **Gold:** converted 4e amounts.
  - **Items:** a comparable or thematic 4e item. Where there is none, a custom adventure item: name and description, mechanics later.
- Key plot items (the Book of Night, the mirror shard) are custom items. TMM had none.
- A disease is a custom disease record. The DM has already converted Tallowthroat.

**Art**
- Maps go on places.
- Art usually belongs to events (an event's banner can show on the Player window) or to items, not to individual places.
- NPC portraits go on NPCs. Images need transparency composited (see `img/`).

**DCs**
- 47 in TMM. Convert them by the method above. Never keep the PF number.

## What the TMM audit found missing or misplaced

These are the gaps a skill must cover; details in `audit.md`.
- No treasure records (about 22 sources) and no encounter records (20 CRs dropped).
- Mechanics only in the PF stat blocks: morale, gear, traps' DCs, special rules such as the Heart's regeneration.
- Rules sidebars and the adventure description's sections (a disease, an artifact) were not reachable during play. Prefer putting each on the record it is about.
- Thin or empty NPCs (the Part One villain had none).
- Cross-references left as plain text ("see Tallowthroat").
- Read-aloud text altered by the link pass.
- Corpses marked alive.

## Suggested shape

- `skills/convert-adventure/SKILL.md` is the umbrella. Its steps:
  - extract the PDF into a private working folder (structured like TMM's `content.json`, with page numbers);
  - plan the structure with the DM: Arcs/Parts, the place tree, maps, which events;
  - create through MCP;
  - run the audit (every paragraph accounted for, read-aloud untouched);
  - ask the DM about judgment calls.
- Sub-skills: text and structure, DCs, encounters, monsters (PF→4e), items and treasure, NPCs. Each is self-contained, with its own reference data from `reference/`.
- Keep PF-specific tables and rules in clearly named files so another source system can be added beside them.
- The first deliverable is likely the **MCP adventure tools**. Design them with the DM.

## Open items to raise with the DM

- Where to keep a book's private extraction permanently, since the scratchpad is temporary.
- How much the skill asks versus decides. The DM prefers forgiving, derived structure (memory `structure-serves-ideas`) and terse UI.
- The DC object design (memory `dc-objects`).
- Whether conditional attitudes (7 in TMM, such as the fetchlings after the trial) need app support or stay in prose.

## The DM's principle: automate numbers, not choices (2026-12-11)

- **Automate** the number crunching that has one objective answer: converting DCs (a PF "hard Reflex DC" has a direct 4e equivalent), skills, saves into attacks, parsing maps, setting up encounter entries at an equivalent difficulty (target encounter level), the gold and XP scale.
- **Never automate content selection:** choosing treasure items and choosing creatures. Give the DM hints instead:
  - candidate 4e creatures and items that may be close equivalents;
  - how each compares in level, XP and cost to the original adventure's scale;
  - filters that narrow to suitable candidates.

  The DM makes every selection.
- **Encounters don't translate directly.** The number and type of creatures may change heavily while keeping the encounter's narrative theme. Lone creatures and every other encounter are decided per encounter, from proposed options.
- **Treasure adjustments too** (trimming or reshaping toward the 4e budget): propose per item, the DM decides.
- TMM's automated item picks (data pass 5, 2026-12-03) are being revised with the DM on this basis.
- **Check the source.** Never invent facts about the book: TMM has no level-up before Part Two; it is level 4 throughout, the party reaching 5th at the end.
- **Locks** use the relative method like any other DC (the DM, 2026-12-11, reversing an earlier choice: the PHB p. 189 table has no lock qualities, only heroic DC 20, paragon 30, epic 35, so every lock in a tier would be the same).
- Treasure can change shape too (one item may become several, several one), like encounters.
- **Source reference sidecar** (the DM's choice, 2026-12-11, design pending): what an encounter, treasure drop, skill challenge or NPC was in the original adventure is kept in a disposable sidecar beside the adventure (`adventures/<id>/_source/`). It is not part of the content, and the app shows it as a reference panel while the DM builds that record. Deleting it breaks nothing. This is the one sanctioned exception to "no notion of conversion". The conversion skill should write it; its format is to be designed with the app side.
- **Stairs are connections after all** (the DM, 2026-12-11; this replaces "never stairs the map draws"). A map's printed way labels ("Up to G2", "Down to G11", "Down to A14") become Connections between the two rooms: one per pair, labelled "Stairs" (or what is drawn), two-way unless shown otherwise. They are exits in the app, so the party can move between floors. The labels are usually only in the map image's pixels, not the PDF's text layer, so the agent reads them from the image. This is map parsing: automatable.
