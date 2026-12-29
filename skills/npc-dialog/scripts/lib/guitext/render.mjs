// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * HTML preview of a GUIText document, following the rules of the client window:
 *  - `*0`…`*9` expand to `</p><p color=…>` before parsing, so the text after a star in a button is a
 *    paragraph of its own and is not clickable;
 *  - only `<p>` shows text; any other child of a page reserves its `width` and draws nothing;
 *  - `&nl;` breaks the line, `&sp;` is a space, a tab is a space.
 *
 * Everything that comes from the source is escaped.
 */
import { scanGuiText, atoi } from './scan.mjs';
/** The `<textcolor id=0..9>` table of the client's gui.txt, substituted for `*N` as AARRGGBB. */
export const STAR_COLORS = {
    '0': 'FF000000',
    '1': 'FFFF3366',
    '2': 'FF00FF00',
    '3': 'FFFF9933',
    '4': 'FFFFFF00',
    '5': 'FF00FFFF',
    '6': 'FFFF99FF',
    '7': 'FF888888',
    '8': 'FFFFCC66',
    '9': 'FFFFFFFF',
};
/** `<m value=…>` in dialogs is `10000000 + item id`. */
export const ITEM_VALUE_BASE = 10_000_000;
const DEFAULT_ITEM_SIZE = 36;
const MAX_WARNINGS = 50;
const COLOR_RE = /^(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}|0[xX][0-9A-Fa-f]{8})$/;
/** A marker the source cannot contain, standing for a line break until the HTML is written. */
const BREAK = '\u0001';
export function expandStarColors(source) {
    return source.replace(/\*([0-9])/g, (_match, digit) => `</p><p color=${STAR_COLORS[digit]}>`);
}
/** `color=` of a paragraph → CSS `#RRGGBB`; null when the value is no colour. */
export function parseColor(value) {
    if (value === undefined || value === null)
        return null;
    const trimmed = value.trim();
    if (!COLOR_RE.test(trimmed))
        return null;
    return '#' + trimmed.slice(-6).toUpperCase();
}
export function renderGuiText(xml) {
    return new Renderer().render(xml ?? '');
}
class Renderer {
    warnings = [];
    dropped = 0;
    source = '';
    render(xml) {
        const result = this.renderDocument(xml);
        if (this.dropped > 0)
            this.warnings.push(`${this.dropped} more warnings omitted`);
        return { ver: result.ver, pages: result.pages, warnings: this.warnings };
    }
    warn(message) {
        if (this.warnings.includes(message))
            return;
        if (this.warnings.length >= MAX_WARNINGS) {
            this.dropped++;
            return;
        }
        this.warnings.push(message);
    }
    renderDocument(xml) {
        const pages = new Map();
        if (xml.trim().length === 0) {
            this.warn('document is empty');
            return { ver: 0, pages };
        }
        this.source = prepareSource(xml);
        const doc = scanGuiText(this.source);
        const root = doc.root;
        if (!root) {
            this.warn('no root element');
            return { ver: 0, pages };
        }
        if (!xml.startsWith('<')) {
            this.warn("text before the root element: the client parses markup only when the text starts with '<'");
        }
        const ver = atoi(root.attrs['ver'] ?? '');
        if (ver === 0) {
            this.warn('root has no ver: the client shows this text as is, tags included');
            return { ver, pages };
        }
        if (ver === 2)
            return { ver, pages: this.renderPages(root) };
        if (ver !== 1)
            this.warn(`ver=${ver} is treated as ver=1`);
        pages.set(0, this.renderPage(root, 0));
        return { ver, pages };
    }
    renderPages(root) {
        const pages = new Map();
        let number = -1;
        if (!isBlank(this.directText(root)))
            this.warn('text between pages is ignored');
        for (const child of root.children) {
            if (child.tag === '!--')
                continue;
            const no = child.attrs['no'];
            if (no === undefined) {
                if (number < 0)
                    this.warn(`<${child.tag}> without no before the first numbered page is never shown`);
                else
                    this.warn(`<${child.tag}> without no repeats page ${number} and is never shown`);
                continue;
            }
            number = atoi(no);
            if (number < 0) {
                this.warn(`page ${number}: negative page numbers are not supported`);
                continue;
            }
            if (pages.has(number)) {
                this.warn(`page ${number} is defined more than once: the client shows only the first`);
                continue;
            }
            pages.set(number, this.renderPage(child, number));
        }
        return pages;
    }
    renderPage(node, no) {
        const parts = [];
        for (const child of node.children) {
            if (child.tag === '!--')
                continue;
            if (child.tag === 'p')
                parts.push(this.paragraph(child, no));
            else if (child.tag === 'm')
                parts.push(this.item(child));
            else if (child.tag === 'input')
                parts.push(this.input(child));
            else
                parts.push(this.object(child, no));
        }
        if (!isBlank(this.directText(node)))
            this.warn(`page ${no}: text outside <p> is not shown by the client`);
        return '<div class="gt-page">' + parts.join('') + '</div>';
    }
    paragraph(p, no) {
        // The client keeps rewriting the text of a node while it is all blanks: the first non-blank
        // chunk between child tags is what stays
        let text = '';
        for (const chunk of this.textChunks(p)) {
            if (isBlank(text))
                text = chunk;
        }
        for (const child of p.children) {
            if (child.tag !== '!--')
                this.warn(`page ${no}: <${child.tag}> inside <p> is not rendered by the client`);
        }
        if (text.length === 0)
            return '';
        let style = '';
        const color = p.attrs['color'];
        if (color !== undefined) {
            const css = parseColor(color);
            if (css === null)
                this.warn(`page ${no}: invalid color '${color.slice(0, 32)}' ignored`);
            else
                style = ` style="color: ${css}"`;
        }
        let inner = textToHtml(text);
        const anchor = this.anchor(p, no);
        if (anchor)
            inner = `${anchor}${inner}</a>`;
        return `<p${style}>${inner}</p>`;
    }
    /**
     * The opening `<a>` of an action or a link paragraph; null for plain text. `act` wins over
     * `link` (the click closes the window and goes to the server); values are read with atoi, as
     * the client reads them, so only numbers reach the markup.
     */
    anchor(p, no) {
        const act = p.attrs['act'];
        const val = p.attrs['val'];
        const link = p.attrs['link'];
        const linkAttr = link !== undefined ? ` data-link="${atoi(link)}"` : '';
        if (act !== undefined) {
            return `<a href="/#/act/${atoi(act)}" data-act="${atoi(act)}" data-val="${val !== undefined ? atoi(val) : 0}"${linkAttr}>`;
        }
        if (val !== undefined)
            this.warn(`page ${no}: val without act is not a link`);
        if (link !== undefined)
            return `<a href="/#/link/${atoi(link)}"${linkAttr}>`;
        return null;
    }
    item(tag) {
        const width = size(tag.attrs['width'], DEFAULT_ITEM_SIZE);
        const height = size(tag.attrs['height'], DEFAULT_ITEM_SIZE);
        const value = atoi(tag.attrs['value'] ?? '');
        const title = value >= ITEM_VALUE_BASE ? `Item ${value - ITEM_VALUE_BASE}` : `Object ${value}`;
        return `<span class="gt-object gt-item" style="display:inline-block;width:${width}px;height:${height}px" title="${escapeAttr(title)}" data-item="${value}"></span>`;
    }
    input(tag) {
        const attrs = ['class="gt-input"', 'type="text"'];
        const maxlen = tag.attrs['maxlen'];
        if (maxlen !== undefined)
            attrs.push(`maxlength="${Math.max(0, atoi(maxlen))}"`);
        const style = sizeStyle(tag);
        if (style)
            attrs.push(`style="${style}"`);
        return `<input ${attrs.join(' ')}>`;
    }
    /** An unknown tag: the client reserves its width and draws nothing. */
    object(tag, no) {
        this.warn(`page ${no}: <${tag.tag}> is not a paragraph: the client reserves its width and draws nothing`);
        const width = size(tag.attrs['width'], 0);
        if (width === 0)
            return '';
        return `<span class="gt-object" style="display:inline-block;width:${width}px"></span>`;
    }
    /** The text chunks directly inside a node, between its child tags, in order. */
    textChunks(node) {
        const chunks = [];
        let position = node.innerFrom;
        for (const child of node.children) {
            chunks.push(this.source.slice(position, child.from));
            position = child.to;
        }
        chunks.push(this.source.slice(position, Math.max(position, node.innerTo)));
        return chunks;
    }
    directText(node) {
        return this.textChunks(node).join('');
    }
}
/**
 * The source as the client prepares it before the tags are read: stars expanded, tabs turned
 * into spaces, the R2 entities and the LangPack `\r`/`\n` escapes resolved (a break marker that
 * cannot be confused with a real CR, so that `&nl;` + a source line break stays two breaks).
 */
function prepareSource(xml) {
    let source = expandStarColors(xml);
    source = source.split(BREAK).join('�');
    source = source.replace(/\t/g, ' ');
    source = source.replace(/&nl;?/g, BREAK).replace(/&sp;?/g, ' ');
    // The escaped `\r` of a LangPack row is a line break; the escaped `\n` beside it is dropped
    // by the client
    source = source.replace(/\\r/g, BREAK).replace(/\\n/g, '');
    return source;
}
/** Paragraph text → escaped HTML with `<br>` on every kind of line break. */
function textToHtml(text) {
    const normalised = text.replace(/\r\n|\r/g, '\n').split(BREAK).join('\n');
    return normalised
        .split('\n')
        .map((line) => escapeHtml(decodeEntities(line)))
        .join('<br>');
}
/** The entities the client's tag parser knows (`&sp;`/`&nl;` are resolved earlier); anything else stays literal. */
function decodeEntities(text) {
    return text.replace(/&(amp|lt|gt|quot|apos);/g, (_m, name) => {
        switch (name) {
            case 'amp':
                return '&';
            case 'lt':
                return '<';
            case 'gt':
                return '>';
            case 'quot':
                return '"';
            default:
                return "'";
        }
    });
}
/** Text content: quotes may stay as they are. */
function escapeHtml(value) {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
/** Attribute values: quotes must not end the attribute. */
function escapeAttr(value) {
    return escapeHtml(value).replace(/"/g, '&quot;');
}
function isBlank(text) {
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n' && ch !== BREAK)
            return false;
    }
    return true;
}
function size(value, fallback) {
    return value === undefined ? fallback : Math.max(0, atoi(value));
}
function sizeStyle(tag) {
    const parts = [];
    for (const name of ['width', 'height']) {
        const value = tag.attrs[name];
        if (value !== undefined)
            parts.push(`${name}:${Math.max(0, atoi(value))}px`);
    }
    return parts.join(';');
}
