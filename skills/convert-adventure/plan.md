# Step 3: the plan, and the DM's approval

Nothing goes into the dashboard before the DM approves the plan. Write `plan.md` in the working folder from `content.json`, then give the DM a summary in chat (the file holds the detail) and wait.

## plan.md

Short sections, tables where rows repeat (columns named once in a header row), the book's names, printed pages:

1. **The adventure**: name, party level and size (from the credits), its advancement (where the party levels), one Arc, the Parts with their levels.
2. **Places**: the tree (indented list: name, key, map), which places have a map image and which a sketch, connections and why each.
3. **Story**: events by Part, numbered: name, Where, When (if any), leads to, its encounter or quest.
4. **NPCs**: name, at, attitude, known as, dead, portrait; which events link each.
5. **Encounters**: place or event, the book's CR and the party level there (from `_source`; this file is private), the PF tier, the 4e target level and tier, the creatures it will need (count, PF creature, the rank and level the share rule gives) for the later monster pass.
6. **Numbers**: DCs (count; any that landed between tiers), treasure lines with their 4e values and the level totals against the budget, quests from story awards.
7. **Items**: each with its 4e level, a published equivalent when there is one, else a placeholder and the candidates you saw.
8. **Left out**: what you won't transcribe and why (credits, OGL, ads, stat blocks), and anything that has no home in the app yet (a rolled table, a handout image).
9. **Judgment calls and questions**: every choice the book doesn't settle, with your recommendation; mark the ones that change the game.

## In chat

A summary the DM can answer in one reply: the structure in a few lines, the counts (places, events, NPCs, encounters, treasure, items, DCs), then the numbered questions, each with its options and your recommendation (`AskUserQuestion` for the ones with a few clear options). Say where `plan.md` is.

Apply the answers to `content.json` and `plan.md`. Ask again only about what the answers opened up. Then build (`build.md`).
