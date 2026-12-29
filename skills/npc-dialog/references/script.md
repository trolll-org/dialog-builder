# The script: `script.txt`

A small BASIC, one instruction per line. It runs from the top on **every** click: on the NPC (menu = 0) and on each button with `act=0` (menu = `val`). Nothing is remembered between runs but flags and items.

```
var param menu
var int quest
quest = getflag(1010)
if menu == 99
	script_exit()
endif
opendialog(0)
```

## What it can do

| Form | Notes |
|---|---|
| `var <type> <name>` | `int`, `int64`, `float`, `string`; `param` receives the menu number, `paramstr` the text of `<input>` |
| `x = value`, `x = a + b` | one operation: `+ - * / %`; strings join with `+` |
| `if a == b`, `if a > b and c == d` | `==` `!=` `<` `<=` `>` `>=`; one comparison or two joined by `and`/`or`; `elseif`, `else`, `endif` |
| `goto name`, `point name` | jump and its label |
| `command(args)` | see `words` |
| `// remark` | cuts the line, inside quotes too |

## Traps

- **A misspelt name is not an error, it is the number 0.** `getflg(1010)` compiles. The tool warns `reads-as-zero`: treat it as an error.
- **Never put a tab before `//`, nor leave a line with only a tab.** The server drops leading spaces but not tabs, takes such a line for an instruction and refuses the whole script: the NPC is dead. Indent code with tabs if you like, remarks not at all. `check` reports it as a compile error.
- **No calls inside calls or conditions with arithmetic.** Put a value into a variable first: `n = getitem(409)`, then `if n < 100`.
- **Declare every variable at the top.** A declaration skipped by a condition shifts the types of the ones after it.
- Commands and functions are case-sensitive, variables are not.
- After `opendialog` the script goes on. End the branch with `script_exit()`, or a later `opendialog` wins.
- Blocks are not matched by the server: a missing `endif` quietly ends the run. The tool warns `unbalanced-if`.
- Strings compare only with `==` and hold 100 characters. Keep player-facing text in the window, not in the script: the column is VARCHAR and letters outside ASCII depend on the code page.
- Limits: 8000 characters in all, 512 actions, 256 variables, 256 labels.

## Words you need most

`opendialog(page[, val1[, val2]])` · `openshop(list)` · `teleport(x, y, z)` · `use_skill(id)` · `exp_inc(n)` · `script_exit()`

| Question | Function |
|---|---|
| who | `getname()` `getlevel()` `getclass()` (0 knight, 1 ranger, 2 elf, 3 assassin, 4 summoner) `isguildmaster()` |
| what they carry | `getitem(id)` (409 = the money: adena, silver in Russian clients) |
| room in the bag | `checkslot(n)` = 1 when n slots are free (a stack takes one slot, items that do not stack take one each); `getitemweight(id, n)` = weight of n items, `checkweight(w)` = 1 when w more fits; `checkitempush(id, 0, n)` = 1 when n of one item fit, slot and weight together |
| quest state | `getflag(q)`, `setflag(q, value)`: see below |
| give and take | `pushitem(id, n)`, `popitem(id, n)` |
| quests from the server's tables | `checklimit()` = 0 when another quest can be taken; `checkmonkill(q)`, `checkitem(q)` = 0 when done; `reward(q)` |
| chance and time | `getrandom()` 0…32767, `gethour()`, `getweek()` (0 = Sunday) |

`checkmonkill`, `checkitem` and `reward` work only for quests that exist in the server's quest tables. A quest made of a script alone counts items with `getitem` and pays with `pushitem`/`exp_inc`; it cannot count kills, so let the monsters drop a quest item.

## Quest flags

A flag is one number that the server keeps for each character: 0 new, 1 taken, 99 done.

- **Only 1 to 1023 are kept.** 900-999 belong to the skill tree. The original quests and dialogs use numbers up to 1006.
- **99 is final.** On an ordinary character `setflag` on a finished quest changes nothing and ends the run there. For anything that repeats, never write 99: go back to 0, or store a date.
- 1 to 98 count as a quest in progress. A character may have 50 of them. Only `checklimit()` looks at that number: `setflag` writes the flag all the same, so ask `checklimit()` in the branch that takes a quest. 0 deletes the flag and frees the place; 99 and dates such as 20260115 do not count.
- Flags are shared by all NPCs. A number is free when both return nothing:
  `SELECT mMId FROM TblDialogScript WHERE mScriptText LIKE '%flag(1010%'` and `SELECT mQuestNo FROM TblQuest WHERE mQuestNo = 1010`
  On postgres write `parm.TblDialogScript` and `parm.TblQuest`.
