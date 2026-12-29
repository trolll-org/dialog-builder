# Trolll Dialog Builder

[Русский](README.ru.md)

Tell your AI assistant what an NPC should say and do. This plugin makes it write both halves of an **R2 Online** dialog, the window and the server script, and checks them before you put anything on your server.

> "Hunter Mira, NPC 900001: bring 5 wolf pelts (item 900101), get 3000 adena, once."

You get a page to look at, an SQL file, and a LangPack with the new window.

- **Finds what breaks NPCs:** buttons that do nothing, pages that do not exist, misspelt words that the server silently reads as 0.
- **Finds reward holes:** tries every menu number in every order as a player with an empty bag, and reports rewards that can be taken without earning them or again and again.
- **Plays the quest click by click** with a mock player: items, flags, pages.

## Install

Needs [Node.js](https://nodejs.org) 22.13 or newer.

**The short way.** Write to Claude Code:

```
Install the skill https://github.com/trolll-org/dialog-builder
```

It copies the folder `skills/npc-dialog` into `~/.claude/skills/`. You can copy it yourself, too. For a new version, write the same again. To remove the skill, delete the folder.

**As a plugin,** with updates through the catalog:

```
/plugin marketplace add trolll-org/plugins
/plugin install trolll-dialog-builder@trolll
```

Choose one of the two, not both. Then just ask for an NPC, or type `/npc-dialog` (`/trolll-dialog-builder:npc-dialog` for the plugin).

Another agent that reads `SKILL.md`: copy the same folder into its skills folder.

## What it does on your computer

| | |
|---|---|
| Reads | your project folder, and the LangPack file of a client (`LangPack.tsv`, `LangPaRU.tsv`) if you name one |
| Writes | only into `npc-dialogs/` of your project |
| Runs | one command: `node … dialog.mjs`. Your assistant asks before running it, unless you have allowed it yourself |
| Network | none |
| Your database and client | never touched: you get files and install them yourself |
| Hooks, MCP servers, background programs | none |
| Dependencies, telemetry, accounts, keys | none |

The command starts Node with `--permission`, so Node itself refuses writes outside `npc-dialogs/`.

## Check it yourself

You should not trust a stranger's plugin for a game server. This one is small enough to check:

1. **Look before installing.** `/plugin` shows what a plugin brings. Here it is one skill, no hooks, no MCP servers.
2. **Read it.** The instructions are [SKILL.md](skills/npc-dialog/SKILL.md) and three short references. Everything that touches files is in [files.mjs](skills/npc-dialog/scripts/files.mjs). No code is minified.
3. **Run the tests.** `node --test` in this folder. [safety.test.mjs](tests/safety.test.mjs) fails if the code gets a network call, a hook, a dependency or a hidden character.
4. **Ask your own assistant:** "Read this repository and tell me everything it can do to my computer."
5. **Stay on the version you checked.** The catalog pins an exact commit, and Claude Code does not update plugins of third-party catalogs by itself. A copied skill is the latest version on the day you copied it, and stays as it is until you replace it.

What we cannot promise is written down too: [SECURITY.md](SECURITY.md).

## Try the tool without an assistant

```
node skills/npc-dialog/scripts/dialog.mjs test skills/npc-dialog/examples/wolf-pelts --trace
node skills/npc-dialog/scripts/dialog.mjs preview skills/npc-dialog/examples/wolf-pelts
```

## Limits

- The preview is approximate: fonts and line widths differ in the game.
- The mock player knows nothing of your quest tables, item weights or drop. Try the NPC on a test server.
- The rules follow server and client version 1602. Newer versions may know more words.

## License

[GPL-3.0-or-later](LICENSE). Use it for anything, commercial servers included. If you pass it on, changed or not, pass on the source under the same license, keep the copyright notices and say what you changed.

The dialogs you make with it are yours: the license does not apply to them, even where they contain parts of the recipes or the example.

Made by [Trolll](https://editor.trolll.org). Not affiliated with the publishers of the game. No game files are included.
