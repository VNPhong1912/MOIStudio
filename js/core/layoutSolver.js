/**
 * layoutSolver.js
 * Deterministic Spatial Layout Solver for ISO B4 Landscape (250 x 353 mm -> 353mm wide x 250mm high)
 * matching `Mẫu MOI mới` (A1:S54 + Row 55 Sign-off):
 * - Separates main action photos (STEP X, P.X.1, P.X.2...) from OK / NG comparison photos
 * - Packs Step clusters with proportional column weighting (2-photo step gets 2x width of 1-photo step)
 * - Packages each Step's trilingual instructions into a dedicated Floating TextBox directly beneath its photos
 * - Stacks OK (top, green corner) and NG (bottom, red corner) in a right-hand comparison column without a TextBox
 * - Dynamically hides Tools/BOM tables when empty so photos receive 100% of A7:S54.
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';
import { isOkNgRole } from './schema.js';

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

/**
 * Pack weighted step entries into 1 or 2 balanced rows inside [x0 .. x0 + zoneW, y0 .. y0 + zoneH].
 */
function layoutWeightedStepClusters(stepEntries, zoneRect) {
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
  // When only 1 row of steps exists, cap height to natural ~66% of workspace so photos & floating textbox stay crisp (not stretched to bottom)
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

      placedClusters.push({
        step: item.step,
        compiled: item.compiled,
        clusterRect: { x: curX, y: ry, w: cw, h: rowH },
        photoRects,
        textBoxRect,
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
      pageChunks.push(allSteps.slice(i, i + maxStepsPerPage));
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

    const clusters = layoutWeightedStepClusters(mainStepEntries, {
      x: padX,
      y: padY,
      w: Math.max(0.2, mainZoneW),
      h: 1 - padY * 2
    });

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
    const stDescParts = [station.stationTitle?.zh, station.stationTitle?.vi].filter(Boolean);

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
      // Legacy-compatible `cells` alias + new spatial `clusters` & `okNgRects`
      cells: clusters,
      clusters,
      okNgRects,
      // Exact Excel row allocation on A1:S55:
      // Rows 1..6 = Header, Rows 7..(54 - totalTableRows) = Workspace, Rows (55 - totalTableRows)..54 = Tools/BOM, Row 55 = Sign-off
      workspaceStartRow: 7,
      workspaceEndRow: Math.max(20, 54 - pageBomTools.totalTableRows),
      bomAndTools: pageBomTools
    };
  });
}
