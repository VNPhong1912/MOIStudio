/**
 * app.js
 * MOIStudio Frosted-Glass Spatial Controller — ISO B4 (353 x 250 mm, A1:S54 + Row 55 Sign-off)
 *
 * UI Architecture (100% Core Logic & OpenXML B4 Export Untouched):
 * - Dual Day/Night Frosted-Glass Themes:
 *     * Day   (data-theme="day")   : Mẫu 3 Sequoia Frost Ice + Connected Segmented Flow Island
 *     * Night (data-theme="night") : Mẫu 2 Leica Smoked Titanium + Amber Rangefinder Flow Rail
 * - Top Floating Bar   : Pure Single-Line Process Flow ONLY (A1 -> A2 -> A3 ... [+]), double-click to rename
 * - Center (~90% Area) : Unobstructed ISO B4 MOI Sheet with Direct-on-Paper Inline Cell Editing,
 *                        Drag-and-Drop Photo Ingestion, and Direct Canvas Annotation
 * - Bottom Command Dock: Mẫu 3 Hover-Magnifying Icon Dock + Mẫu 2 Seamless 2-Tier Attached Shelf
 *                        (Media, Label, OP·CT, and Settings housing Meanee Language Order, Library, Logo/PPE)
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
  SUB_ROLES,
  isOkNgRole,
  createProject,
  createStation,
  reindexProject,
  addImageToStation,
  mergeStepIntoPrevious,
  splitSubMediaToNewStep,
  applyActionLabelToSubMedia
} from '../core/schema.js';

import { compileStepContent } from '../core/clauseCompiler.js';
import { computeStepCtSec, computeStationMetrics, moveStepAcrossStations } from '../core/lineBalance.js';
import { solveStationPages } from '../core/layoutSolver.js';
import {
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

const state = {
  project: null,
  activeStationId: null,
  activeStepId: null,
  activeSubId: null,
  sheetTool: 'SELECT', // 'SELECT' | 'REGION_BOX' | 'SEQ_PIN' | 'LOUPE'
  openShelf: null, // null | 'MEDIA' | 'LABEL' | 'STATION' | 'SETTINGS'
  moreParamsOpen: false,
  renamingStationId: null,
  pendingSheetGlide: null, // null | 'right' | 'left'
  zoomPct: 90,
  pendingSubUploadStepId: null,
  pendingSubUploadRole: 'CHAINED_ACTION',
  lastModalOpener: null,
  imageCache: new Map(),
  dragBox: null
};

let libController = null;
let saveTimer = null;
let toastTimer = null;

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

function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (state.project) {
      saveActiveProject(state.project).catch(() => {});
    }
  }, 220);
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

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function computeFitZoomPct() {
  const availW = Math.max(480, window.innerWidth - 64);
  const availH = Math.max(360, window.innerHeight - 148);
  const raw = Math.floor(Math.min(availW / 1120, availH / 793) * 100);
  return Math.max(54, Math.min(116, raw));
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
    // Show Sun when currently in Night mode (click to switch to Day), or Moon when in Day mode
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

function generateNextStationCode() {
  const stations = state.project?.stations || [];
  const existing = new Set(stations.map((s) => String(s.stationCode || '').toUpperCase()));
  const lastCode = String(stations[stations.length - 1]?.stationCode || 'A0').trim();
  const match = lastCode.match(/^([A-Za-z_-]+)(\d+)$/);
  if (match) {
    const prefix = match[1].toUpperCase();
    let num = Number(match[2]) + 1;
    while (existing.has(`${prefix}${num}`)) num += 1;
    return `${prefix}${num}`;
  }
  let idx = stations.length + 1;
  while (existing.has(`A${idx}`)) idx += 1;
  return `A${idx}`;
}

// ================= CONTAIN-FIT GEOMETRY FOR DIRECT SHEET CANVAS ANNOTATION =================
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

  const clampedX = Math.max(12, Math.min(window.innerWidth - 248, screenX - 30));
  const clampedY = Math.max(60, Math.min(window.innerHeight - 135, screenY + 12));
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

// ================= STATIC INITIALIZATION =================
function initStaticControls() {
  const famSel = document.getElementById('editStFamily');
  famSel.innerHTML = Object.values(STATION_FAMILIES)
    .map((f) => `<option value="${f.id}">${escapeHtml(f.nameVi)}</option>`)
    .join('');

  const roleSel = document.getElementById('selectSubRole');
  roleSel.innerHTML = Object.values(SUB_ROLES)
    .map((r) => `<option value="${r.id}">${escapeHtml(r.label)}</option>`)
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

function refreshPolarityDropdown() {
  const polMap = getEffectivePolarityOptions(state.project);
  const polSel = document.getElementById('paramPolarity');
  const prev = polSel.value;
  polSel.innerHTML = Object.values(polMap)
    .map((p) => `<option value="${p.id}">${escapeHtml(p.label)}</option>`)
    .join('');
  if (prev && polMap[prev]) polSel.value = prev;
}

// ================= 1. TOP FLOATING PROCESS FLOW ONLY (A1 -> A2 -> A3 ... [+]) =================
function renderTopProcessFlow() {
  const track = document.getElementById('processFlowTrack');
  const stations = state.project.stations;

  track.innerHTML = stations
    .map((st, idx) => {
      const isAct = st.stationId === state.activeStationId;
      const connector = idx > 0 ? `<span class="flow-connector" aria-hidden="true">──</span>` : '';

      if (state.renamingStationId === st.stationId) {
        return `
          ${connector}
          <input id="inlineFlowRenameInput" class="flow-inline-rename" type="text" value="${escapeHtml(st.stationCode)}" />
        `;
      }

      return `
        ${connector}
        <button type="button" role="tab" aria-selected="${isAct}"
                class="flow-station-pill ${isAct ? 'active' : ''}"
                data-flow-st="${st.stationId}"
                title="Chạm để chuyển trạm · Nháy đúp để đổi mã trạm">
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
    btn.onclick = () => {
      const nextId = btn.dataset.flowSt;
      if (nextId === state.activeStationId) return;
      const oldIdx = stations.findIndex((s) => s.stationId === state.activeStationId);
      const newIdx = stations.findIndex((s) => s.stationId === nextId);
      state.pendingSheetGlide = newIdx >= oldIdx ? 'right' : 'left';
      state.activeStationId = nextId;
      state.activeStepId = null;
      state.activeSubId = null;
      ensureValidSelection();
      renderAll();
      const activePill = track.querySelector('.flow-station-pill.active');
      activePill?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    };

    btn.ondblclick = (e) => {
      e.stopPropagation();
      state.activeStationId = btn.dataset.flowSt;
      state.renamingStationId = btn.dataset.flowSt;
      ensureValidSelection();
      renderAll();
    };
  });
}

// ================= 2. BOTTOM FROSTED-GLASS COMMAND DOCK & ATTACHED 2-TIER SHELF =================
function toggleShelf(shelfName) {
  state.openShelf = state.openShelf === shelfName ? null : shelfName;
  renderBottomDockAndShelf();
}

function renderMeaneeLangBar() {
  const activeOrder = resolveActiveLangOrder(state.project.meta);
  state.project.meta.langOrder = activeOrder;

  const bar = document.getElementById('meaneeLangBar');
  bar.innerHTML = LANG_ITEMS.map((item) => {
    const rankIdx = activeOrder.indexOf(item.code);
    const isOn = rankIdx >= 0;
    return `
      <button type="button" class="meanee-lang-btn ${isOn ? 'is-on' : ''}" data-toggle-lang="${item.code}" aria-pressed="${isOn}">
        ${
          isOn
            ? `<span class="lang-rank-badge">${rankIdx + 1}</span>`
            : `<span class="lang-off-dot"></span>`
        }
        <span>${item.short}</span>
      </button>
    `;
  }).join('');

  bar.querySelectorAll('[data-toggle-lang]').forEach((btn) => {
    btn.onclick = () => {
      const code = btn.dataset.toggleLang;
      state.project.meta.langOrder = toggleLanguageInOrder(state.project.meta.langOrder, code);
      scheduleSave();
      renderMeaneeLangBar();
      renderDraftingStage();
    };
  });
}

function syncSettingsControls() {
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
  syncThemeControls();
}

function renderMediaShelf(station) {
  const step = getActiveStep(station);
  const sub = getActiveSub(step);
  const hasSteps = station && station.steps.length > 0;

  document.getElementById('btnAddChainedSubPhoto').disabled = !hasSteps;
  document.getElementById('btnAddOkSample').disabled = !hasSteps;
  document.getElementById('btnAddNgSample').disabled = !hasSteps;

  const structEl = document.getElementById('activeStepStructureTools');
  if (!station || !step || !sub) {
    structEl.innerHTML = `<span class="micro-caption">Kéo thả ảnh trực tiếp lên tờ giấy MOI</span>`;
  } else {
    const stepIdx = station.steps.findIndex((s) => s.stepId === step.stepId);
    const canMerge = stepIdx > 0;
    const canSplit = step.subItems.length > 1 && !isOkNgRole(sub.role);
    structEl.innerHTML = `
      ${canMerge ? `<button type="button" class="glass-pill" id="btnMergeStepUp" title="Gộp vào Step ${step.stepNo - 1} thành ảnh con P.X.Y">↳ Gộp Step</button>` : ''}
      ${canSplit ? `<button type="button" class="glass-pill" id="btnSplitSubOut" title="Tách ảnh ${escapeHtml(sub.badge)} thành Step độc lập">↱ Tách Step</button>` : ''}
      <button type="button" class="glass-pill" id="btnStepMoveUp" title="Đưa Step lên trước">▲</button>
      <button type="button" class="glass-pill" id="btnStepMoveDown" title="Đưa Step xuống sau">▼</button>
      <button type="button" class="glass-pill pill-ng" id="btnDeleteActiveSub" title="Xóa ảnh ${escapeHtml(sub.badge)}">✕ Xóa</button>
    `;

    const btnMerge = document.getElementById('btnMergeStepUp');
    if (btnMerge) {
      btnMerge.onclick = () => {
        mergeStepIntoPrevious(state.project, station.stationId, step.stepId);
        ensureValidSelection();
        scheduleSave();
        renderAll();
        showToast('Đã gộp thành ảnh con P.X.Y');
      };
    }

    const btnSplit = document.getElementById('btnSplitSubOut');
    if (btnSplit) {
      btnSplit.onclick = () => {
        splitSubMediaToNewStep(state.project, station.stationId, step.stepId, sub.subId);
        ensureValidSelection();
        scheduleSave();
        renderAll();
        showToast('Đã tách thành Step riêng');
      };
    }

    document.getElementById('btnStepMoveUp').onclick = () => {
      if (stepIdx > 0) {
        moveStepAcrossStations(state.project, station.stationId, step.stepId, station.stationId, stepIdx - 1);
        scheduleSave();
        renderAll();
      }
    };

    document.getElementById('btnStepMoveDown').onclick = () => {
      if (stepIdx >= 0 && stepIdx < station.steps.length - 1) {
        moveStepAcrossStations(state.project, station.stationId, step.stepId, station.stationId, stepIdx + 1);
        scheduleSave();
        renderAll();
      }
    };

    document.getElementById('btnDeleteActiveSub').onclick = () => {
      step.subItems = step.subItems.filter((m) => m.subId !== sub.subId);
      reindexProject(state.project);
      ensureValidSelection();
      scheduleSave();
      renderAll();
    };
  }

  const rail = document.getElementById('stepChipRail');
  if (!hasSteps) {
    rail.innerHTML = `<span class="micro-caption">Công đoạn <strong>${escapeHtml(station?.stationCode || '')}</strong> chưa có ảnh thao tác.</span>`;
    return;
  }

  rail.innerHTML = station.steps
    .map((stp) => {
      const isStepAct = stp.stepId === state.activeStepId;
      const ctVal = computeStepCtSec(stp, state.project);
      const chips = stp.subItems
        .map((m) => {
          const isSubAct = m.subId === state.activeSubId;
          const roleCls = m.role === 'OK_SAMPLE' ? 'is-ok' : m.role === 'NG_SAMPLE' ? 'is-ng' : '';
          return `
            <button type="button" class="sub-chip ${roleCls} ${isSubAct ? 'active' : ''}"
                    data-pick-step="${stp.stepId}" data-pick-sub="${m.subId}">
              ${escapeHtml(m.badge)}
            </button>
          `;
        })
        .join('');

      return `
        <div class="step-pod ${isStepAct ? 'active' : ''}">
          <span class="step-pod-tag">S${stp.stepNo} · ${ctVal}s</span>
          ${chips}
        </div>
      `;
    })
    .join('');

  rail.querySelectorAll('[data-pick-sub]').forEach((btn) => {
    btn.onclick = () => {
      state.activeStepId = btn.dataset.pickStep;
      state.activeSubId = btn.dataset.pickSub;
      renderAll();
    };
  });
}

function renderLabelShelf(station) {
  refreshPolarityDropdown();
  const step = getActiveStep(station);
  const sub = getActiveSub(step);

  const emptyRow = document.getElementById('shelfLabelEmpty');
  const bodyEl = document.getElementById('shelfLabelBody');

  if (!station || !step || !sub) {
    emptyRow.hidden = false;
    bodyEl.hidden = true;
    return;
  }

  emptyRow.hidden = true;
  bodyEl.hidden = false;

  document.getElementById('activeSubBadgePill').textContent = sub.badge;
  document.getElementById('selectSubRole').value = sub.role || 'PRIMARY_ACTION';

  const { primary, others } = getActionLabelsForFamily(station.family, state.project);
  const famName = STATION_FAMILIES[station.family]?.nameVi || station.family;

  // Quick 1-Click Family Label Pills
  const pillsHost = document.getElementById('familyLabelPills');
  pillsHost.innerHTML = primary
    .map((a) => {
      const isAct = a.id === sub.actionLabelId;
      return `
        <button type="button" class="lbl-choice-pill ${isAct ? 'active' : ''}" data-quick-label="${a.id}">
          ${escapeHtml(a.shortName.vi)}
        </button>
      `;
    })
    .join('');

  pillsHost.querySelectorAll('[data-quick-label]').forEach((btn) => {
    btn.onclick = () => {
      applyActionLabelToSubMedia(state.project, sub, btn.dataset.quickLabel);
      step.manualTextOverride = null;
      scheduleSave();
      renderAll();
    };
  });

  // Full Cross-Family Label Select
  const allSelect = document.getElementById('selectOtherFamilyLabel');
  allSelect.innerHTML = `
    <optgroup label="${escapeHtml(famName)}">
      ${primary
        .map((a) => `<option value="${a.id}" ${a.id === sub.actionLabelId ? 'selected' : ''}>${escapeHtml(a.shortName.vi)}</option>`)
        .join('')}
    </optgroup>
    <optgroup label="Họ quy trình khác">
      ${others
        .map((a) => `<option value="${a.id}" ${a.id === sub.actionLabelId ? 'selected' : ''}>[${a.family}] ${escapeHtml(a.shortName.vi)}</option>`)
        .join('')}
    </optgroup>
  `;

  // Sync Inputs
  const locsStr = Array.isArray(sub.params.locations)
    ? sub.params.locations.join(', ')
    : String(sub.params.locations || '');

  if (document.activeElement !== document.getElementById('paramLocations')) {
    document.getElementById('paramLocations').value = locsStr;
  }
  if (document.activeElement !== document.getElementById('paramQty')) {
    document.getElementById('paramQty').value = sub.params.qty ?? 1;
  }
  if (document.activeElement !== document.getElementById('paramPartCode')) {
    document.getElementById('paramPartCode').value = sub.params.partCode || '';
  }
  document.getElementById('paramPolarity').value = sub.params.polarity || 'NONE';

  const moreDrawer = document.getElementById('moreParamsDrawer');
  moreDrawer.hidden = !state.moreParamsOpen;
  document.getElementById('btnToggleMoreParams').classList.toggle('active', state.moreParamsOpen);

  if (document.activeElement !== document.getElementById('paramPartName')) {
    document.getElementById('paramPartName').value = sub.params.partName || '';
  }
  if (document.activeElement !== document.getElementById('paramToolName')) {
    document.getElementById('paramToolName').value = sub.params.toolName || '';
  }
  if (document.activeElement !== document.getElementById('paramToolSpec')) {
    document.getElementById('paramToolSpec').value = sub.params.toolSpec || '';
  }
  if (document.activeElement !== document.getElementById('paramStepCt')) {
    document.getElementById('paramStepCt').value = step.ctManualSec ?? '';
  }

  const compiled = compileStepContent(step, state.project);
  document.getElementById('btnResetAutoText').hidden = !step.manualTextOverride;

  if (step.manualTextOverride) {
    if (document.activeElement !== document.getElementById('manualVi')) {
      document.getElementById('manualVi').value = step.manualTextOverride.vi || '';
    }
    if (document.activeElement !== document.getElementById('manualZh')) {
      document.getElementById('manualZh').value = step.manualTextOverride.zh || '';
    }
    if (document.activeElement !== document.getElementById('manualEn')) {
      document.getElementById('manualEn').value = step.manualTextOverride.en || '';
    }
  } else {
    if (document.activeElement !== document.getElementById('manualVi')) {
      document.getElementById('manualVi').value = compiled.instructionsByLang.vi || '';
    }
    if (document.activeElement !== document.getElementById('manualZh')) {
      document.getElementById('manualZh').value = compiled.instructionsByLang.zh || '';
    }
    if (document.activeElement !== document.getElementById('manualEn')) {
      document.getElementById('manualEn').value = compiled.instructionsByLang.en || '';
    }
  }
}

function renderStationShelf(station) {
  if (!station) return;
  const metrics = computeStationMetrics(station, state.project);

  if (document.activeElement !== document.getElementById('editStCode')) {
    document.getElementById('editStCode').value = station.stationCode || '';
  }
  document.getElementById('editStFamily').value = station.family || 'ASSEMBLY';
  if (document.activeElement !== document.getElementById('editStHc')) {
    document.getElementById('editStHc').value = station.hc || 1;
  }
  if (document.activeElement !== document.getElementById('editStCtManual')) {
    document.getElementById('editStCtManual').value = station.ctManualSec ?? '';
    document.getElementById('editStCtManual').placeholder = `${metrics.effectiveCtSec}s`;
  }
  document.getElementById('stationUphReadout').textContent = metrics.uph || 0;
}

function renderBottomDockAndShelf() {
  const station = getActiveStation();
  const step = getActiveStep(station);
  const sub = getActiveSub(step);
  const metrics = station ? computeStationMetrics(station, state.project) : { effectiveCtSec: 0, uph: 0 };

  // Update Main Dock Readouts
  const totalPhotos = station ? station.steps.reduce((acc, s) => acc + s.subItems.length, 0) : 0;
  document.getElementById('dockPhotoCount').textContent = totalPhotos;

  if (sub) {
    const lbl = findActionLabelById(sub.actionLabelId, state.project);
    const shortTxt = isOkNgRole(sub.role)
      ? sub.role === 'OK_SAMPLE'
        ? 'Mẫu OK'
        : 'Mẫu NG'
      : lbl.shortName.vi;
    document.getElementById('dockActiveLabelText').textContent = `${sub.badge} · ${shortTxt}`;
  } else {
    document.getElementById('dockActiveLabelText').textContent = 'Chọn Label';
  }

  document.getElementById('dockStationReadout').textContent = `${station?.hc || 1}OP · ${metrics.effectiveCtSec}s`;
  document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;

  // Sync Active States on Dock Buttons
  document.querySelectorAll('[data-shelf-btn]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.shelfBtn === state.openShelf);
  });
  document.querySelectorAll('[data-sheet-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sheetTool === state.sheetTool);
  });

  // Update Attached 2-Tier Shelf Visibility
  const shellEl = document.getElementById('commandDockShell');
  const shelfEl = document.getElementById('dockShelf');
  const isShelfOpen = Boolean(state.openShelf);
  shellEl.classList.toggle('shelf-open', isShelfOpen);
  shelfEl.hidden = !isShelfOpen;

  document.getElementById('shelfMedia').hidden = state.openShelf !== 'MEDIA';
  document.getElementById('shelfLabel').hidden = state.openShelf !== 'LABEL';
  document.getElementById('shelfStation').hidden = state.openShelf !== 'STATION';
  document.getElementById('shelfSettings').hidden = state.openShelf !== 'SETTINGS';

  if (state.openShelf === 'MEDIA') {
    renderMediaShelf(station);
  } else if (state.openShelf === 'LABEL') {
    renderLabelShelf(station);
  } else if (state.openShelf === 'STATION') {
    renderStationShelf(station);
  } else if (state.openShelf === 'SETTINGS') {
    renderMeaneeLangBar();
    syncSettingsControls();
  }
}

// ================= 3. CENTER ISO B4 (353 x 250 mm) MOI SHEET + DIRECT INLINE EDITING =================
function startInlineSheetCellEdit(cellEl, station) {
  if (cellEl.querySelector('.moi-inline-input, .moi-inline-textarea')) return;
  const field = cellEl.dataset.inlineField;
  if (!field) return;

  const meta = state.project.meta;
  let currentVal = '';
  let multiline = false;

  switch (field) {
    case 'modelName':
      currentVal = meta.modelName || '';
      break;
    case 'docNoPrefix':
      currentVal = meta.docNoPrefix || '';
      break;
    case 'version':
      currentVal = meta.version || '1';
      break;
    case 'fgPn':
      currentVal = meta.fgPn || '';
      multiline = true;
      break;
    case 'stationCode':
      currentVal = station.stationCode || '';
      break;
    case 'stationDesc':
      currentVal = station.stationTitle?.vi || '';
      multiline = true;
      break;
    case 'hc':
      currentVal = String(station.hc || 1);
      break;
    case 'ctSec':
      currentVal = station.ctManualSec != null ? String(station.ctManualSec) : '';
      break;
    case 'updatedDate':
      currentVal = station.historyDate || meta.updatedDate || '';
      break;
    case 'historyNote':
      currentVal = station.historyNote || '';
      multiline = true;
      break;
    case 'preparedBy':
      currentVal = meta.preparedBy || '';
      break;
    case 'approvedBy1':
      currentVal = meta.approvedBy1 || '';
      break;
    case 'approvedBy2':
      currentVal = meta.approvedBy2 || '';
      break;
    default:
      return;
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
      const val = multiline ? editor.value.trim() : editor.value.trim();
      switch (field) {
        case 'modelName':
          meta.modelName = val;
          break;
        case 'docNoPrefix':
          meta.docNoPrefix = val;
          break;
        case 'version':
          meta.version = val || '1';
          break;
        case 'fgPn':
          meta.fgPn = val;
          break;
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
        case 'hc':
          station.hc = Math.max(1, Number(val) || 1);
          break;
        case 'ctSec':
          station.ctManualSec = val === '' ? null : Math.max(0, Number(val) || 0);
          break;
        case 'updatedDate':
          station.historyDate = val;
          break;
        case 'historyNote':
          station.historyNote = val;
          break;
        case 'preparedBy':
          meta.preparedBy = val;
          break;
        case 'approvedBy1':
          meta.approvedBy1 = val;
          break;
        case 'approvedBy2':
          meta.approvedBy2 = val;
          break;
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
      const fgDisplay = String(h.fgPn || '').toUpperCase().startsWith('FG')
        ? h.fgPn
        : `FG PN: ${h.fgPn}`;

      const floatingElements = [];

      if (pg.clusters.length === 0 && pg.okNgRects.length === 0) {
        floatingElements.push(
          `<div class="moi-empty-drop-hint" data-empty-upload="1">
             <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" style="color:#0284c7;">
               <rect x="3" y="3" width="18" height="18" rx="3"></rect>
               <circle cx="8.5" cy="8.5" r="1.5"></circle>
               <path d="M21 15l-5-5L5 21"></path>
             </svg>
             <div style="font-weight:700; font-size:14px;">Chạm hoặc kéo thả ảnh thao tác trực tiếp vào tờ MOI (${escapeHtml(station.stationCode)})</div>
             <div style="font-size:12px; color:#64748b;">Tự động gắn nhãn góc STEP / P.X.Y và biên dịch TextBox</div>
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
                 style="left:${(r.x * 100).toFixed(2)}%; top:${(r.y * 100).toFixed(2)}%; width:${(
                r.w * 100
              ).toFixed(2)}%; height:${(r.h * 100).toFixed(2)}%;"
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
               style="left:${(tb.x * 100).toFixed(2)}%; top:${(tb.y * 100).toFixed(2)}%; width:${(
              tb.w * 100
            ).toFixed(2)}%; height:${(tb.h * 100).toFixed(2)}%;"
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
               style="left:${(r.x * 100).toFixed(2)}%; top:${(r.y * 100).toFixed(2)}%; width:${(
              r.w * 100
            ).toFixed(2)}%; height:${(r.h * 100).toFixed(2)}%;"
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
              .map(
                (t) =>
                  `<tr><td>${escapeHtml(t.toolName)}</td><td>${escapeHtml(t.toolSpec)}</td><td>${escapeHtml(
                    t.toolNote || ''
                  )}</td></tr>`
              )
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
          <!-- Rows 1..2 Banner -->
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

          <!-- Rows 3..6 Exact 12-Field Header (Click any value cell to edit inline right on the sheet!) -->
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
              <th class="moi-editable-cell" data-inline-field="updatedDate" title="Chạm để sửa ngày cập nhật">${escapeHtml(h.updatedDate)}</th>
            </tr>
            <tr>
              <td class="moi-editable-cell" data-inline-field="modelName" title="Chạm để sửa Model">${escapeHtml(h.modelName)}</td>
              <td>${escapeHtml(pg.pageLabel)}</td>
              <td class="moi-editable-cell" data-inline-field="stationCode" title="Chạm để sửa mã trạm">${escapeHtml(h.stationCode)}</td>
              <td rowspan="3" class="moi-editable-cell" data-inline-field="stationDesc" title="Chạm để sửa mô tả công đoạn">${escapeHtml(h.stationDesc)}</td>
              <td>${escapeHtml(h.uph)}</td>
              <td colspan="2" rowspan="3" class="moi-editable-cell" data-inline-field="historyNote" title="Chạm để sửa ghi chú cập nhật">${escapeHtml(h.historyNote)}</td>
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
              <td class="moi-editable-cell" data-inline-field="hc" title="Chạm để sửa số người (HC)">${escapeHtml(h.hc)}</td>
              <td class="moi-editable-cell" data-inline-field="ctSec" title="Chạm để sửa C.T">${escapeHtml(h.ctSec)}</td>
            </tr>
          </table>

          <!-- Rows 7..wsEndRow Clean White Floating Workspace -->
          <div class="moi-floating-workspace">
            ${floatingElements.join('')}
          </div>

          <!-- Conditional Bottom-Docked Tool/Equipment & BOM Tables -->
          ${bottomTablesHtml}

          <!-- Row 55 Sign-off Bar (Click to edit inline) -->
          <div class="moi-signoff-bar">
            <div class="moi-editable-cell" data-inline-field="preparedBy" title="Chạm để điền người lập">Prepared by: ${escapeHtml(h.preparedBy || '')}</div>
            <div class="moi-editable-cell" data-inline-field="approvedBy1" title="Chạm để điền người duyệt 1">Approved by: ${escapeHtml(h.approvedBy1 || '')}</div>
            <div class="moi-editable-cell" data-inline-field="approvedBy2" title="Chạm để điền người duyệt 2">Approved by: ${escapeHtml(h.approvedBy2 || '')}</div>
          </div>
        </article>
      </div>`;
    })
    .join('');

  syncSheetScalerBoxes();

  // Header Left & Right Banner Canvases
  stageEl.querySelectorAll('.moi-hdr-left-cvs').forEach((cvs) => {
    drawHeaderLeftBrandAndCompliance(cvs, state.project.meta);
  });
  stageEl.querySelectorAll('.moi-hdr-right-cvs').forEach((cvs) => {
    drawHeaderRightPpeIcons(cvs, state.project.meta);
  });
  stageEl.querySelectorAll('[data-open-ppe]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      state.openShelf = 'SETTINGS';
      renderBottomDockAndShelf();
    };
  });

  // Empty Workspace Click -> Upload Photos
  stageEl.querySelectorAll('[data-empty-upload]').forEach((el) => {
    el.onclick = () => document.getElementById('fileUploadPhotos').click();
  });

  // Direct-on-Paper Inline Cell Editors
  stageEl.querySelectorAll('[data-inline-field]').forEach((cellEl) => {
    cellEl.onclick = (e) => {
      e.stopPropagation();
      startInlineSheetCellEdit(cellEl, station);
    };
  });

  // Render & Attach WYSIWYG Annotation Listeners onto Every Floating Photo Canvas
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

    cvs.addEventListener('dblclick', (ev) => {
      ev.stopPropagation();
      if (state.sheetTool === 'SELECT') {
        state.activeStepId = stp.stepId;
        state.activeSubId = sub.subId;
        state.openShelf = 'LABEL';
        renderAll();
      }
    });

    cvs.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      const switchedSelection = state.activeStepId !== stp.stepId || state.activeSubId !== sub.subId;
      state.activeStepId = stp.stepId;
      state.activeSubId = sub.subId;

      if (state.sheetTool === 'SELECT') {
        if (switchedSelection) renderAll();
        return;
      }

      if (switchedSelection) renderBottomDockAndShelf();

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

  // Floating TextBox Click & Double-Click
  stageEl.querySelectorAll('.moi-floating-textbox').forEach((tbEl) => {
    tbEl.onclick = (e) => {
      e.stopPropagation();
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      renderAll();
    };
    tbEl.ondblclick = (e) => {
      e.stopPropagation();
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      state.openShelf = 'LABEL';
      state.moreParamsOpen = true;
      renderAll();
      setTimeout(() => document.getElementById('manualVi')?.focus(), 20);
    };
  });
}

function setSheetTool(toolName) {
  // Toggle back to SELECT if clicking an already-active drawing tool
  state.sheetTool = toolName !== 'SELECT' && state.sheetTool === toolName ? 'SELECT' : toolName;
  document.querySelectorAll('[data-sheet-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sheetTool === state.sheetTool);
  });
  document.querySelectorAll('.moi-floating-photo').forEach((cvs) => {
    cvs.classList.toggle('tool-armed', state.sheetTool !== 'SELECT');
  });
}

function renderAll() {
  ensureValidSelection();
  renderTopProcessFlow();
  renderBottomDockAndShelf();
  renderDraftingStage();
}

// ================= GLOBAL EVENTS =================
function wireGlobalEvents() {
  // Top Process Flow Scroll & Quick Add Station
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
  document.getElementById('btnScrollFlowLeft').onclick = () =>
    flowTrack.scrollBy({ left: -200, behavior: 'smooth' });
  document.getElementById('btnScrollFlowRight').onclick = () =>
    flowTrack.scrollBy({ left: 200, behavior: 'smooth' });

  document.getElementById('btnQuickAddStation').onclick = () => {
    const code = generateNextStationCode();
    const st = createStation(code);
    state.project.stations.push(st);
    reindexProject(state.project);
    state.pendingSheetGlide = 'right';
    state.activeStationId = st.stationId;
    state.activeStepId = null;
    state.activeSubId = null;
    scheduleSave();
    renderAll();
    setTimeout(() => flowTrack.scrollTo({ left: flowTrack.scrollWidth, behavior: 'smooth' }), 30);
    showToast(`Đã thêm công đoạn ${code} (nháy đúp tab để đổi mã)`);
  };

  // Bottom Dock Shelf Toggle Buttons
  document.querySelectorAll('[data-shelf-btn]').forEach((btn) => {
    btn.onclick = (e) => {
      e.stopPropagation();
      toggleShelf(btn.dataset.shelfBtn);
    };
  });

  // Close Open Shelf on Stage Backdrop Click or Escape Key
  document.getElementById('draftingScroll').addEventListener('click', (e) => {
    if (
      state.openShelf &&
      !e.target.closest('#commandDockShell') &&
      !e.target.closest('[data-open-ppe]') &&
      !e.target.closest('.moi-floating-photo') &&
      !e.target.closest('.moi-floating-textbox')
    ) {
      state.openShelf = null;
      renderBottomDockAndShelf();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.openShelf && !document.getElementById('libraryDialog').open) {
      state.openShelf = null;
      renderBottomDockAndShelf();
    }
  });

  // Direct Annotation Tool Tiles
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
    if (removed?.type === 'SEQ_PIN') {
      const rem = sub.annotations.filter((a) => a.type === 'SEQ_PIN').length;
      if (rem > 0) sub.params.qty = rem;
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

  // Zoom Controls & Ctrl+Wheel Smooth Zoom
  const applyZoom = (nextPct) => {
    state.zoomPct = Math.max(50, Math.min(138, Math.round(nextPct)));
    document.getElementById('btnZoomFit').textContent = `${state.zoomPct}%`;
    syncSheetScalerBoxes();
  };

  document.getElementById('btnZoomOut').onclick = () => applyZoom(state.zoomPct - 8);
  document.getElementById('btnZoomIn').onclick = () => applyZoom(state.zoomPct + 8);
  document.getElementById('btnZoomFit').onclick = () => applyZoom(computeFitZoomPct());

  document.getElementById('draftingScroll').addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        applyZoom(state.zoomPct + (e.deltaY < 0 ? 6 : -6));
      }
    },
    { passive: false }
  );

  // Day (Mẫu 3 Sequoia Ice) / Night (Mẫu 2 Leica Titanium) Theme Switchers
  document.getElementById('btnQuickThemeToggle').onclick = () => {
    const next = getCurrentTheme() === 'day' ? 'night' : 'day';
    applyTheme(next);
    showToast(next === 'day' ? 'Chế độ Day · Mẫu 3 Sequoia Ice' : 'Chế độ Night · Mẫu 2 Leica Titanium');
  };
  document.getElementById('btnThemeDay').onclick = () => applyTheme('day');
  document.getElementById('btnThemeNight').onclick = () => applyTheme('night');

  // Photo Upload & Full-Viewport Drag-and-Drop Ingestion
  const fileInp = document.getElementById('fileUploadPhotos');
  const subFileInp = document.getElementById('fileSubPhoto');

  const ingestFiles = async (files, targetStepId = null, role = 'CHAINED_ACTION') => {
    const station = getActiveStation();
    if (!station || !files || files.length === 0) return;
    let lastAdded = null;
    for (const file of [...files]) {
      if (!file.type.startsWith('image/')) continue;
      const meta = await readFileAsImageMeta(file);
      lastAdded = addImageToStation(state.project, station.stationId, meta, {
        targetStepId,
        role: targetStepId ? role : 'PRIMARY_ACTION',
        params: role === 'OK_SAMPLE' || role === 'NG_SAMPLE' ? { toolName: '' } : {}
      });
    }
    if (lastAdded) {
      state.activeStepId = lastAdded.step.stepId;
      state.activeSubId = lastAdded.sub.subId;
      if (station.family === 'HI_DIP' && !isOkNgRole(lastAdded.sub.role)) {
        setSheetTool('REGION_BOX');
      }
    }
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnAddNewStepPhoto').onclick = () => fileInp.click();
  document.getElementById('btnEmptyAddPhoto').onclick = () => fileInp.click();

  const triggerSubUpload = (role) => {
    const step = getActiveStep();
    if (!step) {
      fileInp.click();
      return;
    }
    state.pendingSubUploadStepId = step.stepId;
    state.pendingSubUploadRole = role;
    subFileInp.click();
  };

  document.getElementById('btnAddChainedSubPhoto').onclick = () => triggerSubUpload('CHAINED_ACTION');
  document.getElementById('btnAddOkSample').onclick = () => triggerSubUpload('OK_SAMPLE');
  document.getElementById('btnAddNgSample').onclick = () => triggerSubUpload('NG_SAMPLE');

  fileInp.onchange = async (e) => {
    await ingestFiles(e.target.files, null);
    e.target.value = '';
  };
  subFileInp.onchange = async (e) => {
    const stepId = state.pendingSubUploadStepId;
    const role = state.pendingSubUploadRole || 'CHAINED_ACTION';
    state.pendingSubUploadStepId = null;
    await ingestFiles(e.target.files, stepId, role);
    e.target.value = '';
  };

  const viewportEl = document.getElementById('spatialViewport');
  let dragDepth = 0;
  viewportEl.addEventListener('dragenter', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
      dragDepth += 1;
      viewportEl.classList.add('dragover-stage');
    }
  });
  viewportEl.addEventListener('dragover', (e) => {
    if (e.dataTransfer?.types?.includes('Files')) {
      e.preventDefault();
    }
  });
  viewportEl.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) viewportEl.classList.remove('dragover-stage');
  });
  viewportEl.addEventListener('drop', async (e) => {
    e.preventDefault();
    dragDepth = 0;
    viewportEl.classList.remove('dragover-stage');
    if (e.dataTransfer?.files?.length) {
      await ingestFiles(e.dataTransfer.files, null);
    }
  });

  // Shelf B: Label & Parameter Controls
  document.getElementById('selectOtherFamilyLabel').onchange = (e) => {
    const step = getActiveStep();
    const sub = getActiveSub(step);
    if (!sub) return;
    applyActionLabelToSubMedia(state.project, sub, e.target.value);
    if (step) step.manualTextOverride = null;
    scheduleSave();
    renderAll();
  };

  document.getElementById('selectSubRole').onchange = (e) => {
    const station = getActiveStation();
    const step = getActiveStep(station);
    const sub = getActiveSub(step);
    if (!sub) return;
    sub.role = e.target.value;
    reindexProject(state.project);
    if (step) step.manualTextOverride = null;
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnToggleMoreParams').onclick = () => {
    state.moreParamsOpen = !state.moreParamsOpen;
    renderBottomDockAndShelf();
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
    sub.params.partCode = document.getElementById('paramPartCode').value.trim();
    sub.params.polarity = document.getElementById('paramPolarity').value;
    sub.params.partName = document.getElementById('paramPartName').value.trim();
    sub.params.toolName = document.getElementById('paramToolName').value.trim();
    sub.params.toolSpec = document.getElementById('paramToolSpec').value.trim();

    const ctRaw = document.getElementById('paramStepCt').value.trim();
    step.ctManualSec = ctRaw === '' ? null : Math.max(0, Number(ctRaw) || 0);

    scheduleSave();
    renderBottomDockAndShelf();
    renderDraftingStage();
  };

  [
    'paramLocations',
    'paramQty',
    'paramPartCode',
    'paramPolarity',
    'paramPartName',
    'paramToolName',
    'paramToolSpec',
    'paramStepCt'
  ].forEach((id) => {
    const el = document.getElementById(id);
    el.oninput = onParamEdit;
    el.onchange = onParamEdit;
  });

  const onManualTextChange = () => {
    const step = getActiveStep();
    if (!step) return;
    step.manualTextOverride = {
      vi: document.getElementById('manualVi').value,
      zh: document.getElementById('manualZh').value,
      en: document.getElementById('manualEn').value
    };
    document.getElementById('btnResetAutoText').hidden = false;
    scheduleSave();
    renderDraftingStage();
  };

  ['manualVi', 'manualZh', 'manualEn'].forEach((id) => {
    document.getElementById(id).oninput = onManualTextChange;
  });

  document.getElementById('btnResetAutoText').onclick = () => {
    const step = getActiveStep();
    if (!step) return;
    step.manualTextOverride = null;
    scheduleSave();
    renderBottomDockAndShelf();
    renderDraftingStage();
  };

  // Shelf C: Station OP & C.T Controls
  document.getElementById('editStCode').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    const newCode = e.target.value.trim() || station.stationCode;
    station.stationCode = newCode;
    station.family = detectStationFamily(newCode);
    station.stationTitle = buildDefaultStationTitle(newCode, station.family);
    scheduleSave();
    renderAll();
  };

  document.getElementById('editStFamily').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    station.family = e.target.value;
    station.stationTitle = buildDefaultStationTitle(station.stationCode, station.family);
    scheduleSave();
    renderAll();
  };

  const updateStationHc = (nextHc) => {
    const station = getActiveStation();
    if (!station) return;
    station.hc = Math.max(1, Math.round(nextHc));
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStHc').onchange = (e) => updateStationHc(Number(e.target.value) || 1);
  document.getElementById('btnOpMinus').onclick = () => updateStationHc((getActiveStation()?.hc || 1) - 1);
  document.getElementById('btnOpPlus').onclick = () => updateStationHc((getActiveStation()?.hc || 1) + 1);

  document.getElementById('editStCtManual').onchange = (e) => {
    const station = getActiveStation();
    if (!station) return;
    const raw = e.target.value.trim();
    station.ctManualSec = raw === '' ? null : Math.max(0, Number(raw) || 0);
    scheduleSave();
    renderAll();
  };
  const nudgeStationCt = (delta) => {
    const station = getActiveStation();
    if (!station) return;
    const cur =
      station.ctManualSec != null
        ? Number(station.ctManualSec)
        : computeStationMetrics(station, state.project).effectiveCtSec || 10;
    station.ctManualSec = Number(Math.max(0.5, cur + delta).toFixed(1));
    scheduleSave();
    renderAll();
  };
  document.getElementById('btnCtMinus').onclick = () => nudgeStationCt(-0.5);
  document.getElementById('btnCtPlus').onclick = () => nudgeStationCt(0.5);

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
    if (!station) return;
    if (state.project.stations.length <= 1) {
      station.steps = [];
    } else {
      state.project.stations = state.project.stations.filter((s) => s.stationId !== station.stationId);
    }
    reindexProject(state.project);
    ensureValidSelection();
    scheduleSave();
    renderAll();
  };

  // Shelf D: Settings (Meanee Languages, Trilingual Library, Logo & PPE, Project Files)
  document.getElementById('btnResetLangOrder').onclick = () => {
    state.project.meta.langOrder = ['vi', 'en', 'zh'];
    scheduleSave();
    renderMeaneeLangBar();
    renderDraftingStage();
  };

  document.getElementById('btnOpenLibrary').onclick = (e) => openLibraryDialog(e.currentTarget, null);
  document.getElementById('btnEditThisInLib').onclick = (e) => {
    const sub = getActiveSub();
    openLibraryDialog(e.currentTarget, sub?.actionLabelId || null);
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

  [
    'cfgBrandText',
    'cfgVer',
    'chkEsd',
    'chkRohs',
    'chkPpeMask',
    'chkPpeWrist',
    'chkPpeGloves',
    'chkPpeGoggles'
  ].forEach((id) => {
    const el = document.getElementById(id);
    el.oninput = onPpeChange;
    el.onchange = onPpeChange;
  });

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
    await saveGlobalLibraryFromProject(state.project);
    const demo = buildDemoPthLineProject();
    await applyGlobalLibraryToProject(demo);
    state.project = demo;
    state.activeStationId = null;
    state.openShelf = null;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast('Đã nạp lưu trình mẫu 4 trạm chuẩn ISO B4');
  };

  document.getElementById('btnBlankProject').onclick = async () => {
    await saveGlobalLibraryFromProject(state.project);
    const st1 = createStation('A1');
    const blank = createProject({ stations: [st1] });
    await applyGlobalLibraryToProject(blank);
    state.project = blank;
    state.activeStationId = st1.stationId;
    state.openShelf = null;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast('Đã tạo dự án trắng mới');
  };

  document.getElementById('btnExportJson').onclick = () => {
    const blob = new Blob([JSON.stringify(state.project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MOIStudio_${state.project.meta.modelName || 'Line'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  document.getElementById('btnImportJson').onclick = () => document.getElementById('fileImportJson').click();
  document.getElementById('fileImportJson').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed && Array.isArray(parsed.stations)) {
        await applyGlobalLibraryToProject(parsed);
        state.project = reindexProject(parsed);
        state.activeStationId = null;
        state.openShelf = null;
        ensureValidSelection();
        scheduleSave();
        renderAll();
        showToast('Đã mở dự án thành công');
      }
    } catch {
      alert('File JSON dự án không hợp lệ.');
    }
    e.target.value = '';
  };

  document.getElementById('btnPrintPdf').onclick = () => {
    state.openShelf = null;
    renderBottomDockAndShelf();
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

  // Auto-keep fit or update scaler on window resize
  window.addEventListener('resize', () => {
    syncSheetScalerBoxes();
  });
}

// ================= BOOTSTRAP =================
async function boot() {
  state.zoomPct = computeFitZoomPct();
  initStaticControls();
  wireGlobalEvents();

  try {
    const saved = await loadActiveProject();
    state.project = saved ? reindexProject(saved) : buildDemoPthLineProject();
  } catch {
    state.project = buildDemoPthLineProject();
  }

  state.project.meta.langOrder = resolveActiveLangOrder(state.project.meta);
  ensureValidSelection();
  renderAll();
}

boot();
