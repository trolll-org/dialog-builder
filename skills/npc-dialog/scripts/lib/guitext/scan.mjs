// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * Structural scan of a GUIText document, the markup of NPC windows in R2 Online
 * (`<GUIText ver=2><text no=N><p color=AARRGGBB act=0 val=13>…</p></text></GUIText>`).
 *
 * The diagnostics follow what the game client does:
 *  - the root must carry a non-zero `ver`, or the client shows the text as is, tags included;
 *  - `ver=2`: pages are the children of the root with a `no`; the first of two equal numbers wins;
 *  - any other `ver`: the paragraphs lie directly in the root (page 0);
 *  - inside a page only `<p>` shows text; any other tag reserves its `width` and draws nothing;
 *  - `act`/`val` go to the server on a click and close the window; `link=N` turns the page locally.
 *
 * The scanner is tolerant, as the client is: a mistake gives a tree and a diagnostic, not a failure.
 */
/** The entities the client's tag parser knows; anything else stays literal. */
export const GUITEXT_ENTITIES = ['amp', 'lt', 'gt', 'quot', 'apos', 'sp', 'nl'];
const VOID_TAGS = new Set(['input', 'br']);
const COLOR_RE = /^(?:[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8}|0[xX][0-9A-Fa-f]{8})$/;
/**
 * Whether a text chunk is only formatting: whitespace, the literal `\r`/`\n` escapes LangPack
 * rows carry between tags, and the R2 entities `&nl;`/`&sp;`. Such text outside `<p>` is common in
 * the original data and harmless — only real words outside a paragraph are worth a word.
 */
export function isBlankMarkup(text) {
    return text.replace(/\\[rn]|&nl;?|&sp;?|\s/g, '').length === 0;
}
export function scanGuiText(text) {
    return new Scanner(text ?? '').scan();
}
class Scanner {
    text;
    diagnostics = [];
    lineStarts = [0];
    constructor(text) {
        this.text = text;
        for (let i = 0; i < text.length; i++) {
            if (text[i] === '\n')
                this.lineStarts.push(i + 1);
        }
    }
    scan() {
        const roots = this.parse();
        const root = roots.find((node) => node.tag !== '!--') ?? null;
        const doc = { root, ver: null, pages: [], links: [], actions: [], diagnostics: this.diagnostics };
        if (!root) {
            if (this.text.trim().length > 0)
                this.error('no-root', 'no root element: the client parses markup only when the text starts with <', 0, this.text.length);
            return doc;
        }
        if (!/^\s*</.test(this.text) || this.text.trimStart() !== this.text) {
            this.warn('leading-text', 'the client parses markup only when the text starts right with <', 0, Math.max(1, this.text.search(/\S/)));
        }
        for (const extra of roots) {
            if (extra !== root && extra.tag !== '!--')
                this.warn('after-root', `<${extra.tag}> after the root element is ignored`, extra.from, extra.to);
        }
        const verAttr = root.attrList.find((a) => a.name === 'ver');
        doc.ver = verAttr ? atoi(verAttr.value) : null;
        if (doc.ver === null || doc.ver === 0) {
            this.error('no-ver', 'the root has no ver: the client shows this text as is, tags included (use <GUIText ver=2>)', root.from, Math.min(root.to, root.from + root.tag.length + 1 + (verAttr ? 0 : 0) + 1));
            return doc;
        }
        if (doc.ver === 2)
            this.collectPages(doc, root);
        else {
            if (doc.ver !== 1)
                this.warn('ver-other', `ver=${doc.ver} is treated like ver=1: paragraphs directly in the root`, verAttr.from, verAttr.to);
            doc.pages.push({ no: 0, node: root, paragraphs: this.collectParagraphs(root, 0) });
        }
        this.collectClicks(doc);
        this.checkLinks(doc);
        this.diagnostics.sort((a, b) => a.from - b.from);
        return doc;
    }
    collectPages(doc, root) {
        let number = -1;
        const seen = new Set();
        if (!isBlankMarkup(root.text))
            this.info('text-in-root', 'text directly in the root is never shown', root.from, root.from + root.tag.length + 1);
        for (const child of root.children) {
            if (child.tag === '!--')
                continue;
            const noAttr = child.attrList.find((a) => a.name === 'no');
            if (!noAttr) {
                if (child.tag === 'p') {
                    this.warn('paragraph-outside-page', 'a paragraph outside <text no=…> is never shown with ver=2 (it is not a page)', child.from, child.to);
                }
                else if (number < 0) {
                    this.warn('page-no-missing', `<${child.tag}> without no before the first numbered page is never shown`, child.from, child.from + child.tag.length + 1);
                }
                else {
                    this.warn('page-no-missing', `<${child.tag}> without no repeats page ${number} and is never shown`, child.from, child.from + child.tag.length + 1);
                }
                continue;
            }
            number = atoi(noAttr.value);
            if (!/^\s*[+-]?\d+\s*$/.test(noAttr.value)) {
                this.warn('page-no-not-number', `no=${noAttr.value} reads as ${number} (atoi)`, noAttr.from, noAttr.to);
            }
            if (number < 0) {
                this.warn('page-negative', `page ${number}: negative page numbers cannot be opened`, noAttr.from, noAttr.to);
                continue;
            }
            if (seen.has(number)) {
                this.warn('page-duplicate', `page ${number} is defined twice: the client shows only the first`, noAttr.from, noAttr.to);
                continue;
            }
            seen.add(number);
            doc.pages.push({ no: number, node: child, paragraphs: this.collectParagraphs(child, number) });
        }
        if (doc.pages.length === 0)
            this.warn('no-pages', 'ver=2 but no <text no=…> pages: nothing can be shown', root.from, root.from + root.tag.length + 1);
    }
    collectParagraphs(page, no) {
        const paragraphs = [];
        if (!isBlankMarkup(page.text)) {
            this.warn('text-outside-p', `page ${no}: text outside <p> is not shown by the client`, page.from, page.from + page.tag.length + 1);
        }
        for (const child of page.children) {
            if (child.tag === '!--')
                continue;
            if (child.tag === 'p') {
                paragraphs.push(child);
                this.checkParagraph(child, no);
            }
            else if (child.tag === 'm') {
                if (!child.attrs['width'])
                    this.info('object-no-width', `page ${no}: <m> without width reserves no space`, child.from, child.to);
                if (!isBlankMarkup(child.text))
                    this.info('object-text', `page ${no}: text inside <${child.tag}> is not shown`, child.from, child.to);
            }
            else if (child.tag === 'input') {
                if (!child.attrs['maxlen'])
                    this.info('input-no-maxlen', `page ${no}: <input> without maxlen`, child.from, child.to);
            }
            else if (child.tag === 'text') {
                this.warn('page-in-page', `page ${no}: <text> inside a page is an inline object, not a page`, child.from, child.from + child.tag.length + 1);
            }
            else {
                this.warn('unknown-tag', `page ${no}: <${child.tag}> is not a paragraph: the client reserves its width and draws nothing`, child.from, child.from + child.tag.length + 1);
            }
        }
        if (paragraphs.length === 0)
            this.info('empty-page', `page ${no} has no paragraphs`, page.from, page.from + page.tag.length + 1);
        return paragraphs;
    }
    checkParagraph(p, no) {
        for (const child of p.children) {
            if (child.tag === '!--')
                continue;
            this.warn('tag-in-p', `page ${no}: <${child.tag}> inside <p> is not rendered by the client`, child.from, child.to);
        }
        const color = p.attrList.find((a) => a.name === 'color');
        if (color && !COLOR_RE.test(color.value.trim())) {
            this.warn('color-invalid', `color=${color.value} is not AARRGGBB (or RRGGBB): the client reads it with strtoul and gets a wrong color`, color.from, color.to);
        }
        const act = p.attrList.find((a) => a.name === 'act');
        const val = p.attrList.find((a) => a.name === 'val');
        const link = p.attrList.find((a) => a.name === 'link');
        if (val && !act)
            this.info('val-without-act', 'val without act is not a link: the client reads val only together with act', val.from, val.to);
        if (act && !val)
            this.info('act-without-val', 'act without val sends menu value 0 (the same as clicking the NPC)', act.from, act.to);
        if (act && link)
            this.info('act-and-link', 'act and link together: the click sends act to the server; the preview follows the script when there is one, else the link', link.from, link.to);
        for (const name of ['storyboard', 'url', 'bookno', 'webboard']) {
            const attr = p.attrList.find((a) => a.name === name);
            if (attr)
                this.info('not-previewed', `${attr.name} is not modelled by the preview`, attr.from, attr.to);
        }
        if ((act || link) && /\*[0-9]/.test(p.text)) {
            const star = p.text.search(/\*[0-9]/);
            const textStart = this.textStart(p);
            this.info('star-in-link', 'the text after *N is a separate paragraph in the client and is not clickable', textStart + star, textStart + star + 2);
        }
        for (const match of p.text.matchAll(/&([A-Za-z]+);?/g)) {
            const entity = match[1].toLowerCase();
            if (!GUITEXT_ENTITIES.includes(entity)) {
                const start = this.textStart(p) + match.index;
                this.info('unknown-entity', `&${match[1]}; is not an entity the client knows: it stays as written`, start, start + match[0].length);
            }
        }
        if (/%[12]/.test(p.text)) {
            const start = this.textStart(p) + p.text.search(/%[12]/);
            this.info('placeholder', '%1/%2 are filled by the values of opendialog(page, val1, val2)', start, start + 2);
        }
        // The client keeps every space and turns a tab into one space; the original data never
        // indents inside a paragraph, so indentation here is almost always an editing artefact
        const tab = p.text.indexOf('\t');
        if (tab >= 0) {
            const start = this.textStart(p) + tab;
            this.warn('tab-in-text', 'a tab inside <p> is shown as a space by the client; break lines with &nl; and keep the text flush', start, start + 1);
        }
        else {
            const indent = /(?:^|\n)[ ]+\S/.exec(p.text);
            if (indent) {
                const start = this.textStart(p) + indent.index + (indent[0].startsWith('\n') ? 1 : 0);
                const spaces = indent[0].replace(/^\n/, '').length - 1;
                this.info('indent-in-text', `${spaces} leading space(s) on a line of the paragraph: the client shows them`, start, start + spaces);
            }
        }
    }
    collectClicks(doc) {
        for (const page of doc.pages) {
            for (const p of page.paragraphs) {
                const act = p.attrList.find((a) => a.name === 'act');
                const val = p.attrList.find((a) => a.name === 'val');
                const link = p.attrList.find((a) => a.name === 'link');
                if (act) {
                    doc.actions.push({
                        act: atoi(act.value),
                        val: val ? atoi(val.value) : 0,
                        from: act.from,
                        to: val ? Math.max(val.to, act.to) : act.to,
                        line: this.lineOf(act.from),
                        onPage: page.no,
                        label: p.text.replace(/&nl;?|&sp;?/g, ' ').trim().slice(0, 60),
                    });
                }
                else if (link) {
                    doc.links.push({ page: atoi(link.value), from: link.from, to: link.to, line: this.lineOf(link.from), onPage: page.no });
                }
            }
        }
    }
    checkLinks(doc) {
        const numbers = new Set(doc.pages.map((page) => page.no));
        for (const link of doc.links) {
            if (!numbers.has(link.page)) {
                this.warn('link-missing-page', `link=${link.page}: there is no <text no=${link.page}> — the client shows an empty window`, link.from, link.to);
            }
        }
    }
    // --- the tag parser ------------------------------------------------------
    parse() {
        const text = this.text;
        const roots = [];
        const stack = [];
        let i = 0;
        const appendText = (chunk) => {
            const top = stack[stack.length - 1];
            if (top)
                top.node.text += chunk;
        };
        while (i < text.length) {
            const lt = text.indexOf('<', i);
            if (lt < 0) {
                appendText(text.slice(i));
                break;
            }
            if (lt > i)
                appendText(text.slice(i, lt));
            if (text.startsWith('<!--', lt)) {
                const end = text.indexOf('-->', lt + 4);
                const to = end < 0 ? text.length : end + 3;
                const node = this.node('!--', lt, to);
                this.attach(stack, roots, node);
                i = to;
                continue;
            }
            const gt = this.findTagEnd(lt);
            if (gt < 0) {
                this.warn('unclosed-angle', 'a < without > : the rest of the text is taken as a tag', lt, text.length);
                break;
            }
            const inner = text.slice(lt + 1, gt);
            if (inner.startsWith('/')) {
                const name = inner.slice(1).trim().toLowerCase();
                this.close(stack, roots, name, lt, gt + 1);
                i = gt + 1;
                continue;
            }
            const selfClosing = inner.endsWith('/');
            const node = this.parseOpenTag(inner, lt, gt + 1);
            if (node.tag.length === 0) {
                this.warn('empty-tag', 'a tag without a name', lt, gt + 1);
                i = gt + 1;
                continue;
            }
            // A second <p> while one is open nests, as it does in the client's TinyXML: the inner
            // paragraph is a tag inside <p> and is not rendered (see checkParagraph), the text after
            // it still belongs to the outer paragraph. Almost always the author forgot </p>
            if (node.tag === 'p') {
                const top = stack[stack.length - 1];
                if (top && top.node.tag === 'p') {
                    this.warn('unclosed-p', '<p> opened while the previous <p> is not closed: the client shows only the text of the outer paragraph', top.node.from, top.node.from + 2);
                }
            }
            this.attach(stack, roots, node);
            if (selfClosing || VOID_TAGS.has(node.tag)) {
                node.closed = selfClosing;
                node.to = gt + 1;
            }
            else {
                stack.push({ node });
            }
            i = gt + 1;
        }
        while (stack.length > 0) {
            const open = stack[stack.length - 1];
            if (open.node.tag !== 'm' && open.node.tag !== 'input') {
                this.warn('unclosed-tag', `<${open.node.tag}> is not closed`, open.node.from, open.node.from + open.node.tag.length + 1);
            }
            this.finish(stack, roots, open, text.length);
        }
        return roots;
    }
    findTagEnd(lt) {
        const text = this.text;
        let quote = null;
        for (let i = lt + 1; i < text.length; i++) {
            const ch = text[i];
            if (quote) {
                if (ch === quote)
                    quote = null;
                continue;
            }
            if (ch === '"' || ch === "'") {
                quote = ch;
                continue;
            }
            if (ch === '>')
                return i;
            // a new tag starts before this one ended: TinyXML fails here; we recover at the next <
            if (ch === '<')
                return -1 - i;
        }
        return -1;
    }
    parseOpenTag(inner, from, to) {
        let s = inner.endsWith('/') ? inner.slice(0, -1) : inner;
        const nameMatch = /^\s*([^\s/>]+)/.exec(s);
        const tag = nameMatch ? nameMatch[1].toLowerCase() : '';
        const node = this.node(tag, from, to);
        let pos = nameMatch ? nameMatch[0].length : 0;
        const base = from + 1;
        const attrRe = /\s*([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]*)))?/g;
        attrRe.lastIndex = pos;
        let m;
        while ((m = attrRe.exec(s)) && m[0].length > 0) {
            const name = m[1].toLowerCase();
            const value = m[2] ?? m[3] ?? m[4] ?? '';
            const attr = { name, value, from: base + m.index + (m[0].length - m[0].trimStart().length), to: base + m.index + m[0].length };
            node.attrList.push(attr);
            if (!(name in node.attrs))
                node.attrs[name] = value;
            else
                this.warn('attr-duplicate', `${name} is given twice; the first value counts`, attr.from, attr.to);
            if (m[2] === undefined && m[3] === undefined && m[4] === undefined) {
                this.info('attr-no-value', `${name} without a value`, attr.from, attr.to);
            }
            pos = attrRe.lastIndex;
            if (pos >= s.length)
                break;
        }
        return node;
    }
    close(stack, roots, name, from, to) {
        const index = stack.map((open) => open.node.tag).lastIndexOf(name);
        if (index < 0) {
            // `<input …></input>` is how the data writes it; the opening tag closed itself already
            if (!VOID_TAGS.has(name))
                this.warn('unmatched-close', `</${name}> closes nothing that is open`, from, to);
            return;
        }
        while (stack.length - 1 > index) {
            const open = stack[stack.length - 1];
            if (open.node.tag !== 'm' && open.node.tag !== 'input') {
                this.warn('unclosed-tag', `<${open.node.tag}> is closed by </${name}>`, open.node.from, open.node.from + open.node.tag.length + 1);
            }
            this.finish(stack, roots, open, from);
        }
        const open = stack.pop();
        open.node.closed = true;
        open.node.innerTo = from;
        open.node.to = to;
    }
    finish(stack, _roots, open, at) {
        const index = stack.indexOf(open);
        if (index >= 0)
            stack.splice(index, 1);
        open.node.innerTo = Math.max(open.node.innerFrom, at);
        open.node.to = Math.max(open.node.to, at);
    }
    attach(stack, roots, node) {
        const top = stack[stack.length - 1];
        if (top)
            top.node.children.push(node);
        else
            roots.push(node);
    }
    node(tag, from, to) {
        return { tag, attrs: {}, attrList: [], text: '', children: [], from, to, innerFrom: to, innerTo: to, line: this.lineOf(from), closed: false };
    }
    /** Where the direct text of a paragraph starts: right after its opening tag. */
    textStart(p) {
        const gt = this.text.indexOf('>', p.from);
        return gt < 0 ? p.from : gt + 1;
    }
    lineOf(offset) {
        let low = 0;
        let high = this.lineStarts.length - 1;
        while (low < high) {
            const mid = (low + high + 1) >> 1;
            if (this.lineStarts[mid] <= offset)
                low = mid;
            else
                high = mid - 1;
        }
        return low + 1;
    }
    error(code, message, from, to) {
        this.push('error', code, message, from, to);
    }
    warn(code, message, from, to) {
        this.push('warning', code, message, from, to);
    }
    info(code, message, from, to) {
        this.push('info', code, message, from, to);
    }
    push(severity, code, message, from, to) {
        this.diagnostics.push({ severity, code, message, from, to: Math.max(to, from + 1), line: this.lineOf(from) });
    }
}
/** atoi: blanks, a sign, digits; nothing readable gives 0; clamped to 32 bits. */
export function atoi(value) {
    const m = /^[ \t\n\v\f\r]*([+-]?\d+)/.exec(value);
    if (!m)
        return 0;
    const n = Number(BigInt.asIntN(32, BigInt(m[1])));
    return n;
}
