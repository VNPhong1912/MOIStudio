/**
 * app.js
 * MOIStudio Pro Icon-First Spatial Controller (Layout 5 Refined Edition)
 * 100% Core Logic & OpenXML ISO B4 (A1:S55, 250x353mm) Export Preserved Untouched.
 *
 * Key UX Refinements:
 * - Left Input Pool: Vertical 1-column priority; automatically shifts to 2 columns ONLY when full
 * - Custom Frosted-Glass Pro Dropdowns (zero native OS <select> in main studio)
 * - Pure Professional Vector Icon Toolbars & Context Menu:
 *     * Select : Pointer cursor icon
 *     * Box    : Square icon cycling OFF -> Solid Square (lần 1) -> Dashed Square (lần 2) -> OFF (Esc cancels)
 *     * Number : Circle-1 numbered icon
 *     * Loupe  : Magnifier icon cycling OFF -> Size 1 -> Size 2 -> Size 3 (max 3x) -> OFF (Esc cancels)
 *     * OK / NG: Clean OK & NG badges (no "Mẫu" prefix)
 * - Label Selection (Right Panel & Right-Click Menu):
 *     * Strictly 2 suggested Labels on 1 row based on Station Family
 *     * Custom Pro Dropdown directly underneath to pick any replacement Label
 * - Manual STEP / P.X.Y structure controls placed at the very end (lowest priority, since auto-generated)
 */

import {
  LANG_ITEMS,
  STATION_FAMILIES,
  resolveActiveLangOrder,
  toggleLanguageInOrder,
  detectStationFamily,
  buildDefaultStationTitle,
  getActionLabelsForFamily,
  findActionLabelById,
  getEffectivePolarityOptions
} from '../core/labelRegistry.js';

import {
  uid,
  SUB_ROLES,
  isOkNgRole,
  createProject,
  createStation,
  createStep,
  reindexStation,
  reindexProject,
  addImageToStation,
  mergeStepIntoPrevious,
  splitSubMediaToNewStep,
  applyActionLabelToSubMedia,
  EMPTY_ACTION_LABEL_ID,
  isEmptyActionLabel,
  clearStepTextBox,
  resolveSheetTemplateMetrics,
  ensureSubTransform,
  rotateSubMedia90CW,
  applyCropToSubMedia,
  resetSubMediaCrop,
  resequenceSubMediaAnnotations
} from '../core/schema.js';

import { compileStepContent } from '../core/clauseCompiler.js';
import { computeStepCtSec, computeStationMetrics, computeLineBalance } from '../core/lineBalance.js';
import { solveStationPages, MAX_CELLS_PER_PAGE } from '../core/layoutSolver.js';
import {
  idbGet,
  idbSet,
  saveActiveProject,
  loadActiveProject,
  applyGlobalLibraryToProject,
  saveGlobalLibraryFromProject,
  buildDemoPthLineProject
} from '../storage/idbStore.js';
import {
  renderSubMediaIntoRect,
  resolveTransformedSource,
  computeSubMediaDrawRect,
  getAnnotationHitRegions,
  drawHeaderLeftBrandAndCompliance,
  drawHeaderRightPpeIcons
} from '../export/imageBaker.js';
import { exportProjectToXlsx } from '../export/xlsxExporter.js';
import { exportLineBalanceToXlsx } from '../export/lineBalanceExporter.js';
import { parseXlsxTemplateBytes } from '../export/xlsxTemplateParser.js';
import { LibraryWindowController, LIB_SYNC_CHANNEL } from './libraryWindow.js';
import {
  MACHINE_CATEGORIES,
  MACHINE_LIB_CHANNEL,
  loadMachineLibrary,
  updateMachineAlias,
  resetMachineAlias,
  upsertCustomMachine,
  deleteCustomMachine,
  resolveMachineEntry,
  isInlineMachineStation,
  createMachineFlowNode
} from '../core/machineLibrary.js';
import {
  MOI_BRIDGE_CHANNEL,
  dispatchBridgeToLayout3D,
  exportMoiLinkJsonFile,
  applyLayoutFeedbackToMoiProject
} from '../export/modelLayoutBridge.js';

const THEME_STORAGE_KEY = 'moi_studio_theme';
const EXCEL_TPL_STORAGE_KEY = 'moi_excel_template_v1';
const IDB_POOL_KEY = 'global_asset_pool_v1';
const IDB_CLIP_KEY = 'global_clipboard_vault_v1';
const MAX_HISTORY_STEPS = 35;

// Crisp Reusable Inline Vector SVGs
const SVG_ICONS = {
  cursor: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 3l7.2 17 2.6-7.4 7.4-2.6L4 3z"/></svg>`,
  boxOff: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>`,
  boxSolid: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/></svg>`,
  boxDashed: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3.6 2.6"/></svg>`,
  number: `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M10.5 9.5L12 8v8"/><line x1="10" y1="16" x2="14" y2="16"/></svg>`,
  loupe: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="6.8"/><line x1="20.5" y1="20.5" x2="16" y2="16"/><line x1="11" y1="8.2" x2="11" y2="13.8"/><line x1="8.2" y1="11" x2="13.8" y2="11"/></svg>`,
  crop: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/></svg>`,
  rotate: `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 2v6h-6"/><path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M3 22v-6h6"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/></svg>`,
  undo: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13"/></svg>`,
  tag: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>`,
  book: `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  polarity: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><line x1="8" y1="12" x2="12" y2="12"/><line x1="10" y1="10" x2="10" y2="14"/><line x1="14.5" y1="12" x2="17.5" y2="12"/></svg>`,
  layers: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  station: `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="3" y1="10" x2="21" y2="10"/></svg>`,
  chevDown: `<svg class="pro-dd-chev" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>`,
  check: `<svg class="pro-dd-check" viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`,
  copy: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>`,
  cut: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>`,
  paste: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>`,
  trash: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/></svg>`,
  merge: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>`,
  split: `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`
};

const state = {
  project: null,
  assetPool: [],
  clipboardVault: [],
  poolFilter: 'ALL',
  leftCollapsed: false,
  rightCollapsed: false,
  rightTab: 'TOOLS',
  manualDrawerOpen: false,

  activeStationId: null,
  activeStepId: null,
  activeSubId: null,
  selectionFocus: 'PHOTO',

  // Multi-Click Tool State Machine (ESC resets all back to SELECT / OFF)
  sheetTool: 'SELECT', // 'SELECT' | 'REGION_BOX' | 'SEQ_PIN' | 'LOUPE' | 'CROP'
  boxLineStyle: 'OFF', // 'OFF' | 'SOLID' | 'DASHED'
  loupeLevel: 0, // 0 | 1 | 2 | 3

  // Selected single annotation in SELECT pointer mode ({ subId, idx } | null)
  selectedAnnot: null,
  annotDrag: null,
  cropDrag: null,

  // Memory-Light Global Undo/Redo History (35 steps, base64 strings interned by reference)
  undoStack: [],
  redoStack: [],
  lastHistoryCoalesceKey: null,
  lastHistoryCoalesceTs: 0,

  renamingStationId: null,
  pendingSheetGlide: null,
  zoomPct: 86,

  ctxPhotoTarget: null,
  ctxStationId: null,
  activeDropdownTrigger: null,

  dragPayload: null,
  mergeHoverStepId: null,
  mergeArmedStepId: null,

  lastModalOpener: null,
  imageCache: new Map(),
  dragBox: null,
  excelTemplateSheets: {},
  machineLib: loadMachineLibrary(),
  machinePickerQuery: ''
};

let libController = null;
let saveTimer = null;
let poolSaveTimer = null;
let toastTimer = null;
let mergeDwellTimer = null;
let splitHoldTimer = null;

// ================= MEMORY-LIGHT GLOBAL UNDO / REDO ENGINE (CTRL+Z / CTRL+Y) =================
const _histBlobPool = new Map();
const _histBlobReverse = new Map();
let _histBlobSeq = 1;

function internHistoryBlob(str) {
  if (typeof str !== 'string' || str.length < 256) return str;
  if (_histBlobReverse.has(str)) return _histBlobReverse.get(str);
  const token = `__HIST_BLOB_${_histBlobSeq++}__`;
  _histBlobPool.set(token, str);
  _histBlobReverse.set(str, token);
  return token;
}

function deinternHistoryBlob(val) {
  if (typeof val === 'string' && _histBlobPool.has(val)) {
    return _histBlobPool.get(val);
  }
  return val;
}

function captureHistorySnapshot() {
  if (!state.project) return null;
  const compact = structuredClone(state.project);
  if (compact.meta?.brandLogoDataUrl) {
    compact.meta.brandLogoDataUrl = internHistoryBlob(compact.meta.brandLogoDataUrl);
  }
  for (const st of compact.stations || []) {
    for (const stp of st.steps || []) {
      for (const sub of stp.subItems || []) {
        if (sub.imageDataUrl) {
          sub.imageDataUrl = internHistoryBlob(sub.imageDataUrl);
        }
      }
    }
  }
  return {
    project: compact,
    activeStationId: state.activeStationId,
    activeStepId: state.activeStepId,
    activeSubId: state.activeSubId,
    selectedAnnot: state.selectedAnnot ? { ...state.selectedAnnot } : null
  };
}

function restoreHistorySnapshot(snap) {
  if (!snap?.project) return;
  const hydrated = structuredClone(snap.project);
  if (hydrated.meta?.brandLogoDataUrl) {
    hydrated.meta.brandLogoDataUrl = deinternHistoryBlob(hydrated.meta.brandLogoDataUrl);
  }
  for (const st of hydrated.stations || []) {
    for (const stp of st.steps || []) {
      for (const sub of stp.subItems || []) {
        if (sub.imageDataUrl) {
          sub.imageDataUrl = deinternHistoryBlob(sub.imageDataUrl);
        }
      }
    }
  }
  state.project = reindexProject(hydrated);
  state.activeStationId = snap.activeStationId;
  state.activeStepId = snap.activeStepId;
  state.activeSubId = snap.activeSubId;
  state.selectedAnnot = snap.selectedAnnot ? { ...snap.selectedAnnot } : null;
}

function syncUndoRedoButtons() {
  const btnU = document.getElementById('btnGlobalUndo');
  const btnR = document.getElementById('btnGlobalRedo');
  if (btnU) btnU.disabled = state.undoStack.length === 0;
  if (btnR) btnR.disabled = state.redoStack.length === 0;
}

function pushHistorySnapshot(coalesceKey = null) {
  if (!state.project) return;
  const now = Date.now();
  if (
    coalesceKey &&
    state.lastHistoryCoalesceKey === coalesceKey &&
    now - state.lastHistoryCoalesceTs < 950
  ) {
    state.lastHistoryCoalesceTs = now;
    return;
  }
  state.lastHistoryCoalesceKey = coalesceKey;
  state.lastHistoryCoalesceTs = now;

  const snap = captureHistorySnapshot();
  if (!snap) return;
  state.undoStack.push(snap);
  if (state.undoStack.length > MAX_HISTORY_STEPS) {
    state.undoStack.shift();
  }
  state.redoStack = [];
  syncUndoRedoButtons();
}

function performGlobalUndo() {
  if (state.undoStack.length === 0) return;
  const curSnap = captureHistorySnapshot();
  if (curSnap) state.redoStack.push(curSnap);
  const prev = state.undoStack.pop();
  state.lastHistoryCoalesceKey = null;
  restoreHistorySnapshot(prev);
  ensureValidSelection();
  syncUndoRedoButtons();
  scheduleSave();
  renderAll();
  showToast('↶ Hoàn tác (Ctrl+Z)');
}

function performGlobalRedo() {
  if (state.redoStack.length === 0) return;
  const curSnap = captureHistorySnapshot();
  if (curSnap) state.undoStack.push(curSnap);
  const next = state.redoStack.pop();
  state.lastHistoryCoalesceKey = null;
  restoreHistorySnapshot(next);
  ensureValidSelection();
  syncUndoRedoButtons();
  scheduleSave();
  renderAll();
  showToast('↷ Làm lại (Ctrl+Y)');
}

// ================= BASIC UTILITIES & PERSISTENCE =================
function showToast(msg) {
  const el = document.getElementById('studioToast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 1900);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (state.project) {
      saveActiveProject(state.project).catch(() => {});
    }
  }, 220);
}

async function persistPoolsToIdb() {
  try {
    const poolMeta = [];
    for (const a of state.assetPool) {
      if (a.imageDataUrl) {
        await idbSet('images', `pool_${a.assetId}`, a.imageDataUrl);
      }
      poolMeta.push({
        assetId: a.assetId,
        fileName: a.fileName,
        naturalWidth: a.naturalWidth,
        naturalHeight: a.naturalHeight
      });
    }
    await idbSet('kv', IDB_POOL_KEY, poolMeta);

    const clipMeta = [];
    for (const c of state.clipboardVault) {
      const copy = structuredClone(c);
      if (copy.thumbUrl) {
        await idbSet('images', `clip_thumb_${copy.clipId}`, copy.thumbUrl);
        copy.thumbUrl = '';
      }
      if (copy.itemType === 'PHOTO' && copy.payload?.sub?.imageDataUrl) {
        await idbSet('images', `clip_sub_${copy.clipId}`, copy.payload.sub.imageDataUrl);
        copy.payload.sub.imageDataUrl = '';
      }
      if (copy.itemType === 'STATION' && Array.isArray(copy.payload?.steps)) {
        for (const stp of copy.payload.steps) {
          for (const sub of stp.subItems || []) {
            if (sub.imageDataUrl) {
              const k = `clip_st_${copy.clipId}_${sub.subId}`;
              sub._clipImgKey = k;
              await idbSet('images', k, sub.imageDataUrl);
              sub.imageDataUrl = '';
            }
          }
        }
      }
      clipMeta.push(copy);
    }
    await idbSet('kv', IDB_CLIP_KEY, clipMeta);
  } catch {}
}

function schedulePoolSave() {
  clearTimeout(poolSaveTimer);
  poolSaveTimer = setTimeout(() => {
    persistPoolsToIdb();
  }, 260);
}

async function hydratePoolsFromIdb() {
  try {
    const poolMeta = (await idbGet('kv', IDB_POOL_KEY)) || [];
    const loadedPool = [];
    for (const m of poolMeta) {
      const url = await idbGet('images', `pool_${m.assetId}`);
      if (url) loadedPool.push({ ...m, imageDataUrl: url });
    }
    state.assetPool = loadedPool;

    const clipMeta = (await idbGet('kv', IDB_CLIP_KEY)) || [];
    const loadedClips = [];
    for (const c of clipMeta) {
      const thumb = await idbGet('images', `clip_thumb_${c.clipId}`);
      if (thumb) c.thumbUrl = thumb;
      if (c.itemType === 'PHOTO' && c.payload?.sub) {
        const subUrl = await idbGet('images', `clip_sub_${c.clipId}`);
        if (subUrl) c.payload.sub.imageDataUrl = subUrl;
      } else if (c.itemType === 'STATION' && Array.isArray(c.payload?.steps)) {
        for (const stp of c.payload.steps) {
          for (const sub of stp.subItems || []) {
            if (sub._clipImgKey) {
              const u = await idbGet('images', sub._clipImgKey);
              if (u) sub.imageDataUrl = u;
              delete sub._clipImgKey;
            }
          }
        }
      }
      loadedClips.push(c);
    }
    state.clipboardVault = loadedClips;
  } catch {}
}

function seedAssetPoolFromProjectIfEmpty(project) {
  if (!project || state.assetPool.length > 0) return;
  const seen = new Set();
  for (const st of project.stations || []) {
    for (const stp of st.steps || []) {
      for (const sub of stp.subItems || []) {
        if (!sub.imageDataUrl) continue;
        const sig = sub.fileName || sub.imageDataUrl.slice(0, 120);
        if (seen.has(sig)) continue;
        seen.add(sig);
        const assetId = uid('pool');
        sub.params = sub.params || {};
        sub.params._poolAssetId = assetId;
        state.assetPool.push({
          assetId,
          fileName: sub.fileName || `${st.stationCode}_${sub.badge}.png`,
          imageDataUrl: sub.imageDataUrl,
          naturalWidth: sub.naturalWidth || 1280,
          naturalHeight: sub.naturalHeight || 960
        });
      }
    }
  }
  if (state.assetPool.length > 0) schedulePoolSave();
}

function getActiveStation() {
  return (
    state.project?.stations?.find((s) => s.stationId === state.activeStationId) ||
    state.project?.stations?.[0] ||
    null
  );
}

function getActiveStep(station = getActiveStation()) {
  if (!station) return null;
  return station.steps.find((st) => st.stepId === state.activeStepId) || station.steps[0] || null;
}

function getActiveSub(step = getActiveStep()) {
  if (!step) return null;
  return step.subItems.find((m) => m.subId === state.activeSubId) || step.subItems[0] || null;
}

function ensureValidSelection() {
  const st = getActiveStation();
  state.activeStationId = st ? st.stationId : null;
  const stp = getActiveStep(st);
  state.activeStepId = stp ? stp.stepId : null;
  const sub = getActiveSub(stp);
  state.activeSubId = sub ? sub.subId : null;
}

function computeFitZoomPct() {
  const leftW = state.leftCollapsed ? 42 : 174;
  const rightW = state.rightCollapsed ? 42 : 256;
  const availW = Math.max(420, window.innerWidth - leftW - rightW - 70);
  const availH = Math.max(320, window.innerHeight - 128);
  const raw = Math.floor(Math.min(availW / 1120, availH / 793) * 100);
  return Math.max(48, Math.min(115, raw));
}

function getCurrentTheme() {
  const attr = document.documentElement.getAttribute('data-theme');
  return attr === 'day' || attr === 'light' ? 'day' : 'night';
}

function applyTheme(theme) {
  const normalized = theme === 'day' ? 'day' : 'night';
  document.documentElement.setAttribute('data-theme', normalized);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {}
  syncThemeControls();
}

function syncThemeControls() {
  const isDay = getCurrentTheme() === 'day';
  const sunIcon = document.getElementById('iconThemeSun');
  const moonIcon = document.getElementById('iconThemeMoon');
  if (sunIcon && moonIcon) {
    sunIcon.hidden = isDay;
    moonIcon.hidden = !isDay;
  }
  document.getElementById('btnThemeDay')?.classList.toggle('active', isDay);
  document.getElementById('btnThemeNight')?.classList.toggle('active', !isDay);
}

function getCachedImage(dataUrl, onLoaded) {
  if (!dataUrl) return null;
  if (state.imageCache.has(dataUrl)) {
    const cached = state.imageCache.get(dataUrl);
    if (cached.complete) return cached;
    return null;
  }
  const img = new Image();
  state.imageCache.set(dataUrl, img);
  img.onload = () => onLoaded?.();
  img.src = dataUrl;
  return null;
}

function readFileAsImageMeta(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result;
      const img = new Image();
      img.onload = () =>
        resolve({
          imageDataUrl: dataUrl,
          fileName: file.name,
          naturalWidth: img.naturalWidth || 1280,
          naturalHeight: img.naturalHeight || 960
        });
      img.onerror = () =>
        resolve({
          imageDataUrl: dataUrl,
          fileName: file.name,
          naturalWidth: 1280,
          naturalHeight: 960
        });
      img.src = dataUrl;
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function generateNextStationCode(baseCode = null) {
  const stations = (state.project?.stations || []).filter((s) => !isInlineMachineStation(s));
  const existing = new Set((state.project?.stations || []).map((s) => String(s.stationCode || '').toUpperCase()));
  const ref = String(baseCode || stations[stations.length - 1]?.stationCode || 'A0').trim();
  const match = ref.match(/^([A-Za-z_-]+)(\d+)$/);
  if (match) {
    const prefix = match[1].toUpperCase();
    let num = Number(match[2]) + 1;
    while (existing.has(`${prefix}${num}`)) num += 1;
    return `${prefix}${num}`;
  }
  if (baseCode) {
    let cp = 2;
    while (existing.has(`${ref.toUpperCase()}_${cp}`)) cp += 1;
    return `${ref}_${cp}`;
  }
  let idx = stations.length + 1;
  while (existing.has(`A${idx}`)) idx += 1;
  return `A${idx}`;
}

// ================= CUSTOM PRO FROSTED-GLASS DROPDOWN ENGINE =================
function closeProDropdown() {
  const portal = document.getElementById('proDropdownPortal');
  if (portal) portal.hidden = true;
  if (state.activeDropdownTrigger) {
    state.activeDropdownTrigger.classList.remove('is-open');
    state.activeDropdownTrigger = null;
  }
}

/**
 * Mounts a custom Frosted-Glass Pro Dropdown inside `hostEl`.
 * groups: [{ groupLabel?: string, items: [{ value, label }] }]
 */
function mountProDropdown(hostEl, { iconSvg, displayText, hasOverride = false, groups, selectedValue, searchable = false, onSelect }) {
  if (!hostEl) return;

  hostEl.innerHTML = `
    <button type="button" class="pro-dd-trigger ${hasOverride ? 'has-override' : ''}">
      <span class="pro-dd-lead">
        ${iconSvg || ''}
        <span class="pro-dd-text">${escapeHtml(displayText)}</span>
      </span>
      ${SVG_ICONS.chevDown}
    </button>
  `;

  const triggerBtn = hostEl.querySelector('.pro-dd-trigger');
  triggerBtn.onclick = (e) => {
    e.stopPropagation();
    const portal = document.getElementById('proDropdownPortal');
    if (state.activeDropdownTrigger === triggerBtn && !portal.hidden) {
      closeProDropdown();
      return;
    }

    closeProDropdown();
    state.activeDropdownTrigger = triggerBtn;
    triggerBtn.classList.add('is-open');

    const renderList = (query = '') => {
      const q = query.trim().toLowerCase();
      const htmlParts = [];
      for (const grp of groups) {
        const matched = grp.items.filter((it) => !q || it.label.toLowerCase().includes(q));
        if (matched.length === 0) continue;
        if (grp.groupLabel) {
          htmlParts.push(`<div class="pro-dd-group-hdr">${escapeHtml(grp.groupLabel)}</div>`);
        }
        for (const it of matched) {
          const isSel = it.value === selectedValue;
          htmlParts.push(`
            <button type="button" class="pro-dd-item ${isSel ? 'selected' : ''}" data-dd-val="${escapeHtml(it.value)}">
              <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(it.label)}</span>
              ${isSel ? SVG_ICONS.check : ''}
            </button>
          `);
        }
      }
      return htmlParts.length > 0
        ? htmlParts.join('')
        : `<div style="padding:8px; text-align:center; color:var(--text-muted); font-size:11px;">Không tìm thấy</div>`;
    };

    portal.innerHTML = `
      ${searchable ? `<input id="proDdSearchInput" class="pro-dd-search" type="text" placeholder="Tìm nhanh..." />` : ''}
      <div id="proDdListHost" class="pro-dd-list">${renderList('')}</div>
    `;
    portal.hidden = false;

    const bindItems = () => {
      portal.querySelectorAll('[data-dd-val]').forEach((itemBtn) => {
        itemBtn.onclick = (ev) => {
          ev.stopPropagation();
          const val = itemBtn.dataset.ddVal;
          closeProDropdown();
          onSelect?.(val);
        };
      });
    };
    bindItems();

    const searchInp = portal.querySelector('#proDdSearchInput');
    if (searchInp) {
      searchInp.onclick = (ev) => ev.stopPropagation();
      searchInp.oninput = () => {
        portal.querySelector('#proDdListHost').innerHTML = renderList(searchInp.value);
        bindItems();
      };
      setTimeout(() => searchInp.focus(), 10);
    }

    // Smart Viewport Clamping & Auto-Flip Upward
    const rect = triggerBtn.getBoundingClientRect();
    const pw = Math.max(rect.width, 224);
    portal.style.width = `${pw}px`;
    const ph = portal.offsetHeight || 220;
    const left = Math.max(8, Math.min(window.innerWidth - pw - 8, rect.left));
    const spaceBelow = window.innerHeight - rect.bottom - 10;
    const top = spaceBelow >= ph || rect.top < ph ? rect.bottom + 5 : Math.max(8, rect.top - ph - 5);

    portal.style.left = `${left}px`;
    portal.style.top = `${top}px`;
  };
}

// ================= MULTI-CLICK ICON TOOL STATE MACHINE & 2 SUGGESTED LABELS =================
function resetActiveDrawingTools(silent = true) {
  const wasActive =
    state.sheetTool !== 'SELECT' || state.dragBox !== null || state.cropDrag !== null;
  state.dragBox = null;
  state.cropDrag = null;
  state.annotDrag = null;
  state.sheetTool = 'SELECT';
  state.boxLineStyle = 'OFF';
  state.loupeLevel = 0;
  syncAllToolIconStrips();
  document.querySelectorAll('.moi-floating-photo').forEach((cvs) => cvs.classList.remove('tool-armed'));
  if (!silent && wasActive) {
    showToast('Đã hủy công cụ (Esc)');
  }
}

function cycleRegionBoxTool() {
  state.selectedAnnot = null;
  state.cropDrag = null;
  if (state.sheetTool !== 'REGION_BOX' || state.boxLineStyle === 'OFF') {
    state.sheetTool = 'REGION_BOX';
    state.boxLineStyle = 'SOLID';
    state.loupeLevel = 0;
    showToast('Khoanh nét liền (Bấm lần 2: Nét đứt · Esc: Hủy)');
  } else if (state.boxLineStyle === 'SOLID') {
    state.sheetTool = 'REGION_BOX';
    state.boxLineStyle = 'DASHED';
    showToast('Khoanh nét đứt (Esc: Hủy)');
  } else {
    resetActiveDrawingTools(true);
  }
  syncAllToolIconStrips();
}

function toggleSeqPinTool() {
  state.selectedAnnot = null;
  state.cropDrag = null;
  if (state.sheetTool === 'SEQ_PIN') {
    resetActiveDrawingTools(true);
  } else {
    state.sheetTool = 'SEQ_PIN';
    state.boxLineStyle = 'OFF';
    state.loupeLevel = 0;
    showToast('Đánh số thứ tự (Esc: Hủy)');
  }
  syncAllToolIconStrips();
}

function cycleLoupeTool(targetSub = getActiveSub()) {
  state.selectedAnnot = null;
  state.cropDrag = null;
  if (state.sheetTool !== 'LOUPE' || state.loupeLevel === 0) {
    state.sheetTool = 'LOUPE';
    state.loupeLevel = 1;
    state.boxLineStyle = 'OFF';
  } else if (state.loupeLevel < 3) {
    state.loupeLevel += 1;
  } else {
    resetActiveDrawingTools(true);
    syncAllToolIconStrips();
    return;
  }

  // If the active photo already has a Loupe as its most recent annotation, scale it live up to 3x too!
  if (targetSub && Array.isArray(targetSub.annotations) && targetSub.annotations.length > 0) {
    const lastAnn = targetSub.annotations[targetSub.annotations.length - 1];
    if (lastAnn.type === 'LOUPE') {
      pushHistorySnapshot(`LOUPE_LVL_${targetSub.subId}`);
      lastAnn.sizeLevel = state.loupeLevel;
      delete lastAnn.rPct;
      scheduleSave();
      renderDraftingStage();
    }
  }

  showToast(`Kính lúp cỡ ${state.loupeLevel}/3 (Bấm tiếp tăng cỡ · Esc: Hủy)`);
  syncAllToolIconStrips();
}

function toggleCropTool() {
  state.selectedAnnot = null;
  state.dragBox = null;
  if (state.sheetTool === 'CROP') {
    resetActiveDrawingTools(true);
    renderDraftingStage();
  } else {
    state.sheetTool = 'CROP';
    state.boxLineStyle = 'OFF';
    state.loupeLevel = 0;
    syncAllToolIconStrips();
    renderDraftingStage();
    showToast('Kéo khung sáng trên ảnh để Crop (Esc: Hủy)');
  }
}

function rotatePhoto90(targetSub = getActiveSub()) {
  if (!targetSub) return;
  pushHistorySnapshot();
  state.selectedAnnot = null;
  rotateSubMedia90CW(targetSub);
  scheduleSave();
  renderAll();
  const deg = targetSub.transform?.rotateDeg || 0;
  showToast(`↻ Đã xoay ảnh 90° (${deg}° · Phím R)`);
}

function resetPhotoCrop(targetSub = getActiveSub()) {
  if (!targetSub || !targetSub.transform?.crop) return;
  pushHistorySnapshot();
  state.selectedAnnot = null;
  if (resetSubMediaCrop(targetSub)) {
    scheduleSave();
    renderAll();
    showToast('↺ Đã khôi phục khung ảnh gốc');
  }
}

function toggleOkNgRole(step, sub, targetRole) {
  if (!step || !sub) return;
  pushHistorySnapshot();
  if (sub.role === targetRole) {
    sub.role = step.subItems[0]?.subId === sub.subId ? 'PRIMARY_ACTION' : 'CHAINED_ACTION';
  } else {
    sub.role = targetRole;
  }
  reindexProject(state.project);
  step.manualTextOverride = null;
  scheduleSave();
  renderAll();
}

function buildToolIconStripHtml(sub, withUndo = false) {
  const isSelect = state.sheetTool === 'SELECT';
  const isBox = state.sheetTool === 'REGION_BOX' && state.boxLineStyle !== 'OFF';
  const isNum = state.sheetTool === 'SEQ_PIN';
  const isLoupe = state.sheetTool === 'LOUPE' && state.loupeLevel > 0;
  const isCrop = state.sheetTool === 'CROP';
  const hasCrop = Boolean(sub?.transform?.crop);
  const rotDeg = sub?.transform?.rotateDeg || 0;
  const isOk = sub?.role === 'OK_SAMPLE';
  const isNg = sub?.role === 'NG_SAMPLE';

  const boxIcon =
    !isBox
      ? SVG_ICONS.boxOff
      : state.boxLineStyle === 'DASHED'
      ? `${SVG_ICONS.boxDashed}<span class="tool-pip">--</span>`
      : `${SVG_ICONS.boxSolid}<span class="tool-pip">—</span>`;

  const loupeIcon = isLoupe
    ? `${SVG_ICONS.loupe}<span class="tool-pip">${state.loupeLevel}×</span>`
    : SVG_ICONS.loupe;

  const cropIcon = hasCrop && !isCrop
    ? `${SVG_ICONS.crop}<span class="tool-pip">✓</span>`
    : SVG_ICONS.crop;

  const rotIcon = rotDeg
    ? `${SVG_ICONS.rotate}<span class="tool-pip">${rotDeg}°</span>`
    : `${SVG_ICONS.rotate}<span class="tool-pip">R</span>`;

  return `
    <button type="button" class="tool-icon-tile ${isSelect ? 'active' : ''}" data-icon-act="SELECT" title="Con trỏ: Chọn / Kéo / Sửa góc / Nháy đúp sửa chữ / Delete xóa dấu">
      ${SVG_ICONS.cursor}
    </button>
    <button type="button" class="tool-icon-tile ${isBox ? 'active' : ''}" data-icon-act="BOX" title="Khoanh vùng (Lần 1: Nét liền · Lần 2: Nét đứt · Esc: Hủy)">
      ${boxIcon}
    </button>
    <button type="button" class="tool-icon-tile ${isNum ? 'active' : ''}" data-icon-act="NUM" title="Đánh số thứ tự (Esc: Hủy)">
      ${SVG_ICONS.number}
    </button>
    <button type="button" class="tool-icon-tile ${isLoupe ? 'active' : ''}" data-icon-act="LOUPE" title="Kính lúp (Bấm tối đa 3 lần tăng cỡ 1× -> 3× · Esc: Hủy)">
      ${loupeIcon}
    </button>
    <button type="button" class="tool-icon-tile ${isCrop ? 'active' : ''}" data-icon-act="CROP" title="Cắt khung ảnh Crop (Kéo vùng cần lấy · Esc: Hủy)">
      ${cropIcon}
    </button>
    <button type="button" class="tool-icon-tile" data-icon-act="ROTATE" title="Xoay ảnh +90° (Phím tắt: R)">
      ${rotIcon}
    </button>
    <button type="button" class="tool-icon-tile ok-tile ${isOk ? 'active' : ''}" data-icon-act="OK" title="Đánh dấu OK">
      OK
    </button>
    <button type="button" class="tool-icon-tile ng-tile ${isNg ? 'active' : ''}" data-icon-act="NG" title="Đánh dấu NG">
      NG
    </button>
    ${
      withUndo
        ? `<button type="button" class="tool-icon-tile" data-icon-act="UNDO" title="Hoàn tác (Ctrl+Z)">${SVG_ICONS.undo}</button>`
        : ''
    }
  `;
}

function wireToolIconStripEvents(containerEl, step, sub) {
  if (!containerEl) return;
  containerEl.querySelectorAll('[data-icon-act]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const act = btn.dataset.iconAct;
      if (act === 'SELECT') resetActiveDrawingTools(true);
      else if (act === 'BOX') {
        closeContextMenus();
        cycleRegionBoxTool();
      } else if (act === 'NUM') {
        closeContextMenus();
        toggleSeqPinTool();
      } else if (act === 'LOUPE') {
        closeContextMenus();
        cycleLoupeTool(sub);
      } else if (act === 'CROP') {
        closeContextMenus();
        toggleCropTool();
      } else if (act === 'ROTATE') {
        closeContextMenus();
        rotatePhoto90(sub);
      } else if (act === 'OK') {
        closeContextMenus();
        toggleOkNgRole(step, sub, 'OK_SAMPLE');
      } else if (act === 'NG') {
        closeContextMenus();
        toggleOkNgRole(step, sub, 'NG_SAMPLE');
      } else if (act === 'UNDO') {
        closeContextMenus();
        performGlobalUndo();
      }
    };
  });
}

function syncAllToolIconStrips() {
  const station = getActiveStation();
  const step = getActiveStep(station);
  const sub = getActiveSub(step);

  const rightBar = document.getElementById('rightToolIconBar');
  if (rightBar && sub) {
    rightBar.innerHTML = buildToolIconStripHtml(sub, false);
    wireToolIconStripEvents(rightBar, step, sub);
  }
  const cropRow = document.getElementById('rightCropResetRow');
  if (cropRow) {
    cropRow.hidden = !sub?.transform?.crop;
  }

  const ctxBar = document.getElementById('ctxTopIconBar');
  if (ctxBar && state.ctxPhotoTarget) {
    const cStep = station?.steps.find((s) => s.stepId === state.ctxPhotoTarget.stepId);
    const cSub = cStep?.subItems.find((m) => m.subId === state.ctxPhotoTarget.subId);
    if (cStep && cSub) {
      ctxBar.innerHTML = buildToolIconStripHtml(cSub, true);
      wireToolIconStripEvents(ctxBar, cStep, cSub);
    }
  }

  document.querySelectorAll('.moi-floating-photo').forEach((cvs) => {
    cvs.classList.toggle('tool-armed', state.sheetTool !== 'SELECT');
  });
}

/**
 * Returns strictly the top 2 suggested Action Labels based on the Station's Family/Label,
 * plus grouped items for the Pro Replacement Dropdown directly underneath.
 */
function buildTwoSuggestionsAndDropdownGroups(station) {
  const fam = station?.family || 'ASSEMBLY';
  const { primary, others } = getActionLabelsForFamily(fam, state.project);
  const topTwo = primary.slice(0, 2);
  const famName = STATION_FAMILIES[fam]?.nameVi || fam;

  const otherGroupsMap = new Map();
  for (const item of others) {
    const gName = STATION_FAMILIES[item.family]?.nameVi || item.family;
    if (!otherGroupsMap.has(gName)) otherGroupsMap.set(gName, []);
    otherGroupsMap.get(gName).push({ value: item.id, label: item.shortName.vi });
  }

  const groups = [
    {
      groupLabel: 'Trạng thái ô nội dung',
      items: [{ value: EMPTY_ACTION_LABEL_ID, label: '∅ Trống nội dung (Xóa TextBox)' }]
    },
    {
      groupLabel: famName,
      items: primary.map((a) => ({ value: a.id, label: a.shortName.vi }))
    },
    ...[...otherGroupsMap.entries()].map(([groupLabel, items]) => ({ groupLabel, items }))
  ];

  return { topTwo, groups };
}

function deleteStepTextBoxAction(step) {
  if (!step) return;
  const compiled = compileStepContent(step, state.project);
  if (!compiled.hasTextBox && step.subItems.every((s) => isOkNgRole(s.role) || isEmptyActionLabel(s))) {
    return;
  }
  pushHistorySnapshot();
  clearStepTextBox(state.project, step);
  if (state.selectionFocus === 'TEXTBOX') {
    state.selectionFocus = 'PHOTO';
  }
  scheduleSave();
  renderAll();
  showToast('∅ Đã xóa TextBox (Chọn Label hoặc Ctrl+Z để khôi phục)');
}

function toggleSubEmptyTextState(station, step, sub) {
  if (!step || !sub) return;
  pushHistorySnapshot();
  if (isEmptyActionLabel(sub)) {
    const { topTwo } = buildTwoSuggestionsAndDropdownGroups(station);
    const fallbackId =
      (sub.prevActionLabelId && sub.prevActionLabelId !== EMPTY_ACTION_LABEL_ID
        ? sub.prevActionLabelId
        : topTwo[0]?.id) || 'ASM_MOUNT_PART';
    applyActionLabelToSubMedia(state.project, sub, fallbackId);
    step.manualTextOverride = null;
    showToast('Đã khôi phục ô nội dung TextBox');
  } else {
    applyActionLabelToSubMedia(state.project, sub, EMPTY_ACTION_LABEL_ID);
    step.manualTextOverride = null;
    showToast('∅ Đã ẩn nội dung ảnh này (Empty)');
  }
  scheduleSave();
  renderAll();
}

// ================= DEEP CLONE & CLIPBOARD HELPERS =================
function deepCloneSubMedia(sub) {
  const cloned = structuredClone(sub);
  cloned.subId = uid('sub');
  cloned.imageAssetId = uid('asset');
  return cloned;
}

function deepCloneStation(station) {
  const cloned = structuredClone(station);
  cloned.stationId = uid('st');
  cloned.stationCode = generateNextStationCode(station.stationCode);
  cloned.steps = (cloned.steps || []).map((stp) => ({
    ...stp,
    stepId: uid('stp'),
    subItems: (stp.subItems || []).map((sub) => deepCloneSubMedia(sub))
  }));
  reindexStation(cloned);
  return cloned;
}

function mergeStepIntoTarget(station, sourceStepId, targetStepId) {
  if (!station || !sourceStepId || !targetStepId || sourceStepId === targetStepId) return false;
  const srcIdx = station.steps.findIndex((s) => s.stepId === sourceStepId);
  const dstIdx = station.steps.findIndex((s) => s.stepId === targetStepId);
  if (srcIdx < 0 || dstIdx < 0) return false;

  const srcStep = station.steps[srcIdx];
  const dstStep = station.steps[dstIdx];

  for (const sub of srcStep.subItems) {
    if (!isOkNgRole(sub.role) && sub.role === 'PRIMARY_ACTION') {
      sub.role = 'CHAINED_ACTION';
    }
    dstStep.subItems.push(sub);
  }

  if (dstStep.ctManualSec != null && srcStep.ctManualSec != null) {
    dstStep.ctManualSec = Number((dstStep.ctManualSec + srcStep.ctManualSec).toFixed(2));
  }
  dstStep.manualTextOverride = null;
  station.steps.splice(srcIdx, 1);
  reindexStation(station);
  return true;
}

function placePoolAssetIntoStation(asset, targetStepId = null) {
  const station = getActiveStation();
  if (!station || !asset) return null;
  pushHistorySnapshot();
  const res = addImageToStation(
    state.project,
    station.stationId,
    {
      imageDataUrl: asset.imageDataUrl,
      fileName: asset.fileName,
      naturalWidth: asset.naturalWidth,
      naturalHeight: asset.naturalHeight
    },
    {
      targetStepId,
      role: targetStepId ? 'CHAINED_ACTION' : 'PRIMARY_ACTION',
      params: { _poolAssetId: asset.assetId }
    }
  );
  if (res) {
    state.activeStepId = res.step.stepId;
    state.activeSubId = res.sub.subId;
    state.selectedAnnot = null;
    state.selectionFocus = 'PHOTO';
    scheduleSave();
    renderAll();
  }
  return res;
}

function savePhotoToClipboard(step, sub, isCut = false) {
  const station = getActiveStation();
  if (!station || !step || !sub) return;

  const lbl = findActionLabelById(sub.actionLabelId, state.project);
  const ctVal = step.ctManualSec ?? lbl.defaultCtSec ?? 6;
  const locs = Array.isArray(sub.params?.locations) ? sub.params.locations.join(', ') : '';
  const annCount = (sub.annotations || []).length;

  const item = {
    clipId: uid('clip'),
    itemType: 'PHOTO',
    title: `${lbl.shortName.vi}${locs ? ` (${locs})` : ''}`,
    subtitle: `${ctVal}s${annCount ? ` · ${annCount} dấu` : ''}`,
    thumbUrl: sub.imageDataUrl || '',
    payload: {
      sub: deepCloneSubMedia(sub),
      stepCtManualSec: step.subItems.length === 1 ? step.ctManualSec : null,
      manualTextOverride:
        step.subItems.length === 1 && step.manualTextOverride
          ? structuredClone(step.manualTextOverride)
          : null
    }
  };

  state.clipboardVault.unshift(item);
  if (state.clipboardVault.length > 24) state.clipboardVault.length = 24;

  if (isCut) {
    pushHistorySnapshot();
    step.subItems = step.subItems.filter((m) => m.subId !== sub.subId);
    state.selectedAnnot = null;
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
  }

  schedulePoolSave();
  renderAll();
  showToast(isCut ? 'Đã cắt vào Clipboard' : 'Đã lưu vào Clipboard');
}

function saveStationToClipboard(station, isCut = false) {
  if (!station) return;
  const metrics = computeStationMetrics(station, state.project);
  const item = {
    clipId: uid('clip'),
    itemType: 'STATION',
    title: `Trạm ${station.stationCode}`,
    subtitle: `${station.steps.length} Step · ${metrics.effectiveCtSec}s`,
    thumbUrl: station.steps[0]?.subItems?.[0]?.imageDataUrl || '',
    payload: deepCloneStation(station)
  };

  state.clipboardVault.unshift(item);
  if (state.clipboardVault.length > 24) state.clipboardVault.length = 24;

  if (isCut && state.project.stations.length > 1) {
    pushHistorySnapshot();
    state.project.stations = state.project.stations.filter((s) => s.stationId !== station.stationId);
    state.selectedAnnot = null;
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
  }

  schedulePoolSave();
  renderAll();
  showToast(isCut ? `Đã cắt trạm ${station.stationCode}` : `Đã sao chép trạm ${station.stationCode}`);
}

function pasteClipboardItem(clipItem, targetStepId = null) {
  if (!clipItem) return;
  pushHistorySnapshot();
  if (clipItem.itemType === 'STATION') {
    const newSt = deepCloneStation(clipItem.payload);
    const curIdx = state.project.stations.findIndex((s) => s.stationId === state.activeStationId);
    const insertIdx = curIdx >= 0 ? curIdx + 1 : state.project.stations.length;
    state.project.stations.splice(insertIdx, 0, newSt);
    reindexProject(state.project);
    state.pendingSheetGlide = 'right';
    state.activeStationId = newSt.stationId;
    state.activeStepId = null;
    state.activeSubId = null;
    state.selectedAnnot = null;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast(`Đã dán trạm ${newSt.stationCode}`);
    return;
  }

  const station = getActiveStation();
  if (!station || !clipItem.payload?.sub) return;
  const clonedSub = deepCloneSubMedia(clipItem.payload.sub);

  if (targetStepId) {
    const dstStep = station.steps.find((s) => s.stepId === targetStepId);
    if (dstStep) {
      if (!isOkNgRole(clonedSub.role)) clonedSub.role = 'CHAINED_ACTION';
      dstStep.subItems.push(clonedSub);
      reindexStation(station);
      state.activeStepId = dstStep.stepId;
      state.activeSubId = clonedSub.subId;
      state.selectedAnnot = null;
      state.selectionFocus = 'PHOTO';
      scheduleSave();
      renderAll();
      return;
    }
  }

  if (!isOkNgRole(clonedSub.role)) clonedSub.role = 'PRIMARY_ACTION';
  const newStep = createStep([clonedSub], {
    ctManualSec: clipItem.payload.stepCtManualSec ?? null,
    manualTextOverride: clipItem.payload.manualTextOverride
      ? structuredClone(clipItem.payload.manualTextOverride)
      : null
  });
  station.steps.push(newStep);
  reindexStation(station);
  state.activeStepId = newStep.stepId;
  state.activeSubId = clonedSub.subId;
  state.selectedAnnot = null;
  state.selectionFocus = 'PHOTO';
  scheduleSave();
  renderAll();
}

// ================= HOVER MAGNIFIED LOUPE PREVIEW =================
function showHoverPreview(anchorEl, { imageUrl, title, subtitle, side = 'left' }) {
  const card = document.getElementById('assetHoverPreview');
  const imgEl = document.getElementById('hoverPreviewImg');
  if (!card || !imageUrl || state.dragPayload) return;

  imgEl.src = imageUrl;
  document.getElementById('hoverPreviewTitle').textContent = title || '';
  document.getElementById('hoverPreviewSub').textContent = subtitle || '';

  const rect = anchorEl.getBoundingClientRect();
  const left =
    side === 'left'
      ? Math.min(window.innerWidth - 350, rect.right + 12)
      : Math.max(12, rect.left - 348);
  const top = Math.max(54, Math.min(window.innerHeight - 305, rect.top - 20));

  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  card.hidden = false;
}

function hideHoverPreview() {
  const card = document.getElementById('assetHoverPreview');
  if (card) card.hidden = true;
}

// ================= ASPECT-LOCKED GEOMETRY & POINTER HIT-TESTING FOR DIRECT CANVAS EDITING =================
function computeCanvasDrawRectForSub(canvas, rawImg, sub) {
  const src = rawImg ? resolveTransformedSource(rawImg, sub, false) : null;
  const srcW = src ? src.naturalWidth || src.width || 0 : 0;
  const srcH = src ? src.naturalHeight || src.height || 0 : 0;
  return computeSubMediaDrawRect({ x: 0, y: 0, w: canvas.width, h: canvas.height }, srcW, srcH, false);
}

function pointerEventToCanvasPointAndUv(ev, canvas, rawImg, sub) {
  const rect = canvas.getBoundingClientRect();
  const pxScale = canvas.width / Math.max(1, rect.width);
  const pyScale = canvas.height / Math.max(1, rect.height);
  const px = (ev.clientX - rect.left) * pxScale;
  const py = (ev.clientY - rect.top) * pyScale;
  const drawRect = computeCanvasDrawRectForSub(canvas, rawImg, sub);
  const { drawX, drawY, drawW, drawH } = drawRect;
  const u = Math.min(1, Math.max(0, (px - drawX) / Math.max(1, drawW)));
  const v = Math.min(1, Math.max(0, (py - drawY) / Math.max(1, drawH)));
  return { px, py, u, v, pxScale, drawRect };
}

/**
 * Hit-test annotations in reverse draw order (topmost first) for pointer SELECT manipulation.
 */
function hitTestCanvasAnnotation(px, py, pxScale, canvas, sub, rawImg) {
  const { drawRect, regions } = getAnnotationHitRegions(
    sub,
    { x: 0, y: 0, w: canvas.width, h: canvas.height },
    rawImg
  );
  const handleTol = Math.max(8, 9.5 * pxScale);
  const bodyPad = Math.max(4, 5 * pxScale);

  for (let i = regions.length - 1; i >= 0; i -= 1) {
    const reg = regions[i];
    if (reg.type === 'SEQ_PIN') {
      const rx = reg.center.rx + bodyPad;
      const ry = reg.center.ry + bodyPad;
      const dx = (px - reg.center.x) / rx;
      const dy = (py - reg.center.y) / ry;
      if (dx * dx + dy * dy <= 1) {
        return { mode: 'MOVE_PIN', idx: reg.idx, ann: reg.ann, cursor: 'move', drawRect };
      }
    } else if (reg.type === 'REGION_BOX') {
      for (const [corner, hPt] of Object.entries(reg.handles)) {
        if (Math.hypot(px - hPt.x, py - hPt.y) <= handleTol) {
          const cursor = corner === 'NW' || corner === 'SE' ? 'nwse-resize' : 'nesw-resize';
          return {
            mode: 'RESIZE_BOX',
            corner,
            idx: reg.idx,
            ann: reg.ann,
            cursor,
            drawRect
          };
        }
      }
      const b = reg.box;
      if (
        px >= b.x - bodyPad &&
        px <= b.x + b.w + bodyPad &&
        py >= b.y - bodyPad &&
        py <= b.y + b.h + bodyPad
      ) {
        return { mode: 'MOVE_BOX', idx: reg.idx, ann: reg.ann, cursor: 'move', drawRect };
      }
    } else if (reg.type === 'LOUPE') {
      const ib = reg.insetBox;
      if (
        px >= ib.x - bodyPad &&
        px <= ib.x + ib.w + bodyPad &&
        py >= ib.y - bodyPad &&
        py <= ib.y + ib.h + bodyPad
      ) {
        const origBoxU = (ib.x + ib.w / 2 - drawRect.drawX) / Math.max(1, drawRect.drawW);
        const origBoxV = (ib.y + ib.h / 2 - drawRect.drawY) / Math.max(1, drawRect.drawH);
        return {
          mode: 'MOVE_LOUPE_BOX',
          idx: reg.idx,
          ann: reg.ann,
          origBoxU,
          origBoxV,
          cursor: 'move',
          drawRect
        };
      }
      if (Math.hypot(px - reg.targetCircle.x, py - reg.targetCircle.y) <= reg.targetCircle.r + bodyPad) {
        return { mode: 'MOVE_LOUPE_TARGET', idx: reg.idx, ann: reg.ann, cursor: 'move', drawRect };
      }
    }
  }
  return null;
}

function openFloatingLocationPopup(boxAnn, sub, screenX, screenY, onCommitted, isEditExisting = false) {
  const popup = document.getElementById('sheetLocPopup');
  const inp = document.getElementById('sheetLocInput');
  const btnApply = document.getElementById('btnApplySheetLoc');
  const btnSkip = document.getElementById('btnSkipSheetLoc');

  const prevLabel = String(boxAnn.label || '').trim();
  const clampedX = Math.max(12, Math.min(window.innerWidth - 238, screenX - 30));
  const clampedY = Math.max(56, Math.min(window.innerHeight - 130, screenY + 12));
  popup.style.left = `${clampedX}px`;
  popup.style.top = `${clampedY}px`;
  popup.hidden = false;
  inp.value = prevLabel;
  setTimeout(() => {
    inp.focus();
    inp.select();
  }, 15);

  const commit = (val, cancelled = false) => {
    if (!cancelled) {
      const clean = String(val || '').trim();
      if (isEditExisting && clean !== prevLabel) {
        pushHistorySnapshot();
      }
      let curLocs = Array.isArray(sub.params.locations)
        ? [...sub.params.locations]
        : String(sub.params.locations || '')
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter(Boolean);

      if (isEditExisting && prevLabel && clean !== prevLabel) {
        const otherHasPrev = (sub.annotations || []).some(
          (a) => a !== boxAnn && a.type === 'REGION_BOX' && a.label === prevLabel
        );
        if (!otherHasPrev) {
          if (clean) {
            const idx = curLocs.indexOf(prevLabel);
            if (idx >= 0) curLocs[idx] = clean;
            else if (!curLocs.includes(clean)) curLocs.push(clean);
          } else {
            curLocs = curLocs.filter((l) => l !== prevLabel);
          }
        } else if (clean && !curLocs.includes(clean)) {
          curLocs.push(clean);
        }
        boxAnn.label = clean;
        sub.params.locations = [...new Set(curLocs)];
      } else if (clean) {
        boxAnn.label = clean;
        if (!curLocs.includes(clean)) curLocs.push(clean);
        sub.params.locations = curLocs;
        if (curLocs.length > (Number(sub.params.qty) || 1)) {
          sub.params.qty = curLocs.length;
        }
      }
    }
    popup.hidden = true;
    onCommitted?.();
  };

  inp.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(inp.value, false);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      commit('', true);
    }
  };
  btnApply.onclick = () => commit(inp.value, false);
  btnSkip.onclick = () => commit('', true);
}

// ================= ALL-ICON ZERO-SCROLL RIGHT-CLICK PHOTO CONTEXT MENU =================
function closeContextMenus() {
  closeProDropdown();
  const pm = document.getElementById('photoContextMenu');
  const sm = document.getElementById('stationContextMenu');
  if (pm) pm.hidden = true;
  if (sm) sm.hidden = true;
  state.ctxPhotoTarget = null;
  state.ctxStationId = null;
}

function openPhotoContextMenu(clientX, clientY, step, sub) {
  closeContextMenus();
  hideHoverPreview();

  const station = getActiveStation();
  if (!station || !step || !sub) return;

  state.activeStepId = step.stepId;
  state.activeSubId = sub.subId;
  state.selectionFocus = 'PHOTO';
  state.ctxPhotoTarget = { stepId: step.stepId, subId: sub.subId };

  renderPhotoContextMenuContent();

  const menu = document.getElementById('photoContextMenu');
  menu.hidden = false;

  const mw = menu.offsetWidth || 322;
  const mh = menu.offsetHeight || 236;
  const x = Math.max(10, Math.min(window.innerWidth - mw - 10, clientX + 6));
  const y = Math.max(52, Math.min(window.innerHeight - mh - 10, clientY + 6));
  menu.style.left = `${x}px`;
  menu.style.top = `${y}px`;

  renderBottomPillBar();
  renderRightTray();
  renderDraftingStage();
}

function renderPhotoContextMenuContent() {
  const menu = document.getElementById('photoContextMenu');
  const target = state.ctxPhotoTarget;
  const station = getActiveStation();
  if (!menu || !target || !station) return;

  const step = station.steps.find((s) => s.stepId === target.stepId);
  const sub = step?.subItems.find((m) => m.subId === target.subId);
  if (!step || !sub) {
    closeContextMenus();
    return;
  }

  const stepIdx = station.steps.findIndex((s) => s.stepId === step.stepId);
  const canSplit = step.subItems.length > 1;
  const canMergePrev = stepIdx > 0;
  const hasCrop = Boolean(sub.transform?.crop);

  const { topTwo, groups } = buildTwoSuggestionsAndDropdownGroups(station);
  const activeLbl = findActionLabelById(sub.actionLabelId, state.project);
  const isInTopTwo = topTwo.some((a) => a.id === sub.actionLabelId);

  const locsStr = Array.isArray(sub.params.locations)
    ? sub.params.locations.join(', ')
    : String(sub.params.locations || '');
  const effCt = computeStepCtSec(step, state.project);

  menu.innerHTML = `
    <!-- 1. TOP PRIORITY: ALL-ICON TOOL BAR (Select · Box · Number · Loupe · Crop · Rotate R · OK · NG · Undo) -->
    <div id="ctxTopIconBar" class="ctx-icon-bar">
      ${buildToolIconStripHtml(sub, true)}
    </div>
    ${
      hasCrop
        ? `<div class="crop-reset-banner"><span>Đã cắt khung ảnh</span><button type="button" class="micro-link-btn" id="ctxResetCropBtn">↺ Ảnh gốc</button></div>`
        : ''
    }

    <!-- 2. LABEL PRIORITY: STRICTLY 2 SUGGESTED STATION LABELS (1 ROW) + PRO DROPDOWN BELOW -->
    <div class="suggested-2col">
      ${topTwo
        .map(
          (a) =>
            `<button type="button" class="sug-lbl-btn ${a.id === sub.actionLabelId ? 'active' : ''}" data-ctx-sug="${a.id}" title="${escapeHtml(a.shortName.vi)}">${escapeHtml(a.shortName.vi)}</button>`
        )
        .join('')}
    </div>
    <div class="ctx-label-row-wrap">
      <div id="ctxLabelProDropdown"></div>
      <button type="button" class="icon-sq-btn ${isEmptyActionLabel(sub) ? 'active' : ''}" id="ctxToggleEmptyTextBtn" title="Trạng thái Empty: Ẩn / Hiện nội dung TextBox của ảnh này">∅</button>
      <button type="button" class="icon-sq-btn" id="ctxOpenLibBtn" title="Mở Thư viện 3 ngôn ngữ">${SVG_ICONS.book}</button>
    </div>

    <!-- 3. QUICK DATA: ICON-PREFIXED LOCATION · C.T · BOM P/N -->
    <div class="ctx-inline-inputs">
      <label class="icon-input-box" title="Vị trí (CN1, EC2...)">
        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="7"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/></svg>
        <input id="ctxLocInp" type="text" placeholder="CN1..." value="${escapeHtml(locsStr)}" />
      </label>
      <div class="ctx-ct-stepper" title="Cycle Time (Giây)">
        <button type="button" id="ctxCtMinus">−</button>
        <span id="ctxCtVal">${effCt}s</span>
        <button type="button" id="ctxCtPlus">+</button>
      </div>
      <label class="icon-input-box" title="Mã liệu P/N (Tổng hợp xuống bảng BOM)">
        <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="3" y="4" width="18" height="16" rx="2"/><line x1="8" y1="8" x2="8" y2="16"/><line x1="14" y1="8" x2="14" y2="16"/></svg>
        <input id="ctxPnInp" type="text" placeholder="P/N..." value="${escapeHtml(sub.params.partCode || '')}" />
      </label>
    </div>

    <!-- 4. BOTTOM ICON BAR: CLIPBOARD & DELETE + MANUAL STEP / P.X.Y OVERRIDE PLACED LAST -->
    <div class="ctx-bottom-icons">
      <div class="ctx-icon-cluster">
        <button type="button" class="icon-sq-btn" id="ctxCopyBtn" title="Sao chép (Ctrl+C)">${SVG_ICONS.copy}</button>
        <button type="button" class="icon-sq-btn" id="ctxCutBtn" title="Cắt (Ctrl+X)">${SVG_ICONS.cut}</button>
        <button type="button" class="icon-sq-btn" id="ctxPasteBtn" ${state.clipboardVault.length === 0 ? 'disabled' : ''} title="Dán (Ctrl+V)">${SVG_ICONS.paste}</button>
        <button type="button" class="icon-sq-btn danger-txt" id="ctxDelBtn" title="Xóa ảnh">${SVG_ICONS.trash}</button>
      </div>

      <!-- Manual STEP / P.X.Y Override placed dead-last (since auto-generated) -->
      <div class="ctx-icon-cluster">
        <button type="button" class="icon-sq-btn" id="ctxManualMergeBtn" ${!canMergePrev ? 'disabled' : ''} title="Gộp thủ công thành P.X.Y (vào Step trước)">${SVG_ICONS.merge}</button>
        <button type="button" class="icon-sq-btn" id="ctxManualSplitBtn" ${!canSplit ? 'disabled' : ''} title="Tách thủ công thành Step riêng">${SVG_ICONS.split}</button>
      </div>
    </div>
  `;

  wireToolIconStripEvents(menu.querySelector('#ctxTopIconBar'), step, sub);

  const resetCropBtn = menu.querySelector('#ctxResetCropBtn');
  if (resetCropBtn) {
    resetCropBtn.onclick = () => {
      closeContextMenus();
      resetPhotoCrop(sub);
    };
  }

  menu.querySelectorAll('[data-ctx-sug]').forEach((btn) => {
    btn.onclick = () => {
      pushHistorySnapshot();
      applyActionLabelToSubMedia(state.project, sub, btn.dataset.ctxSug);
      step.manualTextOverride = null;
      scheduleSave();
      closeContextMenus();
      renderAll();
    };
  });

  mountProDropdown(menu.querySelector('#ctxLabelProDropdown'), {
    iconSvg: SVG_ICONS.tag,
    displayText: isInTopTwo ? 'Chọn Label khác...' : activeLbl.shortName.vi,
    hasOverride: !isInTopTwo,
    groups,
    selectedValue: sub.actionLabelId,
    searchable: true,
    onSelect: (newLabelId) => {
      pushHistorySnapshot();
      applyActionLabelToSubMedia(state.project, sub, newLabelId);
      step.manualTextOverride = null;
      scheduleSave();
      closeContextMenus();
      renderAll();
    }
  });

  menu.querySelector('#ctxToggleEmptyTextBtn').onclick = () => {
    closeContextMenus();
    toggleSubEmptyTextState(station, step, sub);
  };

  menu.querySelector('#ctxOpenLibBtn').onclick = (e) => {
    closeContextMenus();
    openLibraryDialog(e.currentTarget, isEmptyActionLabel(sub) ? null : sub.actionLabelId);
  };

  const locInp = menu.querySelector('#ctxLocInp');
  locInp.oninput = () => {
    pushHistorySnapshot(`CTX_LOC_${sub.subId}`);
    sub.params.locations = locInp.value
      .split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sub.params.locations.length > (Number(sub.params.qty) || 1)) {
      sub.params.qty = sub.params.locations.length;
    }
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };
  locInp.onkeydown = (e) => {
    if (e.key === 'Enter') closeContextMenus();
  };

  const pnInp = menu.querySelector('#ctxPnInp');
  pnInp.oninput = () => {
    pushHistorySnapshot(`CTX_PN_${sub.subId}`);
    sub.params.partCode = pnInp.value.trim();
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };
  pnInp.onkeydown = (e) => {
    if (e.key === 'Enter') closeContextMenus();
  };

  const adjustStepCt = (delta) => {
    pushHistorySnapshot(`CTX_CT_${step.stepId}`);
    const cur = computeStepCtSec(step, state.project) || 6;
    step.ctManualSec = Number(Math.max(0.5, cur + delta).toFixed(1));
    menu.querySelector('#ctxCtVal').textContent = `${step.ctManualSec}s`;
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };
  menu.querySelector('#ctxCtMinus').onclick = () => adjustStepCt(-0.5);
  menu.querySelector('#ctxCtPlus').onclick = () => adjustStepCt(0.5);

  menu.querySelector('#ctxCopyBtn').onclick = () => {
    closeContextMenus();
    savePhotoToClipboard(step, sub, false);
  };
  menu.querySelector('#ctxCutBtn').onclick = () => {
    closeContextMenus();
    savePhotoToClipboard(step, sub, true);
  };
  menu.querySelector('#ctxPasteBtn').onclick = () => {
    const topPhoto = state.clipboardVault.find((c) => c.itemType === 'PHOTO') || state.clipboardVault[0];
    closeContextMenus();
    pasteClipboardItem(topPhoto);
  };
  menu.querySelector('#ctxDelBtn').onclick = () => {
    pushHistorySnapshot();
    step.subItems = step.subItems.filter((m) => m.subId !== sub.subId);
    state.selectedAnnot = null;
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
    closeContextMenus();
    renderAll();
  };

  menu.querySelector('#ctxManualMergeBtn').onclick = () => {
    pushHistorySnapshot();
    if (mergeStepIntoPrevious(state.project, station.stationId, step.stepId)) {
      ensureValidSelection();
      scheduleSave();
      closeContextMenus();
      renderAll();
    }
  };
  menu.querySelector('#ctxManualSplitBtn').onclick = () => {
    pushHistorySnapshot();
    if (splitSubMediaToNewStep(state.project, station.stationId, step.stepId, sub.subId)) {
      ensureValidSelection();
      scheduleSave();
      closeContextMenus();
      renderAll();
    }
  };
}

function openStationContextMenu(clientX, clientY, station) {
  closeContextMenus();
  state.ctxStationId = station.stationId;
  const menu = document.getElementById('stationContextMenu');
  const hasClipSt = state.clipboardVault.some((c) => c.itemType === 'STATION');

  menu.innerHTML = `
    <button type="button" class="st-ctx-item" id="stCtxRename"><span>Đổi mã trạm</span><span>✎</span></button>
    <button type="button" class="st-ctx-item" id="stCtxCopy"><span>Sao chép</span><span>Ctrl+C</span></button>
    <button type="button" class="st-ctx-item" id="stCtxCut"><span>Cắt</span><span>Ctrl+X</span></button>
    <button type="button" class="st-ctx-item" id="stCtxPaste" ${!hasClipSt ? 'disabled style="opacity:0.4;"' : ''}><span>Dán trạm</span><span>Ctrl+V</span></button>
    <button type="button" class="st-ctx-item danger-txt" id="stCtxDelete"><span>Xóa ${escapeHtml(station.stationCode)}</span><span>✕</span></button>
  `;
  menu.hidden = false;
  menu.style.left = `${Math.max(10, Math.min(window.innerWidth - 196, clientX))}px`;
  menu.style.top = `${Math.max(48, clientY + 6)}px`;

  menu.querySelector('#stCtxRename').onclick = () => {
    closeContextMenus();
    state.renamingStationId = station.stationId;
    renderTopProcessFlow();
  };
  menu.querySelector('#stCtxCopy').onclick = () => {
    closeContextMenus();
    saveStationToClipboard(station, false);
  };
  menu.querySelector('#stCtxCut').onclick = () => {
    closeContextMenus();
    saveStationToClipboard(station, true);
  };
  menu.querySelector('#stCtxPaste').onclick = () => {
    const clipSt = state.clipboardVault.find((c) => c.itemType === 'STATION');
    closeContextMenus();
    pasteClipboardItem(clipSt);
  };
  menu.querySelector('#stCtxDelete').onclick = () => {
    closeContextMenus();
    deleteStationById(station.stationId);
  };
}

function deleteStationById(stationId) {
  pushHistorySnapshot();
  if (state.project.stations.length <= 1) {
    state.project.stations[0].steps = [];
  } else {
    state.project.stations = state.project.stations.filter((s) => s.stationId !== stationId);
  }
  state.selectedAnnot = null;
  reindexProject(state.project);
  ensureValidSelection();
  scheduleSave();
  renderAll();
}

// ================= ZONE 1: TOP PROCESS FLOW & TOP-RIGHT SETTINGS =================
function renderTopProcessFlow() {
  const track = document.getElementById('processFlowTrack');
  const stations = state.project.stations;

  track.innerHTML = stations
    .map((st, idx) => {
      const isAct = st.stationId === state.activeStationId;
      const connector = idx > 0 ? `<span class="flow-connector" aria-hidden="true">──</span>` : '';

      if (state.renamingStationId === st.stationId) {
        return `${connector}<input id="inlineFlowRenameInput" class="flow-inline-rename" type="text" value="${escapeHtml(st.stationCode)}" />`;
      }

      if (isInlineMachineStation(st)) {
        const libEntry = resolveMachineEntry(st.machineAssetId || st.stationCode, state.machineLib);
        const displayCode = libEntry?.aliasCode || st.stationCode;
        const displayTitle = libEntry?.displayName || st.stationTitle || displayCode;
        return `
          ${connector}
          <button type="button" role="tab" aria-selected="${isAct}" draggable="true"
                  class="flow-station-pill flow-machine-pill ${isAct ? 'active' : ''}"
                  data-flow-st="${st.stationId}"
                  title="${escapeHtml(`${displayCode} — ${displayTitle} (${st.machineAssetId || ''}) · HC = 0 · Kéo đổi vị trí`)}">
            <span class="flow-mch-ico" aria-hidden="true">⚙</span>
            <span>${escapeHtml(displayCode)}</span>
          </button>
        `;
      }

      return `
        ${connector}
        <button type="button" role="tab" aria-selected="${isAct}" draggable="true"
                class="flow-station-pill ${isAct ? 'active' : ''}"
                data-flow-st="${st.stationId}"
                title="${escapeHtml(st.stationCode)} (Nháy đúp đổi mã · Kéo đổi chỗ · Chuột phải / Ctrl+C,V)">
          <span class="flow-reticle-dot" aria-hidden="true"></span>
          <span>${escapeHtml(st.stationCode)}</span>
        </button>
      `;
    })
    .join('');

  const renameInp = document.getElementById('inlineFlowRenameInput');
  if (renameInp) {
    setTimeout(() => {
      renameInp.focus();
      renameInp.select();
    }, 10);
    const commitRename = () => {
      const target = stations.find((s) => s.stationId === state.renamingStationId);
      const nextCode = renameInp.value.trim();
      state.renamingStationId = null;
      if (target && nextCode && nextCode !== target.stationCode) {
        pushHistorySnapshot();
        if (isInlineMachineStation(target)) {
          const matched = resolveMachineEntry(nextCode, state.machineLib);
          if (matched) {
            target.machineAssetId = matched.assetId;
            target.defaultCode = matched.defaultCode;
            target.stationCode = matched.aliasCode;
            target.stationTitle = matched.displayName;
            target.category = matched.category;
            target.lengthMm = matched.lengthMm;
            target.isVirtualJigLoad = Boolean(matched.isVirtualJigLoad);
            target.isVirtualUnjig = Boolean(matched.isVirtualUnjig);
            target.hasDefaultOp = Boolean(matched.hasDefaultOp);
            showToast(`Đã đổi máy sang ${matched.aliasCode} (${matched.assetId})`);
          } else {
            showToast(`Không có máy mã "${nextCode}" trong Thư viện Máy Inline`);
          }
        } else {
          target.stationCode = nextCode;
          target.family = detectStationFamily(nextCode);
          target.stationTitle = buildDefaultStationTitle(nextCode, target.family);
        }
        scheduleSave();
      }
      renderAll();
    };
    renameInp.onblur = commitRename;
    renameInp.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        renameInp.blur();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        state.renamingStationId = null;
        renderTopProcessFlow();
      }
    };
  }

  track.querySelectorAll('[data-flow-st]').forEach((btn) => {
    const stId = btn.dataset.flowSt;
    const stationObj = stations.find((s) => s.stationId === stId);

    btn.onclick = () => {
      state.selectionFocus = 'STATION';
      if (stId === state.activeStationId) return;
      const oldIdx = stations.findIndex((s) => s.stationId === state.activeStationId);
      const newIdx = stations.findIndex((s) => s.stationId === stId);
      state.pendingSheetGlide = newIdx >= oldIdx ? 'right' : 'left';
      state.activeStationId = stId;
      state.activeStepId = null;
      state.activeSubId = null;
      ensureValidSelection();
      renderAll();
      track.querySelector('.flow-station-pill.active')?.scrollIntoView({ behavior: 'smooth', inline: 'nearest' });
    };

    btn.ondblclick = (e) => {
      e.stopPropagation();
      state.activeStationId = stId;
      state.renamingStationId = stId;
      renderAll();
    };

    btn.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      state.activeStationId = stId;
      state.selectionFocus = 'STATION';
      ensureValidSelection();
      renderAll();
      openStationContextMenu(e.clientX, e.clientY, stationObj);
    };

    btn.ondragstart = (e) => {
      state.dragPayload = { kind: 'TOP_STATION', stationId: stId };
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', stId);
    };
    btn.ondragover = (e) => {
      if (state.dragPayload?.kind === 'TOP_STATION' && state.dragPayload.stationId !== stId) {
        e.preventDefault();
        btn.classList.add('drag-over-st');
      }
    };
    btn.ondragleave = () => btn.classList.remove('drag-over-st');
    btn.ondrop = (e) => {
      btn.classList.remove('drag-over-st');
      if (state.dragPayload?.kind !== 'TOP_STATION') return;
      e.preventDefault();
      const fromIdx = stations.findIndex((s) => s.stationId === state.dragPayload.stationId);
      const toIdx = stations.findIndex((s) => s.stationId === stId);
      state.dragPayload = null;
      if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
        pushHistorySnapshot();
        const [moved] = stations.splice(fromIdx, 1);
        stations.splice(toIdx, 0, moved);
        reindexProject(state.project);
        scheduleSave();
        renderAll();
      }
    };
    btn.ondragend = () => {
      state.dragPayload = null;
      btn.classList.remove('drag-over-st');
    };
  });
}

function renderMeaneeLangBar() {
  const activeOrder = resolveActiveLangOrder(state.project.meta);
  state.project.meta.langOrder = activeOrder;

  const bar = document.getElementById('meaneeLangBar');
  bar.innerHTML = LANG_ITEMS.map((item) => {
    const rankIdx = activeOrder.indexOf(item.code);
    const isOn = rankIdx >= 0;
    return `
      <button type="button" class="meanee-lang-btn ${isOn ? 'is-on' : ''}" data-toggle-lang="${item.code}">
        ${isOn ? `<span class="lang-rank-badge">${rankIdx + 1}</span>` : `<span class="lang-off-dot"></span>`}
        <span>${item.short}</span>
      </button>
    `;
  }).join('');

  bar.querySelectorAll('[data-toggle-lang]').forEach((btn) => {
    btn.onclick = () => {
      pushHistorySnapshot();
      state.project.meta.langOrder = toggleLanguageInOrder(state.project.meta.langOrder, btn.dataset.toggleLang);
      scheduleSave();
      renderMeaneeLangBar();
      renderRightTray();
      renderDraftingStage();
    };
  });
}

function persistExcelTemplateGlobally(activeTpl, sheetsMap = {}) {
  try {
    if (!activeTpl) {
      localStorage.removeItem(EXCEL_TPL_STORAGE_KEY);
    } else {
      localStorage.setItem(
        EXCEL_TPL_STORAGE_KEY,
        JSON.stringify({ activeProfile: activeTpl, profilesBySheet: sheetsMap || {} })
      );
    }
  } catch {
    // ignore storage quota errors
  }
}

function loadGlobalExcelTemplateIfAny() {
  try {
    const raw = localStorage.getItem(EXCEL_TPL_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.activeProfile) return parsed;
    if (parsed?.colWidthsChars) return { activeProfile: parsed, profilesBySheet: {} };
    return null;
  } catch {
    return null;
  }
}

function syncDynamicPrintCss() {
  const tpl = resolveSheetTemplateMetrics(state.project?.meta);
  let styleEl = document.getElementById('dynamicMoiPrintStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamicMoiPrintStyle';
    document.head.appendChild(styleEl);
  }
  const sheetBaseH = Math.max(540, Math.round(1120 / (tpl.aspect || 353 / 250)));
  const paperWmm = tpl.hasCustomTemplate ? Math.round((tpl.totalWidthPt / 72) * 25.4 + 24) : 353;
  const paperHmm = tpl.hasCustomTemplate ? Math.round((tpl.totalHeightPt / 72) * 25.4 + 20) : 250;
  const contentWmm = (tpl.totalWidthPt / 72) * 25.4;
  const contentHmm = (tpl.totalHeightPt / 72) * 25.4;
  const mmToPx96 = 96 / 25.4;
  const printScale = Number(Math.min((contentWmm * mmToPx96) / 1120, (contentHmm * mmToPx96) / sheetBaseH).toFixed(4));
  const hCenter = tpl.printOptions?.horizontalCentered !== false;
  const vCenter = tpl.printOptions?.verticalCentered !== false;

  styleEl.textContent = `
    @media print {
      @page {
        size: ${paperWmm}mm ${paperHmm}mm;
        margin: 0mm;
      }
      .moi-sheet-scaler {
        width: ${paperWmm}mm !important;
        height: ${paperHmm - 0.8}mm !important;
        align-items: ${vCenter ? 'center' : 'flex-start'} !important;
        justify-content: ${hCenter ? 'center' : 'flex-start'} !important;
      }
      .moi-sheet {
        width: 1120px !important;
        height: ${sheetBaseH}px !important;
        min-height: ${sheetBaseH}px !important;
        max-height: ${sheetBaseH}px !important;
        transform-origin: ${hCenter ? 'center' : 'left'} ${vCenter ? 'center' : 'top'} !important;
        transform: scale(${printScale}) !important;
      }
    }
  `;
}

function syncExcelTemplateUi() {
  const tpl = state.project?.meta?.excelTemplate || null;
  const hasTpl = Boolean(tpl && Array.isArray(tpl.colWidthsChars) && tpl.colWidthsChars.length === 19);

  const dotEl = document.getElementById('excelTplActiveDot');
  const clearBtn = document.getElementById('btnClearExcelTemplate');
  const dropEl = document.getElementById('excelTemplateDropzone');
  const cardEl = document.getElementById('excelTemplateActiveCard');
  const fileNameEl = document.getElementById('excelTplFileName');
  const sheetRowEl = document.getElementById('excelTplSheetPickerRow');
  const sheetSelEl = document.getElementById('selExcelTemplateSheet');
  const metaEl = document.getElementById('excelTplMetaSummary');
  const exportBtn = document.getElementById('btnExportXlsx');
  const tplBtn = document.getElementById('btnImportExcelTemplate');

  if (dotEl) dotEl.hidden = !hasTpl;
  if (clearBtn) clearBtn.hidden = !hasTpl;
  if (dropEl) dropEl.hidden = hasTpl;
  if (cardEl) cardEl.hidden = !hasTpl;

  if (hasTpl) {
    if (fileNameEl) {
      fileNameEl.textContent = tpl.sourceFileName || 'template.xlsx';
      fileNameEl.title = tpl.sourceFileName || '';
    }
    const sheetKeys = Object.keys(state.excelTemplateSheets || {});
    if (sheetRowEl && sheetSelEl) {
      if (sheetKeys.length > 1) {
        sheetRowEl.hidden = false;
        sheetSelEl.innerHTML = sheetKeys
          .map(
            (name) =>
              `<option value="${escapeHtml(name)}" ${name === tpl.sourceSheetName ? 'selected' : ''}>${escapeHtml(name)}</option>`
          )
          .join('');
      } else {
        sheetRowEl.hidden = true;
      }
    }
    const scaleTxt = tpl.fitToPage
      ? `Fit ${tpl.pageSetup?.fitToWidth || 1}×${tpl.pageSetup?.fitToHeight || 1}`
      : `Scale ${tpl.pageSetup?.scale || 100}%`;
    const areaTxt = (tpl.printAreaRef || '$A$1:$S$55').replace(/\$/g, '');
    const fontTxt = `${tpl.normalFont?.name || 'Normal'} ${tpl.normalFont?.sizePt || 11}`;
    if (metaEl) {
      metaEl.textContent = `Sheet: ${tpl.sourceSheetName} · ${areaTxt} · ${tpl.paperName} · ${scaleTxt} · Font: ${fontTxt}`;
    }
    if (exportBtn) {
      exportBtn.dataset.tip = `Xuất Excel theo khung mẫu (${tpl.sourceSheetName} · ${areaTxt})`;
    }
    if (tplBtn) {
      tplBtn.dataset.tip = `Khung Excel đang dùng: ${tpl.sourceFileName} (${tpl.sourceSheetName})`;
    }
  } else {
    if (exportBtn) exportBtn.dataset.tip = 'Xuất Excel B4 (A1:S55)';
    if (tplBtn) tplBtn.dataset.tip = 'Nạp khung Excel mẫu (.xlsx)';
  }
}

async function importCompanyExcelTemplateFile(file) {
  if (!file) return;
  if (!/\.xlsx$/i.test(file.name || '')) {
    showToast('Vui lòng chọn đúng file Excel định dạng .xlsx');
    return;
  }
  try {
    const ab = await file.arrayBuffer();
    const { activeProfile, profilesBySheet } = await parseXlsxTemplateBytes(ab, file.name);
    pushHistorySnapshot();
    state.project.meta.excelTemplate = activeProfile;
    state.excelTemplateSheets = profilesBySheet || { [activeProfile.sourceSheetName]: activeProfile };
    persistExcelTemplateGlobally(activeProfile, state.excelTemplateSheets);
    syncSettingsPopoverControls();
    scheduleSave();
    renderDraftingStage();
    const areaTxt = (activeProfile.printAreaRef || '$A$1:$S$55').replace(/\$/g, '');
    showToast(`Đã nạp khung Excel: ${file.name} (${activeProfile.sourceSheetName} · ${areaTxt})`);
  } catch (err) {
    console.error('Excel template import failed:', err);
    showToast(`Lỗi đọc khung .xlsx: ${err.message || err}`);
  }
}

function syncSettingsPopoverControls() {
  const m = state.project.meta;
  m.complianceIcons = m.complianceIcons || { esd: true, rohs: true };
  m.ppeIcons = m.ppeIcons || { mask: true, wristStrap: true, gloves: true, goggles: false };

  syncExcelTemplateUi();

  if (document.activeElement !== document.getElementById('cfgBrandText')) {
    document.getElementById('cfgBrandText').value = m.brandText ?? 'LITEON®';
  }
  if (document.activeElement !== document.getElementById('cfgVer')) {
    document.getElementById('cfgVer').value = m.version ?? '1';
  }
  document.getElementById('chkEsd').checked = m.complianceIcons.esd !== false;
  document.getElementById('chkRohs').checked = m.complianceIcons.rohs !== false;
  document.getElementById('chkPpeMask').checked = Boolean(m.ppeIcons.mask);
  document.getElementById('chkPpeWrist').checked = Boolean(m.ppeIcons.wristStrap);
  document.getElementById('chkPpeGloves').checked = Boolean(m.ppeIcons.gloves);
  document.getElementById('chkPpeGoggles').checked = Boolean(m.ppeIcons.goggles);
  renderMeaneeLangBar();
  syncThemeControls();
  syncDynamicPrintCss();
}

// ================= ZONE 2: LEFT VERTICAL-FIRST INPUT ASSET POOL =================
function computeAssetUsageMap() {
  const map = new Map();
  for (const st of state.project?.stations || []) {
    for (const stp of st.steps || []) {
      for (const sub of stp.subItems || []) {
        let matchedId = sub.params?._poolAssetId || null;
        if (!matchedId && sub.fileName) {
          const found = state.assetPool.find((a) => a.fileName === sub.fileName);
          if (found) matchedId = found.assetId;
        }
        if (matchedId) {
          if (!map.has(matchedId)) map.set(matchedId, new Set());
          map.get(matchedId).add(st.stationCode);
        }
      }
    }
  }
  return map;
}

function syncAssetPoolColumnMode(visibleCount) {
  const grid = document.getElementById('assetPoolGrid');
  const bodyEl = document.getElementById('leftPoolScrollBody');
  if (!grid || !bodyEl) return;
  const availH = Math.max(220, (bodyEl.clientHeight || window.innerHeight - 150) - 38);
  // Single-column 4:3 card inside 174px tray (~158px inner width) is ~118px high + 7px gap = 125px
  const singleColCapacity = Math.max(1, Math.floor((availH + 7) / 125));
  grid.classList.toggle('is-two-cols', visibleCount > singleColCapacity);
}

function renderLeftAssetPool() {
  const tray = document.getElementById('leftAssetTray');
  tray.classList.toggle('is-collapsed', state.leftCollapsed);

  const total = state.assetPool.length;
  document.getElementById('assetPoolCountBadge').textContent = total;
  document.getElementById('assetPoolCountCollapsed').textContent = total;

  document.querySelectorAll('[data-pool-filter]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.poolFilter === state.poolFilter);
  });

  const usageMap = computeAssetUsageMap();
  const filtered =
    state.poolFilter === 'UNUSED'
      ? state.assetPool.filter((a) => !usageMap.has(a.assetId))
      : state.assetPool;

  const grid = document.getElementById('assetPoolGrid');
  syncAssetPoolColumnMode(filtered.length);

  if (filtered.length === 0) {
    grid.classList.remove('is-two-cols');
    grid.innerHTML = `
      <div style="padding: 16px 6px; text-align: center; color: var(--text-muted); font-size: 10.5px; line-height: 1.4;">
        ${total === 0 ? 'Bấm + để nạp ảnh gốc dùng chung' : 'Đã dùng hết ảnh'}
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((asset) => {
      const usedStations = usageMap.has(asset.assetId) ? [...usageMap.get(asset.assetId)] : [];
      return `
        <div class="asset-thumb-card" draggable="true" data-pool-id="${asset.assetId}">
          <img src="${asset.imageDataUrl}" alt="${escapeHtml(asset.fileName)}" loading="lazy" />
          ${usedStations.length > 0 ? `<span class="asset-used-tag">✓ ${escapeHtml(usedStations.join(','))}</span>` : ''}
          <button type="button" class="asset-card-del" data-del-pool="${asset.assetId}" title="Xóa">✕</button>
        </div>
      `;
    })
    .join('');

  grid.querySelectorAll('[data-pool-id]').forEach((card) => {
    const asset = state.assetPool.find((a) => a.assetId === card.dataset.poolId);
    if (!asset) return;
    const usedStations = usageMap.has(asset.assetId) ? [...usageMap.get(asset.assetId)] : [];

    card.onmouseenter = () => {
      showHoverPreview(card, {
        imageUrl: asset.imageDataUrl,
        title: asset.fileName || 'Input',
        subtitle:
          usedStations.length > 0
            ? `Đang dùng: ${usedStations.join(', ')}`
            : `${asset.naturalWidth}×${asset.naturalHeight} · Kéo thả sang MOI`,
        side: 'left'
      });
    };
    card.onmouseleave = hideHoverPreview;

    card.ondblclick = () => {
      hideHoverPreview();
      placePoolAssetIntoStation(asset, null);
    };

    card.ondragstart = (e) => {
      hideHoverPreview();
      state.dragPayload = { kind: 'POOL_ASSET', assetId: asset.assetId };
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData('text/plain', asset.assetId);
    };
    card.ondragend = () => {
      state.dragPayload = null;
    };
  });

  grid.querySelectorAll('[data-del-pool]').forEach((delBtn) => {
    delBtn.onclick = (e) => {
      e.stopPropagation();
      hideHoverPreview();
      state.assetPool = state.assetPool.filter((a) => a.assetId !== delBtn.dataset.delPool);
      schedulePoolSave();
      renderLeftAssetPool();
    };
  });
}

// ================= ZONE 4: BOTTOM CONJOINED ROUNDED-PILL SEQUENCE BAR =================
function clearPillTimers() {
  clearTimeout(mergeDwellTimer);
  clearTimeout(splitHoldTimer);
  state.mergeHoverStepId = null;
  state.mergeArmedStepId = null;
}

function renderBottomPillBar() {
  const track = document.getElementById('bottomPillTrack');
  const station = getActiveStation();
  if (isInlineMachineStation(station)) {
    track.innerHTML = `<span style="padding: 0 10px; font-size: 10.5px; color: var(--text-muted);">Nút máy Inline (${escapeHtml(station.stationCode)}) · Không phát sinh trang MOI B4</span>`;
    return;
  }
  if (!station || station.steps.length === 0) {
    track.innerHTML = `<span style="padding: 0 10px; font-size: 10.5px; color: var(--text-muted);">Kéo ảnh vào trang MOI</span>`;
    return;
  }

  track.innerHTML = station.steps
    .map((stp) => {
      const isGrouped = stp.subItems.length > 1;

      const renderPill = (sub) => {
        const isAct = sub.subId === state.activeSubId;
        const roleCls = sub.role === 'OK_SAMPLE' ? 'is-ok' : sub.role === 'NG_SAMPLE' ? 'is-ng' : '';
        const lbl = findActionLabelById(sub.actionLabelId, state.project);
        const textTag = isOkNgRole(sub.role)
          ? sub.badge || (sub.role === 'OK_SAMPLE' ? 'OK' : 'NG')
          : sub.topRightBadge && sub.topRightBadge.startsWith('P.')
          ? sub.topRightBadge
          : `Step ${stp.stepNo}`;
        const labelHint = !isOkNgRole(sub.role) && lbl?.shortName?.vi ? ` (${lbl.shortName.vi})` : '';
        const tip = isGrouped
          ? `${textTag}${labelHint} · Nhấn giữ 0.5s để Tách · Chuột phải mở Menu`
          : `${textTag}${labelHint} · Kéo đổi chỗ · Kéo giữ đè 0.45s để Gộp · Chuột phải mở Menu`;

        return `
          <div class="photo-pill ${roleCls} ${isAct ? 'active' : ''}"
               draggable="true"
               data-pill-step="${stp.stepId}"
               data-pill-sub="${sub.subId}"
               data-is-grouped="${isGrouped ? '1' : '0'}"
               title="${tip}">
            ${sub.imageDataUrl ? `<img class="pill-thumb-dot" src="${sub.imageDataUrl}" alt="" />` : ''}
            <span>${escapeHtml(textTag)}</span>
          </div>
        `;
      };

      if (isGrouped) {
        const grpLabel = stp.stepNo > 0 ? `#${stp.stepNo}` : 'OK/NG';
        return `
          <div class="pill-group-capsule" data-drop-step="${stp.stepId}">
            <span class="pill-group-num" draggable="true" data-drag-whole-step="${stp.stepId}" title="Kéo giữ đè 0.43s lên Step khác để gộp cả cụm (VD: gộp OK/NG vào nhóm chính)">${grpLabel}</span>
            ${stp.subItems.map(renderPill).join('')}
          </div>
        `;
      }

      return `<div data-drop-step="${stp.stepId}" style="display:inline-flex;">${renderPill(stp.subItems[0])}</div>`;
    })
    .join('');

  track.querySelectorAll('[data-pill-sub]').forEach((pillEl) => {
    const stepId = pillEl.dataset.pillStep;
    const subId = pillEl.dataset.pillSub;
    const isGrouped = pillEl.dataset.isGrouped === '1';
    const stp = station.steps.find((s) => s.stepId === stepId);
    const sub = stp?.subItems.find((m) => m.subId === subId);

    pillEl.onclick = (e) => {
      e.stopPropagation();
      state.activeStepId = stepId;
      state.activeSubId = subId;
      state.selectionFocus = 'PHOTO';
      state.rightTab = 'TOOLS';
      renderAll();
    };

    pillEl.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearTimeout(splitHoldTimer);
      pillEl.classList.remove('splitting-hold');
      openPhotoContextMenu(e.clientX, e.clientY, stp, sub);
    };

    pillEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !isGrouped) return;
      clearTimeout(splitHoldTimer);
      pillEl.classList.add('splitting-hold');
      splitHoldTimer = setTimeout(() => {
        pillEl.classList.remove('splitting-hold');
        pushHistorySnapshot();
        if (splitSubMediaToNewStep(state.project, station.stationId, stepId, subId)) {
          ensureValidSelection();
          scheduleSave();
          renderAll();
          showToast('Đã bắt tách viên thuốc ảnh');
        }
      }, 520);
    });

    const cancelSplitHold = () => {
      clearTimeout(splitHoldTimer);
      pillEl.classList.remove('splitting-hold');
    };
    pillEl.addEventListener('pointerup', cancelSplitHold);
    pillEl.addEventListener('pointerleave', cancelSplitHold);
    pillEl.addEventListener('pointercancel', cancelSplitHold);

    pillEl.ondragstart = (e) => {
      cancelSplitHold();
      state.dragPayload = { kind: 'STATION_PILL', stationId: station.stationId, stepId, subId };
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', subId);
    };
    pillEl.ondragend = () => {
      clearPillTimers();
      state.dragPayload = null;
      track.querySelectorAll('.merge-dwell-active').forEach((el) => el.classList.remove('merge-dwell-active'));
    };
  });

  track.querySelectorAll('[data-drag-whole-step]').forEach((grpHandle) => {
    const stepId = grpHandle.dataset.dragWholeStep;
    grpHandle.style.cursor = 'grab';
    grpHandle.ondragstart = (e) => {
      e.stopPropagation();
      state.dragPayload = {
        kind: 'STATION_PILL',
        stationId: station.stationId,
        stepId,
        subId: null,
        wholeStep: true
      };
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', stepId);
    };
    grpHandle.ondragend = () => {
      clearPillTimers();
      state.dragPayload = null;
      track.querySelectorAll('.merge-dwell-active').forEach((el) => el.classList.remove('merge-dwell-active'));
    };
  });

  track.querySelectorAll('[data-drop-step]').forEach((dropWrap) => {
    const targetStepId = dropWrap.dataset.dropStep;

    dropWrap.ondragenter = (e) => {
      const p = state.dragPayload;
      if (!p || (p.kind === 'STATION_PILL' && p.stepId === targetStepId)) return;
      e.preventDefault();

      if (state.mergeHoverStepId !== targetStepId) {
        clearTimeout(mergeDwellTimer);
        track.querySelectorAll('.merge-dwell-active').forEach((el) => el.classList.remove('merge-dwell-active'));
        state.mergeHoverStepId = targetStepId;
        state.mergeArmedStepId = null;

        mergeDwellTimer = setTimeout(() => {
          state.mergeArmedStepId = targetStepId;
          dropWrap.classList.add('merge-dwell-active');
        }, 430);
      }
    };

    dropWrap.ondragover = (e) => {
      const p = state.dragPayload;
      if (!p || p.kind === 'TOP_STATION') return;
      e.preventDefault();
    };

    dropWrap.ondragleave = (e) => {
      if (!dropWrap.contains(e.relatedTarget)) {
        if (state.mergeHoverStepId === targetStepId) {
          clearTimeout(mergeDwellTimer);
          state.mergeHoverStepId = null;
          state.mergeArmedStepId = null;
        }
        dropWrap.classList.remove('merge-dwell-active');
      }
    };

    dropWrap.ondrop = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const p = state.dragPayload;
      const shouldMerge = state.mergeArmedStepId === targetStepId;
      clearPillTimers();
      dropWrap.classList.remove('merge-dwell-active');
      state.dragPayload = null;
      if (!p) return;

      if (p.kind === 'POOL_ASSET') {
        const asset = state.assetPool.find((a) => a.assetId === p.assetId);
        placePoolAssetIntoStation(asset, shouldMerge ? targetStepId : null);
        return;
      }

      if (p.kind === 'CLIPBOARD_ITEM') {
        const clip = state.clipboardVault.find((c) => c.clipId === p.clipId);
        pasteClipboardItem(clip, shouldMerge ? targetStepId : null);
        return;
      }

      if (p.kind === 'STATION_PILL' && p.stepId !== targetStepId) {
        if (shouldMerge) {
          const srcStep = station.steps.find((s) => s.stepId === p.stepId);
          const dstStep = station.steps.find((s) => s.stepId === targetStepId);
          if (!srcStep || !dstStep) return;

          pushHistorySnapshot();
          if (!p.wholeStep && srcStep.subItems.length > 1 && p.subId) {
            const subIdx = srcStep.subItems.findIndex((m) => m.subId === p.subId);
            if (subIdx >= 0) {
              const [movedSub] = srcStep.subItems.splice(subIdx, 1);
              if (!isOkNgRole(movedSub.role)) movedSub.role = 'CHAINED_ACTION';
              dstStep.subItems.push(movedSub);
              dstStep.manualTextOverride = null;
              reindexStation(station);
              state.activeStepId = dstStep.stepId;
              state.activeSubId = movedSub.subId;
            }
          } else {
            mergeStepIntoTarget(station, p.stepId, targetStepId);
            state.activeStepId = dstStep.stepId;
            state.activeSubId = dstStep.subItems?.[0]?.subId || null;
          }
          scheduleSave();
          renderAll();
          showToast('Đã kéo gộp viên thuốc');
        } else {
          const fromIdx = station.steps.findIndex((s) => s.stepId === p.stepId);
          const toIdx = station.steps.findIndex((s) => s.stepId === targetStepId);
          if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
            pushHistorySnapshot();
            const [moved] = station.steps.splice(fromIdx, 1);
            station.steps.splice(toIdx, 0, moved);
            reindexStation(station);
            scheduleSave();
            renderAll();
          }
        }
      }
    };
  });
}

// ================= ZONE 5: RIGHT ICON-FIRST 2-TAB DOCK (TOOLS & CLIPBOARD) =================
function renderRightTray() {
  const tray = document.getElementById('rightInspectorTray');
  tray.classList.toggle('is-collapsed', state.rightCollapsed);

  const clipCount = state.clipboardVault.length;
  document.getElementById('clipboardCountBadge').textContent = clipCount;
  document.getElementById('clipboardCountCollapsed').textContent = clipCount;

  document.getElementById('tabBtnTools').classList.toggle('active', state.rightTab === 'TOOLS');
  document.getElementById('tabBtnClipboard').classList.toggle('active', state.rightTab === 'CLIPBOARD');

  document.getElementById('rightPaneTools').hidden = state.rightTab !== 'TOOLS';
  document.getElementById('rightPaneClipboard').hidden = state.rightTab !== 'CLIPBOARD';

  const station = getActiveStation();

  if (state.rightTab === 'TOOLS') {
    if (station) {
      const isMch = isInlineMachineStation(station);
      const libEntry = isMch ? resolveMachineEntry(station.machineAssetId || station.stationCode, state.machineLib) : null;
      const metrics = isMch ? { effectiveCtSec: Number(station.ctManualSec ?? libEntry?.defaultCtSec ?? 0) } : computeStationMetrics(station, state.project);
      document.getElementById('footerStCode').textContent = libEntry?.aliasCode || station.stationCode;

      const curFamObj = STATION_FAMILIES[station.family] || STATION_FAMILIES.ASSEMBLY;
      const famHost = document.getElementById('stationFamilyProDropdown');
      if (isMch) {
        famHost.innerHTML = `<div class="machine-lib-assetid" style="text-align:center; padding:5px 8px;">⚙ ${escapeHtml(station.machineAssetId || '')}</div>`;
      } else {
        mountProDropdown(famHost, {
          iconSvg: SVG_ICONS.station,
          displayText: curFamObj.nameVi,
          groups: [
            {
              items: Object.values(STATION_FAMILIES).map((f) => ({ value: f.id, label: f.nameVi }))
            }
          ],
          selectedValue: station.family,
          onSelect: (newFam) => {
            pushHistorySnapshot();
            station.family = newFam;
            station.stationTitle = buildDefaultStationTitle(station.stationCode, newFam);
            scheduleSave();
            renderAll();
          }
        });
      }

      const hcEl = document.getElementById('editStHc');
      hcEl.disabled = isMch;
      if (document.activeElement !== hcEl) {
        hcEl.value = isMch ? 0 : station.hc || 1;
      }
      if (document.activeElement !== document.getElementById('editStCtManual')) {
        document.getElementById('editStCtManual').value = station.ctManualSec ?? '';
        document.getElementById('editStCtManual').placeholder = `${metrics.effectiveCtSec}s`;
      }
    }
    document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;

    const step = getActiveStep(station);
    const sub = getActiveSub(step);
    const emptyEl = document.getElementById('toolsEmptyHint');
    const bodyEl = document.getElementById('toolsActiveBody');

    if (!station || !step || !sub) {
      emptyEl.hidden = false;
      bodyEl.hidden = true;
      return;
    }

    emptyEl.hidden = true;
    bodyEl.hidden = false;

    document.getElementById('inspPhotoBadge').textContent = sub.badge;

    // 1. All-Icon Tool Bar & Crop Status Row
    const toolBarEl = document.getElementById('rightToolIconBar');
    toolBarEl.innerHTML = buildToolIconStripHtml(sub, false);
    wireToolIconStripEvents(toolBarEl, step, sub);
    const cropRowEl = document.getElementById('rightCropResetRow');
    if (cropRowEl) {
      cropRowEl.hidden = !sub.transform?.crop;
    }

    // 2. Strictly 2 Station-Suggested Labels + Pro Replacement Dropdown Below
    const { topTwo, groups } = buildTwoSuggestionsAndDropdownGroups(station);
    const activeLbl = findActionLabelById(sub.actionLabelId, state.project);
    const isInTopTwo = topTwo.some((a) => a.id === sub.actionLabelId);

    const sugHost = document.getElementById('rightSuggestedLabels');
    sugHost.innerHTML = topTwo
      .map(
        (a) =>
          `<button type="button" class="sug-lbl-btn ${a.id === sub.actionLabelId ? 'active' : ''}" data-right-sug="${a.id}" title="${escapeHtml(a.shortName.vi)}">${escapeHtml(a.shortName.vi)}</button>`
      )
      .join('');
    sugHost.querySelectorAll('[data-right-sug]').forEach((btn) => {
      btn.onclick = () => {
        pushHistorySnapshot();
        applyActionLabelToSubMedia(state.project, sub, btn.dataset.rightSug);
        step.manualTextOverride = null;
        scheduleSave();
        renderAll();
      };
    });

    mountProDropdown(document.getElementById('rightLabelProDropdown'), {
      iconSvg: SVG_ICONS.tag,
      displayText: isInTopTwo ? 'Chọn Label khác...' : activeLbl.shortName.vi,
      hasOverride: !isInTopTwo,
      groups,
      selectedValue: sub.actionLabelId,
      searchable: true,
      onSelect: (newId) => {
        pushHistorySnapshot();
        applyActionLabelToSubMedia(state.project, sub, newId);
        step.manualTextOverride = null;
        scheduleSave();
        renderAll();
      }
    });

    // 3. Parameters & Custom Polarity Pro Dropdown
    const locsStr = Array.isArray(sub.params.locations)
      ? sub.params.locations.join(', ')
      : String(sub.params.locations || '');

    if (document.activeElement !== document.getElementById('paramLocations')) {
      document.getElementById('paramLocations').value = locsStr;
    }
    if (document.activeElement !== document.getElementById('paramQty')) {
      document.getElementById('paramQty').value = sub.params.qty ?? 1;
    }
    if (document.activeElement !== document.getElementById('paramStepCt')) {
      document.getElementById('paramStepCt').value = step.ctManualSec ?? '';
    }
    if (document.activeElement !== document.getElementById('paramPartCode')) {
      document.getElementById('paramPartCode').value = sub.params.partCode || '';
    }
    if (document.activeElement !== document.getElementById('paramPartName')) {
      document.getElementById('paramPartName').value = sub.params.partName || '';
    }
    if (document.activeElement !== document.getElementById('paramToolName')) {
      document.getElementById('paramToolName').value = sub.params.toolName || '';
    }
    if (document.activeElement !== document.getElementById('paramToolSpec')) {
      document.getElementById('paramToolSpec').value = sub.params.toolSpec || '';
    }

    const polMap = getEffectivePolarityOptions(state.project);
    const curPolId = sub.params.polarity || 'NONE';
    const curPolObj = polMap[curPolId] || polMap.NONE;
    mountProDropdown(document.getElementById('polarityProDropdown'), {
      iconSvg: SVG_ICONS.polarity,
      displayText: curPolId === 'NONE' ? 'Cực tính' : curPolObj.label,
      hasOverride: curPolId !== 'NONE',
      groups: [
        {
          items: Object.values(polMap).map((p) => ({ value: p.id, label: p.label }))
        }
      ],
      selectedValue: curPolId,
      onSelect: (newPol) => {
        pushHistorySnapshot();
        sub.params.polarity = newPol;
        scheduleSave();
        renderRightTray();
        renderDraftingStage();
      }
    });

    // 4. Compiled Text Preview
    const compiled = compileStepContent(step, state.project);
    document.getElementById('compiledTextPreview').innerHTML =
      compiled.lines.length > 0
        ? compiled.lines.map((l) => `<div>${escapeHtml(l.text)}</div>`).join('')
        : `<span style="color:var(--text-dim);">∅ Trống nội dung (Chọn Label bên trên để hiện lại TextBox)</span>`;

    document.getElementById('btnResetAutoText').hidden = !step.manualTextOverride;
    const delTbBtn = document.getElementById('btnDeleteStepTextBox');
    if (delTbBtn) {
      delTbBtn.disabled = !compiled.hasTextBox;
    }
    document.getElementById('manualOverrideDrawer').hidden = !state.manualDrawerOpen;

    const srcText = step.manualTextOverride || compiled.instructionsByLang;
    if (document.activeElement !== document.getElementById('manualVi')) {
      document.getElementById('manualVi').value = srcText.vi || '';
    }
    if (document.activeElement !== document.getElementById('manualZh')) {
      document.getElementById('manualZh').value = srcText.zh || '';
    }
    if (document.activeElement !== document.getElementById('manualEn')) {
      document.getElementById('manualEn').value = srcText.en || '';
    }

    // 5. Lowest Priority (Placed Dead-Last): Manual STEP / P.X.Y Structure Override
    const stepIdx = station.steps.findIndex((s) => s.stepId === step.stepId);
    document.getElementById('btnManualMergePrev').disabled = stepIdx <= 0;
    document.getElementById('btnManualSplitOut').disabled = step.subItems.length <= 1;

    const curRoleObj = SUB_ROLES[sub.role] || SUB_ROLES.PRIMARY_ACTION;
    mountProDropdown(document.getElementById('manualRoleProDropdown'), {
      iconSvg: SVG_ICONS.layers,
      displayText: `Thủ công: ${sub.badge}`,
      groups: [
        {
          groupLabel: 'Gắn thủ công (Mặc định tự sinh)',
          items: Object.values(SUB_ROLES).map((r) => ({ value: r.id, label: r.label }))
        }
      ],
      selectedValue: curRoleObj.id,
      onSelect: (newRole) => {
        pushHistorySnapshot();
        sub.role = newRole;
        reindexProject(state.project);
        step.manualTextOverride = null;
        scheduleSave();
        renderAll();
      }
    });
    return;
  }

  // TAB 2: CLIPBOARD VAULT
  const listEl = document.getElementById('clipboardVaultList');
  if (state.clipboardVault.length === 0) {
    listEl.innerHTML = `<div style="padding:14px 8px; text-align:center; color:var(--text-muted); font-size:10.5px;">Trống</div>`;
    return;
  }

  listEl.innerHTML = state.clipboardVault
    .map((clip) => {
      const thumbHtml =
        clip.itemType === 'STATION'
          ? `<div class="clip-station-badge">${escapeHtml(clip.payload?.stationCode || 'ST')}</div>`
          : `<img class="clip-thumb" src="${clip.thumbUrl || ''}" alt="" />`;

      return `
        <div class="clip-card" draggable="true" data-clip-id="${clip.clipId}">
          ${thumbHtml}
          <div class="clip-meta">
            <div class="clip-title">${escapeHtml(clip.title)}</div>
            <div class="clip-sub">${escapeHtml(clip.subtitle)}</div>
          </div>
          <div class="clip-actions">
            <button type="button" class="icon-mini-act" data-paste-clip="${clip.clipId}" title="Dán vào trạm đang mở">${SVG_ICONS.paste}</button>
            <button type="button" class="icon-mini-act danger-txt" data-del-clip="${clip.clipId}" title="Xóa">✕</button>
          </div>
        </div>
      `;
    })
    .join('');

  listEl.querySelectorAll('[data-clip-id]').forEach((card) => {
    const clip = state.clipboardVault.find((c) => c.clipId === card.dataset.clipId);
    if (!clip) return;

    card.onmouseenter = () => {
      if (clip.thumbUrl) {
        showHoverPreview(card, {
          imageUrl: clip.thumbUrl,
          title: clip.title,
          subtitle: clip.subtitle,
          side: 'right'
        });
      }
    };
    card.onmouseleave = hideHoverPreview;

    card.ondragstart = (e) => {
      hideHoverPreview();
      state.dragPayload = { kind: 'CLIPBOARD_ITEM', clipId: clip.clipId };
      e.dataTransfer.effectAllowed = 'copy';
      e.dataTransfer.setData('text/plain', clip.clipId);
    };
    card.ondragend = () => {
      state.dragPayload = null;
    };
  });

  listEl.querySelectorAll('[data-paste-clip]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const clip = state.clipboardVault.find((c) => c.clipId === btn.dataset.pasteClip);
      pasteClipboardItem(clip);
    };
  });

  listEl.querySelectorAll('[data-del-clip]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      hideHoverPreview();
      state.clipboardVault = state.clipboardVault.filter((c) => c.clipId !== btn.dataset.delClip);
      schedulePoolSave();
      renderRightTray();
    };
  });
}

// ================= ZONE 3: CENTER ISO B4 MOI SHEET PREVIEW & INLINE EDITING =================
function startInlineSheetCellEdit(cellEl, station) {
  if (cellEl.querySelector('.moi-inline-input, .moi-inline-textarea')) return;
  const field = cellEl.dataset.inlineField;
  if (!field) return;

  const meta = state.project.meta;
  let currentVal = '';
  let multiline = false;

  switch (field) {
    case 'modelName': currentVal = meta.modelName || ''; break;
    case 'docNoPrefix': currentVal = meta.docNoPrefix || ''; break;
    case 'version': currentVal = meta.version || '1'; break;
    case 'fgPn': currentVal = meta.fgPn || ''; multiline = true; break;
    case 'stationCode': currentVal = station.stationCode || ''; break;
    case 'stationDesc': currentVal = station.stationTitle?.vi || ''; multiline = true; break;
    case 'hc': currentVal = String(station.hc || 1); break;
    case 'ctSec': currentVal = station.ctManualSec != null ? String(station.ctManualSec) : ''; break;
    case 'updatedDate': currentVal = station.historyDate || meta.updatedDate || ''; break;
    case 'historyNote': currentVal = station.historyNote || ''; multiline = true; break;
    case 'preparedBy': currentVal = meta.preparedBy || ''; break;
    case 'approvedBy1': currentVal = meta.approvedBy1 || ''; break;
    case 'approvedBy2': currentVal = meta.approvedBy2 || ''; break;
    default: return;
  }

  const editor = document.createElement(multiline ? 'textarea' : 'input');
  editor.className = multiline ? 'moi-inline-textarea' : 'moi-inline-input';
  if (!multiline) editor.type = 'text';
  if (field === 'ctSec') editor.placeholder = 'Auto';
  editor.value = currentVal;

  cellEl.innerHTML = '';
  cellEl.appendChild(editor);
  editor.focus();
  editor.select();

  let committed = false;
  const commit = (cancel = false) => {
    if (committed) return;
    committed = true;
    if (!cancel) {
      const val = editor.value.trim();
      if (val !== String(currentVal).trim()) {
        pushHistorySnapshot();
      }
      switch (field) {
        case 'modelName': meta.modelName = val; break;
        case 'docNoPrefix': meta.docNoPrefix = val; break;
        case 'version': meta.version = val || '1'; break;
        case 'fgPn': meta.fgPn = val; break;
        case 'stationCode':
          if (val && val !== station.stationCode) {
            station.stationCode = val;
            station.family = detectStationFamily(val);
          }
          break;
        case 'stationDesc':
          station.stationTitle = station.stationTitle || {};
          station.stationTitle.vi = val;
          break;
        case 'hc': station.hc = Math.max(1, Number(val) || 1); break;
        case 'ctSec': station.ctManualSec = val === '' ? null : Math.max(0, Number(val) || 0); break;
        case 'updatedDate': station.historyDate = val; break;
        case 'historyNote': station.historyNote = val; break;
        case 'preparedBy': meta.preparedBy = val; break;
        case 'approvedBy1': meta.approvedBy1 = val; break;
        case 'approvedBy2': meta.approvedBy2 = val; break;
      }
      scheduleSave();
    }
    renderAll();
  };

  editor.addEventListener('blur', () => commit(false));
  editor.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      commit(true);
    } else if (e.key === 'Enter' && (!multiline || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      commit(false);
    }
  });
}

/**
 * Live DOM TextBox Auto-Fit Guarantee:
 * Ensures zero clipped lines inside any `.moi-floating-textbox` on Web by:
 * 1. Expanding the TextBox downward into any free space below it before lower rows/workspace bottom, AND
 * 2. Smoothly stepping down `font-size` if text still exceeds the available vertical box height!
 */
function fitLiveDomTextBoxes(stageEl = document.getElementById('draftingStage')) {
  if (!stageEl) return;
  stageEl.querySelectorAll('.moi-floating-workspace').forEach((wsEl) => {
    const wsH = wsEl.offsetHeight;
    if (wsH < 40) return;

    const allChildren = [
      ...wsEl.querySelectorAll('.moi-floating-photo'),
      ...wsEl.querySelectorAll('.moi-floating-textbox')
    ];

    wsEl.querySelectorAll('.moi-floating-textbox').forEach((tbEl) => {
      if (tbEl.scrollHeight <= tbEl.clientHeight + 1) return;

      const tbTop = tbEl.offsetTop;
      const tbLeft = tbEl.offsetLeft;
      const tbRight = tbLeft + tbEl.offsetWidth;
      let obstacleY = wsH - 3;

      for (const other of allChildren) {
        if (other === tbEl) continue;
        const oTop = other.offsetTop;
        if (oTop <= tbTop + 6) continue;
        const oLeft = other.offsetLeft;
        const oRight = oLeft + other.offsetWidth;
        if (oRight > tbLeft + 2 && oLeft < tbRight - 2) {
          obstacleY = Math.min(obstacleY, oTop - 4);
        }
      }

      const maxAvailPx = Math.max(tbEl.offsetHeight, obstacleY - tbTop);
      if (maxAvailPx > tbEl.offsetHeight + 2) {
        const grownPx = Math.min(maxAvailPx, tbEl.scrollHeight + 4);
        tbEl.style.height = `${((grownPx / wsH) * 100).toFixed(2)}%`;
      }

      if (tbEl.scrollHeight <= tbEl.clientHeight + 1) return;

      tbEl.style.padding = '2.5px 5px';
      tbEl.style.lineHeight = '1.21';
      let curPx = parseFloat(tbEl.style.fontSize) || 13.4;
      while (tbEl.scrollHeight > tbEl.clientHeight + 1 && curPx > 8.2) {
        curPx = Number((curPx - 0.4).toFixed(2));
        tbEl.style.fontSize = `${curPx}px`;
      }
    });
  });
}

function syncSheetScalerBoxes() {
  const scale = state.zoomPct / 100;
  document.querySelectorAll('.moi-sheet-scaler').forEach((scaler) => {
    const sheet = scaler.querySelector('.moi-sheet');
    if (!sheet) return;
    sheet.style.setProperty('--sheet-scale', String(scale));
    const h = sheet.offsetHeight || 793;
    scaler.style.width = `${Math.round(1120 * scale)}px`;
    scaler.style.height = `${Math.round(h * scale)}px`;
  });
}

function renderDraftingStage() {
  const stageEl = document.getElementById('draftingStage');
  const station = getActiveStation();
  if (!station) {
    stageEl.innerHTML = '';
    return;
  }

  if (isInlineMachineStation(station)) {
    const libEntry = resolveMachineEntry(station.machineAssetId || station.stationCode, state.machineLib);
    const aliasCode = libEntry?.aliasCode || station.stationCode;
    const assetId = station.machineAssetId || libEntry?.assetId || '';
    const displayName = libEntry?.displayName || station.stationTitle || aliasCode;
    const lenMm = Number(libEntry?.lengthMm ?? station.lengthMm) || 1200;
    const ctSec = station.ctManualSec ?? libEntry?.defaultCtSec ?? 4.0;
    const isUnjig = Boolean(libEntry?.isVirtualUnjig || station.isVirtualUnjig || assetId === 'VIRTUAL_UNJIG_STATION');
    const isJigLoad = Boolean(libEntry?.isVirtualJigLoad || station.isVirtualJigLoad || assetId === 'VIRTUAL_JIGLOAD_STATION');
    const noteText = isJigLoad
      ? 'Điểm đầu vòng hồi khuôn (Jig Loader): Kéo thả thẻ này tới đúng vị trí muốn đặt bộ nâng/cấp Jig trên chuyền 3D (đầu chuyền hoặc giữa chuyền sau máy AOI). Hệ thống tự chừa khoảng cách an toàn, không bao giờ đè lên thiết bị đứng trước.'
      : isUnjig
        ? 'Điểm ranh giới tháo khuôn & hồi Jig: Khi đồng bộ sang 3D, hệ thống tự sinh 1 OP tháo khuôn tại trạm này, tách mạch sang băng tải sau và hồi Jig rỗng về đúng vị trí bộ JIGLOAD.'
        : 'Thiết bị tự động nội tuyến (HC = 0): Giữ nguyên thứ tự trên thanh lưu trình, không tạo trang trống khi xuất Excel MOI B4 và không cộng vào tổng nhân lực OP trong báo cáo Line Balance.';

    stageEl.innerHTML = `
      <div class="machine-stage-card">
        <div class="machine-stage-top">
          <div>
            <span class="machine-stage-badge">⚙ MÁY INLINE · ${escapeHtml(aliasCode)}</span>
            <h2 style="margin:8px 0 2px; font-size:18px; font-weight:800;">${escapeHtml(displayName)}</h2>
            <div style="font-size:11.5px; color:var(--text-muted);">Kéo thả thẻ máy trên thanh lưu trình để xếp vị trí đặt máy trên chuyền 3D</div>
          </div>
          <button type="button" class="glass-pill" id="btnStageOpenMachineLib">⚙ Thư viện Máy</button>
        </div>

        <div class="machine-stage-meta">
          <div class="machine-meta-box">
            <label>Mã 3D Gốc (Cố định)</label>
            <code>${escapeHtml(assetId)}</code>
          </div>
          <div class="machine-meta-box">
            <label>Chiều dài 3D / HC</label>
            <strong>${lenMm} mm · ${isUnjig ? '1 OP tháo khuôn' : 'HC = 0'}</strong>
          </div>
          <div class="machine-meta-box">
            <label>Cycle Time máy (giây)</label>
            <input id="inpMachineStageCt" type="number" min="0" step="0.5" value="${Number(ctSec)}" />
          </div>
        </div>

        <div class="machine-stage-note">${noteText}</div>

        <div class="machine-stage-actions">
          <button type="button" class="glass-pill" id="btnStageMoveMchLeft">◀ Dời trái</button>
          <button type="button" class="glass-pill" id="btnStageMoveMchRight">Dời phải ▶</button>
          <button type="button" class="glass-pill pill-accent" id="btnStageSync3D">⇄ Đồng bộ sang 3D</button>
          <button type="button" class="glass-pill danger-txt" id="btnStageDeleteMch">Xóa máy</button>
        </div>
      </div>
    `;

    const ctInp = stageEl.querySelector('#inpMachineStageCt');
    if (ctInp) {
      ctInp.onchange = () => {
        pushHistorySnapshot();
        station.ctManualSec = Math.max(0, Number(ctInp.value) || 0);
        scheduleSave();
        renderRightTray();
      };
    }
    stageEl.querySelector('#btnStageOpenMachineLib')?.addEventListener('click', () => openMachineLibraryDialog());
    stageEl.querySelector('#btnStageMoveMchLeft')?.addEventListener('click', () => document.getElementById('btnMoveStLeft')?.click());
    stageEl.querySelector('#btnStageMoveMchRight')?.addEventListener('click', () => document.getElementById('btnMoveStRight')?.click());
    stageEl.querySelector('#btnStageSync3D')?.addEventListener('click', () => triggerSyncToLayout3D());
    stageEl.querySelector('#btnStageDeleteMch')?.addEventListener('click', () => deleteStationById(station.stationId));
    return;
  }

  const pages = solveStationPages(station, state.project, MAX_CELLS_PER_PAGE);
  const scale = state.zoomPct / 100;
  const toolArmed = state.sheetTool !== 'SELECT';
  const glideCls =
    state.pendingSheetGlide === 'right'
      ? 'anim-glide-right'
      : state.pendingSheetGlide === 'left'
      ? 'anim-glide-left'
      : '';
  state.pendingSheetGlide = null;

  stageEl.innerHTML = pages
    .map((pg, pgIdx) => {
      const h = pg.header;
      const fgDisplay = String(h.fgPn || '').toUpperCase().startsWith('FG') ? h.fgPn : `FG PN: ${h.fgPn}`;
      const floatingElements = [];
      const sheetAspect = pg.pagePreset?.aspect || 353 / 250;
      const sheetBaseH = Math.max(540, Math.round(1120 / sheetAspect));
      const estWsW = 1117;
      const estWsH = Math.max(220, sheetBaseH - 156 - (pg.bomAndTools?.totalTableRows || 0) * 21);

      if (pg.clusters.length === 0 && pg.okNgRects.length === 0) {
        floatingElements.push(
          `<div class="moi-empty-drop-hint" data-empty-upload="1">
             <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" style="color:#0284c7;">
               <rect x="3" y="3" width="18" height="18" rx="3"></rect>
               <circle cx="8.5" cy="8.5" r="1.5"></circle>
               <path d="M21 15l-5-5L5 21"></path>
             </svg>
             <div style="font-weight:700; font-size:14px;">Kéo ảnh từ Input thả vào trang MOI (${escapeHtml(station.stationCode)})</div>
           </div>`
        );
      } else {
        for (const cluster of pg.clusters) {
          for (const pItem of cluster.photoRects) {
            const r = pItem.rect;
            const isAct = pItem.sub.subId === state.activeSubId;
            const initW = Math.max(96, Math.round(estWsW * r.w * 1.75));
            const initH = Math.max(72, Math.round(estWsH * r.h * 1.75));
            floatingElements.push(
              `<canvas class="moi-floating-photo ${isAct ? 'active-sub' : ''} ${toolArmed ? 'tool-armed' : ''}"
                 width="${initW}" height="${initH}"
                 data-rw="${r.w}" data-rh="${r.h}"
                 style="left:${(r.x * 100).toFixed(2)}%; top:${(r.y * 100).toFixed(2)}%; width:${(r.w * 100).toFixed(2)}%; height:${(r.h * 100).toFixed(2)}%;"
                 data-step-id="${cluster.step.stepId}"
                 data-sub-id="${pItem.sub.subId}"></canvas>`
            );
          }

          const tb = cluster.textBoxRect;
          if (cluster.hasTextBox && tb && cluster.compiled.lines.length > 0) {
            const isStepSel = cluster.step.stepId === state.activeStepId;
            const isTbFocused = isStepSel && state.selectionFocus === 'TEXTBOX';
            const webFontPx = ((cluster.fontSizePt || 11) * (13.4 / 11)).toFixed(2);
            const webPad = cluster.tightMargins ? '2.5px 5px' : '4px 7px';
            const webLh = cluster.tightMargins ? '1.22' : '1.28';
            const linesHtml = cluster.compiled.lines
              .map((ln) => `<div class="moi-line">${escapeHtml(ln.text)}</div>`)
              .join('');

            floatingElements.push(
              `<div class="moi-floating-textbox ${isStepSel ? 'selected' : ''} ${isTbFocused ? 'tb-focused' : ''}"
                 style="left:${(tb.x * 100).toFixed(2)}%; top:${(tb.y * 100).toFixed(2)}%; width:${(tb.w * 100).toFixed(2)}%; height:${(tb.h * 100).toFixed(2)}%; font-size:${webFontPx}px; padding:${webPad}; line-height:${webLh};"
                 data-step-id="${cluster.step.stepId}"
                 title="Bấm chọn + Delete để xóa TextBox · Nháy đúp để sửa chữ">
                 <button type="button" class="moi-tb-del-btn" data-del-tb="${cluster.step.stepId}" title="Xóa TextBox bên dưới (Empty)">✕</button>
                 ${linesHtml}
               </div>`
            );
          }
        }

        for (const refItem of pg.okNgRects) {
          const r = refItem.rect;
          const isAct = refItem.sub.subId === state.activeSubId;
          const initRefW = Math.max(96, Math.round(estWsW * r.w * 1.75));
          const initRefH = Math.max(72, Math.round(estWsH * r.h * 1.75));
          floatingElements.push(
            `<canvas class="moi-floating-photo ${isAct ? 'active-sub' : ''} ${toolArmed ? 'tool-armed' : ''}"
               width="${initRefW}" height="${initRefH}"
               data-rw="${r.w}" data-rh="${r.h}"
               style="left:${(r.x * 100).toFixed(2)}%; top:${(r.y * 100).toFixed(2)}%; width:${(r.w * 100).toFixed(2)}%; height:${(r.h * 100).toFixed(2)}%;"
               data-step-id="${refItem.stepId}"
               data-sub-id="${refItem.sub.subId}"></canvas>`
          );
        }
      }

      const bt = pg.bomAndTools;
      let bottomTablesHtml = '';
      if (bt.hasTools) {
        bottomTablesHtml += `
          <table class="moi-bottom-table">
            <colgroup><col style="width:21%;"/><col style="width:21%;"/><col style="width:58%;"/></colgroup>
            <tr><th>Tool/Equipment</th><th>Spec</th><th>Chú ý</th></tr>
            ${bt.tools
              .map((t) => `<tr><td>${escapeHtml(t.toolName)}</td><td>${escapeHtml(t.toolSpec)}</td><td>${escapeHtml(t.toolNote || '')}</td></tr>`)
              .join('')}
          </table>`;
      }
      if (bt.hasBom) {
        bottomTablesHtml += `
          <table class="moi-bottom-table">
            <colgroup>
              <col style="width:16%;"/><col style="width:6%;"/><col style="width:17%;"/><col style="width:13%;"/>
              <col style="width:16%;"/><col style="width:6%;"/><col style="width:16%;"/><col style="width:10%;"/>
            </colgroup>
            <tr>
              <th>BOM PN</th><th>Usage</th><th>PN Description</th><th>Remark</th>
              <th>BOM PN</th><th>Usage</th><th>PN Description</th><th>Remark</th>
            </tr>
            ${bt.bomPairedRows
              .map(
                ([b1, b2]) => `<tr>
                  <td>${b1 ? escapeHtml(b1.partCode) : ''}</td>
                  <td style="text-align:center;">${b1 ? escapeHtml(b1.qty) : ''}</td>
                  <td>${b1 ? escapeHtml(b1.partName) : ''}</td>
                  <td>${b1 ? escapeHtml(b1.remark) : ''}</td>
                  <td>${b2 ? escapeHtml(b2.partCode) : ''}</td>
                  <td style="text-align:center;">${b2 ? escapeHtml(b2.qty) : ''}</td>
                  <td>${b2 ? escapeHtml(b2.partName) : ''}</td>
                  <td>${b2 ? escapeHtml(b2.remark) : ''}</td>
                </tr>`
              )
              .join('')}
          </table>`;
      }

      return `<div class="moi-sheet-scaler" style="width:${Math.round(1120 * scale)}px; height:${Math.round(sheetBaseH * scale)}px;">
        <article class="moi-sheet ${glideCls}" data-page-idx="${pgIdx}" style="--sheet-scale:${scale}; height:${sheetBaseH}px; min-height:${sheetBaseH}px;">
          <div class="moi-top-banner">
            <div class="moi-banner-left" data-open-ppe="1" title="Logo / ESD / RoHS">
              <canvas class="moi-hdr-left-cvs" width="320" height="54" style="width:100%; height:42px;"></canvas>
            </div>
            <div class="moi-banner-center">
              <div>HƯỚNG DẪN THAO TÁC SẢN XUẤT</div>
              <div>MANUFACTURING OPERATION INSTRUCTION</div>
            </div>
            <div class="moi-banner-right" data-open-ppe="1" title="PPE">
              <canvas class="moi-hdr-right-cvs" width="260" height="54" style="width:100%; height:42px;"></canvas>
            </div>
          </div>

          <table class="moi-header-table">
            <colgroup>
              <col style="width:11%;"/><col style="width:6%;"/><col style="width:26%;"/>
              <col style="width:9%;"/><col style="width:22%;"/><col style="width:7%;"/>
              <col style="width:11%;"/><col style="width:8%;"/>
            </colgroup>
            <tr>
              <th>Model</th>
              <th>Page</th>
              <td rowspan="4" class="moi-editable-cell" data-inline-field="fgPn" style="font-weight:600;">${escapeHtml(fgDisplay)}</td>
              <th>Station.No</th>
              <th>Station Description</th>
              <th>UPH</th>
              <th>History Update</th>
              <th class="moi-editable-cell" data-inline-field="updatedDate">${escapeHtml(h.updatedDate)}</th>
            </tr>
            <tr>
              <td class="moi-editable-cell" data-inline-field="modelName">${escapeHtml(h.modelName)}</td>
              <td>${escapeHtml(pg.pageLabel)}</td>
              <td class="moi-editable-cell" data-inline-field="stationCode">${escapeHtml(h.stationCode)}</td>
              <td rowspan="3" class="moi-editable-cell" data-inline-field="stationDesc">${escapeHtml(h.stationDesc)}</td>
              <td>${escapeHtml(h.uph)}</td>
              <td colspan="2" rowspan="3" class="moi-editable-cell" data-inline-field="historyNote">${escapeHtml(h.historyNote)}</td>
            </tr>
            <tr>
              <th>Doc.No</th>
              <th>Ver</th>
              <th>HC</th>
              <th>C.T(Sec)</th>
            </tr>
            <tr>
              <td class="moi-editable-cell" data-inline-field="docNoPrefix">${escapeHtml(h.docNo)}</td>
              <td class="moi-editable-cell" data-inline-field="version">${escapeHtml(h.version)}</td>
              <td class="moi-editable-cell" data-inline-field="hc">${escapeHtml(h.hc)}</td>
              <td class="moi-editable-cell" data-inline-field="ctSec">${escapeHtml(h.ctSec)}</td>
            </tr>
          </table>

          <div class="moi-floating-workspace">
            ${floatingElements.join('')}
          </div>

          ${bottomTablesHtml}

          <div class="moi-signoff-bar">
            <div class="moi-editable-cell" data-inline-field="preparedBy">Prepared by: ${escapeHtml(h.preparedBy || '')}</div>
            <div class="moi-editable-cell" data-inline-field="approvedBy1">Approved by: ${escapeHtml(h.approvedBy1 || '')}</div>
            <div class="moi-editable-cell" data-inline-field="approvedBy2">Approved by: ${escapeHtml(h.approvedBy2 || '')}</div>
          </div>
        </article>
      </div>`;
    })
    .join('');

  syncSheetScalerBoxes();
  fitLiveDomTextBoxes(stageEl);
  syncLiveBalanceRateBadge();

  stageEl.querySelectorAll('.moi-hdr-left-cvs').forEach((cvs) => drawHeaderLeftBrandAndCompliance(cvs, state.project.meta));
  stageEl.querySelectorAll('.moi-hdr-right-cvs').forEach((cvs) => drawHeaderRightPpeIcons(cvs, state.project.meta));
  stageEl.querySelectorAll('[data-open-ppe]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      const pop = document.getElementById('topSettingsPopover');
      syncSettingsPopoverControls();
      pop.hidden = false;
    };
  });

  stageEl.querySelectorAll('[data-empty-upload]').forEach((el) => {
    el.onclick = () => document.getElementById('fileDirectStationPhoto').click();
  });

  stageEl.querySelectorAll('[data-inline-field]').forEach((cellEl) => {
    cellEl.onclick = (e) => {
      e.stopPropagation();
      startInlineSheetCellEdit(cellEl, station);
    };
  });

  const canvasRedrawMap = new Map();

  stageEl.querySelectorAll('.moi-floating-photo').forEach((cvs) => {
    const stp = station.steps.find((s) => s.stepId === cvs.dataset.stepId);
    const sub = stp?.subItems.find((m) => m.subId === cvs.dataset.subId);
    if (!sub) return;

    const syncCanvasBufferToCssBox = () => {
      const liveW = cvs.offsetWidth;
      const liveH = cvs.offsetHeight;
      if (liveW > 12 && liveH > 12) {
        const dpr = Math.min(2.25, Math.max(1.65, window.devicePixelRatio || 1.75));
        const maxDim = Math.max(liveW, liveH) * dpr;
        const scalePx = maxDim > 960 ? (960 / maxDim) * dpr : dpr;
        const targetW = Math.max(80, Math.round(liveW * scalePx));
        const targetH = Math.max(60, Math.round(liveH * scalePx));
        if (Math.abs(cvs.width - targetW) > 1 || Math.abs(cvs.height - targetH) > 1) {
          cvs.width = targetW;
          cvs.height = targetH;
        }
      }
    };

    const drawCanvas = () => {
      syncCanvasBufferToCssBox();
      const ctx = cvs.getContext('2d');
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      const cached = state.imageCache.get(sub.imageDataUrl) || null;
      const selIdx =
        state.sheetTool === 'SELECT' && state.selectedAnnot?.subId === sub.subId
          ? state.selectedAnnot.idx
          : -1;

      renderSubMediaIntoRect(
        ctx,
        cached?.complete ? cached : null,
        sub,
        { x: 0, y: 0, w: cvs.width, h: cvs.height },
        true,
        { selectedAnnotIdx: selIdx }
      );

      if (state.dragBox && state.dragBox.canvas === cvs) {
        const { drawX, drawY, drawW, drawH } = computeCanvasDrawRectForSub(cvs, cached, sub);
        const x1 = drawX + Math.min(state.dragBox.startU, state.dragBox.curU) * drawW;
        const y1 = drawY + Math.min(state.dragBox.startV, state.dragBox.curV) * drawH;
        const bw = Math.abs(state.dragBox.curU - state.dragBox.startU) * drawW;
        const bh = Math.abs(state.dragBox.curV - state.dragBox.startV) * drawH;
        ctx.save();
        ctx.strokeStyle = '#00b0f0';
        ctx.lineWidth = 3.2;
        if (state.boxLineStyle === 'DASHED') {
          ctx.setLineDash([8, 5]);
        }
        ctx.strokeRect(x1, y1, bw, bh);
        ctx.restore();
      }

      if (state.cropDrag && state.cropDrag.canvas === cvs) {
        const { drawX, drawY, drawW, drawH } = computeCanvasDrawRectForSub(cvs, cached, sub);
        const cx = drawX + Math.min(state.cropDrag.startU, state.cropDrag.curU) * drawW;
        const cy = drawY + Math.min(state.cropDrag.startV, state.cropDrag.curV) * drawH;
        const cw = Math.abs(state.cropDrag.curU - state.cropDrag.startU) * drawW;
        const ch = Math.abs(state.cropDrag.curV - state.cropDrag.startV) * drawH;

        ctx.save();
        ctx.fillStyle = 'rgba(15, 23, 42, 0.52)';
        ctx.fillRect(0, 0, cvs.width, cy);
        ctx.fillRect(0, cy + ch, cvs.width, Math.max(0, cvs.height - (cy + ch)));
        ctx.fillRect(0, cy, Math.max(0, cx), ch);
        ctx.fillRect(cx + cw, cy, Math.max(0, cvs.width - (cx + cw)), ch);

        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.2;
        ctx.strokeRect(cx, cy, cw, ch);

        // Rule-of-thirds subtle hairlines
        ctx.strokeStyle = 'rgba(255,255,255,0.38)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx + cw / 3, cy);
        ctx.lineTo(cx + cw / 3, cy + ch);
        ctx.moveTo(cx + (cw * 2) / 3, cy);
        ctx.lineTo(cx + (cw * 2) / 3, cy + ch);
        ctx.moveTo(cx, cy + ch / 3);
        ctx.lineTo(cx + cw, cy + ch / 3);
        ctx.moveTo(cx, cy + (ch * 2) / 3);
        ctx.lineTo(cx + cw, cy + (ch * 2) / 3);
        ctx.stroke();

        // Bold corner L-brackets
        const br = Math.min(14, cw * 0.25, ch * 0.25);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(cx, cy + br); ctx.lineTo(cx, cy); ctx.lineTo(cx + br, cy);
        ctx.moveTo(cx + cw - br, cy); ctx.lineTo(cx + cw, cy); ctx.lineTo(cx + cw, cy + br);
        ctx.moveTo(cx, cy + ch - br); ctx.lineTo(cx, cy + ch); ctx.lineTo(cx + br, cy + ch);
        ctx.moveTo(cx + cw - br, cy + ch); ctx.lineTo(cx + cw, cy + ch); ctx.lineTo(cx + cw, cy + ch - br);
        ctx.stroke();
        ctx.restore();
      }
    };

    canvasRedrawMap.set(sub.subId, drawCanvas);
    getCachedImage(sub.imageDataUrl, drawCanvas);
    drawCanvas();

    cvs.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openPhotoContextMenu(ev.clientX, ev.clientY, stp, sub);
    });

    let canvasDwellTimer = null;
    let canvasMergeArmed = false;
    const isCanvasDroppable = (p) =>
      p &&
      (p.kind === 'POOL_ASSET' ||
        p.kind === 'CLIPBOARD_ITEM' ||
        (p.kind === 'STATION_PILL' && p.stepId !== stp.stepId));

    cvs.addEventListener('dragenter', (ev) => {
      const p = state.dragPayload;
      if (!isCanvasDroppable(p)) return;
      ev.preventDefault();
      clearTimeout(canvasDwellTimer);
      canvasMergeArmed = false;
      canvasDwellTimer = setTimeout(() => {
        canvasMergeArmed = true;
        cvs.classList.add('merge-target-glow');
      }, 420);
    });
    cvs.addEventListener('dragover', (ev) => {
      const p = state.dragPayload;
      if (!isCanvasDroppable(p)) return;
      ev.preventDefault();
    });
    cvs.addEventListener('dragleave', () => {
      clearTimeout(canvasDwellTimer);
      canvasMergeArmed = false;
      cvs.classList.remove('merge-target-glow');
    });
    cvs.addEventListener('drop', (ev) => {
      const p = state.dragPayload;
      if (!isCanvasDroppable(p)) return;
      ev.preventDefault();
      ev.stopPropagation();
      clearTimeout(canvasDwellTimer);
      cvs.classList.remove('merge-target-glow');
      document.getElementById('draftingScroll')?.classList.remove('drop-ready');
      state.dragPayload = null;

      const mergeTarget = canvasMergeArmed ? stp.stepId : null;
      canvasMergeArmed = false;
      if (p.kind === 'POOL_ASSET') {
        const asset = state.assetPool.find((a) => a.assetId === p.assetId);
        placePoolAssetIntoStation(asset, mergeTarget);
      } else if (p.kind === 'CLIPBOARD_ITEM') {
        const clip = state.clipboardVault.find((c) => c.clipId === p.clipId);
        pasteClipboardItem(clip, mergeTarget);
      } else if (p.kind === 'STATION_PILL' && p.stepId !== stp.stepId) {
        // Dropping a bottom pill (or OK/NG group!) directly onto a photo on the B4 sheet merges it into this Step!
        const srcStep = station.steps.find((s) => s.stepId === p.stepId);
        if (!srcStep) return;
        pushHistorySnapshot();
        if (!p.wholeStep && srcStep.subItems.length > 1 && p.subId) {
          const subIdx = srcStep.subItems.findIndex((m) => m.subId === p.subId);
          if (subIdx >= 0) {
            const [movedSub] = srcStep.subItems.splice(subIdx, 1);
            if (!isOkNgRole(movedSub.role)) movedSub.role = 'CHAINED_ACTION';
            stp.subItems.push(movedSub);
            stp.manualTextOverride = null;
            reindexStation(station);
            state.activeStepId = stp.stepId;
            state.activeSubId = movedSub.subId;
          }
        } else {
          mergeStepIntoTarget(station, p.stepId, stp.stepId);
          state.activeStepId = stp.stepId;
          state.activeSubId = stp.subItems?.[0]?.subId || null;
        }
        scheduleSave();
        renderAll();
        showToast('Đã nhóm vào cụm chính (TextBox phủ bên dưới)');
      }
    });

    // Double-click in SELECT mode on a REGION_BOX -> rename its location label directly!
    cvs.addEventListener('dblclick', (ev) => {
      if (state.sheetTool !== 'SELECT') return;
      ev.stopPropagation();
      const img = state.imageCache.get(sub.imageDataUrl) || null;
      const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
      const hit = hitTestCanvasAnnotation(pt.px, pt.py, pt.pxScale, cvs, sub, img);
      if (hit && hit.ann?.type === 'REGION_BOX') {
        state.selectedAnnot = { subId: sub.subId, idx: hit.idx };
        drawCanvas();
        openFloatingLocationPopup(
          hit.ann,
          sub,
          ev.clientX,
          ev.clientY,
          () => {
            scheduleSave();
            renderAll();
          },
          true
        );
      }
    });

    cvs.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      closeContextMenus();

      const prevActiveSubId = state.activeSubId;
      const switched = state.activeStepId !== stp.stepId || state.activeSubId !== sub.subId;
      state.activeStepId = stp.stepId;
      state.activeSubId = sub.subId;
      state.selectionFocus = 'PHOTO';

      const img = state.imageCache.get(sub.imageDataUrl) || null;
      const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
      sub.annotations = sub.annotations || [];

      if (state.sheetTool === 'SELECT') {
        state.rightTab = 'TOOLS';
        if (switched) {
          stageEl.querySelectorAll('.moi-floating-photo').forEach((el) => {
            el.classList.toggle('active-sub', el === cvs);
          });
          stageEl.querySelectorAll('.moi-floating-textbox').forEach((el) => {
            el.classList.toggle('selected', el.dataset.stepId === stp.stepId);
          });
          renderBottomPillBar();
          renderRightTray();
          if (prevActiveSubId && prevActiveSubId !== sub.subId) {
            canvasRedrawMap.get(prevActiveSubId)?.();
          }
        } else {
          renderRightTray();
        }

        const hit = hitTestCanvasAnnotation(pt.px, pt.py, pt.pxScale, cvs, sub, img);
        if (hit) {
          state.selectedAnnot = { subId: sub.subId, idx: hit.idx };
          state.annotDrag = {
            canvas: cvs,
            sub,
            img,
            hit,
            startU: pt.u,
            startV: pt.v,
            origAnn: structuredClone(hit.ann),
            historyPushed: false,
            mutated: false
          };
          cvs.setPointerCapture(ev.pointerId);
        } else {
          state.selectedAnnot = null;
          state.annotDrag = null;
        }
        drawCanvas();
        return;
      }

      if (switched) {
        stageEl.querySelectorAll('.moi-floating-photo').forEach((el) => {
          el.classList.toggle('active-sub', el === cvs);
        });
        renderBottomPillBar();
        renderRightTray();
      }

      if (state.sheetTool === 'CROP') {
        state.cropDrag = {
          canvas: cvs,
          sub,
          img,
          startU: pt.u,
          startV: pt.v,
          curU: pt.u,
          curV: pt.v
        };
        cvs.setPointerCapture(ev.pointerId);
        return;
      }

      if (state.sheetTool === 'REGION_BOX') {
        state.dragBox = { canvas: cvs, sub, img, startU: pt.u, startV: pt.v, curU: pt.u, curV: pt.v };
        cvs.setPointerCapture(ev.pointerId);
        return;
      }

      if (state.sheetTool === 'SEQ_PIN') {
        pushHistorySnapshot();
        const existingSeq = sub.annotations.filter((a) => a.type === 'SEQ_PIN');
        const nextNum = existingSeq.length + 1;
        sub.annotations.push({
          type: 'SEQ_PIN',
          num: nextNum,
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4))
        });
        if (nextNum > (Number(sub.params.qty) || 1)) sub.params.qty = nextNum;
        scheduleSave();
        renderAll();
        return;
      }

      if (state.sheetTool === 'LOUPE') {
        pushHistorySnapshot();
        const lvl = Math.max(1, Math.min(3, state.loupeLevel || 1));
        sub.annotations.push({
          type: 'LOUPE',
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4)),
          sizeLevel: lvl
        });
        scheduleSave();
        renderAll();
      }
    });

    cvs.addEventListener('pointermove', (ev) => {
      const img = state.imageCache.get(sub.imageDataUrl) || null;

      // 1. Live pointer drag/resize of existing annotation in SELECT mode
      if (state.annotDrag && state.annotDrag.canvas === cvs) {
        const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
        const du = pt.u - state.annotDrag.startU;
        const dv = pt.v - state.annotDrag.startV;

        if (!state.annotDrag.historyPushed && Math.hypot(du, dv) > 0.003) {
          pushHistorySnapshot();
          state.annotDrag.historyPushed = true;
        }
        if (!state.annotDrag.historyPushed) return;

        state.annotDrag.mutated = true;
        const ann = sub.annotations[state.annotDrag.hit.idx];
        const orig = state.annotDrag.origAnn;
        if (!ann) return;

        const mode = state.annotDrag.hit.mode;
        if (mode === 'MOVE_BOX') {
          const w = orig.wPct ?? 0.15;
          const h = orig.hPct ?? 0.15;
          ann.xPct = Number(Math.max(0, Math.min(1 - w, (orig.xPct ?? 0.2) + du)).toFixed(4));
          ann.yPct = Number(Math.max(0, Math.min(1 - h, (orig.yPct ?? 0.2) + dv)).toFixed(4));
        } else if (mode === 'RESIZE_BOX') {
          const ox1 = orig.xPct ?? 0.2;
          const oy1 = orig.yPct ?? 0.2;
          const ox2 = ox1 + (orig.wPct ?? 0.15);
          const oy2 = oy1 + (orig.hPct ?? 0.15);
          const corner = state.annotDrag.hit.corner;
          const minS = 0.035;

          let nx1 = ox1;
          let ny1 = oy1;
          let nx2 = ox2;
          let ny2 = oy2;

          if (corner.includes('W')) nx1 = Math.max(0, Math.min(ox2 - minS, ox1 + du));
          if (corner.includes('E')) nx2 = Math.min(1, Math.max(ox1 + minS, ox2 + du));
          if (corner.includes('N')) ny1 = Math.max(0, Math.min(oy2 - minS, oy1 + dv));
          if (corner.includes('S')) ny2 = Math.min(1, Math.max(oy1 + minS, oy2 + dv));

          ann.xPct = Number(nx1.toFixed(4));
          ann.yPct = Number(ny1.toFixed(4));
          ann.wPct = Number((nx2 - nx1).toFixed(4));
          ann.hPct = Number((ny2 - ny1).toFixed(4));
        } else if (mode === 'MOVE_PIN' || mode === 'MOVE_LOUPE_TARGET') {
          ann.xPct = Number(Math.max(0.01, Math.min(0.99, (orig.xPct ?? 0.5) + du)).toFixed(4));
          ann.yPct = Number(Math.max(0.01, Math.min(0.99, (orig.yPct ?? 0.5) + dv)).toFixed(4));
        } else if (mode === 'MOVE_LOUPE_BOX') {
          ann.boxXPct = Number(
            Math.max(0.05, Math.min(0.95, state.annotDrag.hit.origBoxU + du)).toFixed(4)
          );
          ann.boxYPct = Number(
            Math.max(0.05, Math.min(0.95, state.annotDrag.hit.origBoxV + dv)).toFixed(4)
          );
        }

        drawCanvas();
        return;
      }

      // 2. Live Crop selection preview
      if (state.cropDrag && state.cropDrag.canvas === cvs) {
        const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
        state.cropDrag.curU = pt.u;
        state.cropDrag.curV = pt.v;
        drawCanvas();
        return;
      }

      // 3. Live Region Box drawing preview
      if (state.dragBox && state.dragBox.canvas === cvs) {
        const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
        state.dragBox.curU = pt.u;
        state.dragBox.curV = pt.v;
        drawCanvas();
        return;
      }

      // 4. Hover cursor feedback in SELECT mode
      if (state.sheetTool === 'SELECT') {
        const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
        const hit = hitTestCanvasAnnotation(pt.px, pt.py, pt.pxScale, cvs, sub, img);
        cvs.style.cursor = hit ? hit.cursor : 'pointer';
      } else {
        cvs.style.cursor = 'crosshair';
      }
    });

    cvs.addEventListener('pointerup', (ev) => {
      const img = state.imageCache.get(sub.imageDataUrl) || null;

      if (state.annotDrag && state.annotDrag.canvas === cvs) {
        const didMutate = state.annotDrag.mutated;
        state.annotDrag = null;
        if (didMutate) {
          scheduleSave();
        }
        return;
      }

      if (state.cropDrag && state.cropDrag.canvas === cvs) {
        const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
        const x1 = Math.min(state.cropDrag.startU, pt.u);
        const y1 = Math.min(state.cropDrag.startV, pt.v);
        const w = Math.abs(pt.u - state.cropDrag.startU);
        const h = Math.abs(pt.v - state.cropDrag.startV);
        state.cropDrag = null;

        if (w >= 0.06 && h >= 0.06) {
          pushHistorySnapshot();
          applyCropToSubMedia(sub, { x: x1, y: y1, w, h });
          resetActiveDrawingTools(true);
          scheduleSave();
          renderAll();
          showToast('✂ Đã cắt gọn ảnh theo vùng chọn');
        } else {
          drawCanvas();
          showToast('Kéo vùng lớn hơn để Crop (Esc: Hủy)');
        }
        return;
      }

      if (!state.dragBox || state.dragBox.canvas !== cvs) return;
      const pt = pointerEventToCanvasPointAndUv(ev, cvs, img, sub);
      const x1 = Math.min(state.dragBox.startU, pt.u);
      const y1 = Math.min(state.dragBox.startV, pt.v);
      let w = Math.abs(pt.u - state.dragBox.startU);
      let h = Math.abs(pt.v - state.dragBox.startV);
      if (w < 0.025 && h < 0.025) {
        w = 0.14;
        h = 0.16;
      }

      pushHistorySnapshot();
      const boxAnn = {
        type: 'REGION_BOX',
        xPct: Number(Math.max(0, Math.min(1 - w, x1)).toFixed(4)),
        yPct: Number(Math.max(0, Math.min(1 - h, y1)).toFixed(4)),
        wPct: Number(w.toFixed(4)),
        hPct: Number(h.toFixed(4)),
        lineStyle: state.boxLineStyle === 'DASHED' ? 'DASHED' : 'SOLID',
        label: ''
      };
      sub.annotations.push(boxAnn);
      state.selectedAnnot = { subId: sub.subId, idx: sub.annotations.length - 1 };
      state.dragBox = null;
      drawCanvas();

      openFloatingLocationPopup(boxAnn, sub, ev.clientX, ev.clientY, () => {
        scheduleSave();
        renderAll();
      });
    });
  });

  stageEl.querySelectorAll('.moi-floating-textbox').forEach((tbEl) => {
    const delBtn = tbEl.querySelector('[data-del-tb]');
    if (delBtn) {
      delBtn.onclick = (e) => {
        e.stopPropagation();
        closeContextMenus();
        const stp = station.steps.find((s) => s.stepId === delBtn.dataset.delTb);
        if (stp) {
          state.activeStepId = stp.stepId;
          state.activeSubId = stp.subItems?.[0]?.subId || null;
          deleteStepTextBoxAction(stp);
        }
      };
    }

    tbEl.onclick = (e) => {
      e.stopPropagation();
      closeContextMenus();
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      state.selectedAnnot = null;
      state.selectionFocus = 'TEXTBOX';
      state.rightTab = 'TOOLS';
      renderAll();
    };
    tbEl.oncontextmenu = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const stp = station.steps.find((s) => s.stepId === tbEl.dataset.stepId);
      const sub = stp?.subItems?.[0];
      if (stp && sub) {
        openPhotoContextMenu(e.clientX, e.clientY, stp, sub);
      }
    };
    tbEl.ondblclick = (e) => {
      e.stopPropagation();
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      state.selectionFocus = 'TEXTBOX';
      state.rightCollapsed = false;
      state.rightTab = 'TOOLS';
      state.manualDrawerOpen = true;
      renderAll();
      setTimeout(() => document.getElementById('manualVi')?.focus(), 20);
    };
  });
}

// ================= STATIC INITIALIZATION & LIBRARY WINDOW =================
function initStaticControls() {
  const dialogEl = document.getElementById('libraryDialog');
  libController = new LibraryWindowController(document.getElementById('libraryWindowMount'), {
    getProject: () => state.project,
    onLibraryMutated: () => {
      scheduleSave();
      renderAll();
    },
    onClose: () => {
      if (dialogEl.open) dialogEl.close();
    },
    allowPopout: true
  });

  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl && dialogEl.open) dialogEl.close();
  });
  dialogEl.addEventListener('close', () => {
    state.lastModalOpener?.focus?.();
  });

  if (typeof BroadcastChannel !== 'undefined') {
    const bc = new BroadcastChannel(LIB_SYNC_CHANNEL);
    bc.onmessage = async (ev) => {
      if (ev.data?.type === 'LIB_UPDATED' && state.project) {
        state.project.labelOverrides = {};
        state.project.polarityOverrides = {};
        await applyGlobalLibraryToProject(state.project);
        renderAll();
        showToast('Đã đồng bộ Thư viện');
      }
    };
  }

  syncThemeControls();
}

function openLibraryDialog(openerEl = null, focusActionId = null) {
  state.lastModalOpener = openerEl || document.activeElement;
  const dialogEl = document.getElementById('libraryDialog');
  if (focusActionId) {
    if (!dialogEl.open) dialogEl.showModal();
    libController.focusLabelId(focusActionId);
  } else {
    libController.render();
    if (!dialogEl.open) dialogEl.showModal();
  }
}

function syncLiveBalanceRateBadge() {
  const btn = document.getElementById('btnExportLineBalance');
  const txtEl = document.getElementById('lbRateBadgeText');
  if (!btn || !txtEl || !state.project) return;

  const lb = computeLineBalance(state.project);
  const hasVal = lb.bottleneckCtSec > 0 && lb.totalHc > 0;
  txtEl.textContent = hasVal ? `${lb.lobPercent.toFixed(1)}%` : '--%';
  btn.classList.toggle('lb-warn', hasVal && lb.lobPercent >= 70 && lb.lobPercent < 85);
  btn.classList.toggle('lb-low', hasVal && lb.lobPercent < 70);
  btn.dataset.tip = hasVal
    ? `Line Balance: ${lb.lobPercent.toFixed(1)}% · UPH ${lb.lineUph} · UPPH ${lb.upph} · OP ${lb.totalHc} · BN: ${lb.bottleneckStationCode} — Bấm xuất Excel`
    : 'Xuất Line Balance (.xlsx)';
}

function closeMachineQuickPicker() {
  const pop = document.getElementById('machineQuickPicker');
  if (pop) pop.hidden = true;
}

function syncProjectMachineAliases() {
  if (!state.project || !Array.isArray(state.project.stations)) return;
  for (const st of state.project.stations) {
    if (!isInlineMachineStation(st)) continue;
    const entry = resolveMachineEntry(st.machineAssetId || st.stationCode, state.machineLib);
    if (entry) {
      st.stationCode = entry.aliasCode;
      st.defaultCode = entry.defaultCode;
      st.stationTitle = entry.displayName;
      st.lengthMm = entry.lengthMm;
      st.isVirtualJigLoad = Boolean(entry.isVirtualJigLoad);
      st.isVirtualUnjig = Boolean(entry.isVirtualUnjig);
    }
  }
}

function insertMachineIntoFlow(entry) {
  if (!entry || !state.project) return;
  pushHistorySnapshot();
  const node = createMachineFlowNode(entry);
  const activeIdx = state.project.stations.findIndex((s) => s.stationId === state.activeStationId);
  if (activeIdx >= 0) {
    state.project.stations.splice(activeIdx + 1, 0, node);
  } else {
    state.project.stations.push(node);
  }
  reindexProject(state.project);
  state.activeStationId = node.stationId;
  state.activeStepId = null;
  state.activeSubId = null;
  state.selectedAnnot = null;
  state.selectionFocus = 'STATION';
  closeMachineQuickPicker();
  scheduleSave();
  renderAll();
  showToast(`Đã chèn máy ${node.stationCode} (${node.machineAssetId}) vào lưu trình`);
}

function renderMachineQuickPicker() {
  const pop = document.getElementById('machineQuickPicker');
  if (!pop) return;
  const q = String(state.machinePickerQuery || '').trim().toLowerCase();
  const list = state.machineLib || [];
  const filtered = q
    ? list.filter(
        (m) =>
          m.aliasCode.toLowerCase().includes(q) ||
          m.defaultCode.toLowerCase().includes(q) ||
          m.displayName.toLowerCase().includes(q) ||
          m.assetId.toLowerCase().includes(q)
      )
    : list;

  const groupedHtml = MACHINE_CATEGORIES.map((cat) => {
    const items = filtered.filter((m) => m.category === cat.id);
    if (items.length === 0) return '';
    return `
      <div>
        <div class="machine-picker-cat">${escapeHtml(cat.label)}</div>
        <div class="machine-picker-grid">
          ${items
            .map(
              (m) => `
                <button type="button" class="machine-pick-chip" data-pick-mch="${escapeHtml(m.assetId)}" title="${escapeHtml(`${m.displayName} (${m.assetId})`)}">
                  <span class="machine-pick-code">
                    <span>${escapeHtml(m.aliasCode)}</span>
                    <span style="font-size:9.5px; opacity:0.75;">${Math.round(m.lengthMm / 100) / 10}m</span>
                  </span>
                  <span class="machine-pick-name">${escapeHtml(m.displayName)}</span>
                </button>
              `
            )
            .join('')}
        </div>
      </div>
    `;
  })
    .filter(Boolean)
    .join('');

  pop.innerHTML = `
    <div class="machine-picker-head">
      <input id="machinePickerSearchInp" class="machine-picker-search" type="text" placeholder="Tìm mã máy (FLUX, WAVE, AOI, UNJIG...)" value="${escapeHtml(state.machinePickerQuery)}" />
      <button type="button" class="glass-pill" id="btnPickerOpenLib" title="Mở Thư viện Máy Inline">⚙ Sửa mã</button>
    </div>
    <div class="machine-picker-list">
      ${groupedHtml || `<div style="padding:14px; text-align:center; font-size:11px; color:var(--text-muted);">Không tìm thấy máy phù hợp</div>`}
    </div>
  `;

  const searchInp = pop.querySelector('#machinePickerSearchInp');
  if (searchInp) {
    searchInp.oninput = (ev) => {
      state.machinePickerQuery = ev.target.value;
      renderMachineQuickPicker();
      const refocused = pop.querySelector('#machinePickerSearchInp');
      if (refocused) {
        refocused.focus();
        refocused.setSelectionRange(refocused.value.length, refocused.value.length);
      }
    };
  }
  pop.querySelector('#btnPickerOpenLib')?.addEventListener('click', () => {
    closeMachineQuickPicker();
    openMachineLibraryDialog();
  });
  pop.querySelectorAll('[data-pick-mch]').forEach((btn) => {
    btn.onclick = () => {
      const entry = state.machineLib.find((m) => m.assetId === btn.dataset.pickMch);
      if (entry) insertMachineIntoFlow(entry);
    };
  });
}

function openMachineQuickPicker(anchorEl) {
  const pop = document.getElementById('machineQuickPicker');
  if (!pop) return;
  if (!pop.hidden) {
    pop.hidden = true;
    return;
  }
  closeContextMenus();
  state.machinePickerQuery = '';
  renderMachineQuickPicker();
  pop.hidden = false;
  const rect = anchorEl?.getBoundingClientRect?.() || { left: 260, bottom: 48 };
  const x = Math.max(10, Math.min(window.innerWidth - 352, rect.left - 80));
  const y = Math.min(window.innerHeight - 450, rect.bottom + 8);
  pop.style.left = `${x}px`;
  pop.style.top = `${Math.max(48, y)}px`;
  pop.querySelector('#machinePickerSearchInp')?.focus();
}

function renderMachineLibraryDialog(errMsg = '') {
  const mount = document.getElementById('machineLibraryMount');
  if (!mount) return;
  const entries = state.machineLib || [];
  const catOptions = MACHINE_CATEGORIES.map((c) => `<option value="${c.id}">${escapeHtml(c.label)}</option>`).join('');

  mount.innerHTML = `
    <div class="machine-lib-head">
      <div>
        <h3>Thư viện Máy Inline (Mã gọi ⇄ Model 3D)</h3>
        <div class="machine-lib-sub">Đổi Mã gọi theo thói quen sử dụng — hệ thống luôn giữ cố định Mã 3D Gốc (assetId) để gọi đúng model.</div>
      </div>
      <button type="button" class="glass-pill" id="btnCloseMachineLib">Đóng</button>
    </div>
    ${errMsg ? `<div class="machine-lib-err">${escapeHtml(errMsg)}</div>` : ''}
    <div class="machine-lib-body">
      <table class="machine-lib-table">
        <thead>
          <tr>
            <th style="width:108px;">Mã gọi</th>
            <th>Tên hiển thị</th>
            <th style="width:205px;">Mã 3D Gốc (Cố định)</th>
            <th style="width:74px;">C.T (s)</th>
            <th style="width:94px;">Thao tác</th>
          </tr>
        </thead>
        <tbody>
          ${entries
            .map(
              (m) => `
              <tr data-mlib-row="${escapeHtml(m.assetId)}">
                <td><input class="machine-lib-inp alias-inp" data-mlib-alias="${escapeHtml(m.assetId)}" value="${escapeHtml(m.aliasCode)}" /></td>
                <td><input class="machine-lib-inp" data-mlib-name="${escapeHtml(m.assetId)}" value="${escapeHtml(m.displayName)}" /></td>
                <td><span class="machine-lib-assetid">${escapeHtml(m.assetId)}</span></td>
                <td><input class="machine-lib-inp ct-inp" type="number" min="0" step="0.5" data-mlib-ct="${escapeHtml(m.assetId)}" value="${Number(m.defaultCtSec)}" /></td>
                <td>
                  ${
                    m.builtIn
                      ? `<button type="button" class="glass-pill" data-mlib-reset="${escapeHtml(m.assetId)}" title="Khôi phục mã gốc ${escapeHtml(m.defaultCode)}">Mặc định</button>`
                      : `<button type="button" class="glass-pill danger-txt" data-mlib-del="${escapeHtml(m.assetId)}">Xóa</button>`
                  }
                </td>
              </tr>
            `
            )
            .join('')}
        </tbody>
      </table>
    </div>
    <div class="machine-lib-add-bar">
      <input id="mlibNewAlias" class="machine-lib-inp alias-inp" placeholder="Mã gọi..." />
      <input id="mlibNewName" class="machine-lib-inp" placeholder="Tên máy mới (VD: Lò sấy UV)..." />
      <select id="mlibNewCat" class="machine-lib-inp">${catOptions}</select>
      <input id="mlibNewLen" class="machine-lib-inp" type="number" min="400" step="100" value="1200" title="Chiều dài (mm)" />
      <input id="mlibNewCt" class="machine-lib-inp ct-inp" type="number" min="0" step="0.5" value="5" title="C.T (s)" />
      <button type="button" class="glass-pill pill-accent" id="btnAddCustomMachine">+ Thêm máy</button>
    </div>
  `;

  mount.querySelector('#btnCloseMachineLib')?.addEventListener('click', () => {
    document.getElementById('machineLibraryDialog')?.close();
  });

  const commitRow = (assetId) => {
    const aliasEl = mount.querySelector(`[data-mlib-alias="${CSS.escape(assetId)}"]`);
    const nameEl = mount.querySelector(`[data-mlib-name="${CSS.escape(assetId)}"]`);
    const ctEl = mount.querySelector(`[data-mlib-ct="${CSS.escape(assetId)}"]`);
    const res = updateMachineAlias(
      assetId,
      aliasEl?.value || '',
      { displayName: nameEl?.value, defaultCtSec: ctEl?.value },
      state.machineLib
    );
    if (!res.ok) {
      renderMachineLibraryDialog(res.error);
      return;
    }
    state.machineLib = res.entries;
    syncProjectMachineAliases();
    scheduleSave();
    renderAll();
    renderMachineLibraryDialog('');
    showToast(`Đã cập nhật mã máy: ${res.entry.aliasCode} → ${res.entry.assetId}`);
  };

  mount.querySelectorAll('[data-mlib-alias], [data-mlib-name], [data-mlib-ct]').forEach((inp) => {
    const assetId = inp.dataset.mlibAlias || inp.dataset.mlibName || inp.dataset.mlibCt;
    inp.onchange = () => commitRow(assetId);
  });

  mount.querySelectorAll('[data-mlib-reset]').forEach((btn) => {
    btn.onclick = () => {
      const res = resetMachineAlias(btn.dataset.mlibReset, state.machineLib);
      if (res.ok) {
        state.machineLib = res.entries;
        syncProjectMachineAliases();
        scheduleSave();
        renderAll();
        renderMachineLibraryDialog('');
        showToast(`Đã khôi phục mặc định: ${res.entry.defaultCode}`);
      }
    };
  });

  mount.querySelectorAll('[data-mlib-del]').forEach((btn) => {
    btn.onclick = () => {
      const res = deleteCustomMachine(btn.dataset.mlibDel, state.machineLib);
      if (res.ok) {
        state.machineLib = res.entries;
        renderMachineLibraryDialog('');
        showToast('Đã xóa máy tùy chỉnh khỏi thư viện');
      }
    };
  });

  mount.querySelector('#btnAddCustomMachine')?.addEventListener('click', () => {
    const aliasCode = mount.querySelector('#mlibNewAlias')?.value || '';
    const displayName = mount.querySelector('#mlibNewName')?.value || '';
    const category = mount.querySelector('#mlibNewCat')?.value || 'CUSTOM';
    const lengthMm = Number(mount.querySelector('#mlibNewLen')?.value) || 1200;
    const defaultCtSec = Number(mount.querySelector('#mlibNewCt')?.value) || 4;
    const res = upsertCustomMachine(
      { aliasCode, displayName, category, lengthMm, defaultCtSec },
      state.machineLib
    );
    if (!res.ok) {
      renderMachineLibraryDialog(res.error);
      return;
    }
    state.machineLib = res.entries;
    renderMachineLibraryDialog('');
    showToast(`Đã thêm máy mới: ${res.entry.aliasCode}`);
  });
}

function openMachineLibraryDialog() {
  const dlg = document.getElementById('machineLibraryDialog');
  if (!dlg) return;
  state.machineLib = loadMachineLibrary();
  renderMachineLibraryDialog('');
  if (!dlg.open) dlg.showModal();
}

function triggerSyncToLayout3D() {
  const { payload } = dispatchBridgeToLayout3D(state.project, state.machineLib);
  const opCount = payload.lineMeta.opStationCount;
  const mchCount = payload.lineMeta.machineNodeCount;
  showToast(`⇄ Đã gửi dữ liệu đồng bộ 3D (${opCount} công đoạn OP · ${mchCount} máy Inline · UPH ${payload.lineMeta.targetUph})`);
}

function handleIncomingLayoutFeedback(feedbackPayload) {
  if (!feedbackPayload || !Array.isArray(feedbackPayload.stations) || feedbackPayload.stations.length === 0) return;
  const lineName = feedbackPayload.lineCode || state.project?.meta?.modelName || 'Line';
  const ok = window.confirm(
    `Nhận dữ liệu mô phỏng thực tế từ FactoryCAD 3D (${lineName} · ${feedbackPayload.stations.length} trạm).\nCập nhật HC và C.T. về bảng MOI hiện tại?`
  );
  if (!ok) return;
  pushHistorySnapshot();
  const res = applyLayoutFeedbackToMoiProject(state.project, feedbackPayload);
  scheduleSave();
  renderAll();
  showToast(`✓ Đã cập nhật ${res.updatedCount} công đoạn từ mô phỏng 3D`);
}

function renderAll() {
  ensureValidSelection();
  syncUndoRedoButtons();
  syncLiveBalanceRateBadge();
  renderTopProcessFlow();
  renderLeftAssetPool();
  renderBottomPillBar();
  renderRightTray();
  renderDraftingStage();
}

// ================= GLOBAL EVENTS & SHORTCUTS =================
function wireGlobalEvents() {
  const settingsPop = document.getElementById('topSettingsPopover');
  const settingsBtn = document.getElementById('btnToggleSettingsPopover');
  const importTplBtn = document.getElementById('btnImportExcelTemplate');

  const openOrToggleSettings = (e, openForTemplate = false) => {
    e.stopPropagation();
    closeContextMenus();
    syncSettingsPopoverControls();
    if (openForTemplate) {
      settingsPop.hidden = !settingsPop.hidden && importTplBtn?.classList.contains('active');
    } else {
      settingsPop.hidden = !settingsPop.hidden;
    }
    settingsBtn.classList.toggle('active', !settingsPop.hidden && !openForTemplate);
    if (importTplBtn) importTplBtn.classList.toggle('active', !settingsPop.hidden && openForTemplate);
  };

  settingsBtn.onclick = (e) => openOrToggleSettings(e, false);
  if (importTplBtn) {
    importTplBtn.onclick = (e) => openOrToggleSettings(e, true);
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('#proDropdownPortal') && !e.target.closest('.pro-dd-trigger')) {
      closeProDropdown();
    }
    if (!e.target.closest('#machineQuickPicker') && !e.target.closest('#btnQuickAddMachine')) {
      closeMachineQuickPicker();
    }
    if (
      !settingsPop.hidden &&
      !e.target.closest('#topSettingsPopover') &&
      !e.target.closest('#btnToggleSettingsPopover') &&
      !e.target.closest('#btnImportExcelTemplate') &&
      !e.target.closest('[data-open-ppe]')
    ) {
      settingsPop.hidden = true;
      settingsBtn.classList.remove('active');
      if (importTplBtn) importTplBtn.classList.remove('active');
    }
    if (
      !e.target.closest('#photoContextMenu') &&
      !e.target.closest('#stationContextMenu') &&
      !e.target.closest('#proDropdownPortal')
    ) {
      closeContextMenus();
    }
  });

  // Global Keyboard Shortcuts: ESC, R (Rotate 90°), Delete/Backspace (selected mark), Ctrl+Z/Y, Ctrl+C/X/V
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === 'Escape') {
      const locPop = document.getElementById('sheetLocPopup');
      if (locPop && !locPop.hidden) {
        locPop.hidden = true;
        return;
      }
      if (!document.getElementById('proDropdownPortal').hidden) {
        closeProDropdown();
        return;
      }
      closeContextMenus();
      if (!settingsPop.hidden) {
        settingsPop.hidden = true;
        settingsBtn.classList.remove('active');
        if (importTplBtn) importTplBtn.classList.remove('active');
      }
      if (state.dragBox || state.cropDrag) {
        state.dragBox = null;
        state.cropDrag = null;
        renderDraftingStage();
      }
      if (state.sheetTool !== 'SELECT') {
        resetActiveDrawingTools(false);
        renderDraftingStage();
        return;
      }
      if (state.selectedAnnot) {
        state.selectedAnnot = null;
        renderDraftingStage();
      }
      if (state.selectionFocus === 'TEXTBOX') {
        state.selectionFocus = 'PHOTO';
        renderDraftingStage();
      }
      return;
    }

    if (isTyping || document.getElementById('libraryDialog').open) return;

    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
      if (k === 'z') {
        e.preventDefault();
        if (e.shiftKey) performGlobalRedo();
        else performGlobalUndo();
        return;
      }
      if (k === 'y') {
        e.preventDefault();
        performGlobalRedo();
        return;
      }
      if (k === 'c' || k === 'x') {
        const isCut = k === 'x';
        if (state.selectionFocus === 'STATION') {
          e.preventDefault();
          saveStationToClipboard(getActiveStation(), isCut);
        } else {
          const step = getActiveStep();
          const sub = getActiveSub(step);
          if (step && sub) {
            e.preventDefault();
            savePhotoToClipboard(step, sub, isCut);
          }
        }
      } else if (k === 'v') {
        if (state.clipboardVault.length === 0) return;
        e.preventDefault();
        if (state.selectionFocus === 'STATION') {
          const stClip = state.clipboardVault.find((c) => c.itemType === 'STATION') || state.clipboardVault[0];
          pasteClipboardItem(stClip);
        } else {
          const phClip = state.clipboardVault.find((c) => c.itemType === 'PHOTO') || state.clipboardVault[0];
          pasteClipboardItem(phClip);
        }
      }
      return;
    }

    // Press `R` (without modifiers) to rotate the currently selected photo +90° clockwise
    if (!e.altKey && (e.key === 'r' || e.key === 'R')) {
      const sub = getActiveSub();
      if (sub) {
        e.preventDefault();
        rotatePhoto90(sub);
      }
      return;
    }

    // Press `Delete` or `Backspace` when a single annotation mark is selected OR when a Floating TextBox is focused
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (state.selectedAnnot) {
        const sub = getActiveSub();
        if (
          sub &&
          state.selectedAnnot.subId === sub.subId &&
          Array.isArray(sub.annotations) &&
          sub.annotations[state.selectedAnnot.idx]
        ) {
          e.preventDefault();
          pushHistorySnapshot();
          const [removed] = sub.annotations.splice(state.selectedAnnot.idx, 1);
          resequenceSubMediaAnnotations(sub, removed);
          state.selectedAnnot = null;
          scheduleSave();
          renderAll();
          showToast('Đã xóa dấu đã chọn');
        }
        return;
      }

      if (state.selectionFocus === 'TEXTBOX') {
        const step = getActiveStep();
        if (step) {
          e.preventDefault();
          deleteStepTextBoxAction(step);
        }
        return;
      }
    }
  });

  // Top Flow Scroll & Add Station
  const flowTrack = document.getElementById('processFlowTrack');
  flowTrack.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        flowTrack.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );
  document.getElementById('btnScrollFlowLeft').onclick = () => flowTrack.scrollBy({ left: -180, behavior: 'smooth' });
  document.getElementById('btnScrollFlowRight').onclick = () => flowTrack.scrollBy({ left: 180, behavior: 'smooth' });

  document.getElementById('btnQuickAddStation').onclick = () => {
    pushHistorySnapshot();
    const code = generateNextStationCode();
    const st = createStation(code);
    state.project.stations.push(st);
    reindexProject(state.project);
    state.pendingSheetGlide = 'right';
    state.activeStationId = st.stationId;
    state.activeStepId = null;
    state.activeSubId = null;
    state.selectedAnnot = null;
    state.selectionFocus = 'STATION';
    scheduleSave();
    renderAll();
    setTimeout(() => flowTrack.scrollTo({ left: flowTrack.scrollWidth, behavior: 'smooth' }), 30);
  };

  // Inline Machine Quick Picker, Editable Machine Library & 3D Bridge Actions
  document.getElementById('btnQuickAddMachine')?.addEventListener('click', (e) => {
    e.stopPropagation();
    openMachineQuickPicker(e.currentTarget);
  });
  document.getElementById('btnOpenMachineLibrary')?.addEventListener('click', () => {
    closeMachineQuickPicker();
    openMachineLibraryDialog();
  });
  document.getElementById('btnSyncToLayout3D')?.addEventListener('click', () => {
    triggerSyncToLayout3D();
  });
  document.getElementById('btnExportMoiLink')?.addEventListener('click', () => {
    settingsPop.hidden = true;
    const payload = exportMoiLinkJsonFile(state.project, state.machineLib);
    showToast(`Đã xuất file .moilink.json (${payload.stations.length} nút)`);
  });

  const returnBtn = document.getElementById('btnReturnToLayout3D');
  if (returnBtn) {
    const isEmbedded = typeof window !== 'undefined' && window.parent && window.parent !== window;
    returnBtn.hidden = !isEmbedded;
    returnBtn.onclick = () => {
      try {
        window.parent.postMessage({ type: 'MOI_RETURN_TO_3D' }, '*');
      } catch {
        // Ignore if standalone
      }
    };
  }

  window.addEventListener('message', (ev) => {
    const msg = ev?.data;
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'LAYOUT_TO_MOI' && msg.payload) {
      handleIncomingLayoutFeedback(msg.payload);
    } else if (msg.type === 'MACHINE_LIB_SYNC' && Array.isArray(msg.entries)) {
      state.machineLib = loadMachineLibrary();
      syncProjectMachineAliases();
      renderAll();
    } else if (msg.type === 'FACTORY_THEME_SYNC' && (msg.theme === 'day' || msg.theme === 'night')) {
      applyTheme(msg.theme);
    }
  });

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const mLibCh = new BroadcastChannel(MACHINE_LIB_CHANNEL);
      mLibCh.onmessage = () => {
        state.machineLib = loadMachineLibrary();
        syncProjectMachineAliases();
        renderAll();
      };
      const bridgeCh = new BroadcastChannel(MOI_BRIDGE_CHANNEL);
      bridgeCh.onmessage = (ev) => {
        if (ev?.data?.type === 'LAYOUT_TO_MOI' && ev.data.payload) {
          handleIncomingLayoutFeedback(ev.data.payload);
        }
      };
    }
  } catch {
    // Ignore when unavailable
  }

  // Top-Right Utilities (Global Undo/Redo, Library, Theme, Settings)
  document.getElementById('btnGlobalUndo').onclick = () => performGlobalUndo();
  document.getElementById('btnGlobalRedo').onclick = () => performGlobalRedo();
  document.getElementById('btnResetPhotoCrop').onclick = () => resetPhotoCrop(getActiveSub());
  document.getElementById('btnOpenLibrary').onclick = (e) => openLibraryDialog(e.currentTarget, null);
  document.getElementById('btnEditThisInLib').onclick = (e) => {
    const sub = getActiveSub();
    openLibraryDialog(e.currentTarget, isEmptyActionLabel(sub) ? null : sub?.actionLabelId || null);
  };

  document.getElementById('btnQuickThemeToggle').onclick = () => {
    const next = getCurrentTheme() === 'day' ? 'night' : 'day';
    applyTheme(next);
  };
  document.getElementById('btnThemeDay').onclick = () => applyTheme('day');
  document.getElementById('btnThemeNight').onclick = () => applyTheme('night');

  // Company Excel Template (.xlsx) Offline Importer & Sheet Switcher
  const tplFileInput = document.getElementById('fileImportExcelTemplate');
  const tplDropzone = document.getElementById('excelTemplateDropzone');
  const tplReplaceBtn = document.getElementById('btnReplaceExcelTemplate');
  const tplClearBtn = document.getElementById('btnClearExcelTemplate');
  const tplSheetSel = document.getElementById('selExcelTemplateSheet');

  if (tplDropzone && tplFileInput) {
    tplDropzone.onclick = () => tplFileInput.click();
    tplDropzone.addEventListener('keydown', (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        tplFileInput.click();
      }
    });
    tplDropzone.addEventListener('dragover', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      tplDropzone.classList.add('drag-over');
    });
    tplDropzone.addEventListener('dragleave', () => tplDropzone.classList.remove('drag-over'));
    tplDropzone.addEventListener('drop', async (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      tplDropzone.classList.remove('drag-over');
      const f = [...(ev.dataTransfer?.files || [])].find((it) => /\.xlsx$/i.test(it.name));
      if (f) await importCompanyExcelTemplateFile(f);
      else showToast('Vui lòng kéo thả file Excel (.xlsx)');
    });
  }
  if (tplReplaceBtn && tplFileInput) {
    tplReplaceBtn.onclick = () => tplFileInput.click();
  }
  if (tplFileInput) {
    tplFileInput.onchange = async (ev) => {
      const f = ev.target.files?.[0];
      if (f) await importCompanyExcelTemplateFile(f);
      ev.target.value = '';
    };
  }
  if (tplSheetSel) {
    tplSheetSel.onchange = () => {
      const picked = state.excelTemplateSheets?.[tplSheetSel.value];
      if (!picked) return;
      pushHistorySnapshot();
      state.project.meta.excelTemplate = picked;
      persistExcelTemplateGlobally(picked, state.excelTemplateSheets);
      syncSettingsPopoverControls();
      scheduleSave();
      renderDraftingStage();
      showToast(`Đã chuyển khung mẫu sang Sheet "${picked.sourceSheetName}"`);
    };
  }
  if (tplClearBtn) {
    tplClearBtn.onclick = () => {
      pushHistorySnapshot();
      state.project.meta.excelTemplate = null;
      state.excelTemplateSheets = {};
      persistExcelTemplateGlobally(null, {});
      syncSettingsPopoverControls();
      scheduleSave();
      renderDraftingStage();
      showToast('Đã gỡ khung Excel mẫu, quay về chuẩn ISO B4 mặc định');
    };
  }

  document.getElementById('btnResetLangOrder').onclick = () => {
    pushHistorySnapshot();
    state.project.meta.langOrder = ['vi', 'en', 'zh'];
    scheduleSave();
    renderMeaneeLangBar();
    renderRightTray();
    renderDraftingStage();
  };

  const onPpeChange = () => {
    pushHistorySnapshot('META_PPE_EDIT');
    const m = state.project.meta;
    m.brandText = document.getElementById('cfgBrandText').value;
    m.version = document.getElementById('cfgVer').value || '1';
    m.complianceIcons = {
      esd: document.getElementById('chkEsd').checked,
      rohs: document.getElementById('chkRohs').checked
    };
    m.ppeIcons = {
      mask: document.getElementById('chkPpeMask').checked,
      wristStrap: document.getElementById('chkPpeWrist').checked,
      gloves: document.getElementById('chkPpeGloves').checked,
      goggles: document.getElementById('chkPpeGoggles').checked
    };
    scheduleSave();
    renderDraftingStage();
  };
  ['cfgBrandText', 'cfgVer', 'chkEsd', 'chkRohs', 'chkPpeMask', 'chkPpeWrist', 'chkPpeGloves', 'chkPpeGoggles'].forEach(
    (id) => {
      const el = document.getElementById(id);
      el.oninput = onPpeChange;
      el.onchange = onPpeChange;
    }
  );

  document.getElementById('btnUploadLogo').onclick = () => document.getElementById('fileUploadLogo').click();
  document.getElementById('fileUploadLogo').onchange = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    pushHistorySnapshot();
    const meta = await readFileAsImageMeta(f);
    state.project.meta.brandLogoDataUrl = meta.imageDataUrl;
    scheduleSave();
    renderDraftingStage();
    e.target.value = '';
  };
  document.getElementById('btnClearLogo').onclick = () => {
    pushHistorySnapshot();
    state.project.meta.brandLogoDataUrl = '';
    scheduleSave();
    renderDraftingStage();
  };

  document.getElementById('btnDemoProject').onclick = async () => {
    settingsPop.hidden = true;
    pushHistorySnapshot();
    const keepTpl = state.project?.meta?.excelTemplate || null;
    await saveGlobalLibraryFromProject(state.project);
    const demo = buildDemoPthLineProject();
    demo.meta.excelTemplate = keepTpl;
    await applyGlobalLibraryToProject(demo);
    state.project = demo;
    state.assetPool = [];
    seedAssetPoolFromProjectIfEmpty(demo);
    state.activeStationId = null;
    state.selectedAnnot = null;
    ensureValidSelection();
    syncExcelTemplateUi();
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnBlankProject').onclick = async () => {
    settingsPop.hidden = true;
    pushHistorySnapshot();
    const keepTpl = state.project?.meta?.excelTemplate || null;
    await saveGlobalLibraryFromProject(state.project);
    const st1 = createStation('A1');
    const blank = createProject({ stations: [st1] });
    blank.meta.excelTemplate = keepTpl;
    await applyGlobalLibraryToProject(blank);
    state.project = blank;
    state.activeStationId = st1.stationId;
    state.selectedAnnot = null;
    ensureValidSelection();
    syncExcelTemplateUi();
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnExportJson').onclick = () => {
    settingsPop.hidden = true;
    const exportBundle = {
      ...state.project,
      _assetPool: state.assetPool,
      _clipboardVault: state.clipboardVault
    };
    const blob = new Blob([JSON.stringify(exportBundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MOIStudio_${state.project.meta.modelName || 'Line'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  document.getElementById('btnImportJson').onclick = () => {
    settingsPop.hidden = true;
    document.getElementById('fileImportJson').click();
  };
  document.getElementById('fileImportJson').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed && Array.isArray(parsed.stations)) {
        if (Array.isArray(parsed._assetPool)) state.assetPool = parsed._assetPool;
        if (Array.isArray(parsed._clipboardVault)) state.clipboardVault = parsed._clipboardVault;
        delete parsed._assetPool;
        delete parsed._clipboardVault;
        await applyGlobalLibraryToProject(parsed);
        state.project = reindexProject(parsed);
        seedAssetPoolFromProjectIfEmpty(state.project);
        state.activeStationId = null;
        ensureValidSelection();
        scheduleSave();
        schedulePoolSave();
        renderAll();
      }
    } catch {
      alert('File JSON dự án không hợp lệ.');
    }
    e.target.value = '';
  };

  document.getElementById('btnPrintPdf').onclick = () => {
    settingsPop.hidden = true;
    window.print();
  };

  document.getElementById('btnExportLineBalance').onclick = async () => {
    const btn = document.getElementById('btnExportLineBalance');
    btn.disabled = true;
    try {
      const { metrics } = await exportLineBalanceToXlsx(state.project);
      showToast(
        `Đã xuất Line Balance (LOB ${metrics.lobPercent}% · UPH ${metrics.lineUph} · BN: ${metrics.bottleneckStationCode})`
      );
    } catch (err) {
      console.error('Line balance export failed:', err);
      showToast(`Lỗi xuất Line Balance: ${err.message || err}`);
    } finally {
      btn.disabled = false;
    }
  };

  document.getElementById('btnExportXlsx').onclick = async () => {
    const btn = document.getElementById('btnExportXlsx');
    btn.disabled = true;
    try {
      await exportProjectToXlsx(state.project);
      showToast('Đã xuất .XLSX khổ B4');
    } finally {
      btn.disabled = false;
    }
  };

  // Left Asset Pool Collapse, Upload & Filter
  document.getElementById('btnCollapseLeftTray').onclick = () => {
    hideHoverPreview();
    state.leftCollapsed = !state.leftCollapsed;
    renderLeftAssetPool();
    setTimeout(() => {
      state.zoomPct = computeFitZoomPct();
      document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;
      syncSheetScalerBoxes();
    }, 240);
  };

  const filePoolInp = document.getElementById('fileInputPool');
  const ingestFilesToPool = async (files, alsoPlaceInActiveStation = false) => {
    if (!files || files.length === 0) return;
    const addedAssets = [];
    for (const file of [...files]) {
      if (!file.type.startsWith('image/')) continue;
      const meta = await readFileAsImageMeta(file);
      const asset = {
        assetId: uid('pool'),
        fileName: meta.fileName,
        imageDataUrl: meta.imageDataUrl,
        naturalWidth: meta.naturalWidth,
        naturalHeight: meta.naturalHeight
      };
      state.assetPool.push(asset);
      addedAssets.push(asset);
    }
    if (addedAssets.length > 0) {
      if (alsoPlaceInActiveStation) {
        const station = getActiveStation();
        if (station) {
          pushHistorySnapshot();
          for (const asset of addedAssets) {
            addImageToStation(
              state.project,
              station.stationId,
              {
                imageDataUrl: asset.imageDataUrl,
                fileName: asset.fileName,
                naturalWidth: asset.naturalWidth,
                naturalHeight: asset.naturalHeight
              },
              { params: { _poolAssetId: asset.assetId } }
            );
          }
          const lastStp = station.steps[station.steps.length - 1];
          state.activeStepId = lastStp?.stepId || null;
          state.activeSubId = lastStp?.subItems?.[0]?.subId || null;
          scheduleSave();
        }
      }
      schedulePoolSave();
      renderAll();
    }
  };

  document.getElementById('assetPoolUploadIconBtn').onclick = () => filePoolInp.click();
  document.getElementById('btnCollapsedAddAsset').onclick = () => filePoolInp.click();
  filePoolInp.onchange = async (e) => {
    await ingestFilesToPool(e.target.files, false);
    e.target.value = '';
  };

  const leftTrayEl = document.getElementById('leftAssetTray');
  leftTrayEl.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      leftTrayEl.classList.add('drag-active');
    }
  });
  leftTrayEl.addEventListener('dragleave', () => leftTrayEl.classList.remove('drag-active'));
  leftTrayEl.addEventListener('drop', async (e) => {
    leftTrayEl.classList.remove('drag-active');
    if (e.dataTransfer?.files?.length) {
      e.preventDefault();
      e.stopPropagation();
      const filesArr = [...e.dataTransfer.files];
      const xlsxFile = filesArr.find((f) => /\.xlsx$/i.test(f.name || ''));
      if (xlsxFile) await importCompanyExcelTemplateFile(xlsxFile);
      const otherFiles = filesArr.filter((f) => !/\.xlsx$/i.test(f.name || ''));
      if (otherFiles.length > 0) await ingestFilesToPool(otherFiles, false);
    }
  });

  document.querySelectorAll('[data-pool-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.poolFilter = btn.dataset.poolFilter;
      renderLeftAssetPool();
    };
  });

  const directFileInp = document.getElementById('fileDirectStationPhoto');
  document.getElementById('btnBottomQuickAddPhoto').onclick = () => directFileInp.click();
  document.getElementById('btnEmptySelectUpload').onclick = () => directFileInp.click();
  directFileInp.onchange = async (e) => {
    await ingestFilesToPool(e.target.files, true);
    e.target.value = '';
  };

  // Center MOI Sheet & Bottom Pill Bar Drop Targets
  const draftingScroll = document.getElementById('draftingScroll');
  draftingScroll.addEventListener('dragover', (e) => {
    const p = state.dragPayload;
    if (p?.kind === 'POOL_ASSET' || p?.kind === 'CLIPBOARD_ITEM' || e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      draftingScroll.classList.add('drop-ready');
    }
  });
  draftingScroll.addEventListener('dragleave', (e) => {
    if (!draftingScroll.contains(e.relatedTarget)) draftingScroll.classList.remove('drop-ready');
  });
  draftingScroll.addEventListener('drop', async (e) => {
    draftingScroll.classList.remove('drop-ready');
    const p = state.dragPayload;
    state.dragPayload = null;

    if (p?.kind === 'POOL_ASSET') {
      e.preventDefault();
      const asset = state.assetPool.find((a) => a.assetId === p.assetId);
      placePoolAssetIntoStation(asset, null);
      return;
    }
    if (p?.kind === 'CLIPBOARD_ITEM') {
      e.preventDefault();
      const clip = state.clipboardVault.find((c) => c.clipId === p.clipId);
      pasteClipboardItem(clip, null);
      return;
    }
    if (e.dataTransfer?.files?.length) {
      e.preventDefault();
      const filesArr = [...e.dataTransfer.files];
      const xlsxFile = filesArr.find((f) => /\.xlsx$/i.test(f.name || ''));
      if (xlsxFile) {
        await importCompanyExcelTemplateFile(xlsxFile);
      }
      const otherFiles = filesArr.filter((f) => !/\.xlsx$/i.test(f.name || ''));
      if (otherFiles.length > 0) {
        await ingestFilesToPool(otherFiles, true);
      }
    }
  });

  const pillBarEl = document.querySelector('.bottom-pill-bar');
  pillBarEl.addEventListener('dragover', (e) => {
    const p = state.dragPayload;
    if (p?.kind === 'POOL_ASSET' || p?.kind === 'CLIPBOARD_ITEM') e.preventDefault();
  });
  pillBarEl.addEventListener('drop', (e) => {
    const p = state.dragPayload;
    if (!p) return;
    state.dragPayload = null;
    if (p.kind === 'POOL_ASSET') {
      e.preventDefault();
      const asset = state.assetPool.find((a) => a.assetId === p.assetId);
      placePoolAssetIntoStation(asset, null);
    } else if (p.kind === 'CLIPBOARD_ITEM') {
      e.preventDefault();
      const clip = state.clipboardVault.find((c) => c.clipId === p.clipId);
      pasteClipboardItem(clip, null);
    }
  });

  // Right Tray Collapse, 2-Tab Switcher & Drag-to-Clipboard
  document.getElementById('btnCollapseRightTray').onclick = () => {
    hideHoverPreview();
    state.rightCollapsed = !state.rightCollapsed;
    renderRightTray();
    setTimeout(() => {
      state.zoomPct = computeFitZoomPct();
      document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;
      syncSheetScalerBoxes();
    }, 240);
  };
  document.getElementById('btnCollapsedTools').onclick = () => {
    state.rightCollapsed = false;
    state.rightTab = 'TOOLS';
    renderRightTray();
  };
  document.getElementById('btnCollapsedClipboard').onclick = () => {
    state.rightCollapsed = false;
    state.rightTab = 'CLIPBOARD';
    renderRightTray();
  };

  document.querySelectorAll('[data-right-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.rightTab = btn.dataset.rightTab;
      renderRightTray();
    };
  });

  const handleDropIntoClipboard = (e) => {
    const p = state.dragPayload;
    if (!p || (p.kind !== 'STATION_PILL' && p.kind !== 'TOP_STATION')) return;
    e.preventDefault();
    e.stopPropagation();
    state.dragPayload = null;
    document.getElementById('tabBtnClipboard').classList.remove('drag-over-tab');
    document.getElementById('clipboardDropTarget').classList.remove('drag-active');

    if (p.kind === 'TOP_STATION') {
      const st = state.project.stations.find((s) => s.stationId === p.stationId);
      state.rightTab = 'CLIPBOARD';
      saveStationToClipboard(st, false);
      return;
    }

    const st = state.project.stations.find((s) => s.stationId === p.stationId);
    const stp = st?.steps.find((s) => s.stepId === p.stepId);
    const sub = stp?.subItems.find((m) => m.subId === p.subId);
    if (stp && sub) {
      state.rightTab = 'CLIPBOARD';
      savePhotoToClipboard(stp, sub, false);
    }
  };

  const clipTabBtn = document.getElementById('tabBtnClipboard');
  clipTabBtn.addEventListener('dragover', (e) => {
    const p = state.dragPayload;
    if (p?.kind === 'STATION_PILL' || p?.kind === 'TOP_STATION') {
      e.preventDefault();
      clipTabBtn.classList.add('drag-over-tab');
    }
  });
  clipTabBtn.addEventListener('dragleave', () => clipTabBtn.classList.remove('drag-over-tab'));
  clipTabBtn.addEventListener('drop', handleDropIntoClipboard);

  const clipPane = document.getElementById('rightPaneClipboard');
  clipPane.addEventListener('dragover', (e) => {
    const p = state.dragPayload;
    if (p?.kind === 'STATION_PILL' || p?.kind === 'TOP_STATION') {
      e.preventDefault();
      document.getElementById('clipboardDropTarget').classList.add('drag-active');
    }
  });
  clipPane.addEventListener('dragleave', () => {
    document.getElementById('clipboardDropTarget').classList.remove('drag-active');
  });
  clipPane.addEventListener('drop', handleDropIntoClipboard);

  document.getElementById('btnSavePhotoToClipboard').onclick = () => {
    const step = getActiveStep();
    const sub = getActiveSub(step);
    if (step && sub) savePhotoToClipboard(step, sub, false);
  };

  document.getElementById('btnClearClipboard').onclick = () => {
    state.clipboardVault = [];
    schedulePoolSave();
    renderRightTray();
  };

  // Right Tab 1: Undo/Clear, Params, Manual Text & Manual Structure (Last)
  document.getElementById('btnUndoAnnot').onclick = () => {
    const sub = getActiveSub();
    if (!sub || !Array.isArray(sub.annotations) || sub.annotations.length === 0) {
      performGlobalUndo();
      return;
    }
    pushHistorySnapshot();
    const removed = sub.annotations.pop();
    resequenceSubMediaAnnotations(sub, removed);
    state.selectedAnnot = null;
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnClearAnnot').onclick = () => {
    const sub = getActiveSub();
    if (!sub || !sub.annotations?.length) return;
    pushHistorySnapshot();
    sub.annotations = [];
    state.selectedAnnot = null;
    scheduleSave();
    renderAll();
  };

  const onParamEdit = (ev) => {
    const step = getActiveStep();
    const sub = getActiveSub(step);
    if (!step || !sub) return;

    pushHistorySnapshot(`PARAM_${sub.subId}_${ev?.target?.id || 'inp'}`);
    sub.params.locations = document
      .getElementById('paramLocations')
      .value.split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    sub.params.qty = Math.max(1, Number(document.getElementById('paramQty').value) || 1);
    sub.params.partCode = document.getElementById('paramPartCode').value.trim();
    sub.params.partName = document.getElementById('paramPartName').value.trim();
    sub.params.toolName = document.getElementById('paramToolName').value.trim();
    sub.params.toolSpec = document.getElementById('paramToolSpec').value.trim();

    const ctRaw = document.getElementById('paramStepCt').value.trim();
    step.ctManualSec = ctRaw === '' ? null : Math.max(0, Number(ctRaw) || 0);

    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };

  ['paramLocations', 'paramQty', 'paramStepCt', 'paramPartCode', 'paramPartName', 'paramToolName', 'paramToolSpec'].forEach(
    (id) => {
      const el = document.getElementById(id);
      el.oninput = onParamEdit;
      el.onchange = onParamEdit;
    }
  );

  document.getElementById('btnToggleManualText').onclick = () => {
    state.manualDrawerOpen = !state.manualDrawerOpen;
    renderRightTray();
  };

  const onManualTextChange = (ev) => {
    const step = getActiveStep();
    if (!step) return;
    pushHistorySnapshot(`MANTXT_${step.stepId}_${ev?.target?.id || 'ta'}`);
    step.manualTextOverride = {
      vi: document.getElementById('manualVi').value,
      zh: document.getElementById('manualZh').value,
      en: document.getElementById('manualEn').value
    };
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };
  ['manualVi', 'manualZh', 'manualEn'].forEach((id) => {
    document.getElementById(id).oninput = onManualTextChange;
  });

  document.getElementById('btnResetAutoText').onclick = () => {
    const step = getActiveStep();
    if (!step) return;
    pushHistorySnapshot();
    step.manualTextOverride = null;
    state.manualDrawerOpen = false;
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };

  document.getElementById('btnDeleteStepTextBox').onclick = () => {
    const step = getActiveStep();
    if (step) deleteStepTextBoxAction(step);
  };

  document.getElementById('btnManualMergePrev').onclick = () => {
    const station = getActiveStation();
    const step = getActiveStep(station);
    if (!station || !step) return;
    pushHistorySnapshot();
    if (mergeStepIntoPrevious(state.project, station.stationId, step.stepId)) {
      ensureValidSelection();
      scheduleSave();
      renderAll();
    }
  };
  document.getElementById('btnManualSplitOut').onclick = () => {
    const station = getActiveStation();
    const step = getActiveStep(station);
    const sub = getActiveSub(step);
    if (!station || !step || !sub) return;
    pushHistorySnapshot();
    if (splitSubMediaToNewStep(state.project, station.stationId, step.stepId, sub.subId)) {
      ensureValidSelection();
      scheduleSave();
      renderAll();
    }
  };

  // Station Footer & Zoom Controls
  document.getElementById('editStHc').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    pushHistorySnapshot();
    station.hc = Math.max(1, Number(e.target.value) || 1);
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStCtManual').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    pushHistorySnapshot();
    const raw = e.target.value.trim();
    station.ctManualSec = raw === '' ? null : Math.max(0, Number(raw) || 0);
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnMoveStLeft').onclick = () => {
    const station = getActiveStation();
    if (!station) return;
    const idx = state.project.stations.findIndex((s) => s.stationId === station.stationId);
    if (idx > 0) {
      pushHistorySnapshot();
      const [s] = state.project.stations.splice(idx, 1);
      state.project.stations.splice(idx - 1, 0, s);
      reindexProject(state.project);
      scheduleSave();
      renderAll();
    }
  };
  document.getElementById('btnMoveStRight').onclick = () => {
    const station = getActiveStation();
    if (!station) return;
    const idx = state.project.stations.findIndex((s) => s.stationId === station.stationId);
    if (idx >= 0 && idx < state.project.stations.length - 1) {
      pushHistorySnapshot();
      const [s] = state.project.stations.splice(idx, 1);
      state.project.stations.splice(idx + 1, 0, s);
      reindexProject(state.project);
      scheduleSave();
      renderAll();
    }
  };
  document.getElementById('btnDeleteStation').onclick = () => {
    const station = getActiveStation();
    if (station) deleteStationById(station.stationId);
  };

  const applyZoom = (nextPct) => {
    state.zoomPct = Math.max(46, Math.min(138, Math.round(nextPct)));
    document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;
    syncSheetScalerBoxes();
  };
  document.getElementById('btnZoomOut').onclick = () => applyZoom(state.zoomPct - 8);
  document.getElementById('btnZoomIn').onclick = () => applyZoom(state.zoomPct + 8);
  document.getElementById('btnZoomFit').onclick = () => applyZoom(computeFitZoomPct());

  draftingScroll.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        applyZoom(state.zoomPct + (e.deltaY < 0 ? 6 : -6));
      }
    },
    { passive: false }
  );

  window.addEventListener('resize', () => {
    syncSheetScalerBoxes();
    renderLeftAssetPool();
  });
}

// ================= BOOTSTRAP =================
async function boot() {
  state.zoomPct = computeFitZoomPct();
  initStaticControls();
  wireGlobalEvents();

  await hydratePoolsFromIdb();

  let hadSavedExcelTpl = false;
  try {
    const saved = await loadActiveProject();
    hadSavedExcelTpl = Boolean(saved?.meta?.excelTemplate);
    state.project = saved ? reindexProject(saved) : buildDemoPthLineProject();
  } catch {
    state.project = buildDemoPthLineProject();
  }

  seedAssetPoolFromProjectIfEmpty(state.project);
  state.project.meta.langOrder = resolveActiveLangOrder(state.project.meta);
  const globalTplBundle = loadGlobalExcelTemplateIfAny();
  if (globalTplBundle?.activeProfile) {
    state.excelTemplateSheets = globalTplBundle.profilesBySheet || {};
    if (!hadSavedExcelTpl) {
      state.project.meta.excelTemplate = globalTplBundle.activeProfile;
    }
  }
  syncExcelTemplateUi();
  syncDynamicPrintCss();
  ensureValidSelection();
  renderAll();
}

boot();
