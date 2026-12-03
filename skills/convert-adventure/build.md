# Step 4: build in the dashboard

The dashboard must be running with Settings › AI agent › **Let a local AI agent connect** on, and its MCP server registered with your client (`docs/AUTHORING.md`). The build goes through the server's adventure tools (`adventure`, `save_records`, `import_image`, `part_add`, `create_draft`, `check_adventure`, ...), so the DM sees each record land.

1. **The adventure.** Ask the DM before making it: `adventure_create` with the book's name makes it and opens it in the dashboard. Note its `id` in the working folder's `README.md`. Never build into an adventure the DM made by hand or another conversion's.
2. **Run the build** from the dashboard repository:

   ```sh
   nix develop -c npm run --silent convert:build -- "<working folder>/content.json" --adventure <id>
   ```

   It refuses unless that adventure is open. It imports each image once, renames the root (`root` in `content.json`), maps the first Arc and Part to the ones the adventure started with and adds the rest (`part_add`), saves places parents first, then NPCs, events, their links, connections, encounters, quests, custom items (`create_draft`, placeholders) and treasure, through `save_records`, and runs `check_adventure`. Warnings and problems go to `build-log.txt`.
3. **Fix and run again.** The build is repeatable: records keep their `content.json` ids (a save merges onto what is stored), and what the app named (images, Parts, the first Arc, items) is kept in `build-state.json`. Fix `content.json`, never the records one by one, so a rebuild keeps the fix. A record the DM changed in the dashboard since keeps the DM's fields only if `content.json` no longer sets them: before rebuilding after the DM has edited, read the records (`records`) and take their changes into `content.json`.
4. Removing something from `content.json` doesn't delete it from the dashboard: `delete_records` it (`part_delete`, `arc_delete` for the story's).

Single changes after the build (the DM asks to move an NPC, rename a place) can go straight through `save_records`, with the same change made in `content.json`.

## What only the DM does in the dashboard

- **Find rooms** on each battle map (the brush icon on the map, then the wand): it reads the map's pixels from the pins you placed. Where it finds no grid, **Grid…** sets one by hand. Group rooms with `mapSeeds` fill each part.
- Checking pins sit on their printed keys after a map crop.
