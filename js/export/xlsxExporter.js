/**
 * xlsxExporter.js
 * Zero-dependency OpenXML (.xlsx) Exporter engineered specifically for `Mẫu MOI mới`:
 * - Exact A1:S55 sheet frame on ISO B4 Landscape (250 x 353 mm, paperSize="42")
 * - Times New Roman 11pt Black (#000000) across Header, Floating TextBoxes, Tools/BOM, and Sign-off
 * - Header Banner A1:S2 with baked Company Logo + ESD/RoHS (A1:D2) & PPE Safety Pictograms (O1:S2)
 * - Clean white A7:S{wsEndRow} workspace hosting:
 *     1. Individual high-res baked PNG pictures (<xdr:pic>) with flush corner badges (STEP X, P.X.Y, OK, NG)
 *     2. Native Excel DrawingML Floating TextBoxes (<xdr:sp> with txBox="1") right underneath each Step's photos!
 * - Conditional bottom-docked Tool/Equipment (A:D | E:H | I:S) & 2-up BOM (BOM PN | Usage | PN Description | Remark)
 *   tables ending at Row 54 (omitted cleanly when empty so photos receive 100% of A7:S54)
 * - Row 55 Sign-off bar: Prepared by | Approved by | Approved by.
 */

import {
  solveStationPages,
  MAX_CELLS_PER_PAGE,
  EXCEL_COL_WIDTH_CHARS,
  EXCEL_COL_WIDTH_PT,
  EXCEL_HEADER_BANNER_ROW_HT_PT,
  EXCEL_HEADER_META_ROW_HT_PT,
  EXCEL_FOOTER_SIGN_ROW_HT_PT,
  EXCEL_TBL_ROW_HT_PT
} from '../core/layoutSolver.js';
import { resolvePrintFormat, resolveSheetTemplateMetrics } from '../core/schema.js';
import {
  bakeSingleSubMediaPngBytes,
  drawHeaderLeftBrandAndCompliance,
  drawHeaderRightPpeIcons,
  bakeCanvasToPngBytes
} from './imageBaker.js';

const TOTAL_COLS = 19; // A..S (19 columns)
const EMU_PER_PT = 12700;

/**
 * Compute isotropic high-DPI PNG pixel dimensions strictly matching the physical point aspect ratio
 * of `rect` on the Excel sheet (supporting both uniform grids and non-uniform company `.xlsx` templates)
 * so square/portrait/landscape photos are never stretched or squished.
 */
export function computeIsotropicSlotBakeSize(
  rect,
  wsStartRow1,
  wsEndRow1,
  rowHeightPtOrArr = 10.55,
  colWidthPtOrArr = EXCEL_COL_WIDTH_PT
) {
  const totalWsRows = Math.max(1, wsEndRow1 - wsStartRow1 + 1);
  const totalWidthPt = Array.isArray(colWidthPtOrArr)
    ? colWidthPtOrArr.reduce((a, b) => a + b, 0)
    : TOTAL_COLS * colWidthPtOrArr;
  const totalHeightPt = Array.isArray(rowHeightPtOrArr)
    ? rowHeightPtOrArr.reduce((a, b) => a + b, 0)
    : totalWsRows * rowHeightPtOrArr;
  const picWPt = Math.max(24, rect.w * totalWidthPt);
  const picHPt = Math.max(20, rect.h * totalHeightPt);
  const pxPerPt = Math.min(2.6, Math.max(1.8, 560 / Math.max(picWPt, picHPt)));
  return {
    widthPx: Math.max(96, Math.round(picWPt * pxPerPt)),
    heightPx: Math.max(72, Math.round(picHPt * pxPerPt)),
    picWPt,
    picHPt
  };
}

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

// ---------------- Minimal CRC32 + ZIP Builder ----------------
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
  if (typeof CompressionStream === 'undefined') return { method: 0, data: u8 };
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

export async function buildZipBlob(entries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = enc.encode(entry.path);
    const rawBytes = typeof entry.content === 'string' ? enc.encode(entry.content) : entry.content;
    const crc = crc32(rawBytes);
    const compressed = entry.path.endsWith('.png')
      ? { method: 0, data: rawBytes }
      : await deflateRawBytes(rawBytes);

    const localHdr = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHdr.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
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

// ---------------- OpenXML Styles (Preserves Company Template Normal Font 0 MDW + Times New Roman MOI) ----------------
function buildStylesXml(templateMetrics = null) {
  const normalFontXml =
    templateMetrics?.normalFont?.rawXml ||
    '<font><sz val="11"/><color rgb="FF000000"/><name val="Times New Roman"/></font>';

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="5">
    ${normalFontXml}
    <font><b/><sz val="12"/><color rgb="FF000000"/><name val="Times New Roman"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF000000"/><name val="Times New Roman"/></font>
    <font><sz val="10"/><color rgb="FF000000"/><name val="Times New Roman"/></font>
    <font><sz val="11"/><color rgb="FF000000"/><name val="Times New Roman"/></font>
  </fonts>
  <fills count="4">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFDF8244"/></patternFill></fill>
  </fills>
  <borders count="5">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FF475569"/></left>
      <right style="thin"><color rgb="FF475569"/></right>
      <top style="thin"><color rgb="FF475569"/></top>
      <bottom style="thin"><color rgb="FF475569"/></bottom>
      <diagonal/>
    </border>
    <border><left style="thin"><color rgb="FF475569"/></left><right/><top/><bottom/><diagonal/></border>
    <border><left/><right style="thin"><color rgb="FF475569"/></right><top/><bottom/><diagonal/></border>
    <border><left/><right/><top/><bottom style="thin"><color rgb="FF475569"/></bottom><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="11">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="2" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="3" xfId="0" applyBorder="1"/>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="0"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="0"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="4" xfId="0" applyBorder="1"/>
  </cellXfs>
</styleSheet>`;
}

function cellXml(ref, styleId, val = '') {
  if (val === '' || val === null || val === undefined) {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  if (typeof val === 'number' && Number.isFinite(val)) {
    return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
  }
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escXml(val)}</t></is></c>`;
}

function spanCellsXml(rowNo, cStart, cEnd, styleId, firstVal = '') {
  let out = '';
  for (let c = cStart; c <= cEnd; c += 1) {
    out += cellXml(`${colLetter(c)}${rowNo}`, styleId, c === cStart ? firstVal : '');
  }
  return out;
}

/**
 * Resolve a normalized [0..1] coordinate into 0-based segment index + non-negative EMU offset
 * across either uniform or non-uniform column/row point arrays (e.g. uneven company `.xlsx` columns A..S).
 */
function resolveAxisSegmentPos(normPos, sizesPt) {
  const totalPt = sizesPt.reduce((a, b) => a + b, 0);
  const clampedPt = Math.max(0, Math.min(Math.max(0.5, totalPt - 0.5), normPos * totalPt));
  let acc = 0;
  for (let i = 0; i < sizesPt.length; i += 1) {
    const seg = Math.max(1, sizesPt[i]);
    if (clampedPt < acc + seg || i === sizesPt.length - 1) {
      const remPt = Math.max(0, Math.min(seg - 0.25, clampedPt - acc));
      return { idx: i, offEmu: Math.round(remPt * EMU_PER_PT) };
    }
    acc += seg;
  }
  return { idx: sizesPt.length - 1, offEmu: 0 };
}

/**
 * Convert a normalized [0..1] workspace rect { x, y, w, h } into DrawingML 0-based (col, colOff, row, rowOff) anchors
 * inside Rows [wsStartRow..wsEndRow] (1-based) and Columns A..S (1..19), supporting non-uniform column/row templates.
 */
function workspaceRectToTwoCellAnchor(
  rect,
  wsStartRow1,
  wsEndRow1,
  rowHeightPtOrArr = 10.55,
  colWidthPtOrArr = EXCEL_COL_WIDTH_PT
) {
  const totalWsRows = Math.max(1, wsEndRow1 - wsStartRow1 + 1);
  const colSizesPt = Array.isArray(colWidthPtOrArr) && colWidthPtOrArr.length === TOTAL_COLS
    ? colWidthPtOrArr
    : new Array(TOTAL_COLS).fill(Number(colWidthPtOrArr) || EXCEL_COL_WIDTH_PT);
  const rowSizesPt = Array.isArray(rowHeightPtOrArr) && rowHeightPtOrArr.length === totalWsRows
    ? rowHeightPtOrArr
    : new Array(totalWsRows).fill(Number(rowHeightPtOrArr) || 10.55);

  const fromC = resolveAxisSegmentPos(rect.x, colSizesPt);
  const fromR = resolveAxisSegmentPos(rect.y, rowSizesPt);
  const toC = resolveAxisSegmentPos(rect.x + rect.w, colSizesPt);
  const toR = resolveAxisSegmentPos(rect.y + rect.h, rowSizesPt);

  return {
    fromCol0: fromC.idx,
    fromColOff: fromC.offEmu,
    fromRow0: wsStartRow1 - 1 + fromR.idx,
    fromRowOff: fromR.offEmu,
    toCol0: toC.idx,
    toColOff: toC.offEmu,
    toRow0: wsStartRow1 - 1 + toR.idx,
    toRowOff: toR.offEmu
  };
}

function buildPictureAnchorXml(anc, rId, shapeId, name) {
  return `
    <xdr:twoCellAnchor>
      <xdr:from>
        <xdr:col>${anc.fromCol0}</xdr:col><xdr:colOff>${anc.fromColOff}</xdr:colOff>
        <xdr:row>${anc.fromRow0}</xdr:row><xdr:rowOff>${anc.fromRowOff}</xdr:rowOff>
      </xdr:from>
      <xdr:to>
        <xdr:col>${anc.toCol0}</xdr:col><xdr:colOff>${anc.toColOff}</xdr:colOff>
        <xdr:row>${anc.toRow0}</xdr:row><xdr:rowOff>${anc.toRowOff}</xdr:rowOff>
      </xdr:to>
      <xdr:pic>
        <xdr:nvPicPr>
          <xdr:cNvPr id="${shapeId}" name="${escXml(name)}"/>
          <xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr>
        </xdr:nvPicPr>
        <xdr:blipFill>
          <a:blip r:embed="${rId}"/>
          <a:stretch><a:fillRect/></a:stretch>
        </xdr:blipFill>
        <xdr:spPr><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr>
      </xdr:pic>
      <xdr:clientData/>
    </xdr:twoCellAnchor>`;
}

/**
 * Build genuine Excel DrawingML Floating TextBox (<xdr:sp> with txBox="1") in Times New Roman Black (#000000),
 * dynamically applying VBA `FitShapeTextToBox` font step-down (`szPt` 11 -> min 7.5) and tight inner margins when dense.
 */
function buildFloatingTextBoxAnchorXml(
  anc,
  lines,
  shapeId,
  name,
  fontSizePt = 11,
  tightMargins = false,
  tbStyle = null
) {
  const szHundredths = Math.round(Math.max(7.0, Math.min(14, Number(fontSizePt) || 11)) * 100);
  const fontFace = escXml(tbStyle?.fontName || 'Times New Roman');
  const borderColor = escXml(tbStyle?.borderColor || '475569');
  const borderW = Number.isFinite(Number(tbStyle?.borderWidthEmu)) ? Number(tbStyle.borderWidthEmu) : 9525;
  const lIns = tightMargins ? 33020 : Number.isFinite(Number(tbStyle?.lIns)) ? Number(tbStyle.lIns) : 57150;
  const rIns = tightMargins ? 33020 : Number.isFinite(Number(tbStyle?.rIns)) ? Number(tbStyle.rIns) : 57150;
  const tIns = tightMargins ? 20320 : Number.isFinite(Number(tbStyle?.tIns)) ? Number(tbStyle.tIns) : 38100;
  const bIns = tightMargins ? 20320 : Number.isFinite(Number(tbStyle?.bIns)) ? Number(tbStyle.bIns) : 38100;

  const paragraphsXml = (lines && lines.length > 0 ? lines : [{ text: '' }])
    .map(
      (ln) => `
        <a:p>
          <a:pPr algn="l"/>
          <a:r>
            <a:rPr lang="vi-VN" sz="${szHundredths}" b="0">
              <a:solidFill><a:srgbClr val="000000"/></a:solidFill>
              <a:latin typeface="${fontFace}"/>
              <a:ea typeface="${fontFace}"/>
              <a:cs typeface="${fontFace}"/>
            </a:rPr>
            <a:t>${escXml(ln.text)}</a:t>
          </a:r>
        </a:p>`
    )
    .join('');

  return `
    <xdr:twoCellAnchor>
      <xdr:from>
        <xdr:col>${anc.fromCol0}</xdr:col><xdr:colOff>${anc.fromColOff}</xdr:colOff>
        <xdr:row>${anc.fromRow0}</xdr:row><xdr:rowOff>${anc.fromRowOff}</xdr:rowOff>
      </xdr:from>
      <xdr:to>
        <xdr:col>${anc.toCol0}</xdr:col><xdr:colOff>${anc.toColOff}</xdr:colOff>
        <xdr:row>${anc.toRow0}</xdr:row><xdr:rowOff>${anc.toRowOff}</xdr:rowOff>
      </xdr:to>
      <xdr:sp macro="" textlink="">
        <xdr:nvSpPr>
          <xdr:cNvPr id="${shapeId}" name="${escXml(name)}"/>
          <xdr:cNvSpPr txBox="1"/>
        </xdr:nvSpPr>
        <xdr:spPr>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
          <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
          <a:ln w="${borderW}"><a:solidFill><a:srgbClr val="${borderColor}"/></a:solidFill></a:ln>
        </xdr:spPr>
        <xdr:txBody>
          <a:bodyPr vertOverflow="overflow" horzOverflow="overflow" wrap="square" lIns="${lIns}" tIns="${tIns}" rIns="${rIns}" bIns="${bIns}" anchor="t">
            <a:normAutofit/>
          </a:bodyPr>
          <a:lstStyle/>
          ${paragraphsXml}
        </xdr:txBody>
      </xdr:sp>
      <xdr:clientData/>
    </xdr:twoCellAnchor>`;
}

/**
 * Build Worksheet XML matching either the user's imported Company `.xlsx` Template 1:1
 * (exact A..S column widths, row heights, pageSetup, margins, Print_Area, Normal Font MDW)
 * or built-in ISO B4 Landscape (`A1:S55`, paperSize=42, 250x353mm).
 */
function buildMoiIsoB4SheetXml(pageDesc, drawingRelId) {
  const rowsMap = new Map(); // rowNo -> cells xml string
  const rowHeights = new Map();
  const merges = [];
  const h = pageDesc.header;
  const tpl = pageDesc.templateMetrics || resolveSheetTemplateMetrics();

  const addMerge = (r1, c1, r2, c2) => {
    if (r1 === r2 && c1 === c2) return;
    merges.push(`<mergeCell ref="${colLetter(c1)}${r1}:${colLetter(c2)}${r2}"/>`);
  };

  // --- ROWS 1..2: BANNER & COMPLIANCE / PPE ---
  rowHeights.set(1, tpl.headerRowsPt?.[0] || EXCEL_HEADER_BANNER_ROW_HT_PT);
  rowHeights.set(2, tpl.headerRowsPt?.[1] || EXCEL_HEADER_BANNER_ROW_HT_PT);
  const bannerTitle = 'HƯỚNG DẪN THAO TÁC SẢN XUẤT\nMANUFACTURING OPERATION INSTRUCTION';
  rowsMap.set(
    1,
    spanCellsXml(1, 1, 4, 3, '') +
      spanCellsXml(1, 5, 14, 1, bannerTitle) +
      spanCellsXml(1, 15, 19, 3, '')
  );
  rowsMap.set(
    2,
    spanCellsXml(2, 1, 4, 3, '') +
      spanCellsXml(2, 5, 14, 1, '') +
      spanCellsXml(2, 15, 19, 3, '')
  );
  addMerge(1, 1, 2, 4);   // A1:D2 Logo + ESD + RoHS
  addMerge(1, 5, 2, 14);  // E1:N2 Title
  addMerge(1, 15, 2, 19); // O1:S2 PPE Icons

  // --- ROWS 3..6: 12-FIELD HEADER ---
  for (let r = 3; r <= 6; r += 1) {
    rowHeights.set(r, tpl.headerRowsPt?.[r - 1] || EXCEL_HEADER_META_ROW_HT_PT);
  }

  const fgDisplay = String(h.fgPn || '').toUpperCase().startsWith('FG')
    ? h.fgPn
    : `FG PN: ${h.fgPn}`;

  rowsMap.set(
    3,
    spanCellsXml(3, 1, 2, 2, 'Model') +
      cellXml('C3', 2, 'Page') +
      spanCellsXml(3, 4, 8, 3, fgDisplay) +
      cellXml('I3', 2, 'Station.No') +
      spanCellsXml(3, 10, 13, 2, 'Station Description') +
      cellXml('N3', 2, 'UPH') +
      spanCellsXml(3, 15, 17, 2, 'History Update') +
      spanCellsXml(3, 18, 19, 2, h.updatedDate)
  );

  rowsMap.set(
    4,
    spanCellsXml(4, 1, 2, 3, h.modelName) +
      cellXml('C4', 3, pageDesc.pageLabel) +
      spanCellsXml(4, 4, 8, 3, '') +
      cellXml('I4', 3, h.stationCode) +
      spanCellsXml(4, 10, 13, 3, h.stationDesc) +
      cellXml('N4', 3, h.uph) +
      spanCellsXml(4, 15, 19, 3, h.historyNote)
  );

  rowsMap.set(
    5,
    spanCellsXml(5, 1, 2, 2, 'Doc.No') +
      cellXml('C5', 2, 'Ver') +
      spanCellsXml(5, 4, 8, 3, '') +
      cellXml('I5', 2, 'HC') +
      spanCellsXml(5, 10, 13, 3, '') +
      cellXml('N5', 2, 'C.T(Sec)') +
      spanCellsXml(5, 15, 19, 3, '')
  );

  rowsMap.set(
    6,
    spanCellsXml(6, 1, 2, 3, h.docNo) +
      cellXml('C6', 3, h.version) +
      spanCellsXml(6, 4, 8, 3, '') +
      cellXml('I6', 3, h.hc) +
      spanCellsXml(6, 10, 13, 3, '') +
      cellXml('N6', 3, h.ctSec) +
      spanCellsXml(6, 15, 19, 3, '')
  );

  addMerge(3, 1, 3, 2);   // A3:B3 Model
  addMerge(4, 1, 4, 2);   // A4:B4
  addMerge(5, 1, 5, 2);   // A5:B5 Doc.No
  addMerge(6, 1, 6, 2);   // A6:B6
  addMerge(3, 4, 6, 8);   // D3:H6 FG PN
  addMerge(3, 10, 3, 13); // J3:M3 Station Description
  addMerge(4, 10, 6, 13); // J4:M6
  addMerge(3, 15, 3, 17); // O3:Q3 History Update
  addMerge(3, 18, 3, 19); // R3:S3 Date
  addMerge(4, 15, 6, 19); // O4:S6 History Note

  // --- ROWS 7..wsEndRow: CLEAN WHITE FLOATING WORKSPACE ---
  const wsStart = pageDesc.workspaceStartRow;
  const wsEnd = pageDesc.workspaceEndRow;
  const bodyLastRow = Math.max(20, tpl.signoffRow - 1);
  const WS_ROW_HT = pageDesc.wsRowHeightPt || 10.55;
  const wsRowHtsArr = pageDesc.wsRowHeightsPt || [];
  const TBL_ROW_HT = tpl.tblRowHtPt || EXCEL_TBL_ROW_HT_PT;

  for (let r = wsStart; r <= wsEnd; r += 1) {
    rowHeights.set(r, wsRowHtsArr[r - wsStart] || WS_ROW_HT);
    let rowCells = '';
    for (let c = 1; c <= TOTAL_COLS; c += 1) {
      let sId = 9;
      if (c === 1) sId = 4;
      else if (c === TOTAL_COLS) sId = 5;
      else if (r === bodyLastRow) sId = 10;
      rowCells += cellXml(`${colLetter(c)}${r}`, sId, '');
    }
    rowsMap.set(r, rowCells);
  }

  // --- CONDITIONAL BOTTOM-DOCKED TOOL/EQUIPMENT & BOM TABLES (ENDING AT ROW 54) ---
  const bt = pageDesc.bomAndTools;
  let curRow = wsEnd + 1;

  if (bt.hasTools) {
    rowHeights.set(curRow, TBL_ROW_HT);
    rowsMap.set(
      curRow,
      spanCellsXml(curRow, 1, 4, 6, 'Tool/Equipment') +
        spanCellsXml(curRow, 5, 8, 6, 'Spec') +
        spanCellsXml(curRow, 9, 19, 6, 'Chú ý')
    );
    addMerge(curRow, 1, curRow, 4);
    addMerge(curRow, 5, curRow, 8);
    addMerge(curRow, 9, curRow, 19);
    curRow += 1;

    for (const t of bt.tools) {
      rowHeights.set(curRow, TBL_ROW_HT);
      rowsMap.set(
        curRow,
        spanCellsXml(curRow, 1, 4, 7, t.toolName) +
          spanCellsXml(curRow, 5, 8, 7, t.toolSpec) +
          spanCellsXml(curRow, 9, 19, 7, t.toolNote || '')
      );
      addMerge(curRow, 1, curRow, 4);
      addMerge(curRow, 5, curRow, 8);
      addMerge(curRow, 9, curRow, 19);
      curRow += 1;
    }
  }

  if (bt.hasBom) {
    rowHeights.set(curRow, TBL_ROW_HT);
    rowsMap.set(
      curRow,
      spanCellsXml(curRow, 1, 3, 6, 'BOM PN') +
        cellXml(`D${curRow}`, 6, 'Usage') +
        spanCellsXml(curRow, 5, 7, 6, 'PN Description') +
        spanCellsXml(curRow, 8, 10, 6, 'Remark') +
        spanCellsXml(curRow, 11, 13, 6, 'BOM PN') +
        cellXml(`N${curRow}`, 6, 'Usage') +
        spanCellsXml(curRow, 15, 17, 6, 'PN Description') +
        spanCellsXml(curRow, 18, 19, 6, 'Remark')
    );
    addMerge(curRow, 1, curRow, 3);
    addMerge(curRow, 5, curRow, 7);
    addMerge(curRow, 8, curRow, 10);
    addMerge(curRow, 11, curRow, 13);
    addMerge(curRow, 15, curRow, 17);
    addMerge(curRow, 18, curRow, 19);
    curRow += 1;

    for (const [b1, b2] of bt.bomPairedRows) {
      rowHeights.set(curRow, TBL_ROW_HT);
      rowsMap.set(
        curRow,
        spanCellsXml(curRow, 1, 3, 7, b1 ? b1.partCode : '') +
          cellXml(`D${curRow}`, 7, b1 ? b1.qty : '') +
          spanCellsXml(curRow, 5, 7, 7, b1 ? b1.partName : '') +
          spanCellsXml(curRow, 8, 10, 7, b1 ? b1.remark : '') +
          spanCellsXml(curRow, 11, 13, 7, b2 ? b2.partCode : '') +
          cellXml(`N${curRow}`, 7, b2 ? b2.qty : '') +
          spanCellsXml(curRow, 15, 17, 7, b2 ? b2.partName : '') +
          spanCellsXml(curRow, 18, 19, 7, b2 ? b2.remark : '')
      );
      addMerge(curRow, 1, curRow, 3);
      addMerge(curRow, 5, curRow, 7);
      addMerge(curRow, 8, curRow, 10);
      addMerge(curRow, 11, curRow, 13);
      addMerge(curRow, 15, curRow, 17);
      addMerge(curRow, 18, curRow, 19);
      curRow += 1;
    }
  }

  // --- SIGN-OFF FOOTER ROW (Row 55 default, or template signoffRow) + optional trailing spacer row (e.g. Row 56) ---
  const signRow = tpl.signoffRow || 55;
  const totalRows = tpl.totalRows || 55;
  rowHeights.set(signRow, tpl.signoffRowHtPt || EXCEL_FOOTER_SIGN_ROW_HT_PT);
  rowsMap.set(
    signRow,
    spanCellsXml(signRow, 1, 4, 8, `Prepared by: ${h.preparedBy || ''}`) +
      spanCellsXml(signRow, 5, 9, 8, `Approved by: ${h.approvedBy1 || ''}`) +
      spanCellsXml(signRow, 10, 19, 8, `Approved by: ${h.approvedBy2 || ''}`)
  );
  addMerge(signRow, 1, signRow, 4);
  addMerge(signRow, 5, signRow, 9);
  addMerge(signRow, 10, signRow, 19);

  if (totalRows > signRow) {
    for (let r = signRow + 1; r <= totalRows; r += 1) {
      const trHt = tpl.trailingBlankRows?.[r - signRow - 1] || 6;
      rowHeights.set(r, trHt);
      rowsMap.set(r, '');
    }
  }

  const orderedRowsXml = [];
  for (let r = 1; r <= totalRows; r += 1) {
    const ht = rowHeights.get(r) || WS_ROW_HT;
    orderedRowsXml.push(`<row r="${r}" ht="${ht}" customHeight="1">${rowsMap.get(r) || ''}</row>`);
  }

  // Emit exact per-column `<cols>` definitions (preserving non-uniform widths from company `.xlsx` templates 1:1!)
  const colWidthsChars =
    Array.isArray(tpl.colWidthsChars) && tpl.colWidthsChars.length === TOTAL_COLS
      ? tpl.colWidthsChars
      : new Array(TOTAL_COLS).fill(EXCEL_COL_WIDTH_CHARS);
  const colRuns = [];
  for (let i = 0; i < TOTAL_COLS; i += 1) {
    const w = Number(colWidthsChars[i]).toFixed(4);
    if (colRuns.length > 0 && colRuns[colRuns.length - 1].w === w) {
      colRuns[colRuns.length - 1].max = i + 1;
    } else {
      colRuns.push({ min: i + 1, max: i + 1, w });
    }
  }
  const colsDef = `<cols>${colRuns
    .map((c) => `<col min="${c.min}" max="${c.max}" width="${c.w}" customWidth="1"/>`)
    .join('')}</cols>`;

  const sheetFormatPrXml = tpl.sheetFormatPr?.defaultRowHeight
    ? `<sheetFormatPr defaultRowHeight="${tpl.sheetFormatPr.defaultRowHeight}"${
        tpl.sheetFormatPr.baseColWidth ? ` baseColWidth="${tpl.sheetFormatPr.baseColWidth}"` : ''
      }/>`
    : '';

  const mergeXml = `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>`;
  const drawingTag = drawingRelId ? `<drawing r:id="${drawingRelId}"/>` : '';

  const hCenter = tpl.printOptions?.horizontalCentered !== false ? '1' : '0';
  const vCenter = tpl.printOptions?.verticalCentered !== false ? '1' : '0';
  const pm = tpl.pageMargins || { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0 };
  const sheetPrXml = tpl.fitToPage
    ? '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
    : '<sheetPr><pageSetUpPr fitToPage="0"/></sheetPr>';

  const psAttrs = tpl.pageSetup?.attrs || {
    paperSize: String(tpl.pageSetup?.paperSize || 42),
    orientation: tpl.pageSetup?.orientation || 'landscape',
    ...(tpl.fitToPage
      ? { fitToWidth: String(tpl.pageSetup?.fitToWidth ?? 1), fitToHeight: String(tpl.pageSetup?.fitToHeight ?? 1) }
      : { scale: String(tpl.pageSetup?.scale || 100) })
  };
  const psAttrStr = Object.entries(psAttrs)
    .filter(([k, v]) => k !== 'r:id' && k !== 'id' && v !== '' && v !== null && v !== undefined)
    .map(([k, v]) => `${k}="${escXml(v)}"`)
    .join(' ');
  const pageSetupXml = `<pageSetup ${psAttrStr}/>`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${sheetPrXml}
  <dimension ref="A1:S${totalRows}"/>
  <sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews>
  ${sheetFormatPrXml}
  ${colsDef}
  <sheetData>${orderedRowsXml.join('')}</sheetData>
  ${mergeXml}
  <printOptions horizontalCentered="${hCenter}" verticalCentered="${vCenter}"/>
  <pageMargins left="${pm.left}" right="${pm.right}" top="${pm.top}" bottom="${pm.bottom}" header="${pm.header}" footer="${pm.footer}"/>
  ${pageSetupXml}
  ${drawingTag}
</worksheet>`;
}

/**
 * Export complete ISO B4 A1:S55 .xlsx MOI Workbook with native DrawingML Floating TextBoxes.
 */
export async function exportProjectToXlsx(project) {
  const zipEntries = [];
  const sheetsMeta = [];
  const usedNames = new Set();
  let mediaCounter = 1;
  let drawingCounter = 1;
  let sheetIndex = 1;

  // Bake shared Header Left (Logo + ESD + RoHS) & Header Right (PPE Icons) PNGs once
  const leftCvs = document.createElement('canvas');
  leftCvs.width = 360;
  leftCvs.height = 68;
  await drawHeaderLeftBrandAndCompliance(leftCvs, project.meta);
  const leftBannerPng = await bakeCanvasToPngBytes(leftCvs);
  const leftBannerMedia = `image${mediaCounter++}.png`;
  zipEntries.push({ path: `xl/media/${leftBannerMedia}`, content: leftBannerPng });

  const rightCvs = document.createElement('canvas');
  rightCvs.width = 280;
  rightCvs.height = 68;
  drawHeaderRightPpeIcons(rightCvs, project.meta);
  const rightPpePng = await bakeCanvasToPngBytes(rightCvs);
  const rightPpeMedia = `image${mediaCounter++}.png`;
  zipEntries.push({ path: `xl/media/${rightPpeMedia}`, content: rightPpePng });

  const projectTpl = resolveSheetTemplateMetrics(project?.meta);

  for (const station of project.stations || []) {
    if (!station || station.kind === 'MACHINE' || station.machineAssetId) continue;
    const pages = solveStationPages(station, project, MAX_CELLS_PER_PAGE);
    for (const page of pages) {
      const rawTab = pages.length > 1 ? `${station.stationCode}_${page.pageNo}` : station.stationCode;
      const tabName = sanitizeSheetName(rawTab, usedNames);
      const drawId = drawingCounter++;
      const sheetXml = buildMoiIsoB4SheetXml(page, 'rId1');
      const sheetFile = `sheet${sheetIndex}.xml`;
      zipEntries.push({ path: `xl/worksheets/${sheetFile}`, content: sheetXml });

      const drawRels = [];
      const drawAnchors = [];
      let relIdx = 1;
      let shapeId = 2;

      const tpl = page.templateMetrics || projectTpl;
      const colWidthsPt = tpl.colWidthsPt || new Array(TOTAL_COLS).fill(EXCEL_COL_WIDTH_PT);
      const wsRowHeightsPt = page.wsRowHeightsPt || page.wsRowHeightPt || 10.55;
      const col3InsideOff = Math.max(12700, Math.round((Math.max(4, colWidthsPt[3]) - 2) * EMU_PER_PT));
      const col18InsideOff = Math.max(12700, Math.round((Math.max(4, colWidthsPt[18]) - 2) * EMU_PER_PT));
      const bannerRow2Ht = tpl.headerRowsPt?.[1] || EXCEL_HEADER_BANNER_ROW_HT_PT;
      const bannerRow2InsideOff = Math.max(12700, Math.round((Math.max(4, bannerRow2Ht) - 1.5) * EMU_PER_PT));

      // 1. Header Left Banner (A1:D2 -> strictly inside col 0..3, row 0..1, zero negative offsets!)
      const rIdLeft = `rId${relIdx++}`;
      drawRels.push(
        `<Relationship Id="${rIdLeft}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${leftBannerMedia}"/>`
      );
      drawAnchors.push(
        buildPictureAnchorXml(
          { fromCol0: 0, fromColOff: 25400, fromRow0: 0, fromRowOff: 19050, toCol0: 3, toColOff: col3InsideOff, toRow0: 1, toRowOff: bannerRow2InsideOff },
          rIdLeft,
          shapeId++,
          'Header_Brand_Compliance'
        )
      );

      // 2. Header Right PPE Pictograms (O1:S2 -> strictly inside col 14..18, NEVER touching col 19 = Column T!)
      const rIdRight = `rId${relIdx++}`;
      drawRels.push(
        `<Relationship Id="${rIdRight}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${rightPpeMedia}"/>`
      );
      drawAnchors.push(
        buildPictureAnchorXml(
          { fromCol0: 14, fromColOff: 25400, fromRow0: 0, fromRowOff: 19050, toCol0: 18, toColOff: col18InsideOff, toRow0: 1, toRowOff: bannerRow2InsideOff },
          rIdRight,
          shapeId++,
          'Header_PPE_Icons'
        )
      );

      // 3. Step Photo Shapes (<xdr:pic>) + Native Floating TextBoxes (<xdr:sp txBox="1">)
      for (const cluster of page.clusters) {
        for (const pItem of cluster.photoRects) {
          const bakeDim = computeIsotropicSlotBakeSize(
            pItem.rect,
            page.workspaceStartRow,
            page.workspaceEndRow,
            wsRowHeightsPt,
            colWidthsPt
          );
          const pngBytes = await bakeSingleSubMediaPngBytes(pItem.sub, bakeDim.widthPx, bakeDim.heightPx);
          const imgName = `image${mediaCounter++}.png`;
          const rId = `rId${relIdx++}`;
          zipEntries.push({ path: `xl/media/${imgName}`, content: pngBytes });
          drawRels.push(
            `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgName}"/>`
          );
          const anc = workspaceRectToTwoCellAnchor(
            pItem.rect,
            page.workspaceStartRow,
            page.workspaceEndRow,
            wsRowHeightsPt,
            colWidthsPt
          );
          drawAnchors.push(buildPictureAnchorXml(anc, rId, shapeId++, `Photo_${pItem.sub.pxyCode}`));
        }

        // Genuine Floating TextBox directly beneath this Step's photos (+ grouped OK/NG if attached)
        if (cluster.hasTextBox && cluster.textBoxRect && cluster.compiled.lines.length > 0) {
          const tbAnc = workspaceRectToTwoCellAnchor(
            cluster.textBoxRect,
            page.workspaceStartRow,
            page.workspaceEndRow,
            wsRowHeightsPt,
            colWidthsPt
          );
          drawAnchors.push(
            buildFloatingTextBoxAnchorXml(
              tbAnc,
              cluster.compiled.lines,
              shapeId++,
              `TextBox_Step_${cluster.step.stepNo}`,
              cluster.fontSizePt || tpl.textBoxBaseFontPt || 11,
              Boolean(cluster.tightMargins),
              tpl.textBoxStyle
            )
          );
        }
      }

      // 4. Consolidated OK / NG Cell Mini-Photo Shapes (up to 4 small photos per photo slot)
      for (const refItem of page.okNgRects) {
        const refDim = computeIsotropicSlotBakeSize(
          refItem.rect,
          page.workspaceStartRow,
          page.workspaceEndRow,
          wsRowHeightsPt,
          colWidthsPt
        );
        const pngBytes = await bakeSingleSubMediaPngBytes(refItem.sub, refDim.widthPx, refDim.heightPx);
        const imgName = `image${mediaCounter++}.png`;
        const rId = `rId${relIdx++}`;
        zipEntries.push({ path: `xl/media/${imgName}`, content: pngBytes });
        drawRels.push(
          `<Relationship Id="${rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgName}"/>`
        );
        const anc = workspaceRectToTwoCellAnchor(
          refItem.rect,
          page.workspaceStartRow,
          page.workspaceEndRow,
          wsRowHeightsPt,
          colWidthsPt
        );
        drawAnchors.push(buildPictureAnchorXml(anc, rId, shapeId++, `Ref_${refItem.sub.badge}`));
      }

      const drawingFile = `drawing${drawId}.xml`;
      zipEntries.push({
        path: `xl/drawings/${drawingFile}`,
        content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  ${drawAnchors.join('')}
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

      sheetsMeta.push({ name: tabName, sheetFile, printAreaRef: tpl.printAreaRef || '$A$1:$S$55' });
      sheetIndex += 1;
    }
  }

  const definedNamesXml = sheetsMeta
    .map((s, idx) => {
      const quoted = `'${String(s.name).replace(/'/g, "''")}'`;
      return `<definedName name="_xlnm.Print_Area" localSheetId="${idx}">${escXml(quoted)}!${s.printAreaRef || '$A$1:$S$55'}</definedName>`;
    })
    .join('');

  zipEntries.push({ path: 'xl/styles.xml', content: buildStylesXml(projectTpl) });
  zipEntries.push({
    path: 'xl/workbook.xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheetsMeta
      .map((s, idx) => `<sheet name="${escXml(s.name)}" sheetId="${idx + 1}" r:id="rId${idx + 1}"/>`)
      .join('')}
  </sheets>
  <definedNames>${definedNamesXml}</definedNames>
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
  a.download = `MOI_${safeModel}_${project.meta.version || '1'}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
