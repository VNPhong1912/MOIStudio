/**
 * verify_copilot_e2e.mjs
 * Suite #20 — Full End-to-End OpenXML Round-Trip Verification for:
 *  1. Real multi-sheet VBA `.xlsx` with media PNG, sharedStrings, and Floating TextBoxes (`<xdr:sp>`)
 *  2. `extractTextBoxesFromVbaXlsx` -> `analyzeExtractedBoxesTier1` -> `formatTrackBatchForCopilot`
 *  3. Simulated Copilot 9-column paste -> `compileAndAuditMergedBoxes`
 *  4. Non-destructive `injectCompiledTextBoxesIntoVbaXlsx` preserving 100% media bytes & sheet XML
 *  5. Complete 6-Track Specialist Copilot `.ZIP` bundle + 20-Case Benchmark `.xlsx`
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createProject } from '../js/core/schema.js';
import { buildZipBlob } from '../js/export/xlsxExporter.js';
import { openZipArchive } from '../js/export/zipReader.js';
import {
  analyzeExtractedBoxesTier1,
  compileAndAuditMergedBoxes
} from '../js/core/copilotLocalMatcher.js';
import {
  extractTextBoxesFromVbaXlsx,
  formatTrackBatchForCopilot,
  injectCompiledTextBoxesIntoVbaXlsx
} from '../js/export/xlsxCopilotBridge.js';
import {
  buildAllSixCopilotPacksZipEntries
} from '../js/export/copilotPackExporter.js';

function makeDummyPngBytes() {
  return new Uint8Array([
    137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
    0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137,
    0, 0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1,
    13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130
  ]);
}

async function buildMockVbaXlsxBytes() {
  const pngBytes = makeDummyPngBytes();
  const entries = [
    {
      path: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
  <Override PartName="/xl/drawings/drawing2.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
</Types>`
    },
    {
      path: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    },
    {
      path: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="HI1" sheetId="1" r:id="rId1"/>
    <sheet name="AS1" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`
    },
    {
      path: 'xl/sharedStrings.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="4" uniqueCount="4">
  <si><t>HI1</t></si>
  <si><t>Cắm kiện PTH</t></si>
  <si><t>ASSY130</t></si>
  <si><t>Lắp ráp vỏ và bắt vít</t></si>
</sst>`
    },
    {
      path: 'xl/worksheets/sheet1.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    <row r="4"><c r="I4" t="s"><v>0</v></c><c r="J4" t="s"><v>1</v></c></row>
  </sheetData>
  <drawing r:id="rId1"/>
</worksheet>`
    },
    {
      path: 'xl/worksheets/_rels/sheet1.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
    },
    {
      path: 'xl/worksheets/sheet2.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetData>
    <row r="4"><c r="I4" t="s"><v>2</v></c><c r="J4" t="s"><v>3</v></c></row>
  </sheetData>
  <drawing r:id="rId1"/>
</worksheet>`
    },
    {
      path: 'xl/worksheets/_rels/sheet2.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing2.xml"/>
</Relationships>`
    },
    {
      path: 'xl/drawings/drawing1.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>16</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>9</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>22</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:sp><xdr:nvSpPr><xdr:cNvPr id="10" name="TextBox 10"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr/><xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>1. Người thao tác lấy 2 tụ hóa (PN: 97402-000881A01) cắm vào EC1, EC2 vạch trắng cực âm (-) ấn sát mặt PCB.</a:t></a:r></a:p><a:p><a:r><a:t>Old verbose English text.</a:t></a:r></a:p><a:p><a:r><a:t>旧中文说明。</a:t></a:r></a:p></xdr:txBody></xdr:sp>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>7</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>2</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>8</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:sp><xdr:nvSpPr><xdr:cNvPr id="99" name="Badge STEP 1"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr/><xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>STEP 1</a:t></a:r></a:p></xdr:txBody></xdr:sp>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
</xdr:wsDr>`
    },
    {
      path: 'xl/drawings/drawing2.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>16</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>9</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>23</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:sp><xdr:nvSpPr><xdr:cNvPr id="20" name="TextBox 20"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr/><xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Cắm dây cáp vào bản switch tại CN1 (P.1.1). Sau đó dùng tô vít điện bắt chặt 2 vít M2 tại ①② lực 3.5±0.5 kgf·cm (P.1.2).</a:t></a:r></a:p></xdr:txBody></xdr:sp>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
  <xdr:twoCellAnchor>
    <xdr:from><xdr:col>10</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>16</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>
    <xdr:to><xdr:col>18</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>22</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>
    <xdr:sp><xdr:nvSpPr><xdr:cNvPr id="21" name="TextBox 21"/><xdr:cNvSpPr txBox="1"/></xdr:nvSpPr><xdr:spPr/><xdr:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>Chú ý không dùng tô vít điện ở bước này, chỉ vặn gá bằng tay 2 vít định vị khung quạt.</a:t></a:r></a:p><a:p><a:r><a:t>Hand-tighten 2 screws only; do not use electric driver.</a:t></a:r></a:p><a:p><a:r><a:t>仅手拧2颗定位螺丝，禁用电动起子。</a:t></a:r></a:p></xdr:txBody></xdr:sp>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
</xdr:wsDr>`
    },
    {
      path: 'xl/media/image1.png',
      content: pngBytes
    }
  ];

  const blob = await buildZipBlob(entries);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), pngBytes };
}

console.log('=== Suite #20: Full E2E OpenXML VBA Bridge + 6-Track Copilot ZIP Verification ===');
const proj = createProject();
const { bytes: origXlsxBytes, pngBytes } = await buildMockVbaXlsxBytes();

// 1. Extract TextBoxes (must skip pure badge "STEP 1")
const extracted = await extractTextBoxesFromVbaXlsx(origXlsxBytes, 'Demo_VBA_MOI.xlsx', proj);
assert.equal(extracted.sheetCount, 2);
assert.equal(extracted.boxes.length, 3, 'Must extract 3 instruction TextBoxes and skip STEP 1 badge');
assert.equal(extracted.boxes[0].track, 'HI');
assert.equal(extracted.boxes[1].track, 'AS');
assert.equal(extracted.boxes[2].track, 'AS');

// 2. Run Tier 1
const tier1 = analyzeExtractedBoxesTier1(extracted.boxes, proj);
assert.equal(tier1.boxResults.get(extracted.boxes[0].boxId).decision, 'AUTO_PASS', 'Standard HI polarized capacitor must AUTO_PASS');
assert.equal(tier1.boxResults.get(extracted.boxes[2].boxId).decision, 'NEED_COPILOT', 'Prohibition negation must route to Copilot');
assert.ok(tier1.needCopilotByTrack.AS.length >= 1);

// 3. Format batch for AS Copilot session
const batchMd = formatTrackBatchForCopilot(tier1.needCopilotByTrack.AS, 'AS');
assert.ok(batchMd.includes('| BoxID | Raw_VI | Top_5_Candidates |'));
assert.ok(batchMd.includes(extracted.boxes[2].boxId));

// 4. Simulate Copilot 8-column paste (clean visual posRef, ZERO BOM PN / torque / PCB coords!)
const copilotReply = [
  '| BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi |',
  '|---|---|---|---|---|---|---|---|',
  `| ${extracted.boxes[1].boxId} | P.1.1 | ASM_CONNECT_CABLE | dây cáp | NONE | 1 | NONE | - |`,
  `| ${extracted.boxes[1].boxId} | P.1.2 | ASM_FASTEN_SCREW | - | QTY_POS | 2 | NONE | - |`,
  `| ${extracted.boxes[2].boxId} | - | CUSTOM | - | NONE | 2 | NONE | Vặn gá tay 2 vít định vị khung quạt, không dùng tô vít điện |`
].join('\n');

const merged = compileAndAuditMergedBoxes(extracted.boxes, tier1, copilotReply, proj);
assert.equal(merged.stats.errorCount, 0, 'Merged batch must have zero red QA errors');
assert.equal(merged.stats.pendingCount, 0, 'Merged batch must have zero pending boxes');
const box0Vi = merged.compiledMap.get(extracted.boxes[0].boxId).compiled.byLang.vi;
const box1Vi = merged.compiledMap.get(extracted.boxes[1].boxId).compiled.byLang.vi;
assert.ok(box0Vi.includes('tại 2 vị trí'), `Expected visual posRef "tại 2 vị trí" in: ${box0Vi}`);
assert.ok(!box0Vi.includes('97402') && !box0Vi.includes('EC1'), 'BOM PN and exact PCB coords must NOT appear in prose');
assert.ok(box1Vi.includes('tại 2 vị trí (P.1.2)'), `Expected factory-matched prose in: ${box1Vi}`);
assert.ok(!box1Vi.includes('kgf') && !box1Vi.includes('CN1') && !box1Vi.includes('①'), 'Torque spec and coords must be stripped from prose');
assert.ok(merged.compiledMap.get(extracted.boxes[1].boxId).compiled.byLang.zh.includes('（P.1.1）'));
assert.ok(merged.compiledMap.get(extracted.boxes[1].boxId).compiled.byLang.zh.includes('（P.1.2）'));

// 5. Inject back non-destructively into original VBA `.xlsx`
const { blob: injectedBlob, injectedCount } = await injectCompiledTextBoxesIntoVbaXlsx(
  origXlsxBytes,
  extracted.boxes,
  merged.compiledMap,
  proj
);
assert.equal(injectedCount, 3, 'All 3 instruction TextBoxes must be injected');
const injectedBytes = new Uint8Array(await injectedBlob.arrayBuffer());
const reopened = openZipArchive(injectedBytes);

// Verify PNG media preserved byte-for-byte
const outPng = await reopened.getBytes('xl/media/image1.png');
assert.deepEqual(Array.from(outPng), Array.from(pngBytes), 'Original PNG image must be preserved byte-for-byte');

// Verify STEP 1 badge untouched while instruction TextBoxes updated cleanly with zero BOM PN / torque / PCB coords
const outDraw1 = await reopened.getText('xl/drawings/drawing1.xml');
const outDraw2 = await reopened.getText('xl/drawings/drawing2.xml');
assert.ok(outDraw1.includes('STEP 1'), 'Badge shape STEP 1 must remain untouched');
assert.ok(outDraw1.includes('Times New Roman') && outDraw1.includes('<a:normAutofit/>'));
assert.ok(!outDraw1.includes('97402-000881A01') && !outDraw1.includes('EC1'), 'Old BOM PN & EC1 must be gone from injected TextBox');
assert.ok(outDraw2.includes('tại 2 vị trí (P.1.2)') && !outDraw2.includes('kgf·cm'), 'Injected AS1 TextBox must match clean 3-zone law');

// 6. Build complete 6-track Copilot ZIP bundle and write temp artifacts for Python XML/ZIP check
const packEntries = await buildAllSixCopilotPacksZipEntries(proj);
assert.equal(packEntries.length, 14, '6 tracks x 2 files + Playbook + Benchmark20 = 14 files');
const packZipBlob = await buildZipBlob(packEntries);
const outDir = path.resolve('tests');
fs.writeFileSync(path.join(outDir, '_tmp_injected_moi.xlsx'), injectedBytes);
fs.writeFileSync(path.join(outDir, '_tmp_copilot_6packs.zip'), new Uint8Array(await packZipBlob.arrayBuffer()));

console.log('  [PASS] Suite #20: E2E VBA .xlsx Extract -> Tier1+Copilot Merge -> Non-Destructive XML Inject -> 6-Track ZIP Bundle');
