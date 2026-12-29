// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * A run of an NPC script against a mock player. Nothing real happens: the host writes down what the
 * script would do (windows, shops, items, flags, teleports) and changes only a copy of the player.
 * A function with no mock answers zero and says so in the trace. Random numbers are seeded, so the
 * same player and seed give the same run.
 */
import { valueFromInt, valueFromInt64, valueFromString, valueToIntOrZero, valueToText } from './model.mjs';
import { runNpcScript } from './run.mjs';
export function defaultPlayerState(overrides = {}) {
    const base = {
        name: 'Player',
        level: 1,
        class: 0,
        nation: 0,
        guildNo: 0,
        guildGrade: 0,
        guildName: '',
        guildMemberCount: 0,
        chao: 0,
        honor: 0,
        chaosPoint: 0,
        items: { 409: 10000 },
        flags: {},
        curWeight: 0,
        maxWeight: 1000,
        usedSlots: 0,
        maxSlots: 50,
        servantFreeSlots: 5,
        questChecksPass: true,
        lostExp: 0,
        territories: [0, 1, 2, 3, 4, 5, 6],
        addictionState: 0,
        randomSeed: 1,
    };
    const state = { ...base, ...overrides };
    // The run writes into these: copy them so the caller's object stays as it was
    state.items = { ...(overrides.items ?? base.items) };
    state.flags = { ...(overrides.flags ?? base.flags) };
    state.territories = [...(overrides.territories ?? base.territories)];
    return state;
}
const RAND_RANGE = 32768;
export function simulateNpcScript(script, options) {
    const state = defaultPlayerState(options.state);
    const host = new MockHost(state);
    const run = runNpcScript(script, host, { menu: options.menu, paramStr: options.paramStr, maxSteps: options.maxSteps });
    if (run.exitLine !== undefined) {
        host.trace.push({ line: run.exitLine, kind: 'exit', word: 'script_exit', args: [] });
    }
    else if (run.exited) {
        host.trace.push({ line: lastLine(script, host), kind: 'exit', word: 'script_exit', args: [], note: 'the host ended the run' });
    }
    return {
        trace: host.trace,
        dialogs: host.dialogs,
        shops: host.shops,
        exited: run.exited,
        cut: run.cut,
        steps: run.steps,
        state,
    };
}
function lastLine(script, host) {
    const last = host.trace[host.trace.length - 1];
    return last ? last.line : script.lineCount;
}
class MockHost {
    state;
    trace = [];
    dialogs = [];
    shops = [];
    random;
    constructor(state) {
        this.state = state;
        this.random = mulberry32(state.randomSeed);
    }
    runCommand(command, args, cells, action) {
        const texts = args.map(valueToText);
        const entry = { line: action.line, kind: 'command', word: command.word, args: texts };
        this.trace.push(entry);
        switch (command.word) {
            case 'opendialog':
            case 'opendialogstatuschange':
                this.dialogs.push({
                    page: valueToIntOrZero(args[0]),
                    val1: args.length > 1 ? valueToText(args[1]) : '',
                    val2: args.length > 2 ? valueToText(args[2]) : '',
                    line: action.line,
                    statusChange: command.word === 'opendialogstatuschange',
                });
                return 'continue';
            case 'openshop':
                this.shops.push(valueToIntOrZero(args[0]));
                return 'continue';
            case 'setflag': {
                const quest = valueToIntOrZero(args[0]);
                const value = valueToIntOrZero(args[1]);
                this.state.flags[quest] = value;
                entry.note = `flag ${quest} = ${value}`;
                return 'continue';
            }
            case 'pushitem':
            case 'itempush': {
                const itemId = valueToIntOrZero(args[0]);
                const count = valueToIntOrZero(args[1]);
                this.state.items[itemId] = (this.state.items[itemId] ?? 0) + count;
                entry.note = `item ${itemId}: now ${this.state.items[itemId]}`;
                return 'continue';
            }
            case 'popitem':
            case 'itempop':
            case 'popitemofstate': {
                const itemId = valueToIntOrZero(args[0]);
                const countIndex = command.word === 'popitem' ? 1 : 2;
                const varIndex = countIndex + 1;
                const wanted = valueToIntOrZero(args[countIndex] ?? valueFromInt(0));
                const have = this.state.items[itemId] ?? 0;
                const taken = Math.max(0, Math.min(have, wanted));
                this.state.items[itemId] = have - taken;
                entry.note = taken < wanted ? `only ${taken} of ${wanted} available; item ${itemId}: now ${have - taken}` : `item ${itemId}: now ${have - taken}`;
                if (args.length > varIndex)
                    cells.writeInt(cells.cellOf(varIndex), taken);
                return 'continue';
            }
            case 'exp_inc':
            case 'exp_dec':
            case 'chlvexp':
            case 'restore_exp':
            case 'use_skill':
            case 'reward':
            case 'teleport':
            case 'teleportmust':
            case 'teleportobserver':
            case 'warp2town':
            case 'lvl_inc':
            case 'lvl_dec':
            case 'lvl_set':
            case 'hp_inc':
            case 'hp_dec':
            case 'mp_inc':
            case 'mp_dec':
            case 'addchao':
            case 'guildmake':
            case 'guildrename':
            case 'showinterface':
            case 'openboard':
                // Recorded; the state has no model of these
                return 'continue';
            case 'warp2eltheragit':
                entry.note = 'the command form does nothing in the original';
                return 'continue';
            default:
                if (command.role === 'message' || command.role === 'structure' || command.role === 'exit')
                    return 'continue';
                entry.note = 'not simulated';
                return 'continue';
        }
    }
    callFunction(fn, args, action) {
        const texts = args.map(valueToText);
        const entry = { line: action.line, kind: 'function', word: fn.word, args: texts };
        const result = this.read(fn, args, entry);
        entry.result = valueToText(result);
        this.trace.push(entry);
        return { flow: 'continue', result };
    }
    read(fn, args, entry) {
        const s = this.state;
        const int = (index) => valueToIntOrZero(args[index] ?? valueFromInt(0));
        const now = s.now ?? new Date();
        switch (fn.word) {
            case 'getname':
                return valueFromString(s.name);
            case 'getlevel':
                return valueFromInt(s.level);
            case 'getclass':
                return valueFromInt(s.class);
            case 'getnation':
                return valueFromInt(s.nation);
            case 'getgno':
                return valueFromInt(s.guildNo);
            case 'isguild':
                return valueFromInt(s.guildNo !== 0 ? 1 : 0);
            case 'isguildmaster':
                return valueFromInt(s.guildNo !== 0 && s.guildGrade === 1 ? 1 : 0);
            case 'getggrade':
                return valueFromInt(s.guildGrade);
            case 'getgname':
            case 'getgnick':
                return valueFromString(s.guildName);
            case 'getgname2':
                return valueFromString(int(0) === s.guildNo ? s.guildName : '');
            case 'getgcnt':
                return valueFromInt(s.guildMemberCount);
            case 'getchao':
                return valueFromInt(s.chao);
            case 'gethonorpoint':
                return valueFromInt(s.honor);
            case 'getchaospoint':
                return valueFromInt64(BigInt(Math.trunc(s.chaosPoint)));
            case 'getitem':
                return valueFromInt(s.items[int(0)] ?? 0);
            case 'getitemofstate':
                return valueFromInt(s.items[int(0)] ?? 0);
            case 'getflag':
                return valueFromInt(s.flags[int(0)] ?? 0);
            case 'getcurweight':
                return valueFromInt(s.curWeight);
            case 'getmaxweight':
                return valueFromInt(s.maxWeight);
            case 'checkweight':
                return valueFromInt(s.curWeight + int(0) <= s.maxWeight ? 1 : 0);
            case 'getitemweight':
                entry.note = 'not simulated: there is no item table, the weight reads as 0';
                return valueFromInt(0);
            case 'checkitempush':
                // Nothing more to take always fits; else one free row and, weights being unknown, a bag not yet too heavy
                return valueFromInt(int(2) - int(1) <= 0 || (s.maxSlots - s.usedSlots > 0 && s.curWeight <= s.maxWeight) ? 1 : 0);
            case 'getcurslot':
                return valueFromInt(s.usedSlots);
            case 'getmaxslot':
                return valueFromInt(s.maxSlots);
            case 'checkslot':
                return valueFromInt(s.maxSlots - s.usedSlots >= int(0) ? 1 : 0);
            case 'checkservantslot':
                return valueFromInt(s.servantFreeSlots >= int(0) ? 1 : 0);
            case 'isshowterritory':
                return valueFromInt(s.territories.includes(int(0)) ? 1 : 0);
            case 'getshowterritory':
                return valueFromInt(s.territories[0] ?? 0);
            case 'getpreventaddictionstate':
                return valueFromInt(s.addictionState);
            case 'checkmonkill':
            case 'checkitem':
            case 'checktime':
                return valueFromInt(s.questChecksPass ? 0 : 1);
            case 'checklimit':
                return valueFromInt((s.questListFull ?? !s.questChecksPass) ? 1 : 0);
            case 'completequest':
                return valueFromInt(0);
            case 'getlostexp':
                return valueFromInt(s.lostExp);
            case 'getrandom':
                return valueFromInt(Math.floor(this.random() * RAND_RANGE));
            case 'getlgrandom':
                return valueFromInt(Math.floor(this.random() * 2147483647));
            case 'getyear':
                return valueFromInt(now.getFullYear());
            case 'getmonth':
                return valueFromInt(now.getMonth() + 1);
            case 'getday':
                return valueFromInt(now.getDate());
            case 'gethour':
                return valueFromInt(now.getHours());
            case 'getminute':
                return valueFromInt(now.getMinutes());
            case 'getsecond':
                return valueFromInt(now.getSeconds());
            case 'getweek':
                return valueFromInt(now.getDay());
            case 'getlen':
                return valueFromInt(args[0]?.kind === 'string' ? (args[0].text ?? '').length : 0);
            case 'castint64':
                return valueFromInt64(args[0]?.int64 ?? 0n);
            case 'getmsg':
            case 'getobjname':
            case 'getcostofguildcreationstr':
                entry.note = 'no client messages: empty string';
                return valueFromString('');
            case 'pushitem2':
            case 'pushitem3':
            case 'pushitemeffectivity':
            case 'pushitemvalidity':
            case 'pushitembind': {
                const itemId = int(0);
                const count = int(1);
                s.items[itemId] = (s.items[itemId] ?? 0) + count;
                entry.note = `item ${itemId}: now ${s.items[itemId]}`;
                return valueFromInt(1);
            }
            case 'popitemusecnt':
                return valueFromInt(int(2));
            case 'eraseitem': {
                const itemId = int(0);
                delete s.items[itemId];
                entry.note = `item ${itemId} erased`;
                return valueFromInt(0);
            }
            case 'addhonorpoint':
                s.honor += int(0);
                return valueFromInt(0);
            case 'addchaospoint':
                s.chaosPoint += int(0);
                return valueFromInt(0);
            case 'isopenserver':
            case 'isspeedserver':
            case 'issiegetime':
            case 'getispcbangtime':
            case 'isoccupyterritory':
            case 'isoccupyteleporttower':
            case 'isoccupychaosbattle':
            case 'isruinedspot':
            case 'isdailyrewardpc':
            case 'isequipped':
            case 'checkabnormal':
            case 'checkabnormaltype':
                return valueFromInt(0);
            default:
                entry.note = 'not simulated: reads as 0';
                return fn.result === 'string' ? valueFromString('') : fn.result === 'int64' ? valueFromInt64(0n) : valueFromInt(0);
        }
    }
}
/** A small seeded generator, enough for a deterministic rehearsal. */
function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
