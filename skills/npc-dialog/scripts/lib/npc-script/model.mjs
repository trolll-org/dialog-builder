// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * The compiled form of an NPC script and the values of its language.
 *
 * A script compiles to a flat list of actions, one per instruction line (the beginning and the
 * end of a script, remarks and labels make none). The runtime walks the list the way the original
 * does — see `run.ts`.
 */
/** How many characters a string value holds at most (a 101-byte buffer in the original). */
export const MAX_TEXT_LENGTH = 100;
export function cutText(text) {
    const value = text ?? '';
    return value.length > MAX_TEXT_LENGTH ? value.slice(0, MAX_TEXT_LENGTH) : value;
}
export function cellFromInt(value, value64) {
    return { kind: 'int', int: value | 0, int64: value64 ?? 0n, float: 0, text: null };
}
export function cellFromFloat(value) {
    return { kind: 'float', int: 0, int64: 0n, float: value, text: null };
}
export function cellFromString(value) {
    return { kind: 'string', int: 0, int64: 0n, float: 0, text: cutText(value) };
}
export function cellFromInt64(value) {
    return { kind: 'int64', int: 0, int64: BigInt.asIntN(64, value), float: 0, text: null };
}
export const ZERO_CELL = Object.freeze(cellFromInt(0));
export function valueFromInt(value) {
    const int = value | 0;
    return { kind: 'int', int, int64: BigInt(int), float: 0, text: null };
}
export function valueFromInt64(value) {
    const int64 = BigInt.asIntN(64, value);
    return { kind: 'int64', int: Number(BigInt.asIntN(32, int64)), int64, float: 0, text: null };
}
export function valueFromFloat(value) {
    return { kind: 'float', int: 0, int64: 0n, float: value, text: null };
}
export function valueFromString(value) {
    return { kind: 'string', int: 0, int64: 0n, float: 0, text: value ?? '' };
}
export const ZERO_VALUE = Object.freeze(valueFromInt(0));
/** The integer argument of a command or function, read the way the original reads one: a 32-bit integer gives its number, anything else zero. */
export function valueToIntOrZero(value) {
    return value.kind === 'int' ? value.int : 0;
}
/**
 * The value as the text the client puts into a window: an integer in decimal, a fraction with six
 * digits after the point (as the original prints it), a string as it is.
 */
export function valueToText(value) {
    switch (value.kind) {
        case 'int':
            return String(value.int);
        case 'int64':
            return value.int64.toString();
        case 'float':
            return value.float.toFixed(6);
        default:
            return value.text ?? '';
    }
}
/** What a function of the host returned: the field of its type alone, the way the original fills its result. */
export function cellFromValue(value) {
    switch (value.kind) {
        case 'float':
            return cellFromFloat(value.float);
        case 'string':
            return cellFromString(value.text ?? '');
        case 'int64':
            return cellFromInt64(value.int64);
        default:
            return cellFromInt(value.int);
    }
}
/** The cell as a value handed to the host. A 64-bit variable given nothing yet hands an empty string: zero as a number, nothing in the text of a window. */
export function cellToValue(cell) {
    switch (cell.kind) {
        case 'float':
            return valueFromFloat(cell.float);
        case 'string':
            return valueFromString(cell.text ?? '');
        case 'int64':
            return valueFromInt64(cell.int64);
        case 'int64declared':
            return valueFromString('');
        default:
            return valueFromInt(cell.int);
    }
}
