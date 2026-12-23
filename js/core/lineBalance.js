/**
 * lineBalance.js
 * Deterministic Process Flow & Line Balancing Engine:
 * - Estimates Step & Station C.T. directly from Action Labels & Quantities
 * - Allows manual C.T. override at Step or Station level
 * - Computes Bottleneck C.T., Line UPH, Takt Time delta, and Line of Balance Efficiency (LOB %)
 * - Relocates Steps across Stations with instant P.X.Y & BOM re-indexing
 */

import { findActionLabelById, isEmptyActionLabel } from './labelRegistry.js';
import { resolveEffectiveSubParams } from './clauseCompiler.js';
import { reindexProject } from './schema.js';

export function estimateSubMediaCtSec(sub, libOrProject = null) {
  // Auxiliary detail zoom, OK/NG reference, or Empty-TextBox photos do not add duplicate handling time
  if (
    isEmptyActionLabel(sub) ||
    sub.role === 'DETAIL_INSET' ||
    sub.role === 'OK_NG_COMPARE' ||
    sub.role === 'OK_SAMPLE' ||
    sub.role === 'NG_SAMPLE'
  ) {
    return 0;
  }
  const labelDef = findActionLabelById(sub.actionLabelId, libOrProject);
  const eff = resolveEffectiveSubParams(sub);
  const base = Number(labelDef.baseCtSec) || 0;
  const perUnit = Number(labelDef.perUnitCtSec) || 0;
  const units = Math.max(1, eff.qtyNumeric || 1);
  return Number((base + perUnit * units).toFixed(2));
}

export function computeStepCtSec(step, libOrProject = null) {
  if (step.ctManualSec !== null && step.ctManualSec !== undefined && step.ctManualSec !== '') {
    const manual = Number(step.ctManualSec);
    if (Number.isFinite(manual) && manual >= 0) return Number(manual.toFixed(2));
  }
  const sum = (step.subItems || []).reduce(
    (acc, sub) => acc + estimateSubMediaCtSec(sub, libOrProject),
    0
  );
  return Number(sum.toFixed(2));
}

export function computeStationMetrics(station, project) {
  const stepMetrics = (station.steps || []).map((stp) => {
    const ctSec = computeStepCtSec(stp, project);
    return {
      stepId: stp.stepId,
      stepNo: stp.stepNo,
      subCount: (stp.subItems || []).length,
      ctSec,
      isManual: stp.ctManualSec !== null && stp.ctManualSec !== undefined && stp.ctManualSec !== ''
    };
  });

  const ctCalculatedSec = Number(
    stepMetrics.reduce((acc, s) => acc + s.ctSec, 0).toFixed(2)
  );
  const hasManualStationCt =
    station.ctManualSec !== null && station.ctManualSec !== undefined && station.ctManualSec !== '';
  const effectiveCtSec = hasManualStationCt
    ? Number(Number(station.ctManualSec).toFixed(2))
    : ctCalculatedSec;

  const hc = Math.max(1, Number(station.hc) || 1);
  const ctPerHcSec = Number((effectiveCtSec / hc).toFixed(2));
  const stationUph = ctPerHcSec > 0 ? Math.floor(3600 / ctPerHcSec) : 0;
  const subImageCount = (station.steps || []).reduce((a, s) => a + (s.subItems?.length || 0), 0);

  return {
    stationId: station.stationId,
    stationCode: station.stationCode,
    family: station.family,
    hc,
    stepCount: (station.steps || []).length,
    subImageCount,
    stepMetrics,
    ctCalculatedSec,
    effectiveCtSec,
    isManualCt: hasManualStationCt,
    ctPerHcSec,
    stationUph
  };
}

export function computeLineBalance(project, options = {}) {
  const taktTimeSec = Number(project?.meta?.taktTimeSec) > 0 ? Number(project.meta.taktTimeSec) : 20;
  const lineEfficiency =
    Number(options.lineEfficiency) > 0 && Number(options.lineEfficiency) <= 1
      ? Number(options.lineEfficiency)
      : 0.85;
  // Exclude inline machine nodes (kind === 'MACHINE', HC=0) from Direct-OP Line Balance & LOB%
  const stations = (project?.stations || [])
    .filter((st) => st && st.kind !== 'MACHINE' && !st.machineAssetId)
    .map((st) => computeStationMetrics(st, project));

  let bottleneckCtSec = 0;
  let bottleneckStationId = null;
  let bottleneckStationCode = '-';
  let totalWorkContentSec = 0;
  let totalHc = 0;

  for (const st of stations) {
    totalHc += st.hc;
    totalWorkContentSec += st.effectiveCtSec;
    if (st.ctPerHcSec > bottleneckCtSec) {
      bottleneckCtSec = st.ctPerHcSec;
      bottleneckStationId = st.stationId;
      bottleneckStationCode = st.stationCode;
    }
  }

  totalWorkContentSec = Number(totalWorkContentSec.toFixed(2));
  bottleneckCtSec = Number(bottleneckCtSec.toFixed(2));

  // EMS IE HC-Weighted Standard: LOB% = SUM(Total Work Content) / (Total OP * Bottleneck C.T.)
  const lobPercent =
    totalHc > 0 && bottleneckCtSec > 0
      ? Number(((totalWorkContentSec / (totalHc * bottleneckCtSec)) * 100).toFixed(1))
      : 0;
  const balanceLossPercent =
    lobPercent > 0 ? Number(Math.max(0, 100 - lobPercent).toFixed(1)) : 0;

  const lineUph = bottleneckCtSec > 0 ? Math.floor(3600 / bottleneckCtSec) : 0;
  const effectiveLineUph = Math.round(lineUph * lineEfficiency);
  const targetUph = taktTimeSec > 0 ? Math.floor(3600 / taktTimeSec) : 0;
  const upph = totalHc > 0 && lineUph > 0 ? Number((lineUph / totalHc).toFixed(2)) : 0;
  const theoreticalMinHc = taktTimeSec > 0 && totalWorkContentSec > 0 ? Math.ceil(totalWorkContentSec / taktTimeSec) : 0;

  let totalLossTimeSec = 0;
  const enrichedStations = stations.map((st) => {
    const lossTimeSec =
      st.ctPerHcSec > 0 && bottleneckCtSec > 0
        ? Number((Math.max(0, bottleneckCtSec - st.ctPerHcSec) * st.hc).toFixed(2))
        : 0;
    totalLossTimeSec += lossTimeSec;
    return {
      ...st,
      lossTimeSec,
      isBottleneck: st.ctPerHcSec > 0 && st.stationId === bottleneckStationId,
      exceedsTakt: st.ctPerHcSec > taktTimeSec,
      loadRatioPercent:
        bottleneckCtSec > 0 ? Number(((st.ctPerHcSec / bottleneckCtSec) * 100).toFixed(1)) : 0
    };
  });

  return {
    taktTimeSec,
    targetUph,
    lineEfficiency,
    stationCount: stations.length,
    totalHc,
    totalWorkContentSec,
    totalLossTimeSec: Number(totalLossTimeSec.toFixed(2)),
    theoreticalMinHc,
    bottleneckCtSec,
    bottleneckStationId,
    bottleneckStationCode,
    lineUph,
    effectiveLineUph,
    upph,
    lobPercent,
    balanceLossPercent,
    shiftOutputs: {
      h8Raw: lineUph * 8,
      h8Eff: Math.round(lineUph * 8 * lineEfficiency),
      h10Raw: lineUph * 10,
      h10Eff: Math.round(lineUph * 10 * lineEfficiency),
      h11Raw: lineUph * 11,
      h11Eff: Math.round(lineUph * 11 * lineEfficiency)
    },
    stations: enrichedStations
  };
}

/**
 * Atomically move a Step from one Station to another (or reorder within the same Station),
 * automatically re-indexing all Step numbers & P.X.Y badges and recalculating Line Balance.
 */
export function moveStepAcrossStations(project, fromStationId, stepId, toStationId, targetIndex = null) {
  const fromSt = project.stations.find((s) => s.stationId === fromStationId);
  const toSt = project.stations.find((s) => s.stationId === toStationId);
  if (!fromSt || !toSt) return false;

  const srcIdx = fromSt.steps.findIndex((stp) => stp.stepId === stepId);
  if (srcIdx < 0) return false;

  const [movedStep] = fromSt.steps.splice(srcIdx, 1);

  if (targetIndex === null || targetIndex === undefined || targetIndex >= toSt.steps.length) {
    toSt.steps.push(movedStep);
  } else {
    const clampedIdx = Math.max(0, targetIndex);
    toSt.steps.splice(clampedIdx, 0, movedStep);
  }

  reindexProject(project);
  return true;
}
