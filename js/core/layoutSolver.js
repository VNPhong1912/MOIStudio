/**
 * layoutSolver.js
 * Deterministic Invariant-Slot Spatial Layout Solver for ISO B4 Landscape (250 x 353 mm -> 353mm wide x 250mm high)
 * matching `Mẫu MOI mới` (A1:S54 + Row 55 Sign-off):
 * - Fixed Invariant Photo Slots (up to 10 Grid Slots per page, e.g. 2 rows x 5 columns):
 *   * Every action photo (`SubMedia`, non-OK/NG) occupies strictly 1 invariant photo slot (`slotW x imgH`).
 *   * Grouping (`nhóm lvl`) or splitting Steps NEVER resizes, shrinks, or deforms any photo (`0%` delta) —
 *     it ONLY merges or stretches the `Floating TextBox` directly beneath the Step's photos!
 *   * OK / NG reference photos consolidate together into 1 single Grid Slot (up to 4 small photos per OK/NG cell,
 *     arranged 1x1, 2x1, or 2x2 without a TextBox).
 *   * Steps whose TextBox is deleted / set to `Empty` (`hasTextBox === false`) emit `textBoxRect: null`
 *     (omitting the box completely on Web and in `.xlsx` while keeping photo slot dimensions 100% unchanged).
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';
import { isOkNgRole } from './schema.js';
import { resolveActiveLangOrder } from './labelRegistry.js';

export const MAX_CELLS_PER_PAGE = 10;
export const MAX_OK_NG_PER_CELL = 4;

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

// Physical Excel B4 Workspace Reference (19 cols A..S * 57.75pt = 1097.25pt wide; 13.5pt per workspace row)
export const EXCEL_WS_WIDTH_PT = 19 * 57.75;
export const EXCEL_WS_ROW_HT_PT = 13.5;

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
  const safeW = Math.max(48, innerWidthPt);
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

  const lineHeightPt = fontSizePt * 1.31;
  const paraGapPt = Math.max(0, activeLines.length - 1) * 1.6;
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

  const normalLR = 4.8;
  const normalTB = 3.2;
  const tightLR = 2.6;
  const tightTB = 1.6;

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
  const innerTightW = Math.max(44, boxWidthPt - tightLR * 2);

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
 * Arrange 1..4 small OK/NG reference photos inside a single Grid Slot `cellRect = { x, y, w, h }`.
 * - 1 photo  -> top-aligned box matching the row's standard photo height `imgH`
 * - 2 photos -> 2x1 vertical stack (OK top, NG bottom) or 1x2 horizontal split if ultra-wide
 * - 3..4 photos -> crisp 2x2 mini-grid inside the single slot
 */
function layoutOkNgMiniPhotosInCell(items, cellRect, imgH, wsAspect = 1.69) {
  const { x: cx, y: cy, w: cw, h: ch } = cellRect;
  const n = items.length;
  if (n === 0) return [];

  if (n === 1) {
    return [
      {
        sub: items[0].sub,
        stepId: items[0].stepId,
        rect: { x: cx, y: cy, w: cw, h: imgH }
      }
    ];
  }

  const cellPhysAspect = (cw * wsAspect) / Math.max(1e-5, ch);
  if (n === 2) {
    if (cellPhysAspect > 1.75) {
      const hGap = 0.007;
      const subW = (cw - hGap) / 2;
      return items.map((it, idx) => ({
        sub: it.sub,
        stepId: it.stepId,
        rect: {
          x: cx + idx * (subW + hGap),
          y: cy,
          w: subW,
          h: imgH
        }
      }));
    }
    const vGap = 0.014;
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

  // 3 or 4 OK/NG photos -> 2x2 mini-grid inside this single slot
  const hGap = 0.006;
  const vGap = 0.012;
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

/**
 * Invariant-Slot Page Grid Solver:
 * - Total slots `S` = (count of all non-OK/NG action photos on page) + (count of 4-up OK/NG cells).
 * - `numRows` (1 or 2), `gridCols` (1..5), `slotW`, and `imgH` depend STRICTLY on `S` and `baseLangCount` —
 *   NEVER on whether photos are grouped into multi-photo Steps or have deleted TextBoxes!
 * - Grouping Steps ONLY spans the `Floating TextBox` across the bottom of that Step's contiguous photo slots.
 */
function layoutInvariantSlotGrid(
  mainStepEntries,
  okNgEntries,
  zoneRect,
  baseLangCount = 3,
  wsWidthPt = EXCEL_WS_WIDTH_PT,
  wsHeightPt = 48 * EXCEL_WS_ROW_HT_PT
) {
  const { x: zx, y: zy, w: zw, h: zh } = zoneRect;
  const wsAspect = wsWidthPt / Math.max(1, wsHeightPt);

  // Consolidate OK/NG photos into 4-up cells (1 cell holds up to 4 small OK/NG photos)
  const okNgCellGroups = [];
  for (let i = 0; i < okNgEntries.length; i += MAX_OK_NG_PER_CELL) {
    okNgCellGroups.push(okNgEntries.slice(i, i + MAX_OK_NG_PER_CELL));
  }

  const totalActionPhotos = mainStepEntries.reduce((sum, e) => sum + e.mainSubs.length, 0);
  const totalSlots = totalActionPhotos + okNgCellGroups.length;
  if (totalSlots === 0) {
    return { clusters: [], okNgRects: [], okNgCells: [] };
  }

  // Grid geometry depends ONLY on `totalSlots` and `baseLangCount` -> 100% invariant photo dimensions!
  const numRows = totalSlots >= 4 ? 2 : 1;
  const gridCols = numRows === 1 ? totalSlots : Math.ceil(totalSlots / 2);
  const colGap = totalSlots >= 8 ? 0.013 : 0.016;
  const rowGap = 0.028;

  let usableGridW = zw;
  if (numRows === 1 && zw > 0.75) {
    if (totalSlots === 1) usableGridW = zw * 0.54;
    else if (totalSlots === 2) usableGridW = zw * 0.82;
  }

  const slotW = (usableGridW - colGap * Math.max(0, gridCols - 1)) / Math.max(1, gridCols);
  const effectiveZoneH = numRows === 1 ? Math.min(zh, 0.68) : zh;
  const rowH = (effectiveZoneH - rowGap * (numRows - 1)) / numRows;

  const lineCount = Math.max(1, baseLangCount);
  const textFrac =
    numRows === 1
      ? Math.min(0.36, Math.max(0.24, 0.12 + lineCount * 0.065))
      : Math.min(0.38, Math.max(0.27, 0.14 + lineCount * 0.07));
  const innerGap = 0.011;
  const imgH = rowH * (1 - textFrac) - innerGap;
  const txtH = rowH - imgH - innerGap;

  // Build ordered logical groups of slots (each Step has `k` photo slots; each OK/NG cell has `1` slot)
  const logicalGroups = [
    ...mainStepEntries.map((entry, idx) => ({
      kind: 'STEP',
      groupKey: `STEP_${idx}`,
      entry,
      slotCount: entry.mainSubs.length
    })),
    ...okNgCellGroups.map((items, idx) => ({
      kind: 'OK_NG',
      groupKey: `OKNG_${idx}`,
      items,
      slotCount: 1
    }))
  ];

  // Assign each slot to (rowIdx, colIdx) inside [0..numRows-1] x [0..gridCols-1].
  // When numRows === 2 and Row 1 has slack (e.g. totalSlots = 5, 7, 9), if a multi-photo Step at the end of Row 0
  // would split across rows AND wrapping it whole onto Row 1 fits within `gridCols`, wrap it cleanly to Row 1!
  const rowAssignments = Array.from({ length: numRows }, () => []);
  let remainingTotalSlots = totalSlots;

  for (const grp of logicalGroups) {
    if (numRows === 1) {
      for (let s = 0; s < grp.slotCount; s += 1) {
        rowAssignments[0].push({ grp, subIdx: s });
      }
      remainingTotalSlots -= grp.slotCount;
      continue;
    }

    const r0Used = rowAssignments[0].length;
    const r0Free = gridCols - r0Used;

    if (r0Free >= grp.slotCount) {
      // Whole group fits contiguously on Row 0
      for (let s = 0; s < grp.slotCount; s += 1) {
        rowAssignments[0].push({ grp, subIdx: s });
      }
    } else if (
      r0Used > 0 &&
      grp.slotCount <= gridCols &&
      rowAssignments[1].length + remainingTotalSlots <= gridCols
    ) {
      // Row 1 has enough slack to keep this entire multi-photo Step contiguous on Row 1 without changing slotW!
      for (let s = 0; s < grp.slotCount; s += 1) {
        rowAssignments[1].push({ grp, subIdx: s });
      }
    } else {
      // Fill remaining columns of Row 0, then continue onto Row 1
      for (let s = 0; s < grp.slotCount; s += 1) {
        if (rowAssignments[0].length < gridCols) {
          rowAssignments[0].push({ grp, subIdx: s });
        } else {
          rowAssignments[1].push({ grp, subIdx: s });
        }
      }
    }

    remainingTotalSlots -= grp.slotCount;
  }

  // Compute exact coordinates for every assigned slot
  const stepPlacements = new Map();
  const okNgRects = [];
  const okNgCells = [];

  rowAssignments.forEach((rowSlots, rIdx) => {
    const ry = zy + rIdx * (rowH + rowGap);
    rowSlots.forEach((slotToken, cIdx) => {
      const sx = zx + cIdx * (slotW + colGap);
      const { grp, subIdx } = slotToken;

      if (grp.kind === 'STEP') {
        if (!stepPlacements.has(grp.groupKey)) {
          stepPlacements.set(grp.groupKey, {
            entry: grp.entry,
            photoRects: [],
            byRow: new Map()
          });
        }
        const rec = stepPlacements.get(grp.groupKey);
        const sub = grp.entry.mainSubs[subIdx];
        const pRect = { x: sx, y: ry, w: slotW, h: imgH };
        rec.photoRects.push({
          sub,
          stepId: grp.entry.step.stepId,
          rowIndex: rIdx,
          colIndex: cIdx,
          rect: pRect
        });
        if (!rec.byRow.has(rIdx)) rec.byRow.set(rIdx, []);
        rec.byRow.get(rIdx).push(pRect);
      } else {
        const cellRect = { x: sx, y: ry, w: slotW, h: rowH };
        const miniRects = layoutOkNgMiniPhotosInCell(grp.items, cellRect, imgH, wsAspect);
        okNgCells.push({ cellRect, items: miniRects });
        okNgRects.push(...miniRects);
      }
    });
  });

  // Build final Step clusters: span Floating TextBox across the bottom of all photos in that Step!
  const placedClusters = [];
  for (const grp of logicalGroups) {
    if (grp.kind !== 'STEP') continue;
    const rec = stepPlacements.get(grp.groupKey);
    if (!rec || rec.photoRects.length === 0) continue;

    const item = rec.entry;
    const hasTextBox = Boolean(item.compiled.lines && item.compiled.lines.length > 0);

    // Choose the widest contiguous row segment of this Step for its unified Floating TextBox
    // (When all photos sit on the same row — 99% of cases — this spans from P.X.1.left to P.X.K.right!)
    let chosenRowIdx = 0;
    let chosenRowRects = [];
    for (const [rIdx, rList] of rec.byRow.entries()) {
      if (rList.length >= chosenRowRects.length) {
        chosenRowIdx = rIdx;
        chosenRowRects = rList;
      }
    }

    const firstR = chosenRowRects[0];
    const lastR = chosenRowRects[chosenRowRects.length - 1];
    const spanX = firstR.x;
    const spanW = lastR.x + lastR.w - firstR.x;
    const spanRy = zy + chosenRowIdx * (rowH + rowGap);

    const textBoxRect = hasTextBox
      ? {
          x: spanX,
          y: spanRy + imgH + innerGap,
          w: spanW,
          h: txtH
        }
      : null;

    const textFit = hasTextBox
      ? solveTextBoxFit(item.compiled.lines, spanW * wsWidthPt, txtH * wsHeightPt, 11, 7.5)
      : { fontSizePt: 11, tightMargins: false, wrappedLines: 0 };

    // Bounding box of the cluster across its photos (+ textBox if present)
    const minPx = Math.min(...rec.photoRects.map((p) => p.rect.x));
    const maxPx = Math.max(...rec.photoRects.map((p) => p.rect.x + p.rect.w));
    const minPy = Math.min(...rec.photoRects.map((p) => p.rect.y));
    const maxPy = Math.max(
      ...rec.photoRects.map((p) => p.rect.y + p.rect.h),
      textBoxRect ? textBoxRect.y + textBoxRect.h : 0
    );

    placedClusters.push({
      step: item.step,
      compiled: item.compiled,
      hasTextBox,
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
      imageHeightPct: Math.round((1 - textFrac) * 100)
    });
  }

  return { clusters: placedClusters, okNgRects, okNgCells };
}

/**
 * Paginate station steps so each ISO B4 page holds up to `maxSlotsPerPage` (default 10) invariant slots,
 * where each non-OK/NG action photo counts as 1 slot and up to 4 OK/NG photos consolidate into 1 slot.
 * Because `1 + 1 === 2`, merging or splitting Steps on a page NEVER changes its slot count!
 */
function paginateStepsIntoInvariantSlots(allSteps, maxSlotsPerPage = MAX_CELLS_PER_PAGE) {
  if (!allSteps || allSteps.length === 0) return [[]];
  const cap = Math.max(1, Number(maxSlotsPerPage) || MAX_CELLS_PER_PAGE);

  // Split any single mega-step having > cap action photos into virtual slices so no page ever exceeds `cap` slots
  const normalizedSteps = [];
  for (const stp of allSteps) {
    const subs = stp.subItems || [];
    const mainSubs = subs.filter((s) => !isOkNgRole(s.role));
    const okNgSubs = subs.filter((s) => isOkNgRole(s.role));

    if (mainSubs.length <= cap) {
      normalizedSteps.push(stp);
    } else {
      for (let i = 0; i < mainSubs.length; i += cap) {
        normalizedSteps.push({
          ...stp,
          subItems: [
            ...mainSubs.slice(i, i + cap),
            ...(i + cap >= mainSubs.length ? okNgSubs : [])
          ]
        });
      }
    }
  }

  const pages = [];
  let curSteps = [];
  let curActionSlots = 0;
  let curOkNgPhotos = 0;

  for (const stp of normalizedSteps) {
    const subs = stp.subItems || [];
    const addAction = subs.filter((s) => !isOkNgRole(s.role)).length;
    const addOkNg = subs.filter((s) => isOkNgRole(s.role)).length;

    const nextAction = curActionSlots + addAction;
    const nextOkNg = curOkNgPhotos + addOkNg;
    const nextOkNgCells = nextOkNg > 0 ? Math.ceil(nextOkNg / MAX_OK_NG_PER_CELL) : 0;
    const nextTotalSlots = nextAction + nextOkNgCells;

    if (curSteps.length > 0 && nextTotalSlots > cap) {
      pages.push(curSteps);
      curSteps = [stp];
      curActionSlots = addAction;
      curOkNgPhotos = addOkNg;
    } else {
      curSteps.push(stp);
      curActionSlots = nextAction;
      curOkNgPhotos = nextOkNg;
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
  const baseLangCount = Math.max(1, activeLangs.length);

  const allSteps = station.steps || [];
  const pageChunks = paginateStepsIntoInvariantSlots(allSteps, maxStepsPerPage);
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
    const wsWidthPt = EXCEL_WS_WIDTH_PT;
    const wsHeightPt = totalWsRows * EXCEL_WS_ROW_HT_PT;

    const mainStepEntries = [];
    const okNgEntries = [];

    for (const stp of stepsOnPage) {
      const mainSubs = (stp.subItems || []).filter((s) => !isOkNgRole(s.role));
      const okNgSubs = (stp.subItems || []).filter((s) => isOkNgRole(s.role));

      for (const refSub of okNgSubs) {
        okNgEntries.push({ sub: refSub, stepId: stp.stepId });
      }

      if (mainSubs.length > 0) {
        mainStepEntries.push({
          step: stp,
          mainSubs,
          compiled: compileStepContent(stp, project)
        });
      }
    }

    // Sort OK before NG inside the consolidated OK/NG cell(s)
    okNgEntries.sort((a, b) => {
      const rankA = a.sub.role === 'OK_SAMPLE' ? 0 : 1;
      const rankB = b.sub.role === 'OK_SAMPLE' ? 0 : 1;
      return rankA - rankB;
    });

    const padX = 0.012;
    const padY = 0.016;

    const { clusters, okNgRects, okNgCells } = layoutInvariantSlotGrid(
      mainStepEntries,
      okNgEntries,
      {
        x: padX,
        y: padY,
        w: 1 - padX * 2,
        h: 1 - padY * 2
      },
      baseLangCount,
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
