# Step 2: text and structure

Read all of `text.md` before deciding the structure. Then write `content.json` in the working folder: the adventure as the app will hold it, so the build is mechanical. The app's types are in `src/common/types/` (read them: `adventure.ts`, `encounter.ts`, `treasure.ts`) and AGENTS.md describes each feature.

## content.json

One object; each list holds records as `save_records` takes them, with **readable ids** you choose (`a8`, `k12`, `ev-arrival`, `npc-viorec`: letters, digits, `-`, `_`), so records refer to each other before any exists:

```jsonc
{
  "adventure": { "name": "", "description": "", "startLevel": 3, "partySize": 4, "_banner": "img/p001-006.png" },
  "root": { "name": "<the setting>", "description": "", "_map": "maps/town.png" },
  "arcs": [{ "id": "arc", "name": "", "endLevel": 4 }],
  "parts": [{ "id": "part-1", "name": "", "notes": "", "levelMark": 3 }],
  "locations": [{ "id": "k12", "parentId": "chenowitz", "key": "12", "name": "", "description": "", "mapPos": { "x": 0.46, "y": 0.49 }, "partId": "part-4" }],
  "connections": [], "npcs": [], "events": [], "eventLinks": [], "encounters": [], "quests": [],
  "items": [{ "id": "item-ledger", "name": "", "level": 4, "flavor": "", "description": ["paragraph", "paragraph"] }],
  "treasure": [{ "id": "t-k5", "locationId": "k5", "item": { "itemId": "item-ledger" } }, { "id": "t-k9", "locationId": "k9", "money": { "text": "a purse of coins", "gp": 60 } }],
  "_omitted": [{ "page": "1", "starts": "first words of the paragraph", "why": "credits" }]
}
```

- A field starting with `_` is yours, never sent: `_map`, `_scene`, `_banner`, `_portrait`, `_token` (working-folder image paths the build imports into `mapImageId`, `sceneImageId`, `bannerImageId`, `imageId`, `tokenImageId`), `_pages` (printed pages it came from), `_source` (the PF numbers you converted, for the audit: they stay in this private file).
- `root` is the adventure's top-level place (it exists already; the build renames it). Refer to it as `root` (`parentId`, `where`, links); other places without a `parentId` go into it.
- `items` are only the custom placeholders (`items.md`); a published equivalent is referenced straight from its treasure (`item: { "compendiumId": "..." }`).
- `_omitted` lists the paragraphs deliberately left out, for the audit.

## Structure

- **One Arc** for the adventure, its `endLevel` the level the party reaches by its end (the book's advancement). **Parts** as the book's parts, in order. `adventure.startLevel` is the book's level and `partySize` the book's party. A level mark only where the book itself says the party levels mid-adventure (an event's or place's `levelMark`, or a Part's), never because converted XP adds up sooner.
- A one-Part book is a one-shot: the app hides the Parts table (AGENTS.md, "The Story page").

## Places

- Places nest by **what is physically inside what**: the town holds its buildings, a building its rooms.
- A **separate plane or demiplane** reached from a room goes under the root, not inside that room, with a connection ("Portal") between them.
- **Keys** as printed. A map whose keys share a letter before a number ("K1"-"K13"): the letter is the map holder's `keyPrefix`, the rest each place's `key` ("12", "8a"); the app shows "K12". A map keyed by bare letters ("A"-"K", a town): no `keyPrefix`, each `key` the letter. Maps may share a letter.
- **Maps** go on the place that holds them (`_map`), on its own image; `mapPos` of each place inside it from its printed key (`maps/<name>.labels.json`), as 0-1 of that map. **Group rooms** (one key naming several rooms, a room printed in two parts) get `mapSeeds` at the other labels.
- **Floors** of one building drawn on one image are not separate places: the rooms are the building's places.
- A place without its own map but with places inside it (a farm, a manor) needs `mapSketch: true` or a map image to have a page (AGENTS.md, "Only containers have pages"); prefer the book's map.
- **Connections** only for ways between different maps, or between places on a sketch: never a way an image map already draws, never stairs, never a relationship ("mirror image": that's lore, it goes in text). A two-way passage is ONE connection. A place and its own descendant connect only as an entrance (the way in and where you land), never as an exit "to outside".
- `revealed` stays unset (hidden): moving the PCs reveals places as they arrive.

## Text: where each paragraph goes

- **The book's exact text** for read-aloud boxes, area descriptions, events, NPC introductions. **Never change a word inside a read-aloud box**, links included: a name there stays plain text.
- A **place's description** holds facts about the place: what it is, what's there, its read-aloud box (as a Markdown quote, `> `), room mechanics (Development, Hazard, Treasure lines, converted). Sentences about the plot (what the PCs do, motives, the route, the order of play) move verbatim to the **event** where that happens.
- **Events** are scenes and plot beats (an arrival, an ambush, a festival contest, a confrontation), numbered in story order within their Part. **Where** (`where`) is where it **happens**, usually one place, not every place its text mentions; empty when it happens wherever the party is. **When** only for an event tied to a time or a trigger outside the map ("Midnight", "When the PCs leave the manor"); a When on every event breaks the frontier. **Leads to** links (`eventLinks`, `a` → `b`) follow the plot.
- **Lore, rumour and knowledge tables** live with their subject (the town's lore in the town's description), not as events.
- **Adventure background, summary and conclusion** go in the adventure's description; a Part's intro in the Part's notes. Sidebars go on the record they are about (a disease on the disease, an artifact on its item, a planar trait on the plane); a world-setting sidebar ("Where on Golarion?") in the adventure's description.
- **No leading heading** repeating the record's own name or key.
- **A paragraph about both a person and a scene** (an NPC described where the party meets them) goes in both: the event's notes and the NPC's background (the DM, Feast of Ravenmoor).
- **Creatures' tactics** go to the NPC's `tactics` when the creature is an NPC; otherwise to the encounter's `description`, without PF numbers.
- **GM-only lore** (what really happened, the cult's secrets) goes on the record it is about: an NPC's background, the place, or the adventure's description for the whole plot.
- **Two printed introductions of one area** (a section intro and the keyed entry): the keyed place takes both, in reading order.
- **Subareas named in the text but not printed on the map** ("K8a") are places without `mapPos`, inside the keyed place.
- **No link kind for a Part**: refer to a Part by its name in plain text.
- **Rules in text** are converted (`mechanics.md`), and **money in text** too, plot sums included (`treasure.md`).
- **Stat blocks never go in text.** Leave them out (the monster pass reads them from `text.md`). The narrative "Creatures:" paragraphs stay. Drop PF stat parentheticals from text too ("(LN female human expert 2)", "(CR 3)", "XP 800"): they are PF stat lines.
- **Notes can't show tables or images**: a table becomes a Markdown list; tell the DM in the report.

## Links

- Every mention of an NPC or a place in record text (outside read-aloud boxes) is an entity link: `[Name](npc:npc-viorec)`, `[Name](location:k12)`. Never a link to the record itself.
- A key mention ("K12", "area A8") is **replaced** by the place's link: the app shows it as "Name (Key)".
- "See page 12" becomes a link to what that page covers, is removed when it points to the record itself, and stays only when it cites another book.

## NPCs

One record each (`npcs`): `name`; `locationId` (where it is when the adventure starts); `attitude` toward the party at the start (helpful, friendly, indifferent, unfriendly, hostile: PF2e's five, since 4e has none); `knownAs` when the party meets it under another name; `_portrait` (and `_token`) from the book's art; `background` (the book's introducing text); `tactics` (the book's tactics and morale prose, without numbers); `dead: true` for a body or a corpse the party finds; no `creature` (the monster pass). An NPC whose art gives away a secret (a villain's true form) gets the art of its public face as `_portrait`. A conditional attitude ("friendly once the trial is won") stays in prose. Link every NPC from the events it appears in, or it lands in "Not in the story yet".

## Art

- Maps on places (`_map`). A drawing printed on a map image but not part of the map (an elevation of the house beside its floor plan) is cropped out of the map; use it as the place's `_scene` if it shows the place. Art of a scene on its **event** (`_banner`: the event's banner can show on the Player window); art of a place on the place (`_scene`) only when it shows the place itself. NPC portraits on NPCs. The cover on the adventure (`_banner`) if the DM wants it.
