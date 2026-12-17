/**
 * layoutSolver.js
 * Deterministic Smart MOI Page Layout Solver (B4 / A4 Landscape):
 * - Auto-paginates Station Steps (max 10 steps/page -> Page 1/2, 2/2)
 * - Selects optimal grid (1x1, 1x2, 1x3, 2x2, 2x3, 2x4, 2x5)
 * - Enforces Image-First vertical budget (>= 62% image area, <= 38% text area)
 * - Arranges multi-image P.X.1 + P.X.2 sub-clusters (1x2 horizontal vs 2x1 vertical vs 1+2 hero)
 * - Reserves bottom-up docked 2-items/row Tools & BOM table
 */

import { compileStepContent } from './clauseCompiler.js';
import { aggregateStationBomAndTools } from './bomAggregator.js';
import { computeStationMetrics } from './lineBalance.js';

export const PAGE_PRESETS = {
  B4_LANDSCAPE: { id: 'B4_LANDSCAPE', label: 'B4 Ngang (364 × 257 mm)', widthMm: 364, heightMm: 257, aspect: 364 / 257 },
  A4_LANDSCAPE: { id: 'A4_LANDSCAPE', label: 'A4 Ngang (297 × 210 mm)', widthMm: 297, heightMm: 210, aspect: 297 / 210 }
};

export function chooseGridForStepCount(count) {
  if (count <= 1) return { rows: 1, cols: 1 };
  if (count === 2) return { rows: 1, cols: 2 };
  if (count === 3) return { rows: 1, cols: 3 };
  if (count === 4) return { rows: 2, cols: 2 };
  if (count <= 6) return { rows: 2, cols: 3 };
  if (count <= 8) return { rows: 2, cols: 4 };
  return { rows: 2, cols: 5 };
}

/**
 * Choose internal sub-image arrangement inside a Step's media slot for P.X.1..P.X.K.
 */
export function chooseSubMediaArrangement(subItems = []) {
  const n = subItems.length;
  if (n <= 1) return { mode: 'SINGLE', cols: 1, rows: 1 };
  if (n === 2) {
    const avgAspect =
      subItems.reduce((acc, s) => acc + (Number(s.naturalWidth) || 4) / (Number(s.naturalHeight) || 3), 0) / 2;
    // Very wide panoramic strips stack vertically 2x1; normal 4:3 / 16:9 photos pair side-by-side 1x2
    return avgAspect > 2.05
      ? { mode: 'PAIR_V', cols: 1, rows: 2 }
      : { mode: 'PAIR_H', cols: 2, rows: 1 };
  }
  if (n === 3) {
    return { mode: 'HERO_LEFT_STACK_RIGHT', cols: 2, rows: 2 };
  }
  return { mode: 'GRID_2X2', cols: 2, rows: Math.ceil(n / 2) };
}

/**
 * Solve complete visual layout descriptors for a Station's MOI page(s).
 */
export function solveStationPages(station, project, maxStepsPerPage = 10) {
  const presetKey = project?.meta?.pageSize || 'B4_LANDSCAPE';
  const pagePreset = PAGE_PRESETS[presetKey] || PAGE_PRESETS.B4_LANDSCAPE;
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
    const grid = chooseGridForStepCount(stepsOnPage.length);

    const compiledSteps = stepsOnPage.map((stp) => {
      const compiled = compileStepContent(stp, project);
      const subLayout = chooseSubMediaArrangement(stp.subItems);
      // Image-first budget: >= 62% always; grows up to 74% when fewer text lines
      const lineCount = compiled.lines.length;
      const imageHeightPct = lineCount <= 2 ? 73 : lineCount <= 4 ? 67 : 62;

      return {
        step: stp,
        compiled,
        subLayout,
        imageHeightPct,
        textHeightPct: 100 - imageHeightPct
      };
    });

    return {
      pageNo,
      totalPages,
      pageLabel: `${pageNo}/${totalPages}`,
      pagePreset,
      header: {
        modelName: project?.meta?.modelName || '-',
        fgPn: project?.meta?.fgPn || '-',
        docNo: (() => {
          const rawDoc = String(project?.meta?.docNoPrefix ?? 'MOI-').trim();
          if (!rawDoc) return station.stationCode;
          return /[-_/]$/.test(rawDoc) ? `${rawDoc}${station.stationCode}` : rawDoc;
        })(),
        version: project?.meta?.version || 'A0',
        stationCode: station.stationCode,
        stationDesc: `${station.stationTitle?.vi || ''} / ${station.stationTitle?.zh || ''}`,
        hc: metrics.hc,
        ctSec: metrics.effectiveCtSec,
        uph: metrics.stationUph,
        updatedDate: station.historyDate || project?.meta?.updatedDate || '',
        historyNote: station.historyNote || ''
      },
      grid,
      cells: compiledSteps,
      // Dock Tools & BOM table on the final page of the station (usually Page 1/1)
      bomAndTools: isLastPage ? bomAndTools : { tools: [], bom: [], toolPairedRows: [], bomPairedRows: [], totalTableRows: 0 }
    };
  });
}
