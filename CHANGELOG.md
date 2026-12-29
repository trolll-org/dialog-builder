# Changelog

Every version says what changed in **access**: files, network, commands, hooks, MCP servers, permissions. "None" means the plugin can do exactly what the version before could.

## 0.1.1

Fixed after playing two dialogs made with 0.1.0 in the original game client (1602).

- A tab before a remark and a line with only a tab are errors now: the server refuses the whole script because of them, and `check` called it clean.
- `export` keeps the name of the LangPack it was given. Russian clients read `LangPaRU.tsv`, not `LangPack.tsv`.
- `check` finds a free reward behind `checklimit()` too.
- `test --trace` says what was not simulated; a scenario can send a menu number that is not on the page (`"forged": true`) and fill the quest list (`"questListFull": true`).
- `extract` no longer writes a database of its own choice, and `export` asks for one.
- `script.sql` for postgres has no byte order mark.
- The preview breaks long lines at any letter, as the game does.
- References: `setflag(q, 0)` frees a place in the quest list (they said the opposite), weight of the reward, taking and giving up a quest, several NPCs in one LangPack.

**Access:** none.

## 0.1.0

First version: the `npc-dialog` skill and its tool (`check`, `test`, `preview`, `export`, `extract`, `words`).

**Access:** reads the project folder and a LangPack.tsv you name; writes only to `npc-dialogs/`; no network, no hooks, no MCP servers, no dependencies.
