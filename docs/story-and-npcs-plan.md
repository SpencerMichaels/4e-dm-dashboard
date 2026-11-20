# Story and NPCs: implementation plan

The design was settled with the DM on 2026-11-18/19 in two Claude Docs, whose Decisions tables record every answer:

- "Story: Proposal" (first named "Plot"): https://claude.ai/artifact/EMMEU2nmhFKHtRHdvgZG6Q
- "NPCs: Proposal": https://claude.ai/artifact/PDae91PCpzRUevAvxw6vYv
- The approved clickable mock-up of the Story page, the NPCs page and Rewards as an overview: https://claude.ai/artifact/6vCJsfZCCa81DixBSa8dTL (its source is `docs/story-mock.html`, a single-file HTML page; its words "Plot" and "Cast" are the old names: the page is **Story**, the cast list is **NPCs**)

This file is the spec the steps below are built from. Where it and the docs disagree, the docs' Decisions tables win; tell the DM.

## Revision 2 (2026-11-20): Parts carry no level; level marks

**Status: done 2026-11-20** (R1-R7 below, commits on `roadmap`; AGENTS.md's Story data, Story page, Rewards and Quests paragraphs describe what was built).

**This section supersedes everything below about Parts and levels** (one Part per level, contiguity, levels from position, `Part.treasure`, Rewards by Part, the milestone and ≈XP storyline marks). Steps 1-9 below were built as written on 2026-11-19; the rebuild steps R1-R7 at the end of this section change them. Decided with the DM in the Claude Doc "Story Model: The Midnight Mirror Test" (https://claude.ai/artifact/HX3htcothzG7hv6fphsBW3) after mapping three real adventures (*The Midnight Mirror*, a 4th-level module with two Parts at one level; *The Haunting of Harrowstone* and *Battle of Bloodmarch Hill*, Pathfinder adventure path books each spanning levels 1-4 in three or four Parts with no Part levels, their level-ups placed mid-Part by "Advancement Track" sidebars), and after an independent review whose recommendations the DM accepted.

**Guiding principle (DM):** the DM should never have to think about how to fit their ideas into the app's structure; the structure is a natural place to put ideas. No arbitrary rules: optional, derived, forgiving designs; warnings, never refusals; defaults, never required fields; nothing that must be set before something else works.

### The model

- **Adventure**: `startLevel` (its first level) and `partySize` (designed for; information only).
- **Arc**: a book or module-sized folder of Parts: `name`, `notes?`, `order`, `endLevel?` (the level-up that ends it; optional, and an open-ended homebrew Arc has none). An Arc's start is derived: the previous Arc's end (or the level in effect there), else the adventure's start. Hidden while there is one Arc.
- **Part**: a grouping of story content, **no level**: `arcId?`, `name`, `notes?`, `order` (within its Arc). Parts keep reading order (Arc order, then Part order) but may run side by side in play. Insert anywhere, move anywhere (Shift+drag; into any Arc), delete any (including the last): no refusals, no level shifting, no "heir". Deleting a Part leaves its events, and the places, quests, encounters and treasure that named it, with no Part ("No part" is a normal home, not only for migrated data). Deleting an Arc leaves its Parts without an Arc.
- **Level marks** ("Level N from here"), optional, as books' Advancement Tracks print them: `levelMark?: number` on an **event** (covers that event and what follows it in its Part's reading order), on a **place** (covers its subtree), and on a **Part** (from its start). Conflicts (a mark lower than the level already in effect; a place marked lower than a place holding it) get the warning icon with a tooltip; never refused.
- **Levels are derived, never stored per encounter, quest or treasure** (DM: books rate encounters for their context's level). `levelOf(x)`, computed once per adventure update as a memoised map with each level's **source**:
  1. a mark on its event or place;
  2. for a place: a mark on a place holding it; for an event: the latest event mark before it in its Part's reading order;
  3. the **entry level of its Part** (an event's Part; a place's Part, `Location.partId`, inherited down the tree; an unplaced encounter's, quest's or treasure's own optional `partId`). A Part's entry level = its own mark, else the latest mark before its first event in reading order (event marks in earlier Parts, and place marks of places whose Part is earlier: by the end of a Part its marked places have been reached), else its Arc's derived start;
  4. the adventure's start level.
  A quest attached to an event takes the event's level. A skill challenge with `level: null` follows the level so derived.
- **When-events follow the party** (DM accepted, option B4): an event with a `when` and no mark of its own is fought at the party's current level at run time (difficulty and generic DCs use the active party's level); Rewards still buckets it at its derived level, with a "follows the party" tooltip.
- **Showing the level**: one chip "L2 · from Plague House basement" / "L1 · start" (level plus source in the tooltip or text) in the encounter builder's header, the event pane, a place's summary, and a Part row (a Part spanning marks shows "Levels 2-3"). Marks are set from an event's and a place's ⋯ / right-click menu ("Level from here…") and a Part's menu, shown as a chip beside the event's number (cards and table rows) and in a place's summary; edited by double click, removed by Delete. Not on map pins.
- **Rewards per level again**: one row per level from the adventure's start to the highest level anything derives; content bucketed by derived level; each row lists the Parts touching it; the treasure plan per level again (`levels/<n>.json`: mode and rolled slots), shown in a Part's pane as "Level N's plan" (shared by the Parts at that level, said so); treasure whose slot belongs to another level than its derived one gets the warning icon. **Planned XP per level** (counting event encounters, place encounters, unplaced encounters and quests) against what the next level takes replaces the storyline's ≈XP marks, which are removed (they counted only events' own encounters).
- **Story awards are quests on events**: `Quest.eventId?`; `Quest.partId` becomes optional; a quest shows with its Done box in its event's pane; a tiered award is two quests.
- **Kept**: one encounter per place and per event (a fight that happens at a time is an event linking the place; a place's own encounter is whoever lives there — say so in the docs, no rule); never inferring a place from `@` links (an event's fight takes its level from the event's marks and Part, never a linked place's); unique event links per direction; `Location.partId` (optional, inherited, no warning when missing — the "No Part" warning on places is removed).
- **One-shot display**: hide Arcs while there is one Arc, and the Parts table while there is one Part, independently (*The Midnight Mirror* has one Arc and two Parts: Parts table shown, Arcs hidden).
- **Where the story is**: the frontier may span Parts: the Parts table pins every Part holding a frontier event; Home names them ("Part 2, Part 3", or the first and "+1").
- **Later, wanted**: running scores and clocks (Trust, Resolve Points, a ten-tick countdown).

### Migration v2 (the DM's real adventure was converted to Parts-per-level on first open)

A version marker (`adventure.storyVersion: 2`) gates it (the first migration was gated on a missing `startLevel`). Freeze the old formula inside the migration file (each Part's level = `startLevel` + its index in sorted order, ids like `part-level-<n>`, and Parts the DM may have renamed or reordered since). For each Part whose old level is above the level in effect before it, write a mark on the Part, so **every derived level equals today's**. Places, quests, encounters and treasure keep their `partId`. Each `Part.treasure` goes back to `levels/<n>.json` (those names are free: the first migration renamed the old ones to `_legacy-<n>.json`), written atomically. **Backups use a new prefix** (`_legacy-v2-<file>`), and the migration must never read the first migration's `_legacy-` copies as current data (they predate the DM's edits since 2026-11-19). Log what can't be expressed to `_legacy-story-v2.txt`. Unit tests on a Parts-per-level fixture with renamed and reordered Parts, rerun idempotent.

### Rebuild steps

- **R1.** Pure `levelOf` (memoised map with sources) in `src/common/`, with fixture tests built from the three books' skeletons (invented names, the books' mark positions).
- **R2.** Types (`levelMark`, `Arc.endLevel`, optional `Quest.partId`, `Quest.eventId`, `storyVersion`) and migration v2.
- **R3.** Strip the Part constraints from `story.ts` and `story-handlers.ts` (contiguity, ends-only inserts, refusals, minimum one Arc/Part, level shifts, heirs); Part add/move/delete become ordinary saves.
- **R4.** Frames switched to `levelOf` everywhere (encounter builder, combat, quests, challenges, treasure); Rewards per level with planned XP and the slot warning; `PartTreasure` becomes the level's plan; remove the place "No Part" warning; When-events follow the party.
- **R5.** The mark UI and the level chips with sources; remove the storyline's ≈XP marks; frontier pins on several Parts, Home's line; one-shot display rule.
- **R6.** Quests on events (`Quest.eventId`, the event pane's quests with Done).
- **R7.** Docs: AGENTS.md, TODO.md, and this file's status.

## Vocabulary

| Word | Means | Was |
| --- | --- | --- |
| Adventure | the base unit: a 1-level module or a 30-level campaign, built the same way | Campaign |
| Arc | a folder over consecutive Parts; a name and notes | (new) |
| Part | exactly one level of the story; its level is its place in the order | (new; replaces the per-level `LevelPlan`) |
| Event | something that happens in the story: a node of a Part's storyline | `Location.event` (moved out of the location tree) |
| Leads to | a link from one event to another, optionally labelled | (new) |
| NPC | a stat block plus metadata | (new) |
| Story | the sidebar page holding Arcs, Parts and their storylines | (new; the docs' "Plot") |

## Decisions that shape the code

**Adventure.** Campaign is renamed Adventure everywhere: UI words, types, IPC names, the folder on disk (`campaigns/` becomes `adventures/`, moved on startup as `migrate-user-data.ts` moved the old userData folder). It gains `startLevel` (the first Part's level) and `partySize` (the size it's designed for; information only: the session's party is the active PCs).

**Parts and levels are one to one.** Every Part has one level, a level has at most one Part, and the Parts cover one unbroken run of levels: a Part's level is `startLevel` plus its index in the order. New Parts go at either end (after the last; "New Part before" on the first when `startLevel` > 1). Deleting a Part shifts the later ones down a level (its confirm lists them); its events go under No part. Parts move by Shift+drag in the Parts table, into any Arc: where a Part lands sets its level and its Arc. Arcs are folders over consecutive Parts.

**Content belongs to Parts.** Encounters, quests and treasure take their Part's level; they keep no level frame of their own. An event's encounter and treasure take the event's Part. A place may name its Part (`Location.partId`), and the places inside it take the same one unless they name their own; a place's encounter and treasure take that Part's level. A place with an encounter and no Part gets the warning icon. A quest names its Part. Treasure in no place, event or quest names its Part. Every encounter has a level frame through its Part (published encounters always have one); an encounter's own level (its difficulty relative to the party, DMG p. 56) is unchanged.

**No encounter variants.** An encounter is fought once: a DM who expects a different party size edits the encounter ahead of time (the builder shows difficulty for the size it's built for and for today's active PCs), and a last-minute change is made in the combat tracker, saving nothing. Another party size or level is a duplicated adventure (a Duplicate adventure action is needed, later).

**Events move from Locations into the story.** A story event holds what a Location event held (notes, at most one encounter, traps, treasure) plus its storyline place: a number ("1", "2a"), a name, a When line (a trigger: "first return to town"; an event with a When needs no incoming link), done, a banner image, its position on its Part's canvas. Where it happens is an `@` link in its notes, never a parent. Interludes are events, usually with a When. A place's summary lists the events whose notes link it. The fight's Player window background is the encounter's own, else its event's banner, else the party's current place. The 2026-11-19 inference of an event's place at combat start (`eventPlace`, `CombatState.placeId`, 9fbd67b) is removed: links never decide where a fight is.

**Where the story is.** The frontier: events not done whose incoming events are all done, or that have a When. The current Part holds the first frontier event without a When. The sidebar's Locations opens at the party's place, else the first place a frontier event links, else the top level. Home names the current Part.

**Level-up marks.** Milestones were dropped 2026-11-19: Parts are exactly one level each, so the end of a Part is inherently the level-up, and events carry no milestone mark (an old event file's `milestone` is ignored, and dropped when the event is next saved). Only the faint, approximate "≈ level N by XP" where the XP planned so far (in event-number order) reaches the next level remains. Most of the DM's tables level by milestone (here, by Part); XP stays a budgeting tool. How branches count toward XP is deferred.

**Rewards becomes an overview**, like Home: per level (= per Part), XP per PC (a bar: earned solid, planned light, toward the next level), magic items and gold as numbers "found / placed / budget" with a tooltip on every cell ("40 gp found by the party, 340 gp placed in the plan, 720 gp budgeted for level 2"), encounters done / planned, the Part as a link. The selected level's pane only corrects outcomes (encounter and quest done, treasure found). Building (+ New encounter, + Quest, the treasure mode, RC rolls, Suggest) moves to the Part's pane.

**NPCs.** A first-class entity: only the name is required. Fields: name; background (a note: who they are, as written or as the book prints); developments (a note: what changed in play); full-body portrait and token (the PC's editor); place (`locationId`, where they usually are); attitude (Helpful, Friendly, Indifferent, Unfriendly, Hostile: PF2e's attitude conditions, Player Core pp. 444, 447; 4e defines none; one toward the party, unset by default); creature; dead. The creature is linked (`creatureId`, `libraryId` or `compendiumId`, used live) or the NPC's own: a creature record with `npcId`, edited in the NPC's pane with the creature editor and left out of the Creatures list; editing a linked one from the NPC's pane makes it the NPC's own copy first (as editing a published entry clones it today). Adventure only (no Shared NPCs yet).

**Where NPCs show.** The NPCs page (the list, grouped by the Parts whose events link them, then "Not in the story yet"; + NPC and Delete only here) with the selected NPC's pane. A single NPC is edited wherever it is linked: a click on its link shows its pane in place of the current pane (Esc goes back). `@` with a name matching nothing offers "New NPC: <name>". The link's hover card shows portrait, name, attitude and the start of its background. A place's summary has an "NPCs here" line (the user icon; not on map pins). An encounter row can name an NPC (`npcId`), added from an NPCs tab in the encounter builder; in combat the NPC's name, description, portrait and token replace the creature's, each falling back to the creature's when the NPC lacks it. When combat ends with an NPC fighter defeated, End Combat asks Dead or Knocked out (a DM may want them alive). The monitor icon in the NPC's pane shows the portrait and name on the Player window (nothing else).

## Data

All plain JSON in the adventure's folder, one file per record, as the existing entity types (`quests/`, `connections/`) are; differential broadcasts as today.

| Record | Folder | Fields (beyond `id`, `createdAt`, `updatedAt`) |
| --- | --- | --- |
| Adventure | `adventure.json` (was `campaign.json`) | today's Campaign fields, `startLevel`, `partySize` |
| Arc | `arcs/` | `name`, `notes?`, `order` |
| Part | `parts/` | `arcId`, `name` (shown as "Part 2: The Old Chapel", the number from the order), `notes?`, `order`, `treasure?` (today's `LevelPlan.treasure`: mode, rolled slots) |
| Event | `events/` | `partId?` (none: "No part", only for migrated events), `number`, `name`, `notes`, `when?`, `done?`, `bannerImageId?`, `pos?` ({x, y} on its Part's canvas, in canvas units: the canvas is unbounded since 2026-11-20), `traps?` |
| Event link | `event-links/` | `a`, `b` (event ids, may be in different Parts), `label?`, `arc?` (as connections) |
| NPC | `npcs/` | `name`, `background?`, `developments?`, `imageId?`, `tokenImageId?`, `tokenCrop?`, `locationId?`, `attitude?`, `creature?` (`{ creatureId \| libraryId \| compendiumId }` or `{ ownId }`), `dead?` |
| Location | `locations/` | gains `partId?`; loses `event` (moved) |
| Encounter | `encounters/` | gains `eventId?` (beside `locationId`); loses `level` and `partySize` (from its Part and the adventure) |
| Encounter row | in its encounter | gains `npcId?` |
| Quest | `quests/` | `partId` replaces `level` |
| Treasure | `treasure/` | `eventId?` beside its place and quest; `partId?` replaces `level` for treasure in none of them |
| Creature record | `creatures/` | gains `npcId?` (an NPC's own) |

`levels/<n>.json` (`LevelPlan`) folds into Parts.

**Migration on open** (the only real data is the DM's one adventure, "Under the Needle"; keep the originals as `_legacy-*` like the other converters, and write each converter under `src/main/data/legacy-*.ts` with a unit test):

1. Campaign → Adventure: folder and file names; `startLevel` from the lowest level any encounter, quest, treasure or level plan has (else the party level); `partySize` from the active PCs.
2. Parts: one per level from `startLevel` to the highest level used, in one Arc "Arc 1", named "Level N" for the DM to rename; each `levels/<n>.json` into its Part.
3. Location events become story events: `partId` from their encounter's level frame (else none), the event's parent place written as a link at the start of its notes, its encounter's `locationId` becoming `eventId`, its treasure following it.
4. Encounters, quests and treasure with a level: a place takes the Part of its encounter's level (when its places disagree, the place itself names it), quests and loose treasure name the Part at their level; anything at a level with no Part goes under No part (events) or gets the warning icon (places).

## Steps

Each step is one or more focused commits on `roadmap`, with its tests, AGENTS.md (Implementation Status, Key Files) and TODO.md kept current. Commits stay local; the DM pushes. Build, test and run UI suites only in the Nix shell (`nix develop -c ...`), UI suites through `npm run test:ui` with hidden windows; never touch `~/.config/4e-dm-dashboard`. A step that adds UI adds or extends a UI smoke suite (`tools/ui-smoke/`, invented fixtures, registered in `run.cjs`) and passes `npm run test:buttons:ui`.

1. **Rename Campaign → Adventure** everywhere, with the folder migration. Mechanical; no behavior change. UI words: "Adventure" where the UI said "Campaign" (the sidebar section, Home, the Library's "Shared with every adventure", tooltips).
2. **NPCs, the record and the page**: the `npc` entity type (types, main store, IPC, renderer store, broadcasts); the NPCs page (sidebar, after Locations) as a list with the selected NPC's pane, laid out like the mock-up's Cast page (grouping by Part arrives with step 6; until then one group); the pane: name edited in place, portrait and token (the PC editor), attitude (a menu of the five, with "Not set"), place (a picker), background and developments (two notes, `NotesEditor`), dead; the `npc` link kind (search, open, hover card, "New NPC: <name>" from `@`); a click on an NPC link in another pane shows the NPC's pane in its place with Esc back; "NPCs here" on a place's summary.
3. **NPC creatures**: linked or own; the stat block in the pane (a line until opened), clone on edit, own creatures hidden from the Creatures list and deleted with the NPC (after a confirm).
4. **NPCs in combat and on the Player window**: `npcId` encounter rows and the builder's NPCs tab; the combatant's name, description, portrait and token from the NPC with fallback to the creature; End Combat's Dead / Knocked out question; the monitor icon sending the portrait and name.
5. **Story data**: Arcs, Parts, `startLevel`, `partySize`; content belonging to Parts (`Location.partId` inherited down the tree, `Quest.partId`, treasure, encounter frames derived); `LevelPlan` into Parts; the migrations above; the encounter builder's header and difficulty bar use the Part's level and the adventure's size beside today's active PCs; a place's pane shows its Part ("Part 2 · L2", or "from Old Chapel") and lets the DM set it.
6. **Events into the story and the Story page (table mode)**: the event and event-link records; Location events migrated and removed from the Location page (its Events section, + Event, event rows); a place's summary lists the events linking it; the combat background rule (removing `eventPlace`); the Story page: the adventure's Parts table (grouped by Arc; Level, Part, Events done/total, Encounters, Places, the "story is here" pin; click shows the Part in the pane, double click or Enter opens it; right click: Open, New Part before, Delete; Shift+drag moves; + Arc, + Part; a "No part" row only while migrated events remain) and the adventure pane (levels, designed size, where the story is); a Part's view: a name bar (path, name edited in place, level, "For 5 PCs · 4 today"), the back arrow (and Esc) up to the Parts table, the storyline as a table (#, Event, When, Places, Encounter, Done; ≈XP dividers), the Part's pane (notes, the places and NPCs its events link, quests with + Quest, the treasure budget with its mode and Suggest) and the event pane (number and name in place, banner, When, notes, its encounter with Start combat, treasure, places, NPCs, comes after / leads to; Done toggle; ⋯ and right click: Connect to…, Done, When…, banner, Move to Part N, Delete); new events only inside a Part; NPCs page grouped by Part.
7. **Storyline graph**: the Location map's canvas in sketch layout (zoom, pan, fit; unbounded since 2026-11-20), events as nodes (number, name, When, encounter difficulty dot; done faded, frontier outlined), leads-to links with labels and arrowheads (the connection layer's drawing, arcs and Shift+right-drag), stubs to events in other Parts (a click goes there), Shift+drag moves an event, double click the empty canvas makes one, the graph/table toggle (stable, one choice in localStorage), ≈XP marks; where the story is (the frontier) driving the Parts table's pin, the Locations entry and Home's line.
8. **Rewards as overview**: the read-only per-level table and the outcomes pane, building controls gone (now in the Part's pane).
9. **Pop-outs**: the event pane, the Part's pane and the NPC pane into their own windows (`usePopoutWindow`); a click on a place link in a popped-out pane opens it on the main window's Locations page.

Later, not in these steps: tracking an NPC on the map, alternate names for NPCs and unidentified creatures, developments dated by session (needs a session record), Theater inserts on the Player window (full-body portraits sliding in over the background with names, after Foundry's Theatre Inserts; its own proposal), Shared NPCs, per-PC attitudes, encounter pools, how storyline branches count toward XP, building an encounter from an event, Duplicate adventure.
