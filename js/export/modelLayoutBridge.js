/**
 * modelLayoutBridge.js
 * Lightweight 2-way JSON bridge (`moi_line_bridge_v1`) between MOIStudio and FactoryCAD Studio 3D.
 * - Strictly excludes base64 image blobs (~5-15 KB per line)
 * - Preserves exact Process Flow order for both OP stations (`kind:'OP'`) and Inline Machines (`kind:'MACHINE'`)
 * - Maps unique BOM part codes (1 unique BOM P/N = 1 container bin; zero 3D tool models)
 */

import { computeLineBalance, computeStationMetrics } from '../core/lineBalance.js';
import { aggregateStationBomAndTools } from '../core/bomAggregator.js';
import { reindexProject } from '../core/schema.js';
import {
  isInlineMachineStation,
  loadMachineLibrary,
  normalizeMachineCode,
  resolveMachineEntry
} from '../core/machineLibrary.js';

export const MOI_BRIDGE_SCHEMA = 'moi_line_bridge_v1';
export const MOI_BRIDGE_CHANNEL = 'factory_moi_bridge_v1';
export const MOI_PENDING_HANDOFF_KEY = 'fc_moi_pending_bridge_v1';

export function normalizeBridgeStationKey(code) {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[\s_-]+/g, '');
}

function detectJigKeywordsInStation(station) {
  const family = String(station?.family || '').toUpperCase();
  const code = String(station?.stationCode || '').toUpperCase();
  let usesCarrierJig = family === 'HI' || /^HI\d+/i.test(code);
  let releasesCarrierJig = false;

  const textChunks = [String(station?.stationTitle || '')];
  for (const stp of station?.steps || []) {
    for (const sub of stp.subItems || []) {
      textChunks.push(
        String(sub?.actionLabelId || ''),
        String(sub?.params?.toolName || ''),
        String(sub?.params?.partName || '')
      );
    }
  }
  const joined = textChunks.join(' ').toLowerCase();
  if (/tháo\s*khuôn|thao\s*khuon|unjig|nhả\s*jig|unload\s*jig|拆治具|取下治具/.test(joined)) {
    releasesCarrierJig = true;
  }
  if (/đặt.*khuôn|dat.*khuon|lắp.*khuôn|carrier\s*jig|wave\s*jig|治具|khuôn\s*hàn/.test(joined)) {
    usesCarrierJig = true;
  }
  return { usesCarrierJig, releasesCarrierJig };
}

/**
 * Compile a lightweight, image-free `moi_line_bridge_v1` payload from a MOIStudio project.
 */
export function buildMoiToLayoutPayload(project, machineLib = null) {
  const lib = Array.isArray(machineLib) && machineLib.length > 0 ? machineLib : loadMachineLibrary();
  const meta = project?.meta || {};
  const lb = computeLineBalance(project);
  const lbStationMap = new Map((lb.stations || []).map((s) => [s.stationId, s]));

  const lineCode = String(meta.modelName || meta.docNoPrefix || 'LINE-01').trim() || 'LINE-01';
  const rawStations = Array.isArray(project?.stations) ? project.stations : [];

  const stations = rawStations.map((st, idx) => {
    if (isInlineMachineStation(st)) {
      const resolved = resolveMachineEntry(st.machineAssetId || st.stationCode, lib);
      const assetId = String(st.machineAssetId || resolved?.assetId || 'MCH_AOI_INLINE_01');
      const aliasCode = normalizeMachineCode(resolved?.aliasCode || st.stationCode || resolved?.defaultCode || 'MCH');
      const defaultCode = normalizeMachineCode(resolved?.defaultCode || st.defaultCode || aliasCode);
      const effectiveCtSec =
        st.ctManualSec !== null && st.ctManualSec !== undefined && st.ctManualSec !== ''
          ? Math.max(0, Number(Number(st.ctManualSec).toFixed(2)))
          : Number(resolved?.defaultCtSec ?? 4.0);

      return {
        orderIndex: idx,
        kind: 'MACHINE',
        stationId: st.stationId,
        stationCode: aliasCode,
        normalizedKey: normalizeBridgeStationKey(aliasCode),
        machineAssetId: assetId,
        defaultCode,
        category: resolved?.category || st.category || 'PROCESS',
        lengthMm: Math.max(400, Number(resolved?.lengthMm ?? st.lengthMm) || 1200),
        isVirtualJigLoad: Boolean(resolved?.isVirtualJigLoad || st.isVirtualJigLoad || assetId === 'VIRTUAL_JIGLOAD_STATION'),
        isVirtualUnjig: Boolean(resolved?.isVirtualUnjig || st.isVirtualUnjig || assetId === 'VIRTUAL_UNJIG_STATION'),
        hasDefaultOp: Boolean(resolved?.hasDefaultOp || st.hasDefaultOp || assetId === 'VIRTUAL_UNJIG_STATION'),
        family: 'MACHINE',
        title: String(resolved?.displayName || st.stationTitle || aliasCode),
        hc: 0,
        effectiveCtSec,
        ctPerHcSec: effectiveCtSec,
        stationUph: effectiveCtSec > 0 ? Math.floor(3600 / effectiveCtSec) : 0,
        isBottleneck: false,
        bomParts: [],
        bomCount: 0,
        hasBomParts: false,
        tools: [],
        stepsSummary: []
      };
    }

    const metrics = lbStationMap.get(st.stationId) || computeStationMetrics(st, project);
    const agg = aggregateStationBomAndTools(st);
    const jigFlags = detectJigKeywordsInStation(st);

    // Deduplicated BOM parts (1 unique BOM partCode -> 1 container bin in 3D; tools excluded from 3D spawn)
    const bomParts = (agg.bom || []).map((b) => ({
      partCode: String(b.partCode || '').trim(),
      partName: String(b.partName || '').trim(),
      qty: Math.max(1, Number(b.qty) || 1),
      locations: Array.isArray(b.locations) ? [...b.locations] : []
    }));

    const tools = (agg.tools || []).map((t) => ({
      toolName: String(t.toolName || '').trim(),
      toolSpec: String(t.toolSpec || '').trim()
    }));

    const stepsSummary = (st.steps || []).map((stp) => ({
      stepNo: stp.stepNo,
      ctSec: metrics.stepMetrics?.find((m) => m.stepId === stp.stepId)?.ctSec ?? 0,
      subCount: (stp.subItems || []).length
    }));

    return {
      orderIndex: idx,
      kind: 'OP',
      stationId: st.stationId,
      stationCode: String(st.stationCode || `ST${idx + 1}`).trim(),
      normalizedKey: normalizeBridgeStationKey(st.stationCode || `ST${idx + 1}`),
      family: String(st.family || 'GENERAL').toUpperCase(),
      title: String(st.stationTitle || st.stationCode || '').trim(),
      hc: Math.max(1, Number(metrics.hc) || 1),
      effectiveCtSec: Math.max(0, Number(metrics.effectiveCtSec) || 0),
      ctPerHcSec: Math.max(0, Number(metrics.ctPerHcSec) || 0),
      stationUph: Math.max(0, Number(metrics.stationUph) || 0),
      isBottleneck: Boolean(metrics.isBottleneck),
      usesCarrierJig: jigFlags.usesCarrierJig,
      releasesCarrierJig: jigFlags.releasesCarrierJig,
      bomParts,
      bomCount: bomParts.length,
      hasBomParts: bomParts.length > 0,
      tools,
      stepsSummary
    };
  });

  return {
    schema: MOI_BRIDGE_SCHEMA,
    exportedAt: new Date().toISOString(),
    sourceApp: 'MOIStudio',
    lineMeta: {
      lineCode,
      fgPn: String(meta.fgPn || '').trim(),
      docNoPrefix: String(meta.docNoPrefix || '').trim(),
      version: String(meta.version || '1').trim(),
      taktTimeSec: lb.taktTimeSec,
      targetUph: lb.targetUph,
      lineUph: lb.lineUph,
      effectiveLineUph: lb.effectiveLineUph,
      upph: lb.upph,
      bottleneckCtSec: lb.bottleneckCtSec,
      bottleneckStationCode: lb.bottleneckStationCode,
      lobPercent: lb.lobPercent,
      totalHc: lb.totalHc,
      opStationCount: lb.stationCount,
      machineNodeCount: stations.filter((s) => s.kind === 'MACHINE').length
    },
    stations
  };
}

/**
 * Push MOI payload to host FactoryCAD 3D window (iframe postMessage + BroadcastChannel + localStorage handoff).
 */
export function dispatchBridgeToLayout3D(project, machineLib = null) {
  const payload = buildMoiToLayoutPayload(project, machineLib);
  const message = { type: 'MOI_TO_LAYOUT', payload };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MOI_PENDING_HANDOFF_KEY, JSON.stringify(payload));
    }
  } catch {
    // Ignore storage error
  }

  let delivered = false;
  const isEmbedded = typeof window !== 'undefined' && window.parent && window.parent !== window;
  if (isEmbedded) {
    try {
      window.parent.postMessage(message, '*');
      delivered = true;
    } catch {
      // Ignore cross-origin error
    }
  } else {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const ch = new BroadcastChannel(MOI_BRIDGE_CHANNEL);
        ch.postMessage(message);
        ch.close();
        delivered = true;
      }
    } catch {
      // Ignore unavailable channel
    }
  }

  return { payload, delivered };
}

/**
 * Export standalone lightweight `.moilink.json` file for offline sharing or drag-drop into FactoryCAD.
 */
export function exportMoiLinkJsonFile(project, machineLib = null) {
  const payload = buildMoiToLayoutPayload(project, machineLib);
  const safeName = String(payload.lineMeta.lineCode || 'Line').replace(/[^A-Za-z0-9_-]+/g, '_');
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.moilink.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return payload;
}

/**
 * Apply 3D simulation feedback (`LAYOUT_TO_MOI`) back into MOIStudio OP stations (HC & manual C.T.).
 */
export function applyLayoutFeedbackToMoiProject(project, feedbackPayload) {
  if (!project || !Array.isArray(project.stations) || !feedbackPayload) {
    return { updatedCount: 0, changes: [] };
  }
  const items = Array.isArray(feedbackPayload.stations) ? feedbackPayload.stations : [];
  const byKey = new Map();
  for (const item of items) {
    const key = normalizeBridgeStationKey(item.stationCode || item.normalizedKey);
    if (key) byKey.set(key, item);
  }

  const changes = [];
  for (const st of project.stations) {
    if (isInlineMachineStation(st)) continue;
    const key = normalizeBridgeStationKey(st.stationCode);
    const fb = byKey.get(key);
    if (!fb) continue;

    let changed = false;
    const prevHc = Math.max(1, Number(st.hc) || 1);
    const nextHc = Number(fb.actualHc);
    if (Number.isFinite(nextHc) && nextHc >= 1 && Math.round(nextHc) !== prevHc) {
      st.hc = Math.round(nextHc);
      changed = true;
    }

    const nextCt = Number(fb.simulatedCtSec ?? fb.effectiveCtSec);
    if (Number.isFinite(nextCt) && nextCt > 0) {
      const rounded = Number(nextCt.toFixed(2));
      if (Number(st.ctManualSec) !== rounded) {
        st.ctManualSec = rounded;
        changed = true;
      }
    }

    if (changed) {
      changes.push({
        stationCode: st.stationCode,
        prevHc,
        nextHc: st.hc,
        ctManualSec: st.ctManualSec
      });
    }
  }

  if (changes.length > 0) {
    reindexProject(project);
  }
  return { updatedCount: changes.length, changes };
}
