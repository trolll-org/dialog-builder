// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * The NPC script language of R2 Online: word tables, compiler, runtime and a mock player to run
 * scripts against. Reads and writes nothing: text in, objects out.
 */
export { COMMANDS, FUNCTIONS, COMMAND_BY_WORD, FUNCTION_BY_WORD, VAR_TYPES, KEYWORDS, COMPARISONS, } from './words.mjs';
export { ScriptLexer } from './lexer.mjs';
export { compileNpcScript, LIMITS, sameName, readInt, readInt64, readFloat, isFloat, looksNumeric, lineRange } from './compiler.mjs';
export { valueFromInt, valueFromInt64, valueFromFloat, valueFromString, valueToText, valueToIntOrZero } from './model.mjs';
export { runNpcScript, DEFAULT_MAX_STEPS } from './run.mjs';
export { simulateNpcScript, defaultPlayerState, } from './simulate.mjs';
