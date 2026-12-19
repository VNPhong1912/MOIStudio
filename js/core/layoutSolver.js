/**
 * layoutSolver.js
 * Deterministic Sequential Invariant-Slot Layout Solver for Configurable MOI Page Formats (default ISO B4 353 x 250 mm):
 *
 * Key Fixes & Guarantees:
 * 1. Word-Aware Greedy Line-Wrap Measurement (`measureWrappedTextHeightPt`):
 *    - Tokenizes Vietnamese/English words as unbreakable units and CJK characters individually, eliminating
 *      narrow-column wrap underestimation that previously clipped lines inside TextBoxes.
 * 2. Zero Wasted Space & Zero Clipped TextBoxes:
 *    - On 1-Row layouts (`1..5` slots): allocates balanced large photo height (`imgH`) and dynamically expands
 *      `Floating TextBox` height downward into the available workspace below to fit 100% of wrapped lines comfortably
 *      (never leaving a huge blank page gap while text inside the box is clipped!).
 *    - On 2-Row layouts (`6..10` slots): adapts each row's photo/text split to that row's text density and gives
 *      every TextBox the full vertical height of its row's text band (`rowH - rowImgH - innerGap`) + smooth font step-down.
 * 3. Sequential `1..5` (1 Row) & `6..10` (2 Rows, Left-to-Right) + `OK/NG` Pure Photo Slot (`h = imgH`) & Main-Step Grouping:
 *    - Respects user-entered `project.meta.printFormat` (`paperWidthMm`, `paperHeightMm`, `contentWidthMm`, `contentHeightMm`).
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';
import { isOkNgRole, resolvePrintFormat, resolveSheetTemplateMetrics } from './schema.js';
import { resolveActiveLangOrder } from './labelRegistry.js';

export const MAX_CELLS_PER_PAGE = 10;
export const MAX_COLS_PER_ROW = 5;
export const MAX_OK_NG_PER_CELL = 4;

// Default calibrated constants (dynamically overridden per-project via `resolvePrintFormat(project.meta)`)
export const EXCEL_COL_WIDTH_CHARS = 8.6673;
export const EXCEL_COL_WIDTH_PT = 45.504;
export const EXCEL_WS_WIDTH_PT = 19 * EXCEL_COL_WIDTH_PT;
export const EXCEL_HEADER_BANNER_ROW_HT_PT = 16.5; // Rows 1..2 -> 33pt
export const EXCEL_HEADER_META_ROW_HT_PT = 14.0;   // Rows 3..6 -> 56pt
export const EXCEL_FOOTER_SIGN_ROW_HT_PT = 17.0;   // Row 55    -> 17pt (Total fixed = 106pt)
export const EXCEL_FIXED_CHROME_HT_PT = 106.0;
export const EXCEL_TBL_ROW_HT_PT = 13.8;
export const EXCEL_BODY_BUDGET_PT = 506.3;
export const EXCEL_WS_ROW_HT_PT = 10.55;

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

const CJK_SINGLE_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const TOKEN_SPLIT_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]|[^\s\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]+|\s+/g;
const UPPER_LATIN_RE = /[A-Z]/;
const NARROW_CHAR_RE = /[.,;:!|iIl1()[\]'-]/;

/**
 * Estimate physical width in points of a single word or character at `fontSizePt` in Times New Roman
 * (with conservative safety headroom for Vietnamese diacritics & CJK glyphs).
 */
export function estimateTimesNewRomanLineWidthPt(text = '', fontSizePt = 11) {
  let widthEm = 0;
  for (const ch of String(text || '')) {
    if (CJK_SINGLE_RE.test(ch)) {
      widthEm += 1.08;
    } else if (ch === ' ') {
      widthEm += 0.30;
    } else if (NARROW_CHAR_RE.test(ch)) {
      widthEm += 0.34;
    } else if (UPPER_LATIN_RE.test(ch)) {
      widthEm += 0.68;
    } else {
      widthEm += 0.56;
    }
  }
  return widthEm * fontSizePt * 1.06;
}

/**
 * Word-aware greedy line-wrap simulator:
 * Wraps whole Vietnamese/English words cleanly onto the next line when `curLineW + wordW > innerWidthPt`,
 * accurately predicting visual wrapped lines even inside narrow 4- or 5-column TextBoxes!
 */
export function measureWrappedTextHeightPt(lines = [], innerWidthPt = 240, fontSizePt = 11) {
  const safeW = Math.max(42, innerWidthPt);
  const activeLines = lines && lines.length > 0 ? lines : [{ text: '' }];
  const spaceW = 0.31 * fontSizePt;
  let totalVisualLines = 0;

  for (const ln of activeLines) {
    const raw = String(ln?.text || '');
    const segments = raw.split('\n');

    for (const seg of segments) {
      const trimmed = seg.trim();
      if (!trimmed) {
        totalVisualLines += 1;
        continue;
      }

      const tokens = trimmed.match(TOKEN_SPLIT_RE) || [trimmed];
      let lineCountForSeg = 1;
      let curW = 0;
      let pendingSpace = 0;

      for (const tok of tokens) {
        if (/^\s+$/.test(tok)) {
          if (curW > 0) pendingSpace = spaceW;
          continue;
        }

        const tokW = CJK_SINGLE_RE.test(tok)
          ? 1.08 * fontSizePt
          : estimateTimesNewRomanLineWidthPt(tok, fontSizePt);

        if (curW === 0) {
          if (tokW <= safeW) {
            curW = tokW;
          } else {
            const extraWraps = Math.floor(tokW / safeW);
            lineCountForSeg += extraWraps;
            curW = tokW - extraWraps * safeW;
          }
          pendingSpace = 0;
        } else if (curW + pendingSpace + tokW <= safeW) {
          curW += pendingSpace + tokW;
          pendingSpace = 0;
        } else {
          // Wrap entire word / CJK glyph onto next line
          lineCountForSeg += 1;
          pendingSpace = 0;
          if (tokW <= safeW) {
            curW = tokW;
          } else {
            const extraWraps = Math.floor(tokW / safeW);
            lineCountForSeg += extraWraps;
            curW = tokW - extraWraps * safeW;
          }
        }
      }

      totalVisualLines += lineCountForSeg;
    }
  }

  // Realistic vertical line stride covering Vietnamese double diacritics + CJK glyph height in Web & Excel
  const lineHeightPt = fontSizePt * 1.42;
  const paraGapPt = Math.max(0, activeLines.length - 1) * 2.8;
  return {
    totalVisualLines,
    neededInnerHeightPt: totalVisualLines * lineHeightPt + paraGapPt
  };
}

/**
 * Anti-overflow TextBox fit (`FitShapeTextToBox` equivalent):
 * Tries 11pt with normal margins first; if needed, tightens margins and smoothly steps font down
 * by 0.5pt increments down to 7.0pt so text never clips or overflows inside its Floating TextBox.
 */
export function solveTextBoxFit(lines, boxWidthPt, boxHeightPt, baseFontPt = 11, minFontPt = 7.0) {
  if (!lines || lines.length === 0) {
    return { fontSizePt: baseFontPt, tightMargins: false, wrappedLines: 0, overflowed: false };
  }

  const normalLR = 5.0;
  const normalTB = 3.6;
  const tightLR = 2.8;
  const tightTB = 1.8;

  const availNormalH = Math.max(10, boxHeightPt - normalTB * 2);
  const mNormal = measureWrappedTextHeightPt(lines, boxWidthPt - normalLR * 2, baseFontPt);
  if (mNormal.neededInnerHeightPt <= availNormalH) {
    return {
      fontSizePt: baseFontPt,
      tightMargins: false,
      wrappedLines: mNormal.totalVisualLines,
      overflowed: false
    };
  }

  const availTightH = Math.max(10, boxHeightPt - tightTB * 2);
  const innerTightW = Math.max(38, boxWidthPt - tightLR * 2);

  let chosenSz = minFontPt;
  let chosenLines = mNormal.totalVisualLines;
  let fits = false;

  for (let sz = baseFontPt; sz >= minFontPt - 0.001; sz = Number((sz - 0.5).toFixed(1))) {
    const m = measureWrappedTextHeightPt(lines, innerTightW, sz);
    chosenSz = sz;
    chosenLines = m.totalVisualLines;
    if (m.neededInnerHeightPt <= availTightH) {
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
 * (where `h = rowImgH`, leaving the TextBox band underneath 100% clear so a grouped main Step's TextBox can span right under it!).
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
 * Sequential Left-to-Right 1..10 Slot Grid Solver with Zero-Clip / Zero-Waste TextBox Sizing:
 * - `1..5` slots -> 1 single horizontal row (`numRows = 1`): large photos + TextBoxes that expand downward
 *   into free workspace to fit 100% of wrapped lines comfortably (zero clipped text while empty space sits below!).
 * - `6..10` slots -> 2 rows x 5 fixed columns (`Row 0` = slots `1..5` left-to-right; `Row 1` = slots `6..10` left-to-right):
 *   each row gives TextBoxes the full vertical height of its text band so narrow 5-column TextBoxes never clip!
 */
function layoutSequentialSlotGrid(
  stepDescriptors,
  standaloneOkNgEntries,
  zoneRect,
  wsWidthPt = EXCEL_WS_WIDTH_PT,
  wsHeightPt = EXCEL_BODY_BUDGET_PT,
  baseFontPt = 11
) {
  const { x: zx, y: zy, w: zw, h: zh } = zoneRect;
  const wsAspect = wsWidthPt / Math.max(1, wsHeightPt);

  const slotTokens = [];

  stepDescriptors.forEach((desc, sIdx) => {
    const stepKey = `STEP_${sIdx}`;
    desc.mainSubs.forEach((sub) => {
      slotTokens.push({
        tokenType: 'STEP_MAIN_PHOTO',
        stepKey,
        desc,
        sub
      });
    });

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

  const numRows = totalSlots <= MAX_COLS_PER_ROW ? 1 : 2;
  const gridCols = numRows === 1 ? totalSlots : MAX_COLS_PER_ROW;
  const colGap = gridCols >= 5 ? 0.013 : 0.016;
  const rowGap = 0.022;
  const innerGap = 0.010;

  let usableGridW = zw;
  if (numRows === 1 && zw > 0.75) {
    if (totalSlots === 1) usableGridW = zw * 0.52;
    else if (totalSlots === 2) usableGridW = zw * 0.86;
  }

  const slotW = (usableGridW - colGap * Math.max(0, gridCols - 1)) / Math.max(1, gridCols);

  // Pre-assign which row (0 or 1) and columns each Step occupies so we can measure real text demand per row!
  const stepRowSpans = new Map();
  slotTokens.forEach((tok, globalSlotIdx) => {
    const rIdx = numRows === 1 ? 0 : Math.floor(globalSlotIdx / MAX_COLS_PER_ROW);
    const cIdx = numRows === 1 ? globalSlotIdx : globalSlotIdx % MAX_COLS_PER_ROW;
    const sx = zx + cIdx * (slotW + colGap);
    if (tok.stepKey) {
      if (!stepRowSpans.has(tok.stepKey)) {
        stepRowSpans.set(tok.stepKey, { desc: tok.desc, byRow: new Map() });
      }
      const mapByRow = stepRowSpans.get(tok.stepKey).byRow;
      if (!mapByRow.has(rIdx)) mapByRow.set(rIdx, []);
      mapByRow.get(rIdx).push({ x: sx, w: slotW });
    }
  });

  // Compute needed 11pt TextBox height (in normalized workspace units) for each Step on its primary row
  const rowMaxNeededTxtNorm = [0, 0];
  const stepChosenRowAndNeed = new Map();

  for (const [stepKey, info] of stepRowSpans.entries()) {
    let chosenRow = 0;
    let chosenCols = [];
    for (const [rIdx, cList] of info.byRow.entries()) {
      if (cList.length >= chosenCols.length) {
        chosenRow = rIdx;
        chosenCols = cList;
      }
    }
    const spanW = chosenCols[chosenCols.length - 1].x + chosenCols[chosenCols.length - 1].w - chosenCols[0].x;
    const lines = info.desc.compiled.lines || [];
    let neededNorm = 0;
    if (lines.length > 0) {
      const mBase = measureWrappedTextHeightPt(lines, spanW * wsWidthPt - 10.0, baseFontPt);
      // Add +14pt generous cushion (~1 full line of breathing room) so text never touches or clips bottom border!
      const neededPt = mBase.neededInnerHeightPt + 14.0;
      neededNorm = neededPt / Math.max(1, wsHeightPt);
      if (neededNorm > rowMaxNeededTxtNorm[chosenRow]) {
        rowMaxNeededTxtNorm[chosenRow] = neededNorm;
      }
    }
    stepChosenRowAndNeed.set(stepKey, { chosenRow, spanX: chosenCols[0].x, spanW, neededNorm });
  }

  // Compute per-row vertical geometry (`rowTopY[r]`, `rowImgH[r]`, `rowTxtBandH[r]`)
  const rowTopY = [zy, zy];
  const rowImgH = [0, 0];
  const rowTxtBandH = [0, 0];

  if (numRows === 1) {
    // Base single-row photo height table (large photos!)
    const baseImgTable = { 1: 0.58, 2: 0.56, 3: 0.53, 4: 0.49, 5: 0.46 };
    let targetImgH = Math.min(zh * 0.68, baseImgTable[totalSlots] || 0.49);
    const maxNeed = rowMaxNeededTxtNorm[0];

    // If 11pt text needs more room than `zh - targetImgH - innerGap`, smoothly yield up to 10% so text stays 11pt unclipped!
    if (maxNeed > zh - targetImgH - innerGap) {
      targetImgH = Math.max(zh * 0.42, zh - innerGap - Math.min(zh * 0.54, maxNeed));
    }

    rowTopY[0] = zy;
    rowImgH[0] = targetImgH;
    // Full remaining workspace below the photo is available for TextBoxes!
    rowTxtBandH[0] = Math.max(0.16, zh - targetImgH - innerGap);
  } else {
    const fixedRowH = (zh - rowGap) / 2;
    for (let r = 0; r < 2; r += 1) {
      rowTopY[r] = zy + r * (fixedRowH + rowGap);
      // Default image height = 62% of row, yielding down to 54% when 5-column trilingual text on that row is dense
      let imgFrac = 0.62;
      const availAtDefault = fixedRowH * (1 - imgFrac) - innerGap;
      if (rowMaxNeededTxtNorm[r] > availAtDefault) {
        const desiredTxtH = Math.min(fixedRowH * 0.46, rowMaxNeededTxtNorm[r]);
        imgFrac = Math.max(0.52, (fixedRowH - desiredTxtH - innerGap) / fixedRowH);
      }
      rowImgH[r] = fixedRowH * imgFrac;
      rowTxtBandH[r] = Math.max(0.12, fixedRowH - rowImgH[r] - innerGap);
    }
  }

  // Place every slot sequentially
  const stepPlacements = new Map();
  const okNgRects = [];
  const okNgCells = [];

  slotTokens.forEach((tok, globalSlotIdx) => {
    const rIdx = numRows === 1 ? 0 : Math.floor(globalSlotIdx / MAX_COLS_PER_ROW);
    const cIdx = numRows === 1 ? globalSlotIdx : globalSlotIdx % MAX_COLS_PER_ROW;
    const sx = zx + cIdx * (slotW + colGap);
    const ry = rowTopY[rIdx];
    const slotRect = { x: sx, y: ry, w: slotW, h: rowImgH[rIdx] };

    if (tok.tokenType === 'STEP_MAIN_PHOTO' || tok.tokenType === 'STEP_GROUPED_OKNG') {
      if (!stepPlacements.has(tok.stepKey)) {
        stepPlacements.set(tok.stepKey, {
          desc: tok.desc,
          photoRects: [],
          groupedOkNgCells: [],
          allSlotRects: []
        });
      }
      const rec = stepPlacements.get(tok.stepKey);
      rec.allSlotRects.push(slotRect);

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
      const miniRects = layoutOkNgMiniPhotosInPhotoSlot(tok.items, slotRect, wsAspect);
      okNgCells.push({ cellRect: slotRect, groupedStepId: null, items: miniRects });
      okNgRects.push(...miniRects);
    }
  });

  // Build final Step clusters with roomy, zero-clip Floating TextBoxes
  const placedClusters = [];

  stepDescriptors.forEach((desc, sIdx) => {
    const stepKey = `STEP_${sIdx}`;
    const rec = stepPlacements.get(stepKey);
    const spanInfo = stepChosenRowAndNeed.get(stepKey);
    if (!rec || !spanInfo) return;

    const hasTextBox = Boolean(desc.compiled.lines && desc.compiled.lines.length > 0);
    const rIdx = spanInfo.chosenRow;
    const availBandH = rowTxtBandH[rIdx];

    let textBoxRect = null;
    let textFit = { fontSizePt: 11, tightMargins: false, wrappedLines: 0 };

    if (hasTextBox) {
      let finalTxtH;
      if (numRows === 1) {
        // On 1-row pages: snug comfortable minimum (13% of workspace) + expands freely up to `availBandH` to hold 100% of text!
        const minComfortableNorm = Math.min(availBandH, 0.13);
        finalTxtH = Math.min(availBandH, Math.max(minComfortableNorm, spanInfo.neededNorm));
      } else {
        // On 2-row pages: give full `availBandH` of that row so narrow 5-col TextBoxes get 100% of available height!
        finalTxtH = availBandH;
      }

      const boxWidthPt = spanInfo.spanW * wsWidthPt;
      const boxHeightPt = finalTxtH * wsHeightPt;

      textBoxRect = {
        x: spanInfo.spanX,
        y: rowTopY[rIdx] + rowImgH[rIdx] + innerGap,
        w: spanInfo.spanW,
        h: finalTxtH
      };
      textFit = solveTextBoxFit(desc.compiled.lines, boxWidthPt, boxHeightPt, baseFontPt, 7.0);
    }

    const minPx = Math.min(...rec.allSlotRects.map((r) => r.x));
    const maxPx = Math.max(...rec.allSlotRects.map((r) => r.x + r.w));
    const minPy = Math.min(...rec.allSlotRects.map((r) => r.y));
    const maxPy = Math.max(
      ...rec.allSlotRects.map((r) => r.y + r.h),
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
      imageHeightPct: Math.round((rowImgH[rIdx] / Math.max(1e-4, rowImgH[rIdx] + availBandH)) * 100)
    });
  });

  return { clusters: placedClusters, okNgRects, okNgCells };
}

/**
 * Paginate station steps so each page holds up to `maxSlotsPerPage` (default 10) sequential slots.
 */
function paginateStepsIntoSequentialSlots(allSteps, maxSlotsPerPage = MAX_CELLS_PER_PAGE) {
  if (!allSteps || allSteps.length === 0) return [[]];
  const cap = Math.max(1, Number(maxSlotsPerPage) || MAX_CELLS_PER_PAGE);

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
 * Solve complete visual & Excel A1:S55 layout descriptors for a Station's MOI page(s),
 * honoring an imported Company `.xlsx` Template (`project.meta.excelTemplate`) or built-in ISO B4 defaults.
 */
export function solveStationPages(station, project, maxStepsPerPage = MAX_CELLS_PER_PAGE) {
  const printFormat = resolvePrintFormat(project?.meta);
  const templateMetrics = resolveSheetTemplateMetrics(project?.meta);
  const pagePreset = {
    id: templateMetrics.hasCustomTemplate ? 'CUSTOM_XLSX_TEMPLATE' : printFormat.presetId,
    label: templateMetrics.hasCustomTemplate
      ? `${templateMetrics.sourceSheetName} (${templateMetrics.paperName})`
      : `${printFormat.paperWidthMm} × ${printFormat.paperHeightMm} mm`,
    widthMm: printFormat.paperWidthMm,
    heightMm: printFormat.paperHeightMm,
    aspect: templateMetrics.aspect || printFormat.paperWidthMm / Math.max(1, printFormat.paperHeightMm)
  };
  const bomAndTools = aggregateStationBomAndTools(station);
  const metrics = computeStationMetrics(station, project);
  const activeLangs = resolveActiveLangOrder(project?.meta);

  const allSteps = station.steps || [];
  const pageChunks = paginateStepsIntoSequentialSlots(allSteps, maxStepsPerPage);
  const totalPages = pageChunks.length;

  const bodyLastRow = Math.max(20, templateMetrics.signoffRow - 1);
  const bodyBudgetPt = Math.max(220, templateMetrics.bodyTotalPt);
  const tblRowHtPt = templateMetrics.tblRowHtPt || EXCEL_TBL_ROW_HT_PT;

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
    const workspaceEndRow = Math.max(20, bodyLastRow - pageBomTools.totalTableRows);
    const totalWsRows = workspaceEndRow - workspaceStartRow + 1;

    let wsRowHeightsPt;
    if (templateMetrics.hasCustomTemplate && templateMetrics.bodyRowsPt.length >= totalWsRows) {
      const baseSlice = templateMetrics.bodyRowsPt.slice(0, totalWsRows);
      if (pageBomTools.totalTableRows === 0) {
        wsRowHeightsPt = baseSlice.map((h) => Number(h.toFixed(2)));
      } else {
        const targetWsPt = Math.max(120, bodyBudgetPt - pageBomTools.totalTableRows * tblRowHtPt);
        const rawSum = baseSlice.reduce((a, b) => a + b, 0) || 1;
        const ratio = targetWsPt / rawSum;
        wsRowHeightsPt = baseSlice.map((h) => Number(Math.max(4.5, h * ratio).toFixed(2)));
      }
    } else {
      const avgHt = Number(
        Math.max(6.5, (bodyBudgetPt - pageBomTools.totalTableRows * tblRowHtPt) / totalWsRows).toFixed(2)
      );
      wsRowHeightsPt = new Array(totalWsRows).fill(avgHt);
    }

    const wsWidthPt = templateMetrics.totalWidthPt;
    const wsHeightPt = Number(wsRowHeightsPt.reduce((a, b) => a + b, 0).toFixed(2));
    const wsRowHeightPt = Number((wsHeightPt / Math.max(1, totalWsRows)).toFixed(2));

    const stepDescriptors = [];
    const standaloneOkNgEntries = [];

    for (const stp of stepsOnPage) {
      const mainSubs = (stp.subItems || []).filter((s) => !isOkNgRole(s.role));
      const okNgSubs = (stp.subItems || [])
        .filter((s) => isOkNgRole(s.role))
        .sort((a, b) => (a.role === 'OK_SAMPLE' ? 0 : 1) - (b.role === 'OK_SAMPLE' ? 0 : 1));

      if (mainSubs.length > 0) {
        stepDescriptors.push({
          step: stp,
          mainSubs,
          groupedOkNgItems: okNgSubs.map((sub) => ({ sub, stepId: stp.stepId })),
          compiled: compileStepContent(stp, project)
        });
      } else {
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
      wsHeightPt,
      templateMetrics.textBoxBaseFontPt || 11
    );

    const hdrLangs = activeLangs.length <= 2 ? activeLangs : ['zh', 'vi'];
    const stDescParts = hdrLangs.map((lg) => station.stationTitle?.[lg]).filter(Boolean);

    return {
      pageNo,
      totalPages,
      pageLabel: `${pageNo}/${totalPages}`,
      pagePreset,
      printFormat,
      templateMetrics,
      wsRowHeightPt,
      wsRowHeightsPt,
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
