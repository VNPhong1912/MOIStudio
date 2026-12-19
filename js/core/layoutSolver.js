/**
 * layoutSolver.js
 * Deterministic Spatial Layout Solver for ISO B4 Landscape (250 x 353 mm -> 353mm wide x 250mm high)
 * matching `Mẫu MOI mới` (A1:S54 + Row 55 Sign-off):
 * - Up to 10 Grid Cells (10 bộ ảnh & Floating TextBox, e.g. 2 rows x 5 columns) per ISO B4 page
 * - Consolidates OK / NG reference photos together into 1 single Grid Cell (up to 4 small photos per OK/NG cell:
 *   1 photo -> single box, 2 photos -> 2x1 vertical stack, 3..4 photos -> 2x2 mini-grid, without a TextBox)
 * - Column-locked balanced row alignment so partial second rows (e.g. 3+2, 4+3, 5+4) align cleanly with row 1 columns
 * - Packages each Step's trilingual instructions into a dedicated Floating TextBox directly beneath its photos
 *   with automatic anti-overflow font step-down (11pt -> min 7.5pt) when text is dense
 * - Dynamically hides Tools/BOM tables when empty so photos receive 100% of A7:S54.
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
 * Arrange 1..4 small OK/NG reference photos inside a single Grid Cell `cellRect = { x, y, w, h }`.
 * - 1 photo  -> top-aligned clean box matching adjacent step photo band (~68% of cell height)
 * - 2 photos -> 2x1 vertical stack (OK top, NG bottom) or 1x2 horizontal split if ultra-wide
 * - 3..4 photos -> crisp 2x2 mini-grid inside the single cell
 */
function layoutOkNgMiniPhotosInCell(items, cellRect, wsAspect = 1.69) {
  const { x: cx, y: cy, w: cw, h: ch } = cellRect;
  const n = items.length;
  if (n === 0) return [];

  if (n === 1) {
    return [
      {
        sub: items[0].sub,
        stepId: items[0].stepId,
        rect: { x: cx, y: cy, w: cw, h: ch * 0.68 }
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
          h: ch * 0.72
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

  // 3 or 4 OK/NG photos -> 2x2 mini-grid inside this single cell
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
 * Pack unified grid cells (Step+TextBox clusters + consolidated OK/NG 4-up cells, up to 10 cells/page)
 * into 1 or 2 column-locked rows inside `zoneRect`.
 */
function layoutUnifiedPageGrid(
  mainStepEntries,
  okNgEntries,
  zoneRect,
  wsWidthPt = EXCEL_WS_WIDTH_PT,
  wsHeightPt = 48 * EXCEL_WS_ROW_HT_PT
) {
  const { x: zx, y: zy, w: zw, h: zh } = zoneRect;
  const wsAspect = wsWidthPt / Math.max(1, wsHeightPt);

  // Group OK/NG photos into consolidated cells of max 4 small photos per cell
  const okNgCellGroups = [];
  for (let i = 0; i < okNgEntries.length; i += MAX_OK_NG_PER_CELL) {
    okNgCellGroups.push(okNgEntries.slice(i, i + MAX_OK_NG_PER_CELL));
  }

  const totalCells = mainStepEntries.length + okNgCellGroups.length;
  if (totalCells === 0) {
    return { clusters: [], okNgRects: [], okNgCells: [] };
  }

  const computeStepCellWeight = (photoCount) => {
    const n = Math.max(1, photoCount);
    if (n === 1) return 1;
    if (totalCells <= 3) return Math.min(3, n);
    if (totalCells <= 6) return Math.min(2.1, 1 + (n - 1) * 0.65);
    return Math.min(1.55, 1 + (n - 1) * 0.4);
  };

  const gridCells = [
    ...mainStepEntries.map((entry) => ({
      kind: 'STEP_CLUSTER',
      entry,
      weight: computeStepCellWeight(entry.mainSubs.length)
    })),
    ...okNgCellGroups.map((group, gIdx) => ({
      kind: 'OK_NG_CELL',
      items: group,
      groupIndex: gIdx,
      weight: 1
    }))
  ];

  const totalWeight = gridCells.reduce((a, c) => a + c.weight, 0);
  const numRows = totalCells >= 4 || (totalCells > 1 && totalWeight > 3.6) ? 2 : 1;

  const rows = [];
  if (numRows === 1) {
    rows.push(gridCells);
  } else {
    const maxPerRow = Math.max(5, Math.ceil(gridCells.length / 2));
    const targetHalfW = totalWeight / 2;
    const row1 = [];
    const row2 = [];
    let accW = 0;

    gridCells.forEach((cell, idx) => {
      const remaining = gridCells.length - idx;
      const mustMoveToRow2 = row1.length >= maxPerRow;
      const mustKeepRoomForRow2 = idx === gridCells.length - 1 && row2.length === 0;
      const row2WouldOverflow = remaining > maxPerRow;

      if (
        !mustMoveToRow2 &&
        !mustKeepRoomForRow2 &&
        (row1.length === 0 || row2WouldOverflow || accW + cell.weight * 0.5 <= targetHalfW + 1e-6)
      ) {
        row1.push(cell);
        accW += cell.weight;
      } else {
        row2.push(cell);
      }
    });

    rows.push(row1);
    if (row2.length > 0) rows.push(row2);
  }

  const actualRows = rows.length;
  const rowGap = 0.028;
  // When only 1 row exists, cap height to natural 68% of workspace so photos & TextBox stay crisp
  const effectiveZoneH = actualRows === 1 ? Math.min(zh, 0.68) : zh;
  const rowH = (effectiveZoneH - rowGap * (actualRows - 1)) / actualRows;
  const colGap = totalCells >= 8 ? 0.013 : 0.016;

  // Determine widest row's unit weight width so partial second rows (3+2, 4+3, 5+4) column-align cleanly with Row 1
  let widestRowInfo = { count: 1, weight: 1 };
  for (const rItems of rows) {
    const rw = rItems.reduce((a, c) => a + c.weight, 0);
    if (rw > widestRowInfo.weight) {
      widestRowInfo = { count: rItems.length, weight: rw };
    }
  }
  const refUnitWeightW =
    (zw - colGap * Math.max(0, widestRowInfo.count - 1)) / Math.max(1, widestRowInfo.weight);

  const placedClusters = [];
  const okNgRects = [];
  const okNgCells = [];

  rows.forEach((rowItems, rIdx) => {
    const rowWeight = rowItems.reduce((a, c) => a + c.weight, 0);
    let usableRowW = zw;

    if (actualRows === 1) {
      if (rowItems.length === 1 && rowWeight <= 1.05 && zw > 0.75) {
        usableRowW = zw * 0.54;
      } else if (rowItems.length === 2 && rowWeight <= 2.05 && zw > 0.75) {
        usableRowW = zw * 0.82;
      }
    } else if (rowWeight < widestRowInfo.weight - 1e-5) {
      const naturalW = rowWeight * refUnitWeightW + colGap * Math.max(0, rowItems.length - 1);
      usableRowW = Math.min(zw, naturalW);
    }

    const availW = Math.max(0.1, usableRowW - colGap * Math.max(0, rowItems.length - 1));
    const ry = zy + rIdx * (rowH + rowGap);

    let curX = zx;
    for (const cell of rowItems) {
      const cw = availW * (cell.weight / Math.max(1e-5, rowWeight));
      const cellRect = { x: curX, y: ry, w: cw, h: rowH };

      if (cell.kind === 'STEP_CLUSTER') {
        const item = cell.entry;
        const lineCount = Math.max(1, item.compiled.lines.length);
        const textFrac =
          actualRows === 1
            ? Math.min(0.36, Math.max(0.24, 0.12 + lineCount * 0.065))
            : Math.min(0.38, Math.max(0.27, 0.14 + lineCount * 0.07));
        const innerGap = 0.011;
        const imgH = rowH * (1 - textFrac) - innerGap;
        const txtH = rowH - imgH - innerGap;

        const nPhotos = item.mainSubs.length;
        const subGap = 0.006;
        const singlePhotoW = (cw - subGap * (nPhotos - 1)) / nPhotos;
        const photoRects = item.mainSubs.map((sub, pIdx) => ({
          sub,
          stepId: item.step.stepId,
          rect: {
            x: curX + pIdx * (singlePhotoW + subGap),
            y: ry,
            w: singlePhotoW,
            h: imgH
          }
        }));

        const textBoxRect = {
          x: curX,
          y: ry + imgH + innerGap,
          w: cw,
          h: txtH
        };

        const textFit = solveTextBoxFit(
          item.compiled.lines,
          cw * wsWidthPt,
          txtH * wsHeightPt,
          11,
          7.5
        );

        placedClusters.push({
          step: item.step,
          compiled: item.compiled,
          clusterRect: cellRect,
          photoRects,
          textBoxRect,
          fontSizePt: textFit.fontSizePt,
          tightMargins: textFit.tightMargins,
          wrappedLines: textFit.wrappedLines,
          imageHeightPct: Math.round((1 - textFrac) * 100)
        });
      } else {
        // Consolidated OK/NG Cell (occupies 1 cell, up to 4 small photos inside)
        const miniRects = layoutOkNgMiniPhotosInCell(cell.items, cellRect, wsAspect);
        okNgCells.push({
          cellRect,
          items: miniRects
        });
        okNgRects.push(...miniRects);
      }

      curX += cw + colGap;
    }
  });

  return { clusters: placedClusters, okNgRects, okNgCells };
}

/**
 * Paginate station steps so each ISO B4 page holds up to `maxCellsPerPage` (default 10) unified cells,
 * where each Step+TextBox cluster counts as 1 cell and up to 4 OK/NG photos consolidate into 1 cell.
 */
function paginateStepsIntoCells(allSteps, maxCellsPerPage = MAX_CELLS_PER_PAGE) {
  if (!allSteps || allSteps.length === 0) return [[]];
  const cap = Math.max(1, Number(maxCellsPerPage) || MAX_CELLS_PER_PAGE);

  const pages = [];
  let curSteps = [];
  let curMainClusters = 0;
  let curOkNgPhotos = 0;

  for (const stp of allSteps) {
    const subs = stp.subItems || [];
    const addMain = subs.some((s) => !isOkNgRole(s.role)) ? 1 : 0;
    const addOkNg = subs.filter((s) => isOkNgRole(s.role)).length;

    const nextMain = curMainClusters + addMain;
    const nextOkNg = curOkNgPhotos + addOkNg;
    const nextOkNgCells = nextOkNg > 0 ? Math.ceil(nextOkNg / MAX_OK_NG_PER_CELL) : 0;
    const nextTotalCells = nextMain + nextOkNgCells;

    if (curSteps.length > 0 && nextTotalCells > cap) {
      pages.push(curSteps);
      curSteps = [stp];
      curMainClusters = addMain;
      curOkNgPhotos = addOkNg;
    } else {
      curSteps.push(stp);
      curMainClusters = nextMain;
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

  const allSteps = station.steps || [];
  const pageChunks = paginateStepsIntoCells(allSteps, maxStepsPerPage);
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

    const { clusters, okNgRects, okNgCells } = layoutUnifiedPageGrid(
      mainStepEntries,
      okNgEntries,
      {
        x: padX,
        y: padY,
        w: 1 - padX * 2,
        h: 1 - padY * 2
      },
      wsWidthPt,
      wsHeightPt
    );

    const activeLangs = resolveActiveLangOrder(project?.meta);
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
