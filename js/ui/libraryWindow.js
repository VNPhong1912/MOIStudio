/**
 * libraryWindow.js
 * Shared interactive 3-Language (Tiếng Việt · Tiếng Trung · Tiếng Anh) Process-Based Library Window
 * with 3 unified tabs:
 *  1. `LABELS`   — 46+ trilingual Action Labels + Polarity options + Copilot trigger metadata
 *  2. `GLOSSARY` — 130+ shop-floor trilingual terminology dictionary (`MASTER_SHOP_FLOOR_GLOSSARY` + `customGlossary`)
 *  3. `COPILOT`  — 6-Track Specialist Copilot Training Pack Exporter + 2-Tier VBA `.xlsx` Funnel, QA Gate & XML Injector
 *
 * Powers BOTH the inline `<dialog>` inside `index.html` and the standalone popout window `library.html`.
 */

import {
  SYSTEM_VARIABLES,
  STATION_FAMILIES,
  getAllEffectiveActionLabels,
  getActionLabelsByCopilotTrack,
  saveActionLabelUpdate,
  resetOrDeleteActionLabel,
  resetAllBuiltinOverrides,
  createCustomActionLabel,
  getEffectivePolarityOptions,
  savePolarityOverride,
  resetPolarityOverride
} from '../core/labelRegistry.js';
import {
  upsertCustomGlossaryTerm,
  deleteCustomGlossaryTerm
} from '../core/schema.js';
import { getEffectiveGlossary } from '../core/clauseCompiler.js';
import {
  COPILOT_TRACK_ORDER,
  COPILOT_TRACKS
} from '../core/copilotKnowledgeData.js';
import {
  analyzeExtractedBoxesTier1,
  compileAndAuditMergedBoxes,
  normalizeTraditionalToSimplifiedZh
} from '../core/copilotLocalMatcher.js';
import {
  buildTrackInstructionsMd,
  buildCopilotPlaybookMd,
  exportSingleTrackCopilotPack,
  exportAllSixCopilotPacksZip,
  exportBenchmark20Xlsx
} from '../export/copilotPackExporter.js';
import {
  extractTextBoxesFromVbaXlsx,
  formatTrackBatchForCopilot,
  injectCompiledTextBoxesIntoVbaXlsx
} from '../export/xlsxCopilotBridge.js';

import { saveGlobalLibraryFromProject } from '../storage/idbStore.js';

export const LIB_SYNC_CHANNEL = 'moi_studio_lib_sync_v1';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function triggerDownloadBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1600);
}

export class LibraryWindowController {
  constructor(mountEl, { getProject, onLibraryMutated, onClose = null, allowPopout = true }) {
    this.mountEl = mountEl;
    this.getProject = getProject;
    this.onLibraryMutated = onLibraryMutated;
    this.onClose = onClose;
    this.allowPopout = allowPopout;

    this.activeMode = 'LABELS'; // 'LABELS' | 'GLOSSARY' | 'COPILOT'
    this.activeFamily = 'ALL'; // 'ALL' | familyId | 'POLARITY'
    this.searchQuery = '';
    this.glossaryTrack = 'ALL'; // 'ALL' | trackId | 'CUSTOM'
    this.glossaryQuery = '';
    this.lastFocusedInput = null;
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LIB_SYNC_CHANNEL) : null;

    // Stateful 2-Tier Copilot Bridge workspace
    this.bridgeState = {
      fileName: '',
      rawBytes: null,
      extracted: null,
      tier1: null,
      pastedCopilotText: '',
      merged: null,
      qaFilter: 'ALL', // 'ALL' | 'error' | 'warn' | 'pass' | 'pending'
      statusMsg: '',
      quickDictWord: null, // { wordVi, boxId }
      previewMd: null // { title, content }
    };
  }

  focusLabelId(actionLabelId) {
    this.activeMode = 'LABELS';
    this.activeFamily = 'ALL';
    this.searchQuery = '';
    this.render();
    setTimeout(() => {
      const row = this.mountEl.querySelector(`[data-row-id="${actionLabelId}"]`);
      if (row) {
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const firstTa = row.querySelector('textarea');
        firstTa?.focus();
      }
    }, 40);
  }

  _setStatus(msg, isError = false) {
    const statusEl = this.mountEl.querySelector('#libSyncStatus');
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.style.color = isError ? 'var(--danger)' : 'var(--ok)';
    }
  }

  _notifySaved(msg = 'Đã lưu & đồng bộ') {
    const project = this.getProject();
    saveGlobalLibraryFromProject(project).catch(() => {});
    this.channel?.postMessage({ type: 'LIB_UPDATED', ts: Date.now() });
    this.onLibraryMutated?.();
    this._setStatus(msg, false);
  }

  _recomputeBridgeIfLoaded() {
    const project = this.getProject();
    if (!this.bridgeState.extracted) return;
    this.bridgeState.tier1 = analyzeExtractedBoxesTier1(this.bridgeState.extracted.boxes, project);
    this.bridgeState.merged = compileAndAuditMergedBoxes(
      this.bridgeState.extracted.boxes,
      this.bridgeState.tier1,
      this.bridgeState.pastedCopilotText,
      project
    );
  }

  render() {
    const project = this.getProject();
    if (!project) return;

    const allLabels = getAllEffectiveActionLabels(project);
    const allGlossary = getEffectiveGlossary(project);
    const hasAnyOverrides =
      Object.keys(project.labelOverrides || {}).length > 0 ||
      Object.keys(project.polarityOverrides || {}).length > 0;

    this.mountEl.innerHTML = `
      <div class="lib-win-shell">
        <!-- Window Title Bar -->
        <div class="lib-win-header">
          <div style="display:flex; align-items:center; gap:10px; min-width:0;">
            <span class="brand-badge">LIB</span>
            <div style="min-width:0;">
              <div style="font-weight:800; font-size:14.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                Thư Viện Chuẩn Lưu Trình · Từ Điển · Copilot Bridge
              </div>
              <div style="font-size:11.5px; color:var(--text-muted);">
                Nguồn dữ liệu thống nhất cho MOIStudio 3 ngôn ngữ (VI · ZH 简体 · EN) và 6 phiên Copilot chuyên biệt
              </div>
            </div>
          </div>

          <div class="lib-mode-tabs" role="tablist">
            <button type="button" class="lib-mode-tab ${this.activeMode === 'LABELS' ? 'active' : ''}" data-lib-mode="LABELS">
              Mẫu câu (${allLabels.length})
            </button>
            <button type="button" class="lib-mode-tab ${this.activeMode === 'GLOSSARY' ? 'active' : ''}" data-lib-mode="GLOSSARY">
              Từ điển (${allGlossary.length})
            </button>
            <button type="button" class="lib-mode-tab ${this.activeMode === 'COPILOT' ? 'active' : ''}" data-lib-mode="COPILOT">
              Copilot Bridge (6 phiên)
            </button>
          </div>

          <div style="display:flex; align-items:center; gap:7px; flex-shrink:0;">
            <span id="libSyncStatus" style="font-size:11.5px; color:var(--ok); font-weight:700;">Sẵn sàng</span>
            ${
              hasAnyOverrides && this.activeMode === 'LABELS'
                ? `<button id="btnLibResetBuiltins" class="btn btn-sm" type="button" title="Đặt lại toàn bộ mẫu gốc về bản chuẩn mới nhất (giữ nguyên các Label tự tạo)">↺ Chuẩn gốc</button>`
                : ''
            }
            <button id="btnLibExport" class="btn btn-sm" type="button" title="Xuất toàn bộ Mẫu câu + Từ điển tùy chỉnh ra JSON">Xuất JSON</button>
            <button id="btnLibImport" class="btn btn-sm" type="button" title="Nhập Mẫu câu + Từ điển từ JSON">Nhập JSON</button>
            <input id="fileLibImport" type="file" accept=".json" hidden />
            ${
              this.allowPopout
                ? `<button id="btnLibPopout" class="btn btn-sm btn-library" type="button" title="Tách thành cửa sổ riêng">
                     Cửa sổ riêng ↗
                   </button>`
                : ''
            }
            ${
              this.onClose
                ? `<button id="btnLibClose" class="btn btn-sm" type="button">Đóng ✕</button>`
                : ''
            }
          </div>
        </div>

        <div id="libModeBody" class="lib-mode-body"></div>
      </div>
    `;

    this._bindHeaderEvents();
    const bodyEl = this.mountEl.querySelector('#libModeBody');
    if (this.activeMode === 'LABELS') {
      this._renderLabelsMode(bodyEl);
    } else if (this.activeMode === 'GLOSSARY') {
      this._renderGlossaryMode(bodyEl);
    } else {
      this._renderCopilotBridgeMode(bodyEl);
    }
  }

  _bindHeaderEvents() {
    const project = this.getProject();

    this.mountEl.querySelectorAll('[data-lib-mode]').forEach((btn) => {
      btn.onclick = () => {
        this.activeMode = btn.dataset.libMode;
        this.render();
      };
    });

    const btnResetAll = this.mountEl.querySelector('#btnLibResetBuiltins');
    if (btnResetAll) {
      btnResetAll.onclick = () => {
        resetAllBuiltinOverrides(project);
        this._notifySaved();
        this.render();
      };
    }

    const btnExp = this.mountEl.querySelector('#btnLibExport');
    if (btnExp) {
      btnExp.onclick = () => {
        const payload = {
          type: 'MOI_STUDIO_LIBRARY_V3',
          exportedAt: new Date().toISOString(),
          labelOverrides: project.labelOverrides || {},
          polarityOverrides: project.polarityOverrides || {},
          customActionLabels: project.customActionLabels || [],
          customGlossary: project.customGlossary || []
        };
        const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
        triggerDownloadBlob(blob, 'MOIStudio_Library_VI_ZH_EN.json');
      };
    }

    const fileImp = this.mountEl.querySelector('#fileLibImport');
    const btnImp = this.mountEl.querySelector('#btnLibImport');
    if (btnImp && fileImp) {
      btnImp.onclick = () => fileImp.click();
      fileImp.onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        try {
          const parsed = JSON.parse(await f.text());
          if (parsed.labelOverrides) {
            project.labelOverrides = { ...(project.labelOverrides || {}), ...parsed.labelOverrides };
          }
          if (parsed.polarityOverrides) {
            project.polarityOverrides = { ...(project.polarityOverrides || {}), ...parsed.polarityOverrides };
          }
          if (Array.isArray(parsed.customActionLabels)) {
            const map = new Map((project.customActionLabels || []).map((x) => [x.id, x]));
            for (const item of parsed.customActionLabels) map.set(item.id, item);
            project.customActionLabels = [...map.values()];
          }
          if (Array.isArray(parsed.customGlossary)) {
            for (const term of parsed.customGlossary) {
              upsertCustomGlossaryTerm(project, term);
            }
          }
          this._recomputeBridgeIfLoaded();
          this._notifySaved('Đã nhập thư viện JSON');
          this.render();
        } catch {
          this._setStatus('File JSON thư viện không hợp lệ', true);
        }
        e.target.value = '';
      };
    }

    const btnPop = this.mountEl.querySelector('#btnLibPopout');
    if (btnPop) {
      btnPop.onclick = () => {
        window.open('library.html', 'MOIStudioLibraryWin', 'width=1360,height=860,noopener=no');
        this.onClose?.();
      };
    }

    const btnClose = this.mountEl.querySelector('#btnLibClose');
    if (btnClose) {
      btnClose.onclick = () => this.onClose?.();
    }
  }

  // ==================== MODE 1: ACTION LABELS (46+) ====================
  _renderLabelsMode(bodyEl) {
    const project = this.getProject();
    const allLabels = getAllEffectiveActionLabels(project);

    const famButtons = [
      { id: 'ALL', label: `Tất cả (${allLabels.length})` },
      ...Object.values(STATION_FAMILIES).map((f) => {
        const count = allLabels.filter((x) => x.family === f.id).length;
        const shortFam =
          f.id === 'SMT'
            ? 'SMT'
            : f.id === 'INPUT'
            ? 'Input'
            : f.id === 'HI_DIP'
            ? 'HI / DIP'
            : f.id === 'WAVE'
            ? 'Hàn sóng'
            : f.id === 'VI_TU'
            ? 'VI / Bổ hàn'
            : f.id === 'ASSEMBLY'
            ? 'Lắp ráp'
            : f.id === 'TEST'
            ? 'Đo kiểm / Test'
            : 'Đóng gói';
        return { id: f.id, label: `${shortFam} (${count})` };
      }),
      { id: 'POLARITY', label: 'Cực tính (+/-)' }
    ];

    const pillsHtml = famButtons
      .map(
        (b) =>
          `<button type="button" class="fam-pill ${this.activeFamily === b.id ? 'active' : ''}" data-fam-pill="${b.id}">${esc(
            b.label
          )}</button>`
      )
      .join('');

    const varButtonsHtml = SYSTEM_VARIABLES.map(
      (v) =>
        `<button type="button" class="var-token-btn" data-insert-token="${v.token}" title="${esc(v.bindingDesc)}">+ ${esc(
          v.label
        )}</button>`
    ).join('');

    bodyEl.innerHTML = `
      <div class="lib-win-toolbar">
        <div class="fam-pills">${pillsHtml}</div>
        <div style="display:flex; align-items:center; gap:8px;">
          <input id="libSearchBox" class="mini-input" style="width:220px; height:30px;" type="text" placeholder="Tìm nhanh (ID / VI / ZH / EN)..." value="${esc(
            this.searchQuery
          )}" />
          ${
            this.activeFamily !== 'POLARITY'
              ? `<button id="btnAddNewRow" class="btn btn-accent btn-sm" style="height:30px;" type="button">+ Thêm Label</button>`
              : ''
          }
        </div>
      </div>

      <div class="var-insert-strip">
        <span style="color:var(--text-muted); font-weight:600;">Chèn biến thông minh theo ô ngôn ngữ đang chọn:</span>
        ${varButtonsHtml}
        <span style="color:var(--text-dim); margin-left:auto;">Cụm [[...]] tự ẩn sạch nếu trên ảnh không có giá trị đó.</span>
      </div>

      <div id="libTableContainer" class="lib-table-scroll"></div>
    `;

    this._renderLabelsTableRows();
    this._bindLabelsToolbarEvents();
  }

  _renderLabelsTableRows() {
    const project = this.getProject();
    const container = this.mountEl.querySelector('#libTableContainer');
    if (!container) return;

    if (this.activeFamily === 'POLARITY') {
      const polMap = getEffectivePolarityOptions(project);
      const rows = Object.values(polMap).filter((p) => p.id !== 'NONE');

      container.innerHTML = `
        <div class="lib-grid-hdr">
          <div>TÊN CỰC TÍNH / ĐỊNH HƯỚNG</div>
          <div>CỤM TIẾNG VIỆT (VI)</div>
          <div>CỤM TIẾNG TRUNG (ZH)</div>
          <div>CỤM TIẾNG ANH (EN)</div>
        </div>
        ${rows
          .map(
            (p) => `
          <div class="lib-grid-row" data-pol-row="${p.id}">
            <div class="lib-meta-cell">
              <input type="text" data-pol-field="label" value="${esc(typeof p.label === 'object' ? p.label.vi : p.label)}" />
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:10.5px; color:var(--text-dim); font-family:var(--font-mono);">${p.id}</span>
                ${
                  p.isOverridden
                    ? `<button type="button" class="icon-action" data-reset-pol="${p.id}" style="color:var(--amber);">↺ Gốc</button>`
                    : ''
                }
              </div>
            </div>
            <textarea class="lib-lang-area" data-lang-code="vi" data-pol-field="vi">${esc(p.text.vi)}</textarea>
            <textarea class="lib-lang-area" data-lang-code="zh" data-pol-field="zh">${esc(p.text.zh)}</textarea>
            <textarea class="lib-lang-area" data-lang-code="en" data-pol-field="en">${esc(p.text.en)}</textarea>
          </div>`
          )
          .join('')}
      `;

      container.querySelectorAll('[data-pol-row]').forEach((rowEl) => {
        const pid = rowEl.dataset.polRow;
        const onEdit = () => {
          savePolarityOverride(project, pid, {
            label: rowEl.querySelector('[data-pol-field="label"]').value,
            vi: rowEl.querySelector('[data-pol-field="vi"]').value,
            zh: rowEl.querySelector('[data-pol-field="zh"]').value,
            en: rowEl.querySelector('[data-pol-field="en"]').value
          });
          this._notifySaved();
        };
        rowEl.querySelectorAll('input, textarea').forEach((inp) => {
          inp.oninput = onEdit;
          if (inp.tagName === 'TEXTAREA') {
            inp.onfocus = () => {
              this.lastFocusedInput = inp;
            };
          }
        });
      });

      container.querySelectorAll('[data-reset-pol]').forEach((btn) => {
        btn.onclick = () => {
          resetPolarityOverride(project, btn.dataset.resetPol);
          this._notifySaved();
          this.render();
        };
      });
      return;
    }

    const allLabels = getAllEffectiveActionLabels(project);
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = allLabels.filter((lbl) => {
      if (this.activeFamily !== 'ALL' && lbl.family !== this.activeFamily) return false;
      if (!q) return true;
      return (
        lbl.id.toLowerCase().includes(q) ||
        (lbl.shortName.vi || '').toLowerCase().includes(q) ||
        (lbl.shortName.zh || '').toLowerCase().includes(q) ||
        (lbl.shortName.en || '').toLowerCase().includes(q) ||
        (lbl.templates.vi || '').toLowerCase().includes(q) ||
        (lbl.templates.zh || '').toLowerCase().includes(q) ||
        (lbl.templates.en || '').toLowerCase().includes(q) ||
        (lbl.viTriggers || []).join(',').toLowerCase().includes(q)
      );
    });

    const famOptsFor = (curFam) =>
      Object.values(STATION_FAMILIES)
        .map(
          (f) =>
            `<option value="${f.id}" ${f.id === curFam ? 'selected' : ''}>${esc(
              f.nameVi.split('(')[0].trim()
            )}</option>`
        )
        .join('');

    container.innerHTML = `
      <div class="lib-grid-hdr">
        <div>LABEL, LƯU TRÌNH &amp; TỪ KHÓA COPILOT</div>
        <div>TIẾNG VIỆT (VI)</div>
        <div>TIẾNG TRUNG GIẢN THỂ (ZH)</div>
        <div>TIẾNG ANH (EN)</div>
      </div>
      ${
        filtered.length === 0
          ? `<div style="padding:32px; text-align:center; color:var(--text-muted);">Không tìm thấy Label phù hợp. Bấm "+ Thêm Label" để tạo mới.</div>`
          : filtered
              .map(
                (lbl) => `
            <div class="lib-grid-row" data-row-id="${lbl.id}">
              <div class="lib-meta-cell">
                <input type="text" data-field="shortVi" value="${esc(lbl.shortName.vi)}" placeholder="Tên Label..." />
                <div style="display:grid; grid-template-columns:1fr 52px 52px; gap:4px;">
                  <select data-field="family" title="Nhóm lưu trình">${famOptsFor(lbl.family)}</select>
                  <input type="number" step="0.1" min="0" data-field="baseCtSec" value="${lbl.baseCtSec ?? 2.0}" title="C.T nền (giây)" />
                  <input type="number" step="0.1" min="0" data-field="perUnitCtSec" value="${lbl.perUnitCtSec ?? 0}" title="+C.T mỗi đơn vị SL (giây/pcs)" />
                </div>
                <input type="text" data-field="viTriggers" value="${esc((lbl.viTriggers || []).join(', '))}" placeholder="Từ khóa nhận diện VI (cách nhau dấu phẩy)" title="Từ khóa Tiếng Việt giúp Tầng 1 & Copilot nhận diện đúng Label" style="font-size:11px; font-weight:500;" />
                <input type="text" data-field="notFor" value="${esc(lbl.notFor || '')}" placeholder="Không dùng khi... (phân biệt tránh nhầm)" title="Ghi chú phân biệt cho Copilot" style="font-size:10.5px; font-weight:500; opacity:0.86;" />
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:2px;">
                  <span style="font-size:10px; font-family:var(--font-mono); color:var(--text-dim);">
                    <b style="color:${COPILOT_TRACKS[lbl.copilotTrack]?.color || 'var(--accent)'};">${esc(lbl.copilotTrack || 'AS')}</b> · ${esc(lbl.id)}
                  </span>
                  <div style="display:flex; gap:4px;">
                    <button type="button" class="icon-action" data-dup-id="${lbl.id}" title="Nhân bản dòng này">Nhân bản</button>
                    ${
                      lbl.isCustom
                        ? `<button type="button" class="icon-action" style="color:var(--danger);" data-del-id="${lbl.id}">Xóa</button>`
                        : lbl.isOverridden
                        ? `<button type="button" class="icon-action" style="color:var(--amber);" data-del-id="${lbl.id}">↺ Gốc</button>`
                        : ''
                    }
                  </div>
                </div>
              </div>
              <textarea class="lib-lang-area" data-lang-code="vi" data-field="tplVi" placeholder="Câu thao tác Tiếng Việt...">${esc(lbl.templates?.vi || '')}</textarea>
              <textarea class="lib-lang-area" data-lang-code="zh" data-field="tplZh" placeholder="中文作业内容...">${esc(lbl.templates?.zh || '')}</textarea>
              <textarea class="lib-lang-area" data-lang-code="en" data-field="tplEn" placeholder="English operation text...">${esc(lbl.templates?.en || '')}</textarea>
            </div>`
              )
              .join('')
      }
    `;

    container.querySelectorAll('[data-row-id]').forEach((rowEl) => {
      const id = rowEl.dataset.rowId;
      const existing = allLabels.find((x) => x.id === id);
      if (!existing) return;

      const commitRow = () => {
        saveActionLabelUpdate(project, {
          ...existing,
          id,
          family: rowEl.querySelector('[data-field="family"]').value,
          shortName: {
            ...existing.shortName,
            vi: rowEl.querySelector('[data-field="shortVi"]').value
          },
          baseCtSec: rowEl.querySelector('[data-field="baseCtSec"]').value,
          perUnitCtSec: rowEl.querySelector('[data-field="perUnitCtSec"]').value,
          viTriggers: rowEl.querySelector('[data-field="viTriggers"]').value,
          notFor: rowEl.querySelector('[data-field="notFor"]').value,
          templates: {
            vi: rowEl.querySelector('[data-field="tplVi"]').value,
            zh: rowEl.querySelector('[data-field="tplZh"]').value,
            en: rowEl.querySelector('[data-field="tplEn"]').value
          }
        });
        this._recomputeBridgeIfLoaded();
        this._notifySaved();
      };

      rowEl.querySelectorAll('input, select, textarea').forEach((el) => {
        el.oninput = commitRow;
        el.onchange = commitRow;
        if (el.tagName === 'TEXTAREA') {
          el.onfocus = () => {
            this.lastFocusedInput = el;
          };
        }
      });
    });

    container.querySelectorAll('[data-dup-id]').forEach((btn) => {
      btn.onclick = () => {
        const src = allLabels.find((x) => x.id === btn.dataset.dupId);
        if (!src) return;
        const copy = createCustomActionLabel({
          family: src.family,
          shortVi: `${src.shortName.vi} (Bản sao)`,
          shortZh: src.shortName.zh,
          shortEn: src.shortName.en,
          templateVi: src.templates.vi,
          templateZh: src.templates.zh,
          templateEn: src.templates.en,
          viTriggers: src.viTriggers,
          notFor: src.notFor,
          baseCtSec: src.baseCtSec,
          perUnitCtSec: src.perUnitCtSec,
          defaultTool: src.defaultTool,
          focusTool: src.promptConfig?.focusTool
        });
        project.customActionLabels = project.customActionLabels || [];
        project.customActionLabels.unshift(copy);
        this._notifySaved();
        this.render();
      };
    });

    container.querySelectorAll('[data-del-id]').forEach((btn) => {
      btn.onclick = () => {
        resetOrDeleteActionLabel(project, btn.dataset.delId);
        this._recomputeBridgeIfLoaded();
        this._notifySaved();
        this.render();
      };
    });
  }

  _bindLabelsToolbarEvents() {
    const project = this.getProject();

    this.mountEl.querySelectorAll('[data-fam-pill]').forEach((btn) => {
      btn.onclick = () => {
        this.activeFamily = btn.dataset.famPill;
        this.render();
      };
    });

    const searchBox = this.mountEl.querySelector('#libSearchBox');
    if (searchBox) {
      searchBox.oninput = (e) => {
        this.searchQuery = e.target.value;
        this._renderLabelsTableRows();
      };
    }

    const btnAdd = this.mountEl.querySelector('#btnAddNewRow');
    if (btnAdd) {
      btnAdd.onclick = () => {
        const fam = this.activeFamily !== 'ALL' && this.activeFamily !== 'POLARITY' ? this.activeFamily : 'ASSEMBLY';
        const created = createCustomActionLabel({
          family: fam,
          shortVi: 'Thao tác mới',
          templateVi: '',
          templateZh: '',
          templateEn: '',
          baseCtSec: 2.0,
          perUnitCtSec: 0
        });
        project.customActionLabels = project.customActionLabels || [];
        project.customActionLabels.unshift(created);
        this._notifySaved();
        this.render();
        const firstRowInput = this.mountEl.querySelector(`[data-row-id="${created.id}"] [data-field="shortVi"]`);
        firstRowInput?.focus();
        firstRowInput?.select();
      };
    }

    this.mountEl.querySelectorAll('[data-insert-token]').forEach((btn) => {
      btn.onclick = () => {
        const token = btn.dataset.insertToken;
        const varDef = SYSTEM_VARIABLES.find((v) => v.token === token);
        const textAreaEl = this.lastFocusedInput || this.mountEl.querySelector('.lib-lang-area');
        if (!textAreaEl) return;

        const langCode = textAreaEl.dataset.langCode || 'vi';
        const snippet = varDef?.chipInsert?.[langCode] || `[[ {${token}}]]`;
        const start = textAreaEl.selectionStart ?? textAreaEl.value.length;
        const end = textAreaEl.selectionEnd ?? textAreaEl.value.length;
        textAreaEl.value = textAreaEl.value.slice(0, start) + snippet + textAreaEl.value.slice(end);
        textAreaEl.focus();
        const pos = start + snippet.length;
        textAreaEl.setSelectionRange(pos, pos);
        textAreaEl.dispatchEvent(new Event('input'));
      };
    });
  }

  // ==================== MODE 2: TRILINGUAL SHOP-FLOOR GLOSSARY (130+) ====================
  _renderGlossaryMode(bodyEl) {
    const project = this.getProject();
    const allTerms = getEffectiveGlossary(project);
    const customCount = allTerms.filter((t) => t.isCustom).length;

    const filterPills = [
      { id: 'ALL', label: `Tất cả (${allTerms.length})` },
      ...COPILOT_TRACK_ORDER.map((tid) => ({
        id: tid,
        label: `${tid} (${allTerms.filter((t) => t.track === tid).length})`
      })),
      { id: 'CUSTOM', label: `Tùy chỉnh (${customCount})` }
    ];

    const trackOpts = COPILOT_TRACK_ORDER.map((t) => `<option value="${t}">${t}</option>`).join('');

    bodyEl.innerHTML = `
      <div class="lib-win-toolbar">
        <div class="fam-pills">
          ${filterPills
            .map(
              (p) =>
                `<button type="button" class="fam-pill ${this.glossaryTrack === p.id ? 'active' : ''}" data-gl-track="${p.id}">${esc(p.label)}</button>`
            )
            .join('')}
        </div>
        <input id="glSearchBox" class="mini-input" style="width:240px; height:30px;" type="text" placeholder="Tìm thuật ngữ (VI / biến thể / ZH / EN)..." value="${esc(
          this.glossaryQuery
        )}" />
      </div>

      <div class="gl-add-bar">
        <select id="glNewTrack" class="mini-input" title="Nhóm công đoạn">${trackOpts}</select>
        <input id="glNewVi" class="mini-input" type="text" placeholder="Thuật ngữ Tiếng Việt chuẩn (vd: màng bảo vệ)" />
        <input id="glNewAliases" class="mini-input" type="text" placeholder="Biến thể hay gặp (cách nhau dấu phẩy)" />
        <input id="glNewZh" class="mini-input" type="text" placeholder="Tiếng Trung Giản thể (简体)" />
        <input id="glNewEn" class="mini-input" type="text" placeholder="English term" />
        <button id="btnAddGlossary" class="btn btn-accent btn-sm" type="button">+ Lưu từ điển</button>
      </div>

      <div id="glTableContainer" class="lib-table-scroll"></div>
    `;

    this._renderGlossaryRows();

    bodyEl.querySelectorAll('[data-gl-track]').forEach((btn) => {
      btn.onclick = () => {
        this.glossaryTrack = btn.dataset.glTrack;
        this._renderGlossaryMode(bodyEl);
      };
    });

    const searchEl = bodyEl.querySelector('#glSearchBox');
    if (searchEl) {
      searchEl.oninput = (e) => {
        this.glossaryQuery = e.target.value;
        this._renderGlossaryRows();
      };
    }

    bodyEl.querySelector('#btnAddGlossary').onclick = () => {
      const vi = bodyEl.querySelector('#glNewVi').value.trim();
      const zh = bodyEl.querySelector('#glNewZh').value.trim();
      const en = bodyEl.querySelector('#glNewEn').value.trim();
      const aliases = bodyEl.querySelector('#glNewAliases').value.trim();
      const track = bodyEl.querySelector('#glNewTrack').value;
      if (!vi || (!zh && !en)) {
        this._setStatus('Cần nhập Tiếng Việt và ít nhất 1 bản dịch Trung/Anh', true);
        return;
      }
      upsertCustomGlossaryTerm(project, { track, vi, zh, en, aliases });
      this._recomputeBridgeIfLoaded();
      this._notifySaved(`Đã lưu thuật ngữ "${vi}"`);
      this.render();
    };
  }

  _renderGlossaryRows() {
    const project = this.getProject();
    const container = this.mountEl.querySelector('#glTableContainer');
    if (!container) return;

    const allTerms = getEffectiveGlossary(project);
    const q = this.glossaryQuery.trim().toLowerCase();
    const filtered = allTerms.filter((t) => {
      if (this.glossaryTrack === 'CUSTOM' && !t.isCustom) return false;
      if (this.glossaryTrack !== 'ALL' && this.glossaryTrack !== 'CUSTOM' && t.track !== this.glossaryTrack) return false;
      if (!q) return true;
      return (
        t.vi.toLowerCase().includes(q) ||
        t.zh.toLowerCase().includes(q) ||
        t.en.toLowerCase().includes(q) ||
        (t.aliases || []).join(',').toLowerCase().includes(q)
      );
    });

    container.innerHTML = `
      <div class="gl-grid-hdr">
        <div>NHÓM</div>
        <div>TIẾNG VIỆT CHUẨN</div>
        <div>BIẾN THỂ / TỪ ĐỒNG NGHĨA</div>
        <div>TIẾNG TRUNG (简体)</div>
        <div>TIẾNG ANH (EN)</div>
        <div>TÁC VỤ</div>
      </div>
      ${
        filtered.length === 0
          ? `<div style="padding:28px; text-align:center; color:var(--text-muted);">Không có thuật ngữ khớp bộ lọc.</div>`
          : filtered
              .map(
                (t) => `
          <div class="gl-grid-row">
            <div><span class="cp-track-pill" style="background:${COPILOT_TRACKS[t.track]?.color || '#475569'};">${esc(t.track)}</span></div>
            <div style="font-weight:700; color:var(--text-main);">${esc(t.vi)} ${
                  t.isCustom ? '<span class="cp-custom-tag">Tùy chỉnh</span>' : ''
                }</div>
            <div style="font-size:11.5px; color:var(--text-muted);">${esc((t.aliases || []).join(', ') || '—')}</div>
            <div style="font-weight:600;">${esc(t.zh)}</div>
            <div>${esc(t.en)}</div>
            <div>
              ${
                t.isCustom
                  ? `<button type="button" class="icon-action" style="color:var(--danger);" data-del-gl="${esc(t.vi)}">Xóa</button>`
                  : `<span style="font-size:10.5px; color:var(--text-dim);">Chuẩn gốc</span>`
              }
            </div>
          </div>`
              )
              .join('')
      }
    `;

    container.querySelectorAll('[data-del-gl]').forEach((btn) => {
      btn.onclick = () => {
        deleteCustomGlossaryTerm(project, btn.dataset.delGl);
        this._recomputeBridgeIfLoaded();
        this._notifySaved('Đã xóa thuật ngữ tùy chỉnh');
        this.render();
      };
    });
  }

  // ==================== MODE 3: 6-TRACK COPILOT BRIDGE & 2-TIER FUNNEL ====================
  _renderCopilotBridgeMode(bodyEl) {
    const project = this.getProject();
    const st = this.bridgeState;
    const t1 = st.tier1;
    const merged = st.merged;

    const trackCardsHtml = COPILOT_TRACK_ORDER.map((tid) => {
      const info = COPILOT_TRACKS[tid];
      const lblCount = getActionLabelsByCopilotTrack(tid, project).primary.length;
      const needCount = t1 ? (t1.summary.needByTrackCounts[tid] || 0) : 0;
      return `
        <div class="cp-track-card">
          <div class="cp-track-card-top">
            <span class="cp-track-pill" style="background:${info.color};">${tid}</span>
            <span style="font-size:11px; color:var(--text-muted); font-weight:700;">${lblCount} mẫu</span>
          </div>
          <div class="cp-track-card-desc">${esc(info.labelVi)}</div>
          <div class="cp-track-card-actions">
            <button type="button" class="btn btn-sm" data-export-track="${tid}" title="Tải gói Instructions_${tid}.md + Library_${tid}.xlsx">
              Tải gói ${tid}
            </button>
            <button type="button" class="btn btn-sm" data-preview-track-md="${tid}" title="Xem trước & copy nội dung Instructions_${tid}.md">
              Xem .md
            </button>
            ${
              needCount > 0
                ? `<button type="button" class="btn btn-sm btn-accent" data-copy-track-batch="${tid}" title="Copy bảng lô ca khó phiên ${tid} để dán vào Copilot">
                     Copy lô (${needCount})
                   </button>`
                : ''
            }
          </div>
        </div>
      `;
    }).join('');

    const statsBarHtml = t1
      ? `
        <div class="cp-kpi-strip">
          <div class="cp-kpi-card">
            <span class="cp-kpi-lbl">Tệp VBA đang mở</span>
            <strong class="cp-kpi-val" style="font-size:12px;">${esc(st.fileName)}</strong>
            <span class="cp-kpi-sub">${st.extracted.sheetCount} sheet · ${t1.summary.total} ô nội dung</span>
          </div>
          <div class="cp-kpi-card is-ok">
            <span class="cp-kpi-lbl">Tầng 1 tự chốt (Offline)</span>
            <strong class="cp-kpi-val">${t1.summary.autoPassCount} ô (${t1.summary.autoPassRate}%)</strong>
            <span class="cp-kpi-sub">Không cần gọi Copilot</span>
          </div>
          <div class="cp-kpi-card is-warn">
            <span class="cp-kpi-lbl">Cần 6 phiên Copilot</span>
            <strong class="cp-kpi-val">${t1.summary.needCopilotCount} ô</strong>
            <span class="cp-kpi-sub">Bấm nút Copy lô ở các thẻ bên trên</span>
          </div>
          <div class="cp-kpi-card ${merged?.stats.errorCount > 0 ? 'is-err' : 'is-ok'}">
            <span class="cp-kpi-lbl">Kết quả QA Gate</span>
            <strong class="cp-kpi-val">${merged?.stats.passCount || 0} Xanh · ${merged?.stats.warnCount || 0} Vàng · ${merged?.stats.errorCount || 0} Đỏ</strong>
            <span class="cp-kpi-sub">Chờ Copilot: ${merged?.stats.pendingCount || 0} ô</span>
          </div>
        </div>
      `
      : '';

    bodyEl.innerHTML = `
      <div class="cp-bridge-scroll">
        <!-- Section 1: 6 Specialist Training Packs -->
        <section class="cp-section">
          <div class="cp-section-head">
            <div>
              <div class="cp-section-title">1. Xuất gói đào tạo 6 phiên Copilot chuyên biệt (SMT · HI · TU · AS · TEST · PK)</div>
              <div class="cp-section-sub">Mỗi phiên gồm 1 tệp Instructions Tiếng Việt (đủ Bối cảnh · Mục tiêu · Nhiệm vụ chuẩn 3 vùng dữ liệu · Bảng 8 cột · Ví dụ kèm câu thành phẩm) + 1 tệp Excel phẳng 5 sheet.</div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap;">
              <button id="btnPreviewPlaybook" type="button" class="btn btn-sm">Xem Playbook .md</button>
              <button id="btnExportBench20" type="button" class="btn btn-sm">Bộ test 20 câu (.xlsx)</button>
              <button id="btnExportAll6Packs" type="button" class="btn btn-sm btn-accent">Tải trọn bộ 6 gói (.ZIP)</button>
            </div>
          </div>
          <div class="cp-track-grid">${trackCardsHtml}</div>
          ${
            st.previewMd
              ? `
            <div class="cp-md-preview-box">
              <div class="cp-md-preview-head">
                <div>
                  <strong>${esc(st.previewMd.title)}</strong>
                  <span style="margin-left:8px; font-size:11px; color:var(--text-muted);">${st.previewMd.content.length.toLocaleString('en-US')} ký tự</span>
                </div>
                <div style="display:flex; gap:6px;">
                  <button id="btnCopyPreviewMd" type="button" class="btn btn-sm btn-accent">Copy toàn bộ .md</button>
                  <button id="btnClosePreviewMd" type="button" class="btn btn-sm">Đóng ✕</button>
                </div>
              </div>
              <textarea class="cp-md-preview-area" readonly>${esc(st.previewMd.content)}</textarea>
            </div>
          `
              : ''
          }
        </section>

        <!-- Section 2: 2-Tier Funnel on VBA .xlsx -->
        <section class="cp-section">
          <div class="cp-section-head">
            <div>
              <div class="cp-section-title">2. Phễu 2 Tầng rút gọn &amp; kiểm QA file MOI .xlsx từ VBA Tool</div>
              <div class="cp-section-sub">Nạp file .xlsx ➔ Tầng 1 tự chốt &amp; lọc sạch BOM PN / Spec / tọa độ PCB ➔ Copy lô ca khó gửi đúng phiên Copilot ➔ Dán bảng 8 cột về để biên dịch 3 ngôn ngữ &amp; ghi ngược giữ nguyên 100% ảnh.</div>
            </div>
            <div style="display:flex; gap:8px; align-items:center;">
              <button id="btnPickVbaXlsx" type="button" class="btn btn-sm btn-accent">Chọn file .xlsx từ VBA Tool</button>
              <input id="fileVbaXlsx" type="file" accept=".xlsx" hidden />
              ${
                merged && merged.compiledMap.size > 0
                  ? `<button id="btnInjectVbaXlsx" type="button" class="btn btn-sm btn-library">Xuất .xlsx hoàn chỉnh (${merged.compiledMap.size} ô)</button>`
                  : ''
              }
            </div>
          </div>

          ${statsBarHtml}

          ${
            st.extracted
              ? `
            <div class="cp-paste-panel">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                <label for="cpPasteArea" style="font-size:12px; font-weight:700;">
                  Dán kết quả bảng 8 cột từ các phiên Copilot (có thể dán nối tiếp nhiều phiên vào cùng ô):
                </label>
                <div style="display:flex; gap:6px;">
                  <button id="btnClearPaste" type="button" class="btn btn-sm">Xóa ô dán</button>
                  <button id="btnMergeAudit" type="button" class="btn btn-sm btn-accent">Hợp nhất &amp; Kiểm QA</button>
                </div>
              </div>
              <textarea id="cpPasteArea" class="cp-paste-area" placeholder="| BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi |">${esc(
                st.pastedCopilotText
              )}</textarea>
            </div>

            <div class="cp-qa-toolbar">
              <div class="fam-pills">
                ${[
                  { id: 'ALL', lbl: `Tất cả (${merged?.stats.total || 0})` },
                  { id: 'error', lbl: `Đỏ - Lỗi (${merged?.stats.errorCount || 0})` },
                  { id: 'warn', lbl: `Vàng - Cảnh báo (${merged?.stats.warnCount || 0})` },
                  { id: 'pass', lbl: `Xanh - Đạt (${merged?.stats.passCount || 0})` },
                  { id: 'pending', lbl: `Chờ Copilot (${merged?.stats.pendingCount || 0})` }
                ]
                  .map(
                    (f) =>
                      `<button type="button" class="fam-pill ${st.qaFilter === f.id ? 'active' : ''}" data-qa-filter="${f.id}">${esc(f.lbl)}</button>`
                  )
                  .join('')}
              </div>
              ${
                st.quickDictWord
                  ? `<div class="cp-quick-dict-bar">
                       <span>Thêm vào Từ điển: <b>${esc(st.quickDictWord.wordVi)}</b></span>
                       <input id="qdZh" class="mini-input" style="width:130px;" placeholder="Tiếng Trung (简体)" />
                       <input id="qdEn" class="mini-input" style="width:140px;" placeholder="English" />
                       <button id="btnSaveQuickDict" type="button" class="btn btn-sm btn-accent">Lưu &amp; Dịch lại</button>
                       <button id="btnCancelQuickDict" type="button" class="btn btn-sm">Hủy</button>
                     </div>`
                  : ''
              }
            </div>

            <div id="cpQaTableMount" class="cp-qa-list"></div>
          `
              : `
            <div id="cpDropZone" class="cp-drop-zone">
              <div style="font-size:14px; font-weight:800;">Kéo thả hoặc chọn file MOI .xlsx (từ VBA Tool) vào đây</div>
              <div style="font-size:12px; color:var(--text-muted);">Xử lý 100% nội bộ trên trình duyệt — tự đọc toàn bộ TextBox, lọc ca dễ ở Tầng 1 và chia lô ca khó cho 6 phiên Copilot.</div>
            </div>
          `
          }
        </section>
      </div>
    `;

    this._bindCopilotBridgeEvents(bodyEl);
    if (st.extracted) {
      this._renderQaRows(bodyEl.querySelector('#cpQaTableMount'));
    }
  }

  _renderQaRows(mountEl) {
    if (!mountEl || !this.bridgeState.merged) return;
    const project = this.getProject();
    const st = this.bridgeState;
    const items = st.merged.items.filter((it) => {
      if (st.qaFilter === 'ALL') return true;
      return it.qa.severity === st.qaFilter;
    });

    if (items.length === 0) {
      mountEl.innerHTML = `<div style="padding:20px; text-align:center; color:var(--text-muted);">Không có dòng nào thuộc bộ lọc hiện tại.</div>`;
      return;
    }

    mountEl.innerHTML = items
      .map((it) => {
        const sev = it.qa.severity;
        const sevLabel =
          sev === 'error'
            ? 'LỖI ĐỎ'
            : sev === 'warn'
            ? 'CẢNH BÁO'
            : sev === 'pending'
            ? 'CHỜ COPILOT'
            : 'QA PASS';
        const flagsHtml = (it.qa.qaFlags || [])
          .map((f) => `<span class="cp-qa-flag is-${sev}">${esc(f)}</span>`)
          .join('');

        const missingHtml =
          it.qa.missingTokens?.length > 0
            ? `<div class="cp-qa-detail is-err">Thiếu mã ảnh P.X.Y / số lượng / trạng thái bắt buộc: <b>${esc(it.qa.missingTokens.join(', '))}</b></div>`
            : '';

        const forbiddenHtml =
          it.qa.forbiddenLeaks?.length > 0
            ? `<div class="cp-qa-detail is-err">Còn lọt BOM PN / thông số thiết bị / tọa độ PCB vào câu chữ: <b>${esc(it.qa.forbiddenLeaks.join(', '))}</b></div>`
            : '';

        const strippedNoteItems = [
          ...(it.qa.strippedSpecs || []).map((s) => `Spec: ${s}`),
          ...(it.qa.strippedBomPns || []).map((p) => `PN: ${p}`)
        ];
        const strippedNoteHtml =
          strippedNoteItems.length > 0
            ? `<div class="cp-qa-detail is-info">Đã lọc khỏi câu chữ (đối chiếu bảng Tool/Spec &amp; BOM đáy trang): <b>${esc(strippedNoteItems.join(' · '))}</b></div>`
            : '';

        const leakedButtonsHtml =
          it.qa.leakedViWords?.length > 0
            ? `<div class="cp-qa-detail is-warn">Từ Tiếng Việt lọt sang EN/ZH: ${it.qa.leakedViWords
                .map(
                  (w) =>
                    `<button type="button" class="cp-inline-fix-btn" data-add-dict-word="${esc(w)}" data-box-id="${esc(
                      it.boxId
                    )}">+ Lưu Từ điển: "${esc(w)}"</button>`
                )
                .join(' ')}</div>`
            : '';

        const tradBtnHtml =
          it.qa.tradZhChars?.length > 0
            ? `<div class="cp-qa-detail is-warn">Phát hiện chữ Phồn thể (${it.qa.tradZhChars
                .map((c) => `${c.trad}→${c.simp}`)
                .join(', ')}): <button type="button" class="cp-inline-fix-btn" data-fix-trad-box="${esc(
                it.boxId
              )}">Đổi sang Giản thể</button></div>`
            : '';

        const customSaveHtml = it.qa.qaFlags?.includes('CUSTOM_REVIEW')
          ? `<div class="cp-qa-detail is-warn">Câu ngoài mẫu chuẩn (CUSTOM): <button type="button" class="cp-inline-fix-btn" data-save-custom-lbl="${esc(
              it.boxId
            )}">+ Lưu thành Label mới</button></div>`
          : '';

        return `
          <div class="cp-qa-row is-${sev}">
            <div class="cp-qa-row-head">
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                <span class="cp-box-id">${esc(it.boxId)}</span>
                <span class="cp-track-pill" style="background:${COPILOT_TRACKS[it.track]?.color || '#475569'};">${esc(it.track)}</span>
                <span class="cp-src-badge">${it.source === 'TIER1_AUTO' ? 'Tầng 1 tự chốt' : it.source === 'COPILOT' ? 'Copilot' : 'Chờ dán'}</span>
                <span class="cp-sev-badge is-${sev}">${sevLabel}</span>
                ${flagsHtml}
              </div>
              <span style="font-size:11px; color:var(--text-muted);">${esc(it.sheetName)} (${esc(it.stationCode)})</span>
            </div>
            <div class="cp-qa-cols">
              <div class="cp-qa-col">
                <div class="cp-qa-col-title">Gốc VBA (Raw_VI)</div>
                <div class="cp-qa-raw">${esc(it.rawVi || '(trống)')}</div>
              </div>
              <div class="cp-qa-col">
                <div class="cp-qa-col-title">Bản biên dịch 3 ngôn ngữ (VI · EN · ZH 简体)</div>
                <div class="cp-qa-out">
                  <div><b>VI:</b> ${esc(it.compiled.byLang.vi || '—')}</div>
                  <div><b>EN:</b> ${esc(it.compiled.byLang.en || '—')}</div>
                  <div><b>ZH:</b> ${esc(it.compiled.byLang.zh || '—')}</div>
                </div>
              </div>
            </div>
            ${missingHtml}${forbiddenHtml}${leakedButtonsHtml}${tradBtnHtml}${customSaveHtml}${strippedNoteHtml}
          </div>
        `;
      })
      .join('');

    mountEl.querySelectorAll('[data-add-dict-word]').forEach((btn) => {
      btn.onclick = () => {
        this.bridgeState.quickDictWord = {
          wordVi: btn.dataset.addDictWord,
          boxId: btn.dataset.boxId
        };
        this.render();
        setTimeout(() => this.mountEl.querySelector('#qdZh')?.focus(), 30);
      };
    });

    mountEl.querySelectorAll('[data-fix-trad-box]').forEach((btn) => {
      btn.onclick = () => {
        const target = this.bridgeState.merged?.compiledMap.get(btn.dataset.fixTradBox);
        if (!target) return;
        target.compiled.byLang.zh = normalizeTraditionalToSimplifiedZh(target.compiled.byLang.zh || '');
        target.qa.tradZhChars = [];
        target.qa.qaFlags = target.qa.qaFlags.filter((f) => f !== 'TRAD_ZH_LEAK');
        if (target.qa.qaFlags.length === 0) {
          target.qa.qaFlags.push('QA_PASS');
          target.qa.severity = 'pass';
        }
        this._setStatus(`Đã chuẩn hóa chữ Giản thể cho ${btn.dataset.fixTradBox}`);
        this.render();
      };
    });

    mountEl.querySelectorAll('[data-save-custom-lbl]').forEach((btn) => {
      btn.onclick = () => {
        const target = this.bridgeState.merged?.compiledMap.get(btn.dataset.saveCustomLbl);
        if (!target) return;
        const trackFam = COPILOT_TRACKS[target.track]?.families?.[0] || 'ASSEMBLY';
        const created = createCustomActionLabel({
          family: trackFam,
          copilotTrack: target.track,
          shortVi: (target.compiled.byLang.vi || 'Thao tác mới').slice(0, 34),
          templateVi: target.compiled.byLang.vi || '',
          templateZh: target.compiled.byLang.zh || '',
          templateEn: target.compiled.byLang.en || '',
          viTriggers: [(target.compiled.byLang.vi || '').split(/[.,;]/)[0].trim().toLowerCase()]
        });
        project.customActionLabels = project.customActionLabels || [];
        project.customActionLabels.unshift(created);
        this._notifySaved(`Đã lưu Label mới ${created.id}`);
        this.focusLabelId(created.id);
      };
    });
  }

  _bindCopilotBridgeEvents(bodyEl) {
    const project = this.getProject();
    const st = this.bridgeState;

    bodyEl.querySelectorAll('[data-export-track]').forEach((btn) => {
      btn.onclick = async () => {
        const tid = btn.dataset.exportTrack;
        try {
          const res = await exportSingleTrackCopilotPack(tid, project);
          this._setStatus(`Đã xuất ${res.fileName}`);
        } catch (err) {
          this._setStatus(`Lỗi xuất gói ${tid}: ${err.message}`, true);
        }
      };
    });

    bodyEl.querySelectorAll('[data-preview-track-md]').forEach((btn) => {
      btn.onclick = () => {
        const tid = btn.dataset.previewTrackMd;
        st.previewMd = {
          title: `Instructions_${tid}.md`,
          content: buildTrackInstructionsMd(tid, project)
        };
        this.render();
      };
    });

    const btnPrevPb = bodyEl.querySelector('#btnPreviewPlaybook');
    if (btnPrevPb) {
      btnPrevPb.onclick = () => {
        st.previewMd = {
          title: '00_Playbook_Van_Hanh_Copilot.md',
          content: buildCopilotPlaybookMd()
        };
        this.render();
      };
    }

    const btnCopyPrev = bodyEl.querySelector('#btnCopyPreviewMd');
    if (btnCopyPrev && st.previewMd) {
      btnCopyPrev.onclick = async () => {
        try {
          await navigator.clipboard.writeText(st.previewMd.content);
          this._setStatus(`Đã copy ${st.previewMd.title} vào clipboard`);
        } catch {
          this._setStatus('Trình duyệt chặn clipboard tự động — dùng Ctrl+A rồi Ctrl+C trong khung xem trước', true);
        }
      };
    }

    const btnClosePrev = bodyEl.querySelector('#btnClosePreviewMd');
    if (btnClosePrev) {
      btnClosePrev.onclick = () => {
        st.previewMd = null;
        this.render();
      };
    }

    const btnAll6 = bodyEl.querySelector('#btnExportAll6Packs');
    if (btnAll6) {
      btnAll6.onclick = async () => {
        try {
          const res = await exportAllSixCopilotPacksZip(project);
          this._setStatus(`Đã xuất ${res.fileName} (${res.entryCount} tệp)`);
        } catch (err) {
          this._setStatus(`Lỗi xuất gói tổng: ${err.message}`, true);
        }
      };
    }

    const btnBench = bodyEl.querySelector('#btnExportBench20');
    if (btnBench) {
      btnBench.onclick = async () => {
        try {
          const res = await exportBenchmark20Xlsx(project);
          this._setStatus(`Đã xuất ${res.fileName}`);
        } catch (err) {
          this._setStatus(`Lỗi xuất bộ test: ${err.message}`, true);
        }
      };
    }

    bodyEl.querySelectorAll('[data-copy-track-batch]').forEach((btn) => {
      btn.onclick = async () => {
        const tid = btn.dataset.copyTrackBatch;
        const list = st.tier1?.needCopilotByTrack?.[tid] || [];
        const payload = formatTrackBatchForCopilot(list, tid);
        try {
          await navigator.clipboard.writeText(payload);
          this._setStatus(`Đã copy lô phiên ${tid} (${list.length} ô) vào clipboard`);
        } catch {
          this._setStatus(`Đã tạo lô phiên ${tid} (${list.length} ô) — trình duyệt chặn clipboard tự động`, true);
        }
      };
    });

    const loadVbaFile = async (file) => {
      if (!file) return;
      try {
        const ab = await file.arrayBuffer();
        const bytes = new Uint8Array(ab);
        const extracted = await extractTextBoxesFromVbaXlsx(bytes, file.name, project);
        const tier1 = analyzeExtractedBoxesTier1(extracted.boxes, project);
        const merged = compileAndAuditMergedBoxes(extracted.boxes, tier1, '', project);
        st.fileName = file.name;
        st.rawBytes = bytes;
        st.extracted = extracted;
        st.tier1 = tier1;
        st.pastedCopilotText = '';
        st.merged = merged;
        st.qaFilter = 'ALL';
        st.quickDictWord = null;
        this._setStatus(`Đã phân tích ${extracted.boxes.length} ô (Tầng 1 tự chốt ${tier1.summary.autoPassRate}%)`);
        this.render();
      } catch (err) {
        this._setStatus(`Lỗi đọc file .xlsx: ${err.message}`, true);
      }
    };

    const fileInp = bodyEl.querySelector('#fileVbaXlsx');
    const btnPick = bodyEl.querySelector('#btnPickVbaXlsx');
    if (btnPick && fileInp) {
      btnPick.onclick = () => fileInp.click();
      fileInp.onchange = (e) => {
        const f = e.target.files?.[0];
        if (f) loadVbaFile(f);
        e.target.value = '';
      };
    }

    const dropZone = bodyEl.querySelector('#cpDropZone');
    if (dropZone) {
      dropZone.onclick = () => fileInp?.click();
      dropZone.ondragover = (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
      };
      dropZone.ondragleave = () => dropZone.classList.remove('drag-over');
      dropZone.ondrop = (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        const f = e.dataTransfer?.files?.[0];
        if (f) loadVbaFile(f);
      };
    }

    const pasteArea = bodyEl.querySelector('#cpPasteArea');
    if (pasteArea) {
      pasteArea.oninput = () => {
        st.pastedCopilotText = pasteArea.value;
      };
    }

    const btnClearPaste = bodyEl.querySelector('#btnClearPaste');
    if (btnClearPaste) {
      btnClearPaste.onclick = () => {
        st.pastedCopilotText = '';
        this._recomputeBridgeIfLoaded();
        this.render();
      };
    }

    const btnMerge = bodyEl.querySelector('#btnMergeAudit');
    if (btnMerge) {
      btnMerge.onclick = () => {
        if (pasteArea) st.pastedCopilotText = pasteArea.value;
        this._recomputeBridgeIfLoaded();
        const stats = st.merged?.stats;
        this._setStatus(
          `QA Gate hoàn tất: ${stats?.passCount || 0} Xanh · ${stats?.warnCount || 0} Vàng · ${stats?.errorCount || 0} Đỏ`
        );
        this.render();
      };
    }

    bodyEl.querySelectorAll('[data-qa-filter]').forEach((btn) => {
      btn.onclick = () => {
        st.qaFilter = btn.dataset.qaFilter;
        this.render();
      };
    });

    const btnSaveQd = bodyEl.querySelector('#btnSaveQuickDict');
    if (btnSaveQd && st.quickDictWord) {
      btnSaveQd.onclick = () => {
        const zh = bodyEl.querySelector('#qdZh')?.value.trim() || '';
        const en = bodyEl.querySelector('#qdEn')?.value.trim() || '';
        if (!zh && !en) {
          this._setStatus('Nhập ít nhất Tiếng Trung hoặc Tiếng Anh cho thuật ngữ', true);
          return;
        }
        const targetBox = st.extracted?.boxes.find((b) => b.boxId === st.quickDictWord.boxId);
        upsertCustomGlossaryTerm(project, {
          track: targetBox?.track || 'AS',
          vi: st.quickDictWord.wordVi,
          zh,
          en,
          aliases: []
        });
        const savedWord = st.quickDictWord.wordVi;
        st.quickDictWord = null;
        this._recomputeBridgeIfLoaded();
        this._notifySaved(`Đã bổ sung "${savedWord}" vào Từ điển & biên dịch lại`);
        this.render();
      };
    }

    const btnCancelQd = bodyEl.querySelector('#btnCancelQuickDict');
    if (btnCancelQd) {
      btnCancelQd.onclick = () => {
        st.quickDictWord = null;
        this.render();
      };
    }

    const btnInject = bodyEl.querySelector('#btnInjectVbaXlsx');
    if (btnInject) {
      btnInject.onclick = async () => {
        if (!st.rawBytes || !st.extracted || !st.merged) return;
        try {
          const { blob, injectedCount } = await injectCompiledTextBoxesIntoVbaXlsx(
            st.rawBytes,
            st.extracted.boxes,
            st.merged.compiledMap,
            project
          );
          const outName = st.fileName.replace(/\.xlsx$/i, '') + '_MOI_Clean.xlsx';
          triggerDownloadBlob(blob, outName);
          this._setStatus(`Đã xuất ${outName} (ghi ngược ${injectedCount} ô, giữ 100% ảnh gốc)`);
        } catch (err) {
          this._setStatus(`Lỗi ghi ngược .xlsx: ${err.message}`, true);
        }
      };
    }
  }
}
