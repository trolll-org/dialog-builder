// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * NPC windows inside LangPack.tsv: sheet 9999, one row per NPC id.
 *
 * The file is UTF-16 LE with a BOM; a row is `"nation"\t"sheet"\t"id"\t"key"\t"text"\r\n` with quotes
 * doubled inside. A row ends at the first quote that stands right before a line break, so a text can
 * not hold a quote at the end of a line. Every other byte of the file is kept as it was.
 */
import { UserError } from './files.mjs'

const SHEET = 9999
const ANY_ROW = /"\d+"\t"-?\d+"\t"-?\d+"\t/y
const ROW_START = /(?<=^|\n)"(\d+)"\t"9999"\t"(-?\d+)"\t"[^"\t\r\n]*"\t"/g

/** A text column holds fewer characters than this. */
export const MAX_COLUMN = 0x2000 - 1

export function decodeLangPack(bytes) {
  if (bytes[0] !== 0xff || bytes[1] !== 0xfe) {
    throw new UserError('LangPack.tsv must be UTF-16 LE with a BOM; this file is not (was it saved by a text editor in another encoding?)')
  }
  const text = bytes.subarray(2).toString('utf16le')
  if (!startsRow(text, 0)) throw new UserError('LangPack.tsv does not start with a row "nation"<tab>"sheet"<tab>"id"<tab>…; this is not the format the tool knows')
  if (!encodeLangPack(text).equals(bytes)) throw new UserError('LangPack.tsv has an odd length or broken characters; nothing was changed')
  return text
}

export function encodeLangPack(text) {
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
}

export function toCrlf(text) {
  return text.replace(/\r\n|\r|\n/g, '\r\n')
}

function startsRow(text, index) {
  ANY_ROW.lastIndex = index
  return ANY_ROW.test(text)
}

/** Every NPC window of the file: `{ nation, id, start, textStart, textEnd, end }`. */
export function findDialogs(text) {
  const rows = []
  ROW_START.lastIndex = 0
  let match
  while ((match = ROW_START.exec(text)) !== null) {
    const textStart = ROW_START.lastIndex
    // Some rows of the original files hold a quote at the end of a line. The game stops there, but the
    // row goes on to the next one that starts properly, and all of it has to be replaced
    let close = text.indexOf('"\r\n', textStart)
    while (close >= 0 && close + 3 < text.length && !startsRow(text, close + 3)) close = text.indexOf('"\r\n', close + 1)
    const textEnd = close < 0 ? text.length - (text.endsWith('"') ? 1 : 0) : close
    const end = close < 0 ? text.length : close + 3
    rows.push({ nation: Number(match[1]), id: Number(match[2]), start: match.index, textStart, textEnd, end })
    ROW_START.lastIndex = end
  }
  return rows
}

/** The nation most NPC windows of the file belong to; null when it holds none. */
export function mainNation(rows) {
  const counts = new Map()
  for (const row of rows) counts.set(row.nation, (counts.get(row.nation) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

export function dialogText(text, row) {
  return text.slice(row.textStart, row.textEnd).replace(/""/g, '"')
}

export function dialogRow(nation, id, layout) {
  return `"${nation}"\t"${SHEET}"\t"${id}"\t""\t"${toCrlf(layout).replace(/"/g, '""')}"\r\n`
}

/** The file with the window of one NPC replaced, or added at the end when it has none. */
export function putDialog(text, nation, id, layout) {
  const same = findDialogs(text).filter((row) => row.nation === nation && row.id === id)
  if (same.length > 1) throw new UserError(`LangPack.tsv has ${same.length} rows for NPC ${id}; leave one of them and try again`)
  const row = dialogRow(nation, id, layout)
  if (same.length === 1) {
    return { text: text.slice(0, same[0].start) + row + text.slice(same[0].end), action: 'replaced' }
  }
  return { text: text + (text === '' || text.endsWith('\r\n') ? '' : '\r\n') + row, action: 'added' }
}
