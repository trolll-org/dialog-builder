# The window: `layout.xml`

```xml
<GUIText ver=2>
<text no=0>
<p>Good to see you, *4%1*9.&nl;What do you need?&nl;&nl;</p>
<p color=FF66CC33 act=1 val=2>[Buy]&nl;</p>
<p color=FF66CC33 act=0 val=1>[I am looking for work]&nl;</p>
<p color=FF99CC33 act=0 val=99>&nl;[Leave]</p>
</text>
</GUIText>
```

The text must start right with `<`, and the root needs `ver=2`. Pages are `<text no=N>`; the numbers are free and need no order. Page 0 is what players expect first.

## Paragraphs and buttons

Only `<p>` shows text, and tags inside `<p>` are not drawn. Everything follows on the same line until `&nl;`, so end each button with it.

| Attribute | On a click |
|---|---|
| `act=0 val=N` | closes the window and runs the script with menu = N |
| `act=1 val=N` | opens shop list N (buy), no script needed |
| `act=2 val=N` | opens the sell window |
| `link=N` | turns to page N at once, without the server |

`link` is right for reading pages, `act=0` for anything that depends on the player. `act=0` without `val` is menu 0, the same as clicking the NPC.

Every page needs a way out: `act=0 val=99` with `if menu == 99` / `script_exit()` in the script is the custom of the original dialogs.

## Text

- `&nl;` line break, `&sp;` space, `&lt;` `&gt;` `&amp;` `&quot;`. Write a paragraph on one line: the client shows indentation, and a tab becomes a space.
- `color=AARRGGBB`. Usual ones: `FF66CC33` green for actions, `FF99CC33` for leaving and back, `FFFF6666` red for talk, `FFFFAAAA` for selling.
- `*N` changes the color inside a text, `*9` returns to white: `*1` red, `*2` green, `*3` orange, `*4` yellow, `*5` cyan, `*6` pink, `*7` gray, `*8` sand, `*0` black. Not inside a button: the text after the star is no longer clickable.
- `%1` and `%2` are filled by `opendialog(page, val1, val2)`. They stay filled while the player turns pages with `link`, and are shown as `%1` when the `opendialog` passed nothing. So pass the value on every `opendialog` from which such a page can be reached.
- A quote must not be the last character of a line inside the text: the LangPack row would end there.
- The whole window holds at most 8191 characters. The window is about 320 pixels wide and scrolls: two to five short lines a page read best. A line longer than about 50 characters is broken at any letter, in the middle of a word too: put `&nl;` where a line should end.

## Other tags inside a page

- `<m width=48 height=48 value=10000409>`: the icon of an item, `value` = 10000000 + item id.
- `<input width=120 height=25 maxlen=12>`: a text field; the next `act=0` click brings its text to a `paramstr` variable.
