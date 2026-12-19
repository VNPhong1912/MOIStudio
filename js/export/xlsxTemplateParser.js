/**
 * xlsxTemplateParser.js
 * Pure-JS, 100% offline OpenXML (.xlsx) MOI Template Extractor.
 *
 * Reads a user's real company Excel MOI workbook directly in the browser (zero upload, zero server)
 * and extracts the exact printable grid DNA so exported .xlsx sheets match 1:1 on the company's printer:
 * - Normal Style Font (`xl/styles.xml` fontId=0) & exact Excel MDW (Maximum Digit Width)
 * - Per-column `<cols>` widths across A..S (even when columns are non-uniform like E..H narrow, J..K wide!)
 * - Exact `<row ht="...">` heights for every row (`1..55` / `1..56` / etc.)
 * - Exact `<sheetFormatPr>`, `<sheetPr><pageSetUpPr fitToPage="..."/>`, `<printOptions>`, `<pageMargins>`, `<pageSetup>`
 * - Exact `_xlnm.Print_Area` range (`$A$1:$S$55`, `$A$1:$S$54`, `$A$1:$S$56`, ...)
 * - Floating TextBox typography & inset defaults from any `<xdr:sp>` in the template's drawing
 */

import { openZipArchive } from './zipReader.js';

export const EXCEL_PAPER_LABELS = Object.freeze({
  1: 'Letter',
  5: 'Legal',
  8: 'A3',
  9: 'A4',
  11: 'A5',
  12: 'B4 (JIS)',
  13: 'B4 (JIS)',
  42: 'ISO B4 (250×353)',
  43: 'ISO B4'
});

function parseTagAttributes(attrStr = '') {
  const attrs = {};
  const re = /([\w:.-]+)\s*=\s*"([^"]*)"|([\w:.-]+)\s*=\s*'([^']*)'/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    const k = m[1] || m[3];
    const v = m[2] !== undefined ? m[2] : m[4];
    attrs[k] = decodeXmlEntities(v);
  }
  return attrs;
}

function decodeXmlEntities(s = '') {
  return String(s)
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function colLettersToIndex(letters = 'A') {
  let num = 0;
  const up = String(letters || 'A').toUpperCase();
  for (let i = 0; i < up.length; i += 1) {
    const code = up.charCodeAt(i);
    if (code >= 65 && code <= 90) {
      num = num * 26 + (code - 64);
    }
  }
  return Math.max(1, num);
}

export function colIndexToLetters(idx = 1) {
  let n = Math.max(1, Math.floor(idx));
  let s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
 * Parse a cell range like `'003-01-00_1'!$A$1:$S$55` or `A1:S55` into 1-based coordinates.
 */
function parseRangeRef(rawRange = '') {
  const cleaned = String(rawRange || '').trim();
  if (!cleaned) return null;
  // Take first area if multi-area comma separated
  const firstArea = cleaned.split(',')[0].trim();
  const bangIdx = firstArea.lastIndexOf('!');
  const refPart = bangIdx >= 0 ? firstArea.slice(bangIdx + 1) : firstArea;
  const m = /^\$?([A-Za-z]+)\$?(\d+):\$?([A-Za-z]+)\$?(\d+)$/.exec(refPart.trim());
  if (!m) return null;

  const startCol = colLettersToIndex(m[1]);
  const startRow = Math.max(1, parseInt(m[2], 10));
  const endCol = colLettersToIndex(m[3]);
  const endRow = Math.max(1, parseInt(m[4], 10));
  return {
    startCol: Math.min(startCol, endCol),
    startRow: Math.min(startRow, endRow),
    endCol: Math.max(startCol, endCol),
    endRow: Math.max(startRow, endRow),
    ref: `${colIndexToLetters(Math.min(startCol, endCol))}${Math.min(startRow, endRow)}:${colIndexToLetters(Math.max(startCol, endCol))}${Math.max(startRow, endRow)}`
  };
}

/**
 * Estimate Excel 96-DPI Maximum Digit Width (MDW in pixels) from Normal style Font 0 name & size.
 * Used for converting `<col width>` (Excel character units) <-> exact physical points.
 */
export function estimateExcelFontMdwPx(fontName = 'Times New Roman', fontSizePt = 11) {
  const name = String(fontName || '').toLowerCase();
  const sz = Math.max(6, Math.min(24, Number(fontSizePt) || 11));

  // Known exact Microsoft Excel 96-DPI GDI MDW table for common Normal fonts
  if (Math.abs(sz - 11) < 0.3) {
    if (name.includes('calibri')) return 7;
    if (name.includes('times new roman')) return 7;
    if (name.includes('arial')) return 8;
    if (name.includes('tahoma')) return 8;
    if (name.includes('verdana')) return 9;
    if (name.includes('aptos')) return 7;
    if (name.includes('mingliu') || name.includes('simsun') || name.includes('新細明體') || name.includes('宋体')) return 7;
    if (name.includes('dengxian') || name.includes('yahei') || name.includes('jhenghei')) return 8;
  }
  if (Math.abs(sz - 10) < 0.3) {
    if (name.includes('arial')) return 7;
    if (name.includes('calibri')) return 7;
    if (name.includes('times new roman')) return 6;
    if (name.includes('tahoma')) return 7;
  }
  if (Math.abs(sz - 12) < 0.3) {
    if (name.includes('times new roman') || name.includes('calibri') || name.includes('mingliu')) return 8;
    if (name.includes('arial')) return 9;
  }

  const ratio = name.includes('verdana') ? 0.8 : name.includes('arial') || name.includes('tahoma') ? 0.72 : 0.64;
  return Math.max(5, Math.round(sz * ratio));
}

function excelColCharsToPt(widthChars, mdwPx = 7) {
  const w = Math.max(0.5, Number(widthChars) || 8.43);
  // In OpenXML `<col width>`, Excel stores `Truncate(((chars * MDW + 5) / MDW) * 256) / 256`,
  // so `pixelWidth ≈ w * MDW`, and 1 px at 96 DPI = 0.75 pt.
  return Number((w * mdwPx * 0.75).toFixed(3));
}

function resolveRelativeTarget(baseDir, target) {
  const cleanTarget = String(target || '').replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) return cleanTarget.replace(/^\/+/, '');
  const parts = (baseDir ? baseDir.split('/') : []).filter(Boolean);
  for (const seg of cleanTarget.split('/')) {
    if (!seg || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return parts.join('/');
}

function parseRelsXml(relsXml = '', baseDir = '') {
  const map = new Map();
  if (!relsXml) return map;
  const re = /<Relationship\b([^>]*?)\/>/gi;
  let m;
  while ((m = re.exec(relsXml)) !== null) {
    const a = parseTagAttributes(m[1]);
    if (a.Id && a.Target) {
      map.set(a.Id, {
        id: a.Id,
        type: a.Type || '',
        target: resolveRelativeTarget(baseDir, a.Target)
      });
    }
  }
  return map;
}

/**
 * Extract Normal Style Font (`fontId=0`) from `xl/styles.xml`.
 */
function parseNormalFontFromStyles(stylesXml = '') {
  const fallback = {
    name: 'Times New Roman',
    sizePt: 11,
    family: '1',
    charset: '',
    scheme: '',
    mdwPx: 7,
    rawXml: '<font><sz val="11"/><name val="Times New Roman"/></font>'
  };
  if (!stylesXml) return fallback;

  const fontsBlock = /<fonts\b[^>]*>([\s\S]*?)<\/fonts>/i.exec(stylesXml);
  if (!fontsBlock) return fallback;

  const firstFont = /<font\b[^>]*>([\s\S]*?)<\/font>/i.exec(fontsBlock[1]);
  if (!firstFont) return fallback;

  const inner = firstFont[1];
  const szMatch = /<sz\b[^>]*\bval\s*=\s*"([^"]+)"/i.exec(inner);
  const nameMatch = /<name\b[^>]*\bval\s*=\s*"([^"]+)"/i.exec(inner);
  const familyMatch = /<family\b[^>]*\bval\s*=\s*"([^"]+)"/i.exec(inner);
  const charsetMatch = /<charset\b[^>]*\bval\s*=\s*"([^"]+)"/i.exec(inner);
  const schemeMatch = /<scheme\b[^>]*\bval\s*=\s*"([^"]+)"/i.exec(inner);

  const name = nameMatch ? decodeXmlEntities(nameMatch[1]) : 'Calibri';
  const sizePt = szMatch ? Number(szMatch[1]) || 11 : 11;
  const family = familyMatch ? familyMatch[1] : '';
  const charset = charsetMatch ? charsetMatch[1] : '';
  const scheme = schemeMatch ? schemeMatch[1] : '';
  const mdwPx = estimateExcelFontMdwPx(name, sizePt);

  // Build clean OpenXML `<font>` for `fontId="0"` (omitting theme color references that depend on workbook theme1.xml)
  const parts = [`<sz val="${sizePt}"/>`, `<name val="${name.replace(/"/g, '&quot;')}"/>`];
  if (family) parts.push(`<family val="${family}"/>`);
  if (charset) parts.push(`<charset val="${charset}"/>`);
  if (scheme) parts.push(`<scheme val="${scheme}"/>`);

  return {
    name,
    sizePt,
    family,
    charset,
    scheme,
    mdwPx,
    rawXml: `<font>${parts.join('')}</font>`
  };
}

/**
 * Extract default Floating TextBox style (`fontName`, `fontSizePt`, `lIns`, `tIns`, `rIns`, `bIns`, border)
 * from the template sheet's DrawingML XML (`xl/drawings/drawing*.xml`), if any TextBox exists.
 */
function parseTextBoxDefaultsFromDrawing(drawingXml = '') {
  if (!drawingXml) return null;
  const spRe = /<xdr:sp\b[\s\S]*?<\/xdr:sp>/gi;
  let m;
  while ((m = spRe.exec(drawingXml)) !== null) {
    const spXml = m[0];
    if (!/<xdr:txBody\b/i.test(spXml)) continue;

    const bodyPrM = /<a:bodyPr\b([^>]*)>/i.exec(spXml);
    const bodyAttrs = bodyPrM ? parseTagAttributes(bodyPrM[1]) : {};

    const rPrM = /<a:rPr\b([^>]*)(?:\/>|>([\s\S]*?)<\/a:rPr>)/i.exec(spXml);
    const rPrAttrs = rPrM ? parseTagAttributes(rPrM[1]) : {};
    const rPrInner = rPrM && rPrM[2] ? rPrM[2] : '';
    const latinM = /<a:latin\b[^>]*\btypeface\s*=\s*"([^"]+)"/i.exec(rPrInner);

    const lnM = /<a:ln\b([^>]*)(?:\/>|>([\s\S]*?)<\/a:ln>)/i.exec(spXml);
    const lnAttrs = lnM ? parseTagAttributes(lnM[1]) : {};
    const lnClrM = lnM && lnM[2] ? /<a:srgbClr\b[^>]*\bval\s*=\s*"([0-9A-Fa-f]{6})"/i.exec(lnM[2]) : null;

    const fontSizePt = rPrAttrs.sz ? Math.max(8, Math.min(14, Number(rPrAttrs.sz) / 100)) : null;
    const fontName = latinM ? decodeXmlEntities(latinM[1]) : null;

    return {
      fontName: fontName && !fontName.startsWith('+') ? fontName : 'Times New Roman',
      fontSizePt: fontSizePt || 11,
      lIns: Number.isFinite(Number(bodyAttrs.lIns)) ? Number(bodyAttrs.lIns) : 57150,
      rIns: Number.isFinite(Number(bodyAttrs.rIns)) ? Number(bodyAttrs.rIns) : 57150,
      tIns: Number.isFinite(Number(bodyAttrs.tIns)) ? Number(bodyAttrs.tIns) : 38100,
      bIns: Number.isFinite(Number(bodyAttrs.bIns)) ? Number(bodyAttrs.bIns) : 38100,
      borderWidthEmu: Number.isFinite(Number(lnAttrs.w)) ? Number(lnAttrs.w) : 9525,
      borderColor: lnClrM ? lnClrM[1].toUpperCase() : '475569'
    };
  }
  return null;
}

/**
 * Parse a single worksheet's geometry, column widths, row heights, and Print/Page Setup XML.
 */
function parseWorksheetTemplateProfile(sheetXml, meta) {
  const { normalFont, printArea, sheetName, fileName, availableSheets, textBoxStyle } = meta;

  // 1. `<sheetPr><pageSetUpPr fitToPage="..."/></sheetPr>`
  const fitToPageM = /<pageSetUpPr\b([^>]*?)\/?>/i.exec(sheetXml);
  const fitToPageAttrs = fitToPageM ? parseTagAttributes(fitToPageM[1]) : {};
  const fitToPage = fitToPageAttrs.fitToPage === '1' || fitToPageAttrs.fitToPage === 'true';

  // 2. `<dimension ref="..."/>`
  const dimM = /<dimension\b[^>]*\bref\s*=\s*"([^"]+)"/i.exec(sheetXml);
  const dimRange = dimM ? parseRangeRef(dimM[1]) : null;

  // 3. `<sheetFormatPr .../>`
  const fmtPrM = /<sheetFormatPr\b([^>]*?)\/?>/i.exec(sheetXml);
  const fmtPrAttrs = fmtPrM ? parseTagAttributes(fmtPrM[1]) : {};
  const defaultRowHeight = Number(fmtPrAttrs.defaultRowHeight) || 15;
  const defaultColWidth = Number(fmtPrAttrs.defaultColWidth) || (Number(fmtPrAttrs.baseColWidth) ? Number(fmtPrAttrs.baseColWidth) + 0.7109 : 8.43);

  // 4. Determine target grid bounds (prefer explicit Print_Area, fallback to dimension, fallback A1:S55)
  const effectiveRange = printArea || dimRange || { startCol: 1, startRow: 1, endCol: 19, endRow: 55, ref: 'A1:S55' };
  const totalCols = Math.max(10, Math.min(40, effectiveRange.endCol || 19));
  const totalRows = Math.max(25, Math.min(90, effectiveRange.endRow || 55));

  // 5. `<cols>` -> exact width per column `1..totalCols`
  const colWidthsRaw = new Array(totalCols).fill(defaultColWidth);
  const colsBlockM = /<cols\b[^>]*>([\s\S]*?)<\/cols>/i.exec(sheetXml);
  if (colsBlockM) {
    const colRe = /<col\b([^>]*?)\/?>/gi;
    let cm;
    while ((cm = colRe.exec(colsBlockM[1])) !== null) {
      const ca = parseTagAttributes(cm[1]);
      const cMin = Math.max(1, parseInt(ca.min, 10) || 1);
      const cMax = Math.min(totalCols, parseInt(ca.max, 10) || cMin);
      const w = Number(ca.width);
      if (Number.isFinite(w) && w > 0) {
        for (let c = cMin; c <= cMax; c += 1) {
          colWidthsRaw[c - 1] = Number(w.toFixed(4));
        }
      }
    }
  }

  // If the template uses exactly 19 columns (A..S, standard MOI), preserve all 19 exact widths 1:1!
  // If the template has a different column count, preserve exact total physical width distributed across 19 columns A..S.
  let colWidthsChars19;
  if (totalCols === 19) {
    colWidthsChars19 = colWidthsRaw;
  } else {
    const sumChars = colWidthsRaw.reduce((a, b) => a + b, 0);
    const avgChar = Number((sumChars / 19).toFixed(4));
    colWidthsChars19 = new Array(19).fill(avgChar);
  }

  const colWidthsPt19 = colWidthsChars19.map((w) => excelColCharsToPt(w, normalFont.mdwPx));
  const totalWidthPt = Number(colWidthsPt19.reduce((a, b) => a + b, 0).toFixed(2));

  // 6. `<row r="..." ht="..."/>` -> exact height per row `1..totalRows`
  const rowHeightsPt = new Array(totalRows).fill(defaultRowHeight);
  const rowRe = /<row\b([^>]*?)>/gi;
  let rm;
  while ((rm = rowRe.exec(sheetXml)) !== null) {
    const ra = parseTagAttributes(rm[1]);
    const rIdx = parseInt(ra.r, 10);
    if (rIdx >= 1 && rIdx <= totalRows) {
      const ht = Number(ra.ht);
      if (Number.isFinite(ht) && ht > 0) {
        rowHeightsPt[rIdx - 1] = Number(ht.toFixed(2));
      }
    }
  }
  const totalHeightPt = Number(rowHeightsPt.reduce((a, b) => a + b, 0).toFixed(2));

  // 7. `<printOptions .../>`
  const poM = /<printOptions\b([^>]*?)\/?>/i.exec(sheetXml);
  const poAttrs = poM ? parseTagAttributes(poM[1]) : {};
  const printOptions = {
    horizontalCentered: poAttrs.horizontalCentered === '1' || poAttrs.horizontalCentered === 'true',
    verticalCentered: poAttrs.verticalCentered === '1' || poAttrs.verticalCentered === 'true'
  };

  // 8. `<pageMargins .../>`
  const pmM = /<pageMargins\b([^>]*?)\/?>/i.exec(sheetXml);
  const pmAttrs = pmM ? parseTagAttributes(pmM[1]) : {};
  const numOr = (val, def) => (val !== undefined && Number.isFinite(Number(val)) ? Number(val) : def);
  const pageMargins = {
    left: numOr(pmAttrs.left, 0),
    right: numOr(pmAttrs.right, 0),
    top: numOr(pmAttrs.top, 0),
    bottom: numOr(pmAttrs.bottom, 0),
    header: numOr(pmAttrs.header, 0),
    footer: numOr(pmAttrs.footer, 0)
  };

  // 9. `<pageSetup .../>` (strip `r:id` printer binary devmode link so output XML is 100% self-contained)
  const psM = /<pageSetup\b([^>]*?)\/?>/i.exec(sheetXml);
  const psAttrs = psM ? parseTagAttributes(psM[1]) : {};
  const cleanPageSetupAttrs = {};
  for (const [k, v] of Object.entries(psAttrs)) {
    if (k === 'r:id' || k === 'id') continue;
    cleanPageSetupAttrs[k] = v;
  }
  if (!cleanPageSetupAttrs.orientation) cleanPageSetupAttrs.orientation = 'landscape';

  const paperSize = Number(cleanPageSetupAttrs.paperSize) || 42;
  const scale = Number(cleanPageSetupAttrs.scale) || 100;
  const fitToWidth = cleanPageSetupAttrs.fitToWidth !== undefined ? Number(cleanPageSetupAttrs.fitToWidth) : (fitToPage ? 1 : 1);
  const fitToHeight = cleanPageSetupAttrs.fitToHeight !== undefined ? Number(cleanPageSetupAttrs.fitToHeight) : (fitToPage ? 1 : 1);

  const pageSetup = {
    paperSize,
    orientation: cleanPageSetupAttrs.orientation,
    scale,
    fitToWidth,
    fitToHeight,
    paperWidth: cleanPageSetupAttrs.paperWidth || '',
    paperHeight: cleanPageSetupAttrs.paperHeight || '',
    horizontalDpi: cleanPageSetupAttrs.horizontalDpi ? Number(cleanPageSetupAttrs.horizontalDpi) : null,
    verticalDpi: cleanPageSetupAttrs.verticalDpi ? Number(cleanPageSetupAttrs.verticalDpi) : null,
    attrs: cleanPageSetupAttrs
  };

  // Determine signoff row & table row height cleanly
  // Standard Lite-On MOI has row 55 = Prepared by/Approved by, and occasionally row 56 = thin bottom border spacer
  const signoffRow = totalRows === 56 ? 55 : totalRows;
  const trailingBlankRows = totalRows === 56 ? [rowHeightsPt[55]] : [];
  const headerRowsPt = rowHeightsPt.slice(0, 6);
  const signoffRowHtPt = rowHeightsPt[signoffRow - 1] || 17;
  const bodyRowsPt = rowHeightsPt.slice(6, signoffRow - 1);
  const bodyTotalPt = Number(bodyRowsPt.reduce((a, b) => a + b, 0).toFixed(2));
  const tblRowHtPt =
    rowHeightsPt.length >= 54
      ? Number(Math.max(10.5, Math.min(20, rowHeightsPt[51] || rowHeightsPt[48] || 13.8)).toFixed(2))
      : 13.8;

  const printAreaRef = `$A$1:$S$${totalRows}`;
  const paperName =
    pageSetup.paperWidth && pageSetup.paperHeight
      ? `${pageSetup.paperWidth}×${pageSetup.paperHeight}`
      : EXCEL_PAPER_LABELS[paperSize] || `Paper #${paperSize}`;

  return {
    version: 1,
    sourceFileName: fileName || 'company_template.xlsx',
    sourceSheetName: sheetName || 'Sheet1',
    importedAt: new Date().toISOString(),
    availableSheets: availableSheets || [sheetName || 'Sheet1'],
    paperName,
    totalColsOriginal: totalCols,
    totalCols: 19,
    totalRows,
    signoffRow,
    trailingBlankRows,
    printAreaRef,
    normalFont,
    sheetFormatPr: {
      defaultRowHeight,
      defaultColWidth,
      baseColWidth: Number(fmtPrAttrs.baseColWidth) || null
    },
    colWidthsChars: colWidthsChars19,
    colWidthsPt: colWidthsPt19,
    totalWidthPt,
    rowHeightsPt,
    headerRowsPt,
    bodyRowsPt,
    bodyTotalPt,
    signoffRowHtPt,
    tblRowHtPt,
    totalHeightPt,
    aspect: Number((totalWidthPt / Math.max(1, totalHeightPt)).toFixed(4)),
    fitToPage,
    printOptions,
    pageMargins,
    pageSetup,
    textBoxStyle: textBoxStyle || null
  };
}

/**
 * Parse a real company `.xlsx` file (`ArrayBuffer` or `Uint8Array`) and extract lightweight
 * MOI Excel Frame Templates for EVERY visible worksheet (allowing instant sheet switching without re-upload!).
 */
export async function parseXlsxTemplateBytes(inputBytes, fileName = 'template.xlsx', preferredSheetName = null) {
  const archive = openZipArchive(inputBytes);

  const wbXml = await archive.getText('xl/workbook.xml');
  if (!wbXml) {
    throw new Error('File không chứa xl/workbook.xml (không phải file Excel .xlsx hợp lệ).');
  }

  const wbRelsXml = (await archive.getText('xl/_rels/workbook.xml.rels')) || '';
  const wbRels = parseRelsXml(wbRelsXml, 'xl');

  const stylesXml = (await archive.getText('xl/styles.xml')) || '';
  const normalFont = parseNormalFontFromStyles(stylesXml);

  // Extract sheets list from `<sheets>`
  const sheets = [];
  const sheetRe = /<sheet\b([^>]*?)\/?>/gi;
  let sm;
  let sheetOrderIdx = 0;
  while ((sm = sheetRe.exec(wbXml)) !== null) {
    const a = parseTagAttributes(sm[1]);
    const rId = a['r:id'] || a.id;
    const rel = wbRels.get(rId);
    if (a.name && rel) {
      sheets.push({
        index: sheetOrderIdx,
        name: a.name,
        sheetId: a.sheetId || String(sheetOrderIdx + 1),
        state: a.state || 'visible',
        target: rel.target
      });
    }
    sheetOrderIdx += 1;
  }

  if (sheets.length === 0) {
    throw new Error('Không tìm thấy Sheet nào trong file .xlsx này.');
  }

  // Extract `_xlnm.Print_Area` per localSheetId
  const printAreasByLocalIdx = new Map();
  const dnRe = /<definedName\b([^>]*)>([\s\S]*?)<\/definedName>/gi;
  let dm;
  while ((dm = dnRe.exec(wbXml)) !== null) {
    const a = parseTagAttributes(dm[1]);
    if (String(a.name || '').toLowerCase() === '_xlnm.print_area') {
      const parsed = parseRangeRef(dm[2]);
      if (parsed && a.localSheetId !== undefined) {
        printAreasByLocalIdx.set(parseInt(a.localSheetId, 10), parsed);
      }
    }
  }

  // Filter visible sheets (fallback to all if every sheet is marked hidden)
  const visibleSheets = sheets.filter((s) => s.state !== 'hidden' && s.state !== 'veryHidden');
  const candidateSheets = visibleSheets.length > 0 ? visibleSheets : sheets;

  // Score candidate sheets to pick the best MOI frame sheet when `preferredSheetName` is not specified
  let chosenSheet =
    (preferredSheetName && candidateSheets.find((s) => s.name === preferredSheetName)) || null;

  const parsedSheetXmlCache = new Map();
  const sheetNames = candidateSheets.map((s) => s.name);

  if (!chosenSheet) {
    let bestScore = -1;
    for (const st of candidateSheets) {
      const sXml = await archive.getText(st.target);
      if (!sXml) continue;
      parsedSheetXmlCache.set(st.name, sXml);
      let score = 0;
      const pa = printAreasByLocalIdx.get(st.index);
      if (pa) {
        score += 50;
        if (pa.endCol === 19) score += 30;
        if (pa.endRow >= 45 && pa.endRow <= 60) score += 20;
      }
      if (/<cols\b/i.test(sXml)) score += 10;
      if (/<pageSetup\b/i.test(sXml)) score += 10;
      // Slightly prefer earlier sheets when scores tie
      score -= st.index * 0.01;
      if (score > bestScore) {
        bestScore = score;
        chosenSheet = st;
      }
    }
  }

  if (!chosenSheet) chosenSheet = candidateSheets[0];

  const extractForSheet = async (st) => {
    const sXml = parsedSheetXmlCache.get(st.name) || (await archive.getText(st.target));
    if (!sXml) {
      throw new Error(`Không đọc được nội dung XML của Sheet "${st.name}".`);
    }

    // Look for drawing linked to this sheet to extract TextBox style defaults
    let textBoxStyle = null;
    const slashIdx = st.target.lastIndexOf('/');
    const sheetDir = slashIdx >= 0 ? st.target.slice(0, slashIdx) : 'xl/worksheets';
    const sheetBase = slashIdx >= 0 ? st.target.slice(slashIdx + 1) : st.target;
    const sheetRelsPath = `${sheetDir}/_rels/${sheetBase}.rels`;
    const sheetRelsXml = await archive.getText(sheetRelsPath);
    if (sheetRelsXml) {
      const sRels = parseRelsXml(sheetRelsXml, sheetDir);
      for (const rel of sRels.values()) {
        if (rel.type.toLowerCase().includes('/drawing') || rel.target.includes('/drawings/')) {
          const drwXml = await archive.getText(rel.target);
          if (drwXml) {
            textBoxStyle = parseTextBoxDefaultsFromDrawing(drwXml);
            if (textBoxStyle) break;
          }
        }
      }
    }

    return parseWorksheetTemplateProfile(sXml, {
      normalFont,
      printArea: printAreasByLocalIdx.get(st.index) || null,
      sheetName: st.name,
      fileName,
      availableSheets: sheetNames,
      textBoxStyle
    });
  };

  const activeProfile = await extractForSheet(chosenSheet);

  // Also cache up to 16 sibling sheet profiles (lightweight, only ~2KB each) so user can switch sheets instantaneously!
  const profilesBySheet = {};
  profilesBySheet[chosenSheet.name] = activeProfile;
  const maxExtra = Math.min(candidateSheets.length, 16);
  for (let i = 0; i < maxExtra; i += 1) {
    const st = candidateSheets[i];
    if (st.name === chosenSheet.name) continue;
    try {
      profilesBySheet[st.name] = await extractForSheet(st);
    } catch {
      // Ignore malformed auxiliary sheets
    }
  }

  return {
    activeProfile,
    profilesBySheet,
    sheetNames: Object.keys(profilesBySheet)
  };
}
