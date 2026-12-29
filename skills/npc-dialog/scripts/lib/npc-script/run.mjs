// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * One run of a compiled NPC script.
 *
 * Variables live in cells numbered by the order of their declarations; a declaration that *runs*
 * gives its type to the next cell, so a declaration skipped by a condition shifts the types, exactly
 * as on the server. Every cell starts as the integer zero. `param` receives the clicked menu value,
 * `paramstr` the text of the `<input>`.
 *
 * A condition that does not hold looks ahead for its own elseif, else or endif; when the script ends
 * first, the run ends. A guard cuts a run after `maxSteps` actions (the server has none).
 */
import { ZERO_VALUE, cellFromValue, cellToValue, cutText, } from './model.mjs';
import { sameName } from './compiler.mjs';
export const DEFAULT_MAX_STEPS = 1_000_000;
const SPARE_CELL = 255;
export function runNpcScript(script, host, options) {
    if (!script.ok)
        throw new Error('A script that does not compile cannot run');
    return new Run(script.actions, host, options.menu, options.paramStr ?? '').execute(options.maxSteps ?? DEFAULT_MAX_STEPS);
}
class Run {
    actions;
    host;
    menu;
    paramStr;
    cells = [];
    declared = 0;
    stopped = false;
    exited = false;
    exitLine;
    command = null;
    /** The action the run goes through at the moment — what a function called in it reports as its place. */
    current = null;
    steps = 0;
    constructor(actions, host, menu, paramStr) {
        this.actions = actions;
        this.host = host;
        this.menu = menu;
        this.paramStr = paramStr;
        for (let i = 0; i <= SPARE_CELL; i++)
            this.cells.push(zeroCell());
    }
    execute(maxSteps) {
        const whole = this.run(maxSteps);
        return { steps: this.steps, cut: !whole, exited: this.exited, exitLine: this.exitLine };
    }
    run(maxSteps) {
        const count = this.actions.length;
        for (let index = 0; index < count; index++) {
            if (++this.steps > maxSteps)
                return false;
            const action = this.actions[index];
            this.current = action;
            switch (action.kind) {
                case 'exit':
                    this.exited = true;
                    this.exitLine = action.line;
                    return true;
                case 'var':
                    this.declare(action.varType);
                    break;
                case 'if':
                    index = this.findBranch(index);
                    if (this.stopped) {
                        this.exited = true;
                        return true;
                    }
                    break;
                case 'elseif':
                case 'else':
                    index = this.findEndIf(index);
                    break;
                case 'goto':
                    index = action.target - 1;
                    break;
                case 'assign':
                    if (!this.assign(action)) {
                        this.exited = true;
                        return true;
                    }
                    break;
                case 'command':
                    if (!this.runCommand(action)) {
                        this.exited = true;
                        return true;
                    }
                    break;
            }
        }
        return true;
    }
    declare(type) {
        const cell = this.cells[slot(this.declared)];
        switch (type) {
            case 'param':
                cell.kind = 'int';
                cell.int = this.menu | 0;
                break;
            case 'paramstr':
                cell.kind = 'string';
                cell.text = cutText(this.paramStr);
                break;
            case 'float':
                cell.kind = 'float';
                break;
            case 'string':
                cell.kind = 'string';
                break;
            case 'int64':
                cell.kind = 'int64declared';
                break;
            default:
                cell.kind = 'int';
                break;
        }
        if (this.declared < SPARE_CELL)
            this.declared++;
    }
    /** Where the run goes on from an if: the if itself when its condition holds, else the first elseif of its own that holds, its else or its endif; the end of the list when there is none. */
    findBranch(index) {
        let depth = 0;
        for (let i = index; i < this.actions.length; i++) {
            const action = this.actions[i];
            switch (action.kind) {
                case 'if':
                    if (depth === 0) {
                        this.current = action;
                        const holds = this.holds(action.condition);
                        if (holds === null)
                            return this.actions.length;
                        if (holds)
                            return i;
                    }
                    depth++;
                    break;
                case 'elseif':
                    if (depth === 1) {
                        this.current = action;
                        const holds = this.holds(action.condition);
                        if (holds === null)
                            return this.actions.length;
                        if (holds)
                            return i;
                    }
                    break;
                case 'else':
                    if (depth === 1)
                        return i;
                    break;
                case 'endif':
                    if (--depth === 0)
                        return i;
                    break;
            }
        }
        return this.actions.length;
    }
    /** Where the run goes on from an elseif or an else met on the way: the endif of its own; the end of the list when there is none. */
    findEndIf(index) {
        let depth = 1;
        for (let i = index + 1; i < this.actions.length; i++) {
            const kind = this.actions[i].kind;
            if (kind === 'if')
                depth++;
            else if (kind === 'endif' && --depth === 0)
                return i;
        }
        return this.actions.length;
    }
    /** Works out a condition; both comparisons are worked out before they join. Null when the host ended the run. */
    holds(condition) {
        const first = this.test(condition.first);
        if (first === null)
            return null;
        if (condition.second === null)
            return first;
        const second = this.test(condition.second);
        if (second === null)
            return null;
        return condition.join === 'and' ? first && second : first || second;
    }
    test(test) {
        const left = this.evaluate(test.left);
        const right = left === null ? null : this.evaluate(test.right);
        if (left === null || right === null) {
            this.stopped = true;
            return null;
        }
        return compare(left, right, test.comparison);
    }
    /** An assignment: a whole copy without an operation; with one, the result goes into the field of the kind the variable holds. False when the host ended the run. */
    assign(action) {
        const first = this.evaluate(action.first);
        if (first === null)
            return false;
        if (action.operation === null) {
            this.cells[slot(action.variable)] = { ...first };
            return true;
        }
        const second = this.evaluate(action.second);
        if (second === null)
            return false;
        const target = this.cells[slot(action.variable)];
        switch (target.kind) {
            case 'int':
                target.int = operateInt(first.int, second.int, action.operation);
                break;
            case 'int64':
                target.int64 = operateInt64(first.int64, second.int64, second.int, action.operation);
                break;
            case 'float':
                if (action.operation !== '%')
                    target.float = operateFloat(first.float, second.float, action.operation);
                break;
            case 'string':
                target.text = cutText((first.text ?? '') + (second.text ?? ''));
                break;
            default:
                // A 64-bit variable given nothing yet takes nothing
                break;
        }
        return true;
    }
    runCommand(action) {
        const args = action.args.map((operand) => this.argument(operand));
        this.command = action;
        const flow = this.host.runCommand(action.command, args, this, action);
        this.command = null;
        return flow !== 'exit';
    }
    cellOf(argument) {
        const args = this.command?.kind === 'command' ? this.command.args : null;
        if (!args || argument < 0 || argument >= args.length)
            return SPARE_CELL;
        const operand = args[argument];
        switch (operand.kind) {
            case 'variable':
                return operand.index;
            case 'literal':
                return operand.cell.int;
            default:
                return SPARE_CELL;
        }
    }
    writeInt(cell, value) {
        this.cells[slot(cell)].int = value | 0;
    }
    /** The value of an operand; null when the host ended the run in a function. */
    evaluate(operand) {
        switch (operand.kind) {
            case 'literal':
                return operand.cell;
            case 'variable':
                return this.cells[slot(operand.index)];
            case 'function': {
                const args = operand.args.map((arg) => this.argument(arg));
                const { flow, result } = this.host.callFunction(operand.fn, args, this.command ?? this.current ?? NO_ACTION);
                if (flow === 'exit')
                    return null;
                return cellFromValue(result);
            }
            default:
                return zeroCell();
        }
    }
    /** The value of an argument of a command or of a function — a literal or a variable. */
    argument(operand) {
        switch (operand.kind) {
            case 'literal':
                return cellToValue(operand.cell);
            case 'variable':
                return cellToValue(this.cells[slot(operand.index)]);
            default:
                return ZERO_VALUE;
        }
    }
}
/** Handed to the host when a function is called outside of any action — never in a normal run. */
const NO_ACTION = { kind: 'endif', line: 0 };
function zeroCell() {
    return { kind: 'int', int: 0, int64: 0n, float: 0, text: null };
}
function slot(variable) {
    return variable < 0 || variable >= SPARE_CELL ? SPARE_CELL : variable;
}
/** A comparison by the kind of the left value: both sides are read as that kind, and a 64-bit variable given nothing yet compares with nothing. */
export function compare(left, right, comparison) {
    switch (left.kind) {
        case 'int':
            return compareOrder(left.int < right.int ? -1 : left.int > right.int ? 1 : 0, comparison);
        case 'int64':
            return compareOrder(left.int64 < right.int64 ? -1 : left.int64 > right.int64 ? 1 : 0, comparison);
        case 'float':
            return compareFloat(left.float, right.float, comparison);
        case 'string':
            // The original compares strings for equality whatever the comparison says
            return sameName(left.text ?? '', right.text ?? '');
        default:
            return false;
    }
}
function compareOrder(order, comparison) {
    switch (comparison) {
        case '<':
            return order < 0;
        case '<=':
            return order <= 0;
        case '==':
            return order === 0;
        case '!=':
            return order !== 0;
        case '>=':
            return order >= 0;
        default:
            return order > 0;
    }
}
/** A comparison of fractions, each written as the negation the original makes of it, so that NaN compares the same way. */
function compareFloat(left, right, comparison) {
    switch (comparison) {
        case '<':
            return !(right <= left);
        case '<=':
            return !(right < left);
        case '==':
            return left === right;
        case '!=':
            return !(left === right);
        case '>=':
            return !(left < right);
        default:
            return !(left <= right);
    }
}
/** An operation of 32-bit integers; a division and a remainder by zero give the left value. */
export function operateInt(left, right, operation) {
    switch (operation) {
        case '+':
            return (left + right) | 0;
        case '-':
            return (left - right) | 0;
        case '*':
            return Math.imul(left, right);
        case '/':
            return right === 0 ? left : right === -1 ? -left | 0 : (left / right) | 0;
        default:
            return right === 0 ? left : right === -1 ? 0 : left % right | 0;
    }
}
/** An operation of 64-bit integers; the original asks whether the divisor of a remainder is zero by its 32-bit field. */
export function operateInt64(left, right, rightLow, operation) {
    switch (operation) {
        case '+':
            return BigInt.asIntN(64, left + right);
        case '-':
            return BigInt.asIntN(64, left - right);
        case '*':
            return BigInt.asIntN(64, left * right);
        case '/':
            return right === 0n ? left : right === -1n ? BigInt.asIntN(64, -left) : left / right;
        default:
            return rightLow === 0 || right === 0n ? left : right === -1n ? 0n : left % right;
    }
}
function operateFloat(left, right, operation) {
    switch (operation) {
        case '+':
            return left + right;
        case '-':
            return left - right;
        case '*':
            return left * right;
        default:
            return left / right;
    }
}
