// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * Plays a dialog: the scenarios of tests.json click by click, and a search for rewards a player can
 * take without earning them.
 */
import { defaultPlayerState, simulateNpcScript } from './lib/npc-script/index.mjs'

/** Words that give the player something of value. */
const GIVES = new Set([
  'pushitem', 'itempush', 'pushitem2', 'pushitem3', 'pushitemeffectivity', 'pushitemvalidity', 'pushitembind',
  'pushdiceitem', 'pushservantrestore', 'reward', 'exp_inc', 'chlvexp', 'lvl_inc', 'lvl_set', 'skillpointaddsub',
  'addhonorpoint', 'addchaospoint', 'addvolitionofhonor', 'addachievecoin', 'changeguildpoint',
])
/** Words that take something for it. */
const TAKES = new Set(['popitem', 'itempop', 'popitemofstate', 'popitemusecnt', 'eraseitem'])

/** The numbers of the quest flags the server keeps; any other number is forgotten at logout. */
export const FLAGS = { first: 1, last: 1023 }
export const isFlag = (number) => number >= FLAGS.first && number <= FLAGS.last
const DONE = 99

const call = (entry) => `${entry.word}(${entry.args.join(', ')})`
const used = (run, words) => run.trace.filter((entry) => words.has(entry.word))

/**
 * One click. The mock player lets every flag be written, but the server does not: once a quest of an
 * ordinary player is finished (99), a `setflag` on it changes nothing and ends the run. So such a run
 * is played again up to that line.
 */
function click(script, options) {
  const run = simulateNpcScript(script, options)
  const flags = { ...options.state.flags }
  const at = run.trace.findIndex((entry) => {
    if (entry.word !== 'setflag') return false
    if (flags[entry.args[0]] === DONE) return true
    flags[entry.args[0]] = Number(entry.args[1])
    return false
  })
  if (at < 0) return run
  let low = 1
  let high = run.steps
  while (low < high) {
    const middle = (low + high) >> 1
    if (simulateNpcScript(script, { ...options, maxSteps: middle }).trace.length > at) high = middle
    else low = middle + 1
  }
  return { ...simulateNpcScript(script, { ...options, maxSteps: low - 1 }), cut: false, exited: true, refused: run.trace[at] }
}

/**
 * Runs one scenario. A step is a click on the NPC (`click: 0`), on a button (`click: N` of
 * `act=0 val=N`) or on a page link (`link: N`). The player keeps items and flags between the steps,
 * and a button must be on the page that is open, as it must be for a real player; `forged: true` lifts
 * that, for a number sent by a changed game client.
 */
export function playScenario(layout, script, scenario) {
  const failures = []
  const log = []
  let player = playerOf(scenario.player)
  let page = null
  // %1 and %2 are filled when the server opens a window and stay filled while its pages are turned
  let values = 0
  const unfilled = () => {
    const text = layout.pages.find((entry) => entry.no === page)?.paragraphs.map((p) => p.text).join('') ?? ''
    return ['%1', '%2'].filter((mark, i) => i >= values && text.includes(mark))
  }

  for (const [index, step] of (scenario.steps ?? []).entries()) {
    const where = `step ${index + 1}`
    const fail = (message) => failures.push(`${where}: ${message}`)

    if (step.link !== undefined) {
      const shown = layout.links.some((link) => link.onPage === page && link.page === step.link)
      if (!shown) fail(`page ${page} has no link=${step.link}`)
      page = step.link
      log.push(`${where}: link → page ${page}`)
    } else {
      const menu = step.click ?? 0
      if (menu !== 0 && step.forged !== true) {
        const shown = layout.actions.some((action) => action.onPage === page && action.act === 0 && action.val === menu)
        if (!shown) fail(`no button act=0 val=${menu} on ${page === null ? 'a closed window' : `page ${page}`}`)
      }
      const run = click(script, { menu, paramStr: step.input ?? '', state: player })
      player = run.state
      const dialog = run.dialogs.at(-1)
      page = dialog ? dialog.page : null
      values = run.trace.filter((entry) => entry.word === 'opendialog').at(-1)?.args.length - 1 || 0
      const did = run.trace.filter((entry) => entry.kind === 'command' && entry.word !== 'opendialog').map(call)
      log.push(`${where}: menu ${menu} → ${page === null ? 'window closed' : `page ${page}`}${did.length > 0 ? `; ${did.join(', ')}` : ''}`)
      for (const note of new Set(run.trace.filter((entry) => entry.note?.startsWith('not simulated')).map((entry) => `line ${entry.line}: ${call(entry)}: ${entry.note}`))) log.push(`        ${note}`)
      if (run.refused) log.push(`        line ${run.refused.line}: ${call(run.refused)} ends the run: the quest is finished (99), and the server lets no ordinary player change that`)

      if (run.cut) fail('the script never ends')
      for (const entry of run.trace) if (/^[sg]etflag$/.test(entry.word) && !isFlag(Number(entry.args[0]))) fail(`line ${entry.line}: ${call(entry)}: the server keeps only the flags ${FLAGS.first} to ${FLAGS.last}`)
      for (const entry of used(run, TAKES)) if (entry.note?.startsWith('only ')) fail(`line ${entry.line}: ${call(entry)} takes more than the player has: ${entry.note}`)
      if (step.shop !== undefined && !run.shops.includes(step.shop)) fail(`expected shop ${step.shop}, opened ${run.shops.join(', ') || 'none'}`)
      for (const wanted of step.calls ?? []) {
        const plain = (text) => text.replace(/\s+/g, '')
        if (!run.trace.some((entry) => plain(call(entry)) === plain(wanted))) fail(`expected the call ${wanted}`)
      }
    }

    for (const mark of unfilled()) fail(`page ${page} shows ${mark} as it is: the opendialog that opened this window passed no such value`)
    if (step.page !== undefined && step.page !== page) fail(`expected ${step.page === null ? 'a closed window' : `page ${step.page}`}, got ${page === null ? 'a closed window' : `page ${page}`}`)
    for (const [id, count] of Object.entries(step.items ?? {})) if ((player.items[id] ?? 0) !== count) fail(`expected ${count} of item ${id}, the player has ${player.items[id] ?? 0}`)
    for (const [id, value] of Object.entries(step.flags ?? {})) if ((player.flags[id] ?? 0) !== value) fail(`expected flag ${id} = ${value}, it is ${player.flags[id] ?? 0}`)
  }
  return { name: scenario.name ?? 'unnamed', failures, log }
}

/**
 * A changed game client can send any menu number at any moment, whatever page is open. So this looks
 * for an order of menu numbers that ends in a reward for a player who carries nothing and has met no
 * quest condition: first the shortest such order for every number, then whether it works again.
 */
export function findFreeRewards(script) {
  const menus = [...new Set([0, ...script.menuValues.map((entry) => entry.value)])]
  const found = new Map()
  for (const level of [1, 99]) {
    // Room in the quest list is no condition anyone has to earn
    const start = playerOf({ level, items: {}, questChecksPass: false, questListFull: false })
    for (const gift of search(script, menus, start)) {
      if (found.has(gift.menu)) continue
      const again = search(script, menus, gift.state).some((other) => other.menu === gift.menu)
      found.set(gift.menu, { menu: gift.menu, path: gift.path, line: gift.line, gifts: gift.gifts, again })
    }
  }
  return [...found.values()]
}

const MAX_STATES = 300

/** Breadth-first over the menu numbers; for each number, the first unpaid reward it gives. */
function search(script, menus, start) {
  const key = (state) => JSON.stringify([state.flags, state.items])
  const seen = new Set([key(start)])
  const queue = [{ state: start, path: [] }]
  const gifts = new Map()
  for (let i = 0; i < queue.length && i < MAX_STATES; i++) {
    for (const menu of menus) {
      const run = click(script, { menu, state: queue[i].state, maxSteps: 100_000 })
      const path = [...queue[i].path, menu]
      const given = used(run, GIVES)
      const paid = used(run, TAKES).some((entry) => !entry.note?.startsWith('only 0 '))
      if (given.length > 0) {
        // Whatever comes after a reward is no longer a player with nothing
        if (!paid && !gifts.has(menu)) gifts.set(menu, { menu, path, line: given[0].line, gifts: given.map(call), state: run.state })
        continue
      }
      if (seen.has(key(run.state))) continue
      seen.add(key(run.state))
      queue.push({ state: run.state, path })
    }
  }
  return [...gifts.values()]
}

function playerOf(player = {}) {
  const state = defaultPlayerState(player)
  if (typeof player.now === 'string') state.now = new Date(player.now)
  return state
}
