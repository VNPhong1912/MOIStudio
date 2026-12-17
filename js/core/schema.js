/**
 * schema.js
 * Core hierarchical data model & deterministic re-indexing mutations:
 * LineProject -> Station (Label) -> Step (1..N) -> SubMedia (P.X.Y).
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
  PRIMARY_ACTION: { id: 'PRIMARY_ACTION', label: 'Thao tác chính' },
  CHAINED_ACTION: { id: 'CHAINED_ACTION', label: 'Thao tác nối tiếp (P.X.Y)' },
  DETAIL_INSET:   { id: 'DETAIL_INSET',   label: 'Ảnh chi tiết / phóng đại vị trí' },
  OK_NG_COMPARE:  { id: 'OK_NG_COMPARE',  label: 'Ảnh tiêu chuẩn đối chiếu OK / NG' }
};

export function createProject(overrides = {}) {
  const today = new Date().toISOString().slice(0, 10);
  const project = {
    projectId: overrides.projectId || uid('proj'),
    meta: {
      modelName: 'PWR-MAIN-V1',
      fgPn: '900-24080-01A',
      docNoPrefix: 'MOI-',
      version: 'A0',
      taktTimeSec: 18.0,
      langMode: 'VI_ZH_EN',
      langOrder: ['vi', 'zh', 'en'],
      pageSize: 'B4_LANDSCAPE',
      singleImageBadgeMode: 'STEP_ONLY', // 'STEP_ONLY' | 'ALWAYS_PXY'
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

export function createStation(stationCode = 'HI1', overrides = {}) {
  const code = String(stationCode || 'ST1').trim();
  const family = overrides.family || detectStationFamily(code);
  const defaultTitle = buildDefaultStationTitle(code, family);
  const today = new Date().toISOString().slice(0, 10);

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
    historyNote: overrides.historyNote || 'Phát hành mới / Initial Release',
    steps: overrides.steps ? [...overrides.steps] : []
  };
}

export function createSubMedia(actionLabelId, imageMeta = {}, libOrProject = null, overrides = {}) {
  const labelDef = findActionLabelById(actionLabelId, libOrProject);
  return {
    subId: overrides.subId || uid('sub'),
    subIndex: 1,
    badge: 'P.1.1',
    pxyCode: 'P.1.1',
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

export function reindexStation(station, singleImageBadgeMode = 'STEP_ONLY') {
  station.steps = (station.steps || []).filter((stp) => stp && Array.isArray(stp.subItems) && stp.subItems.length > 0);
  station.steps.forEach((stp, sIdx) => {
    const stepNo = sIdx + 1;
    stp.stepNo = stepNo;
    const isMulti = stp.subItems.length > 1;
    stp.subItems.forEach((sub, mIdx) => {
      const subNo = mIdx + 1;
      sub.subIndex = subNo;
      sub.pxyCode = `P.${stepNo}.${subNo}`;
      if (isMulti || singleImageBadgeMode === 'ALWAYS_PXY') {
        sub.badge = `P.${stepNo}.${subNo}`;
      } else {
        sub.badge = `Step ${stepNo}`;
      }
      if (mIdx === 0 && sub.role !== 'PRIMARY_ACTION') {
        sub.role = 'PRIMARY_ACTION';
      } else if (mIdx > 0 && sub.role === 'PRIMARY_ACTION') {
        sub.role = 'CHAINED_ACTION';
      }
    });
  });
  return station;
}

export function reindexProject(project) {
  const badgeMode = project?.meta?.singleImageBadgeMode || 'STEP_ONLY';
  (project.stations || []).forEach((st, idx) => {
    st.orderIndex = idx + 1;
    reindexStation(st, badgeMode);
  });
  return project;
}

export function pickDefaultActionForUpload(station, photoOffsetIndex = 0, libOrProject = null) {
  const existingStepCount = (station.steps || []).length + photoOffsetIndex;
  const fam = station.family;

  if (fam === 'INPUT') {
    if (existingStepCount === 0) return 'IN_PLACE_CARRIER';
    return 'DIP_INSERT_STD';
  }
  if (fam === 'HI_DIP') {
    return 'DIP_INSERT_POLAR';
  }
  if (fam === 'WAVE') {
    return existingStepCount === 0 ? 'WS_LOAD_CHAIN' : 'WS_UNLOAD_CARRIER';
  }
  if (fam === 'VI_TU') {
    return existingStepCount === 0 ? 'VI_CHECK_SOLDER' : 'VI_CHECK_COMP_SIDE';
  }
  if (fam === 'ASSEMBLY') {
    if (existingStepCount === 0) return 'ASM_CHECK_MAT';
    if (existingStepCount === 1) return 'ASM_PLACE_JIG';
    return 'ASM_MOUNT_PART';
  }
  if (fam === 'TEST') {
    return existingStepCount === 0 ? 'TST_LOAD_FIXTURE' : 'TST_RUN_JUDGE';
  }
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

  const actionId =
    options.actionLabelId || pickDefaultActionForUpload(station, 0, project);

  const sub = createSubMedia(actionId, imageMeta, project, {
    role: options.targetStepId ? (options.role || 'CHAINED_ACTION') : 'PRIMARY_ACTION',
    params: options.params || {}
  });

  if (options.targetStepId) {
    const targetStep = station.steps.find((st) => st.stepId === options.targetStepId);
    if (targetStep) {
      targetStep.subItems.push(sub);
      reindexStation(station, project.meta.singleImageBadgeMode);
      return { step: targetStep, sub };
    }
  }

  const newStep = createStep([sub]);
  station.steps.push(newStep);
  reindexStation(station, project.meta.singleImageBadgeMode);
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
    sub.role = sub.role === 'PRIMARY_ACTION' ? 'CHAINED_ACTION' : sub.role;
    prevStep.subItems.push(sub);
  });

  if (prevStep.ctManualSec != null && currStep.ctManualSec != null) {
    prevStep.ctManualSec = Number((prevStep.ctManualSec + currStep.ctManualSec).toFixed(2));
  }
  prevStep.manualTextOverride = null;
  station.steps.splice(idx, 1);
  reindexStation(station, project.meta.singleImageBadgeMode);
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
  removedSub.role = 'PRIMARY_ACTION';
  step.manualTextOverride = null;

  const newStep = createStep([removedSub]);
  station.steps.splice(sIdx + 1, 0, newStep);
  reindexStation(station, project.meta.singleImageBadgeMode);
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
