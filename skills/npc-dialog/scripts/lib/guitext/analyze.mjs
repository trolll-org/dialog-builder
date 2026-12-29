// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * Cross-checks between a window layout and the NPC script behind it:
 *  - a literal `opendialog(N)` must have a page N in the layout;
 *  - an `act=0 val=N` paragraph is only useful when the script has a branch for `menu == N`;
 *  - a page nobody opens (no `link`, no `opendialog`) is dead weight.
 */
export function analyzeDialog(layout, script) {
    const result = { layout: [], script: [] };
    const pages = new Set(layout.pages.map((page) => page.no));
    if (!script || !script.ok)
        return result;
    // opendialog(N) → page N must exist
    for (const opened of script.openedPages) {
        if (opened.page === null || pages.has(opened.page))
            continue;
        if (layout.pages.length === 0)
            continue;
        result.script.push({
            severity: 'warning',
            code: 'page-missing',
            message: `opendialog(${opened.page}): the layout has no <text no=${opened.page}> — the client shows "cannot read the dialog" and no window`,
            line: opened.line,
            from: opened.from,
            to: opened.to,
        });
    }
    // act=0 val=N → the script should handle menu == N
    if (script.hasParam && script.menuValues.length > 0) {
        const handled = new Set(script.menuValues.map((entry) => entry.value));
        for (const action of layout.actions) {
            if (action.act !== 0 || handled.has(action.val))
                continue;
            result.layout.push({
                severity: 'info',
                code: 'menu-unhandled',
                message: `act=0 val=${action.val}: the script has no branch for menu == ${action.val} (the click runs the script from the top with menu = ${action.val})`,
                from: action.from,
                to: action.to,
                line: action.line,
            });
        }
    }
    // pages nobody opens
    const dynamic = script.openedPages.some((opened) => opened.page === null);
    if (!dynamic && script.openedPages.length > 0) {
        const opened = new Set();
        for (const entry of script.openedPages)
            if (entry.page !== null)
                opened.add(entry.page);
        for (const link of layout.links)
            opened.add(link.page);
        for (const page of layout.pages) {
            if (opened.has(page.no))
                continue;
            result.layout.push({
                severity: 'info',
                code: 'page-unreachable',
                message: `page ${page.no} is opened neither by a link nor by the script`,
                from: page.node.from,
                to: page.node.from + page.node.tag.length + 1,
                line: page.node.line,
            });
        }
    }
    return result;
}
