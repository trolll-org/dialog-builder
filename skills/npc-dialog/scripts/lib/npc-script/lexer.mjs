// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * The reader of an NPC script, line by line and word by word, the way the original server reads it:
 *
 *  - a line ends at a carriage return; a line feed right after one is passed over. The original takes
 *    a bare line feed for a character of a word; this reader also ends a line there (the one
 *    deliberate difference, since editors save LF-only text);
 *  - the text ends at its end, at a NUL character and at 0x1A, which drops the line it stands in;
 *  - words are parted by spaces, tabs, commas and round brackets, so a call holds no other call;
 *  - a quote opens a string that runs to the next quote or to the end of the line. The character
 *    right after the opening quote always belongs to the string.
 */
const END_OF_TEXT = '\x1A';
export class ScriptLexer {
    text;
    position = 0;
    line = '';
    /** Absolute offset of the first kept character of the current line (leading spaces dropped). */
    lineStart = 0;
    linePosition = 0;
    /** Number of the line read last, from one; empty lines count. */
    lineNumber = 0;
    constructor(text) {
        this.text = text ?? '';
    }
    /** The line read last, without the spaces it starts with (and cut at its remark by `setLine`). */
    get currentLine() {
        return this.line;
    }
    /** Absolute offset of the start of the current (trimmed) line. */
    get currentLineFrom() {
        return this.lineStart;
    }
    /** Absolute offset right after the current (trimmed, possibly cut) line. */
    get currentLineTo() {
        return this.lineStart + this.line.length;
    }
    /** Reads the next line. False at the end of the text. */
    nextLine() {
        if (!this.hasCharacter(this.position))
            return false;
        let line = '';
        let start = this.position;
        let endsWithBreak = false;
        while (this.hasCharacter(this.position)) {
            const character = this.text[this.position];
            if (line.length === 0 && character === ' ') {
                this.position++;
                start = this.position;
                continue;
            }
            if (character === END_OF_TEXT)
                return false;
            if (character === '\r' || character === '\n') {
                endsWithBreak = true;
                break;
            }
            line += character;
            this.position++;
        }
        if (!endsWithBreak && line.length === 0)
            return false;
        if (endsWithBreak) {
            const broke = this.text[this.position];
            this.position++;
            if (broke === '\r' && this.hasCharacter(this.position) && this.text[this.position] === '\n') {
                this.position++;
            }
        }
        this.lineNumber++;
        this.lineStart = start;
        this.setLine(line);
        return true;
    }
    /** Puts another text in place of the line read last — the line cut off at its remark. */
    setLine(line) {
        this.line = line ?? '';
        this.linePosition = 0;
    }
    /** Reads the next word of the line; null when the line has no more words. */
    nextWord() {
        this.skipSeparators();
        let word = '';
        let inString = false;
        let openedAtTheEnd = false;
        let position = this.linePosition;
        const length = this.line.length;
        const from = this.lineStart + position;
        while (position < length) {
            let character = this.line[position];
            if (character === '"' && !inString) {
                inString = true;
                position++;
                if (position >= length) {
                    // The original copies the end of the line itself into the string, so a quote that
                    // ends a line still makes a word — an empty string
                    openedAtTheEnd = true;
                    position++;
                    break;
                }
                character = this.line[position];
            }
            else if (character === '"') {
                position++;
                break;
            }
            if (!inString && (character === '\t' || character === ',')) {
                position++;
                break;
            }
            if (!inString && (character === ' ' || character === '(' || character === ')')) {
                break;
            }
            word += character;
            position++;
        }
        this.linePosition = position;
        if (word.length === 0 && !openedAtTheEnd)
            return null;
        return {
            text: word,
            isString: inString,
            from,
            to: Math.min(this.lineStart + position, this.lineStart + length),
        };
    }
    skipSeparators() {
        while (this.linePosition < this.line.length && isSeparator(this.line[this.linePosition])) {
            this.linePosition++;
        }
    }
    hasCharacter(position) {
        return position < this.text.length && this.text[position] !== '\0';
    }
}
function isSeparator(character) {
    return character === '(' || character === ')' || character === ' ' || character === '\t' || character === ',';
}
