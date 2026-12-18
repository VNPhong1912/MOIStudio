/**
 * app.js
 * MOIStudio Pro Controller — ISO B4 (353 x 250 mm, A1:S54 + Row 55 Sign-off) Edition:
 * - Single Unified Right Control Dock: Meanee Ordered Language Bar -> 1. Công đoạn -> 2. Nội dung công đoạn
 * - Unbroken Single-Line Top Ribbon: Model / FG P/N / Doc No + Excel-Sheet Process Flow Strip (A1 -> A2 -> A3...)
 * - Exact `Mẫu MOI mới` Live Preview & .xlsx Sync:
 *     * Times New Roman 11pt Black (#000000) inside Framed Floating TextBoxes directly beneath Step photos
 *     * Flush corner tags: "STEP X" (orange, top-left), "P.X.Y" (cyan, top-right on multi-photo steps),
 *       "OK" (green, top-right) & "NG" (red, top-right) stacked vertically on right without TextBox
 *     * Configurable Company Logo + ESD/RoHS + PPE Safety Icons
 *     * Conditional bottom-docked Tool/Equipment & 2-up BOM tables (hidden when empty to maximize photo space)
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

const state = {
  project: null,
  activeStationId: null,
  activeStepId: null,
  activeSubId: null,
  sheetTool: 'SELECT', // 'SELECT' | 'REGION_BOX' | 'SEQ_PIN' | 'LOUPE' | 'OK_TAG' | 'NG_TAG'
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

  const clampedX = Math.max(12, Math.min(window.innerWidth - 245, screenX - 30));
  const clampedY = Math.max(60, Math.min(window.innerHeight - 125, screenY + 12));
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
    .map((r) => `<option value="${r.id}">${r.label}</option>`)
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

function syncPpePopoverControls() {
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
}

// ================= TOP RIBBON: TITLE META + EXCEL PROCESS SHEET TRACK =================
function renderTopRibbon() {
  const m = state.project.meta;
  if (document.activeElement !== document.getElementById('metaModel')) {
    document.getElementById('metaModel').value = m.modelName || '';
  }
  if (document.activeElement !== document.getElementById('metaFgPn')) {
    document.getElementById('metaFgPn').value = m.fgPn || '';
  }
  if (document.activeElement !== document.getElementById('metaDocNo')) {
    document.getElementById('metaDocNo').value = m.docNoPrefix ?? 'IED-31308QMS';
  }
  document.getElementById('zoomReadout').textContent = `${state.zoomPct}%`;
  syncPpePopoverControls();

  const track = document.getElementById('excelSheetTrack');
  track.innerHTML = state.project.stations
    .map((st, idx) => {
      const metrics = computeStationMetrics(st, state.project);
      const isAct = st.stationId === state.activeStationId;
      const idxLabel = String(idx + 1).padStart(2, '0');
      return `
        ${idx > 0 ? `<span class="flow-arrow-sep" aria-hidden="true">▸</span>` : ''}
        <button type="button" role="tab" aria-selected="${isAct}" class="sheet-tab ${
        isAct ? 'active' : ''
      }" data-sheet-st="${st.stationId}">
          <span class="sheet-idx">${idxLabel}</span>
          <span>${escapeHtml(st.stationCode)}</span>
          <span class="sheet-ct-pill">${metrics.effectiveCtSec}s</span>
        </button>
      `;
    })
    .join('');

  track.querySelectorAll('[data-sheet-st]').forEach((btn) => {
    btn.onclick = () => {
      state.activeStationId = btn.dataset.sheetSt;
      state.activeStepId = null;
      state.activeSubId = null;
      ensureValidSelection();
      renderAll();
      const activeBtn = track.querySelector('.sheet-tab.active');
      activeBtn?.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
    };
  });
}

// ================= RIGHT DOCK: MEANEE LANGUAGE TOGGLES + 1. CÔNG ĐOẠN + 2. NỘI DUNG CÔNG ĐOẠN =================
function renderMeaneeLangBar() {
  const activeOrder = resolveActiveLangOrder(state.project.meta);
  state.project.meta.langOrder = activeOrder;

  const nameMap = { vi: 'Việt', zh: 'Trung', en: 'Anh' };
  const trailEl = document.getElementById('langTrailText');
  trailEl.textContent =
    activeOrder.length > 0
      ? activeOrder.map((c) => nameMap[c]).join(' ➔ ')
      : 'Chưa bật ngôn ngữ';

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
      const step = getActiveStep();
      if (step) renderCompiledPreview(step);
    };
  });
}

function renderRightDock() {
  renderMeaneeLangBar();
  refreshPolarityDropdown();

  const station = getActiveStation();
  if (!station) return;

  // Section 1: CÔNG ĐOẠN
  if (document.activeElement !== document.getElementById('editStCode')) {
    document.getElementById('editStCode').value = station.stationCode || '';
  }
  document.getElementById('editStFamily').value = station.family || 'ASSEMBLY';
  if (document.activeElement !== document.getElementById('editStHc')) {
    document.getElementById('editStHc').value = station.hc || 1;
  }
  if (document.activeElement !== document.getElementById('editStCtManual')) {
    document.getElementById('editStCtManual').value = station.ctManualSec ?? '';
  }
  if (document.activeElement !== document.getElementById('editStDate')) {
    document.getElementById('editStDate').value = station.historyDate || state.project.meta.updatedDate || '';
  }
  if (document.activeElement !== document.getElementById('editStTitleVi')) {
    document.getElementById('editStTitleVi').value = station.stationTitle?.vi || '';
  }
  if (document.activeElement !== document.getElementById('editStHistoryNote')) {
    document.getElementById('editStHistoryNote').value = station.historyNote || '';
  }

  // Section 2: NỘI DUNG CÔNG ĐOẠN (Text-Only Compact Step & P.X.Y / OK / NG Layer List)
  const totalPhotos = station.steps.reduce((a, s) => a + s.subItems.length, 0);
  document.getElementById('stepCountSummary').textContent = `${station.steps.length} step · ${totalPhotos} ảnh`;

  const listEl = document.getElementById('stepLayerList');
  if (station.steps.length === 0) {
    listEl.innerHTML = `<div style="padding:12px; text-align:center; color:var(--text-dim); font-size:11.5px; border:1px solid var(--border-hairline); border-radius:7px;">
      Công đoạn <strong>${escapeHtml(station.stationCode)}</strong> chưa có ảnh. Hãy thả ảnh vào ô phía trên.
    </div>`;
  } else {
    listEl.innerHTML = station.steps
      .map((stp, idx) => {
        const isActStep = stp.stepId === state.activeStepId;
        const ctVal = computeStepCtSec(stp, state.project);
        const canMergeUp = idx > 0;
        const mainCount = stp.subItems.filter((s) => !isOkNgRole(s.role)).length;

        const pxyChipsHtml = stp.subItems
          .map((sub) => {
            const isActSub = sub.subId === state.activeSubId;
            const isRef = isOkNgRole(sub.role);
            const lbl = findActionLabelById(sub.actionLabelId, state.project);
            const locs = Array.isArray(sub.params.locations)
              ? sub.params.locations.join(',')
              : sub.params.locations;
            const codeColor =
              sub.role === 'OK_SAMPLE'
                ? '#22c55e'
                : sub.role === 'NG_SAMPLE'
                ? '#ef4444'
                : '';

            return `<div class="pxy-chip ${isActSub ? 'active' : ''}" data-step-id="${stp.stepId}" data-sub-id="${sub.subId}">
              <span class="pxy-code" style="${codeColor ? `color:${codeColor};` : ''}">${escapeHtml(sub.badge)}</span>
              <span class="pxy-label-text">${
                isRef
                  ? sub.role === 'OK_SAMPLE'
                    ? 'Ảnh chuẩn OK'
                    : 'Ảnh lỗi NG'
                  : `${escapeHtml(lbl.shortName.vi)}${locs ? ` (${escapeHtml(locs)})` : ''}`
              }</span>
              ${
                stp.subItems.length > 1 && !isRef
                  ? `<button type="button" class="micro-btn" data-act="split-sub" data-step-id="${stp.stepId}" data-sub-id="${sub.subId}" title="Tách thành Step riêng">↱</button>`
                  : ''
              }
              <button type="button" class="micro-btn" data-act="del-sub" data-step-id="${stp.stepId}" data-sub-id="${sub.subId}" title="Xóa mục này">✕</button>
            </div>`;
          })
          .join('');

        return `<div class="step-layer ${isActStep ? 'active' : ''}">
          <div class="step-layer-top">
            <div class="step-num-title">
              <span>STEP ${stp.stepNo}</span>
              <span class="step-ct-micro">${ctVal}s</span>
            </div>
            <div class="layer-tools">
              <button type="button" class="micro-btn" style="color:var(--accent-bright);" data-act="add-sub-img" data-role="CHAINED_ACTION" data-step-id="${stp.stepId}" title="Thêm ảnh con P.${stp.stepNo}.${mainCount + 1}">+P.${stp.stepNo}.${mainCount + 1}</button>
              <button type="button" class="micro-btn" style="color:#22c55e;" data-act="add-sub-img" data-role="OK_SAMPLE" data-step-id="${stp.stepId}" title="Thêm ảnh mẫu OK góc xanh lá">+OK</button>
              <button type="button" class="micro-btn" style="color:#f43f5e;" data-act="add-sub-img" data-role="NG_SAMPLE" data-step-id="${stp.stepId}" title="Thêm ảnh mẫu NG góc đỏ">+NG</button>
              ${
                canMergeUp
                  ? `<button type="button" class="micro-btn" data-act="merge-up" data-step-id="${stp.stepId}" title="Gộp lên Step ${stp.stepNo - 1}">↳Gộp</button>`
                  : ''
              }
              <button type="button" class="micro-btn" data-act="step-up" data-step-id="${stp.stepId}">▲</button>
              <button type="button" class="micro-btn" data-act="step-down" data-step-id="${stp.stepId}">▼</button>
            </div>
          </div>
          <div class="pxy-chip-row">${pxyChipsHtml}</div>
        </div>`;
      })
      .join('');
  }

  listEl.querySelectorAll('.pxy-chip').forEach((chip) => {
    chip.onclick = (e) => {
      if (e.target.closest('button')) return;
      state.activeStepId = chip.dataset.stepId;
      state.activeSubId = chip.dataset.subId;
      renderAll();
    };
  });

  listEl.querySelectorAll('[data-act="add-sub-img"]').forEach((btn) => {
    btn.onclick = () => {
      state.pendingSubUploadStepId = btn.dataset.stepId;
      state.pendingSubUploadRole = btn.dataset.role || 'CHAINED_ACTION';
      document.getElementById('fileSubPhoto').click();
    };
  });

  listEl.querySelectorAll('[data-act="merge-up"]').forEach((btn) => {
    btn.onclick = () => {
      mergeStepIntoPrevious(state.project, station.stationId, btn.dataset.stepId);
      ensureValidSelection();
      scheduleSave();
      renderAll();
      showToast('Đã gộp thành ảnh con P.X.Y');
    };
  });

  listEl.querySelectorAll('[data-act="split-sub"]').forEach((btn) => {
    btn.onclick = () => {
      splitSubMediaToNewStep(state.project, station.stationId, btn.dataset.stepId, btn.dataset.subId);
      ensureValidSelection();
      scheduleSave();
      renderAll();
      showToast('Đã tách thành Step độc lập');
    };
  });

  listEl.querySelectorAll('[data-act="del-sub"]').forEach((btn) => {
    btn.onclick = () => {
      const stp = station.steps.find((s) => s.stepId === btn.dataset.stepId);
      if (!stp) return;
      stp.subItems = stp.subItems.filter((m) => m.subId !== btn.dataset.subId);
      reindexProject(state.project);
      ensureValidSelection();
      scheduleSave();
      renderAll();
    };
  });

  listEl.querySelectorAll('[data-act="step-up"]').forEach((btn) => {
    btn.onclick = () => {
      const idx = station.steps.findIndex((s) => s.stepId === btn.dataset.stepId);
      if (idx > 0) {
        moveStepAcrossStations(state.project, station.stationId, btn.dataset.stepId, station.stationId, idx - 1);
        scheduleSave();
        renderAll();
      }
    };
  });

  listEl.querySelectorAll('[data-act="step-down"]').forEach((btn) => {
    btn.onclick = () => {
      const idx = station.steps.findIndex((s) => s.stepId === btn.dataset.stepId);
      if (idx >= 0 && idx < station.steps.length - 1) {
        moveStepAcrossStations(state.project, station.stationId, btn.dataset.stepId, station.stationId, idx + 1);
        scheduleSave();
        renderAll();
      }
    };
  });

  // Active Sub-Item Editor Panel
  const step = getActiveStep(station);
  const sub = getActiveSub(step);
  const editorCard = document.getElementById('activeSubEditor');

  if (!step || !sub) {
    editorCard.hidden = true;
    return;
  }

  editorCard.hidden = false;
  document.getElementById('inspBadgeLabel').textContent = sub.badge;

  const { primary, others } = getActionLabelsForFamily(station.family, state.project);
  const famName = STATION_FAMILIES[station.family]?.nameVi || station.family;
  const selAction = document.getElementById('selectActionLabel');
  selAction.innerHTML = `
    <optgroup label="${escapeHtml(famName)}">
      ${primary
        .map((a) => `<option value="${a.id}" ${a.id === sub.actionLabelId ? 'selected' : ''}>${escapeHtml(a.shortName.vi)}</option>`)
        .join('')}
    </optgroup>
    <optgroup label="Nhóm công đoạn khác">
      ${others
        .map(
          (a) =>
            `<option value="${a.id}" ${a.id === sub.actionLabelId ? 'selected' : ''}>[${a.family}] ${escapeHtml(
              a.shortName.vi
            )}</option>`
        )
        .join('')}
    </optgroup>
  `;

  // Always show Role selector so any photo can be switched between Primary / P.X.Y / OK / NG
  const subRoleWrap = document.getElementById('subRoleWrap');
  subRoleWrap.hidden = step.subItems.length <= 1 && !isOkNgRole(sub.role);
  document.getElementById('selectSubRole').value = sub.role || 'PRIMARY_ACTION';

  syncActiveSubInputs(step, sub);
}

function syncActiveSubInputs(step = getActiveStep(), sub = getActiveSub()) {
  if (!step || !sub) return;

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
  if (document.activeElement !== document.getElementById('paramPartName')) {
    document.getElementById('paramPartName').value = sub.params.partName || '';
  }
  document.getElementById('paramPolarity').value = sub.params.polarity || 'NONE';
  if (document.activeElement !== document.getElementById('paramStepCt')) {
    document.getElementById('paramStepCt').value = step.ctManualSec ?? '';
  }
  if (document.activeElement !== document.getElementById('paramToolName')) {
    document.getElementById('paramToolName').value = sub.params.toolName || '';
  }
  if (document.activeElement !== document.getElementById('paramToolSpec')) {
    document.getElementById('paramToolSpec').value = sub.params.toolSpec || '';
  }

  renderCompiledPreview(step);
}

function renderCompiledPreview(step) {
  const compiled = compileStepContent(step, state.project);
  const box = document.getElementById('previewCompiledText');
  box.innerHTML =
    compiled.lines.length > 0
      ? compiled.lines
          .map(
            (ln) =>
              `<div style="margin-bottom:3px; font-family:'Times New Roman', Times, serif; font-size:13px;">${escapeHtml(
                ln.text
              )}</div>`
          )
          .join('')
      : `<span style="color:var(--text-dim);">Hãy bật ít nhất 1 ngôn ngữ ở thanh trên cùng.</span>`;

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
    document.getElementById('manualVi').value = compiled.instructionsByLang.vi || '';
    document.getElementById('manualZh').value = compiled.instructionsByLang.zh || '';
    document.getElementById('manualEn').value = compiled.instructionsByLang.en || '';
  }
}

// ================= LEFT / CENTER ISO B4 (353 x 250 mm) MOI SHEET PREVIEW =================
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

  stageEl.innerHTML = pages
    .map((pg, pgIdx) => {
      const h = pg.header;
      const fgDisplay = String(h.fgPn || '').toUpperCase().startsWith('FG')
        ? h.fgPn
        : `FG PN: ${h.fgPn}`;

      // Build floating photo canvases & floating TextBoxes inside clean white A7:S{wsEndRow} workspace
      const floatingElements = [];

      if (pg.clusters.length === 0 && pg.okNgRects.length === 0) {
        floatingElements.push(
          `<div style="position:absolute; inset:18px; display:grid; place-items:center; border:1.5px dashed #cbd5e1; color:#64748b; font-size:15px;">
             Thả ảnh thao tác vào mục "Nội dung công đoạn" bên phải để tạo Step, nhãn góc STEP / P.X.Y và TextBox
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

          // Framed Floating TextBox directly beneath Step photos (Times New Roman 11pt Black)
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
               data-step-id="${cluster.step.stepId}">
               ${linesHtml}
             </div>`
          );
        }

        // Right-hand OK / NG Vertical Comparison Column (no TextBox!)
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

      // Conditional Bottom-Docked Tool/Equipment (3 cols: Tool/Equipment | Spec | Chú ý) & 2-Up BOM Table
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

      return `<article class="moi-sheet" data-page-idx="${pgIdx}" style="transform: scale(${scale}); margin-bottom: ${
        (scale - 1) * 760
      }px;">
        <!-- Rows 1..2 Banner -->
        <div class="moi-top-banner">
          <div class="moi-banner-left" data-open-ppe="1" title="Click để đổi Logo / ESD / RoHS">
            <canvas class="moi-hdr-left-cvs" width="320" height="54" style="width:100%; height:42px;"></canvas>
          </div>
          <div class="moi-banner-center">
            <div>HƯỚNG DẪN THAO TÁC SẢN XUẤT</div>
            <div>MANUFACTURING OPERATION INSTRUCTION</div>
          </div>
          <div class="moi-banner-right" data-open-ppe="1" title="Click để bật/tắt các biểu tượng bảo hộ PPE">
            <canvas class="moi-hdr-right-cvs" width="260" height="54" style="width:100%; height:42px;"></canvas>
          </div>
        </div>

        <!-- Rows 3..6 Exact 12-Field Header matching Mẫu MOI mới -->
        <table class="moi-header-table">
          <colgroup>
            <col style="width:11%;"/><col style="width:6%;"/><col style="width:26%;"/>
            <col style="width:9%;"/><col style="width:22%;"/><col style="width:7%;"/>
            <col style="width:11%;"/><col style="width:8%;"/>
          </colgroup>
          <tr>
            <th>Model</th>
            <th>Page</th>
            <td rowspan="4" style="font-weight:600;">${escapeHtml(fgDisplay)}</td>
            <th>Station.No</th>
            <th>Station Description</th>
            <th>UPH</th>
            <th>History Update</th>
            <th>${escapeHtml(h.updatedDate)}</th>
          </tr>
          <tr>
            <td>${escapeHtml(h.modelName)}</td>
            <td>${escapeHtml(pg.pageLabel)}</td>
            <td>${escapeHtml(h.stationCode)}</td>
            <td rowspan="3">${escapeHtml(h.stationDesc)}</td>
            <td>${escapeHtml(h.uph)}</td>
            <td colspan="2" rowspan="3">${escapeHtml(h.historyNote)}</td>
          </tr>
          <tr>
            <th>Doc.No</th>
            <th>Ver</th>
            <th>HC</th>
            <th>C.T(Sec)</th>
          </tr>
          <tr>
            <td>${escapeHtml(h.docNo)}</td>
            <td>${escapeHtml(h.version)}</td>
            <td>${escapeHtml(h.hc)}</td>
            <td>${escapeHtml(h.ctSec)}</td>
          </tr>
        </table>

        <!-- Rows 7..wsEndRow Clean White Floating Workspace -->
        <div class="moi-floating-workspace">
          ${floatingElements.join('')}
        </div>

        <!-- Conditional Bottom-Docked Tool/Equipment & BOM Tables (Rows ..54) -->
        ${bottomTablesHtml}

        <!-- Row 55 Sign-off Bar -->
        <div class="moi-signoff-bar">
          <div>Prepared by: ${escapeHtml(h.preparedBy || '')}</div>
          <div>Approved by: ${escapeHtml(h.approvedBy1 || '')}</div>
          <div>Approved by: ${escapeHtml(h.approvedBy2 || '')}</div>
        </div>
      </article>`;
    })
    .join('');

  // Render Header Left & Right Banner Canvases
  stageEl.querySelectorAll('.moi-hdr-left-cvs').forEach((cvs) => {
    drawHeaderLeftBrandAndCompliance(cvs, state.project.meta);
  });
  stageEl.querySelectorAll('.moi-hdr-right-cvs').forEach((cvs) => {
    drawHeaderRightPpeIcons(cvs, state.project.meta);
  });
  stageEl.querySelectorAll('[data-open-ppe]').forEach((el) => {
    el.onclick = (e) => {
      e.stopPropagation();
      document.getElementById('ppePopover').hidden = false;
    };
  });

  // Render & attach direct WYSIWYG annotation listeners onto every floating photo canvas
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

    cvs.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      const switchedSelection = state.activeStepId !== stp.stepId || state.activeSubId !== sub.subId;
      state.activeStepId = stp.stepId;
      state.activeSubId = sub.subId;

      if (state.sheetTool === 'SELECT') {
        if (switchedSelection) renderAll();
        return;
      }

      if (switchedSelection) renderRightDock();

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
        return;
      }

      if (state.sheetTool === 'OK_TAG' || state.sheetTool === 'NG_TAG') {
        sub.annotations.push({
          type: 'OK_NG',
          status: state.sheetTool === 'OK_TAG' ? 'OK' : 'NG',
          xPct: Number(pt.u.toFixed(4)),
          yPct: Number(pt.v.toFixed(4))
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
    tbEl.onclick = () => {
      state.activeStepId = tbEl.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      renderAll();
    };
  });
}

function setSheetTool(toolName) {
  state.sheetTool = toolName;
  document.querySelectorAll('[data-sheet-tool]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.sheetTool === toolName);
  });
  document.querySelectorAll('.moi-floating-photo').forEach((cvs) => {
    cvs.classList.toggle('tool-armed', toolName !== 'SELECT');
  });
}

function renderAll() {
  ensureValidSelection();
  renderTopRibbon();
  renderRightDock();
  renderDraftingStage();
}

// ================= GLOBAL EVENTS =================
function wireGlobalEvents() {
  document.getElementById('metaModel').oninput = (e) => {
    state.project.meta.modelName = e.target.value;
    scheduleSave();
    renderDraftingStage();
  };
  document.getElementById('metaFgPn').oninput = (e) => {
    state.project.meta.fgPn = e.target.value;
    scheduleSave();
    renderDraftingStage();
  };
  document.getElementById('metaDocNo').oninput = (e) => {
    state.project.meta.docNoPrefix = e.target.value;
    scheduleSave();
    renderDraftingStage();
  };

  // Logo & PPE Popover Controls
  const ppePop = document.getElementById('ppePopover');
  const btnPpe = document.getElementById('btnPpeConfig');
  btnPpe.onclick = (e) => {
    e.stopPropagation();
    ppePop.hidden = !ppePop.hidden;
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

  // Horizontal Excel Sheet Track
  const sheetTrack = document.getElementById('excelSheetTrack');
  sheetTrack.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        sheetTrack.scrollLeft += e.deltaY;
      }
    },
    { passive: false }
  );
  document.getElementById('btnScrollSheetsLeft').onclick = () => sheetTrack.scrollBy({ left: -220, behavior: 'smooth' });
  document.getElementById('btnScrollSheetsRight').onclick = () => sheetTrack.scrollBy({ left: 220, behavior: 'smooth' });

  const handleAddStation = () => {
    const inp = document.getElementById('newStationInput');
    const code = inp.value.trim();
    if (!code) return;
    const st = createStation(code);
    state.project.stations.push(st);
    reindexProject(state.project);
    state.activeStationId = st.stationId;
    state.activeStepId = null;
    state.activeSubId = null;
    inp.value = '';
    scheduleSave();
    renderAll();
    setTimeout(() => sheetTrack.scrollTo({ left: sheetTrack.scrollWidth, behavior: 'smooth' }), 30);
    showToast(`Đã thêm sheet công đoạn ${code}`);
  };
  document.getElementById('btnAddStation').onclick = handleAddStation;
  document.getElementById('newStationInput').onkeydown = (e) => {
    if (e.key === 'Enter') handleAddStation();
  };

  // Dropdowns outside click close
  const projMenu = document.getElementById('projectDropdown');
  const btnProjMenu = document.getElementById('btnProjectMenu');
  btnProjMenu.onclick = (e) => {
    e.stopPropagation();
    projMenu.hidden = !projMenu.hidden;
  };
  document.addEventListener('click', (e) => {
    if (!projMenu.hidden && !e.target.closest('#projectDropdown') && !e.target.closest('#btnProjectMenu')) {
      projMenu.hidden = true;
    }
    if (!ppePop.hidden && !e.target.closest('#ppePopover') && !e.target.closest('#btnPpeConfig') && !e.target.closest('[data-open-ppe]')) {
      ppePop.hidden = true;
    }
  });

  document.getElementById('btnResetLangOrder').onclick = () => {
    state.project.meta.langOrder = ['vi', 'en', 'zh'];
    scheduleSave();
    renderAll();
  };

  // Section 1: CÔNG ĐOẠN Controls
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
  document.getElementById('editStDate').oninput = (e) => {
    const station = getActiveStation();
    if (!station) return;
    station.historyDate = e.target.value;
    scheduleSave();
    renderDraftingStage();
  };
  document.getElementById('editStTitleVi').oninput = (e) => {
    const station = getActiveStation();
    if (!station) return;
    station.stationTitle.vi = e.target.value;
    scheduleSave();
    renderDraftingStage();
  };
  document.getElementById('editStHistoryNote').oninput = (e) => {
    const station = getActiveStation();
    if (!station) return;
    station.historyNote = e.target.value;
    scheduleSave();
    renderDraftingStage();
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

  // Floating Stage Tools & Zoom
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

  document.getElementById('btnZoomOut').onclick = () => {
    state.zoomPct = Math.max(58, state.zoomPct - 8);
    renderTopRibbon();
    renderDraftingStage();
  };
  document.getElementById('btnZoomIn').onclick = () => {
    state.zoomPct = Math.min(126, state.zoomPct + 8);
    renderTopRibbon();
    renderDraftingStage();
  };

  // Library Window Openers
  document.getElementById('btnOpenLibrary').onclick = (e) => openLibraryDialog(e.currentTarget, null);
  document.getElementById('btnEditThisInLib').onclick = (e) => {
    const sub = getActiveSub();
    openLibraryDialog(e.currentTarget, sub?.actionLabelId || null);
  };

  // Project Dropdown Actions
  document.getElementById('btnDemoProject').onclick = async () => {
    projMenu.hidden = true;
    await saveGlobalLibraryFromProject(state.project);
    const demo = buildDemoPthLineProject();
    await applyGlobalLibraryToProject(demo);
    state.project = demo;
    state.activeStationId = null;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast('Đã nạp lưu trình mẫu chuẩn ISO B4');
  };

  document.getElementById('btnBlankProject').onclick = async () => {
    projMenu.hidden = true;
    await saveGlobalLibraryFromProject(state.project);
    const st1 = createStation('A1');
    const blank = createProject({ stations: [st1] });
    await applyGlobalLibraryToProject(blank);
    state.project = blank;
    state.activeStationId = st1.stationId;
    ensureValidSelection();
    scheduleSave();
    renderAll();
    showToast('Đã tạo dự án trắng mới');
  };

  document.getElementById('btnExportJson').onclick = () => {
    projMenu.hidden = true;
    const blob = new Blob([JSON.stringify(state.project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MOIStudio_${state.project.meta.modelName || 'Line'}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  document.getElementById('btnImportJson').onclick = () => {
    projMenu.hidden = true;
    document.getElementById('fileImportJson').click();
  };
  document.getElementById('fileImportJson').onchange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed && Array.isArray(parsed.stations)) {
        await applyGlobalLibraryToProject(parsed);
        state.project = reindexProject(parsed);
        state.activeStationId = null;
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
    projMenu.hidden = true;
    window.print();
  };

  document.getElementById('btnToggleTheme').onclick = () => {
    projMenu.hidden = true;
    const cur = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', cur === 'light' ? 'dark' : 'light');
  };

  document.getElementById('btnExportXlsx').onclick = async () => {
    const btn = document.getElementById('btnExportXlsx');
    btn.disabled = true;
    try {
      await exportProjectToXlsx(state.project);
      showToast('Đã xuất file MOI (.xlsx) chuẩn A1:S55');
    } finally {
      btn.disabled = false;
    }
  };

  // Upload Dropzone & Sub-Image / OK / NG Upload
  const dz = document.getElementById('photoDropzone');
  const fileInp = document.getElementById('fileUploadPhotos');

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

  dz.onclick = () => fileInp.click();
  dz.ondragover = (e) => {
    e.preventDefault();
    dz.classList.add('dragover');
  };
  dz.ondragleave = () => dz.classList.remove('dragover');
  dz.ondrop = async (e) => {
    e.preventDefault();
    dz.classList.remove('dragover');
    await ingestFiles(e.dataTransfer?.files, null);
  };
  fileInp.onchange = async (e) => {
    await ingestFiles(e.target.files, null);
    e.target.value = '';
  };
  document.getElementById('fileSubPhoto').onchange = async (e) => {
    const stepId = state.pendingSubUploadStepId;
    const role = state.pendingSubUploadRole || 'CHAINED_ACTION';
    state.pendingSubUploadStepId = null;
    await ingestFiles(e.target.files, stepId, role);
    e.target.value = '';
  };

  // Active Sub-Item Parameter Controls
  document.getElementById('selectActionLabel').onchange = (e) => {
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
    sub.params.partName = document.getElementById('paramPartName').value.trim();
    sub.params.polarity = document.getElementById('paramPolarity').value;
    sub.params.toolName = document.getElementById('paramToolName').value.trim();
    sub.params.toolSpec = document.getElementById('paramToolSpec').value.trim();

    const ctRaw = document.getElementById('paramStepCt').value.trim();
    step.ctManualSec = ctRaw === '' ? null : Math.max(0, Number(ctRaw) || 0);

    scheduleSave();
    renderTopRibbon();
    renderRightDock();
    renderDraftingStage();
  };

  [
    'paramLocations',
    'paramQty',
    'paramPartCode',
    'paramPartName',
    'paramPolarity',
    'paramStepCt',
    'paramToolName',
    'paramToolSpec'
  ].forEach((id) => {
    const el = document.getElementById(id);
    el.oninput = onParamEdit;
    el.onchange = onParamEdit;
  });

  document.getElementById('btnToggleManualEdit').onclick = () => {
    const wrap = document.getElementById('manualEditWrap');
    wrap.hidden = !wrap.hidden;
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
    renderDraftingStage();
    renderCompiledPreview(step);
  };

  ['manualVi', 'manualZh', 'manualEn'].forEach((id) => {
    document.getElementById(id).oninput = onManualTextChange;
  });

  document.getElementById('btnResetAutoText').onclick = () => {
    const step = getActiveStep();
    if (!step) return;
    step.manualTextOverride = null;
    document.getElementById('manualEditWrap').hidden = true;
    scheduleSave();
    renderDraftingStage();
    renderCompiledPreview(step);
  };
}

// ================= BOOTSTRAP =================
async function boot() {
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
