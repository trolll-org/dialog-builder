// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * GUIText, the markup of NPC windows: structural scan, checks against the script, HTML preview.
 */
export { scanGuiText, atoi, isBlankMarkup, GUITEXT_ENTITIES, } from './scan.mjs';
export { analyzeDialog } from './analyze.mjs';
export { renderGuiText, expandStarColors, parseColor, STAR_COLORS, ITEM_VALUE_BASE } from './render.mjs';
