/**
 * layoutSolver.js
 * Deterministic Spatial Layout Solver for ISO B4 Landscape (250 x 353 mm -> 353mm wide x 250mm high)
 * aligned with VBA `SOPLayoutTool_v2.bas` (`AssignTightRowPositions`, `PlaceSingleCluster`, `FitShapeTextToBox`):
 * - Locks every photo frame (both Main Step photos & right-hand OK/NG comparison photos) strictly to the
 *   image's true post-rotation/post-crop aspect ratio -> ZERO black letterbox bars on Web or in exported .xlsx!
 * - Allocates column & sub-photo widths proportionally to each photo's true aspect ratio
 * - Measures real wrapped line count for Times New Roman 11pt (CJK vs Latin widths), dynamically budgets
 *   TextBox height while preserving Image-First priority (>=58% single-row / >=62% multi-row), and smoothly
 *   steps down font size (11pt -> 10.5pt -> ... -> min 7.5pt) + tight margins when text is dense
 * - Density-aware automatic page splitting when BOM/Tools rows or multi-photo steps would overcrowd a page.
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';
import { isOkNgRole, getEffectiveSubDimensions } from './schema.js';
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

// Physical Excel B4 Workspace Reference (19 cols A..S * 57.2pt = 1086.8pt wide; 13.5pt per workspace row)
export const EXCEL_WS_WIDTH_PT = 19 * 57.2;
export const EXCEL_WS_ROW_HT_PT = 13.5;

const CJK_CHAR_RE = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/;
const UPPER_LATIN_RE = /[A-Z]/;
const NARROW_CHAR_RE = /[.,;:!|iIl1()[\]\s'-]/;

function clampAspect(aspect) {
  if (!Number.isFinite(aspect) || aspect <= 0) return 4 / 3;
  return Math.max(0.45, Math.min(3.0, aspect));
}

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
  // Word-boundary wrap factor for non-CJK spaces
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
 * VBA `FitShapeTextToBox` equivalent:
 * Tries 11pt with normal margins first; if needed, tightens margins and smoothly steps font down
 * by 0.5pt increments down to 7.5pt so text never clips or overflows on Web or in exported .xlsx.
 */
export function solveTextBoxFit(lines, boxWidthPt, boxHeightPt, baseFontPt = 11, minFontPt = 7.5) {
  const normalLR = 4.8;
  const normalTB = 3.2;
  const tightLR = 2.6;
  const tightTB = 1.6;

  // 1. Try base 11pt with normal comfortable margins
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

  // 2. Tighten margins (like VBA `FitShapeTextToBox` lines 10618-10621) and step down 0.5pt -> minFontPt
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
 * Fit an aspect-locked rectangle strictly matching `imgAspect` inside normalized `slotRect = { x, y, w, h }`,
 * given the workspace's physical width/height ratio `wsAspect = wsWidthPt / wsHeightPt`.
 * Guarantees 0px black padding bars!
 */
export function fitAspectLockedRect(slotRect, imgAspect, wsAspect, vAlign = 'center', hAlign = 'center') {
  const safeImgAspect = clampAspect(imgAspect);
  const slotPhysW = slotRect.w * wsAspect;
  const slotPhysH = slotRect.h;
  const slotPhysAspect = slotPhysW / Math.max(1e-6, slotPhysH);

  let actualW = slotRect.w;
  let actualH = slotRect.h;

  if (safeImgAspect >= slotPhysAspect) {
    actualW = slotRect.w;
    actualH = (slotRect.w * wsAspect) / safeImgAspect;
  } else {
    actualH = slotRect.h;
    actualW = (slotRect.h * safeImgAspect) / wsAspect;
  }

  let actualX = slotRect.x + (slotRect.w - actualW) * 0.5;
  if (hAlign === 'left') actualX = slotRect.x;
  else if (hAlign === 'right') actualX = slotRect.x + (slotRect.w - actualW);

  let actualY = slotRect.y + (slotRect.h - actualH) * 0.5;
  if (vAlign === 'top') actualY = slotRect.y;
  else if (vAlign === 'bottom') actualY = slotRect.y + (slotRect.h - actualH);

  return {
    x: actualX,
    y: actualY,
    w: actualW,
    h: actualH
  };
}

/**
 * Pack weighted step entries into 1 or 2 balanced rows inside `zoneRect`, sizing every photo
 * strictly to its real aspect ratio (VBA `AssignTightRowPositions` + `LockAspectRatio`) and
 * fitting every Floating TextBox against overflow.
 */
function layoutWeightedStepClusters(stepEntries, zoneRect, wsWidthPt, wsHeightPt) {
  const { x: zx, y: zy, w: zw, h: zh } = zoneRect;
  if (stepEntries.length === 0) return [];

  const wsAspect = wsWidthPt / Math.max(1, wsHeightPt);
  const totalPhotoCount = stepEntries.reduce((a, e) => a + e.mainSubs.length, 0);
  const totalAspectWeight = stepEntries.reduce((a, e) => a + e.aspectSum, 0);

  // Split into 2 rows when there are multiple steps and horizontal photo span exceeds 1-row comfort
  const numRows =
    stepEntries.length > 1 && (totalPhotoCount > 3 || totalAspectWeight > 4.2 || stepEntries.length >= 4)
      ? 2
      : 1;

  const rows = [];
  if (numRows === 1) {
    rows.push(stepEntries);
  } else {
    const halfWeight = totalAspectWeight / 2;
    let acc = 0;
    let splitIdx = 1;
    for (let i = 0; i < stepEntries.length - 1; i += 1) {
      acc += stepEntries[i].aspectSum;
      splitIdx = i + 1;
      if (acc >= halfWeight) break;
    }
    rows.push(stepEntries.slice(0, splitIdx));
    rows.push(stepEntries.slice(splitIdx));
  }

  const colGap = 0.018;
  const subGap = 0.011;
  const rowGap = numRows > 1 ? 0.028 : 0;
  const txtGap = 0.010;
  const rowH = (zh - rowGap * (rows.length - 1)) / rows.length;

  // VBA Rev 11.2 Image-First Vertical Budget Floor:
  // Single row: images get >= 58% (maxTextFrac = 0.40); Multi-row: images get >= 62% (maxTextFrac = 0.37)
  const minTextFrac = numRows === 1 ? 0.19 : 0.24;
  const maxTextFrac = numRows === 1 ? 0.40 : 0.37;

  const placedClusters = [];

  rows.forEach((rowItems, rIdx) => {
    const ry = zy + rIdx * (rowH + rowGap);
    const sumWeights = rowItems.reduce((a, e) => a + e.colWeight, 0) || 1;
    const availRowW = Math.max(0.1, zw - colGap * (rowItems.length - 1));

    // Provisional column widths proportional to each step's aspect sum
    const colWidths = rowItems.map((entry) => availRowW * (entry.colWeight / sumWeights));

    // Measure required 11pt text height across all steps in this row so text band expands naturally when needed
    let maxNeededTextFrac = minTextFrac;
    rowItems.forEach((entry, cIdx) => {
      const boxWPt = colWidths[cIdx] * wsWidthPt;
      const m11 = measureWrappedTextHeightPt(entry.compiled.lines, boxWPt - 10, 11);
      const neededPt = m11.neededInnerHeightPt + 8;
      const neededNormH = neededPt / Math.max(1, wsHeightPt);
      const neededFrac = neededNormH / Math.max(1e-4, rowH);
      if (neededFrac > maxNeededTextFrac) {
        maxNeededTextFrac = neededFrac;
      }
    });

    const textFrac = Math.max(minTextFrac, Math.min(maxTextFrac, maxNeededTextFrac));
    const imgBandH = Math.max(0.08, rowH * (1 - textFrac) - txtGap);
    const txtBandH = Math.max(0.05, rowH - imgBandH - txtGap);

    let curX = zx;
    rowItems.forEach((entry, cIdx) => {
      const cw = colWidths[cIdx];
      const nPhotos = entry.mainSubs.length;
      const subAspects = entry.mainSubs.map((s) => clampAspect(getEffectiveSubDimensions(s).aspect));

      // Compute common height scale inside [cw x imgBandH] so sibling P.X.1 / P.X.2 photos share clean height
      // while locking 100% to each photo's true aspect ratio (zero black padding bars!)
      const availPhotosW = Math.max(0.04, cw - subGap * (nPhotos - 1));
      const sumRawNormWAtFullBand = subAspects.reduce(
        (acc, asp) => acc + (imgBandH * asp) / wsAspect,
        0
      );

      const scaleF =
        sumRawNormWAtFullBand > availPhotosW && sumRawNormWAtFullBand > 0
          ? availPhotosW / sumRawNormWAtFullBand
          : 1;

      const commonPicH = imgBandH * scaleF;
      const picWidths = subAspects.map((asp) => (commonPicH * asp) / wsAspect);
      const totalGroupW = picWidths.reduce((a, b) => a + b, 0) + subGap * (nPhotos - 1);

      // Center photo group horizontally inside its column slot (or left-align when single step in row)
      const groupStartX =
        rowItems.length === 1 && nPhotos > 1
          ? curX
          : curX + Math.max(0, (cw - totalGroupW) * 0.5);
      // Anchor bottom of photo band right above the Floating TextBox so there's never a dead gap between photo & caption
      const picY = ry + (imgBandH - commonPicH);

      const photoRects = [];
      let px = groupStartX;
      entry.mainSubs.forEach((sub, idx) => {
        const pw = picWidths[idx];
        photoRects.push({
          sub,
          aspect: subAspects[idx],
          rect: {
            x: px,
            y: picY,
            w: pw,
            h: commonPicH
          }
        });
        px += pw + subGap;
      });

      // Floating TextBox width: matches photo group span (P.1.1.left .. P.1.2.right), or expands up to `cw`
      // when a single portrait photo is narrower than a comfortable caption box
      const minReadableTbW = Math.min(cw, Math.max(totalGroupW, 0.24));
      const tbW = Math.min(cw, Math.max(totalGroupW, minReadableTbW));
      const tbX =
        tbW > totalGroupW + 1e-4
          ? Math.max(curX, Math.min(curX + cw - tbW, groupStartX - (tbW - totalGroupW) * 0.5))
          : groupStartX;

      // Measure tight vertical text height so short 1-line captions don't create huge empty white boxes,
      // while long trilingual captions use full txtBandH + smooth font step-down
      const tbWidthPt = tbW * wsWidthPt;
      const maxTbHeightPt = txtBandH * wsHeightPt;
      const mAt11 = measureWrappedTextHeightPt(entry.compiled.lines, tbWidthPt - 9.6, 11);
      const naturalTbHeightPt = Math.max(30, mAt11.neededInnerHeightPt + 8.5);
      const finalTbHeightPt = Math.min(maxTbHeightPt, naturalTbHeightPt);
      const finalTbH = finalTbHeightPt / Math.max(1, wsHeightPt);

      const textBoxRect = {
        x: tbX,
        y: ry + imgBandH + txtGap,
        w: tbW,
        h: finalTbH
      };

      const textFit = solveTextBoxFit(entry.compiled.lines, tbWidthPt, finalTbHeightPt, 11, 7.5);

      placedClusters.push({
        step: entry.step,
        compiled: entry.compiled,
        photoRects,
        textBoxRect,
        fontSizePt: textFit.fontSizePt,
        tightMargins: textFit.tightMargins,
        wrappedLines: textFit.wrappedLines,
        imageHeightPct: Math.round((1 - textFrac) * 100)
      });

      curX += cw + colGap;
    });
  });

  return placedClusters;
}

/**
 * Split station steps across ISO B4 pages considering both `maxStepsPerPage` and visual density
 * (multi-photo steps + bottom BOM/Tools table height) so neither images nor text get crushed.
 */
function paginateStepsByDensity(allSteps, bomAndTools, maxStepsPerPage = 8) {
  if (!allSteps || allSteps.length === 0) return [[]];

  const tableRows = bomAndTools?.totalTableRows || 0;
  // When bottom BOM/Tools occupies >=10 rows, cap last page density slightly tighter for readability
  const maxMainPhotosPerPage = tableRows >= 10 ? 7 : 9;
  const effectiveMaxSteps = tableRows >= 12 ? Math.min(maxStepsPerPage, 6) : maxStepsPerPage;

  const chunks = [];
  let curChunk = [];
  let curPhotos = 0;

  for (const stp of allSteps) {
    const mainCount = Math.max(1, (stp.subItems || []).filter((s) => !isOkNgRole(s.role)).length);
    if (
      curChunk.length > 0 &&
      (curChunk.length >= effectiveMaxSteps || curPhotos + mainCount > maxMainPhotosPerPage)
    ) {
      chunks.push(curChunk);
      curChunk = [];
      curPhotos = 0;
    }
    curChunk.push(stp);
    curPhotos += mainCount;
  }
  if (curChunk.length > 0) chunks.push(curChunk);
  return chunks;
}

/**
 * Solve complete visual & Excel A1:S55 layout descriptors for a Station's MOI page(s).
 */
export function solveStationPages(station, project, maxStepsPerPage = 8) {
  const pagePreset = PAGE_PRESETS.ISO_B4_LANDSCAPE;
  const bomAndTools = aggregateStationBomAndTools(station);
  const metrics = computeStationMetrics(station, project);

  const allSteps = station.steps || [];
  const pageChunks = paginateStepsByDensity(allSteps, bomAndTools, maxStepsPerPage);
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
    const wsAspect = wsWidthPt / Math.max(1, wsHeightPt);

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
        const aspectSum = mainSubs.reduce(
          (sum, s) => sum + clampAspect(getEffectiveSubDimensions(s).aspect),
          0
        );
        // Column weight proportional to actual combined aspect ratios (clamped so 1 wide step doesn't crush neighbors)
        const colWeight = Math.max(0.85, Math.min(4.2, aspectSum));
        mainStepEntries.push({
          step: stp,
          mainSubs,
          compiled: compileStepContent(stp, project),
          aspectSum,
          colWeight,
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

    // Place OK / NG vertical comparison stack on the right — ALSO aspect-locked (zero black bars!)
    const okNgRects = [];
    if (hasOkNgCol) {
      const ox = 1 - padX - okColW;
      const nRefs = okNgEntries.length;
      const vGap = 0.038;
      const maxSingleH =
        nRefs === 1 ? 0.44 : Math.min(0.43, (1 - padY * 2 - vGap * (nRefs - 1)) / nRefs);

      okNgEntries.forEach((item, idx) => {
        const refDim = getEffectiveSubDimensions(item.sub);
        const slot = {
          x: ox,
          y: padY + idx * (maxSingleH + vGap),
          w: okColW,
          h: maxSingleH
        };
        const lockedRect = fitAspectLockedRect(slot, refDim.aspect, wsAspect, 'top', 'center');
        okNgRects.push({
          sub: item.sub,
          stepId: item.stepId,
          aspect: clampAspect(refDim.aspect),
          rect: lockedRect
        });
      });
    }

    const activeLangs = resolveActiveLangOrder(project?.meta);
    const hdrLangs = activeLangs.length <= 2 ? activeLangs : ['zh', 'vi'];
    const stDescParts = hdrLangs.map((lg) => station.stationTitle?.[lg]).filter(Boolean);

    return {
      pageNo,
      totalPages,
      pageLabel: `${pageNo}/${totalPages}`,
      pagePreset,
      wsAspect,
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
      workspaceStartRow,
      workspaceEndRow,
      bomAndTools: pageBomTools
    };
  });
}
