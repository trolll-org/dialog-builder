// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/** The tool from the outside, always started the way SKILL.md starts it. */
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { compileNpcScript } from '../skills/npc-dialog/scripts/lib/npc-script/index.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const skill = join(root, 'skills/npc-dialog')
const project = realpathSync(mkdtempSync(join(tmpdir(), 'trolll-dialog-builder-')))
after(() => rmSync(project, { recursive: true, force: true }))
mkdirSync(join(project, 'npc-dialogs'))

function run(...args) {
  const result = spawnSync(process.execPath, ['--permission', `--allow-fs-read=${skill}`, '--allow-fs-read=.', '--allow-fs-write=./npc-dialogs', join(skill, 'scripts/dialog.mjs'), ...args], { cwd: project, encoding: 'utf8' })
  return { code: result.status, out: result.stdout + result.stderr }
}

/** A copy of the example with some files changed: `{ 'script.txt': (text) => text }`. */
function dialog(name, changes = {}) {
  const folder = join(project, 'npc-dialogs', name)
  cpSync(join(root, 'skills/npc-dialog/examples/wolf-pelts'), folder, { recursive: true, filter: (path) => !path.endsWith('out') })
  for (const [file, change] of Object.entries(changes)) {
    const before = readFileSync(join(folder, file), 'utf8').replace(/\r\n/g, '\n')
    const text = change(before)
    assert.notEqual(text, before, 'the change must change something')
    writeFileSync(join(folder, file), text)
  }
  return { folder, path: `npc-dialogs/${name}` }
}

const utf16 = (text) => Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')])
const PACK = '"2"\t"1"\t"41"\t""\t"Кинжал ""Тень"""\r\n"2"\t"9999"\t"35"\t""\t"<GUIText ver=2>\r\n<text no=0><p>Привет</p></text></GUIText>"\r\n"2"\t"9999"\t"900001"\t""\t"<GUIText ver=""2""><text no=0><p>old</p></text></GUIText>"\r\n"2"\t"2"\t"41"\t""\t"Кинжал"\r\n'

test('the example is clean and its scenarios pass', () => {
  const { path } = dialog('clean')
  assert.deepEqual(run('check', path), { code: 0, out: 'OK: 6 pages, 37 script actions, 0 errors, 0 warnings\n' })
  const played = run('test', path)
  assert.equal(played.code, 0, played.out)
  assert.match(played.out, /3 of 3 scenarios pass/)
})

test('a page that does not exist and a script that does not compile are errors', () => {
  const missing = run('check', dialog('missing', { 'script.txt': (text) => text.replace('opendialog(5, name)', 'opendialog(55, name)') }).path)
  assert.equal(missing.code, 1)
  assert.match(missing.out, /error script\.txt:\d+ page-missing/)
  const broken = dialog('broken', { 'script.txt': (text) => text.replace('opendialog(2)\n', 'goto nowhere\n') })
  assert.equal(run('check', broken.path).code, 1)
  assert.equal(run('export', broken.path).code, 1)
  assert.ok(!existsSync(join(broken.folder, 'out')), 'nothing is exported')
})

test('a reward without a condition is found, also behind an accepted quest', () => {
  const unchecked = run('check', dialog('unchecked', { 'script.txt': (text) => text.replace('if pelts < 5', 'if pelts < 0') }).path)
  assert.match(unchecked.out, /free-reward: menu 2 → 3 gives pushitem\(409, 3000\)/)
  const endless = run('check', dialog('endless', { 'script.txt': (text) => text.replace('if pelts < 5', 'if pelts < 0').replace(/\t*setflag\(1010, 99\)\n/, '') }).path)
  assert.match(endless.out, /endless-reward: .*again and again/)
})

test('a tab before a remark and a line with only a tab are errors: the server refuses such a script', () => {
  const remark = run('check', dialog('tab-remark', { 'script.txt': (text) => text.replace('\t\tsetflag(1010, 99)\n', '\t\t// done\n\t\tsetflag(1010, 99)\n') }).path)
  assert.equal(remark.code, 1)
  assert.match(remark.out, /error script\.txt:\d+ compile-error: a tab stands before the remark/)
  const empty = run('check', dialog('tab-line', { 'script.txt': (text) => text.replace('\t\tsetflag(1010, 99)\n', '\t\n\t\tsetflag(1010, 99)\n') }).path)
  assert.match(empty.out, /compile-error: the line holds only a tab/)
})

test('checklimit does not hide a free reward, and a scenario can fill the quest list, forge a number and see what is not simulated', () => {
  const { folder, path } = dialog('limit')
  writeFileSync(join(folder, 'script.txt'), 'var param menu\nvar int limit\nvar int weight\nlimit = checklimit()\nweight = getitemweight(409, 5)\nif menu == 1\n\tif limit == 1\n\t\topendialog(2)\n\t\tscript_exit()\n\tendif\n\tpushitem(409, 5)\n\topendialog(4, weight)\n\tscript_exit()\nendif\nopendialog(0, 1)\n')
  assert.match(run('check', path).out, /endless-reward: menu 1 gives pushitem\(409, 5\)/)
  const play = (step, player = {}) => {
    writeFileSync(join(folder, 'tests.json'), JSON.stringify([{ name: 'forged', player, steps: [step] }]))
    return run('test', path, '--trace')
  }
  assert.match(play({ click: 1, page: 4 }).out, /no button act=0 val=1 on a closed window/)
  const forged = play({ click: 1, forged: true, page: 4 })
  assert.equal(forged.code, 0, forged.out)
  assert.match(forged.out, /line 5: getitemweight\(409, 5\): not simulated/)
  assert.equal(play({ click: 1, forged: true, page: 2 }, { questListFull: true }).code, 0)
})

test('a flag the server does not keep is an error', () => {
  const result = run('check', dialog('flag', { 'script.txt': (text) => text.replaceAll('1010', '9001') }).path)
  assert.equal(result.code, 1)
  assert.match(result.out, /error script\.txt:\d+ flag-number: getflag\(9001\)/)
})

test('a finished quest cannot be changed: the run ends there, as on the server', () => {
  // Pays out whatever the flag says; the second setflag(…, 99) is what stops it
  const { folder, path } = dialog('final')
  writeFileSync(join(folder, 'script.txt'), 'var param menu\nif menu == 1\n\tsetflag(1010, 99)\n\tpushitem(409, 5)\n\topendialog(4, 1)\n\tscript_exit()\nendif\nopendialog(0, 1)\n')
  writeFileSync(join(folder, 'tests.json'), JSON.stringify([{ name: 'twice', player: { items: {} }, steps: [{ click: 0 }, { click: 1, items: { 409: 5 } }, { click: 0 }, { click: 1, page: null, items: { 409: 5 }, flags: { 1010: 99 } }] }]))
  const result = run('test', path, '--trace')
  assert.equal(result.code, 0, result.out)
  assert.match(result.out, /line 3: setflag\(1010, 99\) ends the run/)
  assert.match(result.out, /free-reward/)
  assert.doesNotMatch(result.out, /endless-reward/)
})

test('scenarios notice a button that is not there and an unfilled %1', () => {
  const button = run('test', dialog('button', { 'layout.xml': (text) => text.replace('act=0 val=2', 'act=0 val=7') }).path)
  assert.equal(button.code, 1)
  assert.match(button.out, /no button act=0 val=2 on page 1/)
  const value = run('test', dialog('value', { 'script.txt': (text) => text.replace('opendialog(1, name)', 'opendialog(1)') }).path)
  assert.match(value.out, /page 0 shows %1 as it is/)
})

test('export changes one row of the LangPack and nothing else', () => {
  const { folder, path } = dialog('export', { 'dialog.json': (text) => text.replace(/\s*"nation": 6,/, '') })
  const pack = utf16(PACK)
  writeFileSync(join(project, 'LangPack.tsv'), pack)
  const result = run('export', path, '--langpack', 'LangPack.tsv')
  assert.equal(result.code, 0, result.out)
  assert.match(result.out, /NPC 900001, nation 2: replaced/)
  assert.deepEqual(readFileSync(join(project, 'LangPack.tsv')), pack, 'the original stays')
  const lines = (bytes) => bytes.subarray(2).toString('utf16le')
  const after = lines(readFileSync(join(folder, 'out/LangPack.tsv')))
  const start = PACK.indexOf('"2"\t"9999"\t"900001"')
  const tail = PACK.slice(PACK.indexOf('"2"\t"2"\t"41"'))
  assert.equal(after.slice(0, start), PACK.slice(0, start))
  assert.ok(after.endsWith(tail))
  assert.match(after, /Good to see you/)
  assert.doesNotMatch(after, /old/)

  const again = run('extract', 'npc-dialogs/again', '--langpack', 'npc-dialogs/export/out/LangPack.tsv', '--npc', '900001')
  assert.equal(again.code, 0, again.out)
  const text = (name) => readFileSync(join(project, 'npc-dialogs', name, 'layout.xml'), 'utf8').replace(/\r\n/g, '\n')
  assert.equal(text('again'), text('export'))
  assert.equal(run('extract', 'npc-dialogs/again', '--langpack', 'LangPack.tsv', '--npc', '35').code, 2, 'an existing file is not replaced')
})

test('the copy of the LangPack keeps its name, and a second NPC goes into the result of the first', () => {
  mkdirSync(join(project, 'client'))
  writeFileSync(join(project, 'client/LangPaRU.tsv'), utf16(PACK))
  const first = dialog('first', { 'dialog.json': (text) => text.replace(/\s*"nation": 6,/, '') })
  const second = dialog('second', { 'dialog.json': (text) => text.replace(/\s*"nation": 6,/, '').replace('900001', '35') })
  assert.equal(run('export', first.path, '--langpack', 'client/LangPaRU.tsv').code, 0)
  assert.equal(run('export', second.path, '--langpack', `${first.path}/out/LangPaRU.tsv`).code, 0)
  assert.deepEqual(readdirSync(join(second.folder, 'out')).sort(), ['LangPaRU.tsv', 'script.sql'])
  const both = readFileSync(join(second.folder, 'out/LangPaRU.tsv')).subarray(2).toString('utf16le')
  assert.equal(both.match(/Good to see you/g).length, 2)
  rmSync(join(project, 'client'), { recursive: true })
})

test('extract leaves the database to the user, and export asks for it', () => {
  writeFileSync(join(project, 'LangPack.tsv'), utf16(PACK))
  assert.match(run('extract', 'npc-dialogs/taken', '--langpack', 'LangPack.tsv', '--npc', '35').out, /still needs "database"/)
  const folder = join(project, 'npc-dialogs/taken')
  assert.deepEqual(JSON.parse(readFileSync(join(folder, 'dialog.json'), 'utf8')), { npc: 35 })
  writeFileSync(join(folder, 'script.txt'), 'opendialog(0)\n')
  const result = run('export', 'npc-dialogs/taken', '--langpack', 'LangPack.tsv')
  assert.equal(result.code, 2)
  assert.match(result.out, /needs "database"/)
})

test('SQL keeps quotes and CRLF, for both databases', () => {
  for (const database of ['mssql', 'postgres']) {
    const { folder, path } = dialog(database, {
      'dialog.json': (text) => text.replace('"title"', `"note": 1, "title"`).replace('mssql', database),
      'script.txt': (text) => text.replace('// Hunter Mira', "// Mira's quest"),
    })
    assert.equal(run('export', path).code, 0)
    const sql = readFileSync(join(folder, 'out/script.sql'), 'utf8')
    assert.match(sql, /Mira''s quest/)
    assert.equal(sql.startsWith('\uFEFF'), database === 'mssql', 'psql may stumble over a byte order mark')
    assert.doesNotMatch(sql, /[^\r]\n/)
    assert.match(sql, database === 'mssql' ? /\[dbo\]\.\[TblDialogScript\]/ : /parm\.tbldialogscript/)
  }
})

test('a dialog cannot put code into the preview', () => {
  const { folder, path } = dialog('markup', {
    'layout.xml': (text) => text.replace('[Can I help?]', '&lt;script&gt;alert(1)&lt;/script&gt;').replace('<text no=1>', '<text no=1><img src=x onerror=alert(1)>'),
    'dialog.json': (text) => text.replace('Hunter Mira', '</title><script>alert(1)</script>'),
  })
  assert.equal(run('preview', path).code, 0)
  const html = readFileSync(join(folder, 'out/preview.html'), 'utf8')
  assert.doesNotMatch(html, /<script|<img|onerror/i)
  assert.match(html, /default-src 'none'/)
})

test('Node refuses a write outside npc-dialogs, and nothing else appears in the project', () => {
  cpSync(join(root, 'skills/npc-dialog/examples/wolf-pelts'), join(project, 'elsewhere'), { recursive: true, filter: (path) => !path.endsWith('out') })
  const result = run('preview', 'elsewhere')
  assert.equal(result.code, 2)
  assert.match(result.out, /not allowed/)
  assert.deepEqual(readdirSync(project).sort(), ['LangPack.tsv', 'elsewhere', 'npc-dialogs'])
  assert.ok(!existsSync(join(project, 'elsewhere/out')))
})

test('the complete scripts of the references compile without a warning', () => {
  let seen = 0
  for (const name of ['recipes.md', 'script.md']) {
    for (const [, code] of readFileSync(join(skill, 'references', name), 'utf8').matchAll(/```\r?\n(var param[\s\S]*?)```/g)) {
      const script = compileNpcScript(code)
      assert.ok(script.ok, script.error?.message)
      assert.deepEqual(script.diagnostics.filter((d) => d.severity !== 'info'), [])
      seen++
    }
  }
  assert.equal(seen, 4)
})
