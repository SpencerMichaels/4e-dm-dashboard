# Handoff: next app tasks (2026-12-11)

For an agent picking up app work on the 4e DM Dashboard. The previous session ended with everything committed on `roadmap` (HEAD 12f5f59 or later), the checkout clean apart from `NEXT.md` (someone else's: don't touch or stash it). Commits stay local; the DM pushes.

The Midnight Mirror (TMM) conversion work is **not** in scope here: it happens later, separately. A separate agent works on the conversion skills (`skills/convert-adventure/`, `tools/convert/`, `docs/conversion-skill-handoff.md`); don't edit those files.

## Read first

- **`AGENTS.md`**: the canonical description of the app. Keep it current with every change. These sections matter most here:
  - Working Agreements
  - the Pointer grammar
  - Play
  - the Location page
  - Rooms on battle maps
  - Connections and Exits
  - Story data
  - NPCs
  - Rewards
  - Icons
- **The DM's preferences and decisions:** the memory files in `~/.claude/projects/-home-smichaels-Projects-tabletop-dashboard/memory/`. `MEMORY.md` indexes them. The ones that shape UI work:
  - `terse-labels`
  - `stable-toggles`
  - `match-sibling-styling`
  - `buttons-look-like-buttons`
  - `double-click-edits-text`
  - `no-pane-in-pane`
  - `home-is-viewing` (Play is for viewing: state vs detail)
  - `labels-in-headers`
  - `keys-vs-pointer`
  - `structure-serves-ideas`
  - `dont-systematize-simple`
  - `play-before-prep`
  - `source-rules-claims` (cite book and page for every 4e rules claim, never from memory)
- **`TODO.md`:** the backlog.

## Hard rules

- **Nix shell only:** builds, tests and installs run in `nix develop -c <cmd>`, never `nix develop path:.`.
- **The DM's real data:** `~/.config/4e-dm-dashboard` holds it. Never write it from code or tests.
  - Data fixes happen only with the app closed, after a backup in the repo's gitignored `.backups/userdata/<date>/`.
  - Never put files in the home folder.
- **UI tests:**
  - Run them with hidden windows (`FOUR_E_HIDDEN_WINDOWS=1`; `npm run test:ui` does this).
  - Use invented content only.
  - Stub `confirm`.
- **Book text and images are private:** never put them in the repo, tests or commits. 4e books are in `4eBooks/` for checking rules (`nix shell nixpkgs#poppler-utils -c pdftotext -f N -l N "<pdf>" -`); cite pages, no prose.
- **Production dependencies:** ask before adding one.
- **Before a commit,** run `nix develop -c npm test`, `npm run typecheck:node`, `npm run build` and the relevant `npm run test:ui -- <suites>`, plus a full `npm run test:ui` for broad changes. Look at screenshots at normal size for UI work.
- **Commit message style:** look at `git log`. End each commit with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Proposals:** the DM likes a short proposal with options and a recommendation before building anything sizeable. Ask about genuinely open design choices, but don't over-ask.
- **The DM's input:** the DM is a heavy keyboard user on a ThinkPad (Hyprland). Panning is a middle drag; the TrackPoint's scroll method was set to none so a middle drag reaches apps. A libinput three-finger drag arrives as a left drag.

## Tasks, roughly in order

### 1. DC objects in notes (proposal first)
Memory `dc-objects` has the DM's design kernel.
- **What it is:** a DC is an inline object in Markdown notes. The DM writes "a hard check for this level", and it shows the 4e DC for the note's level.
  - The levels come from the DC by Level table, RC p. 126, already coded as `challengeDc` in `src/common/rules/`.
  - The note's level is derived through `storyLevels`. Something that follows the party uses the party's level now, as encounters do (`runLevel`).
- **The DM's answers so far:**
  - Every DC is an object, fixed DCs too (a kind or a "fixed" option).
  - Checks carry no success or failure; that stays prose.
  - DCs show the same way on Play's notes as elsewhere.
- **To design:**
  - The Markdown storage. Readable, like entity links `[Name](kind:id)`, e.g. `[DC 21 Perception](dc:hard?skill=perception)`.
  - The insert gesture: typing `DC` opens a picker, as `@` does.
  - Tier, skill and adjustment (±2, ±5).
  - The tooltip, e.g. "Hard DC for level 5 (RC p. 126)".
  - The level for NPC notes (where the NPC is).
  - Possibly marking which active PCs' passive Perception or Insight beats it.
- **Test material:** TMM has 47 DCs as plain text, e.g. "DC 13 Perception".

### 2. Read-aloud styling
- **Why:** published adventures have boxed read-aloud text. TMM has 27, currently blockquotes indistinguishable from quotations.
- **What:** give notes a distinct read-aloud block, stored readably in Markdown.
  - Its look should match the app's note styles.
  - It must survive the TipTap editor (`NotesEditor`, `@tiptap/markdown`).
- **Options for the syntax:** a fenced or marked blockquote, or a custom container. Propose one.

### 3. Source-reference sidecar and candidate hints (proposal first)
The DM's decisions are in memory `conversion-automate-numbers-not-choices` and `converted-content-final-only`, and in `docs/conversion-skill-handoff.md`.
- **The rules:**
  - The app has no notion of conversion and stores only final 4e content.
  - The one sanctioned exception: what an encounter, treasure drop, skill challenge or NPC was in the original adventure lives in a **disposable sidecar** beside the adventure (`adventures/<id>/_source/`). It is not part of the content.
- **What to build:**
  - The app shows the sidecar as a reference panel while the DM builds that record (the encounter builder, treasure pickers).
  - Add "candidates near this target" hints. The automatic conversion does only number crunching; **the DM selects creatures and items.** The app helps by filtering candidates by level, XP or value range and theme, and comparing them to the source's scale.
- **Coordination:** the sidecar format must be agreed with the conversion side. Read the handoff doc and the convert-adventure skill files, but don't edit them; propose the format to the DM.

### 4. Sessions and dated developments
- **What:** a session record (number, date), so NPC Developments, events done and similar can carry "Session 3".
- **Constraint:** keep it light (`dont-systematize-simple`).
- **Proposal first.**

### 5. Companions in difficulty pills
- **The gap:** the Location page's and storyline's encounter difficulty pills ignore companions. Main's encounter XP knows none.
- **What exists:** the encounter builder already offsets each companion by a standard monster of its level (DMG2 p. 33, `src/common/rules/companions.ts`).
- **What to do:** make the pills consistent.

### 6. NPC relationships graph
- **What:** on the NPCs page, a table/graph toggle showing NPC relationships and factions as a force-directed graph, like Obsidian's graph view.
- **Pattern:** each category's page shows a table or a graph of relations: the locations map, the storyline graph.
- **Constraints:** reuse the canvas pieces (`use-map-view.tsx`, the storyline graph) and the Pointer grammar.
- **Proposal first:** what a relationship is (data), and how factions show.

### 7. Item art
- **The gap:** item records have an `art` slot in their envelope (like creatures), but `item/ItemStatblock.tsx` doesn't show or edit it.
- **What to do:** add it the way the creature viewer and editor do (`CreatureImageEditor`). TMM's mirror art will go there.

### 8. Small checks
- **Storyline graph cards:** check they draw a target-only encounter's difficulty hollow (dashed), as the pills and map labels do (`Encounter.targetLevel`, `src/common/rules/encounter-target.ts`). Fix it if not.
- **Web typecheck:** `npm run typecheck:web` still shows older type errors (project boundaries, aliases, component typing). Clean them up where practical.

## Recently built, for context

All of this is in AGENTS.md.
- **Play (formerly Home):**
  - **Lists:** click shows a row in Notes, double click stages in Cast.
  - **Title bars:** icons in one fixed order.
  - **Events:** place buttons on events, never automatic tab switches.
  - **The Player window per tab:**
    - theater inserts;
    - the map framed around what's revealed or around the party (the `locate` toggle, `f`);
    - PCs only on the Player map, never NPC chips or place names.
  - **Moving PCs** reveals where they go. Onto a map with rooms, they land in room 1 unless they're already on that map.
- **Maps:**
  - **Rooms:** Find rooms is order-independent, records doors (shown as marks in the rooms view), and has Hide all / Show all.
  - **Blocks and exits:** PCs can stand on blocks. Exit arrows and Nearby's Exits band move the group.
  - **Connections** may end on blocks (`aBlock`/`bBlock`); stairs between floors are connections.
  - **Image-map pins:** no ring. The name label sits under the printed key; both are handles.
  - **Sizing:** markers and chips scale with the map, labels don't.
  - **The Locations page** is reference and editing only: no party state.
- **The Pointer grammar:**
  - scroll zooms;
  - middle drag pans;
  - plain drag moves things;
  - right drag or the link handle connects;
  - menus on canvases open on release.
- **Encounters and NPCs:**
  - `Encounter.targetLevel`: an empty encounter counts its DMG pp. 56-57 budget.
  - NPC Tactics notes.
  - Treasure carried by NPCs (`Treasure.npcId`).

## Waiting on the DM (no action)

- Tallowthroat's stats (a disease record in TMM).
- TMM's treasure and encounter choices: later, with the conversion work.
- Pushing `roadmap` to `main`.
