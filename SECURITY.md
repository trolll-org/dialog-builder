# Security

## Reporting

Use **Security → Report a vulnerability** on GitHub: the report is private. Please do not open a public issue for it. You get a first answer within 7 days.

Worth reporting: a write outside the dialog folder, any network request, code from a dialog file or a LangPack.tsv that gets executed, a file that makes `export` damage other rows, a reward hole that `check` misses, or text in this repository that makes an AI agent do something the README does not describe.

## What we promise, and what tests it

| Promise | Checked by |
|---|---|
| No network, no child processes, no `eval`, no environment variables | `tests/safety.test.mjs` reads every script |
| Files are touched in one place, `scripts/files.mjs` | the same test |
| No hooks, MCP servers, background programs or pre-approved commands | the same test |
| No dependencies, no minified or encoded code, no binary files | the same test |
| Works with Node's permission model on, and leaves other files alone | `tests/tool.test.mjs` |

The tests run on every push for Windows, macOS and Linux.

## What we cannot promise

- A skill is text that an AI agent follows. The tool of this plugin is limited; the agent itself can do whatever **your** permission settings allow. Keep the confirmation prompts on.
- Node calls its permission model a seat belt, not a sandbox against hostile code. Before Node 25 it may not cover the network; the scripts have no network code in any case.
- A script that passes every check can still be wrong for your server. Keep the old script and the old LangPack, and try the NPC on a test server first.

## Versions

Only the latest version gets fixes. The Trolll catalog pins every plugin to an exact commit, so a change here reaches nobody until the pin is moved.
