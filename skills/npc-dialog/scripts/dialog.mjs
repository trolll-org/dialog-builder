#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * Checks, plays and exports an NPC dialog of R2 Online. No dependencies, no network, no child
 * processes; what it reads and writes is all in files.mjs.
 */
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { COMMANDS, FUNCTIONS, compileNpcScript } from './lib/npc-script/index.mjs'
import { analyzeDialog, scanGuiText } from './lib/guitext/index.mjs'
import { UserError, readBytes, readJson, readText, writeNew, writeResult } from './files.mjs'
import { MAX_COLUMN, decodeLangPack, dialogRow, dialogText, encodeLangPack, findDialogs, mainNation, putDialog, toCrlf } from './langpack.mjs'
import { DATABASES, MAX_SCRIPT, scriptSql } from './sql.mjs'
import { FLAGS, findFreeRewards, isFlag, playScenario } from './play.mjs'
import { previewHtml } from './preview.mjs'

const HELP = `usage: node dialog.mjs <command>

  check   <folder>                          compile the script, check the window, compare the two
  test    <folder> [--trace]                play tests.json, look for rewards without a condition
  preview <folder>                          out/preview.html
  export  <folder> [--langpack <file>]      out/script.sql and out/langpack-row.tsv, or a full copy
                                            of <file> with the window in it, under the same name in
                                            out/ (<file> itself is only read)
  extract <folder> --langpack <file> --npc <id> [--nation <n>]
                                            start a new folder from the window of an existing NPC
  words   [text...]                         search the commands and functions of the language

A dialog folder holds layout.xml, script.txt, dialog.json {"npc": 157, "nation": 2, "database":
"mssql" | "postgres"} and tests.json. Results go to <folder>/out and nowhere else.`

function load(folder) {
  const settings = readJson(join(folder, 'dialog.json'), {})
  return {
    folder,
    settings,
    layout: readText(join(folder, 'layout.xml'), 'the window'),
    script: readText(join(folder, 'script.txt'), 'the script'),
    tests: readJson(join(folder, 'tests.json'), []),
  }
}

/** All findings of a dialog, worst first; `ok` is false when it must not go to a server. */
function inspect(dialog) {
  const layout = scanGuiText(dialog.layout)
  const script = compileNpcScript(dialog.script)
  const cross = analyzeDialog(layout, script)
  const found = [
    ...[...layout.diagnostics, ...cross.layout].map((d) => ({ ...d, file: 'layout.xml' })),
    ...[...script.diagnostics, ...cross.script].map((d) => ({ ...d, file: 'script.txt' })),
  ].filter((d) => d.code !== 'placeholder' && !(d.code === 'menu-unhandled' && d.message.startsWith('act=0 val=0:'))) // val=0 is "back to the start"
  const add = (severity, file, line, code, message) => found.push({ severity, file, line, code, message })

  // A window nobody can open is as broken as a script that does not compile
  for (const d of found) if (d.code === 'page-missing' || d.code === 'link-missing-page') d.severity = 'error'

  const scriptLength = toCrlf(dialog.script).length
  if (scriptLength > MAX_SCRIPT) add('error', 'script.txt', 1, 'script-too-long', `${scriptLength} characters with CRLF line ends; the server takes ${MAX_SCRIPT}`)
  const layoutLength = toCrlf(dialog.layout).length
  if (layoutLength > MAX_COLUMN) add('error', 'layout.xml', 1, 'layout-too-long', `${layoutLength} characters; a LangPack text holds ${MAX_COLUMN}`)
  dialog.layout.split(/\r\n|\r|\n/).forEach((line, i, lines) => {
    if (line.endsWith('"') && i < lines.length - 1) add('error', 'layout.xml', i + 1, 'quote-ends-line', 'a quote right before a line break ends the LangPack row: the rest of the window would be lost')
  })
  dialog.script.split(/\r\n|\r|\n/).forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '')
    for (const [, word, number] of code.matchAll(/\b([sg]etflag)[\s(]+(-?\d+)/g)) {
      if (!isFlag(Number(number))) add('error', 'script.txt', i + 1, 'flag-number', `${word}(${number}): the server keeps only the flags ${FLAGS.first} to ${FLAGS.last}; this one is forgotten when the player logs out, and what may be done once can be done again`)
    }
    if (/[^\x00-\x7f]/.test(code)) add('warning', 'script.txt', i + 1, 'not-ascii', 'the column is VARCHAR: letters outside ASCII depend on the code page of the database; keep texts in the window')
  })
  if (script.ok) {
    for (const gift of findFreeRewards(script)) {
      add('warning', 'script.txt', gift.line, gift.again ? 'endless-reward' : 'free-reward',
        `menu ${gift.path.join(' → ')} gives ${gift.gifts.join(', ')} to a player who carries nothing and has met no quest condition${gift.again ? ', again and again' : ''}`)
    }
  }

  const rank = { error: 0, warning: 1, info: 2 }
  found.sort((a, b) => rank[a.severity] - rank[b.severity] || a.file.localeCompare(b.file) || a.line - b.line)
  return { layout, script, found, ok: script.ok && !found.some((d) => d.severity === 'error') }
}

function report({ layout, script, found, ok }) {
  for (const d of found) console.log(`${d.severity} ${d.file}:${d.line} ${d.code}: ${d.message}`)
  console.log(`${ok ? 'OK' : 'NOT READY'}: ${layout.pages.length} pages, ${script.actions.length} script actions, ${count(found, 'error')} errors, ${count(found, 'warning')} warnings`)
}

const count = (found, severity) => found.filter((d) => d.severity === severity).length

function npcId(dialog) {
  const id = dialog.settings.npc
  if (!Number.isInteger(id) || id <= 0) throw new UserError('dialog.json needs "npc": the id of the NPC (the same number in LangPack sheet 9999 and in TblDialogScript.mMId)')
  return id
}

function commandCheck(folder) {
  const result = inspect(load(folder))
  report(result)
  return result.ok
}

function commandTest(folder, { trace }) {
  const dialog = load(folder)
  const result = inspect(dialog)
  if (!result.ok) {
    report(result)
    return false
  }
  if (!Array.isArray(dialog.tests) || dialog.tests.length === 0) throw new UserError('tests.json holds no scenarios')
  let failed = 0
  for (const scenario of dialog.tests) {
    const { name, failures, log } = playScenario(result.layout, result.script, scenario)
    console.log(`${failures.length === 0 ? 'pass' : 'FAIL'}  ${name}`)
    if (trace || failures.length > 0) for (const line of log) console.log(`      ${line}`)
    for (const failure of failures) console.log(`      ✗ ${failure}`)
    if (failures.length > 0) failed++
  }
  console.log(`${dialog.tests.length - failed} of ${dialog.tests.length} scenarios pass`)
  for (const d of result.found) if (d.code.endsWith('-reward')) console.log(`warning ${d.file}:${d.line} ${d.code}: ${d.message}`)
  return failed === 0
}

function commandPreview(folder) {
  const dialog = load(folder)
  const { html, pages, warnings } = previewHtml(dialog.settings.title ?? `NPC ${dialog.settings.npc ?? '?'}`, dialog.layout)
  for (const warning of warnings) console.log(`warning ${warning}`)
  console.log(`${writeResult(folder, 'preview.html', html)} (${pages} pages)`)
  return true
}

function commandExport(folder, { langpack }) {
  const dialog = load(folder)
  const id = npcId(dialog)
  const database = dialog.settings.database
  if (!DATABASES.includes(database)) throw new UserError('dialog.json needs "database": "mssql" (the original server) or "postgres" (Trolll Host)')
  const result = inspect(dialog)
  if (!result.ok) {
    report(result)
    console.log('nothing exported')
    return false
  }
  if (!langpack) {
    const nation = dialog.settings.nation
    if (!Number.isInteger(nation)) throw new UserError('dialog.json needs "nation" (the first column of LangPack.tsv: 0 Korean, 2 Russian, 6 English), or pass --langpack to take it from the file')
    console.log(`${writeResult(folder, 'langpack-row.tsv', encodeLangPack(dialogRow(nation, id, dialog.layout)))} (one row, UTF-16 LE)`)
  } else {
    const before = decodeLangPack(readBytes(langpack))
    const nation = dialog.settings.nation ?? mainNation(findDialogs(before))
    if (nation === null) throw new UserError('this LangPack.tsv has no NPC windows; set "nation" in dialog.json')
    const { text, action } = putDialog(before, nation, id, dialog.layout)
    // The client looks for its file by name (LangPaRU.tsv, LangPack.tsv…), so the copy keeps it
    const name = /\.tsv$/i.test(langpack) ? basename(langpack) : 'LangPack.tsv'
    console.log(`${writeResult(folder, name, encodeLangPack(text))} (row of NPC ${id}, nation ${nation}: ${action}; every other row unchanged)`)
  }
  console.log(`${writeResult(folder, 'script.sql', (database === 'mssql' ? '\uFEFF' : '') + scriptSql(database, id, dialog.script))} (${database})`)
  return true
}

function commandExtract(folder, { langpack, npc, nation }) {
  if (!langpack || !npc) throw new UserError('extract needs --langpack <file> and --npc <id>')
  const id = Number(npc)
  const text = decodeLangPack(readBytes(langpack))
  const rows = findDialogs(text)
  const wanted = nation === undefined ? mainNation(rows) : Number(nation)
  const row = rows.find((r) => r.id === id && r.nation === wanted)
  if (!row) throw new UserError(`no window of NPC ${npc} (nation ${wanted}) in ${langpack}`)
  console.log(writeNew(folder, 'layout.xml', dialogText(text, row).replace(/\r\n/g, '\n')))
  console.log(writeNew(folder, 'dialog.json', JSON.stringify({ npc: id, ...(nation === undefined ? {} : { nation: wanted }) }, null, 2) + '\n'))
  console.log('dialog.json still needs "database": "mssql" or "postgres"')
  console.log(`script.txt is not in the client: ask the server for it: SELECT mScriptText FROM TblDialogScript WHERE mMId = ${id} (parm.TblDialogScript on postgres)`)
  return true
}

function commandWords(texts) {
  const wanted = texts.map((text) => text.toLowerCase())
  const lines = [
    ...COMMANDS.map((c) => ({ kind: 'command', ...c })),
    ...FUNCTIONS.map((f) => ({ kind: `function → ${f.result}`, ...f })),
  ].filter((w) => wanted.length === 0 || wanted.some((text) => `${w.word} ${w.doc}`.toLowerCase().includes(text)))
  for (const w of lines) console.log(`${w.signature}  [${w.kind}]  ${w.doc}`)
  if (lines.length === 0) console.log('nothing found')
  return lines.length > 0
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { langpack: { type: 'string' }, npc: { type: 'string' }, nation: { type: 'string' }, trace: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } },
  })
  const [command, ...rest] = positionals
  const argument = rest[0]
  if (values.help || !command) {
    console.log(HELP)
    return true
  }
  if (command === 'words') return commandWords(rest)
  const run = { check: commandCheck, test: commandTest, preview: commandPreview, export: commandExport, extract: commandExtract }[command]
  if (!run) throw new UserError(`unknown command ${command}\n\n${HELP}`)
  if (!argument) throw new UserError(`${command} needs a dialog folder`)
  return run(resolve(argument), values)
}

try {
  process.exitCode = main() ? 0 : 1
} catch (error) {
  if (error?.code === 'ERR_ACCESS_DENIED') console.error(`Node was started with --permission and this path is not allowed: ${error.resource}`)
  else if (error instanceof UserError || error?.code?.startsWith?.('ERR_PARSE_ARGS')) console.error(error.message)
  else throw error
  process.exitCode = 2
}
