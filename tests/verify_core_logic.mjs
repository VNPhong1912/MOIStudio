/**
 * verify_core_logic.mjs
 * Automated regression & contract test suite for MOI Logic Studio pure core engine.
 */

import assert from 'node:assert/strict';
import {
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
  reindexProject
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
  solveStationPages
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

console.log('=== MOI Logic Studio — Updated Core Rules Verification ===');

// 1. Station Family Prefix Detection
test('Detect all 7 electronic manufacturing station families accurately', () => {
  assert.equal(detectStationFamily('Input'), 'INPUT');
  assert.equal(detectStationFamily('HI1'), 'HI_DIP');
  assert.equal(detectStationFamily('DIP2'), 'HI_DIP');
  assert.equal(detectStationFamily('WS1'), 'WAVE');
  assert.equal(detectStationFamily('VI1'), 'VI_TU');
  assert.equal(detectStationFamily('A1'), 'ASSEMBLY');
  assert.equal(detectStationFamily('FT1'), 'TEST');
  assert.equal(detectStationFamily('PK1'), 'PACKING');
});

// 2. Zero "1. 2. 3." Prefixes & Zero Red Warning (※) Lines
test('Ensure zero "1. 2. 3." prefixes and zero red warning (※) lines across all MOI boxes', () => {
  const demo = buildDemoPthLineProject();
  for (const st of demo.stations) {
    for (const stp of st.steps) {
      const comp = compileStepContent(stp, demo);
      for (const ln of comp.lines) {
        assert.ok(!/^\d+\s*[.)、]/.test(ln.text), `Unexpected numeric prefix in: ${ln.text}`);
        assert.ok(!ln.text.includes('※'), `Unexpected warning symbol ※ in: ${ln.text}`);
        assert.equal(ln.isWarning, undefined);
      }
    }
  }
});

// 3. P.X.Y Sub-Image Clause Fusion & Merge/Split Hierarchy
test('Maintain P.X.Y hierarchy on merge/split and fuse P.1.1 + P.1.2 without numeric prefix', () => {
  const stIn = createStation('Input');
  const proj = createProject({ stations: [stIn] });

  addImageToStation(proj, stIn.stationId, { fileName: '1_jig.jpg' });
  const r2 = addImageToStation(proj, stIn.stationId, { fileName: '2_lock.jpg' }, { actionLabelId: 'IN_LOCK_CLAMP' });
  addImageToStation(proj, stIn.stationId, { fileName: '3_insert.jpg' });

  mergeStepIntoPrevious(proj, stIn.stationId, r2.step.stepId);
  assert.equal(stIn.steps.length, 2);
  assert.equal(stIn.steps[0].subItems[0].badge, 'P.1.1');
  assert.equal(stIn.steps[0].subItems[1].badge, 'P.1.2');

  const comp = compileStepContent(stIn.steps[0], proj);
  assert.ok(comp.instructionsByLang.vi.includes('(P.1.1)'));
  assert.ok(comp.instructionsByLang.vi.includes('(P.1.2)'));
  assert.ok(!/^\d+\./.test(comp.instructionsByLang.vi));

  const sub12Id = stIn.steps[0].subItems[1].subId;
  splitSubMediaToNewStep(proj, stIn.stationId, stIn.steps[0].stepId, sub12Id);
  assert.equal(stIn.steps.length, 3);
});

// 4. Full Library & Translation Customization + System Variable Coordination
test('Edit built-in Label templates, plain ({var}) tokens, and Polarity dictionary seamlessly', () => {
  const stDip = createStation('DIP1');
  const proj = createProject({ stations: [stDip] });

  // Customize built-in DIP_INSERT_POLAR using both [[...]] and plain ({partCode})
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

  // Customize Polarity phrase
  savePolarityOverride(proj, 'WHITE_STRIPE', {
    label: 'Vạch âm (-)',
    vi: 'vạch trắng về dấu (-)',
    zh: '白线对准(-)号',
    en: 'white bar to (-)'
  });

  // Case A: User boxes C10, C11 on canvas without entering partCode -> plain ({partCode}) must vanish cleanly!
  const { step, sub } = addImageToStation(proj, stDip.stationId, { fileName: 'dip.png' }, {
    actionLabelId: 'DIP_INSERT_POLAR',
    params: { polarity: 'WHITE_STRIPE' }
  });
  sub.annotations.push(
    { type: 'REGION_BOX', xPct: 0.2, yPct: 0.2, wPct: 0.1, hPct: 0.1, label: 'C10' },
    { type: 'REGION_BOX', xPct: 0.5, yPct: 0.2, wPct: 0.1, hPct: 0.1, label: 'C11' }
  );

  const compNoPn = compileStepContent(step, proj);
  assert.equal(compNoPn.instructionsByLang.vi, 'Cắm liệu vào C10, C11 theo hướng vạch trắng về dấu (-).');
  assert.ok(!compNoPn.instructionsByLang.zh.includes('（）'));
  assert.ok(!compNoPn.instructionsByLang.en.includes('()'));

  // Verify edited C.T. coordinates with system (1.5 + 3.0 * 2 = 7.5s)
  assert.equal(computeStepCtSec(step, proj), 7.5);

  // Case B: User supplies partCode -> binds into both sentence AND bottom BOM table
  sub.params.partCode = '97402-999';
  sub.params.partName = 'Tụ lọc';
  const compWithPn = compileStepContent(step, proj);
  assert.equal(
    compWithPn.instructionsByLang.vi,
    'Cắm liệu Tụ lọc (97402-999) vào C10, C11 theo hướng vạch trắng về dấu (-).'
  );
  const bomAgg = aggregateStationBomAndTools(stDip);
  assert.equal(bomAgg.bom[0].partCode, '97402-999');
  assert.equal(bomAgg.bom[0].qty, 2);
  assert.equal(bomAgg.bom[0].remark, 'C10, C11');

  // Reset back to factory default
  resetOrDeleteActionLabel(proj, 'DIP_INSERT_POLAR');
  resetPolarityOverride(proj, 'WHITE_STRIPE');
  assert.equal(findActionLabelById('DIP_INSERT_POLAR', proj).isOverridden, false);
});

// 5. Smart MOI Page Layout Solver
test('Solve B4 grid layout, Image-First >= 62% budget, and 10-step pagination', () => {
  const stAssy = createStation('A1');
  const proj = createProject({ stations: [stAssy] });
  for (let i = 0; i < 11; i += 1) {
    addImageToStation(proj, stAssy.stationId, { naturalWidth: 1200, naturalHeight: 900 });
  }
  const pages = solveStationPages(stAssy, proj, 10);
  assert.equal(pages.length, 2);
  assert.ok(pages[0].cells.every((c) => c.imageHeightPct >= 62));
});

// 6. Custom Learned Label
test('Create and compile user-created Custom Action Label', () => {
  const custom = createCustomActionLabel({
    family: 'ASSEMBLY',
    shortVi: 'Tra kem tản nhiệt',
    templateVi: 'Bơm đều kem tản nhiệt[[ {partName}]] ({partCode})[[ lên lưng chip {locations}]]',
    templateZh: '于[[ {locations}]]涂布导热膏[[{partName}]]（{partCode}）',
    templateEn: 'Dispense thermal paste[[ {partName}]] ({partCode})[[ onto {locations}]]'
  });
  const st = createStation('A2');
  const proj = createProject({ stations: [st], customActionLabels: [custom] });
  reindexProject(proj);
  const { step } = addImageToStation(proj, st.stationId, {}, {
    actionLabelId: custom.id,
    params: { locations: ['U1'], partCode: 'TG-7783' }
  });
  const compiled = compileStepContent(step, proj);
  assert.equal(compiled.instructionsByLang.vi, 'Bơm đều kem tản nhiệt (TG-7783) lên lưng chip U1.');
});

// 7. Meanee-Style Ordered Language Toggle ("First toggled ON is written first") & Smart Doc No
test('Meanee-style ordered language toggle writes first-enabled language first', () => {
  const demo = buildDemoPthLineProject();
  const step1 = demo.stations[1].steps[0]; // HI1 Step 1

  let order = [];
  order = toggleLanguageInOrder(order, 'zh'); // 1st: Chinese
  order = toggleLanguageInOrder(order, 'vi'); // 2nd: Vietnamese
  assert.deepEqual(order, ['zh', 'vi']);

  demo.meta.langOrder = order;
  const compiled = compileStepContent(step1, demo);
  assert.equal(compiled.lines.length, 2);
  assert.equal(compiled.lines[0].lang, 'zh');
  assert.equal(compiled.lines[1].lang, 'vi');

  // Toggle 'zh' OFF, then 'en' ON -> ['vi', 'en']
  order = toggleLanguageInOrder(order, 'zh');
  order = toggleLanguageInOrder(order, 'en');
  assert.deepEqual(order, ['vi', 'en']);
  demo.meta.langOrder = order;
  const compiled2 = compileStepContent(step1, demo);
  assert.equal(compiled2.lines[0].lang, 'vi');
  assert.equal(compiled2.lines[1].lang, 'en');

  // Smart Doc No check
  demo.meta.docNoPrefix = 'WI-240W-001';
  const pagesExact = solveStationPages(demo.stations[1], demo);
  assert.equal(pagesExact[0].header.docNo, 'WI-240W-001');

  demo.meta.docNoPrefix = 'MOI-';
  const pagesPrefix = solveStationPages(demo.stations[1], demo);
  assert.equal(pagesPrefix[0].header.docNo, 'MOI-HI1');
});

console.log(`\nALL ${passed} UPDATED CORE SUITES PASSED CLEANLY!`);
