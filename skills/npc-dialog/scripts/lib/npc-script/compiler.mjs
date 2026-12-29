// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * The compiler of NPC scripts: the text of `TblDialogScript.mScriptText` in, a list of actions out.
 *
 * The language is a BASIC of one instruction a line, read in one pass and leniently:
 *  - the first word of a line names a command; a line whose first word is no command assigns a value
 *    to the variable it names. Two slashes cut the rest of a line off, inside quotes as well;
 *  - commands and functions are found by their exact word, variables and labels whatever their case.
 *    A word that is none of them is a number, so a misspelt function gives zero (we warn);
 *  - `if`, `elseif`, `else`, `endif` are actions of their own and are never matched beforehand
 *    (we warn on an imbalance, the server does not);
 *  - the server stops at the first error. That error is reported exactly, and on top of it come our
 *    warnings: unused names, unbalanced blocks, unreachable code, words that read as zero.
 */
import { ScriptLexer } from './lexer.mjs';
import { cellFromFloat, cellFromInt, cellFromString, } from './model.mjs';
import { COMMAND_BY_WORD, FUNCTION_BY_WORD, } from './words.mjs';
/** Limits of the original. */
export const LIMITS = {
    /** How many actions a script holds at most. */
    maxActions: 512,
    /** How many variables a script declares at most. */
    maxVariables: 256,
    /** How many labels a script sets at most. */
    maxLabels: 256,
    /** How many jumps a script makes at most. */
    maxJumps: 256,
    /** How many words of a line an action keeps at most. */
    maxActionWords: 12,
    /** How long a line is at most (a 1024-byte buffer with the terminating zero). */
    maxLineLength: 1023,
};
class CompileError extends Error {
    line;
    from;
    to;
    constructor(line, message, from, to) {
        super(message);
        this.line = line;
        this.from = from;
        this.to = to;
    }
}
export function compileNpcScript(text) {
    // The stored procedure that gives the texts cuts the spaces they end with; the spaces at the
    // end of a text are separators and change nothing but the length of the last line
    return new Compiler((text ?? '').replace(/ +$/, '')).compile();
}
class Compiler {
    text;
    lexer;
    actions = [];
    variables = [];
    labels = [];
    jumps = [];
    diagnostics = [];
    openedPages = [];
    menuValues = [];
    /** Type of the last declaration, the one a declaration of an unknown type takes. */
    lastVarType = 'int';
    /** The word read last — what an error without a better place points at. */
    lastToken = null;
    constructor(text) {
        this.text = text;
        this.lexer = new ScriptLexer(text);
    }
    compile() {
        let error = null;
        try {
            this.readAll();
        }
        catch (exception) {
            if (!(exception instanceof CompileError))
                throw exception;
            error = {
                severity: 'error',
                code: 'compile-error',
                message: exception.message,
                line: exception.line,
                from: exception.from,
                to: exception.to,
            };
            this.diagnostics.push(error);
        }
        if (error === null) {
            this.warnStructure();
            this.warnUnused();
        }
        this.diagnostics.sort((a, b) => a.line - b.line || a.from - b.from);
        return {
            actions: this.actions,
            ok: error === null,
            error,
            diagnostics: this.diagnostics,
            variables: this.variables,
            labels: this.labels,
            openedPages: this.openedPages,
            menuValues: this.menuValues,
            hasParam: this.variables.some((variable) => variable.type === 'param'),
            hasParamStr: this.variables.some((variable) => variable.type === 'paramstr'),
            lineCount: this.lexer.lineNumber,
        };
    }
    get line() {
        return this.lexer.lineNumber;
    }
    readAll() {
        while (this.lexer.nextLine()) {
            let line = this.lexer.currentLine;
            this.lastToken = null;
            if (line.length > LIMITS.maxLineLength) {
                throw this.errorAtLine(`the line is longer than ${LIMITS.maxLineLength} characters`);
            }
            const remark = line.indexOf('//');
            if (remark >= 0) {
                line = line.slice(0, remark);
                this.lexer.setLine(line);
            }
            if (line.length === 0)
                continue;
            // The server drops the spaces a line starts with, but not a tab: a line that is nothing but a
            // tab, or a tab before a remark, is read as an instruction with an empty first word
            if (line.trim().length === 0) {
                throw this.errorAtLine(remark >= 0
                    ? 'a tab stands before the remark: the server drops leading spaces but not tabs, reads an instruction here and refuses the whole script; indent the remark with spaces or not at all'
                    : 'the line holds only a tab: the server drops leading spaces but not tabs, reads an instruction here and refuses the whole script; make the line empty');
            }
            this.readInstruction();
        }
        for (const jump of this.jumps) {
            const label = this.findLabel(jump.label);
            if (label < 0) {
                throw new CompileError(jump.line, `goto names the label ${jump.label}, which is set nowhere`, jump.from, jump.to);
            }
            this.labels[label].used = true;
            const action = this.actions[jump.action];
            this.actions[jump.action] = { kind: 'goto', line: action.line, label: jump.label, target: this.labels[label].target };
        }
    }
    next() {
        const token = this.lexer.nextWord();
        if (token)
            this.lastToken = token;
        return token;
    }
    readInstruction() {
        const first = this.next();
        // The original looks the word up whether or not it stands in quotes
        const command = first ? COMMAND_BY_WORD.get(first.text) : undefined;
        // A line that starts with no command, or with one of the words the original reads as names
        // there, assigns a value to the variable it names
        if (!first || !command || command.readAsAssignment) {
            this.readAssignment(first ? first.text : '', first);
            return;
        }
        switch (command.word) {
            case 'script_begin':
            case 'script_end':
            case '//':
                return;
            case 'script_exit':
                this.add({ kind: 'exit', line: this.line });
                return;
            case 'else':
                this.add({ kind: 'else', line: this.line });
                return;
            case 'endif':
                this.add({ kind: 'endif', line: this.line });
                return;
            case 'var':
                this.readDeclaration();
                return;
            case 'if':
                this.add({ kind: 'if', line: this.line, condition: this.readCondition() });
                return;
            case 'elseif':
                this.add({ kind: 'elseif', line: this.line, condition: this.readCondition() });
                return;
            case 'goto':
                this.readJump();
                return;
            case 'point':
                this.readLabel();
                return;
            default:
                this.readCommand(command);
        }
    }
    readDeclaration() {
        const typeWord = this.next();
        if (!typeWord)
            throw this.error('var needs a type and a name');
        let type;
        switch (typeWord.text) {
            case 'int':
            case 'float':
            case 'string':
            case 'param':
            case 'paramstr':
            case 'int64':
                type = typeWord.text;
                break;
            default:
                type = this.lastVarType;
                this.warn('unknown-type', `${typeWord.text} is no type the language knows; the variable takes the type of the previous declaration (${type})`, typeWord);
                break;
        }
        this.lastVarType = type;
        const nameWord = this.next();
        if (!nameWord)
            throw this.error('var needs a name after its type');
        if (!nameWord.isString && this.findVariable(nameWord.text) >= 0) {
            throw this.error(`the variable ${nameWord.text} is declared twice`);
        }
        if (this.variables.length >= LIMITS.maxVariables) {
            throw this.error(`a script declares ${LIMITS.maxVariables} variables at most`);
        }
        if (!nameWord.isString && (COMMAND_BY_WORD.has(nameWord.text) || FUNCTION_BY_WORD.has(nameWord.text))) {
            this.warn('shadowed-word', `${nameWord.text} is also a word of the language; as a variable it hides the function of that name in expressions`, nameWord);
        }
        this.variables.push({
            name: nameWord.text,
            type,
            index: this.variables.length,
            line: this.line,
            from: nameWord.from,
            to: nameWord.to,
            used: false,
        });
        this.add({ kind: 'var', line: this.line, varType: type });
    }
    readJump() {
        const label = this.next();
        if (!label)
            throw this.error('goto needs a label');
        if (this.jumps.length >= LIMITS.maxJumps) {
            throw this.error(`a script makes ${LIMITS.maxJumps} jumps at most`);
        }
        this.jumps.push({ label: label.text, action: this.actions.length, line: this.line, from: label.from, to: label.to });
        // The target is filled in once the whole text is read: a label may stand below
        this.add({ kind: 'goto', line: this.line, label: label.text, target: 0 });
    }
    readLabel() {
        const name = this.next();
        if (!name)
            throw this.error('point needs a name');
        // A label set twice keeps the place of the first one
        if (this.findLabel(name.text) >= 0) {
            this.warn('duplicate-label', `the label ${name.text} is set twice; goto goes to the first one`, name);
            return;
        }
        if (this.labels.length >= LIMITS.maxLabels) {
            throw this.error(`a script sets ${LIMITS.maxLabels} labels at most`);
        }
        this.labels.push({ name: name.text, target: this.actions.length, line: this.line, from: name.from, to: name.to, used: false });
    }
    readCondition() {
        const first = this.readTest();
        const join = this.next();
        if (!join)
            return { first, join: 'and', second: null };
        let how;
        if (sameName(join.text, 'and'))
            how = 'and';
        else if (sameName(join.text, 'or'))
            how = 'or';
        else
            throw this.error(`${tokenText(join)} stands where a condition takes and or or`);
        // What follows the second comparison is never looked at
        return { first, join: how, second: this.readTest() };
    }
    readTest() {
        const leftToken = this.next();
        if (!leftToken)
            throw this.error('the condition has no value on the left');
        const left = this.classify(leftToken);
        const leftOperand = this.readOperand(left, true);
        const comparisonToken = this.next();
        if (!comparisonToken)
            throw this.error('the condition has no comparison');
        const comparison = this.readComparison(comparisonToken);
        const rightToken = this.next();
        if (!rightToken)
            throw this.error('the condition has no value on the right');
        const right = this.classify(rightToken);
        const rightOperand = this.readOperand(right, true);
        if (left.type !== right.type)
            throw this.error('the condition compares values of two types');
        if (left.type === 'string' && comparison !== '==')
            throw this.error('strings compare only with ==');
        this.noteMenuValue(left, right);
        this.noteMenuValue(right, left);
        return { left: leftOperand, comparison, right: rightOperand };
    }
    /** `if menu == 13`: a literal compared with a param variable is a menu value the script handles. */
    noteMenuValue(variable, literal) {
        if (variable.kind !== 'variable' || literal.kind !== 'int')
            return;
        if (this.variables[variable.index]?.type !== 'param')
            return;
        this.menuValues.push({ value: readInt(literal.text), line: this.line });
    }
    readComparison(token) {
        switch (token.text) {
            case '<':
            case '<=':
            case '==':
            case '!=':
            case '>=':
            case '>':
                return token.text;
            default:
                throw this.error(`${tokenText(token)} is no comparison`);
        }
    }
    readAssignment(name, nameToken) {
        const variable = this.findVariable(name);
        if (variable < 0) {
            if (nameToken && !nameToken.isString && FUNCTION_BY_WORD.has(name)) {
                throw this.error(`${name} is a function, not a command: assign its value to a variable (x = ${name}(...))`);
            }
            throw this.error(`${name} is neither a command nor a declared variable`);
        }
        this.variables[variable].used = true;
        // Only the first character of the word after the variable is looked at
        const equal = this.next();
        if (!equal || equal.text.length === 0 || equal.text[0] !== '=') {
            throw this.error(`the variable ${name} is not followed by =`);
        }
        if (equal.text === '==') {
            this.warn('assign-double-equal', `== at the start of a line assigns: ${name} receives the value (did you mean if ${name} == …?)`, equal);
        }
        const firstToken = this.next();
        if (!firstToken)
            throw this.error(`nothing is assigned to the variable ${name}`);
        // The variable, the equal sign and the first value. An integer written as the first value is
        // the one literal the original reads into both integer fields, by atoi and by _atoi64
        const words = { count: 3 };
        const firstWord = this.classify(firstToken);
        let first;
        if (firstWord.kind === 'int') {
            this.warnNumberWord(firstWord);
            first = { kind: 'literal', cell: cellFromInt(readInt(firstWord.text), readInt64(firstWord.text)) };
        }
        else {
            first = this.readOperand(firstWord, false, words);
        }
        const operationToken = this.next();
        if (!operationToken) {
            this.add({ kind: 'assign', line: this.line, variable, first, operation: null, second: null });
            return;
        }
        let operation;
        switch (operationToken.text.length === 0 ? '' : operationToken.text[0]) {
            case '+':
            case '-':
            case '*':
            case '/':
            case '%':
                operation = operationToken.text[0];
                break;
            default:
                throw this.error(`${tokenText(operationToken)} is no operation`);
        }
        const secondToken = this.next();
        if (!secondToken)
            throw this.error('the operation has no second value');
        // The operation and the second value
        words.count += 2;
        const secondWord = this.classify(secondToken);
        const second = this.readOperand(secondWord, false, words);
        if (firstWord.type !== secondWord.type)
            throw this.error('the operation joins values of two types');
        if (firstWord.type === 'float' && operation === '%')
            throw this.error('% takes no fractions');
        if (firstWord.type === 'string' && operation !== '+')
            throw this.error('strings only join with +');
        if (words.count > LIMITS.maxActionWords) {
            throw this.error(`an action keeps ${LIMITS.maxActionWords} words at most`);
        }
        this.add({ kind: 'assign', line: this.line, variable, first, operation, second });
    }
    readCommand(command) {
        const most = command.required + command.optional;
        const args = [];
        const argWords = [];
        for (;;) {
            if (!command.variadic && args.length >= most)
                break;
            const token = this.next();
            if (!token)
                break;
            const word = this.classify(token);
            this.checkCommandArgument(command, args.length + 1, word);
            args.push(this.commandArgument(word));
            argWords.push(word);
        }
        if (args.length < command.required) {
            throw this.error(`${command.word} needs ${command.required} argument(s), the line gives ${args.length}`);
        }
        if (args.length > LIMITS.maxActionWords) {
            throw this.error(`an action keeps ${LIMITS.maxActionWords} words at most`);
        }
        if (command.word === 'opendialog' || command.word === 'opendialogstatuschange') {
            const pageWord = argWords[0];
            this.openedPages.push({
                page: pageWord.kind === 'int' ? readInt(pageWord.text) : null,
                line: this.line,
                from: pageWord.token.from,
                to: pageWord.token.to,
                statusChange: command.word === 'opendialogstatuschange',
            });
        }
        this.add({ kind: 'command', line: this.line, command, args });
    }
    /** The checks of the types of the arguments the original makes for a few commands; the other commands take any word. */
    checkCommandArgument(command, number, word) {
        switch (command.word) {
            case 'printmsg':
            case 'prmsob':
            case 'prmstk':
                if (number === 1 && word.type !== 'string') {
                    throw this.error(`${command.word} takes the key of a message, a string, first`);
                }
                break;
            case 'opendialog':
                if (number > 1 && word.kind !== 'int' && word.kind !== 'string' && word.kind !== 'variable') {
                    throw this.error('a value opendialog puts into a window is a number, a string or a variable');
                }
                break;
            case 'chlvexp':
                if (number === 1 && word.type !== 'int')
                    throw this.error('chlvexp takes an integer level first');
                if (number === 2 && word.type !== 'int' && word.type !== 'float')
                    throw this.error('chlvexp takes a number second');
                break;
            case 'popitem':
                if (number === 3 && (word.kind !== 'variable' || word.type !== 'int')) {
                    throw this.error('popitem takes an integer variable third');
                }
                break;
        }
    }
    /**
     * An argument of a command: a literal or a variable. The original reads the arguments of a
     * command out of their words without calling anything, so the name of a function there is the
     * number its word reads as — zero —, and the name of a label the number of the label.
     */
    commandArgument(word) {
        switch (word.kind) {
            case 'variable':
                this.variables[word.index].used = true;
                return { kind: 'variable', index: word.index, name: this.variables[word.index].name };
            case 'label':
                return { kind: 'literal', cell: cellFromInt(word.index) };
            case 'function':
                this.warn('function-as-argument', `${word.text} is not called here: an argument of a command is a number or a variable, and the name reads as 0`, word.token);
                return { kind: 'literal', cell: cellFromInt(0) };
            default:
                this.warnNumberWord(word);
                return literal(word);
        }
    }
    /**
     * A value of a condition or of an assignment: a literal, a variable, a label or a function with
     * its arguments taken off the line.
     */
    readOperand(word, inCondition, words = { count: 0 }) {
        switch (word.kind) {
            case 'variable':
                this.variables[word.index].used = true;
                return { kind: 'variable', index: word.index, name: this.variables[word.index].name };
            case 'label':
                this.warn('label-as-value', `${word.text} is a label; as a value it reads as 0`, word.token);
                return { kind: 'label', name: word.text };
            case 'function':
                return this.readFunction(word.fn, inCondition, words);
            case 'int':
                // An integer in a condition must read as one: atoi gives something else than zero, or the
                // word is the zero itself
                if (inCondition && readInt(word.text) === 0 && word.text !== '0') {
                    throw this.error(`${word.text} is no declared variable`);
                }
                this.warnNumberWord(word);
                return literal(word);
            default:
                return literal(word);
        }
    }
    readFunction(fn, inCondition, words) {
        const args = [];
        for (let i = 0; i < fn.args; i++) {
            const token = this.next();
            if (!token)
                throw this.error(`${fn.word} needs ${fn.args} argument(s)`);
            const word = this.classify(token);
            switch (fn.word) {
                case 'getlen':
                    if (word.kind !== 'variable')
                        throw this.error('getlen takes a variable');
                    break;
                case 'getmsg':
                    break;
                case 'checkslot':
                case 'checkservantslot':
                    if (word.type !== 'int' && word.type !== 'int64')
                        throw this.error(`${fn.word} takes an integer`);
                    break;
                default:
                    if (word.type !== 'int')
                        throw this.error(`argument ${i + 1} of ${fn.word} must be an integer`);
                    break;
            }
            args.push(this.functionArgument(word));
        }
        // The first argument rides in the word of the function, every other one takes a word of the
        // action of its own — and a condition has no room for one
        if (inCondition && args.length > 1) {
            throw this.error(`${fn.word} takes ${args.length} arguments, a condition takes a function of one at most`);
        }
        words.count += Math.max(args.length - 1, 0);
        return { kind: 'function', fn, args };
    }
    /**
     * An argument of a function: a variable, or the literal of the word — the original reads every
     * other word there as the integer atoi makes of it, a function or a label included.
     */
    functionArgument(word) {
        switch (word.kind) {
            case 'variable':
                this.variables[word.index].used = true;
                return { kind: 'variable', index: word.index, name: this.variables[word.index].name };
            case 'string':
            case 'float':
                return literal(word);
            case 'function':
                this.warn('function-as-argument', `${word.text} is not called here: an argument of a function is a number or a variable, and the name reads as 0`, word.token);
                return { kind: 'literal', cell: cellFromInt(0) };
            default:
                this.warnNumberWord(word);
                return { kind: 'literal', cell: cellFromInt(readInt(word.text)) };
        }
    }
    /** What a word of a line is to the compiler, in the order it looks: a string in quotes, a declared variable, a label set above, a function, a fraction, else an integer. */
    classify(token) {
        if (token.isString)
            return { token, text: token.text, kind: 'string', type: 'string', index: 0, fn: null };
        const variable = this.findVariable(token.text);
        if (variable >= 0) {
            return { token, text: token.text, kind: 'variable', type: typeOfVar(this.variables[variable].type), index: variable, fn: null };
        }
        const label = this.findLabel(token.text);
        if (label >= 0)
            return { token, text: token.text, kind: 'label', type: 'none', index: label, fn: null };
        const fn = FUNCTION_BY_WORD.get(token.text);
        if (fn)
            return { token, text: token.text, kind: 'function', type: typeOfKind(fn.result), index: 0, fn };
        if (isFloat(token.text))
            return { token, text: token.text, kind: 'float', type: 'float', index: 0, fn: null };
        return { token, text: token.text, kind: 'int', type: 'int', index: 0, fn: null };
    }
    /** A word that is no number and no known name reads as zero in the original — almost always a typo. */
    warnNumberWord(word) {
        if (word.kind !== 'int' || looksNumeric(word.text))
            return;
        const lower = word.text.toLowerCase();
        const hint = FUNCTION_BY_WORD.has(lower)
            ? ` (functions are case-sensitive: did you mean ${lower}?)`
            : COMMAND_BY_WORD.has(lower)
                ? ` (${lower} is a command and cannot be used as a value)`
                : '';
        this.warn('reads-as-zero', `${word.text} is neither a variable, a label nor a function: it reads as 0${hint}`, word.token);
    }
    findVariable(name) {
        for (let i = 0; i < this.variables.length; i++) {
            if (sameName(this.variables[i].name, name))
                return i;
        }
        return -1;
    }
    findLabel(name) {
        for (let i = 0; i < this.labels.length; i++) {
            if (sameName(this.labels[i].name, name))
                return i;
        }
        return -1;
    }
    add(action) {
        if (this.actions.length >= LIMITS.maxActions) {
            throw this.error(`a script holds ${LIMITS.maxActions} actions at most`);
        }
        this.actions.push(action);
    }
    error(message) {
        const token = this.lastToken;
        if (token)
            return new CompileError(this.line, message, token.from, token.to);
        return this.errorAtLine(message);
    }
    errorAtLine(message) {
        return new CompileError(this.line, message, this.lexer.currentLineFrom, this.lexer.currentLineTo);
    }
    warn(code, message, token, line = this.line) {
        this.diagnostics.push({
            severity: 'warning',
            code,
            message,
            line,
            from: token ? token.from : this.lexer.currentLineFrom,
            to: token ? token.to : this.lexer.currentLineTo,
        });
    }
    // --- warnings of this port: the original compiles the same text without a word --------------
    /** Walks the blocks the way the run does and tells of an if without endif, an endif without if, an else outside a block, and code right after an exit or a goto. */
    warnStructure() {
        const open = [];
        const labelTargets = new Set(this.labels.map((label) => label.target));
        for (let i = 0; i < this.actions.length; i++) {
            const action = this.actions[i];
            switch (action.kind) {
                case 'if':
                    open.push(action.line);
                    break;
                case 'elseif':
                case 'else':
                    if (open.length === 0) {
                        this.warnAt('stray-else', `${action.kind} outside of any if: met on the way it ends the run (the original looks for an endif that is not there)`, action.line);
                    }
                    break;
                case 'endif':
                    if (open.length === 0)
                        this.warnAt('stray-endif', 'endif without an if: it does nothing', action.line);
                    else
                        open.pop();
                    break;
                case 'exit':
                case 'goto': {
                    const next = this.actions[i + 1];
                    if (next && next.kind !== 'elseif' && next.kind !== 'else' && next.kind !== 'endif' && !labelTargets.has(i + 1)) {
                        this.warnAt('unreachable', `unreachable: the ${action.kind === 'exit' ? 'script_exit' : 'goto'} on line ${action.line} never lets the run get here`, next.line);
                    }
                    break;
                }
            }
        }
        for (const line of open) {
            this.warnAt('unbalanced-if', 'if without endif: when its condition does not hold the run ends here (the original walks to the end of the script)', line);
        }
    }
    warnUnused() {
        for (const variable of this.variables) {
            if (!variable.used) {
                this.diagnostics.push({
                    severity: 'info',
                    code: 'unused-variable',
                    message: `the variable ${variable.name} is declared and never used`,
                    line: variable.line,
                    from: variable.from,
                    to: variable.to,
                });
            }
        }
        for (const label of this.labels) {
            if (!label.used) {
                this.diagnostics.push({
                    severity: 'info',
                    code: 'unused-label',
                    message: `no goto names the label ${label.name}`,
                    line: label.line,
                    from: label.from,
                    to: label.to,
                });
            }
        }
    }
    warnAt(code, message, line) {
        // Lines are re-read from the text only when a warning needs them: a rare path
        const range = lineRange(this.text, line);
        this.diagnostics.push({ severity: 'warning', code, message, line, from: range.from, to: range.to });
    }
}
function literal(word) {
    switch (word.kind) {
        case 'string':
            return { kind: 'literal', cell: cellFromString(word.text) };
        case 'float':
            return { kind: 'literal', cell: cellFromFloat(readFloat(word.text)) };
        default:
            return { kind: 'literal', cell: cellFromInt(readInt(word.text)) };
    }
}
function typeOfVar(type) {
    switch (type) {
        case 'float':
            return 'float';
        case 'string':
        case 'paramstr':
            return 'string';
        case 'int64':
            return 'int64variable';
        default:
            return 'int';
    }
}
function typeOfKind(kind) {
    switch (kind) {
        case 'float':
            return 'float';
        case 'string':
            return 'string';
        case 'int64':
            return 'int64';
        default:
            return 'int';
    }
}
function tokenText(token) {
    return token.isString ? `"${token.text}"` : token.text;
}
/** Whether two names are one: the original compares names with the case of the Latin letters left out. */
export function sameName(left, right) {
    if (left.length !== right.length)
        return false;
    for (let i = 0; i < left.length; i++) {
        if (lowerLatin(left.charCodeAt(i)) !== lowerLatin(right.charCodeAt(i)))
            return false;
    }
    return true;
}
function lowerLatin(code) {
    return code >= 65 && code <= 90 ? code + 32 : code;
}
function isDigit(code) {
    return code >= 48 && code <= 57;
}
/** Whether a word is a fraction: it holds a point, at least one digit, and nothing but digits, points and signs. */
export function isFloat(word) {
    if (word.indexOf('.') < 0)
        return false;
    let digit = false;
    for (let i = 0; i < word.length; i++) {
        const character = word[i];
        if (character === '.' || character === '-' || character === '+')
            continue;
        if (!isDigit(word.charCodeAt(i)))
            return false;
        digit = true;
    }
    return digit;
}
/** Whether atoi would read something meaningful from the word: blanks, a sign and at least one digit. */
export function looksNumeric(word) {
    let position = skipBlanks(word, 0);
    if (position < word.length && (word[position] === '+' || word[position] === '-'))
        position++;
    return position < word.length && isDigit(word.charCodeAt(position));
}
/** Reads an integer the way atoi of the original does: the 64-bit reading cut down to 32 bits. */
export function readInt(word) {
    return Number(BigInt.asIntN(32, readInt64(word)));
}
/** Reads a 64-bit integer the way _atoi64 does: the blanks before it, one sign and the digits up to the first other character; nothing to read gives zero; a number past the range wraps around. */
export function readInt64(word) {
    let position = skipBlanks(word, 0);
    let negative = false;
    if (position < word.length && (word[position] === '+' || word[position] === '-')) {
        negative = word[position] === '-';
        position++;
    }
    let value = 0n;
    while (position < word.length && isDigit(word.charCodeAt(position))) {
        value = BigInt.asIntN(64, value * 10n + BigInt(word.charCodeAt(position) - 48));
        position++;
    }
    return BigInt.asIntN(64, negative ? -value : value);
}
/** Reads a fraction the way atof reads the words taken for fractions: the blanks, a sign, digits and the point up to the first other character; nothing to read gives zero. */
export function readFloat(word) {
    const start = skipBlanks(word, 0);
    let position = start;
    if (position < word.length && (word[position] === '+' || word[position] === '-'))
        position++;
    let digits = 0;
    while (position < word.length && isDigit(word.charCodeAt(position))) {
        position++;
        digits++;
    }
    if (position < word.length && word[position] === '.') {
        position++;
        while (position < word.length && isDigit(word.charCodeAt(position))) {
            position++;
            digits++;
        }
    }
    if (digits === 0)
        return 0;
    return Number.parseFloat(word.slice(start, position));
}
function skipBlanks(word, position) {
    while (position < word.length) {
        const code = word.charCodeAt(position);
        if (code === 32 || (code >= 9 && code <= 13))
            position++;
        else
            break;
    }
    return position;
}
/** Absolute offsets of a line of the text (from one), the way the lexer splits lines. */
export function lineRange(text, line) {
    let current = 1;
    let from = 0;
    for (let i = 0; i < text.length; i++) {
        if (current === line) {
            let to = i;
            while (to < text.length && text[to] !== '\r' && text[to] !== '\n')
                to++;
            return { from, to };
        }
        const character = text[i];
        if (character === '\r' || character === '\n') {
            if (character === '\r' && text[i + 1] === '\n')
                i++;
            current++;
            from = i + 1;
        }
    }
    if (current === line)
        return { from, to: text.length };
    return { from: text.length, to: text.length };
}
