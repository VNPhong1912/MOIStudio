/**
 * libraryWindow.js
 * Shared interactive 3-Language (Tiếng Việt · Tiếng Trung · Tiếng Anh) Library Window component.
 * Powers BOTH:
 *  1. The instant popup <dialog> window inside index.html
 *  2. The detachable separate OS browser window (library.html) synced live via BroadcastChannel!
 */

import {
  SYSTEM_VARIABLES,
  STATION_FAMILIES,
  getAllEffectiveActionLabels,
  saveActionLabelUpdate,
  resetOrDeleteActionLabel,
  createCustomActionLabel,
  getEffectivePolarityOptions,
  savePolarityOverride,
  resetPolarityOverride
} from '../core/labelRegistry.js';

import { saveGlobalLibraryFromProject } from '../storage/idbStore.js';

export const LIB_SYNC_CHANNEL = 'moi_studio_lib_sync_v1';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LibraryWindowController {
  constructor(mountEl, { getProject, onLibraryMutated, onClose = null, allowPopout = true }) {
    this.mountEl = mountEl;
    this.getProject = getProject;
    this.onLibraryMutated = onLibraryMutated;
    this.onClose = onClose;
    this.allowPopout = allowPopout;

    this.activeFamily = 'ALL'; // 'ALL' | familyId | 'POLARITY'
    this.searchQuery = '';
    this.lastFocusedInput = null;
    this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(LIB_SYNC_CHANNEL) : null;
  }

  focusLabelId(actionLabelId) {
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

  _notifySaved() {
    const project = this.getProject();
    saveGlobalLibraryFromProject(project).catch(() => {});
    this.channel?.postMessage({ type: 'LIB_UPDATED', ts: Date.now() });
    this.onLibraryMutated?.();
    const statusEl = this.mountEl.querySelector('#libSyncStatus');
    if (statusEl) {
      statusEl.textContent = 'Đã lưu & đồng bộ tức thì';
    }
  }

  render() {
    const project = this.getProject();
    if (!project) return;

    const allLabels = getAllEffectiveActionLabels(project);

    const famButtons = [
      { id: 'ALL', label: `Tất cả (${allLabels.length})` },
      ...Object.values(STATION_FAMILIES).map((f) => ({
        id: f.id,
        label: f.id === 'HI_DIP' ? 'HI / DIP' : f.id === 'VI_TU' ? 'VI / Bổ hàn' : f.nameVi.split('(')[0].trim()
      })),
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

    this.mountEl.innerHTML = `
      <div class="lib-win-shell">
        <!-- Window Title Bar -->
        <div class="lib-win-header">
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="brand-badge">LIB</span>
            <div>
              <div style="font-weight:800; font-size:14.5px;">Cửa Sổ Thư Viện Nội Dung &amp; Bản Dịch (Việt · Trung · Anh)</div>
              <div style="font-size:11.5px; color:var(--text-muted);">Tự soạn hoặc dán trực tiếp nội dung 3 ngôn ngữ — tự động phối hợp với Khoanh vị trí, Mã liệu BOM và C.T.</div>
            </div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <span id="libSyncStatus" style="font-size:11.5px; color:var(--ok); font-weight:700;">Sẵn sàng</span>
            <button id="btnLibExport" class="btn btn-sm" type="button">Xuất JSON</button>
            <button id="btnLibImport" class="btn btn-sm" type="button">Nhập JSON</button>
            <input id="fileLibImport" type="file" accept=".json" hidden />
            ${
              this.allowPopout
                ? `<button id="btnLibPopout" class="btn btn-sm btn-library" type="button" title="Tách thành một cửa sổ trình duyệt độc lập (tiện dùng 2 màn hình hoặc copy từ Excel)">
                     Tách cửa sổ riêng ↗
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

        <!-- Filter & Add Row Bar -->
        <div class="lib-win-toolbar">
          <div class="fam-pills">${pillsHtml}</div>
          <div style="display:flex; align-items:center; gap:8px;">
            <input id="libSearchBox" class="mini-input" style="width:210px; height:30px;" type="text" placeholder="Tìm Label hoặc câu chữ..." value="${esc(
              this.searchQuery
            )}" />
            ${
              this.activeFamily !== 'POLARITY'
                ? `<button id="btnAddNewRow" class="btn btn-accent btn-sm" style="height:30px;" type="button">+ Thêm dòng Label mới</button>`
                : ''
            }
          </div>
        </div>

        <!-- Sticky Variable Insertion Helper -->
        <div class="var-insert-strip">
          <span style="color:var(--text-muted); font-weight:600;">Chèn biến phối hợp hệ thống vào vị trí con trỏ:</span>
          ${varButtonsHtml}
          <span style="color:var(--text-dim); margin-left:auto;">Mẹo: Nếu không nhập biến trên ảnh, cặp ngoặc quanh biến sẽ tự ẩn sạch.</span>
        </div>

        <!-- 4-Column Spreadsheet Table -->
        <div id="libTableContainer" class="lib-table-scroll"></div>
      </div>
    `;

    this._renderTableRows();
    this._bindToolbarEvents();
  }

  _renderTableRows() {
    const project = this.getProject();
    const container = this.mountEl.querySelector('#libTableContainer');
    if (!container) return;

    if (this.activeFamily === 'POLARITY') {
      const polMap = getEffectivePolarityOptions(project);
      const rows = Object.values(polMap).filter((p) => p.id !== 'NONE');

      container.innerHTML = `
        <div class="lib-grid-hdr">
          <div>TÊN HIỂN THỊ CỰC TÍNH</div>
          <div>CỤM TỪ TIẾNG VIỆT (VI)</div>
          <div>CỤM TỪ TIẾNG TRUNG (ZH)</div>
          <div>CỤM TỪ TIẾNG ANH (EN)</div>
        </div>
        ${rows
          .map(
            (p) => `
          <div class="lib-grid-row" data-pol-row="${p.id}">
            <div class="lib-meta-cell">
              <input type="text" data-pol-field="label" value="${esc(p.label)}" />
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <span style="font-size:10.5px; color:var(--text-dim); font-family:var(--font-mono);">${p.id}</span>
                ${
                  p.isOverridden
                    ? `<button type="button" class="icon-action" data-reset-pol="${p.id}" style="color:var(--amber);">↺ Khôi phục</button>`
                    : ''
                }
              </div>
            </div>
            <textarea class="lib-lang-area" data-pol-field="vi">${esc(p.text.vi)}</textarea>
            <textarea class="lib-lang-area" data-pol-field="zh">${esc(p.text.zh)}</textarea>
            <textarea class="lib-lang-area" data-pol-field="en">${esc(p.text.en)}</textarea>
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
            inp.onfocus = () => { this.lastFocusedInput = inp; };
          }
        });
      });

      container.querySelectorAll('[data-reset-pol]').forEach((btn) => {
        btn.onclick = () => {
          resetPolarityOverride(project, btn.dataset.resetPol);
          this._notifySaved();
          this._renderTableRows();
        };
      });
      return;
    }

    // Standard Action Labels 4-Column Direct Table
    const allLabels = getAllEffectiveActionLabels(project);
    const q = this.searchQuery.trim().toLowerCase();
    const filtered = allLabels.filter((lbl) => {
      if (this.activeFamily !== 'ALL' && lbl.family !== this.activeFamily) return false;
      if (!q) return true;
      return (
        lbl.shortName.vi.toLowerCase().includes(q) ||
        (lbl.templates.vi || '').toLowerCase().includes(q) ||
        (lbl.templates.zh || '').toLowerCase().includes(q) ||
        (lbl.templates.en || '').toLowerCase().includes(q)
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
        <div>LABEL &amp; HỌ CÔNG ĐOẠN</div>
        <div>BẢN TIẾNG VIỆT (VI)</div>
        <div>BẢN TIẾNG TRUNG (ZH)</div>
        <div>BẢN TIẾNG ANH (EN)</div>
      </div>
      ${
        filtered.length === 0
          ? `<div style="padding:32px; text-align:center; color:var(--text-muted);">Không tìm thấy Label phù hợp. Bấm "+ Thêm dòng Label mới" để tạo.</div>`
          : filtered
              .map(
                (lbl) => `
            <div class="lib-grid-row" data-row-id="${lbl.id}">
              <div class="lib-meta-cell">
                <input type="text" data-field="shortVi" value="${esc(lbl.shortName.vi)}" placeholder="Tên Label..." />
                <div style="display:grid; grid-template-columns:1fr 68px; gap:5px;">
                  <select data-field="family">${famOptsFor(lbl.family)}</select>
                  <input type="number" step="0.1" min="0" data-field="baseCtSec" value="${lbl.baseCtSec ?? 2.0}" title="Định mức C.T. cơ sở (giây)" />
                </div>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-top:2px;">
                  <span style="font-size:10px; color:${lbl.isCustom ? 'var(--accent)' : lbl.isOverridden ? 'var(--amber)' : 'var(--text-dim)'}; font-weight:700;">
                    ${lbl.isCustom ? 'Tự tạo' : lbl.isOverridden ? 'Đã sửa' : 'Mẫu sẵn'}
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
              <textarea class="lib-lang-area" data-field="tplVi" placeholder="Nhập nội dung Tiếng Việt...">${esc(lbl.templates?.vi || '')}</textarea>
              <textarea class="lib-lang-area" data-field="tplZh" placeholder="输入中文内容...">${esc(lbl.templates?.zh || '')}</textarea>
              <textarea class="lib-lang-area" data-field="tplEn" placeholder="Enter English instruction...">${esc(lbl.templates?.en || '')}</textarea>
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
          templates: {
            vi: rowEl.querySelector('[data-field="tplVi"]').value,
            zh: rowEl.querySelector('[data-field="tplZh"]').value,
            en: rowEl.querySelector('[data-field="tplEn"]').value
          }
        });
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
          shortVi: `${src.shortName.vi} (Mới)`,
          templateVi: src.templates.vi,
          templateZh: src.templates.zh,
          templateEn: src.templates.en,
          baseCtSec: src.baseCtSec,
          perUnitCtSec: src.perUnitCtSec,
          defaultTool: src.defaultTool,
          focusTool: src.promptConfig?.focusTool
        });
        project.customActionLabels = project.customActionLabels || [];
        project.customActionLabels.unshift(copy);
        this._notifySaved();
        this._renderTableRows();
      };
    });

    container.querySelectorAll('[data-del-id]').forEach((btn) => {
      btn.onclick = () => {
        resetOrDeleteActionLabel(project, btn.dataset.delId);
        this._notifySaved();
        this._renderTableRows();
      };
    });
  }

  _bindToolbarEvents() {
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
        this._renderTableRows();
      };
    }

    const btnAdd = this.mountEl.querySelector('#btnAddNewRow');
    if (btnAdd) {
      btnAdd.onclick = () => {
        const fam = this.activeFamily !== 'ALL' && this.activeFamily !== 'POLARITY' ? this.activeFamily : 'HI_DIP';
        const created = createCustomActionLabel({
          family: fam,
          shortVi: 'Label mới',
          templateVi: '',
          templateZh: '',
          templateEn: '',
          baseCtSec: 2.0
        });
        project.customActionLabels = project.customActionLabels || [];
        project.customActionLabels.unshift(created);
        this._notifySaved();
        this._renderTableRows();
        const firstRowInput = this.mountEl.querySelector(`[data-row-id="${created.id}"] [data-field="shortVi"]`);
        firstRowInput?.focus();
        firstRowInput?.select();
      };
    }

    // 1-Click Variable Insertion into last focused VI / ZH / EN textarea
    this.mountEl.querySelectorAll('[data-insert-token]').forEach((btn) => {
      btn.onclick = () => {
        const token = btn.dataset.insertToken;
        const ta = this.lastFocusedInput || this.mountEl.querySelector('.lib-lang-area');
        if (!ta) return;
        const snippet = token === 'partCode' || token === 'toolSpec' || token === 'polarityText'
          ? `({${token}})`
          : `{${token}}`;
        const start = ta.selectionStart ?? ta.value.length;
        const end = ta.selectionEnd ?? ta.value.length;
        ta.value = ta.value.slice(0, start) + snippet + ta.value.slice(end);
        ta.focus();
        const pos = start + snippet.length;
        ta.setSelectionRange(pos, pos);
        ta.dispatchEvent(new Event('input'));
      };
    });

    this.mountEl.querySelector('#btnLibExport').onclick = () => {
      const payload = {
        type: 'MOI_STUDIO_LIBRARY_V1',
        exportedAt: new Date().toISOString(),
        labelOverrides: project.labelOverrides || {},
        polarityOverrides: project.polarityOverrides || {},
        customActionLabels: project.customActionLabels || []
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'MOIStudio_Library_VI_ZH_EN.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    const fileImp = this.mountEl.querySelector('#fileLibImport');
    this.mountEl.querySelector('#btnLibImport').onclick = () => fileImp.click();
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
        this._notifySaved();
        this.render();
      } catch {
        alert('File JSON thư viện không hợp lệ.');
      }
      e.target.value = '';
    };

    const btnPop = this.mountEl.querySelector('#btnLibPopout');
    if (btnPop) {
      btnPop.onclick = () => {
        window.open('library.html', 'MOIStudioLibraryWin', 'width=1320,height=840,noopener=no');
        this.onClose?.();
      };
    }

    const btnClose = this.mountEl.querySelector('#btnLibClose');
    if (btnClose) {
      btnClose.onclick = () => this.onClose?.();
    }
  }
}
