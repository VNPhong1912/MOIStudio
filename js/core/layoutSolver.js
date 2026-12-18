/**
 * layoutSolver.js
 * Deterministic Spatial Layout Solver for ISO B4 Landscape (250 x 353 mm -> 353mm wide x 250mm high)
 * matching `Mẫu MOI mới` (A1:S54 + Row 55 Sign-off):
 * - Separates main action photos (STEP X, P.X.1, P.X.2...) from OK / NG comparison photos
 * - Packs Step clusters with proportional column weighting (2-photo step gets 2x width of 1-photo step)
 * - Packages each Step's trilingual instructions into a dedicated Floating TextBox directly beneath its photos
 *   with automatic anti-overflow font step-down (11pt -> min 7.5pt) when text is dense
 * - Stacks OK (top, green corner) and NG (bottom, red corner) in a right-hand comparison column without a TextBox
 * - Dynamically hides Tools/BOM tables when empty so photos receive 100% of A7:S54.
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';
import { isOkNgRole } from './schema.js';
import { resolveActiveLangOrder } from './labelRegistry.js';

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

// Physical Excel B4 Workspace Reference (19 cols A..S * 54.0pt = 1026pt wide; 13.5pt per workspace row)
export const EXCEL_WS_WIDTH_PT = 19 * 54.0;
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
 * Pack weighted step entries into 1 or 2 balanced rows inside [x0 .. x0 + zoneW, y0 .. y0 + zoneH].
 */
function layoutWeightedStepClusters(stepEntries, zoneRect, wsWidthPt = EXCEL_WS_WIDTH_PT, wsHeightPt = 48 * EXCEL_WS_ROW_HT_PT) {
  const { x: zx, y: zy, w: zw, h: zh } = zoneRect;
  if (stepEntries.length === 0) return [];

  const totalWeight = stepEntries.reduce((a, e) => a + e.weight, 0);
  const numRows = stepEntries.length > 1 && totalWeight > 3 ? 2 : 1;

  const rows = [];
  if (numRows === 1) {
    rows.push(stepEntries);
  } else {
    const targetHalf = totalWeight / 2;
    const row1 = [];
    const row2 = [];
    let acc = 0;
    stepEntries.forEach((entry, idx) => {
      if (row1.length === 0 || (acc + entry.weight <= Math.ceil(targetHalf) && idx < stepEntries.length - 1)) {
        row1.push(entry);
        acc += entry.weight;
      } else {
        row2.push(entry);
      }
    });
    rows.push(row1);
    if (row2.length > 0) rows.push(row2);
  }

  const actualRows = rows.length;
  const rowGap = 0.032;
  // When only 1 row of steps exists, cap height to natural ~68% of workspace so photos & floating textbox stay crisp (not stretched to bottom)
  const effectiveZoneH = actualRows === 1 ? Math.min(zh, 0.68) : zh;
  const rowH = (effectiveZoneH - rowGap * (actualRows - 1)) / actualRows;
  const colGap = 0.018;

  const placedClusters = [];

  rows.forEach((rowItems, rIdx) => {
    const rowWeight = rowItems.reduce((a, e) => a + e.weight, 0);
    // When single cluster in a single row without filling full width, cap width cleanly if 1 single photo
    const usableRowW =
      actualRows === 1 && rowWeight === 1 && zw > 0.75 ? zw * 0.56 : zw;
    const availW = usableRowW - colGap * (rowItems.length - 1);
    const ry = zy + rIdx * (rowH + rowGap);

    let curX = zx;
    for (const item of rowItems) {
      const cw = availW * (item.weight / rowWeight);
      const lineCount = Math.max(1, item.compiled.lines.length);
      // Image-first vertical split: media strip on top, Floating TextBox directly underneath
      const textFrac = actualRows === 1
        ? Math.min(0.36, Math.max(0.24, 0.12 + lineCount * 0.065))
        : Math.min(0.38, Math.max(0.27, 0.14 + lineCount * 0.07));
      const innerGap = 0.012;
      const imgH = rowH * (1 - textFrac) - innerGap;
      const txtH = rowH - imgH - innerGap;

      // Arrange mainSubs side-by-side inside [curX, ry, cw, imgH]
      const nPhotos = item.mainSubs.length;
      const subGap = 0.007;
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
        clusterRect: { x: curX, y: ry, w: cw, h: rowH },
        photoRects,
        textBoxRect,
        fontSizePt: textFit.fontSizePt,
        tightMargins: textFit.tightMargins,
        wrappedLines: textFit.wrappedLines,
        imageHeightPct: Math.round((1 - textFrac) * 100)
      });

      curX += cw + colGap;
    }
  });

  return placedClusters;
}

/**
 * Solve complete visual & Excel A1:S55 layout descriptors for a Station's MOI page(s).
 */
export function solveStationPages(station, project, maxStepsPerPage = 8) {
  const pagePreset = PAGE_PRESETS.ISO_B4_LANDSCAPE;
  const bomAndTools = aggregateStationBomAndTools(station);
  const metrics = computeStationMetrics(station, project);

  const allSteps = station.steps || [];
  const pageChunks = [];
  if (allSteps.length === 0) {
    pageChunks.push([]);
  } else {
    for (let i = 0; i < allSteps.length; i += maxStepsPerPage) {
      pageChunks.push(allSteps.slice(i + 0, i + maxStepsPerPage));
    }
  }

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

    // Separate Main Step photos vs OK/NG reference photos on this page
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
          compiled: compileStepContent(stp, project),
          weight: Math.min(3, Math.max(1, mainSubs.length))
        });
      }
    }

    // Sort OK before NG in vertical comparison column
    okNgEntries.sort((a, b) => {
      const rankA = a.sub.role === 'OK_SAMPLE' ? 0 : 1;
      const rankB = b.sub.role === 'OK_SAMPLE' ? 0 : 1;
      return rankA - rankB;
    });

    const padX = 0.012;
    const padY = 0.016;
    const hasOkNgCol = okNgEntries.length > 0;
    const okColW = hasOkNgCol ? (mainStepEntries.length > 0 ? 0.275 : 0.45) : 0;
    const colSplitGap = hasOkNgCol && mainStepEntries.length > 0 ? 0.025 : 0;
    const mainZoneW = 1 - padX * 2 - okColW - colSplitGap;

    const clusters = layoutWeightedStepClusters(
      mainStepEntries,
      {
        x: padX,
        y: padY,
        w: Math.max(0.2, mainZoneW),
        h: 1 - padY * 2
      },
      wsWidthPt,
      wsHeightPt
    );

    // Place OK / NG vertical comparison stack on the right (no TextBox!)
    const okNgRects = [];
    if (hasOkNgCol) {
      const ox = 1 - padX - okColW;
      const nRefs = okNgEntries.length;
      const vGap = 0.045;
      const maxSingleH = nRefs === 1 ? 0.42 : Math.min(0.41, (1 - padY * 2 - vGap * (nRefs - 1)) / nRefs);
      okNgEntries.forEach((item, idx) => {
        okNgRects.push({
          sub: item.sub,
          stepId: item.stepId,
          rect: {
            x: ox,
            y: padY + idx * (maxSingleH + vGap),
            w: okColW,
            h: maxSingleH
          }
        });
      });
    }

    // Station multi-line description matching `Mẫu MOI mới`
    const activeLangs = resolveActiveLangOrder(project?.meta);
    const hdrLangs = activeLangs.length <= 2 ? activeLangs : ['zh', 'vi'];
    const stDescParts = hdrLangs.map((lg) => station.stationTitle?.[lg]).filter(Boolean);

    return {
      pageNo,
      totalPages,
      pageLabel: `${pageNo}/${totalPages}`,
      pagePreset,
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
      // Legacy-compatible `cells` alias + spatial `clusters` & `okNgRects`
      cells: clusters,
      clusters,
      okNgRects,
      // Exact Excel row allocation on A1:S55:
      // Rows 1..6 = Header, Rows 7..(54 - totalTableRows) = Workspace, Rows (55 - totalTableRows)..54 = Tools/BOM, Row 55 = Sign-off
      workspaceStartRow,
      workspaceEndRow,
      bomAndTools: pageBomTools
    };
  });
}
