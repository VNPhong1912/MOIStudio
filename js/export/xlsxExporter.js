/**
 * xlsxExporter.js
 * Zero-dependency Pure Browser OpenXML (.xlsx) Workbook Exporter:
 * - Exports every Station as a B4 Landscape MOI sheet with:
 *   1. Standard 12-field Factory MOI Header (Model, FG P/N, DocNo, Station, HC, C.T., UPH, Ver, Date...)
 *   2. Grid of baked high-res Step composite PNG drawings (P.X.1 + P.X.2 + annotations) anchored in cells
 *   3. Trilingual Step instruction cells with rich-text Red Bold (※) warnings
 *   4. Bottom-up 2-items/row single-line Tools & BOM table (golden-amber header)
 * - Plus a first summary tab "Line_Balance" containing full Process Flow, Bottleneck, UPH & LOB%.
 */

import { solveStationPages } from '../core/layoutSolver.js';
import { computeLineBalance } from '../core/lineBalance.js';
import { bakeStepCompositePngBytes } from './imageBaker.js';

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function colLetter(colIdx1) {
  let n = colIdx1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function sanitizeSheetName(raw, usedSet) {
  let base = String(raw || 'Station')
    .replace(/[:\\/?*[\]]/g, '_')
    .trim()
    .slice(0, 28);
  if (!base) base = 'Station';
  let candidate = base;
  let k = 2;
  while (usedSet.has(candidate.toUpperCase())) {
    candidate = `${base.slice(0, 25)}_${k}`;
    k += 1;
  }
  usedSet.add(candidate.toUpperCase());
  return candidate;
}

// ---------------- Minimal CRC32 + ZIP Builder (Zero Dependencies) ----------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRawBytes(u8) {
  if (typeof CompressionStream === 'undefined') {
    return { method: 0, data: u8 };
  }
  try {
    const cs = new CompressionStream('deflate-raw');
    const writer = cs.writable.getWriter();
    writer.write(u8);
    writer.close();
    const chunks = [];
    const reader = cs.readable.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value);
    }
    const total = chunks.reduce((a, c) => a + c.length, 0);
    const out = new Uint8Array(total);
    let off = 0;
    for (const c of chunks) {
      out.set(c, off);
      off += c.length;
    }
    return { method: 8, data: out };
  } catch {
    return { method: 0, data: u8 };
  }
}

async function buildZipBlob(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.path);
    const rawBytes = typeof entry.content === 'string' ? enc.encode(entry.content) : entry.content;
    const crc = crc32(rawBytes);
    // PNGs are already compressed -> store method 0 is instant; XML compresses ~85% with deflate-raw
    const compressed = entry.path.endsWith('.png')
      ? { method: 0, data: rawBytes }
      : await deflateRawBytes(rawBytes);

    const localHdr = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHdr.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, compressed.method, true);
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5911, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compressed.data.length, true);
    lv.setUint32(22, rawBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    localHdr.set(nameBytes, 30);

    const centralHdr = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHdr.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, compressed.method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5911, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compressed.data.length, true);
    cv.setUint32(24, rawBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHdr.set(nameBytes, 46);

    localParts.push(localHdr, compressed.data);
    centralParts.push(centralHdr);
    offset += localHdr.length + compressed.data.length;
  }

  const centralSize = centralParts.reduce((a, c) => a + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

// ---------------- OpenXML Styles ----------------
function buildStylesXml() {
  // Style IDs:
  // 0: default
  // 1: Title banner (dark navy bg, white bold 14pt centered)
  // 2: Header label cell (slate fill, bold 9pt)
  // 3: Header value cell (white fill, bold 10pt)
  // 4: Step image frame cell (bordered white)
  // 5: Step trilingual text cell (wrapText=1, top-left aligned, 9.5pt, thin border)
  // 6: Amber BOM/Tools section header (golden amber fill #FDE68A, bold 9.5pt, no-wrap)
  // 7: BOM/Tools single-line cell (wrapText=0, thin border, 9pt)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    <font><sz val="10"/><name val="Arial"/></font>
    <font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Arial"/></font>
    <font><b/><sz val="9"/><color rgb="FF1E293B"/><name val="Arial"/></font>
    <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Arial"/></font>
    <font><sz val="9.5"/><color rgb="FF0F172A"/><name val="Arial"/></font>
  </fonts>
  <fills count="5">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A8A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFDE68A"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="thin"><color rgb="FF94A3B8"/></top>
      <bottom style="thin"><color rgb="FF94A3B8"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="8">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="top" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="0"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="0"/>
    </xf>
  </cellXfs>
</styleSheet>`;
}

function buildRichTextInlineCell(ref, styleId, lines) {
  const joined = (lines || []).map((ln) => ln.text).join('\n');
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escXml(joined)}</t></is></c>`;
}

function buildPlainCell(ref, styleId, val) {
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
  }
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escXml(val)}</t></is></c>`;
}

function buildMergedBorderRowCells(rowNo, cStart, cEnd, styleId, firstValRichOrPlain, isRich = false) {
  const cells = [];
  for (let c = cStart; c <= cEnd; c += 1) {
    const ref = `${colLetter(c)}${rowNo}`;
    if (c === cStart) {
      cells.push(
        isRich
          ? buildRichTextInlineCell(ref, styleId, firstValRichOrPlain)
          : buildPlainCell(ref, styleId, firstValRichOrPlain)
      );
    } else {
      cells.push(`<c r="${ref}" s="${styleId}"/>`);
    }
  }
  return cells.join('');
}

/**
 * Build one B4 MOI Worksheet XML + Drawing XML for a solved Station Page.
 * Uses a 20-column grid (A..T) so 1, 2, 3, 4, or 5 columns divide cleanly!
 */
function buildMoiPageSheetXml(pageDesc, drawingRelId) {
  const TOTAL_COLS = 20; // A..T
  const rowsXml = [];
  const merges = [];

  const addMerge = (r1, c1, r2, c2) => {
    if (r1 === r2 && c1 === c2) return;
    merges.push(`<mergeCell ref="${colLetter(c1)}${r1}:${colLetter(c2)}${r2}"/>`);
  };

  // Row 1: Title Banner
  rowsXml.push(
    `<row r="1" ht="26" customHeight="1">${buildMergedBorderRowCells(
      1,
      1,
      TOTAL_COLS,
      1,
      'MANUFACTURING OPERATION INSTRUCTION (MOI / HƯỚNG DẪN THAO TÁC SẢN XUẤT / 制造作业指导书)'
    )}</row>`
  );
  addMerge(1, 1, 1, TOTAL_COLS);

  // Row 2..4: 12-field Header
  const h = pageDesc.header;
  const headerRows = [
    [
      { lbl: 'Model', val: h.modelName, spanLbl: 2, spanVal: 3 },
      { lbl: 'FG P/N', val: h.fgPn, spanLbl: 2, spanVal: 3 },
      { lbl: 'Doc No', val: h.docNo, spanLbl: 2, spanVal: 3 },
      { lbl: 'Ver / Page', val: `${h.version} (${pageDesc.pageLabel})`, spanLbl: 2, spanVal: 3 }
    ],
    [
      { lbl: 'Station (Label)', val: h.stationCode, spanLbl: 2, spanVal: 3 },
      { lbl: 'Station Name', val: h.stationDesc, spanLbl: 2, spanVal: 8 },
      { lbl: 'H.C / C.T / UPH', val: `HC: ${h.hc} | CT: ${h.ctSec}s | UPH: ${h.uph}`, spanLbl: 2, spanVal: 3 }
    ],
    [
      { lbl: 'Update Date', val: h.updatedDate, spanLbl: 2, spanVal: 3 },
      { lbl: 'History / ECN', val: h.historyNote, spanLbl: 2, spanVal: 13 }
    ]
  ];

  headerRows.forEach((hRow, idx) => {
    const rNo = idx + 2;
    let curCol = 1;
    let rowCells = '';
    for (const seg of hRow) {
      rowCells += buildMergedBorderRowCells(rNo, curCol, curCol + seg.spanLbl - 1, 2, seg.lbl);
      addMerge(rNo, curCol, rNo, curCol + seg.spanLbl - 1);
      curCol += seg.spanLbl;

      rowCells += buildMergedBorderRowCells(rNo, curCol, curCol + seg.spanVal - 1, 3, seg.val);
      addMerge(rNo, curCol, rNo, curCol + seg.spanVal - 1);
      curCol += seg.spanVal;
    }
    rowsXml.push(`<row r="${rNo}" ht="20" customHeight="1">${rowCells}</row>`);
  });

  // Step Grid Workspace starting at Row 5
  let curRow = 5;
  const gridCols = pageDesc.grid.cols;
  const gridRows = pageDesc.grid.rows;
  const colSpan = Math.floor(TOTAL_COLS / gridCols);
  const imgRowHeightPt = gridRows === 1 ? 235 : 138;
  const txtRowHeightPt = gridRows === 1 ? 95 : 74;

  const anchors = [];

  for (let gr = 0; gr < gridRows; gr += 1) {
    const imgRowNo = curRow;
    const txtRowNo = curRow + 1;
    let imgRowCells = '';
    let txtRowCells = '';

    for (let gc = 0; gc < gridCols; gc += 1) {
      const cellIdx = gr * gridCols + gc;
      const cStart = gc * colSpan + 1;
      const cEnd = gc === gridCols - 1 ? TOTAL_COLS : (gc + 1) * colSpan;
      const cellDesc = pageDesc.cells[cellIdx];

      imgRowCells += buildMergedBorderRowCells(imgRowNo, cStart, cEnd, 4, '');
      addMerge(imgRowNo, cStart, imgRowNo, cEnd);

      if (cellDesc) {
        txtRowCells += buildMergedBorderRowCells(txtRowNo, cStart, cEnd, 5, cellDesc.compiled.lines, true);
        anchors.push({
          cellDesc,
          fromCol0: cStart - 1,
          fromRow0: imgRowNo - 1,
          toCol0: cEnd,
          toRow0: imgRowNo
        });
      } else {
        txtRowCells += buildMergedBorderRowCells(txtRowNo, cStart, cEnd, 4, '');
      }
      addMerge(txtRowNo, cStart, txtRowNo, cEnd);
    }

    rowsXml.push(`<row r="${imgRowNo}" ht="${imgRowHeightPt}" customHeight="1">${imgRowCells}</row>`);
    rowsXml.push(`<row r="${txtRowNo}" ht="${txtRowHeightPt}" customHeight="1">${txtRowCells}</row>`);
    curRow += 2;
  }

  // Bottom-Up Single-Line No-Wrap Tools & BOM Table (2 items/row)
  const bt = pageDesc.bomAndTools;
  if (bt.toolPairedRows.length > 0) {
    rowsXml.push(
      `<row r="${curRow}" ht="18" customHeight="1">${buildMergedBorderRowCells(
        curRow,
        1,
        10,
        6,
        'TOOLS & FIXTURES / DỤNG CỤ & ĐỒ GÁ (1)'
      )}${buildMergedBorderRowCells(curRow, 11, 20, 6, 'TOOLS & FIXTURES / DỤNG CỤ & ĐỒ GÁ (2)')}</row>`
    );
    addMerge(curRow, 1, curRow, 10);
    addMerge(curRow, 11, curRow, 20);
    curRow += 1;

    for (const [t1, t2] of bt.toolPairedRows) {
      const leftStr = t1 ? `${t1.toolName}  |  Spec: ${t1.toolSpec}` : '';
      const rightStr = t2 ? `${t2.toolName}  |  Spec: ${t2.toolSpec}` : '';
      rowsXml.push(
        `<row r="${curRow}" ht="18" customHeight="1">${buildMergedBorderRowCells(
          curRow,
          1,
          10,
          7,
          leftStr
        )}${buildMergedBorderRowCells(curRow, 11, 20, 7, rightStr)}</row>`
      );
      addMerge(curRow, 1, curRow, 10);
      addMerge(curRow, 11, curRow, 20);
      curRow += 1;
    }
  }

  if (bt.bomPairedRows.length > 0) {
    rowsXml.push(
      `<row r="${curRow}" ht="18" customHeight="1">${buildMergedBorderRowCells(
        curRow,
        1,
        10,
        6,
        'BOM MATERIALS / MÃ LIỆU - TÊN LIỆU - SL - VỊ TRÍ (1)'
      )}${buildMergedBorderRowCells(curRow, 11, 20, 6, 'BOM MATERIALS / MÃ LIỆU - TÊN LIỆU - SL - VỊ TRÍ (2)')}</row>`
    );
    addMerge(curRow, 1, curRow, 10);
    addMerge(curRow, 11, curRow, 20);
    curRow += 1;

    for (const [b1, b2] of bt.bomPairedRows) {
      const leftStr = b1 ? `P/N: ${b1.partCode} | ${b1.partName} | Qty: ${b1.qty} | Loc: ${b1.remark}` : '';
      const rightStr = b2 ? `P/N: ${b2.partCode} | ${b2.partName} | Qty: ${b2.qty} | Loc: ${b2.remark}` : '';
      rowsXml.push(
        `<row r="${curRow}" ht="18" customHeight="1">${buildMergedBorderRowCells(
          curRow,
          1,
          10,
          7,
          leftStr
        )}${buildMergedBorderRowCells(curRow, 11, 20, 7, rightStr)}</row>`
      );
      addMerge(curRow, 1, curRow, 10);
      addMerge(curRow, 11, curRow, 20);
      curRow += 1;
    }
  }

  const colsDef = `<cols><col min="1" max="${TOTAL_COLS}" width="9.2" customWidth="1"/></cols>`;
  const mergeXml = merges.length > 0 ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : '';
  const drawingTag = drawingRelId ? `<drawing r:id="${drawingRelId}"/>` : '';

  const sheetXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
  ${colsDef}
  <sheetData>${rowsXml.join('')}</sheetData>
  ${mergeXml}
  <pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.15" footer="0.15"/>
  <pageSetup paperSize="12" orientation="landscape" fitToWidth="1" fitToHeight="1"/>
  ${drawingTag}
</worksheet>`;

  return { sheetXml, anchors };
}

function buildLineBalanceSummarySheetXml(project) {
  const lb = computeLineBalance(project);
  const rows = [];
  rows.push(
    `<row r="1" ht="26" customHeight="1">${buildMergedBorderRowCells(
      1,
      1,
      8,
      1,
      `LINE BALANCE & PROCESS FLOW SUMMARY — ${project.meta.modelName} (${project.meta.fgPn})`
    )}</row>`
  );

  rows.push(
    `<row r="2" ht="21" customHeight="1">${[
      buildPlainCell('A2', 2, 'Takt Time (s)'),
      buildPlainCell('B2', 3, lb.taktTimeSec),
      buildPlainCell('C2', 2, 'Bottleneck'),
      buildPlainCell('D2', 3, `${lb.bottleneckStationCode} (${lb.bottleneckCtSec}s)`),
      buildPlainCell('E2', 2, 'Line UPH'),
      buildPlainCell('F2', 3, lb.lineUph),
      buildPlainCell('G2', 2, 'LOB Efficiency'),
      buildPlainCell('H2', 3, `${lb.lobPercent}%`)
    ].join('')}</row>`
  );

  const hdrs = ['No', 'Station Label', 'Family', 'Steps', 'Photos (P.X.Y)', 'H.C', 'C.T. (sec)', 'Station UPH'];
  rows.push(
    `<row r="4" ht="20" customHeight="1">${hdrs
      .map((h, i) => buildPlainCell(`${colLetter(i + 1)}4`, 6, h))
      .join('')}</row>`
  );

  lb.stations.forEach((st, idx) => {
    const r = idx + 5;
    rows.push(
      `<row r="${r}" ht="19" customHeight="1">${[
        buildPlainCell(`A${r}`, 3, idx + 1),
        buildPlainCell(`B${r}`, 3, st.stationCode),
        buildPlainCell(`C${r}`, 7, st.family),
        buildPlainCell(`D${r}`, 3, st.stepCount),
        buildPlainCell(`E${r}`, 3, st.subImageCount),
        buildPlainCell(`F${r}`, 3, st.hc),
        buildPlainCell(`G${r}`, 3, st.effectiveCtSec),
        buildPlainCell(`H${r}`, 3, st.stationUph)
      ].join('')}</row>`
    );
  });

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <cols>
    <col min="1" max="1" width="7" customWidth="1"/>
    <col min="2" max="3" width="18" customWidth="1"/>
    <col min="4" max="8" width="16" customWidth="1"/>
  </cols>
  <sheetData>${rows.join('')}</sheetData>
  <mergeCells count="1"><mergeCell ref="A1:H1"/></mergeCells>
  <pageSetup paperSize="9" orientation="landscape"/>
</worksheet>`;
}

/**
 * Generate and download complete .xlsx MOI Workbook for the entire line.
 */
export async function exportProjectToXlsx(project) {
  const zipEntries = [];
  const sheetsMeta = [];
  const usedNames = new Set();
  let mediaCounter = 1;
  let drawingCounter = 1;
  let sheetIndex = 1;

  for (const station of project.stations || []) {
    const pages = solveStationPages(station, project, 10);
    for (const page of pages) {
      const rawTab = pages.length > 1 ? `${station.stationCode}_P${page.pageNo}` : station.stationCode;
      const tabName = sanitizeSheetName(rawTab, usedNames);
      const hasImages = page.cells.length > 0;
      const drawId = hasImages ? drawingCounter++ : null;
      const { sheetXml, anchors } = buildMoiPageSheetXml(page, hasImages ? 'rId1' : null);

      const sheetFile = `sheet${sheetIndex}.xml`;
      zipEntries.push({ path: `xl/worksheets/${sheetFile}`, content: sheetXml });

      if (hasImages) {
        const drawRels = [];
        const drawAnchorsXml = [];

        for (let aIdx = 0; aIdx < anchors.length; aIdx += 1) {
          const anc = anchors[aIdx];
          const pngBytes = await bakeStepCompositePngBytes(anc.cellDesc.step, 720, 440);
          const imgName = `image${mediaCounter++}.png`;
          const rId = `rId${aIdx + 1}`;
          zipEntries.push({ path: `xl/media/${imgName}`, content: pngBytes });
          drawRels.push(
            `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgName}"/>`
          );

          drawAnchorsXml.push(`
            <xdr:twoCellAnchor editAs="oneCell">
              <xdr:from>
                <xdr:col>${anc.fromCol0}</xdr:col><xdr:colOff>38100</xdr:colOff>
                <xdr:row>${anc.fromRow0}</xdr:row><xdr:rowOff>38100</xdr:rowOff>
              </xdr:from>
              <xdr:to>
                <xdr:col>${anc.toCol0}</xdr:col><xdr:colOff>-38100</xdr:colOff>
                <xdr:row>${anc.toRow0}</xdr:row><xdr:rowOff>-38100</xdr:rowOff>
              </xdr:to>
              <xdr:pic>
                <xdr:nvPicPr>
                  <xdr:cNvPr id="${aIdx + 2}" name="Step_${anc.cellDesc.step.stepNo}"/>
                  <xdr:cNvPicPr><a:picLocks noChangeAspect="0"/></xdr:cNvPicPr>
                </xdr:nvPicPr>
                <xdr:blipFill>
                  <a:blip r:embed="${rId}"/>
                  <a:stretch><a:fillRect/></a:stretch>
                </xdr:blipFill>
                <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
              </xdr:pic>
              <xdr:clientData/>
            </xdr:twoCellAnchor>`);
        }

        const drawingFile = `drawing${drawId}.xml`;
        zipEntries.push({
          path: `xl/drawings/${drawingFile}`,
          content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${drawAnchorsXml.join('')}
</xdr:wsDr>`
        });
        zipEntries.push({
          path: `xl/drawings/_rels/${drawingFile}.rels`,
          content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${drawRels.join('')}
</Relationships>`
        });
        zipEntries.push({
          path: `xl/worksheets/_rels/${sheetFile}.rels`,
          content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/${drawingFile}"/>
</Relationships>`
        });
      }

      sheetsMeta.push({ name: tabName, sheetFile });
      sheetIndex += 1;
    }
  }

  // Core workbook & package XMLs
  zipEntries.push({ path: 'xl/styles.xml', content: buildStylesXml() });

  zipEntries.push({
    path: 'xl/workbook.xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheetsMeta
      .map((s, idx) => `<sheet name="${escXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
      .join('')}
  </sheets>
</workbook>`
  });

  const wbRels = sheetsMeta.map(
    (s, idx) =>
      `<Relationship Id="rId${idx + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/${s.sheetFile}"/>`
  );
  wbRels.push(
    `<Relationship Id="rId${sheetsMeta.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
  );

  zipEntries.push({
    path: 'xl/_rels/workbook.xml.rels',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRels.join('')}
</Relationships>`
  });

  zipEntries.push({
    path: '_rels/.rels',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  });

  const overrides = [
    `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>`,
    `<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>`,
    ...sheetsMeta.map(
      (s) =>
        `<Override PartName="/xl/worksheets/${s.sheetFile}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
  ];
  for (let d = 1; d < drawingCounter; d += 1) {
    overrides.push(
      `<Override PartName="/xl/drawings/drawing${d}.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>`
    );
  }

  zipEntries.push({
    path: '[Content_Types].xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="png" ContentType="image/png"/>
  ${overrides.join('')}
</Types>`
  });

  const blob = await buildZipBlob(zipEntries);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeModel = String(project.meta.modelName || 'MOI').replace(/[^A-Za-z0-9_-]/g, '_');
  a.href = url;
  a.download = `MOI_${safeModel}_${project.meta.version || 'A0'}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
