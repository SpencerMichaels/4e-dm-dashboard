# Handoff: gaps found by the Feast of Ravenmoor test conversion

For a fresh agent. Written 2026-12-11. The `convert-adventure` skill and its tools were tried on a second Pathfinder module (*Feast of Ravenmoor*) in a sandbox app instance. The point was to test the app, the MCP tools and the skill; the conversion itself was never meant to be finished. The test found the gaps below. They are also listed in `TODO.md`, under "Adventure conversion".

## Read first

- `AGENTS.md`: the canonical description of the app, its working agreements (Nix shell only, hidden test windows, ask before adding a production dependency, no pane in pane, terse labels, and so on) and the DM's design rules. Read at least "Notes and entity links", "The Story page", "Rewards by level", "Rooms on battle maps" and the agent-assisted authoring paragraph.
- `docs/AUTHORING.md`, "Adventure tools": the MCP server's adventure tools (`src/main/authoring/adventure-tools.ts`).
- `skills/convert-adventure/SKILL.md` and its sub-skills, and `tools/convert/` (`pdf-extract.ts`, `check.ts`, `build.ts`, `audit.ts`, each with unit tests).
- The DM's memory notes in `~/.claude/projects/-home-smichaels-Projects-tabletop-dashboard/memory/` (index `MEMORY.md`), especially `conversion-skill-decisions`, `test-conversions-test-the-app`, `structure-serves-ideas`, `overlay-not-new-ui`, `terse-labels` and `source-rules-claims`.

## Rules for this work

- **The app knows nothing of conversion.** Each app gap below is a general feature any DM would use. Design it that way: no conversion fields or flags.
- **Gaps 1–4 change the UI or the data model.** Propose the design to the DM before building: options with a recommendation, a mock-up where the UI is new. The DM gives detailed UI feedback. Gaps 5–7 are small tool and skill fixes; just do them.
- **Ask before adding a production dependency.** Gap 1 may need TipTap extensions.
- **Book text and images are private.** Use only invented content in tests and fixtures. The test book's working folder (`~/Downloads/Feast of Ravenmoor/`) is the DM's; you may read it to reproduce a gap, but copy nothing from it into the repository.
- **Build and test in the Nix shell only.** Run UI suites with `npm run test:ui -- <suite>` (hidden windows, temporary userData). Never write `~/.config/4e-dm-dashboard`.
- **Commit one change at a time** (attribution as in recent commits), and keep `AGENTS.md`, `docs/AUTHORING.md`, the skill and `TODO.md` current. Commits stay local; the DM pushes.

## The gaps

### 1. Notes can't show tables or images (app)

**What.** Notes (place descriptions, event notes, NPC background, Part notes) are TipTap with `@tiptap/markdown`, stored as Markdown (`src/renderer/components/entities/NotesEditor.tsx`). They hold no tables or images. A book's rolled tables (Ravenmoor's rumours, festival events, deterioration tables) become Markdown lists. Its handouts and in-text images (a letter, a symbol) have nowhere to go.

**Why it matters.** At the table the DM rolls on these tables, and the Notes panel on Play is the dashboard's one detail area.

**Likely shape, for the DM to decide.**
- Tables: GitHub-flavoured Markdown tables, edited in place like the rest of the note.
- Images: the adventure's own images (`assets/images`, ids from `import_image`) as inline image nodes, stored as `![alt](image:<id>)`, with an image link kind or Markdown image syntax.
- Questions for the DM:
  - Rolling: should a table offer "roll"?
  - Do images show on Play (no in-place editing there)?
  - Can an image be sent to the Player window, as a handout?

**Then.** The convert skill (`text.md`, "Notes can't show tables or images") and `convert:audit` treat tables and images as content.

### 2. No entity link kind for a Part (app)

**What.** The link kinds are a registry (`src/renderer/components/entities/entity-kinds.tsx`): location, encounter, event, pc, npc, and the compendium kinds. A Part has none, so "see Local Reactions" (a sidebar now in a Part's notes) can't be a link.

**Likely shape.**
- A `part` kind: search by name, a hover card (its name with "Part N", its level, the start of its notes), and open (the Story page on that Part, `StoryView` with `partId`).
- An Arc kind only if the DM wants it.

**Then.**
- Add `part` to the link checks in `src/main/authoring/adventure-tools.ts` (`LINK_TYPES`) and `tools/convert/check.ts`.
- Update `skills/convert-adventure/text.md` ("No link kind for a Part").

### 3. Treasure has no quantity (app)

**What.** `Treasure` (`src/common/types/treasure.ts`) is one item reference or one money line. Three potions are three records. "4 vials of antitoxin" can't be one item line.

**Where it reaches.**
- The treasure rows and pickers (`src/renderer/components/treasure/`).
- The grant dialog (`treasure/grant.tsx`).
- Rewards' counting: `treasureShare`, `levelTreasure`, `rewardsByLevel` in `src/common/rules/rewards-overview.ts` and `treasure.ts`, and the DMG's potions-per-level warning (DMG p. 126).
- Slots: does a quantity of 3 fill one slot?
- What End Combat grants.

**Likely shape.** An optional `quantity` on item treasure (missing means 1), shown as "3×". Every count multiplies by it. Ask the DM how it meets slots and partial finds ("found 2 of 3"?). No migration: old records have none.

### 4. Find rooms and Grid… run only in the dashboard UI (app and MCP)

**What.** `findRooms` (`src/common/room-areas.ts`) is pure, on an RGBA buffer. It runs only in the renderer (`findRoomsOnMap` in `src/renderer/components/adventure/location-areas.tsx`), from the brush icon on a map. An agent can place pins (`mapPos`, `mapSeeds`) through MCP but can't make the rooms, so a converted adventure's battle maps wait for the DM.

**Likely shape.**
- An MCP tool `find_rooms { locationId }` that runs the same pipeline as `findRoomsOnMap`:
  - the grid (saved, else found);
  - `mapFromRooms` (`src/common/map-blocks.ts`);
  - the openings.

  It runs in main, on the map image decoded there (Electron's `nativeImage.toBitmap()` gives BGRA), and saves through `saveRecord`. Its rule is the same as the UI's: from scratch, and asking first (refusing without `force`) when any area or block was painted since the last run.
- Share the code rather than duplicating it: move the orchestration out of `location-areas.tsx` into `src/common/`.
- This pairs with the existing TODO item "Rooms, later: an authoring/MCP tool that renders a map with its computed areas overlaid, so an agent can review them". Consider doing both, so an agent can check its result.
- Then call `find_rooms` from `convert:build` (or the skill) per battle map, and drop "only the DM does Find rooms" from `skills/convert-adventure/build.md`.

### 5. `convert:pdf map` can't blank a drawing on a map image (tool)

**What.** `map --crop l,t,r,b` cuts one rectangle from a page render. Kriegler Manor's map has an elevation drawing of the house beside the floor plan, and no rectangle drops it without cutting room J9. Map titles and compasses printed inside the art are the same problem in a smaller way.

**Shape.** A repeatable `--blank l,t,r,b` on `map` (fractions of the crop) that fills those rectangles with the map's background colour (or transparent), plus a unit test on an invented image. In `tools/convert/pdf-extract.ts`: `readPng` and `writeRgbaPng` are there already. Then update `skills/convert-adventure/extract.md` and `text.md` (the "drawing printed on a map image" rule).

### 6. `mechanics.md` has no row for escaping restraints (skill)

**What.** `skills/convert-adventure/mechanics.md` maps PF rules in text to 4e. It has no row for escaping ropes, manacles or a net. The test agent used PHB p. 181. **Verify that page** in `4eBooks/` (`nix shell nixpkgs#poppler-utils -c pdftotext -f 181 -l 181 "4eBooks/D&D 4th Edition - Player_s Handbook.pdf" -`), then add the row with its citation. Cite nothing from memory.

### 7. `search` misses exact names (tool)

**What.** `search` (`src/common/authoring/core.ts`, used by MCP `search` and the CLI's `search-local`) didn't return the published Magic Weapon item for "Magic Weapon". It did for "magic weapon enhancement".

**Possible causes, unverified.**
- `query.level` is compared with `content.level`, an item's lowest version, so items whose versions include the asked level are dropped.
- The score barely rewards an exact name match.

**Shape.** Match level against an item's versions (`levels`), and rank an exact or prefix name match first. Add unit tests on an invented catalog.

## How to check your work

- Unit tests: `nix develop -c npx vitest run`. Types: `nix develop -c npm run --silent typecheck:node`.
- UI suites for what you touch:
  - notes: `story`, `locations`, `npcs`;
  - links: `story`;
  - treasure: `story`, `npcs`, `combat`;
  - rooms: `rooms`.

  Run with `nix develop -c npm run test:ui -- <suites>`. A new behaviour gets a check in the suite that owns it (invented content only: `tools/ui-smoke/fixtures/`).
- For the MCP and convert tools, a sandbox app instance:
  1. build into a private folder (`electron-vite build --outDir <absolute path>`);
  2. start Electron with a temporary userData, `FOUR_E_HIDDEN_WINDOWS=1` and Settings › AI agent on (`app-settings.json`: `{"agentConnection": true}`);
  3. call the tools with `npm run --silent authoring -- <tool> - --connection <userData>/authoring/connection.json`.

  The UI suites show how to start such an instance (`tools/ui-smoke/dashboard-smoke.cjs`).
