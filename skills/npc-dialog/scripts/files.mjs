// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * Every read and write of this tool goes through this file, so it is the only one to look at to
 * know what the tool touches: it reads the dialog folder and a LangPack.tsv the user names, and it
 * writes into `<dialog folder>/out` (`extract` creates a new dialog folder and never replaces a file).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'

export class UserError extends Error {}

export function readText(path, what = path) {
  if (!existsSync(path)) throw new UserError(`${what} not found: ${path}`)
  return readFileSync(path, 'utf8').replace(/^\uFEFF/, '')
}

export function readJson(path, fallback) {
  if (!existsSync(path)) return fallback
  try {
    return JSON.parse(readText(path))
  } catch (error) {
    throw new UserError(`${path} is not valid JSON: ${error.message}`)
  }
}

export function readBytes(path) {
  if (!existsSync(path)) throw new UserError(`file not found: ${path}`)
  return readFileSync(path)
}

/** Writes a result into `<folder>/out`. `name` is a bare file name: it cannot lead anywhere else. */
export function writeResult(folder, name, data) {
  if (name !== basename(name)) throw new Error(`not a file name: ${name}`)
  mkdirSync(join(folder, 'out'), { recursive: true })
  const path = join(folder, 'out', name)
  writeFileSync(path, data)
  return path
}

/** Creates a source file of a new dialog; refuses to replace one that is there. */
export function writeNew(folder, name, data) {
  if (name !== basename(name)) throw new Error(`not a file name: ${name}`)
  mkdirSync(folder, { recursive: true })
  const path = join(folder, name)
  if (existsSync(path)) throw new UserError(`${path} already exists; choose another folder`)
  writeFileSync(path, data, { flag: 'wx' })
  return path
}
