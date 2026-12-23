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
  getActionLabelsForFamily,
  EMPTY_ACTION_LABEL_ID,
  isEmptyActionLabel
} from './labelRegistry.js';

export { EMPTY_ACTION_LABEL_ID, isEmptyActionLabel };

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

export const PAPER_FORMAT_PRESETS = Object.freeze({
  ISO_B4: {
    id: 'ISO_B4',
    label: 'ISO B4 (353 × 250 mm)',
    paperWidthMm: 353,
    paperHeightMm: 250,
    contentWidthMm: 305,
    contentHeightMm: 216,
    excelPaperCode: 42
  },
  JIS_B4: {
    id: 'JIS_B4',
    label: 'JIS B4 (364 × 257 mm)',
    paperWidthMm: 364,
    paperHeightMm: 257,
    contentWidthMm: 316,
    contentHeightMm: 223,
    excelPaperCode: 13
  },
  A3: {
    id: 'A3',
    label: 'A3 Ngang (420 × 297 mm)',
    paperWidthMm: 420,
    paperHeightMm: 297,
    contentWidthMm: 368,
    contentHeightMm: 260,
    excelPaperCode: 8
  },
  A4: {
    id: 'A4',
    label: 'A4 Ngang (297 × 210 mm)',
    paperWidthMm: 297,
    paperHeightMm: 210,
    contentWidthMm: 258,
    contentHeightMm: 182,
    excelPaperCode: 9
  },
  CUSTOM: {
    id: 'CUSTOM',
    label: 'Tùy chỉnh (Nhập mm)',
    paperWidthMm: 353,
    paperHeightMm: 250,
    contentWidthMm: 305,
    contentHeightMm: 216,
    excelPaperCode: 42
  }
});

/**
 * Normalize user-configurable Page & Print Format (`meta.printFormat`) so both Excel `.xlsx`
 * and Browser `Ctrl+P` respect exact user-entered paper & printable frame dimensions in `mm`.
 */
export function resolvePrintFormat(metaOrFormat = null) {
  const raw =
    metaOrFormat && metaOrFormat.printFormat
      ? metaOrFormat.printFormat
      : metaOrFormat || {};
  const preset = PAPER_FORMAT_PRESETS[raw.presetId] || PAPER_FORMAT_PRESETS.ISO_B4;

  const rawPW = Math.max(90, Math.min(1000, Number(raw.paperWidthMm) || preset.paperWidthMm));
  const rawPH = Math.max(90, Math.min(1000, Number(raw.paperHeightMm) || preset.paperHeightMm));
  // MOI A1:S55 is always Landscape: accept either "250 × 353" or "353 × 250" seamlessly
  const paperWidthMm = Math.max(rawPW, rawPH);
  const paperHeightMm = Math.min(rawPW, rawPH);
  const marginMm = Math.max(0, Math.min(40, Number.isFinite(Number(raw.marginMm)) ? Number(raw.marginMm) : 0));

  const maxFrameW = Math.max(80, paperWidthMm - marginMm * 2);
  const maxFrameH = Math.max(60, paperHeightMm - marginMm * 2);
  const rawCW = Number(raw.contentWidthMm) || preset.contentWidthMm;
  const rawCH = Number(raw.contentHeightMm) || preset.contentHeightMm;
  const contentWidthMm = Math.max(80, Math.min(maxFrameW, Math.max(rawCW, rawCH)));
  const contentHeightMm = Math.max(60, Math.min(maxFrameH, Math.min(rawCW, rawCH)));

  const excelPaperCode = Number(raw.excelPaperCode) || preset.excelPaperCode || 42;
  const scalingMode = raw.scalingMode === 'FIT_ONE_PAGE' ? 'FIT_ONE_PAGE' : 'NO_SCALING';
  const centerHoriz = raw.centerHoriz !== false;
  const centerVert = raw.centerVert !== false;

  // Convert physical mm to typography points (1 inch = 25.4 mm = 72 pt) and Excel column width units
  const totalWidthPt = Number(((contentWidthMm / 25.4) * 72).toFixed(2));
  const totalHeightPt = Number(((contentHeightMm / 25.4) * 72).toFixed(2));
  const colWidthPt = Number((totalWidthPt / 19).toFixed(3));
  // OpenXML col width in MDW=7 character units at 96 DPI (1pt = 4/3 px)
  const colPx96 = colWidthPt / 0.75;
  const colWidthChars = Number(Math.max(4.5, colPx96 / 7).toFixed(4));

  return {
    presetId: PAPER_FORMAT_PRESETS[raw.presetId] ? raw.presetId : 'ISO_B4',
    paperWidthMm,
    paperHeightMm,
    contentWidthMm,
    contentHeightMm,
    marginMm,
    excelPaperCode,
    scalingMode,
    centerHoriz,
    centerVert,
    totalWidthPt,
    totalHeightPt,
    colWidthPt,
    colWidthChars
  };
}

/**
 * Unified Excel Sheet Frame & Print Metrics resolver:
 * - When the user has imported their company `.xlsx` template (`meta.excelTemplate`), returns 100% exact
 *   column widths (A..S), row heights (1..N), Normal Font 0 MDW, Print_Area, pageSetup, margins & TextBox style.
 * - Otherwise falls back seamlessly to the calibrated built-in ISO B4 (`A1:S55`) profile.
 */
export function resolveSheetTemplateMetrics(meta = null) {
  const rawTpl = meta?.excelTemplate || null;
  if (rawTpl && Array.isArray(rawTpl.colWidthsChars) && rawTpl.colWidthsChars.length === 19) {
    const colWidthsChars = rawTpl.colWidthsChars.map((w) => Math.max(0.5, Number(w) || 8.43));
    const mdwPx = Math.max(5, Number(rawTpl.normalFont?.mdwPx) || 7);
    const colWidthsPt =
      Array.isArray(rawTpl.colWidthsPt) && rawTpl.colWidthsPt.length === 19
        ? rawTpl.colWidthsPt.map((p) => Math.max(4, Number(p) || 40))
        : colWidthsChars.map((w) => Number((w * mdwPx * 0.75).toFixed(3)));
    const totalWidthPt = Number(colWidthsPt.reduce((a, b) => a + b, 0).toFixed(2));

    const totalRows = Math.max(25, Math.min(90, Number(rawTpl.totalRows) || 55));
    const signoffRow = Math.max(24, Math.min(totalRows, Number(rawTpl.signoffRow) || (totalRows === 56 ? 55 : totalRows)));
    const rowHeightsPt =
      Array.isArray(rawTpl.rowHeightsPt) && rawTpl.rowHeightsPt.length >= signoffRow
        ? rawTpl.rowHeightsPt.slice(0, totalRows).map((h) => Math.max(4, Number(h) || 12))
        : new Array(totalRows).fill(12);
    const headerRowsPt = rowHeightsPt.slice(0, 6);
    const bodyRowsPt = rowHeightsPt.slice(6, signoffRow - 1);
    const signoffRowHtPt = rowHeightsPt[signoffRow - 1] || 17;
    const trailingBlankRows = totalRows > signoffRow ? rowHeightsPt.slice(signoffRow) : [];
    const bodyTotalPt = Number(bodyRowsPt.reduce((a, b) => a + b, 0).toFixed(2));
    const totalHeightPt = Number(rowHeightsPt.reduce((a, b) => a + b, 0).toFixed(2));
    const tblRowHtPt = Math.max(10, Math.min(20, Number(rawTpl.tblRowHtPt) || 13.8));
    const aspect = Number((totalWidthPt / Math.max(1, totalHeightPt)).toFixed(4));

    return {
      hasCustomTemplate: true,
      sourceFileName: rawTpl.sourceFileName || 'company_template.xlsx',
      sourceSheetName: rawTpl.sourceSheetName || 'Sheet1',
      paperName: rawTpl.paperName || 'Excel Template',
      totalCols: 19,
      totalRows,
      signoffRow,
      trailingBlankRows,
      printAreaRef: rawTpl.printAreaRef || `$A$1:$S$${totalRows}`,
      normalFont: rawTpl.normalFont || {
        name: 'Times New Roman',
        sizePt: 11,
        mdwPx: 7,
        rawXml: '<font><sz val="11"/><name val="Times New Roman"/></font>'
      },
      sheetFormatPr: rawTpl.sheetFormatPr || null,
      colWidthsChars,
      colWidthsPt,
      totalWidthPt,
      rowHeightsPt,
      headerRowsPt,
      bodyRowsPt,
      bodyTotalPt,
      signoffRowHtPt,
      tblRowHtPt,
      totalHeightPt,
      aspect,
      fitToPage: Boolean(rawTpl.fitToPage),
      printOptions: rawTpl.printOptions || { horizontalCentered: true, verticalCentered: true },
      pageMargins: rawTpl.pageMargins || { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0 },
      pageSetup: rawTpl.pageSetup || {
        paperSize: 42,
        orientation: 'landscape',
        scale: 100,
        fitToWidth: 1,
        fitToHeight: 1,
        attrs: { paperSize: '42', orientation: 'landscape', scale: '100' }
      },
      textBoxStyle: rawTpl.textBoxStyle || null,
      textBoxBaseFontPt: Math.max(8, Math.min(13, Number(rawTpl.textBoxStyle?.fontSizePt) || 11))
    };
  }

  const fmt = resolvePrintFormat(meta);
  const colWidthsChars = new Array(19).fill(fmt.colWidthChars);
  const colWidthsPt = new Array(19).fill(fmt.colWidthPt);
  const headerRowsPt = [16.5, 16.5, 14.0, 14.0, 14.0, 14.0];
  const signoffRowHtPt = 17.0;
  const fixedChromePt = 106.0;
  const bodyTotalPt = Math.max(220, Number((fmt.totalHeightPt - fixedChromePt).toFixed(2)));
  const perBodyRowPt = Number((bodyTotalPt / 48).toFixed(2));
  const bodyRowsPt = new Array(48).fill(perBodyRowPt);
  const rowHeightsPt = [...headerRowsPt, ...bodyRowsPt, signoffRowHtPt];
  const marginIn = Number(((fmt.marginMm || 0) / 25.4).toFixed(3));
  const fitToPage = fmt.scalingMode === 'FIT_ONE_PAGE';
  const paperCode = fmt.excelPaperCode || 42;
  const pageSetupAttrs = fitToPage
    ? { paperSize: String(paperCode), orientation: 'landscape', fitToWidth: '1', fitToHeight: '1' }
    : { paperSize: String(paperCode), orientation: 'landscape', scale: '100' };

  return {
    hasCustomTemplate: false,
    sourceFileName: '',
    sourceSheetName: '',
    paperName: `${fmt.paperWidthMm}×${fmt.paperHeightMm}mm`,
    totalCols: 19,
    totalRows: 55,
    signoffRow: 55,
    trailingBlankRows: [],
    printAreaRef: '$A$1:$S$55',
    normalFont: {
      name: 'Times New Roman',
      sizePt: 11,
      mdwPx: 7,
      rawXml: '<font><sz val="11"/><name val="Times New Roman"/></font>'
    },
    sheetFormatPr: null,
    colWidthsChars,
    colWidthsPt,
    totalWidthPt: fmt.totalWidthPt,
    rowHeightsPt,
    headerRowsPt,
    bodyRowsPt,
    bodyTotalPt,
    signoffRowHtPt,
    tblRowHtPt: 13.8,
    totalHeightPt: fmt.totalHeightPt,
    aspect: Number((fmt.paperWidthMm / Math.max(1, fmt.paperHeightMm)).toFixed(4)),
    fitToPage,
    printOptions: {
      horizontalCentered: fmt.centerHoriz !== false,
      verticalCentered: fmt.centerVert !== false
    },
    pageMargins: { left: marginIn, right: marginIn, top: marginIn, bottom: marginIn, header: 0, footer: 0 },
    pageSetup: {
      paperSize: paperCode,
      orientation: 'landscape',
      scale: 100,
      fitToWidth: 1,
      fitToHeight: 1,
      attrs: pageSetupAttrs
    },
    textBoxStyle: null,
    textBoxBaseFontPt: 11
  };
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
      printFormat: {
        presetId: 'ISO_B4',
        paperWidthMm: 353,
        paperHeightMm: 250,
        contentWidthMm: 305,
        contentHeightMm: 216,
        marginMm: 0,
        excelPaperCode: 42,
        scalingMode: 'NO_SCALING',
        centerHoriz: true,
        centerVert: true,
        ...(overrides.meta?.printFormat || {})
      },
      fontFamily: 'Times New Roman',
      fontSizePt: 11,
      excelTemplate: null,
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
    deletedBuiltinIds: overrides.deletedBuiltinIds ? [...overrides.deletedBuiltinIds] : [],
    customGlossary: overrides.customGlossary ? [...overrides.customGlossary] : []
  };
  return reindexProject(project);
}

/**
 * Add or update a trilingual custom shop-floor glossary entry inside `project.customGlossary`.
 */
export function upsertCustomGlossaryTerm(project, entry) {
  if (!project || !entry) return null;
  const vi = String(entry.vi || '').trim();
  if (!vi) return null;
  project.customGlossary = Array.isArray(project.customGlossary) ? project.customGlossary : [];
  const aliases = Array.isArray(entry.aliases)
    ? entry.aliases.map((a) => String(a || '').trim()).filter(Boolean)
    : typeof entry.aliases === 'string'
    ? entry.aliases.split(/[,;|]+/).map((a) => a.trim()).filter(Boolean)
    : [];
  const cleanEntry = {
    track: String(entry.track || 'AS').toUpperCase(),
    vi,
    zh: String(entry.zh || '').trim(),
    en: String(entry.en || '').trim(),
    aliases,
    isCustom: true
  };
  const norm = vi.toLowerCase();
  const idx = project.customGlossary.findIndex((g) => String(g?.vi || '').trim().toLowerCase() === norm);
  if (idx >= 0) {
    project.customGlossary[idx] = cleanEntry;
  } else {
    project.customGlossary.push(cleanEntry);
  }
  return cleanEntry;
}

/**
 * Remove a custom shop-floor glossary entry by Vietnamese key.
 */
export function deleteCustomGlossaryTerm(project, termVi) {
  if (!project || !Array.isArray(project.customGlossary)) return false;
  const norm = String(termVi || '').trim().toLowerCase();
  const before = project.customGlossary.length;
  project.customGlossary = project.customGlossary.filter(
    (g) => String(g?.vi || '').trim().toLowerCase() !== norm
  );
  return project.customGlossary.length !== before;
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
    transform: overrides.transform
      ? {
          rotateDeg: (((Number(overrides.transform.rotateDeg) || 0) % 360) + 360) % 360,
          crop: overrides.transform.crop ? { ...overrides.transform.crop } : null
        }
      : { rotateDeg: 0, crop: null },
    actionLabelId: labelDef.id,
    textEmpty: labelDef.id === EMPTY_ACTION_LABEL_ID || Boolean(overrides.textEmpty),
    prevActionLabelId: overrides.prevActionLabelId || null,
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

  let mainStepCounter = 0;

  station.steps.forEach((stp) => {
    const mainSubs = stp.subItems.filter((sub) => !isOkNgRole(sub.role));
    const okNgSubs = stp.subItems
      .filter((sub) => isOkNgRole(sub.role))
      .sort((a, b) => (a.role === 'OK_SAMPLE' ? 0 : 1) - (b.role === 'OK_SAMPLE' ? 0 : 1));
    // Keep main action photos ordered first and grouped OK/NG photos right after them inside the Step
    stp.subItems = [...mainSubs, ...okNgSubs];
    const stepNo = mainSubs.length > 0 ? ++mainStepCounter : 0;
    stp.stepNo = stepNo;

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

  if (fam === 'SMT') return existingStepCount === 0 ? 'SMT_PRINT_SPI' : 'SMT_PICK_PLACE';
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
  if (!sub) return sub;
  if (newActionLabelId === EMPTY_ACTION_LABEL_ID) {
    const prevDef = !isEmptyActionLabel(sub) ? findActionLabelById(sub.actionLabelId, project) : null;
    if (sub.actionLabelId && sub.actionLabelId !== EMPTY_ACTION_LABEL_ID) {
      sub.prevActionLabelId = sub.actionLabelId;
    }
    sub.actionLabelId = EMPTY_ACTION_LABEL_ID;
    sub.textEmpty = true;
    // Clear auto-populated defaultTool if user hasn't customized it, so Empty auxiliary photos don't add phantom tools
    if (prevDef?.defaultTool?.name && sub.params?.toolName === prevDef.defaultTool.name) {
      sub.params.toolName = '';
      sub.params.toolSpec = '';
    }
    return sub;
  }

  const labelDef = findActionLabelById(newActionLabelId, project);
  sub.actionLabelId = labelDef.id;
  sub.textEmpty = false;
  if (labelDef.defaultTool && !sub.params.toolName) {
    sub.params.toolName = labelDef.defaultTool.name;
    sub.params.toolSpec = labelDef.defaultTool.spec || '';
  }
  return sub;
}

/**
 * Delete / clear the Floating TextBox beneath `step` by setting all its non-OK/NG photos to `EMPTY_TEXT`
 * and clearing any manual text override.
 */
export function clearStepTextBox(project, step) {
  if (!step) return false;
  let changed = Boolean(step.manualTextOverride);
  step.manualTextOverride = null;
  for (const sub of step.subItems || []) {
    if (!isOkNgRole(sub.role) && !isEmptyActionLabel(sub)) {
      applyActionLabelToSubMedia(project, sub, EMPTY_ACTION_LABEL_ID);
      changed = true;
    }
  }
  return changed;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number(v) || 0));
}

export function normalizeRotateDeg(deg) {
  const raw = (((Math.round((Number(deg) || 0) / 90) * 90) % 360) + 360) % 360;
  return raw === 90 || raw === 180 || raw === 270 ? raw : 0;
}

export function ensureSubTransform(sub) {
  if (!sub.transform || typeof sub.transform !== 'object') {
    sub.transform = { rotateDeg: 0, crop: null };
  }
  sub.transform.rotateDeg = normalizeRotateDeg(sub.transform.rotateDeg);
  if (sub.transform.crop) {
    const c = sub.transform.crop;
    const w = Math.max(0.05, Math.min(1, Number(c.w) || 1));
    const h = Math.max(0.05, Math.min(1, Number(c.h) || 1));
    const x = Math.max(0, Math.min(1 - w, Number(c.x) || 0));
    const y = Math.max(0, Math.min(1 - h, Number(c.y) || 0));
    if (w >= 0.995 && h >= 0.995 && x <= 0.003 && y <= 0.003) {
      sub.transform.crop = null;
    } else {
      sub.transform.crop = {
        x: Number(x.toFixed(4)),
        y: Number(y.toFixed(4)),
        w: Number(w.toFixed(4)),
        h: Number(h.toFixed(4))
      };
    }
  } else {
    sub.transform.crop = null;
  }
  return sub.transform;
}

/**
 * Compute post-rotation & post-crop effective pixel dimensions and aspect ratio of a SubMedia photo.
 */
export function getEffectiveSubDimensions(sub) {
  const baseW = Math.max(16, Number(sub?.naturalWidth) || 1280);
  const baseH = Math.max(16, Number(sub?.naturalHeight) || 960);
  const tf = ensureSubTransform(sub || { transform: { rotateDeg: 0, crop: null } });
  const rot = tf.rotateDeg;
  const rotW = rot === 90 || rot === 270 ? baseH : baseW;
  const rotH = rot === 90 || rot === 270 ? baseW : baseH;
  const cw = tf.crop ? tf.crop.w : 1;
  const ch = tf.crop ? tf.crop.h : 1;
  const effW = Math.max(16, rotW * cw);
  const effH = Math.max(16, rotH * ch);
  return {
    baseW,
    baseH,
    rot,
    rotW,
    rotH,
    crop: tf.crop,
    effW,
    effH,
    aspect: effW / effH
  };
}

/**
 * Rotate a SubMedia photo +90° clockwise (R shortcut), rotating both any active crop rect
 * and all drawn %UV annotations so callout marks remain locked onto their exact PCB locations.
 */
export function rotateSubMedia90CW(sub) {
  if (!sub) return sub;
  const tf = ensureSubTransform(sub);
  tf.rotateDeg = normalizeRotateDeg(tf.rotateDeg + 90);

  if (tf.crop) {
    const c = tf.crop;
    tf.crop = {
      x: Number(clamp01(1 - (c.y + c.h)).toFixed(4)),
      y: Number(clamp01(c.x).toFixed(4)),
      w: Number(clamp01(c.h).toFixed(4)),
      h: Number(clamp01(c.w).toFixed(4))
    };
  }

  for (const ann of sub.annotations || []) {
    if (ann.type === 'REGION_BOX') {
      const ox = ann.xPct ?? 0.2;
      const oy = ann.yPct ?? 0.2;
      const ow = ann.wPct ?? 0.15;
      const oh = ann.hPct ?? 0.15;
      ann.xPct = Number(clamp01(1 - (oy + oh)).toFixed(4));
      ann.yPct = Number(clamp01(ox).toFixed(4));
      ann.wPct = Number(clamp01(oh).toFixed(4));
      ann.hPct = Number(clamp01(ow).toFixed(4));
    } else {
      const ox = ann.xPct ?? 0.5;
      const oy = ann.yPct ?? 0.5;
      ann.xPct = Number(clamp01(1 - oy).toFixed(4));
      ann.yPct = Number(clamp01(ox).toFixed(4));
      if (ann.type === 'LOUPE' && ann.boxXPct != null && ann.boxYPct != null) {
        const bx = ann.boxXPct;
        const by = ann.boxYPct;
        ann.boxXPct = Number(clamp01(1 - by).toFixed(4));
        ann.boxYPct = Number(clamp01(bx).toFixed(4));
      }
    }
  }
  return sub;
}

/**
 * Apply a relative crop rectangle { x, y, w, h } (in [0..1] of the currently visible view)
 * non-destructively to `sub`, remapping existing annotations to stay aligned with cropped pixels.
 */
export function applyCropToSubMedia(sub, relCrop) {
  if (!sub || !relCrop) return false;
  const rx = clamp01(relCrop.x);
  const ry = clamp01(relCrop.y);
  const rw = Math.max(0.06, Math.min(1 - rx, Number(relCrop.w) || 1));
  const rh = Math.max(0.06, Math.min(1 - ry, Number(relCrop.h) || 1));
  if (rw >= 0.992 && rh >= 0.992 && rx <= 0.004 && ry <= 0.004) return false;

  const tf = ensureSubTransform(sub);
  const prev = tf.crop || { x: 0, y: 0, w: 1, h: 1 };
  tf.crop = {
    x: Number((prev.x + rx * prev.w).toFixed(4)),
    y: Number((prev.y + ry * prev.h).toFixed(4)),
    w: Number((rw * prev.w).toFixed(4)),
    h: Number((rh * prev.h).toFixed(4))
  };

  for (const ann of sub.annotations || []) {
    if (ann.type === 'REGION_BOX') {
      const nw = Math.min(1, Math.max(0.03, (ann.wPct ?? 0.15) / rw));
      const nh = Math.min(1, Math.max(0.03, (ann.hPct ?? 0.15) / rh));
      const nx = Math.max(0, Math.min(1 - nw, ((ann.xPct ?? 0.2) - rx) / rw));
      const ny = Math.max(0, Math.min(1 - nh, ((ann.yPct ?? 0.2) - ry) / rh));
      ann.xPct = Number(nx.toFixed(4));
      ann.yPct = Number(ny.toFixed(4));
      ann.wPct = Number(nw.toFixed(4));
      ann.hPct = Number(nh.toFixed(4));
    } else {
      ann.xPct = Number(clamp01(((ann.xPct ?? 0.5) - rx) / rw).toFixed(4));
      ann.yPct = Number(clamp01(((ann.yPct ?? 0.5) - ry) / rh).toFixed(4));
      if (ann.type === 'LOUPE' && ann.rPct != null) {
        ann.rPct = Number(Math.min(0.35, Math.max(0.025, ann.rPct / Math.min(rw, rh))).toFixed(4));
      }
    }
  }
  ensureSubTransform(sub);
  return true;
}

/**
 * Reset non-destructive crop back to full original photo, remapping annotations back to full view.
 */
export function resetSubMediaCrop(sub) {
  if (!sub) return false;
  const tf = ensureSubTransform(sub);
  if (!tf.crop) return false;
  const prev = tf.crop;

  for (const ann of sub.annotations || []) {
    if (ann.type === 'REGION_BOX') {
      ann.xPct = Number(clamp01(prev.x + (ann.xPct ?? 0.2) * prev.w).toFixed(4));
      ann.yPct = Number(clamp01(prev.y + (ann.yPct ?? 0.2) * prev.h).toFixed(4));
      ann.wPct = Number(Math.max(0.02, (ann.wPct ?? 0.15) * prev.w).toFixed(4));
      ann.hPct = Number(Math.max(0.02, (ann.hPct ?? 0.15) * prev.h).toFixed(4));
    } else {
      ann.xPct = Number(clamp01(prev.x + (ann.xPct ?? 0.5) * prev.w).toFixed(4));
      ann.yPct = Number(clamp01(prev.y + (ann.yPct ?? 0.5) * prev.h).toFixed(4));
      if (ann.type === 'LOUPE' && ann.rPct != null) {
        ann.rPct = Number(Math.max(0.02, ann.rPct * Math.min(prev.w, prev.h)).toFixed(4));
      }
    }
  }
  tf.crop = null;
  return true;
}

/**
 * Re-sequence SEQ_PIN numbers 1..N after deleting an annotation, and prune deleted box location tags.
 */
export function resequenceSubMediaAnnotations(sub, removedAnn = null) {
  if (!sub || !Array.isArray(sub.annotations)) return;
  let seqIdx = 1;
  for (const ann of sub.annotations) {
    if (ann.type === 'SEQ_PIN') {
      ann.num = seqIdx++;
    }
  }
  if (removedAnn?.type === 'REGION_BOX' && removedAnn.label) {
    const stillUsed = sub.annotations.some(
      (a) => a.type === 'REGION_BOX' && a.label === removedAnn.label
    );
    if (!stillUsed && Array.isArray(sub.params?.locations)) {
      sub.params.locations = sub.params.locations.filter((l) => l !== removedAnn.label);
    }
  }
}
