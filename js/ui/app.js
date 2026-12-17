/**
 * app.js
 * Main UI controller for MOIStudio (Option 2: CAD Obsidian Dark Edition):
 * - Horizontal CAD Station Tabs + Spacious B4 Drafting Viewport with Zoom HUD
 * - Focused P.X.Y Inspector & Interactive PCB Region Box / Sequence Annotator
 * - Dedicated Standalone 3-Language (VI · ZH · EN) Library Window (<dialog> + Detachable OS Browser Window synced via BroadcastChannel)
 */

import {
  LANG_MODES,
  STATION_FAMILIES,
  detectStationFamily,
  buildDefaultStationTitle,
  getActionLabelsForFamily,
  findActionLabelById,
  getEffectivePolarityOptions
} from '../core/labelRegistry.js';

import {
  SUB_ROLES,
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
import { renderSubMediaIntoRect } from '../export/imageBaker.js';
import { exportProjectToXlsx } from '../export/xlsxExporter.js';
import { AnnotatorCanvas } from './annotatorCanvas.js';
import { LibraryWindowController, LIB_SYNC_CHANNEL } from './libraryWindow.js';

const state = {
  project: null,
  activeStationId: null,
  activeStepId: null,
  activeSubId: null,
  zoomPct: 92,
  inspectorCollapsed: false,
  pendingSubUploadStepId: null,
  lastModalOpener: null,
  imageCache: new Map()
};

let annotator = null;
let libController = null;
let saveTimer = null;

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

// ================= INITIALIZATION =================
function initStaticControls() {
  const langSel = document.getElementById('metaLangMode');
  langSel.innerHTML = Object.values(LANG_MODES)
    .map((m) => `<option value="${m.id}">${m.label}</option>`)
    .join('');

  const roleSel = document.getElementById('selectSubRole');
  roleSel.innerHTML = Object.values(SUB_ROLES)
    .map((r) => `<option value="${r.id}">${r.label}</option>`)
    .join('');

  annotator = new AnnotatorCanvas(
    document.getElementById('annotatorCanvas'),
    document.getElementById('inlineLocPopup'),
    () => {
      scheduleSave();
      renderLeftDock();
      renderDraftingStage();
      syncInspectorValuesOnly();
    }
  );

  const dialogEl = document.getElementById('libraryDialog');
  libController = new LibraryWindowController(document.getElementById('libraryWindowMount'), {
    getProject: () => state.project,
    onLibraryMutated: () => {
      scheduleSave();
      renderLeftDock();
      renderDraftingStage();
      renderInspector();
    },
    onClose: () => closeLibraryDialog(),
    allowPopout: true
  });

  dialogEl.addEventListener('click', (e) => {
    if (e.target === dialogEl) closeLibraryDialog();
  });

  dialogEl.addEventListener('close', () => {
    state.lastModalOpener?.focus?.();
  });

  // Listen for live updates when user edits inside detached separate window (`library.html`)
  if (typeof BroadcastChannel !== 'undefined') {
    const bc = new BroadcastChannel(LIB_SYNC_CHANNEL);
    bc.onmessage = async (ev) => {
      if (ev.data?.type === 'LIB_UPDATED' && state.project) {
        state.project.labelOverrides = {};
        state.project.polarityOverrides = {};
        await applyGlobalLibraryToProject(state.project);
        renderAll();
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

function closeLibraryDialog() {
  const dialogEl = document.getElementById('libraryDialog');
  if (dialogEl.open) dialogEl.close();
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

// ================= TOP BAR & HORIZONTAL STATION TABS =================
function renderTopBar() {
  const m = state.project.meta;
  document.getElementById('metaModel').value = m.modelName || '';
  document.getElementById('metaFgPn').value = m.fgPn || '';
  document.getElementById('metaLangMode').value = m.langMode || 'VI_ZH_EN';
  document.getElementById('metaBadgeMode').value = m.singleImageBadgeMode || 'STEP_ONLY';
  document.getElementById('zoomReadout').textContent = `${state.zoomPct}%`;

  const ws = document.getElementById('workspaceRoot');
  ws.classList.toggle('inspector-collapsed', state.inspectorCollapsed);

  const tabsEl = document.getElementById('stationTabs');
  tabsEl.innerHTML = state.project.stations
    .map((st) => {
      const metrics = computeStationMetrics(st, state.project);
      const isAct = st.stationId === state.activeStationId;
      return `<button type="button" class="st-tab ${isAct ? 'active' : ''}" data-st-tab="${st.stationId}">
        <span>${escapeHtml(st.stationCode)}</span>
        <span class="st-tab-ct">${metrics.effectiveCtSec}s</span>
      </button>`;
    })
    .join('');

  tabsEl.querySelectorAll('[data-st-tab]').forEach((btn) => {
    btn.onclick = () => {
      state.activeStationId = btn.dataset.stTab;
      state.activeStepId = null;
      state.activeSubId = null;
      ensureValidSelection();
      renderAll();
    };
  });
}

// ================= LEFT DOCK =================
function renderLeftDock() {
  const station = getActiveStation();
  const cfgBlock = document.getElementById('stationConfigBlock');
  const treeEl = document.getElementById('stepTree');

  if (!station) {
    cfgBlock.innerHTML = `<div style="color:var(--text-muted); font-size:12px;">Nhập tên công đoạn trên thanh trên cùng để bắt đầu.</div>`;
    treeEl.innerHTML = '';
    return;
  }

  const famOptions = Object.values(STATION_FAMILIES)
    .map(
      (f) =>
        `<option value="${f.id}" ${f.id === station.family ? 'selected' : ''}>${escapeHtml(
          f.nameVi.split('(')[0].trim()
        )}</option>`
    )
    .join('');

  cfgBlock.innerHTML = `
    <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
      <div style="display:flex; align-items:center; gap:6px;">
        <span style="font-size:11px; color:var(--text-dim); font-weight:700;">TRẠM</span>
        <input id="editStCode" class="mini-input" style="width:74px; font-weight:800; font-family:var(--font-mono); color:var(--accent);" type="text" value="${escapeHtml(
          station.stationCode
        )}" />
      </div>
      <div style="display:flex; gap:2px;">
        <button id="btnMoveStLeft" class="icon-action" type="button" title="Đưa trạm sang trái">◀</button>
        <button id="btnMoveStRight" class="icon-action" type="button" title="Đưa trạm sang phải">▶</button>
        <button id="btnDeleteStation" class="icon-action" type="button" style="color:var(--danger);" title="Xóa công đoạn này">Xóa</button>
      </div>
    </div>
    <div class="st-config-grid">
      <select id="editStFamily" class="mini-input" title="Họ công đoạn">${famOptions}</select>
      <input id="editStHc" class="mini-input" type="number" min="1" step="1" value="${station.hc || 1}" title="Nhân lực (HC)" placeholder="HC" />
      <input id="editStCtManual" class="mini-input" type="number" min="0" step="0.1" value="${
        station.ctManualSec ?? ''
      }" title="C.T. Trạm (giây) — bỏ trống để tự cộng từ các Step" placeholder="CT(s)" />
    </div>
  `;

  document.getElementById('editStCode').onchange = (e) => {
    const newCode = e.target.value.trim() || station.stationCode;
    station.stationCode = newCode;
    station.family = detectStationFamily(newCode);
    station.stationTitle = buildDefaultStationTitle(newCode, station.family);
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStFamily').onchange = (e) => {
    station.family = e.target.value;
    station.stationTitle = buildDefaultStationTitle(station.stationCode, station.family);
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStHc').onchange = (e) => {
    station.hc = Math.max(1, Number(e.target.value) || 1);
    scheduleSave();
    renderAll();
  };
  document.getElementById('editStCtManual').onchange = (e) => {
    const raw = e.target.value.trim();
    station.ctManualSec = raw === '' ? null : Math.max(0, Number(raw) || 0);
    scheduleSave();
    renderAll();
  };
  document.getElementById('btnMoveStLeft').onclick = () => {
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

  // Step & P.X.Y Cards
  if (station.steps.length === 0) {
    treeEl.innerHTML = `<div style="padding:20px 12px; color:var(--text-dim); text-align:center; font-size:12px;">
      Chưa có ảnh thao tác nào ở <strong>${escapeHtml(station.stationCode)}</strong>.
    </div>`;
    return;
  }

  treeEl.innerHTML = station.steps
    .map((stp, idx) => {
      const isSelStep = stp.stepId === state.activeStepId;
      const ctVal = computeStepCtSec(stp, state.project);
      const canMergeUp = idx > 0;

      const subsHtml = stp.subItems
        .map((sub) => {
          const isActSub = sub.subId === state.activeSubId;
          const lbl = findActionLabelById(sub.actionLabelId, state.project);
          const locs = Array.isArray(sub.params.locations) ? sub.params.locations.join(', ') : sub.params.locations;
          const subLine = [locs, sub.params.partCode].filter(Boolean).join(' · ');

          return `<div class="sub-row ${isActSub ? 'active' : ''}" data-step-id="${stp.stepId}" data-sub-id="${sub.subId}">
            <img class="sub-thumb" src="${sub.imageDataUrl || ''}" alt="${escapeHtml(sub.badge)}" />
            <div class="sub-meta">
              <div style="display:flex; align-items:center; gap:5px;">
                <span class="pxy-pill">${escapeHtml(sub.badge)}</span>
                <span class="sub-title">${escapeHtml(lbl.shortName.vi)}</span>
              </div>
              <div class="sub-subline">${escapeHtml(subLine || 'Chưa gắn vị trí / mã liệu')}</div>
            </div>
            ${
              stp.subItems.length > 1
                ? `<button type="button" class="icon-action" data-act="split-sub" data-step-id="${stp.stepId}" data-sub-id="${sub.subId}" title="Tách ảnh con ra thành Step riêng">↱</button>`
                : ''
            }
            <button type="button" class="icon-action" data-act="del-sub" data-step-id="${stp.stepId}" data-sub-id="${sub.subId}" title="Xóa ảnh">✕</button>
          </div>`;
        })
        .join('');

      return `<div class="step-card ${isSelStep ? 'selected' : ''}">
        <div class="step-card-hdr">
          <div>Step ${stp.stepNo} <span class="step-ct-tag">${ctVal}s</span></div>
          <div class="step-actions">
            <button type="button" class="icon-action" style="color:var(--accent);" data-act="add-sub-img" data-step-id="${stp.stepId}" title="Thêm ảnh nhỏ cấp 2 vào cùng Step này">+P.${stp.stepNo}.${stp.subItems.length + 1}</button>
            ${
              canMergeUp
                ? `<button type="button" class="icon-action" data-act="merge-up" data-step-id="${stp.stepId}" title="Gộp lên Step ${stp.stepNo - 1}">↳Gộp</button>`
                : ''
            }
            <button type="button" class="icon-action" data-act="step-up" data-step-id="${stp.stepId}">▲</button>
            <button type="button" class="icon-action" data-act="step-down" data-step-id="${stp.stepId}">▼</button>
          </div>
        </div>
        <div class="sub-list">${subsHtml}</div>
      </div>`;
    })
    .join('');

  treeEl.querySelectorAll('.sub-row').forEach((row) => {
    row.onclick = (e) => {
      if (e.target.closest('button')) return;
      state.activeStepId = row.dataset.stepId;
      state.activeSubId = row.dataset.subId;
      state.inspectorCollapsed = false;
      renderAll();
    };
  });

  treeEl.querySelectorAll('[data-act="add-sub-img"]').forEach((btn) => {
    btn.onclick = () => {
      state.pendingSubUploadStepId = btn.dataset.stepId;
      document.getElementById('fileSubPhoto').click();
    };
  });

  treeEl.querySelectorAll('[data-act="merge-up"]').forEach((btn) => {
    btn.onclick = () => {
      mergeStepIntoPrevious(state.project, station.stationId, btn.dataset.stepId);
      ensureValidSelection();
      scheduleSave();
      renderAll();
    };
  });

  treeEl.querySelectorAll('[data-act="split-sub"]').forEach((btn) => {
    btn.onclick = () => {
      splitSubMediaToNewStep(state.project, station.stationId, btn.dataset.stepId, btn.dataset.subId);
      ensureValidSelection();
      scheduleSave();
      renderAll();
    };
  });

  treeEl.querySelectorAll('[data-act="del-sub"]').forEach((btn) => {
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

  treeEl.querySelectorAll('[data-act="step-up"]').forEach((btn) => {
    btn.onclick = () => {
      const idx = station.steps.findIndex((s) => s.stepId === btn.dataset.stepId);
      if (idx > 0) {
        moveStepAcrossStations(state.project, station.stationId, btn.dataset.stepId, station.stationId, idx - 1);
        scheduleSave();
        renderAll();
      }
    };
  });

  treeEl.querySelectorAll('[data-act="step-down"]').forEach((btn) => {
    btn.onclick = () => {
      const idx = station.steps.findIndex((s) => s.stepId === btn.dataset.stepId);
      if (idx >= 0 && idx < station.steps.length - 1) {
        moveStepAcrossStations(state.project, station.stationId, btn.dataset.stepId, station.stationId, idx + 1);
        scheduleSave();
        renderAll();
      }
    };
  });
}

// ================= CENTER B4 DRAFTING VIEWPORT =================
function renderDraftingStage() {
  const stageEl = document.getElementById('draftingStage');
  const station = getActiveStation();
  if (!station) {
    stageEl.innerHTML = '';
    return;
  }

  const pages = solveStationPages(station, state.project, 10);
  const scale = state.zoomPct / 100;

  stageEl.innerHTML = pages
    .map((pg, pgIdx) => {
      const h = pg.header;
      const gridStyle = `grid-template-columns: repeat(${pg.grid.cols}, 1fr); grid-template-rows: repeat(${pg.grid.rows}, 1fr);`;

      const cellsHtml =
        pg.cells.length === 0
          ? `<div style="display:grid; place-items:center; border:1.5px dashed #cbd5e1; color:#64748b; font-size:13px;">
               Thả ảnh thao tác của trạm ${escapeHtml(station.stationCode)} vào khung bên trái để tự động dàn tờ MOI khổ B4
             </div>`
          : pg.cells
              .map((cell) => {
                const isSel = cell.step.stepId === state.activeStepId;
                const subCanvases = cell.step.subItems
                  .map(
                    (sub) =>
                      `<canvas class="moi-sub-canvas ${sub.subId === state.activeSubId ? 'active-sub' : ''}"
                         width="480" height="320"
                         data-step-id="${cell.step.stepId}"
                         data-sub-id="${sub.subId}"></canvas>`
                  )
                  .join('');

                const linesHtml = cell.compiled.lines
                  .map((ln) => `<div class="moi-line">${escapeHtml(ln.text)}</div>`)
                  .join('');

                return `<div class="moi-step-slot ${isSel ? 'selected' : ''}" data-step-id="${cell.step.stepId}">
                  <div class="moi-media-zone mode-${cell.subLayout.mode}" style="flex: 0 0 ${cell.imageHeightPct}%;">
                    ${subCanvases}
                  </div>
                  <div class="moi-text-zone" style="flex: 1;">
                    ${linesHtml}
                  </div>
                </div>`;
              })
              .join('');

      const bt = pg.bomAndTools;
      let bottomTableHtml = '';
      if (bt.toolPairedRows.length > 0 || bt.bomPairedRows.length > 0) {
        const rows = [];
        if (bt.toolPairedRows.length > 0) {
          rows.push(`<tr>
            <th>DỤNG CỤ &amp; ĐỒ GÁ / TOOLS &amp; FIXTURES (1)</th>
            <th>DỤNG CỤ &amp; ĐỒ GÁ / TOOLS &amp; FIXTURES (2)</th>
          </tr>`);
          for (const [t1, t2] of bt.toolPairedRows) {
            rows.push(`<tr>
              <td>${t1 ? escapeHtml(`${t1.toolName} | Spec: ${t1.toolSpec}`) : ''}</td>
              <td>${t2 ? escapeHtml(`${t2.toolName} | Spec: ${t2.toolSpec}`) : ''}</td>
            </tr>`);
          }
        }
        if (bt.bomPairedRows.length > 0) {
          rows.push(`<tr>
            <th>MÃ LIỆU BOM / TÊN LIỆU / SL / VỊ TRÍ (1)</th>
            <th>MÃ LIỆU BOM / TÊN LIỆU / SL / VỊ TRÍ (2)</th>
          </tr>`);
          for (const [b1, b2] of bt.bomPairedRows) {
            rows.push(`<tr>
              <td>${b1 ? escapeHtml(`P/N: ${b1.partCode} | ${b1.partName} | Qty: ${b1.qty} | Loc: ${b1.remark}`) : ''}</td>
              <td>${b2 ? escapeHtml(`P/N: ${b2.partCode} | ${b2.partName} | Qty: ${b2.qty} | Loc: ${b2.remark}`) : ''}</td>
            </tr>`);
          }
        }
        bottomTableHtml = `<table class="moi-bottom-table">${rows.join('')}</table>`;
      }

      return `<article class="moi-sheet" data-page-idx="${pgIdx}" style="transform: scale(${scale}); margin-bottom: ${
        (scale - 1) * 680
      }px;">
        <div class="moi-banner">MANUFACTURING OPERATION INSTRUCTION (MOI / HƯỚNG DẪN THAO TÁC SẢN XUẤT / 制造作业指导书)</div>
        <table class="moi-header-table">
          <tr>
            <th>Model</th><td>${escapeHtml(h.modelName)}</td>
            <th>FG P/N</th><td>${escapeHtml(h.fgPn)}</td>
            <th>Doc No</th><td>${escapeHtml(h.docNo)}</td>
            <th>Ver / Page</th><td>${escapeHtml(h.version)} (${pg.pageLabel})</td>
          </tr>
          <tr>
            <th>Station</th><td style="color:#0284c7; font-size:12.5px;">${escapeHtml(h.stationCode)}</td>
            <th>Station Name</th><td colspan="3">${escapeHtml(h.stationDesc)}</td>
            <th>HC / CT / UPH</th><td>HC: ${h.hc} | CT: ${h.ctSec}s | UPH: ${h.uph}</td>
          </tr>
        </table>
        <div class="moi-grid" style="${gridStyle}">
          ${cellsHtml}
        </div>
        ${bottomTableHtml}
      </article>`;
    })
    .join('');

  stageEl.querySelectorAll('.moi-sub-canvas').forEach((cvs) => {
    const stp = station.steps.find((s) => s.stepId === cvs.dataset.stepId);
    const sub = stp?.subItems.find((m) => m.subId === cvs.dataset.subId);
    if (!sub) return;
    const ctx = cvs.getContext('2d');
    const img = getCachedImage(sub.imageDataUrl, () => {
      renderSubMediaIntoRect(ctx, state.imageCache.get(sub.imageDataUrl), sub, {
        x: 0,
        y: 0,
        w: cvs.width,
        h: cvs.height
      });
    });
    renderSubMediaIntoRect(ctx, img, sub, { x: 0, y: 0, w: cvs.width, h: cvs.height });

    cvs.onclick = (e) => {
      e.stopPropagation();
      state.activeStepId = cvs.dataset.stepId;
      state.activeSubId = cvs.dataset.subId;
      state.inspectorCollapsed = false;
      renderAll();
    };
  });

  stageEl.querySelectorAll('.moi-step-slot').forEach((slot) => {
    slot.onclick = () => {
      state.activeStepId = slot.dataset.stepId;
      const stp = station.steps.find((s) => s.stepId === state.activeStepId);
      state.activeSubId = stp?.subItems?.[0]?.subId || null;
      state.inspectorCollapsed = false;
      renderAll();
    };
  });
}

// ================= RIGHT INSPECTOR =================
function renderInspector() {
  refreshPolarityDropdown();

  const station = getActiveStation();
  const step = getActiveStep(station);
  const sub = getActiveSub(step);

  const emptyEl = document.getElementById('inspectorEmpty');
  const contentEl = document.getElementById('inspectorContent');

  if (!station || !step || !sub) {
    emptyEl.hidden = false;
    contentEl.hidden = true;
    return;
  }

  emptyEl.hidden = true;
  contentEl.hidden = false;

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

  const subRoleWrap = document.getElementById('subRoleWrap');
  if (step.subItems.length > 1 && sub.subIndex > 1) {
    subRoleWrap.hidden = false;
    document.getElementById('selectSubRole').value = sub.role || 'CHAINED_ACTION';
  } else {
    subRoleWrap.hidden = true;
  }

  const labelDef = findActionLabelById(sub.actionLabelId, state.project);
  document.getElementById('promptHintBanner').textContent =
    labelDef.promptConfig?.hintVi || 'Khoanh vùng thao tác trên ảnh và điền vị trí / mã liệu.';

  const prefTool = labelDef.promptConfig?.focusTool;
  if (prefTool && ['REGION_BOX', 'SEQ_PIN', 'LOUPE'].includes(prefTool)) {
    setActiveAnnotTool(prefTool);
  }
  annotator.setSubMedia(sub);

  syncInspectorValuesOnly();
}

function syncInspectorValuesOnly() {
  const station = getActiveStation();
  const step = getActiveStep(station);
  const sub = getActiveSub(step);
  if (!step || !sub) return;

  const locsStr = Array.isArray(sub.params.locations)
    ? sub.params.locations.join(', ')
    : String(sub.params.locations || '');

  document.getElementById('paramLocations').value = locsStr;
  document.getElementById('paramQty').value = sub.params.qty ?? 1;
  document.getElementById('paramPartCode').value = sub.params.partCode || '';
  document.getElementById('paramPartName').value = sub.params.partName || '';
  document.getElementById('paramPolarity').value = sub.params.polarity || 'NONE';
  document.getElementById('paramStepCt').value = step.ctManualSec ?? '';
  document.getElementById('paramToolName').value = sub.params.toolName || '';
  document.getElementById('paramToolSpec').value = sub.params.toolSpec || '';

  renderCompiledPreview(step);
}

function renderCompiledPreview(step) {
  const compiled = compileStepContent(step, state.project);
  const box = document.getElementById('previewCompiledText');
  box.innerHTML = compiled.lines
    .map((ln) => `<div style="margin-bottom:4px;">${escapeHtml(ln.text)}</div>`)
    .join('');

  document.getElementById('btnResetAutoText').hidden = !step.manualTextOverride;

  if (step.manualTextOverride) {
    document.getElementById('manualVi').value = step.manualTextOverride.vi || '';
    document.getElementById('manualZh').value = step.manualTextOverride.zh || '';
    document.getElementById('manualEn').value = step.manualTextOverride.en || '';
  } else {
    document.getElementById('manualVi').value = compiled.instructionsByLang.vi || '';
    document.getElementById('manualZh').value = compiled.instructionsByLang.zh || '';
    document.getElementById('manualEn').value = compiled.instructionsByLang.en || '';
  }
}

function setActiveAnnotTool(toolName) {
  annotator?.setTool(toolName);
  document.querySelectorAll('#annotToolbar .tool-pill').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tool === toolName);
  });
}

function renderAll() {
  ensureValidSelection();
  renderTopBar();
  renderLeftDock();
  renderDraftingStage();
  renderInspector();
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
  document.getElementById('metaLangMode').onchange = (e) => {
    state.project.meta.langMode = e.target.value;
    scheduleSave();
    renderDraftingStage();
    syncInspectorValuesOnly();
  };
  document.getElementById('metaBadgeMode').onchange = (e) => {
    state.project.meta.singleImageBadgeMode = e.target.value;
    reindexProject(state.project);
    scheduleSave();
    renderAll();
  };

  // Zoom & Theme & Inspector Collapse
  document.getElementById('btnZoomOut').onclick = () => {
    state.zoomPct = Math.max(60, state.zoomPct - 8);
    renderTopBar();
    renderDraftingStage();
  };
  document.getElementById('btnZoomIn').onclick = () => {
    state.zoomPct = Math.min(124, state.zoomPct + 8);
    renderTopBar();
    renderDraftingStage();
  };
  document.getElementById('btnToggleTheme').onclick = () => {
    const cur = document.documentElement.getAttribute('data-theme');
    document.documentElement.setAttribute('data-theme', cur === 'light' ? 'dark' : 'light');
  };
  document.getElementById('btnToggleInspector').onclick = () => {
    state.inspectorCollapsed = !state.inspectorCollapsed;
    renderTopBar();
  };

  // Dedicated Library Window Openers
  document.getElementById('btnOpenLibrary').onclick = (e) => {
    openLibraryDialog(e.currentTarget, null);
  };
  document.getElementById('btnEditThisInLib').onclick = (e) => {
    const sub = getActiveSub();
    openLibraryDialog(e.currentTarget, sub?.actionLabelId || null);
  };

  // Project Actions
  document.getElementById('btnDemoProject').onclick = async () => {
    await saveGlobalLibraryFromProject(state.project);
    const demo = buildDemoPthLineProject();
    await applyGlobalLibraryToProject(demo);
    state.project = demo;
    state.activeStationId = null;
    ensureValidSelection();
    scheduleSave();
    renderAll();
  };

  document.getElementById('btnBlankProject').onclick = async () => {
    await saveGlobalLibraryFromProject(state.project);
    const st1 = createStation('Input');
    const blank = createProject({ stations: [st1] });
    await applyGlobalLibraryToProject(blank);
    state.project = blank;
    state.activeStationId = st1.stationId;
    ensureValidSelection();
    scheduleSave();
    renderAll();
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
        ensureValidSelection();
        scheduleSave();
        renderAll();
      }
    } catch {
      alert('File JSON dự án không hợp lệ.');
    }
    e.target.value = '';
  };

  document.getElementById('btnPrintPdf').onclick = () => window.print();

  document.getElementById('btnExportXlsx').onclick = async () => {
    const btn = document.getElementById('btnExportXlsx');
    btn.disabled = true;
    try {
      await exportProjectToXlsx(state.project);
    } finally {
      btn.disabled = false;
    }
  };

  // Add Station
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
  };

  document.getElementById('btnAddStation').onclick = handleAddStation;
  document.getElementById('newStationInput').onkeydown = (e) => {
    if (e.key === 'Enter') handleAddStation();
  };

  // Photo Dropzone & Sub-Image Upload
  const dz = document.getElementById('photoDropzone');
  const fileInp = document.getElementById('fileUploadPhotos');

  const ingestFiles = async (files, targetStepId = null) => {
    const station = getActiveStation();
    if (!station || !files || files.length === 0) return;
    let lastAdded = null;
    for (const file of [...files]) {
      if (!file.type.startsWith('image/')) continue;
      const meta = await readFileAsImageMeta(file);
      lastAdded = addImageToStation(state.project, station.stationId, meta, { targetStepId });
    }
    if (lastAdded) {
      state.activeStepId = lastAdded.step.stepId;
      state.activeSubId = lastAdded.sub.subId;
      state.inspectorCollapsed = false;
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
    state.pendingSubUploadStepId = null;
    await ingestFiles(e.target.files, stepId);
    e.target.value = '';
  };

  // Inspector Bindings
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
    const step = getActiveStep();
    const sub = getActiveSub(step);
    if (!sub) return;
    sub.role = e.target.value;
    if (step) step.manualTextOverride = null;
    scheduleSave();
    renderDraftingStage();
    syncInspectorValuesOnly();
  };

  document.querySelectorAll('#annotToolbar .tool-pill').forEach((btn) => {
    btn.onclick = () => setActiveAnnotTool(btn.dataset.tool);
  });
  document.getElementById('btnUndoAnnot').onclick = () => annotator?.undoLast();
  document.getElementById('btnClearAnnot').onclick = () => annotator?.clearAll();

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
    renderTopBar();
    renderLeftDock();
    renderDraftingStage();
    renderCompiledPreview(step);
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

// ================= BOOT =================
async function boot() {
  initStaticControls();
  wireGlobalEvents();

  try {
    const saved = await loadActiveProject();
    state.project = saved || buildDemoPthLineProject();
  } catch {
    state.project = buildDemoPthLineProject();
  }

  ensureValidSelection();
  renderAll();
}

boot();
