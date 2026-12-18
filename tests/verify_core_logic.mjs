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
  aggregateStationBomAndTools
} from '../js/core/bomAggregator.js';
import {
  computeStepCtSec
} from '../js/core/lineBalance.js';
import {
  solveStationPages,
  solveTextBoxFit
} from '../js/core/layoutSolver.js';
import {
  buildDemoPthLineProject
} from '../js/storage/idbStore.js';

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

  // Layout solver must separate OK/NG into right comparison column without TextBox
  const pages = solveStationPages(st, proj);
  assert.equal(pages[0].clusters.length, 1);
  assert.equal(pages[0].clusters[0].photoRects.length, 2);
  assert.equal(pages[0].okNgRects.length, 2);
  assert.ok(pages[0].okNgRects[0].rect.x > pages[0].clusters[0].textBoxRect.x + pages[0].clusters[0].textBoxRect.w);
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
      vi: 'Cắm liệu[[ {partName}]] ({partCode})[[ vào {locations}]][[ theo hướng {polarityText}]]',
      zh: '插件[[{partName}]]（{partCode}）[[至 {locations}]][[（{polarityText}）]]',
      en: 'Insert[[ {partName}]] ({partCode})[[ into {locations}]][[ ({polarityText})]]'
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
  assert.equal(comp.lines[1].text, 'Cắm liệu vào C10, C11 theo hướng vạch trắng về dấu (-).');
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

// 6. Zero Part Codes in Built-in & Demo Operation Text while Preserved in BOM Table
test('Never print BOM Part Code (partCode) inside operation Floating TextBoxes while keeping BOM aggregation intact', () => {
  const demo = buildDemoPthLineProject();
  for (const st of demo.stations) {
    const bomCodes = aggregateStationBomAndTools(st)
      .bom.map((b) => b.partCode)
      .filter(Boolean);
    for (const stp of st.steps) {
      const comp = compileStepContent(stp, demo);
      for (const ln of comp.lines) {
        for (const code of bomCodes) {
          assert.ok(!ln.text.includes(code), `Part code ${code} leaked into text: ${ln.text}`);
        }
      }
    }
  }
});

// 7. Uniform Photo Slot Layout (`Mẫu MOI mới` Standard: aligned top slots, 68% 1-row cap, 56% 1-photo cap, uniform OK/NG stack)
test('Maintain uniform aligned Step photo slots, 68% single-row vertical cap, and uniform OK/NG column slots', () => {
  // Single photo alone on page -> capped to 56% usable width and <= 68% vertical height, anchored top-left
  const stSingle = createStation('VI10');
  const projSingle = createProject({ stations: [stSingle] });
  addImageToStation(projSingle, stSingle.stationId, { naturalWidth: 1600, naturalHeight: 900 });
  const pgSingle = solveStationPages(stSingle, projSingle)[0];
  assert.ok(pgSingle.clusters[0].clusterRect.h <= 0.68 + 1e-6);
  assert.ok(pgSingle.clusters[0].clusterRect.w < 0.60);
  assert.equal(pgSingle.clusters[0].photoRects[0].rect.x, 0.012);
  assert.equal(pgSingle.clusters[0].photoRects[0].rect.y, 0.016);

  // Two merged photos (P.1.1 + P.1.2) with different raw dimensions + OK/NG -> uniform equal-width sibling slots & uniform OK/NG slots
  const st = createStation('ASSY10');
  const proj = createProject({ stations: [st] });
  const p1 = addImageToStation(proj, st.stationId, { naturalWidth: 900, naturalHeight: 1200 });
  addImageToStation(
    proj,
    st.stationId,
    { naturalWidth: 1600, naturalHeight: 900 },
    { targetStepId: p1.step.stepId }
  );
  addImageToStation(
    proj,
    st.stationId,
    { naturalWidth: 1000, naturalHeight: 1000 },
    { targetStepId: p1.step.stepId, role: 'OK_SAMPLE', params: { toolName: '' } }
  );
  addImageToStation(
    proj,
    st.stationId,
    { naturalWidth: 1280, naturalHeight: 720 },
    { targetStepId: p1.step.stepId, role: 'NG_SAMPLE', params: { toolName: '' } }
  );

  const pg = solveStationPages(st, proj)[0];
  const r0 = pg.clusters[0].photoRects[0].rect;
  const r1 = pg.clusters[0].photoRects[1].rect;
  const tb = pg.clusters[0].textBoxRect;
  const rOk = pg.okNgRects[0].rect;
  const rNg = pg.okNgRects[1].rect;

  assert.ok(Math.abs(r0.w - r1.w) < 1e-6, 'Sibling P.1.1 & P.1.2 slots must have equal width');
  assert.ok(Math.abs(r0.h - r1.h) < 1e-6, 'Sibling P.1.1 & P.1.2 slots must have equal height');
  assert.equal(r0.y, r1.y);
  assert.equal(tb.x, r0.x);
  assert.ok(Math.abs(tb.w - (r1.x + r1.w - r0.x)) < 1e-6, 'Floating TextBox must span exact P.1.1..P.1.2 width');
  assert.equal(rOk.w, 0.275);
  assert.equal(rNg.w, 0.275);
  assert.ok(Math.abs(rOk.h - rNg.h) < 1e-6, 'OK & NG slots must share identical height');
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

console.log(`\nALL ${passed} ISO B4 A1:S54 SUITES PASSED CLEANLY!`);
