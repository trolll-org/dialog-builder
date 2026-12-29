// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * A page to look at the windows before they reach the game: one HTML file, no scripts, no network
 * (its own content policy forbids both).
 */
import { renderGuiText } from './lib/guitext/index.mjs'

const STYLE = `
  body { margin: 0; padding: 24px; background: #17191d; color: #c9ccd3; font: 14px/1.45 Tahoma, Verdana, sans-serif }
  h1 { font-size: 18px; font-weight: 600; margin: 0 0 4px } .note { color: #8d929c; margin: 0 0 20px }
  main { display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start }
  section { width: 320px } h2 { font-size: 13px; font-weight: 600; margin: 0 0 6px; color: #8d929c }
  section:target .gt-page { outline: 2px solid #d9b45b }
  .gt-page { min-height: 220px; max-height: 520px; overflow: auto; padding: 14px; background: #0b0c0e; border: 1px solid #4a4335; color: #fff }
  .gt-page p { margin: 0; display: inline; white-space: break-spaces; word-break: break-all } .gt-page a { color: inherit; text-decoration: none }
  .gt-page a:hover { text-decoration: underline } .gt-page small { color: #6d727c; font-size: 11px }
  .gt-item { border: 1px dashed #6d727c }`

const escape = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function previewHtml(title, layout) {
  const { pages, warnings } = renderGuiText(layout)
  const sections = [...pages].sort((a, b) => a[0] - b[0]).map(([pageNumber, html]) => {
    // Every button says where it leads; only page links can be followed here
    const linked = html.replace(/<a href="\/#\/(act|link)\/(-?\d+)"([^>]*)>(.*?)((?:<br>)*)<\/a>/g, (_all, kind, number, rest, label, breaks) => {
      if (kind === 'link') return `<a href="#page-${number}">${label}</a> <small>→ page ${number}</small>${breaks}`
      const value = /data-val="(-?\d+)"/.exec(rest)[1]
      return `<a>${label}</a> <small>${number === '0' ? `menu ${value}` : `act ${number}, list ${value}`}</small>${breaks}`
    })
    return `<section id="page-${pageNumber}"><h2>Page ${pageNumber}</h2>${linked}</section>`
  })
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escape(title)}</title><style>${STYLE}</style></head>
<body><h1>${escape(title)}</h1><p class="note">An approximate view: fonts and line widths differ in the game, which breaks a long line at any letter, as here. Gray notes are not part of the text.</p>
<main>
${sections.join('\n')}
</main></body></html>
`
  return { html, pages: pages.size, warnings }
}
