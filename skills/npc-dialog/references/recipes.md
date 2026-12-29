# Recipes

Every id here is made up except 409 (adena). Buttons in the window carry the menu numbers used below; 99 leaves.

## Quest: bring items, get a reward once

A full, tested one is in this skill: `examples/wolf-pelts`. The core of it:

```
if quest == 1
	if menu == 3
		if pelts < 5
			opendialog(3, pelts)
			script_exit()
		endif
		if room == 0
			opendialog(6)
			script_exit()
		endif
		setflag(1010, 99)
		popitem(900101, 5)
		pushitem(900200, 1)
		opendialog(4)
		script_exit()
	endif
	opendialog(2)
	script_exit()
endif
```

The state (`quest`) is asked before the button (`menu`), so a click that does not belong to the state does nothing. `room = checkslot(1)` stands at the top with the other reads.

Taking it, with a level and a free place in the quest list, and giving it up:

```
if quest == 0 and menu == 1
	if level < 5
		opendialog(5, level)
		script_exit()
	endif
	if limit == 1
		opendialog(7)
		script_exit()
	endif
	setflag(1010, 1)
	opendialog(2)
	script_exit()
endif
if quest == 1 and menu == 4
	setflag(1010, 0)
	opendialog(0)
	script_exit()
endif
```

`limit = checklimit()` and `level = getlevel()` stand at the top.

## Is there room for the reward

A bag has slots and a weight limit, and `pushitem` ends the run when either is short. For one kind of item ask once, `fits = checkitempush(900200, 0, 3)`. For several kinds add the weights up:

```
room = checkslot(2)
weight = getitemweight(900200, 3)
more = getitemweight(409, 3000)
weight = weight + more
fits = checkweight(weight)
if room == 0 or fits == 0
	opendialog(6)
	script_exit()
endif
```

## Shop with a talk

Buying and selling need no script: `act=1 val=<buy list>` and `act=2 val=<sell list>` in the window. The script only opens page 0:

```
var param menu
if menu == 99
	script_exit()
endif
opendialog(0)
```

To sell only to some players, use `act=0 val=1` and decide in the script: `if level >= 40` → `openshop(<list>)`.

## Teleporter for a fee

```
var param menu
var int money
var int level
money = getitem(409)
level = getlevel()

if menu == 1
	if level < 30
		opendialog(1)
		script_exit()
	endif
	if money < 5000
		opendialog(2)
		script_exit()
	endif
	popitem(409, 5000)
	teleport(100000, 14000, 200000)
	script_exit()
elseif menu == 99
	script_exit()
endif
opendialog(0)
```

Coordinates are world x, y (height), z. Ask the user for them.

## Exchange, as often as wanted

```
if menu == 1
	if tokens < 10
		opendialog(2)
		script_exit()
	endif
	if room == 0
		opendialog(3)
		script_exit()
	endif
	popitem(900300, 10)
	pushitem(900301, 1)
	opendialog(1)
	script_exit()
endif
```

No flag, because it may repeat. It is safe because every reward is paid for in the same branch.

## Once a day

There is no daily flag, so store the date in one, such as 20260115:

```
var param menu
var int today
var int part
var int last
var int room
today = getyear()
today = today * 100
part = getmonth()
today = today + part
today = today * 100
part = getday()
today = today + part
last = getflag(1011)
room = checkslot(1)

if menu == 1
	if last == today
		opendialog(1)
		script_exit()
	endif
	if room == 0
		opendialog(2)
		script_exit()
	endif
	setflag(1011, today)
	pushitem(900301, 1)
	opendialog(3)
	script_exit()
elseif menu == 99
	script_exit()
endif
opendialog(0)
```

`check` reports `free-reward` here, and that is right: it is a gift. Test it with `"now": "2026-01-15T12:00:00"` in the player, and once more with the next day and the flag of the day before.
