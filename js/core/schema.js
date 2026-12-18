/**
 * schema.js
 * Core hierarchical data model & deterministic re-indexing mutations for ISO B4 (250x353mm) A1:S54 MOI format:
 * - Corner badge logic:
 *   * 1 main image in Step X: Top-Left = "STEP X", Top-Right = ""
 *   * >=2 main images in Step X: Image 1 gets Top-Left = "STEP X" & Top-Right = "P.X.1";
 *     Image 2..K get Top-Left = "" & Top-Right = "P.X.2".."P.X.K"
 *   * OK / NG comparison images: Top-Left = "", Top-Right = "OK" (green) or "NG" (red), stacked separately without TextBox.
 */

import {
  detectStationFamily,
  buildDefaultStationTitle,
  findActionLabelById,
  getActionLabelsForFamily
} from './labelRegistry.js';

let _uidCounter = 1;
export function uid(prefix = 'id') {
  _uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${_uidCounter.toString(36)}`;
}

export const SUB_ROLES = {
  PRIMARY_ACTION: { id: 'PRIMARY_ACTION', label: 'Ảnh thao tác chính' },
  CHAINED_ACTION: { id: 'CHAINED_ACTION', label: 'Ảnh ghép nối tiếp (P.X.Y)' },
  DETAIL_INSET:   { id: 'DETAIL_INSET',   label: 'Ảnh phóng to chi tiết (P.X.Y)' },
  OK_SAMPLE:      { id: 'OK_SAMPLE',      label: 'Ảnh mẫu chuẩn OK (Góc xanh lá)' },
  NG_SAMPLE:      { id: 'NG_SAMPLE',      label: 'Ảnh mẫu lỗi NG (Góc đỏ)' }
};

export function isOkNgRole(role) {
  return role === 'OK_SAMPLE' || role === 'NG_SAMPLE';
}

export function createProject(overrides = {}) {
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '/');
  const project = {
    projectId: overrides.projectId || uid('proj'),
    meta: {
      modelName: 'SB3892',
      fgPn: '90402-000080A093',
      docNoPrefix: 'IED-31308QMS',
      version: '1',
      taktTimeSec: 18.0,
      langMode: 'VI_EN_ZH',
      langOrder: ['vi', 'en', 'zh'],
      pageSize: 'ISO_B4_LANDSCAPE', // 250 x 353 mm (353mm wide x 250mm high)
      fontFamily: 'Times New Roman',
      fontSizePt: 11,
      brandText: 'LITEON®',
      brandLogoDataUrl: '',
      complianceIcons: {
        esd: true,
        rohs: true
      },
      ppeIcons: {
        mask: true,
        wristStrap: true,
        gloves: true,
        goggles: false
      },
      preparedBy: '',
      approvedBy1: '',
      approvedBy2: '',
      updatedDate: today,
      ...(overrides.meta || {})
    },
    stations: overrides.stations ? [...overrides.stations] : [],
    labelOverrides: overrides.labelOverrides ? { ...overrides.labelOverrides } : {},
    polarityOverrides: overrides.polarityOverrides ? { ...overrides.polarityOverrides } : {},
    customActionLabels: overrides.customActionLabels ? [...overrides.customActionLabels] : [],
    deletedBuiltinIds: overrides.deletedBuiltinIds ? [...overrides.deletedBuiltinIds] : []
  };
  return reindexProject(project);
}

export function createStation(stationCode = 'ASSY130', overrides = {}) {
  const code = String(stationCode || 'ST1').trim();
  const family = overrides.family || detectStationFamily(code);
  const defaultTitle = buildDefaultStationTitle(code, family);
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, '/');

  return {
    stationId: overrides.stationId || uid('st'),
    orderIndex: overrides.orderIndex ?? 1,
    stationCode: code,
    family,
    stationTitle: {
      ...defaultTitle,
      ...(overrides.stationTitle || {})
    },
    hc: Number(overrides.hc) > 0 ? Number(overrides.hc) : 1,
    ctManualSec: overrides.ctManualSec ?? null,
    historyDate: overrides.historyDate || today,
    historyNote: overrides.historyNote || 'Cập nhật toàn bộ nội dung\nUpdate all content',
    steps: overrides.steps ? [...overrides.steps] : []
  };
}

export function createSubMedia(actionLabelId, imageMeta = {}, libOrProject = null, overrides = {}) {
  const labelDef = findActionLabelById(actionLabelId, libOrProject);
  return {
    subId: overrides.subId || uid('sub'),
    subIndex: 1,
    badge: 'STEP 1',
    pxyCode: 'P.1.1',
    topLeftBadge: 'STEP 1',
    topRightBadge: '',
    role: overrides.role || 'PRIMARY_ACTION',
    imageAssetId: imageMeta.imageAssetId || null,
    imageDataUrl: imageMeta.imageDataUrl || '',
    fileName: imageMeta.fileName || '',
    naturalWidth: Number(imageMeta.naturalWidth) || 1280,
    naturalHeight: Number(imageMeta.naturalHeight) || 960,
    actionLabelId: labelDef.id,
    params: {
      locations: [],
      partCode: '',
      partName: '',
      qty: 1,
      polarity: 'NONE',
      toolName: labelDef.defaultTool?.name || '',
      toolSpec: labelDef.defaultTool?.spec || '',
      toolNote: '',
      ...(overrides.params || {})
    },
    annotations: overrides.annotations ? [...overrides.annotations] : []
  };
}

export function createStep(subItems = [], overrides = {}) {
  return {
    stepId: overrides.stepId || uid('stp'),
    stepNo: 1,
    ctManualSec: overrides.ctManualSec ?? null,
    manualTextOverride: overrides.manualTextOverride ?? null,
    subItems: [...subItems]
  };
}

/**
 * Re-index all Steps and assign exact corner badges matching `Mẫu MOI mới`:
 * - Single main image in Step X -> topLeftBadge = "STEP X", topRightBadge = ""
 * - Multi main images in Step X -> Image 1: topLeft="STEP X", topRight="P.X.1"; Image 2+: topLeft="", topRight="P.X.Y"
 * - OK_SAMPLE / NG_SAMPLE -> topLeft="", topRight="OK" | "NG"
 */
export function reindexStation(station) {
  station.steps = (station.steps || []).filter(
    (stp) => stp && Array.isArray(stp.subItems) && stp.subItems.length > 0
  );

  station.steps.forEach((stp, sIdx) => {
    const stepNo = sIdx + 1;
    stp.stepNo = stepNo;

    const mainSubs = stp.subItems.filter((sub) => !isOkNgRole(sub.role));
    const okNgSubs = stp.subItems.filter((sub) => isOkNgRole(sub.role));

    const isMultiMain = mainSubs.length > 1;
    mainSubs.forEach((sub, mIdx) => {
      const subNo = mIdx + 1;
      sub.subIndex = subNo;
      sub.pxyCode = `P.${stepNo}.${subNo}`;

      if (mIdx === 0) {
        sub.role = 'PRIMARY_ACTION';
        sub.topLeftBadge = `STEP ${stepNo}`;
        sub.topRightBadge = isMultiMain ? `P.${stepNo}.1` : '';
        sub.badge = isMultiMain ? `P.${stepNo}.1` : `STEP ${stepNo}`;
      } else {
        if (sub.role === 'PRIMARY_ACTION') sub.role = 'CHAINED_ACTION';
        sub.topLeftBadge = '';
        sub.topRightBadge = `P.${stepNo}.${subNo}`;
        sub.badge = `P.${stepNo}.${subNo}`;
      }
    });

    okNgSubs.forEach((sub, kIdx) => {
      sub.subIndex = mainSubs.length + kIdx + 1;
      const tag = sub.role === 'NG_SAMPLE' ? 'NG' : 'OK';
      sub.pxyCode = tag;
      sub.topLeftBadge = '';
      sub.topRightBadge = tag;
      sub.badge = tag;
    });
  });

  return station;
}

export function reindexProject(project) {
  (project.stations || []).forEach((st, idx) => {
    st.orderIndex = idx + 1;
    reindexStation(st);
  });
  return project;
}

export function pickDefaultActionForUpload(station, photoOffsetIndex = 0, libOrProject = null) {
  const existingStepCount = (station.steps || []).length + photoOffsetIndex;
  const fam = station.family;

  if (fam === 'INPUT') return existingStepCount === 0 ? 'IN_PLACE_CARRIER' : 'DIP_INSERT_STD';
  if (fam === 'HI_DIP') return 'DIP_INSERT_POLAR';
  if (fam === 'WAVE') return existingStepCount === 0 ? 'WS_LOAD_CHAIN' : 'WS_UNLOAD_CARRIER';
  if (fam === 'VI_TU') return existingStepCount === 0 ? 'VI_CHECK_SOLDER' : 'VI_CHECK_COMP_SIDE';
  if (fam === 'ASSEMBLY') {
    if (existingStepCount === 0) return 'ASM_CONNECT_CABLE';
    if (existingStepCount === 1) return 'ASM_FASTEN_SCREW';
    return 'ASM_MOUNT_PART';
  }
  if (fam === 'TEST') return existingStepCount === 0 ? 'TST_LOAD_FIXTURE' : 'TST_RUN_JUDGE';
  if (fam === 'PACKING') {
    if (existingStepCount === 0) return 'PK_FINAL_VERIFY';
    if (existingStepCount === 1) return 'PK_BAG_TRAY';
    return 'PK_SEAL_CARTON';
  }

  const { primary } = getActionLabelsForFamily(fam, libOrProject);
  return primary[0]?.id || 'ASM_MOUNT_PART';
}

export function addImageToStation(project, stationId, imageMeta, options = {}) {
  const station = project.stations.find((s) => s.stationId === stationId);
  if (!station) return null;

  const actionId = options.actionLabelId || pickDefaultActionForUpload(station, 0, project);
  const role = options.role || (options.targetStepId ? 'CHAINED_ACTION' : 'PRIMARY_ACTION');

  const sub = createSubMedia(actionId, imageMeta, project, {
    role,
    params: options.params || {},
    annotations: options.annotations || []
  });

  if (options.targetStepId) {
    const targetStep = station.steps.find((st) => st.stepId === options.targetStepId);
    if (targetStep) {
      targetStep.subItems.push(sub);
      reindexStation(station);
      return { step: targetStep, sub };
    }
  }

  const newStep = createStep([sub]);
  station.steps.push(newStep);
  reindexStation(station);
  return { step: newStep, sub };
}

export function mergeStepIntoPrevious(project, stationId, stepId) {
  const station = project.stations.find((s) => s.stationId === stationId);
  if (!station) return false;
  const idx = station.steps.findIndex((st) => st.stepId === stepId);
  if (idx <= 0) return false;

  const prevStep = station.steps[idx - 1];
  const currStep = station.steps[idx];
  currStep.subItems.forEach((sub) => {
    if (!isOkNgRole(sub.role) && sub.role === 'PRIMARY_ACTION') {
      sub.role = 'CHAINED_ACTION';
    }
    prevStep.subItems.push(sub);
  });

  if (prevStep.ctManualSec != null && currStep.ctManualSec != null) {
    prevStep.ctManualSec = Number((prevStep.ctManualSec + currStep.ctManualSec).toFixed(2));
  }
  prevStep.manualTextOverride = null;
  station.steps.splice(idx, 1);
  reindexStation(station);
  return true;
}

export function splitSubMediaToNewStep(project, stationId, stepId, subId) {
  const station = project.stations.find((s) => s.stationId === stationId);
  if (!station) return false;
  const sIdx = station.steps.findIndex((st) => st.stepId === stepId);
  if (sIdx < 0) return false;
  const step = station.steps[sIdx];
  if (step.subItems.length <= 1) return false;

  const subIdx = step.subItems.findIndex((m) => m.subId === subId);
  if (subIdx < 0) return false;

  const [removedSub] = step.subItems.splice(subIdx, 1);
  if (!isOkNgRole(removedSub.role)) {
    removedSub.role = 'PRIMARY_ACTION';
  }
  step.manualTextOverride = null;

  const newStep = createStep([removedSub]);
  station.steps.splice(sIdx + 1, 0, newStep);
  reindexStation(station);
  return true;
}

export function applyActionLabelToSubMedia(project, sub, newActionLabelId) {
  const labelDef = findActionLabelById(newActionLabelId, project);
  sub.actionLabelId = labelDef.id;
  if (labelDef.defaultTool && !sub.params.toolName) {
    sub.params.toolName = labelDef.defaultTool.name;
    sub.params.toolSpec = labelDef.defaultTool.spec || '';
  }
  return sub;
}
