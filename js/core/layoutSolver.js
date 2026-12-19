/**
 * layoutSolver.js
 * Deterministic Sequential Invariant-Slot Layout Solver for ISO B4 Landscape (250 x 353 mm -> 353mm wide x 250mm high)
 * calibrated for 1-Page Edge-to-Edge Printing at `No Scaling (100%)`, `Margins = 0`, `Center Horizontally & Vertically`:
 *
 * Spatial Layout Rules:
 * 1. Sequential Left-to-Right 1..10 Grid (`MAX_COLS_PER_ROW = 5`, `MAX_CELLS_PER_PAGE = 10`):
 *    - `1..5` slots: 1 single horizontal row (`numRows = 1`), maximized photo height + compact tight-fitted TextBoxes
 *      (4 photos stay in 1 crisp horizontal row `1 -> 2 -> 3 -> 4` instead of tiny 2x2 boxes with bloated TextBoxes!).
 *    - `6..10` slots: 2 rows x 5 fixed columns — Row 1 holds slots `1..5` left-to-right; Row 2 holds slots `6..10`
 *      strictly left-to-right starting from Column 1 (`col 0`).
 * 2. Photo Slot Invariance:
 *    - Grouping (`nhóm lvl`) or splitting Steps NEVER resizes or deforms any photo (`0%` delta) — it ONLY spans the
 *      `Floating TextBox` beneath the grouped slots!
 * 3. `OK/NG` Pure Photo Slot (`w = slotW, h = imgH`, up to 4 mini-photos per slot, zero standalone TextBox):
 *    - Standalone `OK/NG` photos consolidate into a pure photo slot (`h = imgH`) with NO TextBox underneath.
 *    - When `OK/NG` is dragged/grouped into a main Step (`step` has both `mainSubs` and `okNgSubs`), its 4-up `OK/NG`
 *      photo slot sits immediately next to that Step's main photo(s), and the main Step's `Floating TextBox` stretches
 *      underneath BOTH the main photo(s) AND the `OK/NG` photo slot!
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';
import { isOkNgRole } from './schema.js';
import { resolveActiveLangOrder } from './labelRegistry.js';

export const MAX_CELLS_PER_PAGE = 10;
export const MAX_COLS_PER_ROW = 5;
export const MAX_OK_NG_PER_CELL = 4;

// Calibrated Single-Page ISO B4 (353 x 250 mm = 1000.6pt x 708.7pt) Physical Constants for 100% No-Scaling Edge-to-Edge Print:
// 19 cols * 50.25pt (67px @ 96DPI, width="9.5703125") = 954.75pt (336.8mm wide -> ~8mm from paper edge, >95% fill!)
// Rows 1..2 (35pt) + Rows 3..6 (60pt) + Body Rows 7..54 (561.6pt) + Row 55 (18pt) = 674.6pt (238.0mm tall -> ~6mm from paper edge!)
// Aspect: 336.8 / 238.0 = 1.415 ~ 353 / 250, guaranteed 1 single edge-to-edge centered B4 page at No Scaling & Margins=0!
export const EXCEL_COL_WIDTH_CHARS = 9.5703125;
export const EXCEL_COL_WIDTH_PT = 50.25;
export const EXCEL_WS_WIDTH_PT = 19 * EXCEL_COL_WIDTH_PT;
export const EXCEL_TBL_ROW_HT_PT = 14.4;
export const EXCEL_BODY_BUDGET_PT = 561.6;
export const EXCEL_WS_ROW_HT_PT = 11.7;

export const PAGE_PRESETS = {
  ISO_B4_LANDSCAPE: {
    id: 'ISO_B4_LANDSCAPE',
    label: 'ISO B4 Ngang (353 × 250 mm)',
    widthMm: 353,
    heightMm: 250,
    aspect: 353 / 250
  },
  B4_LANDSCAPE: {
    id: 'B4_LANDSCAPE',
    label: 'ISO B4 Ngang (353 × 250 mm)',
    widthMm: 353,
    heightMm: 250,
    aspect: 353 / 250
  }
};

const CJK_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const UPPER_LATIN_RE = /[A-Z]/;
const NARROW_CHAR_RE = /[.,;:!|iIl1()[\]\s'-]/;

/**
 * Estimate physical text width in points for Times New Roman at `fontSizePt`.
 */
export function estimateTimesNewRomanLineWidthPt(text = '', fontSizePt = 11) {
  let widthEm = 0;
  let hasLatin = false;
  for (const ch of String(text || '')) {
    if (CJK_CHAR_RE.test(ch)) {
      widthEm += 1.02;
    } else {
      hasLatin = true;
      if (NARROW_CHAR_RE.test(ch)) widthEm += 0.31;
      else if (UPPER_LATIN_RE.test(ch)) widthEm += 0.64;
      else widthEm += 0.52;
    }
  }
  const wrapSafety = hasLatin ? 1.07 : 1.02;
  return widthEm * fontSizePt * wrapSafety;
}

/**
 * Measure total wrapped line count and required vertical height (in points) for `lines` inside `innerWidthPt`.
 */
export function measureWrappedTextHeightPt(lines = [], innerWidthPt = 240, fontSizePt = 11) {
  const safeW = Math.max(44, innerWidthPt);
  const activeLines = lines && lines.length > 0 ? lines : [{ text: '' }];
  let totalVisualLines = 0;

  for (const ln of activeLines) {
    const raw = String(ln?.text || '');
    const segments = raw.split('\n');
    for (const seg of segments) {
      if (!seg.trim()) {
        totalVisualLines += 1;
      } else {
        const wPt = estimateTimesNewRomanLineWidthPt(seg, fontSizePt);
        totalVisualLines += Math.max(1, Math.ceil(wPt / safeW));
      }
    }
  }

  const lineHeightPt = fontSizePt * 1.29;
  const paraGapPt = Math.max(0, activeLines.length - 1) * 1.4;
  return {
    totalVisualLines,
    neededInnerHeightPt: totalVisualLines * lineHeightPt + paraGapPt
  };
}

/**
 * Anti-overflow TextBox fit (`FitShapeTextToBox` equivalent):
 * Tries 11pt with normal margins first; if needed, tightens margins and smoothly steps font down
 * by 0.5pt increments down to 7.5pt so text never clips or overflows inside its Floating TextBox.
 */
export function solveTextBoxFit(lines, boxWidthPt, boxHeightPt, baseFontPt = 11, minFontPt = 7.5) {
  if (!lines || lines.length === 0) {
    return { fontSizePt: baseFontPt, tightMargins: false, wrappedLines: 0, overflowed: false };
  }

  const normalLR = 4.5;
  const normalTB = 2.8;
  const tightLR = 2.4;
  const tightTB = 1.5;

  const availNormalH = Math.max(10, boxHeightPt - normalTB * 2);
  const mNormal = measureWrappedTextHeightPt(lines, boxWidthPt - normalLR * 2, baseFontPt);
  if (mNormal.neededInnerHeightPt <= availNormalH + 0.5) {
    return {
      fontSizePt: baseFontPt,
      tightMargins: false,
      wrappedLines: mNormal.totalVisualLines,
      overflowed: false
    };
  }

  const availTightH = Math.max(10, boxHeightPt - tightTB * 2);
  const innerTightW = Math.max(40, boxWidthPt - tightLR * 2);

  let chosenSz = minFontPt;
  let chosenLines = mNormal.totalVisualLines;
  let fits = false;

  for (let sz = baseFontPt; sz >= minFontPt - 0.001; sz = Number((sz - 0.5).toFixed(1))) {
    const m = measureWrappedTextHeightPt(lines, innerTightW, sz);
    chosenSz = sz;
    chosenLines = m.totalVisualLines;
    if (m.neededInnerHeightPt <= availTightH + 0.5) {
      fits = true;
      break;
    }
  }

  return {
    fontSizePt: chosenSz,
    tightMargins: true,
    wrappedLines: chosenLines,
    overflowed: !fits
  };
}

/**
 * Arrange 1..4 small OK/NG reference photos strictly inside a single Photo Slot `photoSlotRect = { x, y, w, h }`
 * (where `h = imgH`, leaving the TextBox band underneath 100% clear so a grouped main Step's TextBox can span right under it!).
 */
function layoutOkNgMiniPhotosInPhotoSlot(items, photoSlotRect, wsAspect = 1.69) {
  const { x: cx, y: cy, w: cw, h: ch } = photoSlotRect;
  const n = items.length;
  if (n === 0) return [];

  if (n === 1) {
    return [
      {
        sub: items[0].sub,
        stepId: items[0].stepId,
        rect: { x: cx, y: cy, w: cw, h: ch }
      }
    ];
  }

  const slotPhysAspect = (cw * wsAspect) / Math.max(1e-5, ch);
  if (n === 2) {
    if (slotPhysAspect > 1.85) {
      const hGap = 0.006;
      const subW = (cw - hGap) / 2;
      return items.map((it, idx) => ({
        sub: it.sub,
        stepId: it.stepId,
        rect: {
          x: cx + idx * (subW + hGap),
          y: cy,
          w: subW,
          h: ch
        }
      }));
    }
    const vGap = 0.010;
    const subH = (ch - vGap) / 2;
    return items.map((it, idx) => ({
      sub: it.sub,
      stepId: it.stepId,
      rect: {
        x: cx,
        y: cy + idx * (subH + vGap),
        w: cw,
        h: subH
      }
    }));
  }

  // 3 or 4 OK/NG photos -> crisp 2x2 mini-grid strictly inside `photoSlotRect` (`w = slotW, h = imgH`)
  const hGap = 0.005;
  const vGap = 0.009;
  const miniW = (cw - hGap) / 2;
  const miniH = (ch - vGap) / 2;

  return items.map((it, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    return {
      sub: it.sub,
      stepId: it.stepId,
      rect: {
        x: cx + col * (miniW + hGap),
        y: cy + row * (miniH + vGap),
        w: miniW,
        h: miniH
      }
    };
  });
}

function chunkArray(arr, size) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }
  return out;
}

/**
 * Sequential Left-to-Right 1..10 Slot Grid Solver:
 * - `1..5` slots -> 1 single horizontal row (`numRows = 1`, maximized photos + compact tight-fitted TextBoxes)
 * - `6..10` slots -> 2 rows x 5 fixed columns (`Row 0` = slots `1..5` left-to-right; `Row 1` = slots `6..10` left-to-right)
 * - Grouping Steps NEVER alters `slotW` or `imgH`; grouping `OK/NG` into a main Step spans that Step's TextBox beneath both!
 */
function layoutSequentialSlotGrid(
  stepDescriptors,
  standaloneOkNgEntries,
  zoneRect,
  wsWidthPt = EXCEL_WS_WIDTH_PT,
  wsHeightPt = EXCEL_BODY_BUDGET_PT
) {
  const { x: zx, y: zy, w: zw, h: zh } = zoneRect;
  const wsAspect = wsWidthPt / Math.max(1, wsHeightPt);

  // Build sequential stream of slots (1..10)
  const slotTokens = [];

  stepDescriptors.forEach((desc, sIdx) => {
    const stepKey = `STEP_${sIdx}`;
    // 1. Each main action photo of this Step occupies 1 photo slot
    desc.mainSubs.forEach((sub) => {
      slotTokens.push({
        tokenType: 'STEP_MAIN_PHOTO',
        stepKey,
        desc,
        sub
      });
    });

    // 2. Any OK/NG photos grouped into this main Step consolidate into 4-up photo slot(s) belonging to this Step
    //    so this Step's Floating TextBox stretches right underneath its OK/NG photo slot(s)!
    const groupedOkNgChunks = chunkArray(desc.groupedOkNgItems, MAX_OK_NG_PER_CELL);
    groupedOkNgChunks.forEach((items) => {
      slotTokens.push({
        tokenType: 'STEP_GROUPED_OKNG',
        stepKey,
        desc,
        items
      });
    });
  });

  // 3. Standalone (ungrouped) OK/NG photos consolidate into 4-up photo slot(s) with ZERO TextBox below
  const standaloneOkNgChunks = chunkArray(standaloneOkNgEntries, MAX_OK_NG_PER_CELL);
  standaloneOkNgChunks.forEach((items) => {
    slotTokens.push({
      tokenType: 'STANDALONE_OKNG',
      items
    });
  });

  const totalSlots = slotTokens.length;
  if (totalSlots === 0) {
    return { clusters: [], okNgRects: [], okNgCells: [] };
  }

  // Strictly 1 row for 1..5 slots (maximized), 2 rows of 5 columns for 6..10 slots (6th+ starts Row 2 left-to-right!)
  const numRows = totalSlots <= MAX_COLS_PER_ROW ? 1 : 2;
  const gridCols = numRows === 1 ? totalSlots : MAX_COLS_PER_ROW;
  const colGap = gridCols >= 5 ? 0.013 : 0.016;
  const rowGap = 0.024;
  const innerGap = 0.009;

  let usableGridW = zw;
  if (numRows === 1 && zw > 0.75) {
    if (totalSlots === 1) usableGridW = zw * 0.52;
    else if (totalSlots === 2) usableGridW = zw * 0.86;
  }

  const slotW = (usableGridW - colGap * Math.max(0, gridCols - 1)) / Math.max(1, gridCols);

  let imgH;
  let maxTxtH;
  let rowStrideY;

  if (numRows === 1) {
    // Maximize single-row photo height while keeping natural photo aspect & compact TextBox room below
    const singleRowImgTable = {
      1: 0.60,
      2: 0.58,
      3: 0.54,
      4: 0.47,
      5: 0.41
    };
    imgH = Math.min(zh * 0.72, singleRowImgTable[totalSlots] || 0.47);
    maxTxtH = Math.min(0.24, Math.max(0.14, zh - imgH - innerGap));
    rowStrideY = imgH + innerGap + maxTxtH + rowGap;
  } else {
    const rowH = (zh - rowGap) / 2;
    // Image-dominant split: ~68% photo height, ~30% max TextBox ceiling (tight-shrunk to actual text lines!)
    imgH = rowH * 0.68 - innerGap;
    maxTxtH = rowH - imgH - innerGap;
    rowStrideY = rowH + rowGap;
  }

  // Place every slot strictly sequentially:
  // Slots 0..4 -> Row 0, Cols 0..4 (left to right)
  // Slots 5..9 -> Row 1, Cols 0..4 (left to right)
  const stepPlacements = new Map();
  const okNgRects = [];
  const okNgCells = [];

  slotTokens.forEach((tok, globalSlotIdx) => {
    const rIdx = numRows === 1 ? 0 : Math.floor(globalSlotIdx / MAX_COLS_PER_ROW);
    const cIdx = numRows === 1 ? globalSlotIdx : globalSlotIdx % MAX_COLS_PER_ROW;
    const sx = zx + cIdx * (slotW + colGap);
    const ry = zy + rIdx * rowStrideY;
    const slotRect = { x: sx, y: ry, w: slotW, h: imgH };

    if (tok.tokenType === 'STEP_MAIN_PHOTO' || tok.tokenType === 'STEP_GROUPED_OKNG') {
      if (!stepPlacements.has(tok.stepKey)) {
        stepPlacements.set(tok.stepKey, {
          desc: tok.desc,
          photoRects: [],
          groupedOkNgCells: [],
          slotsByRow: new Map()
        });
      }
      const rec = stepPlacements.get(tok.stepKey);
      if (!rec.slotsByRow.has(rIdx)) rec.slotsByRow.set(rIdx, []);
      rec.slotsByRow.get(rIdx).push(slotRect);

      if (tok.tokenType === 'STEP_MAIN_PHOTO') {
        rec.photoRects.push({
          sub: tok.sub,
          stepId: tok.desc.step.stepId,
          rowIndex: rIdx,
          colIndex: cIdx,
          rect: slotRect
        });
      } else {
        const miniRects = layoutOkNgMiniPhotosInPhotoSlot(tok.items, slotRect, wsAspect);
        const cellInfo = { cellRect: slotRect, groupedStepId: tok.desc.step.stepId, items: miniRects };
        rec.groupedOkNgCells.push(cellInfo);
        okNgCells.push(cellInfo);
        okNgRects.push(...miniRects);
      }
    } else {
      // Standalone OK/NG Photo Slot (pure image cell, zero TextBox!)
      const miniRects = layoutOkNgMiniPhotosInPhotoSlot(tok.items, slotRect, wsAspect);
      okNgCells.push({ cellRect: slotRect, groupedStepId: null, items: miniRects });
      okNgRects.push(...miniRects);
    }
  });

  // Build Step clusters with compact, tight-fitted Floating TextBoxes spanning all slots of that Step
  // (including any grouped OK/NG slot attached to that Step!)
  const placedClusters = [];

  stepDescriptors.forEach((desc, sIdx) => {
    const stepKey = `STEP_${sIdx}`;
    const rec = stepPlacements.get(stepKey);
    if (!rec) return;

    const hasTextBox = Boolean(desc.compiled.lines && desc.compiled.lines.length > 0);

    // Pick widest contiguous row segment of this Step for its spanning Floating TextBox
    let chosenRowIdx = 0;
    let chosenSlots = [];
    for (const [rIdx, rList] of rec.slotsByRow.entries()) {
      if (rList.length >= chosenSlots.length) {
        chosenRowIdx = rIdx;
        chosenSlots = rList;
      }
    }

    const firstSlot = chosenSlots[0];
    const lastSlot = chosenSlots[chosenSlots.length - 1];
    const spanX = firstSlot.x;
    const spanW = lastSlot.x + lastSlot.w - firstSlot.x;
    const spanRy = zy + chosenRowIdx * rowStrideY;

    let textBoxRect = null;
    let textFit = { fontSizePt: 11, tightMargins: false, wrappedLines: 0 };

    if (hasTextBox) {
      const boxWidthPt = spanW * wsWidthPt;
      const maxBoxHeightPt = maxTxtH * wsHeightPt;
      const mAt11 = measureWrappedTextHeightPt(desc.compiled.lines, boxWidthPt - 9.0, 11);
      // Compact TextBox height: hugs actual wrapped text lines (min ~32pt) instead of giant empty white boxes!
      const minCompactPt = Math.min(maxBoxHeightPt, 32);
      const naturalHeightPt = Math.max(minCompactPt, mAt11.neededInnerHeightPt + 8.5);
      const finalBoxHeightPt = Math.min(maxBoxHeightPt, naturalHeightPt);
      const finalTxtH = finalBoxHeightPt / Math.max(1, wsHeightPt);

      textBoxRect = {
        x: spanX,
        y: spanRy + imgH + innerGap,
        w: spanW,
        h: finalTxtH
      };
      textFit = solveTextBoxFit(desc.compiled.lines, boxWidthPt, finalBoxHeightPt, 11, 7.5);
    }

    const allStepSlotRects = [...rec.slotsByRow.values()].flat();
    const minPx = Math.min(...allStepSlotRects.map((r) => r.x));
    const maxPx = Math.max(...allStepSlotRects.map((r) => r.x + r.w));
    const minPy = Math.min(...allStepSlotRects.map((r) => r.y));
    const maxPy = Math.max(
      ...allStepSlotRects.map((r) => r.y + r.h),
      textBoxRect ? textBoxRect.y + textBoxRect.h : 0
    );

    placedClusters.push({
      step: desc.step,
      compiled: desc.compiled,
      hasTextBox,
      groupedOkNgCells: rec.groupedOkNgCells,
      clusterRect: {
        x: minPx,
        y: minPy,
        w: maxPx - minPx,
        h: maxPy - minPy
      },
      photoRects: rec.photoRects,
      textBoxRect,
      fontSizePt: textFit.fontSizePt,
      tightMargins: textFit.tightMargins,
      wrappedLines: textFit.wrappedLines,
      imageHeightPct: Math.round((imgH / Math.max(1e-4, imgH + maxTxtH)) * 100)
    });
  });

  return { clusters: placedClusters, okNgRects, okNgCells };
}

/**
 * Paginate station steps so each ISO B4 page holds up to `maxSlotsPerPage` (default 10) sequential slots:
 * - Each main action photo = 1 slot
 * - Grouped OK/NG photos inside a main Step = `ceil(k / 4)` slot(s) attached to that Step
 * - Standalone OK/NG photos on the page consolidate into `ceil(standaloneCount / 4)` slot(s).
 */
function paginateStepsIntoSequentialSlots(allSteps, maxSlotsPerPage = MAX_CELLS_PER_PAGE) {
  if (!allSteps || allSteps.length === 0) return [[]];
  const cap = Math.max(1, Number(maxSlotsPerPage) || MAX_CELLS_PER_PAGE);

  // Split any single mega-step having > cap slots into safe slices
  const normalizedSteps = [];
  for (const stp of allSteps) {
    const subs = stp.subItems || [];
    const mainSubs = subs.filter((s) => !isOkNgRole(s.role));
    const okNgSubs = subs.filter((s) => isOkNgRole(s.role));
    const groupedOkSlots = mainSubs.length > 0 && okNgSubs.length > 0 ? Math.ceil(okNgSubs.length / MAX_OK_NG_PER_CELL) : 0;

    if (mainSubs.length + groupedOkSlots <= cap) {
      normalizedSteps.push(stp);
    } else {
      const sliceCap = Math.max(1, cap - groupedOkSlots);
      for (let i = 0; i < mainSubs.length; i += sliceCap) {
        const isLast = i + sliceCap >= mainSubs.length;
        normalizedSteps.push({
          ...stp,
          subItems: [...mainSubs.slice(i, i + sliceCap), ...(isLast ? okNgSubs : [])]
        });
      }
    }
  }

  const pages = [];
  let curSteps = [];
  let curMainAndGroupedSlots = 0;
  let curStandaloneOkNgPhotos = 0;

  for (const stp of normalizedSteps) {
    const subs = stp.subItems || [];
    const mainCount = subs.filter((s) => !isOkNgRole(s.role)).length;
    const okNgCount = subs.filter((s) => isOkNgRole(s.role)).length;

    const addDirectSlots =
      mainCount > 0
        ? mainCount + (okNgCount > 0 ? Math.ceil(okNgCount / MAX_OK_NG_PER_CELL) : 0)
        : 0;
    const addStandaloneOkNg = mainCount === 0 ? okNgCount : 0;

    const nextDirect = curMainAndGroupedSlots + addDirectSlots;
    const nextStandalonePhotos = curStandaloneOkNgPhotos + addStandaloneOkNg;
    const nextStandaloneSlots =
      nextStandalonePhotos > 0 ? Math.ceil(nextStandalonePhotos / MAX_OK_NG_PER_CELL) : 0;
    const nextTotalSlots = nextDirect + nextStandaloneSlots;

    if (curSteps.length > 0 && nextTotalSlots > cap) {
      pages.push(curSteps);
      curSteps = [stp];
      curMainAndGroupedSlots = addDirectSlots;
      curStandaloneOkNgPhotos = addStandaloneOkNg;
    } else {
      curSteps.push(stp);
      curMainAndGroupedSlots = nextDirect;
      curStandaloneOkNgPhotos = nextStandalonePhotos;
    }
  }

  if (curSteps.length > 0) pages.push(curSteps);
  return pages;
}

/**
 * Solve complete visual & Excel A1:S55 layout descriptors for a Station's MOI page(s).
 */
export function solveStationPages(station, project, maxStepsPerPage = MAX_CELLS_PER_PAGE) {
  const pagePreset = PAGE_PRESETS.ISO_B4_LANDSCAPE;
  const bomAndTools = aggregateStationBomAndTools(station);
  const metrics = computeStationMetrics(station, project);
  const activeLangs = resolveActiveLangOrder(project?.meta);

  const allSteps = station.steps || [];
  const pageChunks = paginateStepsIntoSequentialSlots(allSteps, maxStepsPerPage);
  const totalPages = pageChunks.length;

  return pageChunks.map((stepsOnPage, pIdx) => {
    const pageNo = pIdx + 1;
    const isLastPage = pageNo === totalPages;
    const pageBomTools = isLastPage
      ? bomAndTools
      : {
          tools: [],
          bom: [],
          bomPairedRows: [],
          hasTools: false,
          hasBom: false,
          toolSectionRows: 0,
          bomSectionRows: 0,
          totalTableRows: 0
        };

    const workspaceStartRow = 7;
    const workspaceEndRow = Math.max(20, 54 - pageBomTools.totalTableRows);
    const totalWsRows = workspaceEndRow - workspaceStartRow + 1;
    const wsRowHeightPt = Number(
      Math.max(7.5, (EXCEL_BODY_BUDGET_PT - pageBomTools.totalTableRows * EXCEL_TBL_ROW_HT_PT) / totalWsRows).toFixed(2)
    );
    const wsWidthPt = EXCEL_WS_WIDTH_PT;
    const wsHeightPt = totalWsRows * wsRowHeightPt;

    const stepDescriptors = [];
    const standaloneOkNgEntries = [];

    for (const stp of stepsOnPage) {
      const mainSubs = (stp.subItems || []).filter((s) => !isOkNgRole(s.role));
      const okNgSubs = (stp.subItems || [])
        .filter((s) => isOkNgRole(s.role))
        .sort((a, b) => (a.role === 'OK_SAMPLE' ? 0 : 1) - (b.role === 'OK_SAMPLE' ? 0 : 1));

      if (mainSubs.length > 0) {
        // Any OK/NG inside a main Step stays grouped with that Step so its TextBox spans beneath it!
        stepDescriptors.push({
          step: stp,
          mainSubs,
          groupedOkNgItems: okNgSubs.map((sub) => ({ sub, stepId: stp.stepId })),
          compiled: compileStepContent(stp, project)
        });
      } else {
        // Pure OK/NG step (not grouped with any main Step) -> standalone OK/NG photo cell (no TextBox)
        for (const refSub of okNgSubs) {
          standaloneOkNgEntries.push({ sub: refSub, stepId: stp.stepId });
        }
      }
    }

    standaloneOkNgEntries.sort((a, b) => {
      const rankA = a.sub.role === 'OK_SAMPLE' ? 0 : 1;
      const rankB = b.sub.role === 'OK_SAMPLE' ? 0 : 1;
      return rankA - rankB;
    });

    const padX = 0.012;
    const padY = 0.014;

    const { clusters, okNgRects, okNgCells } = layoutSequentialSlotGrid(
      stepDescriptors,
      standaloneOkNgEntries,
      {
        x: padX,
        y: padY,
        w: 1 - padX * 2,
        h: 1 - padY * 2
      },
      wsWidthPt,
      wsHeightPt
    );

    const hdrLangs = activeLangs.length <= 2 ? activeLangs : ['zh', 'vi'];
    const stDescParts = hdrLangs.map((lg) => station.stationTitle?.[lg]).filter(Boolean);

    return {
      pageNo,
      totalPages,
      pageLabel: `${pageNo}/${totalPages}`,
      pagePreset,
      wsRowHeightPt,
      wsWidthPt,
      wsHeightPt,
      header: {
        brandText: project?.meta?.brandText ?? 'LITEON®',
        brandLogoDataUrl: project?.meta?.brandLogoDataUrl || '',
        complianceIcons: project?.meta?.complianceIcons || { esd: true, rohs: true },
        ppeIcons: project?.meta?.ppeIcons || { mask: true, wristStrap: true, gloves: true, goggles: false },
        modelName: project?.meta?.modelName || '-',
        fgPn: project?.meta?.fgPn || '-',
        docNo: (() => {
          const rawDoc = String(project?.meta?.docNoPrefix ?? 'IED-31308QMS').trim();
          if (!rawDoc) return station.stationCode;
          return /[-_/]$/.test(rawDoc) ? `${rawDoc}${station.stationCode}` : rawDoc;
        })(),
        version: project?.meta?.version || '1',
        stationCode: station.stationCode,
        stationDesc: stDescParts.join('\n'),
        hc: metrics.hc,
        ctSec: metrics.effectiveCtSec,
        uph: metrics.stationUph,
        updatedDate: station.historyDate || project?.meta?.updatedDate || '',
        historyNote: station.historyNote || '',
        preparedBy: project?.meta?.preparedBy || '',
        approvedBy1: project?.meta?.approvedBy1 || '',
        approvedBy2: project?.meta?.approvedBy2 || ''
      },
      cells: clusters,
      clusters,
      okNgRects,
      okNgCells,
      workspaceStartRow,
      workspaceEndRow,
      bomAndTools: pageBomTools
    };
  });
}
