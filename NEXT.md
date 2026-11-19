# Next: planning the Plot page

Handoff notes for the agent that plans the **Plot** feature with the user (written 2026-11-19). Nothing about Plot is decided yet: the first job is a solid plan, made with the user, before any code.

## How this user works (read these first)

- `AGENTS.md` is the canonical repo guidance. Its Rewards, Quests/skill challenges, Location page, Events, Connections, Home board and encounter-name paragraphs describe what Plot will build on.
- The user's memory notes live in `~/.claude/projects/-home-smichaels-Projects-tabletop-dashboard/memory/` (index in `MEMORY.md`). The ones that shape design work most: `choose-where-used` (rules options are picked in place, per level or page, not as campaign settings; plan by level frames), `build-vs-run` (builders only build; running state lives elsewhere), `overlay-not-new-ui` (prefer existing UI over new pages and modes), `double-click-edits-text`, `terse-labels`, `stable-toggles`, `no-displacing-or-redundant-notices`, `app-design-language`, `source-rules-claims` (cite book and page for every 4e rules claim; never from memory).
- What worked on the Locations feature (2026-11-18/19), worth repeating:
  1. A proposal doc listing several options per question, with a recommendation each, and open questions answered by the user in comments. The Locations one is the Claude Doc "Locations, Maps and Encounters: Proposal": https://claude.ai/artifact/9KbHHGV9Q8D2Lv2kgrwryX (its Decisions table records every answer).
  2. A clickable HTML mock-up published as an artifact, iterated many times on the user's feedback before any code: https://claude.ai/artifact/DFBdDMkBkCfWpcC3nVXNGg (source was a scratchpad file). The user gives detailed UI feedback on a mock; expect many small rounds.
  3. Implementation by subagents with a full written spec (the approved mock plus the decisions), committed one change at a time, with UI smoke tests (`tools/ui-smoke/`, hidden windows) and AGENTS.md/TODO.md kept current. Commits stay local; the user pushes.
- Recurring preferences from that work: no edit modes for a few fields (double click edits text in place); no permanent how-to text (tooltips instead); short labels; toggles never shift layout; right-click menus for actions on things; Shift+drag for moving things on maps; the DM is a heavy keyboard and Vim user (but Backspace/Esc-Esc navigation was rejected as too easy to hit by accident).

## The idea so far (the user's words, paraphrased)

- There are two kinds of "where": where the party physically is (now built: each PC has `PlayerCharacter.locationId`, "The party is here", Move PCs, shown on Home and the Player window), and where the story is happening for the foreseeable future ("this town, for the next few levels"). The second was deferred to Plot.
- Plot would be a page where the DM plans out locations, encounters, treasure, quests and so on, level by level. Only a vague idea so far.
- The assistant's earlier suggestion (not decided): Plot could grow out of the **Rewards** page, which already plans by level frame (each level's encounters with XP, quests, treasure budget and meter, "+ New encounter"), adding each level's setting ("Levels 4-5: Harrowmere"), so it answers "what happens at this level, and where". The Locations entry could fall back to that setting when no PCs are placed.

## What exists that Plot would build on

- **Level frames** (`src/common/rules/rewards.ts`, `treasure.ts`): encounters (`Encounter.level`, `partySize`), quests (`Quest`: name, kind minor/moderate/major, level, done, notes) and treasure (`Treasure.level`, or its quest's) are each planned for a party level. Per-level settings live in `LevelPlan` (`levels/<level>.json`, today only the treasure budget mode and rolled slots), "the place for per-level settings".
- **Rewards page** (`src/renderer/components/rewards/RewardsView.tsx`, `RewardsMeter.tsx`, `Quests.tsx`, `encounter-xp.ts`): a list of levels beside the selected level's pane (encounters, XP per PC against the next level, quests with reward treasure, treasure by DMG parcels / RC rolls / free, Suggest).
- **Locations** (the map view, one level of places at a time; events as floating happenings with their own encounter and treasure; connections; keys like "C3"; PC locations; the Player window's map). Encounters belong to a place or an event; treasure belongs to a place, an event or a quest, never an encounter.
- **Encounters** have optional names of their own (`encounterName` in `src/common/encounter-name.ts`); there is no Encounters list page any more (dropped 2026-11-18: reached through locations, events, Rewards and the command palette).
- **Notes with entity links** (`entities/NotesEditor`, `@` links to locations, encounters, PCs, compendium entries) are used for location and campaign descriptions.

## Open questions to settle with the user

- What should opening Plot answer: "what happens at each level, and where", "what's next for the party", or both?
- Its unit of planning: levels (like Rewards), chapters or acts of an adventure, sessions, or levels with chapters inside?
- What belongs on it: the setting (where the story is), quests, key encounters, NPCs (not modelled yet; the entity-link registry is ready for a new kind), story beats or notes, treasure and XP?
- Plot and Rewards: replace, absorb, or sit beside each other?
- How "where the story is" interacts with the Locations entry (opening there) and the Home board.

## After Plot

The user plans to port a real published adventure as a test case (books are in `4eBooks/`, never to be published or committed). From a first look at *Keep on the Shadowfell* (H1): areas are keyed ("A1: Kobold Ambush", "Area 1: Goblin Guard Room", "Area 7: Skeletal Legion", "Interlude Three: The Dead Walk"); some keyed entries are events, some places named for their fight, and encounters carry their own names, which the current model supports (events, keys, optional encounter names). Expect gaps to show up there (NPCs, read-aloud text, interludes, multi-part encounters).

## In flight when this was written

A subagent was finishing small Locations leftovers on `roadmap`: changing a map's key letter, Home board on double-click editing with a ⋯ menu (no edit mode), inferring where an event's encounter happens when combat starts (party's place, else the selected pin, else the event's parent), and drag-to-reorder rows in a location's table that renumbers keys (shift-until-gap). Check `git log` and TODO.md for what landed.
