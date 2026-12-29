// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/** The promises of README.md and SECURITY.md, checked against the files of the repository. */
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const skip = new Set(['.git', 'node_modules', 'out', 'npc-dialogs', '.DS_Store'])

function* walk(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue
    const path = join(folder, entry.name)
    if (entry.isDirectory()) yield* walk(path)
    else yield { name: relative(root, path).split(sep).join('/'), bytes: readFileSync(path) }
  }
}

const files = [...walk(root)].map((file) => ({ ...file, text: file.bytes.toString('utf8') }))
const scripts = files.filter((file) => file.name.startsWith('skills/') && file.name.endsWith('.mjs'))

test('scripts import only their own files and three modules of Node', () => {
  assert.ok(scripts.length > 10)
  for (const { name, text } of scripts) {
    for (const [, from] of text.matchAll(/\bfrom\s+['"]([^'"]+)['"]/g)) {
      if (from.startsWith('./') || from.startsWith('../')) continue
      assert.ok(['node:fs', 'node:path', 'node:util'].includes(from), `${name} imports ${from}`)
      if (from === 'node:fs') assert.equal(name, 'skills/npc-dialog/scripts/files.mjs', `${name} touches files`)
    }
  }
})

test('scripts have no network, no other programs, no generated code, no environment', () => {
  const forbidden = [/\bfetch\s*\(/, /\bWebSocket\b/, /\bXMLHttpRequest\b/, /\bEventSource\b/, /https?:\/\//, /child_process/, /worker_threads/, /\beval\s*\(/, /\bnew Function\b/, /\bimport\s*\(/, /\brequire\s*\(/, /getBuiltinModule/, /\bprocess\.(env|binding|dlopen)\b/, /\batob\s*\(/, /['"]base64['"]/]
  for (const { name, text } of scripts) for (const pattern of forbidden) assert.doesNotMatch(text, pattern, name)
})

test('the plugin is one skill: nothing starts by itself, nothing is pre-approved', () => {
  for (const name of ['hooks', '.mcp.json', '.lsp.json', 'bin', 'agents', 'commands', 'monitors', 'settings.json', 'package.json']) assert.ok(!existsSync(join(root, name)), `${name} exists`)
  const manifest = JSON.parse(readFileSync(join(root, '.claude-plugin/plugin.json'), 'utf8'))
  assert.deepEqual(Object.keys(manifest).sort(), ['author', 'description', 'displayName', 'homepage', 'keywords', 'license', 'name', 'repository', 'version'])
  assert.deepEqual(readdirSync(join(root, 'skills')).filter((name) => !skip.has(name)), ['npc-dialog'])
  const front = readFileSync(join(root, 'skills/npc-dialog/SKILL.md'), 'utf8').split(/^---\r?$/m)[1]
  assert.doesNotMatch(front, /^\s*allowed-tools:/m)
  assert.doesNotMatch(front, /^\s*hooks:/m)
})

test('the license is the same everywhere, and every script carries it', () => {
  const text = (name) => readFileSync(join(root, name), 'utf8')
  assert.match(text('LICENSE'), /GNU GENERAL PUBLIC LICENSE\s+Version 3/)
  assert.equal(JSON.parse(text('.claude-plugin/plugin.json')).license, 'GPL-3.0-or-later')
  assert.match(text('skills/npc-dialog/SKILL.md'), /^license: GPL-3\.0-or-later\r?$/m)
  for (const script of scripts) assert.match(script.text.slice(0, 200), /SPDX-License-Identifier: GPL-3\.0-or-later/, script.name)
})

test('every file is readable text', () => {
  for (const { name, bytes, text } of files) {
    assert.ok(!bytes.includes(0), `${name} is binary`)
    // Invisible characters can hide instructions from a person that an agent still reads
    assert.doesNotMatch(text, /[\u200b-\u200f\u202a-\u202e\u2060-\u2064\u{e0000}-\u{e007f}]/u, `${name} has invisible characters`)
    assert.doesNotMatch(text, /[A-Za-z0-9+/]{120,}/, `${name} has an encoded block`)
    if (name.endsWith('.mjs')) for (const line of text.split('\n')) assert.ok(line.length < 420, `${name} has a line of ${line.length} characters`)
  }
})
