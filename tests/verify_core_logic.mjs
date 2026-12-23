/**
 * verify_core_logic.mjs
 * Automated regression & contract test suite for MOIStudio ISO B4 (250x353mm, A1:S54) Engine.
 */

import assert from 'node:assert/strict';
import {
  BUILTIN_ACTION_LABELS,
  detectStationFamily,
  findActionLabelById,
  saveActionLabelUpdate,
  resetOrDeleteActionLabel,
  savePolarityOverride,
  resetPolarityOverride,
  createCustomActionLabel,
  toggleLanguageInOrder
} from '../js/core/labelRegistry.js';
import {
  createProject,
  createStation,
  addImageToStation,
  mergeStepIntoPrevious,
  splitSubMediaToNewStep,
  applyActionLabelToSubMedia,
  EMPTY_ACTION_LABEL_ID,
  clearStepTextBox,
  PAPER_FORMAT_PRESETS,
  resolvePrintFormat,
  resolveSheetTemplateMetrics,
  reindexProject,
  getEffectiveSubDimensions,
  rotateSubMedia90CW,
  applyCropToSubMedia,
  resetSubMediaCrop,
  resequenceSubMediaAnnotations
} from '../js/core/schema.js';
import {
  compileStepContent
} from '../js/core/clauseCompiler.js';
import {
  DEFAULT_INLINE_MACHINES,
  loadMachineLibrary,
  validateMachineAlias,
  updateMachineAlias,
  upsertCustomMachine,
  resolveMachineEntry,
  createMachineFlowNode
} from '../js/core/machineLibrary.js';
import {
  MOI_BRIDGE_SCHEMA,
  buildMoiToLayoutPayload,
  applyLayoutFeedbackToMoiProject
} from '../js/export/modelLayoutBridge.js';
import {
  aggregateStationBomAndTools
} from '../js/core/bomAggregator.js';
import {
  computeStepCtSec,
  computeLineBalance
} from '../js/core/lineBalance.js';
import {
  buildLineBalanceWorkbookEntries
} from '../js/export/lineBalanceExporter.js';
import {
  solveStationPages,
  solveTextBoxFit,
  measureWrappedTextHeightPt,
  MAX_CELLS_PER_PAGE,
  MAX_OK_NG_PER_CELL
} from '../js/core/layoutSolver.js';
import {
  computeSubMediaDrawRect
} from '../js/export/imageBaker.js';
import {
  computeIsotropicSlotBakeSize
} from '../js/export/xlsxExporter.js';
import {
  buildDemoPthLineProject
} from '../js/storage/idbStore.js';
import {
  COPILOT_TRACK_ORDER,
  MASTER_SHOP_FLOOR_GLOSSARY,
  TRAD_TO_SIMP_ZH_MAP
} from '../js/core/copilotKnowledgeData.js';
import {
  getActionLabelsByCopilotTrack
} from '../js/core/labelRegistry.js';
import {
  upsertCustomGlossaryTerm,
  deleteCustomGlossaryTerm
} from '../js/core/schema.js';
import {
  getEffectiveGlossary,
  localizeTermForLang,
  dedupePhraseOverlap
} from '../js/core/clauseCompiler.js';
import {
  detectCopilotTrackFromContext,
  extractProtectedTokens,
  splitRawByPxyClauses,
  matchClauseLocally,
  analyzeExtractedBoxesTier1,
  parseCopilotTableOutput,
  compileAndAuditMergedBoxes,
  normalizeTraditionalToSimplifiedZh
} from '../js/core/copilotLocalMatcher.js';
import {
  buildTrackInstructionsMd,
  buildTrackLibraryXlsxEntries,
  buildBenchmark20XlsxEntries
} from '../js/export/copilotPackExporter.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

console.log('=== MOIStudio — ISO B4 (250x353mm) A1:S54 Core Rules Verification ===');

// 1. Exact Corner Badge Rules (A1 specification)
test('Corner badge rules: 1 image -> STEP X only; >=2 images -> STEP X + P.X.1 on first, P.X.2 on second; OK/NG -> top-right OK/NG', () => {
  const st = createStation('ASSY130');
  const proj = createProject({ stations: [st] });

  // Add 1 single image -> Top-Left = "STEP 1", Top-Right = ""
  const r1 = addImageToStation(proj, st.stationId, { fileName: 'single.jpg' });
  assert.equal(r1.sub.topLeftBadge, 'STEP 1');
  assert.equal(r1.sub.topRightBadge, '');

  // Add 2nd image as standalone Step 2, then merge into Step 1 -> P.1.1 & P.1.2
  const r2 = addImageToStation(proj, st.stationId, { fileName: 'second.jpg' });
  assert.equal(r2.sub.topLeftBadge, 'STEP 2');
  assert.equal(r2.sub.topRightBadge, '');

  mergeStepIntoPrevious(proj, st.stationId, r2.step.stepId);
  assert.equal(st.steps.length, 1);
  assert.equal(st.steps[0].subItems[0].topLeftBadge, 'STEP 1');
  assert.equal(st.steps[0].subItems[0].topRightBadge, 'P.1.1');
  assert.equal(st.steps[0].subItems[1].topLeftBadge, '');
  assert.equal(st.steps[0].subItems[1].topRightBadge, 'P.1.2');

  // Add OK & NG reference photos into Step 1 -> must NOT change P.1.1 / P.1.2 numbering and must get top-right OK / NG
  const rOk = addImageToStation(proj, st.stationId, { fileName: 'ok.jpg' }, {
    targetStepId: st.steps[0].stepId,
    role: 'OK_SAMPLE',
    params: { toolName: '' }
  });
  const rNg = addImageToStation(proj, st.stationId, { fileName: 'ng.jpg' }, {
    targetStepId: st.steps[0].stepId,
    role: 'NG_SAMPLE',
    params: { toolName: '' }
  });

  assert.equal(rOk.sub.topLeftBadge, '');
  assert.equal(rOk.sub.topRightBadge, 'OK');
  assert.equal(rNg.sub.topLeftBadge, '');
  assert.equal(rNg.sub.topRightBadge, 'NG');

  // OK/NG photos must NOT add sentences into Step's Floating TextBox
  const comp = compileStepContent(st.steps[0], proj);
  assert.ok(comp.instructionsByLang.vi.includes('(P.1.1)'));
  assert.ok(comp.instructionsByLang.vi.includes('(P.1.2)'));
  assert.ok(!comp.instructionsByLang.vi.includes('(OK)'));

  // Grouped OK/NG inside Step 1 -> Step 1's Floating TextBox stretches underneath BOTH P.1.1..P.1.2 AND the OK/NG cell!
  const pages = solveStationPages(st, proj);
  assert.equal(pages[0].clusters.length, 1);
  assert.equal(pages[0].clusters[0].photoRects.length, 2);
  assert.equal(pages[0].okNgRects.length, 2);
  const tbGrouped = pages[0].clusters[0].textBoxRect;
  const okCellGrouped = pages[0].okNgCells[0].cellRect;
  assert.ok(
    Math.abs(tbGrouped.x + tbGrouped.w - (okCellGrouped.x + okCellGrouped.w)) < 1e-6,
    'When OK/NG is grouped into a main Step, main Step TextBox must span beneath the OK/NG cell'
  );
  for (const refItem of pages[0].okNgRects) {
    assert.ok(refItem.rect.y + refItem.rect.h <= tbGrouped.y + 1e-6, 'OK/NG photo slot must sit cleanly above the spanned TextBox');
  }

  // Split OK & NG back out as standalone OK/NG items -> standalone OK/NG cell has NO TextBox underneath!
  splitSubMediaToNewStep(proj, st.stationId, st.steps[0].stepId, rOk.sub.subId);
  splitSubMediaToNewStep(proj, st.stationId, st.steps[0].stepId, rNg.sub.subId);
  const pagesStandalone = solveStationPages(st, proj);
  assert.equal(pagesStandalone[0].clusters.length, 1);
  assert.equal(pagesStandalone[0].okNgCells.length, 1);
  const tbStandalone = pagesStandalone[0].clusters[0].textBoxRect;
  assert.ok(
    pagesStandalone[0].okNgCells[0].cellRect.x > tbStandalone.x + tbStandalone.w,
    'Standalone OK/NG cell must sit outside Step 1 TextBox with zero TextBox underneath'
  );
});

// 2. Conditional Tools & BOM Table Hiding (A2 specification)
test('Hide Tools & BOM tables completely (workspaceEndRow = 54) when station has no Tools or BOM', () => {
  const stEmptyBom = createStation('VI1');
  const proj = createProject({ stations: [stEmptyBom] });
  addImageToStation(proj, stEmptyBom.stationId, {}, {
    actionLabelId: 'VI_CHECK_COMP_SIDE',
    params: { toolName: '', partCode: '', partName: '' }
  });

  const pgEmpty = solveStationPages(stEmptyBom, proj)[0];
  assert.equal(pgEmpty.bomAndTools.hasTools, false);
  assert.equal(pgEmpty.bomAndTools.hasBom, false);
  assert.equal(pgEmpty.workspaceEndRow, 54);

  // Add BOM & Tool -> workspaceEndRow shrinks upward from Row 54 dynamically
  addImageToStation(proj, stEmptyBom.stationId, {}, {
    actionLabelId: 'ASM_FASTEN_SCREW',
    params: { partCode: '97100-025', partName: 'Screw M2.5', qty: 2, toolName: 'Electric Driver', toolSpec: '2.0 kgf' }
  });
  const pgWithTbl = solveStationPages(stEmptyBom, proj)[0];
  assert.equal(pgWithTbl.bomAndTools.hasTools, true);
  assert.equal(pgWithTbl.bomAndTools.hasBom, true);
  assert.equal(pgWithTbl.workspaceEndRow, 54 - 4); // 2 tool rows (hdr+1) + 2 bom rows (hdr+1)
});

// 3. Zero "1. 2. 3." Prefixes & Zero Red Warning Lines
test('Ensure zero numeric prefixes and zero warning symbols in Floating TextBox lines', () => {
  const demo = buildDemoPthLineProject();
  for (const st of demo.stations) {
    for (const stp of st.steps) {
      const comp = compileStepContent(stp, demo);
      for (const ln of comp.lines) {
        assert.ok(!/^\d+\s*[.)、]/.test(ln.text));
        assert.ok(!ln.text.includes('※'));
      }
    }
  }
});

// 4. Library Customization + Meanee Dynamic Language Ordering
test('Edit library templates and reorder languages dynamically (Meanee style)', () => {
  const stDip = createStation('DIP1');
  const proj = createProject({ stations: [stDip] });
  const origDef = findActionLabelById('DIP_INSERT_POLAR', proj);

  saveActionLabelUpdate(proj, {
    ...origDef,
    baseCtSec: 1.5,
    perUnitCtSec: 3.0,
    templates: {
      vi: 'Cắm liệu[[ {partName}]] ({partCode})[[ {posText}]][[ theo hướng {polarityText}]]',
      zh: '[[{posText}]]插件[[{partName}]]（{partCode}）[[（{polarityText}）]]',
      en: 'Insert[[ {partName}]] ({partCode})[[ {posText}]][[ ({polarityText})]]'
    }
  });
  savePolarityOverride(proj, 'WHITE_STRIPE', {
    label: 'Vạch âm (-)',
    vi: 'vạch trắng về dấu (-)',
    zh: '白线对准(-)号',
    en: 'white bar to (-)'
  });

  const { step, sub } = addImageToStation(proj, stDip.stationId, {}, {
    actionLabelId: 'DIP_INSERT_POLAR',
    params: { polarity: 'WHITE_STRIPE' }
  });
  sub.annotations.push(
    { type: 'REGION_BOX', xPct: 0.2, yPct: 0.2, wPct: 0.1, hPct: 0.1, label: 'C10' },
    { type: 'REGION_BOX', xPct: 0.5, yPct: 0.2, wPct: 0.1, hPct: 0.1, label: 'C11' }
  );

  // Meanee toggle: enable EN first, then VI
  let order = [];
  order = toggleLanguageInOrder(order, 'en');
  order = toggleLanguageInOrder(order, 'vi');
  proj.meta.langOrder = order;

  const comp = compileStepContent(step, proj);
  assert.equal(comp.lines[0].lang, 'en');
  assert.equal(comp.lines[1].lang, 'vi');
  assert.equal(comp.lines[1].text, 'Cắm liệu tại 2 vị trí theo hướng vạch trắng về dấu (-).');
  assert.equal(computeStepCtSec(step, proj), 7.5);

  resetOrDeleteActionLabel(proj, 'DIP_INSERT_POLAR');
  resetPolarityOverride(proj, 'WHITE_STRIPE');
});

// 5. Split & Custom Label
test('Split P.1.2 back into standalone Step 2 and compile custom label', () => {
  const custom = createCustomActionLabel({
    family: 'ASSEMBLY',
    shortVi: 'Tra keo',
    templateVi: 'Tra keo ({partCode})[[ tại {locations}]]'
  });
  const st = createStation('A1');
  const proj = createProject({ stations: [st], customActionLabels: [custom] });
  reindexProject(proj);
  const r1 = addImageToStation(proj, st.stationId, {}, { actionLabelId: custom.id, params: { partCode: 'GL-01', locations: ['U2'] } });
  const r2 = addImageToStation(proj, st.stationId, {}, { targetStepId: r1.step.stepId });
  assert.equal(st.steps[0].subItems.length, 2);
  splitSubMediaToNewStep(proj, st.stationId, r1.step.stepId, r2.sub.subId);
  assert.equal(st.steps.length, 2);
  const agg = aggregateStationBomAndTools(st);
  assert.equal(agg.bom[0].partCode, 'GL-01');
  // Part code GL-01 must NEVER leak into compiled Floating TextBox instructions!
  const compCustom = compileStepContent(st.steps[0], proj);
  assert.ok(!compCustom.instructionsByLang.vi.includes('GL-01'));
});

// 6. Zero Part Codes, Tool Specs, or Raw PCB Coords in Operation Text while Preserved in Bottom Tables
test('Never print BOM Part Code, Tool Spec, or Raw PCB Coords inside Floating TextBoxes while keeping BOM/Tool tables intact', () => {
  const demo = buildDemoPthLineProject();
  for (const st of demo.stations) {
    const agg = aggregateStationBomAndTools(st);
    const bomCodes = agg.bom.map((b) => b.partCode).filter(Boolean);
    const toolSpecs = agg.tools.map((t) => t.spec).filter(Boolean);
    for (const stp of st.steps) {
      const comp = compileStepContent(stp, demo);
      for (const ln of comp.lines) {
        for (const code of bomCodes) {
          assert.ok(!ln.text.includes(code), `Part code ${code} leaked into text: ${ln.text}`);
        }
        for (const sp of toolSpecs) {
          assert.ok(!ln.text.includes(sp), `Tool spec ${sp} leaked into text: ${ln.text}`);
        }
        assert.ok(!/\b(?:EC\d+|CN\d+|T1)\b/.test(ln.text), `Raw PCB coord leaked into text: ${ln.text}`);
      }
    }
  }
});

// 7. Zero Square-to-Rectangle Squishing + 10-Cell Page Grid + Consolidated 4-Up OK/NG Cell
test('Preserve 1:1 square photo proportions (zero squishing), pack up to 10 clusters/page, and group up to 4 OK/NG photos into 1 cell', () => {
  assert.equal(MAX_CELLS_PER_PAGE, 10);
  assert.equal(MAX_OK_NG_PER_CELL, 4);

  // A. 12 Steps (no OK/NG) -> Page 1 holds 10 clusters (2 rows x 5 cols), Page 2 holds 2 clusters
  const st12 = createStation('ASSY12');
  const proj12 = createProject({ stations: [st12] });
  for (let k = 0; k < 12; k += 1) {
    addImageToStation(proj12, st12.stationId, { naturalWidth: 1000, naturalHeight: 1000 });
  }
  const pgs12 = solveStationPages(st12, proj12);
  assert.equal(pgs12.length, 2, '12 steps must split into 10 + 2');
  assert.equal(pgs12[0].clusters.length, 10, 'Page 1 must pack 10 Step+TextBox clusters');
  assert.equal(pgs12[1].clusters.length, 2, 'Page 2 must pack remaining 2 Step+TextBox clusters');
  // Column-lock check: Row 1 col 0 (index 0) and Row 2 col 0 (index 5) must have identical X and Width
  assert.ok(Math.abs(pgs12[0].clusters[0].clusterRect.x - pgs12[0].clusters[5].clusterRect.x) < 1e-6);
  assert.ok(Math.abs(pgs12[0].clusters[0].clusterRect.w - pgs12[0].clusters[5].clusterRect.w) < 1e-6);

  // B. 9 Steps + 4 OK/NG photos (including standalone OK/NG drops) -> 1 Page (9 Step cells + 1 OK/NG cell = 10 cells!)
  const stMix = createStation('VI20');
  const projMix = createProject({ stations: [stMix] });
  for (let k = 0; k < 5; k += 1) {
    addImageToStation(projMix, stMix.stationId, { naturalWidth: 1000, naturalHeight: 1000 });
  }
  // Standalone OK & NG drops must NOT steal STEP 6..9 numbers
  addImageToStation(projMix, stMix.stationId, { naturalWidth: 800, naturalHeight: 800 }, { role: 'OK_SAMPLE', params: { toolName: '' } });
  addImageToStation(projMix, stMix.stationId, { naturalWidth: 800, naturalHeight: 800 }, { role: 'OK_SAMPLE', params: { toolName: '' } });
  addImageToStation(projMix, stMix.stationId, { naturalWidth: 800, naturalHeight: 800 }, { role: 'NG_SAMPLE', params: { toolName: '' } });
  addImageToStation(projMix, stMix.stationId, { naturalWidth: 800, naturalHeight: 800 }, { role: 'NG_SAMPLE', params: { toolName: '' } });
  for (let k = 0; k < 4; k += 1) {
    addImageToStation(projMix, stMix.stationId, { naturalWidth: 1000, naturalHeight: 1000 });
  }

  const pgsMix = solveStationPages(stMix, projMix);
  assert.equal(pgsMix.length, 1, '9 Step clusters + 1 consolidated 4-photo OK/NG cell = 10 cells on 1 page');
  assert.equal(pgsMix[0].clusters.length, 9);
  assert.equal(pgsMix[0].clusters[8].step.stepNo, 9, 'Standalone OK/NG must not steal STEP numbers');
  assert.equal(pgsMix[0].okNgCells.length, 1, '4 OK/NG photos must consolidate into 1 single cell');
  assert.equal(pgsMix[0].okNgRects.length, 4, 'All 4 mini OK/NG photos must be placed inside that 1 cell');

  const okCell = pgsMix[0].okNgCells[0].cellRect;
  for (const mini of pgsMix[0].okNgRects) {
    assert.ok(mini.rect.x >= okCell.x - 1e-6 && mini.rect.x + mini.rect.w <= okCell.x + okCell.w + 1e-6);
    assert.ok(mini.rect.y >= okCell.y - 1e-6 && mini.rect.y + mini.rect.h <= okCell.y + okCell.h + 1e-6);
  }

  // C. Strict Square (1:1) Physical Aspect Verification across wide single slot, 2x5 slot, and 2x2 mini OK/NG slot
  const stSingle = createStation('IN1');
  const projSingle = createProject({ stations: [stSingle] });
  addImageToStation(projSingle, stSingle.stationId, { naturalWidth: 900, naturalHeight: 900 });
  const pgSingle = solveStationPages(stSingle, projSingle)[0];

  const slotsToCheck = [
    { rect: pgSingle.clusters[0].photoRects[0].rect, wsStart: pgSingle.workspaceStartRow, wsEnd: pgSingle.workspaceEndRow, rowHt: pgSingle.wsRowHeightPt },
    { rect: pgsMix[0].clusters[0].photoRects[0].rect, wsStart: pgsMix[0].workspaceStartRow, wsEnd: pgsMix[0].workspaceEndRow, rowHt: pgsMix[0].wsRowHeightPt },
    { rect: pgsMix[0].okNgRects[0].rect, wsStart: pgsMix[0].workspaceStartRow, wsEnd: pgsMix[0].workspaceEndRow, rowHt: pgsMix[0].wsRowHeightPt }
  ];

  for (const sl of slotsToCheck) {
    const bake = computeIsotropicSlotBakeSize(sl.rect, sl.wsStart, sl.wsEnd, sl.rowHt);
    const drawn = computeSubMediaDrawRect({ x: 0, y: 0, w: bake.widthPx, h: bake.heightPx }, 900, 900);
    // Physical width & height in Excel points of the drawn 900x900 square photo
    const physDrawnWPt = (drawn.drawW / bake.widthPx) * bake.picWPt;
    const physDrawnHPt = (drawn.drawH / bake.heightPx) * bake.picHPt;
    const aspectRatioOnSheet = physDrawnWPt / physDrawnHPt;
    assert.ok(
      Math.abs(aspectRatioOnSheet - 1.0) < 0.008,
      `1:1 square photo was squished to ${aspectRatioOnSheet.toFixed(4)}!`
    );
  }
});

// 8. R-Key 90° Rotation, Non-Destructive Crop, Annotation Coordinate Sync & Pin Resequencing
test('Rotate +90° (R), non-destructive Crop/Reset, and single-pin delete resequencing preserve %UV alignment', () => {
  const st = createStation('DIP2');
  const proj = createProject({ stations: [st] });
  const { sub } = addImageToStation(proj, st.stationId, { naturalWidth: 1200, naturalHeight: 800 });

  sub.annotations.push(
    { type: 'REGION_BOX', xPct: 0.2, yPct: 0.1, wPct: 0.3, hPct: 0.2, label: 'CN1' },
    { type: 'SEQ_PIN', num: 1, xPct: 0.25, yPct: 0.4 },
    { type: 'SEQ_PIN', num: 2, xPct: 0.5, yPct: 0.5 },
    { type: 'SEQ_PIN', num: 3, xPct: 0.75, yPct: 0.6 }
  );

  // 1 rotation (+90° CW) flips 1200x800 (1.5) -> 800x1200 (0.6667)
  rotateSubMedia90CW(sub);
  assert.ok(Math.abs(getEffectiveSubDimensions(sub).aspect - 800 / 1200) < 1e-4);

  // 3 more rotations (total 360°) restores original aspect & exact %UV coordinates
  rotateSubMedia90CW(sub);
  rotateSubMedia90CW(sub);
  rotateSubMedia90CW(sub);
  assert.ok(Math.abs(getEffectiveSubDimensions(sub).aspect - 1.5) < 1e-4);
  assert.equal(sub.annotations[0].xPct, 0.2);
  assert.equal(sub.annotations[0].yPct, 0.1);
  assert.equal(sub.annotations[1].xPct, 0.25);

  // Crop to center 50% width x 50% height -> remaps pin (0.5, 0.5) inside [0.25..0.75] to (0.5, 0.5), then reset restores!
  assert.equal(applyCropToSubMedia(sub, { x: 0.25, y: 0.25, w: 0.5, h: 0.5 }), true);
  assert.equal(sub.annotations[2].xPct, 0.5);
  assert.equal(resetSubMediaCrop(sub), true);
  assert.equal(sub.transform.crop, null);
  assert.equal(sub.annotations[2].xPct, 0.5);

  // Delete middle SEQ_PIN (#2) -> remaining pins re-number to 1, 2
  const [removedPin] = sub.annotations.splice(2, 1);
  resequenceSubMediaAnnotations(sub, removedPin);
  const pins = sub.annotations.filter((a) => a.type === 'SEQ_PIN');
  assert.deepEqual(pins.map((p) => p.num), [1, 2]);
});

// 9. Anti-Text-Overflow (FitShapeTextToBox)
test('FitShapeTextToBox keeps short text at 11pt and steps down dense trilingual paragraphs smoothly', () => {
  const shortFit = solveTextBoxFit([{ text: 'Cắm cáp vào cổng CN1.' }], 320, 65, 11, 7.5);
  assert.equal(shortFit.fontSizePt, 11);
  assert.equal(shortFit.tightMargins, false);

  const longLines = [
    { text: 'Lấy linh kiện tụ hóa phân cực cắm chính xác vào các vị trí EC1, EC2, EC3, EC4, xác nhận đúng chiều vạch trắng cực âm (-) và ấn sát mặt mạch PCB (P.1.1); tiếp tục kiểm tra chân hàn mặt dưới (P.1.2).' },
    { text: '取有极性电解电容准确插入EC1, EC2, EC3, EC4位置，确认白边朝向负极(-)丝印并贴紧PCB板面（P.1.1）；随后翻转检查背面引脚高度（P.1.2）。' },
    { text: 'Pick polarized electrolytic capacitor and insert accurately into EC1, EC2, EC3, EC4 verifying white stripe faces negative (-) mark and body sits flush on PCB (P.1.1); inspect bottom leads (P.1.2).' }
  ];
  const denseFit = solveTextBoxFit(longLines, 260, 64, 11, 7.5);
  assert.ok(denseFit.fontSizePt < 11 && denseFit.fontSizePt >= 7.5);
  assert.equal(denseFit.tightMargins, true);
});

// 10. Exhaustive 384-Sentence Trilingual Grammar, Brevity & Zero-Language-Leak Verification across ALL Process Labels
test('Verify all 32 process-based labels across VI/ZH/EN and 4 parameter states (384 sentences) have zero grammar leaks', () => {
  assert.ok(BUILTIN_ACTION_LABELS.length >= 30, 'Expected >= 30 universal process labels');
  const viDiacriticRe = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  const danglingPrepRe = /\b(vào|tại|theo|into|at|onto|with|along)\s*[,.;]/i;
  const danglingZhRe = /(?:^|[，。])(于|按|对准)\s*[，。]/;

  const paramCases = [
    {}, // Case A: Freshly dropped photo (0 params)
    { locations: ['CN1'], qty: 1 }, // Case B: Single location (qty=1 must NOT print redundant "1")
    { partName: 'Tụ hóa 470uF', qty: 1 }, // Case C: Vietnamese partName only
    {
      locations: ['EC1', 'EC2'],
      partName: 'Pad tản nhiệt',
      partCode: '97402-001',
      qty: 2,
      polarity: 'WHITE_STRIPE',
      toolSpec: '2.0 kgf·cm'
    } // Case D: Full parameters
  ];

  for (const lbl of BUILTIN_ACTION_LABELS) {
    for (const pCase of paramCases) {
      const st = createStation('A1', { family: lbl.family });
      const proj = createProject({
        meta: { langOrder: ['vi', 'zh', 'en'] },
        stations: [st]
      });
      const { step } = addImageToStation(proj, st.stationId, {}, {
        actionLabelId: lbl.id,
        params: pCase
      });
      const comp = compileStepContent(step, proj);
      assert.equal(comp.lines.length, 3, `Missing language output on ${lbl.id}`);

      for (const ln of comp.lines) {
        assert.ok(ln.text.length >= 6, `Sentence too short on ${lbl.id} (${ln.lang}): ${ln.text}`);
        assert.ok(!ln.text.includes('()') && !ln.text.includes('（）'), `Empty parens on ${lbl.id}: ${ln.text}`);
        assert.ok(!danglingPrepRe.test(ln.text), `Dangling preposition on ${lbl.id} (${ln.lang}): ${ln.text}`);
        assert.ok(!/\b1\s+pcs\b/i.test(ln.text), `Redundant "1 pcs" on ${lbl.id}: ${ln.text}`);
        if (ln.lang === 'zh' || ln.lang === 'en') {
          assert.ok(!viDiacriticRe.test(ln.text), `Vietnamese leaked into ${ln.lang} on ${lbl.id}: ${ln.text}`);
        }
        if (ln.lang === 'zh') {
          assert.ok(!danglingZhRe.test(ln.text), `Dangling ZH preposition on ${lbl.id}: ${ln.text}`);
        }
      }
    }
  }
});

// 11. Factory Reference P.1.1 / P.1.2 Period Fusion & Demo Project Language Purity
test('Verify P.1.1 / P.1.2 period-separated fusion and 100% pure ZH/EN translations across Demo project', () => {
  const viDiacriticRe = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i;
  const demo = buildDemoPthLineProject();
  demo.meta.langOrder = ['vi', 'en', 'zh'];

  // Step 1 of Station 1 has P.1.1 + P.1.2 + OK + NG
  const st1Comp = compileStepContent(demo.stations[0].steps[0], demo);
  assert.ok(st1Comp.instructionsByLang.vi.includes('(P.1.1). '));
  assert.ok(st1Comp.instructionsByLang.en.includes('(P.1.1). '));
  assert.ok(st1Comp.instructionsByLang.zh.includes('（P.1.1）。'));

  for (const st of demo.stations) {
    for (const stp of st.steps) {
      const comp = compileStepContent(stp, demo);
      assert.ok(!viDiacriticRe.test(comp.instructionsByLang.zh), `VI leaked into demo ZH: ${comp.instructionsByLang.zh}`);
      assert.ok(!viDiacriticRe.test(comp.instructionsByLang.en), `VI leaked into demo EN: ${comp.instructionsByLang.en}`);
    }
  }
});

// 12. Invariant Photo Slots When Grouping Steps + Empty TextBox Deletion + Single-TextBox Multi-Photo Reference (P.1.1, P.1.2, P.1.3)
test('Grouping steps never resizes/deforms photos (0% delta), merges/stretches TextBox, compiles (P.1.1, P.1.2, P.1.3) for 1 TextBox, and omits deleted TextBox', () => {
  const st = createStation('ASSY50');
  const proj = createProject({ meta: { langOrder: ['vi', 'zh', 'en'] }, stations: [st] });

  // Place 3 standalone action photos on Row 1
  const s1 = addImageToStation(proj, st.stationId, { naturalWidth: 1000, naturalHeight: 1000 }, { actionLabelId: 'ASM_CONNECT_CABLE', params: { locations: ['CN1'] } });
  const s2 = addImageToStation(proj, st.stationId, { naturalWidth: 1000, naturalHeight: 1000 }, { actionLabelId: 'ASM_FASTEN_SCREW', params: { qty: 2 } });
  const s3 = addImageToStation(proj, st.stationId, { naturalWidth: 1000, naturalHeight: 1000 }, { actionLabelId: 'ASM_MOUNT_PART' });

  const beforePages = solveStationPages(st, proj);
  const beforeRects = beforePages[0].clusters.map((c) => ({ ...c.photoRects[0].rect }));
  assert.equal(beforeRects.length, 3);
  const ctSingleS1 = computeStepCtSec(s1.step, proj);

  // A. Group Photo 1 + Photo 2 (BOTH have TextBoxes) -> Photo boxes must stay 100% invariant (0.000000 delta!), TextBox spans Photo 1..2
  mergeStepIntoPrevious(proj, st.stationId, s2.step.stepId);
  const afterMerge2 = solveStationPages(st, proj)[0];
  assert.equal(afterMerge2.clusters.length, 2);
  const mergedRects = [
    afterMerge2.clusters[0].photoRects[0].rect,
    afterMerge2.clusters[0].photoRects[1].rect,
    afterMerge2.clusters[1].photoRects[0].rect
  ];
  for (let i = 0; i < 3; i += 1) {
    assert.ok(Math.abs(mergedRects[i].x - beforeRects[i].x) < 1e-9, `Photo ${i} X shifted on merge!`);
    assert.ok(Math.abs(mergedRects[i].y - beforeRects[i].y) < 1e-9, `Photo ${i} Y shifted on merge!`);
    assert.ok(Math.abs(mergedRects[i].w - beforeRects[i].w) < 1e-9, `Photo ${i} W deformed on merge!`);
    assert.ok(Math.abs(mergedRects[i].h - beforeRects[i].h) < 1e-9, `Photo ${i} H deformed on merge!`);
  }
  // Merged TextBox spans from P.1.1.left to P.1.2.right, with Action 1 (P.1.1). Action 2 (P.1.2).
  const tbMerged2 = afterMerge2.clusters[0].textBoxRect;
  assert.ok(Math.abs(tbMerged2.x - beforeRects[0].x) < 1e-9);
  assert.ok(Math.abs(tbMerged2.w - (beforeRects[1].x + beforeRects[1].w - beforeRects[0].x)) < 1e-9);
  assert.ok(afterMerge2.clusters[0].compiled.instructionsByLang.vi.includes('(P.1.1). '));
  assert.ok(afterMerge2.clusters[0].compiled.instructionsByLang.vi.includes('(P.1.2).'));

  // B. Group Photo 3 into Step 1 as well, and set Photo 2 & Photo 3 to EMPTY_TEXT -> ONLY 1 TextBox in 3-photo group!
  mergeStepIntoPrevious(proj, st.stationId, s3.step.stepId);
  applyActionLabelToSubMedia(proj, st.steps[0].subItems[1], EMPTY_ACTION_LABEL_ID);
  applyActionLabelToSubMedia(proj, st.steps[0].subItems[2], EMPTY_ACTION_LABEL_ID);

  const afterSingleTbGroup = solveStationPages(st, proj)[0];
  assert.equal(afterSingleTbGroup.clusters.length, 1);
  // All 3 photo slots STILL 100% invariant!
  for (let i = 0; i < 3; i += 1) {
    const r = afterSingleTbGroup.clusters[0].photoRects[i].rect;
    assert.ok(Math.abs(r.w - beforeRects[i].w) < 1e-9 && Math.abs(r.h - beforeRects[i].h) < 1e-9);
  }
  // Badges on the 3 photos: STEP 1 + P.1.1, P.1.2, P.1.3
  assert.equal(st.steps[0].subItems[0].topLeftBadge, 'STEP 1');
  assert.equal(st.steps[0].subItems[0].topRightBadge, 'P.1.1');
  assert.equal(st.steps[0].subItems[1].topRightBadge, 'P.1.2');
  assert.equal(st.steps[0].subItems[2].topRightBadge, 'P.1.3');
  // Single TextBox stretches across ALL 3 photos (Photo 1.left .. Photo 3.right) and ends with (P.1.1, P.1.2, P.1.3).
  const tbSpan3 = afterSingleTbGroup.clusters[0].textBoxRect;
  assert.ok(Math.abs(tbSpan3.x - beforeRects[0].x) < 1e-9);
  assert.ok(Math.abs(tbSpan3.w - (beforeRects[2].x + beforeRects[2].w - beforeRects[0].x)) < 1e-9);
  const comp3 = afterSingleTbGroup.clusters[0].compiled.instructionsByLang;
  assert.ok(comp3.vi.endsWith('(P.1.1, P.1.2, P.1.3).'), `Expected (P.1.1, P.1.2, P.1.3). in VI, got: ${comp3.vi}`);
  assert.ok(comp3.en.endsWith('(P.1.1, P.1.2, P.1.3).'), `Expected (P.1.1, P.1.2, P.1.3). in EN, got: ${comp3.en}`);
  assert.ok(comp3.zh.endsWith('（P.1.1, P.1.2, P.1.3）。'), `Expected （P.1.1, P.1.2, P.1.3）。 in ZH, got: ${comp3.zh}`);
  // Empty auxiliary photos must NOT double/triple C.T.!
  assert.equal(computeStepCtSec(st.steps[0], proj), ctSingleS1);

  // C. Delete TextBox completely (`clearStepTextBox`) -> textBoxRect becomes null while all 3 photo slots stay 100% invariant!
  assert.equal(clearStepTextBox(proj, st.steps[0]), true);
  const afterDeletedTb = solveStationPages(st, proj)[0];
  assert.equal(afterDeletedTb.clusters[0].hasTextBox, false);
  assert.equal(afterDeletedTb.clusters[0].textBoxRect, null);
  for (let i = 0; i < 3; i += 1) {
    const r = afterDeletedTb.clusters[0].photoRects[i].rect;
    assert.ok(Math.abs(r.w - beforeRects[i].w) < 1e-9 && Math.abs(r.h - beforeRects[i].h) < 1e-9);
  }
});

// 13. Sequential 1..5 Single-Row Maximized Layout & 6..10 Left-to-Right Two-Row Layout + Zero-Clip Dynamic TextBoxes
test('Keep 1..5 slots in 1 maximized horizontal row with zero-clip dynamic TextBoxes, and start Row 2 left-to-right from the 6th slot', () => {
  // 4 photos MUST stay in 1 single horizontal row (not 2x2!) with large photos and roomy unclipped TextBoxes
  const st4 = createStation('A4');
  const proj4 = createProject({ stations: [st4] });
  for (let k = 0; k < 4; k += 1) {
    addImageToStation(proj4, st4.stationId, { naturalWidth: 1000, naturalHeight: 800 });
  }
  const pg4 = solveStationPages(st4, proj4)[0];
  assert.equal(pg4.clusters.length, 4);
  const yRow0 = pg4.clusters[0].photoRects[0].rect.y;
  for (let k = 0; k < 4; k += 1) {
    const cl = pg4.clusters[k];
    const pr = cl.photoRects[0].rect;
    const tb = cl.textBoxRect;
    assert.equal(pr.y, yRow0, 'All 4 photos must sit on 1 single horizontal row');
    assert.ok(pr.h >= 0.42, `Expected large photo height >= 0.42 on 4-photo single row, got ${pr.h}`);
    assert.ok(tb.h >= 0.12 && tb.y + tb.h <= 0.995, `Expected roomy in-bounds TextBox, got y=${tb.y}, h=${tb.h}`);
    const fitCheck = solveTextBoxFit(cl.compiled.lines, tb.w * pg4.wsWidthPt, tb.h * pg4.wsHeightPt, 11, 7.0);
    assert.equal(fitCheck.overflowed, false, 'Single-row 4-column TextBox must NEVER clip or overflow trilingual text');
    const measured = measureWrappedTextHeightPt(
      cl.compiled.lines,
      tb.w * pg4.wsWidthPt - (cl.tightMargins ? 5.6 : 10.0),
      cl.fontSizePt
    );
    assert.ok(
      measured.neededInnerHeightPt <= tb.h * pg4.wsHeightPt,
      `Measured wrapped text (${measured.neededInnerHeightPt}pt) exceeded TextBox height (${tb.h * pg4.wsHeightPt}pt)`
    );
    if (k > 0) {
      assert.ok(pr.x > pg4.clusters[k - 1].photoRects[0].rect.x, 'Photos 1..4 must run strictly left-to-right');
    }
  }

  // 10 dense trilingual Steps (2 rows x 5 narrow columns) must ALSO fit 100% inside their TextBoxes without clipping!
  const st10 = createStation('DIP10');
  const proj10 = createProject({ stations: [st10] });
  for (let k = 0; k < 10; k += 1) {
    const { sub } = addImageToStation(proj10, st10.stationId, { naturalWidth: 1000, naturalHeight: 800 });
    sub.params.location = 'EC1, EC2, EC3, EC4';
    sub.params.polarity = 'EC_STRIPE';
  }
  const pg10 = solveStationPages(st10, proj10)[0];
  assert.equal(pg10.clusters.length, 10);
  for (const cl of pg10.clusters) {
    const tb = cl.textBoxRect;
    const fit10 = solveTextBoxFit(cl.compiled.lines, tb.w * pg10.wsWidthPt, tb.h * pg10.wsHeightPt, 11, 7.0);
    assert.equal(fit10.overflowed, false, `Dense 10-slot 5-column TextBox overflowed at font ${cl.fontSizePt}pt!`);
  }

  // 7 photos: 1..5 on Row 1 left-to-right; 6..7 on Row 2 strictly left-to-right starting at col 0!
  const st7 = createStation('A7');
  const proj7 = createProject({ stations: [st7] });
  for (let k = 0; k < 7; k += 1) {
    addImageToStation(proj7, st7.stationId, { naturalWidth: 1000, naturalHeight: 800 });
  }
  const pg7 = solveStationPages(st7, proj7)[0];
  assert.equal(pg7.clusters.length, 7);
  const r1Y = pg7.clusters[0].photoRects[0].rect.y;
  const r2Y = pg7.clusters[5].photoRects[0].rect.y;
  assert.ok(r2Y > r1Y, '6th photo must start Row 2');
  for (let k = 0; k < 5; k += 1) {
    assert.equal(pg7.clusters[k].photoRects[0].rect.y, r1Y, `Photo ${k + 1} must be on Row 1`);
  }
  assert.equal(pg7.clusters[5].photoRects[0].rect.y, r2Y);
  assert.equal(pg7.clusters[6].photoRects[0].rect.y, r2Y);
  assert.ok(Math.abs(pg7.clusters[5].photoRects[0].rect.x - pg7.clusters[0].photoRects[0].rect.x) < 1e-9, '6th photo must align with Col 1');
  assert.ok(Math.abs(pg7.clusters[6].photoRects[0].rect.x - pg7.clusters[1].photoRects[0].rect.x) < 1e-9, '7th photo must align with Col 2');
});

// 14. User-Configurable Page & Print Format (mm) Normalization & Propagation
test('Resolve user-entered Page & Print Format (250x353 / 353x250 / JIS B4 / A4 / Custom mm) cleanly into layout solver', () => {
  assert.ok(PAPER_FORMAT_PRESETS.ISO_B4 && PAPER_FORMAT_PRESETS.JIS_B4 && PAPER_FORMAT_PRESETS.A3 && PAPER_FORMAT_PRESETS.A4);

  // Entering "250 x 353" (short side first) auto-normalizes to Landscape 353 x 250 mm
  const normSwap = resolvePrintFormat({
    presetId: 'CUSTOM',
    paperWidthMm: 250,
    paperHeightMm: 353,
    contentWidthMm: 208,
    contentHeightMm: 295,
    marginMm: 0,
    scalingMode: 'NO_SCALING'
  });
  assert.equal(normSwap.paperWidthMm, 353);
  assert.equal(normSwap.paperHeightMm, 250);
  assert.equal(normSwap.contentWidthMm, 295);
  assert.equal(normSwap.contentHeightMm, 208);

  // Custom user format propagates into solveStationPages row height & column width points
  const st = createStation('ASSY1');
  const proj = createProject({ stations: [st] });
  proj.meta.printFormat = resolvePrintFormat({
    presetId: 'JIS_B4',
    paperWidthMm: 364,
    paperHeightMm: 257,
    contentWidthMm: 316,
    contentHeightMm: 223,
    excelPaperCode: 13,
    scalingMode: 'FIT_ONE_PAGE',
    marginMm: 3
  });
  addImageToStation(proj, st.stationId, { naturalWidth: 1200, naturalHeight: 900 });

  const pg = solveStationPages(st, proj)[0];
  assert.equal(pg.printFormat.paperWidthMm, 364);
  assert.equal(pg.printFormat.paperHeightMm, 257);
  assert.equal(pg.printFormat.excelPaperCode, 13);
  assert.equal(pg.printFormat.scalingMode, 'FIT_ONE_PAGE');
  assert.equal(pg.printFormat.marginMm, 3);
  assert.ok(Math.abs(pg.wsWidthPt - pg.printFormat.totalWidthPt) < 0.2);
});

// 15. Company `.xlsx` Template Metrics Propagation (Non-Uniform A..S Columns + 1:1 Isotropic Aspect Ratio)
test('Company .xlsx template with non-uniform A..S columns & 56 rows preserves 1:1 photo aspect and exact total height', () => {
  const unevenCols = [6.5, 6.5, 9.2, 10.5, 3.5, 3.5, 3.5, 3.5, 8.8, 18.2, 17.4, 8.0, 8.0, 7.6, 12.0, 8.5, 6.2, 6.2, 6.2];
  const rowHts = [18, 18, 15, 15, 15, 15, ...new Array(48).fill(11.2), 18, 6];
  const st = createStation('ASSY130');
  const proj = createProject({ stations: [st] });
  proj.meta.excelTemplate = {
    sourceFileName: 'Mau_MOI_CongTy.xlsx',
    sourceSheetName: '003-01-00_1',
    paperName: 'ISO B4 (250×353)',
    totalRows: 56,
    signoffRow: 55,
    trailingBlankRows: [6],
    printAreaRef: '$A$1:$S$56',
    normalFont: { name: 'Calibri', sizePt: 11, mdwPx: 7, rawXml: '<font><sz val="11"/><name val="Calibri"/></font>' },
    colWidthsChars: unevenCols,
    rowHeightsPt: rowHts,
    fitToPage: false,
    printOptions: { horizontalCentered: true, verticalCentered: true },
    pageMargins: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0 },
    pageSetup: { paperSize: 42, orientation: 'landscape', scale: 100, attrs: { paperSize: '42', orientation: 'landscape', scale: '100' } },
    textBoxStyle: { fontName: 'Times New Roman', fontSizePt: 10.5, lIns: 45720, rIns: 45720, tIns: 27432, bIns: 27432 }
  };
  addImageToStation(proj, st.stationId, { naturalWidth: 1000, naturalHeight: 1000 });

  const tpl = resolveSheetTemplateMetrics(proj.meta);
  assert.equal(tpl.hasCustomTemplate, true);
  assert.equal(tpl.totalRows, 56);
  assert.equal(tpl.signoffRow, 55);
  assert.equal(tpl.textBoxBaseFontPt, 10.5);

  const pg = solveStationPages(st, proj)[0];
  assert.equal(pg.templateMetrics.hasCustomTemplate, true);
  assert.equal(pg.clusters[0].fontSizePt, 10.5, 'Must honor company template TextBox base font 10.5pt');
  const pr = pg.clusters[0].photoRects[0].rect;
  const bake = computeIsotropicSlotBakeSize(pr, pg.workspaceStartRow, pg.workspaceEndRow, pg.wsRowHeightsPt, tpl.colWidthsPt);
  const drawn = computeSubMediaDrawRect({ x: 0, y: 0, w: bake.widthPx, h: bake.heightPx }, 1000, 1000);
  const physAspect = ((drawn.drawW / bake.widthPx) * bake.picWPt) / ((drawn.drawH / bake.heightPx) * bake.picHPt);
  assert.ok(Math.abs(physAspect - 1.0) < 0.008, `1:1 square photo deformed on uneven template columns: ${physAspect}`);
});

// 16. HC-Weighted Line Balance Math & 2-Sheet Formula + Native Chart .xlsx Generation
test('Compute exact HC-weighted LOB%, UPPH, Shift Capacity, and build 2-sheet formula + chart Line Balance workbook', () => {
  const st1 = createStation('ASSY1');
  st1.hc = 2;
  st1.ctManualSec = 40; // Eff CT = 40 / 2 = 20s (Bottleneck)
  const st2 = createStation('TEST1');
  st2.hc = 1;
  st2.ctManualSec = 15; // Eff CT = 15 / 1 = 15s (Loss = 5s)
  const proj = createProject({ stations: [st1, st2], meta: { taktTimeSec: 18 } });
  addImageToStation(proj, st1.stationId, { naturalWidth: 800, naturalHeight: 600 });
  addImageToStation(proj, st2.stationId, { naturalWidth: 800, naturalHeight: 600 });

  const lb = computeLineBalance(proj, { lineEfficiency: 0.85 });
  assert.equal(lb.totalHc, 3);
  assert.equal(lb.totalWorkContentSec, 55);
  assert.equal(lb.bottleneckCtSec, 20);
  assert.equal(lb.bottleneckStationCode, 'ASSY1');
  assert.equal(lb.lobPercent, 91.7);
  assert.equal(lb.balanceLossPercent, 8.3);
  assert.equal(lb.totalLossTimeSec, 5);
  assert.equal(lb.lineUph, 180);
  assert.equal(lb.upph, 60);
  assert.equal(lb.shiftOutputs.h8Eff, 1224);
  assert.equal(lb.shiftOutputs.h10Eff, 1530);
  assert.equal(lb.shiftOutputs.h11Eff, 1683);

  const built = buildLineBalanceWorkbookEntries(proj, { lineEfficiency: 0.85 });
  const paths = built.zipEntries.map((e) => e.path);
  assert.ok(paths.includes('xl/worksheets/sheet1.xml'));
  assert.ok(paths.includes('xl/worksheets/sheet2.xml'));
  assert.ok(paths.includes('xl/charts/chart1.xml'));
  assert.ok(paths.includes('xl/drawings/drawing1.xml'));

  const s1 = built.zipEntries.find((e) => e.path === 'xl/worksheets/sheet1.xml').content;
  const s2 = built.zipEntries.find((e) => e.path === 'xl/worksheets/sheet2.xml').content;
  const styles = built.zipEntries.find((e) => e.path === 'xl/styles.xml').content;
  const ch = built.zipEntries.find((e) => e.path === 'xl/charts/chart1.xml').content;
  // Strict Times New Roman 11pt check (zero Calibri)
  assert.ok(styles.includes('<name val="Times New Roman"/>') && !styles.includes('Calibri'));
  assert.ok(ch.includes('typeface="Times New Roman"') && !ch.includes('Calibri'));
  // Zero Step / P.X.Y clutter inside Line Balance Excel
  assert.ok(!s1.includes('Step_Detail') && !s2.includes('P.1.1') && !s2.includes('STEP 1'));
  // Live cross-sheet INDEX/MATCH from Time_Study, HC-weighted LOB%, DataBar, per-bar color <c:dPt>, and T1..T5 stopwatch formula
  assert.ok(s1.includes('INDEX(Time_Study!$K$5:$K$6,MATCH(B29,Time_Study!$B$5:$B$6,0))'));
  assert.ok(s1.includes('IF(J5*M4&gt;0,J6/(J5*M4),0)'));
  assert.ok(s1.includes('<dataBar minLength="0" maxLength="100">'));
  assert.ok(s2.includes('IF(COUNT(F5:J5)&gt;0,ROUND(AVERAGE(F5:J5),2),E5)'));
  assert.ok(ch.includes('<c:barChart>') && ch.includes('<c:lineChart>') && ch.includes('<c:dPt>'));

  // Empty project edge case must not produce inverted cell ranges ($B$5:$B$4)
  const emptyProj = createProject({ stations: [] });
  const emptyBuilt = buildLineBalanceWorkbookEntries(emptyProj);
  const emptyS1 = emptyBuilt.zipEntries.find((e) => e.path === 'xl/worksheets/sheet1.xml').content;
  assert.ok(emptyS1.includes('Time_Study!$K$5:$K$5'), 'Empty project must keep valid non-inverted Time_Study range');
});

test('Inline Machine Library (immutable assetId + editable aliasCode), HC=0 Exclusion & 2-Way 3D Bridge', () => {
  const lib = loadMachineLibrary();
  assert.ok(lib.length >= 28, 'Built-in inline machine library must have 28 entries including JIGLOAD and Wave 40 machines');
  assert.equal(resolveMachineEntry('JIGLOAD', lib)?.assetId, 'VIRTUAL_JIGLOAD_STATION', 'JIGLOAD machine must map to VIRTUAL_JIGLOAD_STATION');
  assert.ok(!lib.some((m) => m.assetId === 'MCH_ICT_FCT_01'), 'OP-tended ICT/FCT must be excluded from Inline Machine Library');

  // Alias collision guard blocks OP station patterns and duplicate aliases
  const badOp = validateMachineAlias(lib, 'MCH_WAVE_SOLDER_PTH_01', 'HI1');
  assert.equal(badOp.ok, false, 'Alias colliding with OP station code HI1 must be rejected');
  const dupAlias = validateMachineAlias(lib, 'MCH_WAVE_SOLDER_PTH_01', 'FLUX');
  assert.equal(dupAlias.ok, false, 'Alias colliding with existing machine FLUX must be rejected');

  // Renaming aliasCode NEVER mutates canonical immutable assetId or defaultCode
  const renamed = updateMachineAlias('MCH_WAVE_SOLDER_PTH_01', 'HAN_SONG', {}, lib);
  assert.equal(renamed.ok, true);
  assert.equal(renamed.entry.assetId, 'MCH_WAVE_SOLDER_PTH_01');
  assert.equal(renamed.entry.defaultCode, 'WAVE');
  assert.equal(renamed.entry.aliasCode, 'HAN_SONG');
  assert.equal(resolveMachineEntry('HAN_SONG', renamed.entries)?.assetId, 'MCH_WAVE_SOLDER_PTH_01');
  assert.equal(resolveMachineEntry('WAVE', renamed.entries)?.assetId, 'MCH_WAVE_SOLDER_PTH_01');

  // Custom machine entry creation
  const added = upsertCustomMachine(
    { aliasCode: 'UV_OVEN', displayName: 'Lò sấy UV', category: 'SOLDER', lengthMm: 1500, defaultCtSec: 6 },
    renamed.entries
  );
  assert.equal(added.ok, true);
  assert.equal(added.entry.assetId, 'CUSTOM_UV_OVEN');

  // Build hybrid PTH line with OP stations + Inline Machine nodes
  const hi1 = createStation('HI1');
  hi1.hc = 2;
  hi1.ctManualSec = 24;
  const sub1 = addImageToStation(createProject({ stations: [hi1] }), hi1.stationId, {
    naturalWidth: 800,
    naturalHeight: 600,
    imageDataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  }).sub;
  sub1.params.partCode = 'CAP-470UF';
  sub1.params.partName = 'Tụ điện 470uF';
  sub1.params.toolName = 'Kìm cắt chân';

  const waveEntry = resolveMachineEntry('MCH_WAVE_SOLDER_PTH_01', added.entries);
  const fluxEntry = resolveMachineEntry('MCH_FLUX_SPRAY_01', added.entries);
  const unjigEntry = resolveMachineEntry('VIRTUAL_UNJIG_STATION', added.entries);
  const tu1 = createStation('TU1');
  tu1.hc = 1;
  tu1.ctManualSec = 10;

  const hybridProj = createProject({
    meta: { modelName: 'PTH-DEMO-01', taktTimeSec: 15 },
    stations: [
      hi1,
      createMachineFlowNode(fluxEntry),
      createMachineFlowNode(waveEntry),
      createMachineFlowNode(unjigEntry),
      tu1
    ]
  });

  // Inline machine nodes must NOT distort Direct-OP HC or LOB% or Line Balance workbook rows
  const lb = computeLineBalance(hybridProj);
  assert.equal(lb.stationCount, 2, 'Only 2 OP stations counted in Line Balance');
  assert.equal(lb.totalHc, 3, 'Inline machines have HC=0 and must not be added to totalHc');
  const lbWb = buildLineBalanceWorkbookEntries(hybridProj);
  const s1Xml = lbWb.zipEntries.find((e) => e.path === 'xl/worksheets/sheet1.xml').content;
  assert.ok(!s1Xml.includes('HAN_SONG') && !s1Xml.includes('FLUX'), 'Line Balance sheet must exclude HC=0 machine nodes');

  // Build lightweight moi_line_bridge_v1 payload -> zero base64 blobs, preserves exact 5-node flow order
  const bridge = buildMoiToLayoutPayload(hybridProj, added.entries);
  const serialized = JSON.stringify(bridge);
  assert.equal(bridge.schema, MOI_BRIDGE_SCHEMA);
  assert.ok(!serialized.includes('data:image/'), 'Bridge payload must NEVER carry base64 images');
  assert.equal(bridge.stations.length, 5, 'Flow order preserves all 5 nodes (2 OP + 3 Machine)');
  assert.equal(bridge.stations[0].kind, 'OP');
  assert.equal(bridge.stations[0].bomParts.length, 1);
  assert.equal(bridge.stations[0].bomParts[0].partCode, 'CAP-470UF');
  assert.equal(bridge.stations[2].kind, 'MACHINE');
  assert.equal(bridge.stations[2].stationCode, 'HAN_SONG');
  assert.equal(bridge.stations[2].machineAssetId, 'MCH_WAVE_SOLDER_PTH_01');
  assert.equal(bridge.stations[3].isVirtualUnjig, true);
  assert.equal(bridge.stations[3].hasDefaultOp, true);

  // Reverse feedback LAYOUT_TO_MOI updates OP HC & C.T. cleanly while leaving MACHINE nodes untouched
  const fbRes = applyLayoutFeedbackToMoiProject(hybridProj, {
    lineCode: 'PTH-DEMO-01',
    stations: [
      { stationCode: 'HI1', actualHc: 3, simulatedCtSec: 27.5 },
      { stationCode: 'TU1', actualHc: 2, simulatedCtSec: 12.0 }
    ]
  });
  assert.equal(fbRes.updatedCount, 2);
  assert.equal(hybridProj.stations[0].hc, 3);
  assert.equal(hybridProj.stations[0].ctManualSec, 27.5);
  assert.equal(hybridProj.stations[2].hc, 0, 'Machine node HC remains 0');
});

// 18. 6-Track Copilot Knowledge Core, 130+ Glossary Integrity, Dedupe & Custom Glossary
test('Glossary 130+ terms (zero Traditional ZH leaks), 6 Copilot tracks, dedupePhraseOverlap & customGlossary', () => {
  assert.ok(MASTER_SHOP_FLOOR_GLOSSARY.length >= 120, 'Master glossary must contain at least 120 shop-floor terms');
  assert.ok(BUILTIN_ACTION_LABELS.length >= 46, 'Registry must expose all 46 built-in labels including SMT');

  // Verify zero Traditional Chinese characters inside built-in glossary ZH column
  for (const term of MASTER_SHOP_FLOOR_GLOSSARY) {
    for (const ch of term.zh) {
      assert.ok(!TRAD_TO_SIMP_ZH_MAP[ch], `Glossary ZH "${term.zh}" contains Traditional char "${ch}"`);
    }
  }

  // Verify every specialist track has labels, rich self-contained Instructions (within 8000-char M365 Copilot Agent limit), and 5 flat Excel sheets
  const proj = createProject();
  for (const tid of COPILOT_TRACK_ORDER) {
    const { primary } = getActionLabelsByCopilotTrack(tid, proj);
    assert.ok(primary.length >= 4, `Track ${tid} must have >= 4 primary labels`);
    const md = buildTrackInstructionsMd(tid, proj);
    assert.ok(md.length >= 3500 && md.length <= 8000, `Instructions_${tid}.md must be rich (3500..8000 chars, got ${md.length})`);
    assert.ok(md.includes('BỐI CẢNH CỦA NGƯỜI DÙNG'), `Instructions_${tid}.md must explain user context`);
    assert.ok(md.includes('MỤC TIÊU CỦA NGƯỜI DÙNG'), `Instructions_${tid}.md must explain user goal`);
    assert.ok(md.includes('NHIỆM VỤ CỤ THỂ CỦA COPILOT'), `Instructions_${tid}.md must define strict Copilot mission`);
    assert.ok(md.includes('VÍ DỤ MẪU THỰC TẾ'), `Instructions_${tid}.md must include inline worked examples`);
    const entries = buildTrackLibraryXlsxEntries(tid, proj);
    assert.ok(entries.some((e) => e.path === 'xl/worksheets/sheet5.xml'), `Library_${tid}.xlsx must have 5 flat sheets`);
  }

  // Verify benchmark 20 cases workbook entries
  const bench = buildBenchmark20XlsxEntries();
  assert.ok(bench.some((e) => e.path === 'xl/worksheets/sheet2.xml'));

  // Verify custom glossary upsert, localization, dedupePhraseOverlap, and delete
  upsertCustomGlossaryTerm(proj, {
    track: 'AS',
    vi: 'nắp chụp chống bụi',
    zh: '防尘盖',
    en: 'dust cap',
    aliases: ['nắp bịt bụi']
  });
  assert.equal(localizeTermForLang('nắp bịt bụi', 'zh', proj), '防尘盖');
  assert.equal(localizeTermForLang('nắp bịt bụi', 'en', proj), 'dust cap');
  assert.equal(getEffectiveGlossary(proj).some((g) => g.vi === 'nắp chụp chống bụi'), true);
  assert.equal(dedupePhraseOverlap('bắt vít vít M2.5', 'vi'), 'bắt vít M2.5');
  assert.equal(dedupePhraseOverlap('fasten screw screw', 'en'), 'fasten screw');
  assert.equal(dedupePhraseOverlap('贴标签条码标签', 'zh'), '贴条码标签');
  assert.equal(deleteCustomGlossaryTerm(proj, 'nắp chụp chống bụi'), true);
});

// 19. Tier-1 Offline Matcher, 4 Safety Guards, Copilot 8-Column Parser & Inverted 3-Zone QA Gate
test('Tier-1 auto-pass vs 4 Safety Guards, 8-column visual-pointer parser, and inverted QA Gate', () => {
  const proj = createProject();

  // Track routing
  assert.equal(detectCopilotTrackFromContext('SMT2', 'SMT2', 'In kem hàn SPI'), 'SMT');
  assert.equal(detectCopilotTrackFromContext('HI1', 'HI1', 'Cắm kiện PTH'), 'HI');
  assert.equal(detectCopilotTrackFromContext('VI1', 'TU1', 'Bổ hàn và tra keo'), 'TU');
  assert.equal(detectCopilotTrackFromContext('A2', 'ASSY130', 'Lắp ráp vỏ'), 'AS');
  assert.equal(detectCopilotTrackFromContext('FT1', 'HP1', 'Đo Hi-Pot'), 'TEST');
  assert.equal(detectCopilotTrackFromContext('PK1', 'PACK', 'Đóng thùng carton'), 'PK');

  // Protected token extraction keeps ONLY P.X.Y, qty>=2, polarity, PASS/FAIL/MES — excludes BOM PN, specs & PCB coords!
  const toks = extractProtectedTokens(
    '1. Cắm 2 tụ hóa (PN: 97402-000881A01) vào EC1, EC2 lực 3.5±0.5 kgf·cm vạch trắng cực âm (-) (P.1.1).'
  );
  assert.ok(toks.includes('P.1.1') && toks.includes('2') && toks.includes('(-)'));
  assert.ok(!toks.some((t) => t.includes('97402') || t === 'EC1' || t.includes('kgf')));

  // Multi-PXY split preserves both sequential and grouped references
  const splitSeq = splitRawByPxyClauses('Cắm dây cáp CN1 (P.1.1). Bắt 2 vít M2 tại ①② (P.1.2).');
  assert.equal(splitSeq.length, 2);
  assert.equal(splitSeq[0].pxy, 'P.1.1');
  assert.equal(splitSeq[1].pxy, 'P.1.2');
  const splitGrp = splitRawByPxyClauses('Đặt sản phẩm vào khay định hình (P.1.1, P.1.2).');
  assert.equal(splitGrp.length, 1);
  assert.equal(splitGrp[0].pxy, 'P.1.1, P.1.2');

  // Safety Guard 1: NEGATION_GUARD blocks operational prohibition
  const negRes = matchClauseLocally(
    'Chú ý không dùng tô vít điện ở bước này, chỉ vặn gá bằng tay 2 vít định vị khung quạt.',
    'AS',
    proj
  );
  assert.equal(negRes.decision, 'NEED_COPILOT');
  assert.ok(negRes.guards.includes('NEGATION_GUARD'));

  // Safety Guard 2: NO_HIT_GUARD blocks unknown non-standard instruction
  const noHit = matchClauseLocally('Ghi ngày sản xuất lên mặt trong của bìa mẫu kiểm tra riêng.', 'PK', proj);
  assert.equal(noHit.decision, 'NEED_COPILOT');
  assert.ok(noHit.guards.includes('NO_HIT_GUARD') || noHit.guards.includes('LOW_MARGIN_GUARD'));

  // Clean standard sentence passes Tier 1 automatically with visual posRef
  const cleanYellow = matchClauseLocally(
    'Kiểm tra kem hàn qua máy SPI tại vùng đánh dấu vàng U1, U5 đảm bảo không lệch hay thiếu thiếc.',
    'SMT',
    proj
  );
  assert.equal(cleanYellow.decision, 'AUTO_PASS');
  assert.equal(cleanYellow.labelId, 'SMT_PRINT_SPI');
  assert.equal(cleanYellow.slots.posRef, 'YELLOW_MARK');

  // Parse clean Copilot 8-column Markdown output
  const mdPaste = [
    '| BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi |',
    '|---|---|---|---|---|---|---|---|',
    '| AS1_S10 | P.1.1 | ASM_CONNECT_CABLE | dây cáp | NONE | 1 | NONE | - |',
    '| AS1_S10 | P.1.2 | ASM_FASTEN_SCREW | - | QTY_POS | 2 | NONE | - |',
    '| AS2_S11 | - | CUSTOM | - | NONE | 2 | NONE | Vặn gá tay 2 vít định vị, không dùng tô vít điện |'
  ].join('\n');
  const parsed = parseCopilotTableOutput(mdPaste);
  assert.equal(parsed.rows.length, 3);
  assert.equal(parsed.byBoxId.get('AS1_S10').length, 2);
  assert.equal(parsed.byBoxId.get('AS1_S10')[1].posRef, 'QTY_POS');

  // Merge + Inverted QA Gate checks: QA_PASS (+ strippedSpecs note), FORBIDDEN_CONTENT_LEAK, PXY_OR_QTY_MISSING, VI_LEAK, TRAD_ZH
  const fakeBoxes = [
    {
      boxId: 'HP1_S1',
      sheetName: 'HP1',
      stationCode: 'HP1',
      track: 'TEST',
      rawVi: 'Chạy đo an toàn điện Hi-Pot 1500VAC / 3s tại AC-IN xác nhận PASS.',
      oldEn: '',
      oldZh: '',
      protectedTokens: ['PASS']
    },
    {
      boxId: 'AS1_S2',
      sheetName: 'AS1',
      stationCode: 'AS1',
      track: 'AS',
      rawVi: 'Bắt 2 vít tại ①② lực 3.5±0.5 kgf·cm (P.1.2).',
      oldEn: '',
      oldZh: '',
      protectedTokens: ['P.1.2', '2']
    },
    {
      boxId: 'AS1_S3',
      sheetName: 'AS1',
      stationCode: 'AS1',
      track: 'AS',
      rawVi: 'Dán miếng chống trượt đặc biệt.',
      oldEn: '',
      oldZh: '',
      protectedTokens: []
    },
    {
      boxId: 'AS1_S4',
      sheetName: 'AS1',
      stationCode: 'AS1',
      track: 'AS',
      rawVi: 'Kiểm tra thiết bị ngoại lệ.',
      oldEn: 'Inspect special part.',
      oldZh: '檢查設備。',
      protectedTokens: []
    }
  ];
  const t1 = analyzeExtractedBoxesTier1(fakeBoxes, proj);
  const copilotOverride = [
    // Bad CUSTOM that leaked torque spec "3.5±0.5 kgf·cm" & PCB coord "①②" -> FORBIDDEN_CONTENT_LEAK (red)
    { boxId: 'AS1_S2', pxy: 'P.1.2', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 2, polarity: 'NONE', customVi: 'Bắt 2 vít tại ①② lực 3.5±0.5 kgf·cm' },
    // Untranslated Vietnamese noun -> VI_LEAK_IN_EN_ZH (yellow)
    { boxId: 'AS1_S3', pxy: '', labelId: 'ASM_PASTE_LABEL', partName: 'miếng chống trượt đặc biệt', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
    // CUSTOM with Traditional Chinese oldZh -> TRAD_ZH_LEAK + CUSTOM_REVIEW
    { boxId: 'AS1_S4', pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: 'Kiểm tra thiết bị ngoại lệ' }
  ];
  const audited = compileAndAuditMergedBoxes(fakeBoxes, t1, copilotOverride, proj);
  const hpItem = audited.compiledMap.get('HP1_S1');
  assert.equal(hpItem.qa.severity, 'pass');
  assert.ok(!hpItem.compiled.byLang.vi.includes('1500VAC') && !hpItem.compiled.byLang.vi.includes('AC-IN'), 'Spec & coord must NOT appear in compiled TextBox');
  assert.ok(hpItem.qa.strippedSpecs.some((s) => s.includes('1500VAC')), 'Stripped spec must be recorded as side-note for bottom Tool/Spec verification');
  assert.ok(audited.compiledMap.get('AS1_S2').qa.qaFlags.includes('FORBIDDEN_CONTENT_LEAK'));
  assert.equal(audited.compiledMap.get('AS1_S2').qa.severity, 'error');
  assert.ok(audited.compiledMap.get('AS1_S3').qa.qaFlags.includes('VI_LEAK_IN_EN_ZH'));
  assert.ok(audited.compiledMap.get('AS1_S4').qa.qaFlags.includes('TRAD_ZH_LEAK'));
  assert.equal(normalizeTraditionalToSimplifiedZh('檢查設備'), '检查设备');
});

console.log(`\nALL ${passed} ISO B4 A1:S54 SUITES PASSED CLEANLY!`);
