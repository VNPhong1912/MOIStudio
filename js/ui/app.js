/**
 * app.js
 * MOIStudio 5-Zone Spatial Studio Controller (Layout 5 Approved Architecture)
 * 100% Core Logic & OpenXML ISO B4 (A1:S55, 250x353mm) Export Preserved Untouched.
 *
 * 5 Spatial Zones:
 * 1. Top-Center Process Flow (A1..An, drag reorder, double-click rename, Ctrl+C/X/V, right-click menu)
 *    + Top-Right Compact Utilities (Thư viện, Day/Night, Cài đặt, Xuất .xlsx)
 * 2. Left Collapsible Global Input Asset Pool (shared across all stations, hover large preview,
 *    drag-and-drop onto MOI sheet / pill bar with strict First-Dragged-First-Placed ordering)
 * 3. Center Expansive ISO B4 MOI Sheet (Direct inline cell editing, canvas WYSIWYG annotation)
 * 4. Bottom Rounded-Pill Sequence Track (Conjoined capsules: drag reorder, drag+hold merge, press+hold split)
 * 5. Right Collapsible 2-Tab Dock:
 *    - Tab 1 (Công cụ): Main photo inspector activated on Left-Click
 *    - Tab 2 (Clipboard): Edited photo & station vault via Drag & Drop or Ctrl+C / Ctrl+X / Ctrl+V
 *    + Zero-Scroll Priority-Ordered Right-Click Context Menu directly on Photos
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
  isOkNgRole,
  createProject,
  createStation,
  createStep,
  reindexStation,
  reindexProject,
  addImageToStation,
  mergeStepIntoPrevious,
  splitSubMediaToNewStep,
  applyActionLabelToSubMedia
} from '../core/schema.js';

import { compileStepContent } from '../core/clauseCompiler.js';
import { computeStepCtSec, computeStationMetrics } from '../core/lineBalance.js';
import { solveStationPages } from '../core/layoutSolver.js';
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
  drawHeaderLeftBrandAndCompliance,
  drawHeaderRightPpeIcons
} from '../export/imageBaker.js';
import { exportProjectToXlsx } from '../export/xlsxExporter.js';
import { LibraryWindowController, LIB_SYNC_CHANNEL } from './libraryWindow.js';

const THEME_STORAGE_KEY = 'moi_studio_theme';
const IDB_POOL_KEY = 'global_asset_pool_v1';
const IDB_CLIP_KEY = 'global_clipboard_vault_v1';

const FAMILY_SHORT_TABS = [
  { id: 'INPUT', short: 'IN' },
  { id: 'HI_DIP', short: 'DIP' },
  { id: 'WAVE', short: 'WAVE' },
  { id: 'VI_TU', short: 'VI' },
  { id: 'ASSEMBLY', short: 'ASSY' },
  { id: 'TEST', short: 'TEST' },
  { id: 'PACKING', short: 'PACK' }
];

const state = {
  project: null,
  assetPool: [], // [{ assetId, fileName, imageDataUrl, naturalWidth, naturalHeight }]
  clipboardVault: [], // [{ clipId, itemType: 'PHOTO'|'STATION', title, subtitle, thumbUrl, payload }]
  poolFilter: 'ALL', // 'ALL' | 'UNUSED'
  leftCollapsed: false,
  rightCollapsed: false,
  rightTab: 'TOOLS', // 'TOOLS' | 'CLIPBOARD'
  manualDrawerOpen: false,

  activeStationId: null,
  activeStepId: null,
  activeSubId: null,
  selectionFocus: 'PHOTO', // 'PHOTO' | 'STATION'

  sheetTool: 'SELECT', // 'SELECT' | 'REGION_BOX' | 'SEQ_PIN' | 'LOUPE'
  renamingStationId: null,
  pendingSheetGlide: null,
  zoomPct: 86,

  ctxPhotoTarget: null, // { stepId, subId, familyTab }
  ctxStationId: null,

  dragPayload: null, // { kind: 'POOL_ASSET'|'CLIPBOARD_ITEM'|'STATION_PILL'|'TOP_STATION', ... }
  mergeHoverStepId: null,
  mergeArmedStepId: null,

  lastModalOpener: null,
  imageCache: new Map(),
  dragBox: null
};

let libController = null;
let saveTimer = null;
let poolSaveTimer = null;
let toastTimer = null;
let mergeDwellTimer = null;
let splitHoldTimer = null;

// ================= BASIC UTILITIES & PERSISTENCE =================
function showToast(msg) {
  const el = document.getElementById('studioToast');
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, 2200);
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
      if (url) {
        loadedPool.push({ ...m, imageDataUrl: url });
      }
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
  if (state.assetPool.length > 0) {
    schedulePoolSave();
  }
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
  const leftW = state.leftCollapsed ? 44 : 184;
  const rightW = state.rightCollapsed ? 44 : 266;
  const availW = Math.max(420, window.innerWidth - leftW - rightW - 72);
  const availH = Math.max(320, window.innerHeight - 132);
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
  const stations = state.project?.stations || [];
  const existing = new Set(stations.map((s) => String(s.stationCode || '').toUpperCase()));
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

// ================= DEEP CLONE & ARBITRARY STEP MERGE HELPERS =================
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
    state.selectionFocus = 'PHOTO';
    scheduleSave();
    renderAll();
    showToast(
      targetStepId
        ? `Đã gộp ảnh vào Step ${res.step.stepNo} (${res.sub.badge})`
        : `Đã xếp ảnh vào ${station.stationCode} -> ${res.sub.badge}`
    );
  }
  return res;
}

// ================= CLIPBOARD VAULT (CTRL+C / CTRL+X / CTRL+V & DRAG-DROP) =================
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
    subtitle: `${ctVal}s · ${isOkNgRole(sub.role) ? sub.badge : 'Ảnh đã sửa'}${annCount ? ` · ${annCount} dấu` : ''}`,
    thumbUrl: sub.imageDataUrl || '',
    payload: {
      sub: deepCloneSubMedia(sub),
      stepCtManualSec: step.subItems.length === 1 ? step.ctManualSec : null,
      manualTextOverride: step.subItems.length === 1 && step.manualTextOverride ? structuredClone(step.manualTextOverride) : null
    }
  };

  state.clipboardVault.unshift(item);
  if (state.clipboardVault.length > 24) state.clipboardVault.length = 24;

  if (isCut) {
    step.subItems = step.subItems.filter((m) => m.subId !== sub.subId);
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
  }

  schedulePoolSave();
  renderAll();
  showToast(isCut ? 'Đã Cắt (Ctrl+X) ảnh đã sửa vào Clipboard' : 'Đã lưu ảnh đã sửa vào Clipboard');
}

function saveStationToClipboard(station, isCut = false) {
  if (!station) return;
  const metrics = computeStationMetrics(station, state.project);
  const item = {
    clipId: uid('clip'),
    itemType: 'STATION',
    title: `Trạm ${station.stationCode}`,
    subtitle: `${station.steps.length} Step · ${station.hc || 1}OP · ${metrics.effectiveCtSec}s`,
    thumbUrl: station.steps[0]?.subItems?.[0]?.imageDataUrl || '',
    payload: deepCloneStation(station)
  };

  state.clipboardVault.unshift(item);
  if (state.clipboardVault.length > 24) state.clipboardVault.length = 24;

  if (isCut && state.project.stations.length > 1) {
    state.project.stations = state.project.stations.filter((s) => s.stationId !== station.stationId);
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
  }

  schedulePoolSave();
  renderAll();
  showToast(
    isCut
      ? `Đã Cắt (Ctrl+X) công đoạn ${station.stationCode} vào Clipboard`
      : `Đã sao chép công đoạn ${station.stationCode} vào Clipboard`
  );
}

function pasteClipboardItem(clipItem, targetStepId = null) {
  if (!clipItem) return;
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
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast(`Đã dán công đoạn ${newSt.stationCode} đầy đủ thuộc tính`);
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
      state.selectionFocus = 'PHOTO';
      scheduleSave();
      renderAll();
      showToast(`Đã dán gộp ảnh vào Step ${dstStep.stepNo} (${clonedSub.badge})`);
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
  state.selectionFocus = 'PHOTO';
  scheduleSave();
  renderAll();
  showToast(`Đã dán ảnh đã sửa vào ${station.stationCode} -> ${clonedSub.badge}`);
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

// ================= CONTAIN-FIT GEOMETRY FOR DIRECT CANVAS ANNOTATION =================
function computeCanvasContainRect(canvas, img) {
  const rw = canvas.width;
  const rh = canvas.height;
  if (!img || !img.naturalWidth || !img.naturalHeight) {
    return { drawX: 0, drawY: 0, drawW: rw, drawH: rh };
  }
  const imgAspect = img.naturalWidth / img.naturalHeight;
  const boxAspect = rw / rh;
  let drawW = rw;
  let drawH = rh;
  let drawX = 0;
  let drawY = 0;
  if (imgAspect > boxAspect) {
    drawW = rw;
    drawH = rw / imgAspect;
    drawY = (rh - drawH) / 2;
  } else {
    drawH = rh;
    drawW = rh * imgAspect;
    drawX = (rw - drawW) / 2;
  }
  return { drawX, drawY, drawW, drawH };
}

function pointerEventToCanvasUv(ev, canvas, img) {
  const rect = canvas.getBoundingClientRect();
  const px = (ev.clientX - rect.left) * (canvas.width / rect.width);
  const py = (ev.clientY - rect.top) * (canvas.height / rect.height);
  const { drawX, drawY, drawW, drawH } = computeCanvasContainRect(canvas, img);
  const u = Math.min(1, Math.max(0, (px - drawX) / drawW));
  const v = Math.min(1, Math.max(0, (py - drawY) / drawH));
  return { u, v };
}

function openFloatingLocationPopup(boxAnn, sub, screenX, screenY, onCommitted) {
  const popup = document.getElementById('sheetLocPopup');
  const inp = document.getElementById('sheetLocInput');
  const btnApply = document.getElementById('btnApplySheetLoc');
  const btnSkip = document.getElementById('btnSkipSheetLoc');

  const clampedX = Math.max(12, Math.min(window.innerWidth - 244, screenX - 30));
  const clampedY = Math.max(58, Math.min(window.innerHeight - 135, screenY + 12));
  popup.style.left = `${clampedX}px`;
  popup.style.top = `${clampedY}px`;
  popup.hidden = false;
  inp.value = '';
  setTimeout(() => inp.focus(), 15);

  const commit = (val) => {
    const clean = String(val || '').trim();
    if (clean) {
      boxAnn.label = clean;
      const curLocs = Array.isArray(sub.params.locations)
        ? [...sub.params.locations]
        : String(sub.params.locations || '')
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter(Boolean);
      if (!curLocs.includes(clean)) curLocs.push(clean);
      sub.params.locations = curLocs;
      if (curLocs.length > (Number(sub.params.qty) || 1)) {
        sub.params.qty = curLocs.length;
      }
    }
    popup.hidden = true;
    onCommitted?.();
  };

  inp.onkeydown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commit(inp.value);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      commit('');
    }
  };
  btnApply.onclick = () => commit(inp.value);
  btnSkip.onclick = () => commit('');
}

// ================= ZERO-SCROLL PRIORITY-ORDERED RIGHT-CLICK PHOTO CONTEXT MENU =================
function closeContextMenus() {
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

  const activeLbl = findActionLabelById(sub.actionLabelId, state.project);
  state.ctxPhotoTarget = {
    stepId: step.stepId,
    subId: sub.subId,
    familyTab: activeLbl?.family || station.family || 'ASSEMBLY'
  };

  renderPhotoContextMenuContent();

  const menu = document.getElementById('photoContextMenu');
  menu.hidden = false;

  // Measure and clamp strictly inside viewport so user NEVER has to scroll!
  const mw = menu.offsetWidth || 332;
  const mh = menu.offsetHeight || 310;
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
  const canMergePrev = !canSplit && stepIdx > 0;

  const famTab = target.familyTab || station.family || 'ASSEMBLY';
  const { primary } = getActionLabelsForFamily(famTab, state.project);
  const visibleLabels = primary.slice(0, 6); // Max 6 in 2x3 grid -> zero vertical overflow!

  const locsStr = Array.isArray(sub.params.locations)
    ? sub.params.locations.join(', ')
    : String(sub.params.locations || '');
  const effCt = computeStepCtSec(step, state.project);

  menu.innerHTML = `
    <div class="ctx-hdr">
      <span>Ảnh ${escapeHtml(sub.badge)} · Step ${step.stepNo}</span>
      <div class="inline-row">
        <button type="button" class="micro-link-btn" id="ctxJumpLib">Thư viện ↗</button>
        <button type="button" class="micro-link-btn" id="ctxCloseBtn">✕</button>
      </div>
    </div>

    <!-- PRIORITY 1A: Direct Photo Markup Tools -->
    <div class="ctx-grid-4">
      <button type="button" class="ctx-btn ${state.sheetTool === 'REGION_BOX' ? 'active' : ''}" data-ctx-tool="REGION_BOX">Khoanh</button>
      <button type="button" class="ctx-btn ${state.sheetTool === 'SEQ_PIN' ? 'active' : ''}" data-ctx-tool="SEQ_PIN">Số ①②</button>
      <button type="button" class="ctx-btn ${state.sheetTool === 'LOUPE' ? 'active' : ''}" data-ctx-tool="LOUPE">Kính lúp</button>
      <button type="button" class="ctx-btn" id="ctxUndoMark">↶ Xóa dấu</button>
    </div>

    <!-- PRIORITY 1B: Photo Role (STEP / P.X.Y / OK / NG) -->
    <div class="ctx-grid-4">
      <button type="button" class="ctx-btn ${sub.role === 'PRIMARY_ACTION' ? 'active' : ''}" data-ctx-role="PRIMARY_ACTION">Chính</button>
      <button type="button" class="ctx-btn ${sub.role === 'CHAINED_ACTION' ? 'active' : ''}" data-ctx-role="CHAINED_ACTION">P.X.Y</button>
      <button type="button" class="ctx-btn ${sub.role === 'OK_SAMPLE' ? 'ok-active' : ''}" data-ctx-role="OK_SAMPLE">Mẫu OK</button>
      <button type="button" class="ctx-btn ${sub.role === 'NG_SAMPLE' ? 'ng-active' : ''}" data-ctx-role="NG_SAMPLE">Mẫu NG</button>
    </div>

    <!-- PRIORITY 2: Fast Zero-Scroll Action Label Picker (7 Family Micro-Tabs + 2-Col Grid) -->
    <div class="ctx-fam-tabs">
      ${FAMILY_SHORT_TABS.map(
        (f) =>
          `<button type="button" class="ctx-fam-tab ${f.id === famTab ? 'active' : ''}" data-ctx-fam="${f.id}">${f.short}</button>`
      ).join('')}
    </div>
    <div class="ctx-label-grid">
      ${visibleLabels
        .map(
          (a) =>
            `<button type="button" class="ctx-btn ${a.id === sub.actionLabelId ? 'active' : ''}" data-ctx-lbl="${a.id}" title="${escapeHtml(a.shortName.vi)}">${escapeHtml(a.shortName.vi)}</button>`
        )
        .join('')}
    </div>

    <!-- PRIORITY 3: Quick Inline Location, C.T Stepper & BOM P/N -->
    <div class="ctx-inline-inputs">
      <input id="ctxLocInp" class="ctx-mini-inp" type="text" placeholder="Vị trí (CN1...)" value="${escapeHtml(locsStr)}" title="Vị trí linh kiện / thao tác" />
      <div class="ctx-ct-stepper" title="Cycle Time (giây)">
        <button type="button" id="ctxCtMinus">−</button>
        <span id="ctxCtVal">${effCt}s</span>
        <button type="button" id="ctxCtPlus">+</button>
      </div>
      <input id="ctxPnInp" class="ctx-mini-inp" type="text" placeholder="Mã P/N..." value="${escapeHtml(sub.params.partCode || '')}" title="Mã liệu BOM P/N" />
    </div>

    <!-- PRIORITY 4: Merge/Split, Clipboard Copy/Cut/Paste & Delete -->
    <div class="ctx-footer-bar">
      <button type="button" class="ctx-btn" id="ctxMergeOrSplit" ${!canSplit && !canMergePrev ? 'disabled style="opacity:0.4;"' : ''}>
        ${canSplit ? '↱ Tách' : '↳ Gộp'}
      </button>
      <button type="button" class="ctx-btn" id="ctxCopyBtn" title="Ctrl+C">Copy</button>
      <button type="button" class="ctx-btn" id="ctxCutBtn" title="Ctrl+X">Cut</button>
      <button type="button" class="ctx-btn" id="ctxPasteBtn" ${state.clipboardVault.length === 0 ? 'disabled style="opacity:0.4;"' : ''} title="Ctrl+V">Dán</button>
      <button type="button" class="ctx-btn danger-txt" id="ctxDelBtn">Xóa</button>
    </div>
  `;

  menu.querySelector('#ctxCloseBtn').onclick = () => closeContextMenus();
  menu.querySelector('#ctxJumpLib').onclick = (e) => {
    closeContextMenus();
    openLibraryDialog(e.currentTarget, sub.actionLabelId);
  };

  menu.querySelectorAll('[data-ctx-tool]').forEach((btn) => {
    btn.onclick = () => {
      setSheetTool(btn.dataset.ctxTool);
      closeContextMenus();
      showToast('Chạm hoặc kéo trực tiếp trên ảnh tờ MOI');
    };
  });

  menu.querySelector('#ctxUndoMark').onclick = () => {
    if (Array.isArray(sub.annotations) && sub.annotations.length > 0) {
      sub.annotations.pop();
      scheduleSave();
      renderAll();
    }
    closeContextMenus();
  };

  menu.querySelectorAll('[data-ctx-role]').forEach((btn) => {
    btn.onclick = () => {
      sub.role = btn.dataset.ctxRole;
      reindexProject(state.project);
      step.manualTextOverride = null;
      scheduleSave();
      closeContextMenus();
      renderAll();
    };
  });

  menu.querySelectorAll('[data-ctx-fam]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      state.ctxPhotoTarget.familyTab = btn.dataset.ctxFam;
      renderPhotoContextMenuContent();
    };
  });

  menu.querySelectorAll('[data-ctx-lbl]').forEach((btn) => {
    btn.onclick = () => {
      applyActionLabelToSubMedia(state.project, sub, btn.dataset.ctxLbl);
      step.manualTextOverride = null;
      scheduleSave();
      closeContextMenus();
      renderAll();
    };
  });

  const locInp = menu.querySelector('#ctxLocInp');
  locInp.oninput = () => {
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
    sub.params.partCode = pnInp.value.trim();
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };
  pnInp.onkeydown = (e) => {
    if (e.key === 'Enter') closeContextMenus();
  };

  const adjustStepCt = (delta) => {
    const cur = computeStepCtSec(step, state.project) || 6;
    step.ctManualSec = Number(Math.max(0.5, cur + delta).toFixed(1));
    menu.querySelector('#ctxCtVal').textContent = `${step.ctManualSec}s`;
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };
  menu.querySelector('#ctxCtMinus').onclick = () => adjustStepCt(-0.5);
  menu.querySelector('#ctxCtPlus').onclick = () => adjustStepCt(0.5);

  menu.querySelector('#ctxMergeOrSplit').onclick = () => {
    if (canSplit) {
      splitSubMediaToNewStep(state.project, station.stationId, step.stepId, sub.subId);
      showToast('Đã tách thành viên ảnh độc lập');
    } else if (canMergePrev) {
      mergeStepIntoPrevious(state.project, station.stationId, step.stepId);
      showToast('Đã gộp lên Step trước thành P.X.Y');
    }
    ensureValidSelection();
    scheduleSave();
    closeContextMenus();
    renderAll();
  };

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
    step.subItems = step.subItems.filter((m) => m.subId !== sub.subId);
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
    closeContextMenus();
    renderAll();
  };
}

function openStationContextMenu(clientX, clientY, station) {
  closeContextMenus();
  state.ctxStationId = station.stationId;
  const menu = document.getElementById('stationContextMenu');
  const hasClipSt = state.clipboardVault.some((c) => c.itemType === 'STATION');

  menu.innerHTML = `
    <button type="button" class="st-ctx-item" id="stCtxRename"><span>Đổi mã trạm</span><span>✎</span></button>
    <button type="button" class="st-ctx-item" id="stCtxCopy"><span>Sao chép trạm</span><span>Ctrl+C</span></button>
    <button type="button" class="st-ctx-item" id="stCtxCut"><span>Cắt trạm</span><span>Ctrl+X</span></button>
    <button type="button" class="st-ctx-item" id="stCtxPaste" ${!hasClipSt ? 'disabled style="opacity:0.4;"' : ''}><span>Dán trạm sau ô này</span><span>Ctrl+V</span></button>
    <button type="button" class="st-ctx-item danger-txt" id="stCtxDelete"><span>Xóa trạm ${escapeHtml(station.stationCode)}</span><span>✕</span></button>
  `;
  menu.hidden = false;
  menu.style.left = `${Math.max(10, Math.min(window.innerWidth - 208, clientX))}px`;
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
  if (state.project.stations.length <= 1) {
    state.project.stations[0].steps = [];
  } else {
    state.project.stations = state.project.stations.filter((s) => s.stationId !== stationId);
  }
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

      return `
        ${connector}
        <button type="button" role="tab" aria-selected="${isAct}" draggable="true"
                class="flow-station-pill ${isAct ? 'active' : ''}"
                data-flow-st="${st.stationId}"
                title="Chạm để mở · Kéo đổi chỗ · Nháy đúp đổi mã · Chuột phải hoặc Ctrl+C/X/V sao chép trạm">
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
        target.stationCode = nextCode;
        target.family = detectStationFamily(nextCode);
        target.stationTitle = buildDefaultStationTitle(nextCode, target.family);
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

    // Drag & Reorder Stations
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
      state.project.meta.langOrder = toggleLanguageInOrder(state.project.meta.langOrder, btn.dataset.toggleLang);
      scheduleSave();
      renderMeaneeLangBar();
      renderRightTray();
      renderDraftingStage();
    };
  });
}

function syncSettingsPopoverControls() {
  const m = state.project.meta;
  m.complianceIcons = m.complianceIcons || { esd: true, rohs: true };
  m.ppeIcons = m.ppeIcons || { mask: true, wristStrap: true, gloves: true, goggles: false };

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
}

// ================= ZONE 2: LEFT GLOBAL INPUT ASSET POOL =================
function computeAssetUsageMap() {
  const map = new Map(); // assetId -> Set(stationCode)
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
  if (filtered.length === 0) {
    grid.innerHTML = `
      <div style="grid-column: 1 / -1; padding: 14px 6px; text-align: center; color: var(--text-muted); font-size: 10.5px; line-height: 1.4;">
        ${
          total === 0
            ? 'Nạp toàn bộ ảnh chụp dây chuyền vào đây để kéo thả sang bất kỳ công đoạn nào (Kéo trước xếp trước).'
            : 'Tất cả ảnh trong khay đã được sử dụng.'
        }
      </div>
    `;
    return;
  }

  grid.innerHTML = filtered
    .map((asset) => {
      const usedStations = usageMap.has(asset.assetId) ? [...usageMap.get(asset.assetId)] : [];
      return `
        <div class="asset-thumb-card" draggable="true" data-pool-id="${asset.assetId}" title="Kéo thả vào trang MOI (Kéo trước xếp trước) · Nháy đúp để thêm nhanh">
          <img src="${asset.imageDataUrl}" alt="${escapeHtml(asset.fileName)}" loading="lazy" />
          ${usedStations.length > 0 ? `<span class="asset-used-tag">✓ ${escapeHtml(usedStations.join(','))}</span>` : ''}
          <button type="button" class="asset-card-del" data-del-pool="${asset.assetId}" title="Xóa khỏi khay Input">✕</button>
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
        title: asset.fileName || 'Ảnh gốc Input',
        subtitle:
          usedStations.length > 0
            ? `Đang dùng tại: ${usedStations.join(', ')} · Kéo thả để dùng tiếp`
            : `${asset.naturalWidth}×${asset.naturalHeight} · Kéo thả sang trang MOI`,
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
  if (!station || station.steps.length === 0) {
    track.innerHTML = `<span style="padding: 0 10px; font-size: 11px; color: var(--text-muted);">Kéo ảnh từ Khay Input thả vào tờ MOI (Kéo trước xếp trước)</span>`;
    return;
  }

  track.innerHTML = station.steps
    .map((stp) => {
      const isGrouped = stp.subItems.length > 1;

      const renderPill = (sub) => {
        const isAct = sub.subId === state.activeSubId;
        const roleCls = sub.role === 'OK_SAMPLE' ? 'is-ok' : sub.role === 'NG_SAMPLE' ? 'is-ng' : '';
        const lbl = findActionLabelById(sub.actionLabelId, state.project);
        const textTag = isGrouped
          ? sub.badge
          : `${stp.stepNo} · ${isOkNgRole(sub.role) ? sub.badge : lbl.shortName.vi}`;
        const tip = isGrouped
          ? 'Nhấn giữ 0.5s để Tách rời · Chuột phải mở Menu · Kéo sang Clipboard để lưu'
          : 'Kéo thả đổi chỗ · Kéo giữ đè 0.45s lên viên khác để Gộp · Chuột phải mở Menu';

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
        return `
          <div class="pill-group-capsule" data-drop-step="${stp.stepId}">
            <span class="pill-group-num">#${stp.stepNo}</span>
            ${stp.subItems.map(renderPill).join('')}
          </div>
        `;
      }

      return `<div data-drop-step="${stp.stepId}" style="display:inline-flex;">${renderPill(stp.subItems[0])}</div>`;
    })
    .join('');

  // Bind Left-Click, Right-Click, Press+Hold to Split, and Dragstart on every Pill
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

    // Press & Hold (~520ms) on any grouped pill to SPLIT out!
    pillEl.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !isGrouped) return;
      clearTimeout(splitHoldTimer);
      pillEl.classList.add('splitting-hold');
      splitHoldTimer = setTimeout(() => {
        pillEl.classList.remove('splitting-hold');
        const ok = splitSubMediaToNewStep(state.project, station.stationId, stepId, subId);
        if (ok) {
          ensureValidSelection();
          scheduleSave();
          renderAll();
          showToast('Đã bắt tách thành viên thuốc ảnh độc lập');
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
      state.dragPayload = {
        kind: 'STATION_PILL',
        stationId: station.stationId,
        stepId,
        subId
      };
      e.dataTransfer.effectAllowed = 'copyMove';
      e.dataTransfer.setData('text/plain', subId);
    };

    pillEl.ondragend = () => {
      clearPillTimers();
      state.dragPayload = null;
      track.querySelectorAll('.merge-dwell-active').forEach((el) => el.classList.remove('merge-dwell-active'));
    };
  });

  // Bind Drag+Hold (~450ms) to MERGE vs Quick Drop to REORDER on Step targets
  track.querySelectorAll('[data-drop-step]').forEach((dropWrap) => {
    const targetStepId = dropWrap.dataset.dropStep;

    dropWrap.ondragenter = (e) => {
      const p = state.dragPayload;
      if (!p) return;
      if (p.kind === 'STATION_PILL' && p.stepId === targetStepId) return;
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

      if (p.kind === 'STATION_PILL') {
        if (p.stepId === targetStepId) return;

        if (shouldMerge) {
          // If dragging 1 subItem out of a multi-sub step, split it first or move sub directly
          const srcStep = station.steps.find((s) => s.stepId === p.stepId);
          const dstStep = station.steps.find((s) => s.stepId === targetStepId);
          if (!srcStep || !dstStep) return;

          if (srcStep.subItems.length > 1) {
            const subIdx = srcStep.subItems.findIndex((m) => m.subId === p.subId);
            if (subIdx >= 0) {
              const [movedSub] = srcStep.subItems.splice(subIdx, 1);
              if (!isOkNgRole(movedSub.role)) movedSub.role = 'CHAINED_ACTION';
              dstStep.subItems.push(movedSub);
              reindexStation(station);
              state.activeStepId = dstStep.stepId;
              state.activeSubId = movedSub.subId;
            }
          } else {
            mergeStepIntoTarget(station, p.stepId, targetStepId);
            state.activeStepId = dstStep.stepId;
          }
          scheduleSave();
          renderAll();
          showToast('Đã kéo gộp thành cụm viên thuốc P.X.Y');
        } else {
          // Fast drop -> Reorder Steps!
          const fromIdx = station.steps.findIndex((s) => s.stepId === p.stepId);
          const toIdx = station.steps.findIndex((s) => s.stepId === targetStepId);
          if (fromIdx >= 0 && toIdx >= 0 && fromIdx !== toIdx) {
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

// ================= ZONE 5: RIGHT 2-TAB DOCK (TAB 1: TOOLS | TAB 2: CLIPBOARD) =================
function refreshPolarityDropdown() {
  const polMap = getEffectivePolarityOptions(state.project);
  const polSel = document.getElementById('paramPolarity');
  const prev = polSel.value;
  polSel.innerHTML = Object.values(polMap)
    .map((p) => `<option value="${p.id}">${escapeHtml(p.label)}</option>`)
    .join('');
  if (prev && polMap[prev]) polSel.value = prev;
}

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
    refreshPolarityDropdown();

    // Station Footer
    if (station) {
      const metrics = computeStationMetrics(station, state.project);
      document.getElementById('footerStCode').textContent = station.stationCode;
      document.getElementById('editStFamily').value = station.family || 'ASSEMBLY';
      if (document.activeElement !== document.getElementById('editStHc')) {
        document.getElementById('editStHc').value = station.hc || 1;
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

    document.getElementById('inspPhotoBadge').textContent = `${sub.badge} · Step ${step.stepNo}`;

    document.querySelectorAll('[data-sheet-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.sheetTool === state.sheetTool);
    });

    document.querySelectorAll('[data-set-role]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.setRole === sub.role);
    });

    const { primary, others } = getActionLabelsForFamily(station.family, state.project);
    const famName = STATION_FAMILIES[station.family]?.nameVi || station.family;

    const famPillsEl = document.getElementById('familyLabelPills');
    famPillsEl.innerHTML = primary
      .map(
        (a) =>
          `<button type="button" class="lbl-choice-pill ${a.id === sub.actionLabelId ? 'active' : ''}" data-quick-lbl="${a.id}">${escapeHtml(a.shortName.vi)}</button>`
      )
      .join('');
    famPillsEl.querySelectorAll('[data-quick-lbl]').forEach((btn) => {
      btn.onclick = () => {
        applyActionLabelToSubMedia(state.project, sub, btn.dataset.quickLbl);
        step.manualTextOverride = null;
        scheduleSave();
        renderAll();
      };
    });

    document.getElementById('selectOtherFamilyLabel').innerHTML = `
      <optgroup label="${escapeHtml(famName)}">
        ${primary.map((a) => `<option value="${a.id}" ${a.id === sub.actionLabelId ? 'selected' : ''}>${escapeHtml(a.shortName.vi)}</option>`).join('')}
      </optgroup>
      <optgroup label="Họ quy trình khác">
        ${others.map((a) => `<option value="${a.id}" ${a.id === sub.actionLabelId ? 'selected' : ''}>[${a.family}] ${escapeHtml(a.shortName.vi)}</option>`).join('')}
      </optgroup>
    `;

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
    document.getElementById('paramPolarity').value = sub.params.polarity || 'NONE';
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

    const compiled = compileStepContent(step, state.project);
    document.getElementById('compiledTextPreview').innerHTML =
      compiled.lines.length > 0
        ? compiled.lines.map((l) => `<div>${escapeHtml(l.text)}</div>`).join('')
        : `<span style="color:var(--text-dim);">Chưa bật ngôn ngữ trong Cài đặt.</span>`;

    document.getElementById('btnResetAutoText').hidden = !step.manualTextOverride;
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
    return;
  }

  // TAB 2: CLIPBOARD VAULT
  const listEl = document.getElementById('clipboardVaultList');
  if (state.clipboardVault.length === 0) {
    listEl.innerHTML = `<div style="padding:14px 8px; text-align:center; color:var(--text-muted); font-size:11px;">Chưa có mục nào trong Clipboard.</div>`;
    return;
  }

  listEl.innerHTML = state.clipboardVault
    .map((clip) => {
      const thumbHtml =
        clip.itemType === 'STATION'
          ? `<div class="clip-station-badge">${escapeHtml(clip.payload?.stationCode || 'ST')}</div>`
          : `<img class="clip-thumb" src="${clip.thumbUrl || ''}" alt="" />`;

      return `
        <div class="clip-card" draggable="true" data-clip-id="${clip.clipId}" title="Kéo thả sang tờ MOI hoặc bấm Dán để tái sử dụng">
          ${thumbHtml}
          <div class="clip-meta">
            <div class="clip-title">${escapeHtml(clip.title)}</div>
            <div class="clip-sub">${escapeHtml(clip.subtitle)}</div>
          </div>
          <div class="clip-actions">
            <button type="button" class="micro-link-btn" data-paste-clip="${clip.clipId}">Dán</button>
            <button type="button" class="micro-link-btn danger-txt" data-del-clip="${clip.clipId}">✕</button>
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
          subtitle: `${clip.subtitle} · Kéo thả sang trang MOI`,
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

  const pages = solveStationPages(station, state.project, 8);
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

      if (pg.clusters.length === 0 && pg.okNgRects.length === 0) {
        floatingElements.push(
          `<div class="moi-empty-drop-hint" data-empty-upload="1">
             <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" style="color:#0284c7;">
               <rect x="3" y="3" width="18" height="18" rx="3"></rect>
               <circle cx="8.5" cy="8.5" r="1.5"></circle>
               <path d="M21 15l-5-5L5 21"></path>
             </svg>
             <div style="font-weight:700; font-size:14px;">Kéo ảnh từ Khay Input bên trái thả vào tờ MOI (${escapeHtml(station.stationCode)})</div>
             <div style="font-size:12px; color:#64748b;">Logic: Kéo trước xếp trước · Tự động gắn STEP / P.X.Y &amp; TextBox</div>
           </div>`
        );
      } else {
        for (const cluster of pg.clusters) {
          for (const pItem of cluster.photoRects) {
            const r = pItem.rect;
            const isAct = pItem.sub.subId === state.activeSubId;
            floatingElements.push(
              `<canvas class="moi-floating-photo ${isAct ? 'active-sub' : ''} ${toolArmed ? 'tool-armed' : ''}"
                 width="580" height="400"
                 style="left:${(r.x * 100).toFixed(2)}%; top:${(r.y * 100).toFixed(2)}%; width:${(r.w * 100).toFixed(2)}%; height:${(r.h * 100).toFixed(2)}%;"
                 data-step-id="${cluster.step.stepId}"
                 data-sub-id="${pItem.sub.subId}"></canvas>`
            );
          }

          const tb = cluster.textBoxRect;
          const isStepSel = cluster.step.stepId === state.activeStepId;
          const linesHtml = cluster.compiled.lines
            .map((ln) => `<div class="moi-line">${escapeHtml(ln.text)}</div>`)
            .join('');

          floatingElements.push(
            `<div class="moi-floating-textbox ${isStepSel ? 'selected' : ''}"
               style="left:${(tb.x * 100).toFixed(2)}%; top:${(tb.y * 100).toFixed(2)}%; width:${(tb.w * 100).toFixed(2)}%; height:${(tb.h * 100).toFixed(2)}%;"
               data-step-id="${cluster.step.stepId}"
               title="Chạm để chọn Step · Nháy đúp để sửa chữ riêng">
               ${linesHtml}
             </div>`
          );
        }

        for (const refItem of pg.okNgRects) {
          const r = refItem.rect;
          const isAct = refItem.sub.subId === state.activeSubId;
          floatingElements.push(
            `<canvas class="moi-floating-photo ${isAct ? 'active-sub' : ''} ${toolArmed ? 'tool-armed' : ''}"
               width="560" height="380"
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

      return `<div class="moi-sheet-scaler" style="width:${Math.round(1120 * scale)}px; height:${Math.round(793 * scale)}px;">
        <article class="moi-sheet ${glideCls}" data-page-idx="${pgIdx}" style="--sheet-scale:${scale};">
          <div class="moi-top-banner">
            <div class="moi-banner-left" data-open-ppe="1" title="Chạm để chỉnh Logo / ESD / RoHS">
              <canvas class="moi-hdr-left-cvs" width="320" height="54" style="width:100%; height:42px;"></canvas>
            </div>
            <div class="moi-banner-center">
              <div>HƯỚNG DẪN THAO TÁC SẢN XUẤT</div>
              <div>MANUFACTURING OPERATION INSTRUCTION</div>
            </div>
            <div class="moi-banner-right" data-open-ppe="1" title="Chạm để bật/tắt biểu tượng bảo hộ PPE">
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
              <td rowspan="4" class="moi-editable-cell" data-inline-field="fgPn" style="font-weight:600;" title="Chạm để sửa FG PN">${escapeHtml(fgDisplay)}</td>
              <th>Station.No</th>
              <th>Station Description</th>
              <th>UPH</th>
              <th>History Update</th>
              <th class="moi-editable-cell" data-inline-field="updatedDate" title="Chạm để sửa ngày">${escapeHtml(h.updatedDate)}</th>
            </tr>
            <tr>
              <td class="moi-editable-cell" data-inline-field="modelName" title="Chạm để sửa Model">${escapeHtml(h.modelName)}</td>
              <td>${escapeHtml(pg.pageLabel)}</td>
              <td class="moi-editable-cell" data-inline-field="stationCode" title="Chạm để sửa mã trạm">${escapeHtml(h.stationCode)}</td>
              <td rowspan="3" class="moi-editable-cell" data-inline-field="stationDesc" title="Chạm để sửa mô tả công đoạn">${escapeHtml(h.stationDesc)}</td>
              <td>${escapeHtml(h.uph)}</td>
              <td colspan="2" rowspan="3" class="moi-editable-cell" data-inline-field="historyNote" title="Chạm để sửa ghi chú">${escapeHtml(h.historyNote)}</td>
            </tr>
            <tr>
              <th>Doc.No</th>
              <th>Ver</th>
              <th>HC</th>
              <th>C.T(Sec)</th>
            </tr>
            <tr>
              <td class="moi-editable-cell" data-inline-field="docNoPrefix" title="Chạm để sửa Doc.No">${escapeHtml(h.docNo)}</td>
              <td class="moi-editable-cell" data-inline-field="version" title="Chạm để sửa Ver">${escapeHtml(h.version)}</td>
              <td class="moi-editable-cell" data-inline-field="hc" title="Chạm để sửa HC">${escapeHtml(h.hc)}</td>
              <td class="moi-editable-cell" data-inline-field="ctSec" title="Chạm để sửa C.T">${escapeHtml(h.ctSec)}</td>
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

  // Floating Photo Canvases: Left-Click -> Tab 1 Tools | Right-Click -> Zero-Scroll Priority Context Menu | Drag+Hold Merge Drop Target
  stageEl.querySelectorAll('.moi-floating-photo').forEach((cvs) => {
    const stp = station.steps.find((s) => s.stepId === cvs.dataset.stepId);
    const sub = stp?.subItems.find((m) => m.subId === cvs.dataset.subId);
    if (!sub) return;

    const drawCanvas = () => {
      const ctx = cvs.getContext('2d');
      ctx.clearRect(0, 0, cvs.width, cvs.height);
      const cached = state.imageCache.get(sub.imageDataUrl) || null;
      renderSubMediaIntoRect(ctx, cached?.complete ? cached : null, sub, {
        x: 0,
        y: 0,
        w: cvs.width,
        h: cvs.height
      });

      if (state.dragBox && state.dragBox.canvas === cvs) {
        const { drawX, drawY, drawW, drawH } = computeCanvasContainRect(cvs, cached);
        const x1 = drawX + Math.min(state.dragBox.startU, state.dragBox.curU) * drawW;
        const y1 = drawY + Math.min(state.dragBox.startV, state.dragBox.curV) * drawH;
        const bw = Math.abs(state.dragBox.curU - state.dragBox.startU) * drawW;
        const bh = Math.abs(state.dragBox.curV - state.dragBox.startV) * drawH;
        ctx.save();
        ctx.strokeStyle = '#00b0f0';
        ctx.lineWidth = 3;
        ctx.setLineDash([6, 4]);
        ctx.strokeRect(x1, y1, bw, bh);
        ctx.restore();
      }
    };

    getCachedImage(sub.imageDataUrl, drawCanvas);
    drawCanvas();

    // Right-click directly on photo -> Priority Context Menu!
    cvs.addEventListener('contextmenu', (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      openPhotoContextMenu(ev.clientX, ev.clientY, stp, sub);
    });

    // Allow holding a dragged Pool/Clipboard photo over an existing MOI photo for 460ms to merge directly as P.X.Y!
    let canvasDwellTimer = null;
    let canvasMergeArmed = false;
    cvs.addEventListener('dragenter', (ev) => {
      const p = state.dragPayload;
      if (!p || (p.kind !== 'POOL_ASSET' && p.kind !== 'CLIPBOARD_ITEM')) return;
      ev.preventDefault();
      clearTimeout(canvasDwellTimer);
      canvasMergeArmed = false;
      canvasDwellTimer = setTimeout(() => {
        canvasMergeArmed = true;
        cvs.classList.add('merge-target-glow');
      }, 450);
    });
    cvs.addEventListener('dragover', (ev) => {
      const p = state.dragPayload;
      if (!p || (p.kind !== 'POOL_ASSET' && p.kind !== 'CLIPBOARD_ITEM')) return;
      ev.preventDefault();
    });
    cvs.addEventListener('dragleave', () => {
      clearTimeout(canvasDwellTimer);
      canvasMergeArmed = false;
      cvs.classList.remove('merge-target-glow');
    });
    cvs.addEventListener('drop', (ev) => {
      const p = state.dragPayload;
      if (!p || (p.kind !== 'POOL_ASSET' && p.kind !== 'CLIPBOARD_ITEM')) return;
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
      }
    });

    // Left-click -> Select photo, activate Right Tab 1 (Công cụ), or draw annotation if tool armed
    cvs.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      ev.stopPropagation();
      closeContextMenus();

      const switched = state.activeStepId !== stp.stepId || state.activeSubId !== sub.subId;
      state.activeStepId = stp.stepId;
      state.activeSubId = sub.subId;
      state.selectionFocus = 'PHOTO';

      if (state.sheetTool === 'SELECT') {
        const tabChanged = state.rightTab !== 'TOOLS';
        state.rightTab = 'TOOLS';
        if (switched || tabChanged) renderAll();
        return;
      }

      if (switched) {
        renderBottomPillBar();
        renderRightTray();
      }

      const img = state.imageCache.get(sub.imageDataUrl) || null;
      const pt = pointerEventToCanvasUv(ev, cvs, img);
      sub.annotations = sub.annotations || [];

      if (state.sheetTool === 'REGION_BOX') {
        state.dragBox = { canvas: cvs, sub, img, startU: pt.u, startV: pt.v, curU: pt.u, curV: pt.v };
        cvs.setPointerCapture(ev.pointerId);
        return;
      }

      if (state.sheetTool === 'SEQ_PIN') {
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
        sub.annotations.push({
          type: 'LOUPE',
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4)),
          rPct: 0.085
        });
        scheduleSave();
        renderAll();
      }
    });

    cvs.addEventListener('pointermove', (ev) => {
      if (!state.dragBox || state.dragBox.canvas !== cvs) return;
      const pt = pointerEventToCanvasUv(ev, cvs, state.dragBox.img);
      state.dragBox.curU = pt.u;
      state.dragBox.curV = pt.v;
      drawCanvas();
    });

    cvs.addEventListener('pointerup', (ev) => {
      if (!state.dragBox || state.dragBox.canvas !== cvs) return;
      const pt = pointerEventToCanvasUv(ev, cvs, state.dragBox.img);
      const x1 = Math.min(state.dragBox.startU, pt.u);
      const y1 = Math.min(state.dragBox.startV, pt.v);
      let w = Math.abs(pt.u - state.dragBox.startU);
      let h = Math.abs(pt.v - state.dragBox.startV);
      if (w < 0.025 && h < 0.025) {
        w = 0.14;
        h = 0.16;
      }

      const boxAnn = {
        type: 'REGION_BOX',
        xPct: Number(Math.max(0, Math.min(1 - w, x1)).toFixed(4)),
        yPct: Number(Math.max(0, Math.min(1 - h, y1)).toFixed(4)),
        wPct: Number(w.toFixed(4)),
        hPct: Number(h.toFixed(4)),
        label: ''
      };
      sub.annotations.push(boxAnn);
      state.dragBox = null;
      drawCanvas();

      openFloatingLocationPopup(boxAnn, sub, ev.clientX, ev.clientY, () => {
        scheduleSave();
        renderAll();
      });
    });
  });

  stageEl.querySelectorAll('.moi-floating-textbox').forEach((tbEl) => {
    tbEl.onclick = (e) => {
      e.stopPropagation();
      closeContextMenus();
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      state.selectionFocus = 'PHOTO';
      state.rightTab = 'TOOLS';
      renderAll();
    };
    tbEl.ondblclick = (e) => {
      e.stopPropagation();
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      state.rightCollapsed = false;
      state.rightTab = 'TOOLS';
      state.manualDrawerOpen = true;
      renderAll();
      setTimeout(() => document.getElementById('manualVi')?.focus(), 20);
    };
  });
}

function setSheetTool(toolName) {
  state.sheetTool = toolName !== 'SELECT' && state.sheetTool === toolName ? 'SELECT' : toolName;
  document.querySelectorAll('[data-sheet-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sheetTool === state.sheetTool);
  });
  document.querySelectorAll('.moi-floating-photo').forEach((cvs) => {
    cvs.classList.toggle('tool-armed', state.sheetTool !== 'SELECT');
  });
}

// ================= STATIC INITIALIZATION & LIBRARY WINDOW =================
function initStaticControls() {
  document.getElementById('editStFamily').innerHTML = Object.values(STATION_FAMILIES)
    .map((f) => `<option value="${f.id}">${escapeHtml(f.nameVi)}</option>`)
    .join('');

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
        showToast('Đã đồng bộ nội dung từ Cửa sổ Thư viện');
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

function renderAll() {
  ensureValidSelection();
  renderTopProcessFlow();
  renderLeftAssetPool();
  renderBottomPillBar();
  renderRightTray();
  renderDraftingStage();
}

// ================= GLOBAL EVENTS & SHORTCUTS =================
function wireGlobalEvents() {
  // Close menus/popovers on outside click or Escape
  const settingsPop = document.getElementById('topSettingsPopover');
  const settingsBtn = document.getElementById('btnToggleSettingsPopover');

  settingsBtn.onclick = (e) => {
    e.stopPropagation();
    closeContextMenus();
    syncSettingsPopoverControls();
    settingsPop.hidden = !settingsPop.hidden;
    settingsBtn.classList.toggle('active', !settingsPop.hidden);
  };

  document.addEventListener('click', (e) => {
    if (
      !settingsPop.hidden &&
      !e.target.closest('#topSettingsPopover') &&
      !e.target.closest('#btnToggleSettingsPopover') &&
      !e.target.closest('[data-open-ppe]')
    ) {
      settingsPop.hidden = true;
      settingsBtn.classList.remove('active');
    }
    if (!e.target.closest('#photoContextMenu') && !e.target.closest('#stationContextMenu')) {
      closeContextMenus();
    }
  });

  // Global Keyboard Shortcuts: Escape & Ctrl+C / Ctrl+X / Ctrl+V
  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === 'Escape') {
      closeContextMenus();
      if (!settingsPop.hidden) {
        settingsPop.hidden = true;
        settingsBtn.classList.remove('active');
      }
      return;
    }

    if (isTyping || document.getElementById('libraryDialog').open) return;

    if (e.ctrlKey || e.metaKey) {
      const k = e.key.toLowerCase();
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
    const code = generateNextStationCode();
    const st = createStation(code);
    state.project.stations.push(st);
    reindexProject(state.project);
    state.pendingSheetGlide = 'right';
    state.activeStationId = st.stationId;
    state.activeStepId = null;
    state.activeSubId = null;
    state.selectionFocus = 'STATION';
    scheduleSave();
    renderAll();
    setTimeout(() => flowTrack.scrollTo({ left: flowTrack.scrollWidth, behavior: 'smooth' }), 30);
    showToast(`Đã thêm công đoạn ${code}`);
  };

  // Top-Right Utilities: Library, Theme, Export .xlsx, Settings
  document.getElementById('btnOpenLibrary').onclick = (e) => openLibraryDialog(e.currentTarget, null);
  document.getElementById('btnEditThisInLib').onclick = (e) => {
    const sub = getActiveSub();
    openLibraryDialog(e.currentTarget, sub?.actionLabelId || null);
  };

  document.getElementById('btnQuickThemeToggle').onclick = () => {
    const next = getCurrentTheme() === 'day' ? 'night' : 'day';
    applyTheme(next);
    showToast(next === 'day' ? 'Day · Mẫu 3 Sequoia Ice' : 'Night · Mẫu 2 Leica Titanium');
  };
  document.getElementById('btnThemeDay').onclick = () => applyTheme('day');
  document.getElementById('btnThemeNight').onclick = () => applyTheme('night');

  document.getElementById('btnResetLangOrder').onclick = () => {
    state.project.meta.langOrder = ['vi', 'en', 'zh'];
    scheduleSave();
    renderMeaneeLangBar();
    renderRightTray();
    renderDraftingStage();
  };

  const onPpeChange = () => {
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
    const meta = await readFileAsImageMeta(f);
    state.project.meta.brandLogoDataUrl = meta.imageDataUrl;
    scheduleSave();
    renderDraftingStage();
    e.target.value = '';
  };
  document.getElementById('btnClearLogo').onclick = () => {
    state.project.meta.brandLogoDataUrl = '';
    scheduleSave();
    renderDraftingStage();
  };

  document.getElementById('btnDemoProject').onclick = async () => {
    settingsPop.hidden = true;
    await saveGlobalLibraryFromProject(state.project);
    const demo = buildDemoPthLineProject();
    await applyGlobalLibraryToProject(demo);
    state.project = demo;
    state.assetPool = [];
    seedAssetPoolFromProjectIfEmpty(demo);
    state.activeStationId = null;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast('Đã nạp dây chuyền mẫu 4 trạm chuẩn ISO B4');
  };

  document.getElementById('btnBlankProject').onclick = async () => {
    settingsPop.hidden = true;
    await saveGlobalLibraryFromProject(state.project);
    const st1 = createStation('A1');
    const blank = createProject({ stations: [st1] });
    await applyGlobalLibraryToProject(blank);
    state.project = blank;
    state.activeStationId = st1.stationId;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast('Đã tạo dự án trắng mới (Khay Input vẫn giữ nguyên ảnh gốc)');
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
        showToast('Đã mở dự án thành công');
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

  document.getElementById('btnExportXlsx').onclick = async () => {
    const btn = document.getElementById('btnExportXlsx');
    btn.disabled = true;
    try {
      await exportProjectToXlsx(state.project);
      showToast('Đã xuất file MOI (.xlsx) chuẩn A1:S55 khổ B4');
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
    }, 250);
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
      showToast(
        alsoPlaceInActiveStation
          ? `Đã thêm ${addedAssets.length} ảnh vào trang MOI & Khay Input`
          : `Đã nạp ${addedAssets.length} ảnh vào Khay Input dùng chung`
      );
    }
  };

  document.getElementById('assetPoolDropzone').onclick = () => filePoolInp.click();
  document.getElementById('btnCollapsedAddAsset').onclick = () => filePoolInp.click();
  filePoolInp.onchange = async (e) => {
    await ingestFilesToPool(e.target.files, false);
    e.target.value = '';
  };

  const leftTrayEl = document.getElementById('leftAssetTray');
  leftTrayEl.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      document.getElementById('assetPoolDropzone').classList.add('drag-active');
    }
  });
  leftTrayEl.addEventListener('dragleave', () => {
    document.getElementById('assetPoolDropzone').classList.remove('drag-active');
  });
  leftTrayEl.addEventListener('drop', async (e) => {
    document.getElementById('assetPoolDropzone').classList.remove('drag-active');
    if (e.dataTransfer?.files?.length) {
      e.preventDefault();
      e.stopPropagation();
      await ingestFilesToPool(e.dataTransfer.files, false);
    }
  });

  document.querySelectorAll('[data-pool-filter]').forEach((btn) => {
    btn.onclick = () => {
      state.poolFilter = btn.dataset.poolFilter;
      renderLeftAssetPool();
    };
  });

  // Direct Upload into Active Station (+ also stocked in Pool!)
  const directFileInp = document.getElementById('fileDirectStationPhoto');
  document.getElementById('btnBottomQuickAddPhoto').onclick = () => directFileInp.click();
  document.getElementById('btnEmptySelectUpload').onclick = () => directFileInp.click();
  directFileInp.onchange = async (e) => {
    await ingestFilesToPool(e.target.files, true);
    e.target.value = '';
  };

  // Center MOI Sheet & Bottom Pill Bar Drop Targets (First-Dragged-First-Placed!)
  const draftingScroll = document.getElementById('draftingScroll');
  draftingScroll.addEventListener('dragover', (e) => {
    const p = state.dragPayload;
    if (p?.kind === 'POOL_ASSET' || p?.kind === 'CLIPBOARD_ITEM' || e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      draftingScroll.classList.add('drop-ready');
    }
  });
  draftingScroll.addEventListener('dragleave', (e) => {
    if (!draftingScroll.contains(e.relatedTarget)) {
      draftingScroll.classList.remove('drop-ready');
    }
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
      await ingestFilesToPool(e.dataTransfer.files, true);
    }
  });

  // Also allow dropping Pool/Clipboard onto empty space of Bottom Pill Track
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

  // Right Tray Collapse, 2-Tab Switcher & Drag-to-Clipboard Drop Targets
  document.getElementById('btnCollapseRightTray').onclick = () => {
    hideHoverPreview();
    state.rightCollapsed = !state.rightCollapsed;
    renderRightTray();
    setTimeout(() => {
      state.zoomPct = computeFitZoomPct();
      document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;
      syncSheetScalerBoxes();
    }, 250);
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

  // Allow dragging a Pill from Bottom Bar (or Station from Top Bar) straight onto TabBtnClipboard or Clipboard Pane!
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
    if (step && sub) {
      savePhotoToClipboard(step, sub, false);
    }
  };

  document.getElementById('btnClearClipboard').onclick = () => {
    state.clipboardVault = [];
    schedulePoolSave();
    renderRightTray();
  };

  // Right Tab 1: Photo Tools Controls
  document.querySelectorAll('[data-sheet-tool]').forEach((btn) => {
    btn.onclick = () => setSheetTool(btn.dataset.sheetTool);
  });

  document.getElementById('btnUndoAnnot').onclick = () => {
    const sub = getActiveSub();
    if (!sub || !Array.isArray(sub.annotations) || sub.annotations.length === 0) return;
    const removed = sub.annotations.pop();
    if (removed?.type === 'REGION_BOX' && removed.label && Array.isArray(sub.params.locations)) {
      sub.params.locations = sub.params.locations.filter((l) => l !== removed.label);
      sub.params.qty = Math.max(1, sub.params.locations.length);
    }
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnClearAnnot').onclick = () => {
    const sub = getActiveSub();
    if (!sub) return;
    sub.annotations = [];
    scheduleSave();
    renderAll();
  };

  document.querySelectorAll('[data-set-role]').forEach((btn) => {
    btn.onclick = () => {
      const step = getActiveStep();
      const sub = getActiveSub(step);
      if (!sub) return;
      sub.role = btn.dataset.setRole;
      reindexProject(state.project);
      if (step) step.manualTextOverride = null;
      scheduleSave();
      renderAll();
    };
  });

  document.getElementById('selectOtherFamilyLabel').onchange = (e) => {
    const step = getActiveStep();
    const sub = getActiveSub(step);
    if (!sub) return;
    applyActionLabelToSubMedia(state.project, sub, e.target.value);
    if (step) step.manualTextOverride = null;
    scheduleSave();
    renderAll();
  };

  const onParamEdit = () => {
    const step = getActiveStep();
    const sub = getActiveSub(step);
    if (!step || !sub) return;

    sub.params.locations = document
      .getElementById('paramLocations')
      .value.split(/[,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    sub.params.qty = Math.max(1, Number(document.getElementById('paramQty').value) || 1);
    sub.params.polarity = document.getElementById('paramPolarity').value;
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

  [
    'paramLocations',
    'paramQty',
    'paramStepCt',
    'paramPolarity',
    'paramPartCode',
    'paramPartName',
    'paramToolName',
    'paramToolSpec'
  ].forEach((id) => {
    const el = document.getElementById(id);
    el.oninput = onParamEdit;
    el.onchange = onParamEdit;
  });

  document.getElementById('btnToggleManualText').onclick = () => {
    state.manualDrawerOpen = !state.manualDrawerOpen;
    renderRightTray();
  };

  const onManualTextChange = () => {
    const step = getActiveStep();
    if (!step) return;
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
    step.manualTextOverride = null;
    state.manualDrawerOpen = false;
    scheduleSave();
    renderRightTray();
    renderDraftingStage();
  };

  // Station Footer & Zoom Controls
  document.getElementById('editStFamily').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    station.family = e.target.value;
    station.stationTitle = buildDefaultStationTitle(station.stationCode, station.family);
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStHc').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    station.hc = Math.max(1, Number(e.target.value) || 1);
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStCtManual').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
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

  window.addEventListener('resize', () => syncSheetScalerBoxes());
}

// ================= BOOTSTRAP =================
async function boot() {
  state.zoomPct = computeFitZoomPct();
  initStaticControls();
  wireGlobalEvents();

  await hydratePoolsFromIdb();

  try {
    const saved = await loadActiveProject();
    state.project = saved ? reindexProject(saved) : buildDemoPthLineProject();
  } catch {
    state.project = buildDemoPthLineProject();
  }

  seedAssetPoolFromProjectIfEmpty(state.project);
  state.project.meta.langOrder = resolveActiveLangOrder(state.project.meta);
  ensureValidSelection();
  renderAll();
}

boot();
