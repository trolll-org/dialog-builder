---
name: npc-dialog
description: Write, change and check NPC dialogs and quests for an R2 Online server - the window markup (GUIText, LangPack sheet 9999) and the NPC script (TblDialogScript) together. Use when the user wants an NPC to talk, sell, teleport, give a quest or a reward, asks why an NPC window is empty or a button does nothing, or shows a dialog script to fix or review. Also for requests in Russian - диалог NPC, НПС, квест, скрипт NPC, награда, телепортёр, магазин у NPC.
license: GPL-3.0-or-later
compatibility: Needs Node.js 22.13 or newer. Works offline.
disallowed-tools: WebFetch WebSearch
---

# NPC dialogs for R2 Online

A dialog is two texts that must agree. The **window** is in the client (pages of text and buttons), the **script** is on the server (runs on every click and decides which page opens). Most broken NPCs are a mismatch between the two, so never deliver one without checking it with the tool.

## The tool

```bash
node --permission --allow-fs-read="${CLAUDE_SKILL_DIR}" --allow-fs-read=. --allow-fs-write=./npc-dialogs "${CLAUDE_SKILL_DIR}/scripts/dialog.mjs" <command>
```

Keep the `--permission` flags: with them Node itself refuses to write anywhere but `npc-dialogs` and to start other programs, and new versions of Node refuse the network too. The user was promised this. Create `npc-dialogs` before the first run. For a file outside the project (the LangPack in the client folder) add one more `--allow-fs-read="<that file>"`, nothing wider.

| Command | What it does |
|---|---|
| `check npc-dialogs/<name>` | compiles the script, checks the window, compares the two |
| `test npc-dialogs/<name> [--trace]` | plays `tests.json` click by click |
| `preview npc-dialogs/<name>` | `out/preview.html` with every page |
| `export npc-dialogs/<name> [--langpack <file>]` | `out/script.sql` and the LangPack row, or a full copy of the LangPack, under its own name, with the row in it |
| `extract npc-dialogs/<name> --langpack <file> --npc <id>` | starts from the window an NPC has now |
| `words [text...]` | searches the 106 commands and 169 functions |

Run one command per call, not a loop or a chain: the user reads and approves each one. `words` takes several at once: `words setflag checkslot`.

If Node is missing or older than 22.13, say so and let the user install it. Do not install it yourself and do not run the tool without the flags.

## Steps

1. **Find out what you need.** NPC id, what the NPC does, item ids with counts (and whether several of one take one slot of the bag), the path of the client's LangPack (see "Which LangPack"), the database (`mssql` for the original server, `postgres` for Trolll Host), and a free quest flag when something may be done once or once a day. Ask for all of it in one question. Never make up an id: a wrong item id gives players the wrong item. When the user does not know them yet, use placeholders, name them in comments and list them at the end.
   **A flag is a number from 1 to 1023.** The server forgets any other at logout, so a "once" reward could be taken again after every login. If the user names a bigger one, say so and offer one of 1007-1023, which the original quests and dialogs leave free; they check it with the query in script.md.
2. **An NPC that already exists:** start from what it has. `extract` the window, and ask for the current script (`SELECT mScriptText FROM TblDialogScript WHERE mMId = <id>`; on postgres the table is `parm.TblDialogScript`). Keep its shop buttons, teleports and pages unless told otherwise.
3. **Write the four files** in `npc-dialogs/<name>/`: `layout.xml`, `script.txt`, `dialog.json`, `tests.json`. Read [references/window.md](references/window.md) and [references/script.md](references/script.md) before the first one; [references/recipes.md](references/recipes.md) has a quest, a shop, a teleporter and an exchange to start from.
4. **Check and test until clean.** `tests.json` needs at least: the whole path to the reward and one more visit after it, a player who lacks the items, and leaving. Fix every error. Fix each warning or tell the user why it is meant.
5. **Preview,** then **export**. Give the user the paths and what to do with them (below).

## Which LangPack

In `gui` of the client (often packed inside `gui.rfs`) there may be several. The game reads only the one of its language: a Russian client `LangPaRU.tsv`, even when a `LangPack.tsv` lies next to it. Take that one; if you see more than one and do not know the client, ask. The export keeps the name.

Several NPCs in one LangPack: export the first from the client's file, and each next one from the result of the one before (`--langpack npc-dialogs/<first>/out/<same name>`). The last result holds all of them.

## Rules that keep a server safe

- **A menu number is only a request.** The server runs the script with any number the client sends, whether or not that button was on the page. So the branch that gives a reward checks the flag and the items itself. `free-reward` and `endless-reward` mean this is missing, unless the NPC is meant to give a present: then keep the warning and tell the user.
- Order inside a reward branch: check flag and items → check room in the bag → `setflag` → `popitem` → `pushitem` → `opendialog`. A run stops when an item does not fit, so nothing may be given before it is paid.
- `popitem` takes what there is, even when it is less than asked. Compare `getitem` first.
- Only write files. Never connect to a database, never edit the client or the original LangPack, even when you could: the user installs the result.

## `dialog.json` and `tests.json`

```json
{ "title": "Hunter Mira", "npc": 900001, "nation": 6, "database": "mssql" }
```

`title` is only the heading of the preview. `nation` is the first column of the user's LangPack.tsv: usually 2 in Russian clients, 6 in English ones, 0 in Korean ones, but translated clients differ. With `--langpack` leave it out, and it is taken from the file. Without the file, take the usual number and tell the user to compare it with their own rows.

```json
[{ "name": "brings the pelts",
   "player": { "level": 20, "class": 0, "items": { "409": 100, "900101": 5 }, "flags": { "1010": 1 } },
   "steps": [ { "click": 0, "page": 2 },
              { "click": 3, "page": 4, "items": { "900101": 0 }, "flags": { "1010": 99 } },
              { "click": 99, "page": null } ] }]
```

Every scenario starts with the window closed, so its first step is `click: 0`. A step is `click` (0 = the NPC, N = a button `act=0 val=N` of the open page; add `"forged": true` to send a number that is not on the page, as a changed client can) or `link` (a page link), plus what must be true after it: `page` (`null` = window closed), `items`, `flags`, `shop`, `calls` (such as `"teleport(1, 2, 3)"`). A player who is not described is a knight of level 1 with 10000 adena, no flags and 50 free slots; `items` replaces the whole bag, so name 409 too when money matters. Also for a player: `name`, `guildNo`, `guildGrade`, `usedSlots`, `maxSlots`, `curWeight`, `maxWeight`, `questChecksPass`, `questListFull`, `now`. Item weights read as 0: for a bag that is too heavy set `curWeight` above `maxWeight`. The mock player knows nothing of the server's quest tables, item weights or abnormal states; `--trace` says `not simulated` where that matters, so tell the user to try those parts in the game.

## Handing over

Tell the user, in their language:

1. Look at `out/preview.html`.
2. Run part 1 of `out/script.sql` and keep the result as the way back, then run part 2. The server reads the scripts when it starts.
3. Put the window into the client: the file in `out` replaces the one of the same name in `gui` or `gui.rfs`, and the game reads it when it starts. Keep the old file. Every player needs the new one, otherwise they see the old window with the new script. Without `--langpack` there is only `out/langpack-row.tsv`, one row: ask for the LangPack.tsv and export again rather than have the user paste it, because many editors break the encoding.
4. The NPC itself (its place in the world, its look and name) and new items are not part of this: they must exist already.
5. Try it with an ordinary character. The server lets staff accounts change finished quests, so a test as GM proves nothing about "once". Flags belong to a character, so every new character can take a gift again.
6. Which ids are still placeholders, which warnings are left and why, and what to try in the game.
