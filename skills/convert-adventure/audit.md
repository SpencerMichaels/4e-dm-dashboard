# Step 5: audit

The conversion must not lose anything the DM needs at the table. Check it against the book, not against your memory of it.

1. `check_adventure` (the build runs it): records missing what they need, references and links to nothing, links of a record to itself, a place with two encounters. Fix all of them.
2. Run the text audit, with the adventure open in the dashboard:

   ```sh
   nix develop -c npm run --silent convert:audit -- "<working folder>"
   ```

   It reads every paragraph of `text.md` and the adventure's text through the MCP server, and writes `audit.md`:
   - **read-aloud** must be found word for word, with no link inside. "Changed or missing" and "a link inside" are errors: restore the book's words.
   - other paragraphs are **placed** (as printed), **changed** (most of it as printed: a DC converted, a link added, a PF stat line dropped; check each is only that), **left out** (listed in `content.json` `_omitted` as `{ "page": "7", "starts": "first words", "why": "credits" }`), or **missing**: give each missing paragraph a home or an `_omitted` reason.
   - **stat blocks** must not be in the adventure's text.
   - **PF numbers** left in the adventure's text (a PF-style check, a CR, an XP award, gp amounts, saves): convert each, or say in the report why it stays (a price in a shop list the DM wants as is).
3. Read it through as the DM would at the table, on the Play page: open each place and event in Notes. Does every place say what's there and every event what happens? Are the NPCs at their places, the bodies dead, the links working ("Missing" means a link to nothing)?
4. Rebuild and re-audit until `audit.md` has no errors left, then report.

## The report

To the DM, in chat: what was built (counts), what was left out and why, the placeholders waiting for later passes (encounters without creatures, items without mechanics, NPCs without creatures, skill challenges proposed), the numbers that needed judgment, tables turned into lists, and what only the DM can do (Find rooms per battle map). Keep `audit.md` and `build-log.txt` in the working folder.
