/**
 * xlsxCopilotBridge.js
 * Zero-dependency OpenXML Extractor & Non-Destructive `<xdr:txBody>` Injector for VBA-converted MOI `.xlsx` files.
 *
 * Guarantees:
 * - Reads real Excel `.xlsx` archives completely offline via `openZipArchive` (`zipReader.js`).
 * - Extracts every Floating TextBox (`<xdr:sp>` with `<xdr:txBody>`) along with sheet/station context,
 *   separating `rawVi`, `oldEn`, `oldZh` paragraphs and assigning immutable `BoxID`.
 * - Formats per-track Markdown batches (`BoxID | Raw_VI | Top_5_Candidates`) for the 6 specialist Copilot sessions.
 * - Injects compiled trilingual lines back ONLY into matched `<xdr:txBody>` nodes inside `xl/drawings/drawing*.xml`,
 *   preserving 100% of original photos (`xl/media/*`), annotations, shapes, BOM tables, Header, styles, and B4 print setup.
 */

import { openZipArchive } from './zipReader.js';
import { buildZipBlob } from './xlsxExporter.js';
import { solveTextBoxFit } from '../core/layoutSolver.js';
import { resolveActiveLangOrder } from '../core/labelRegistry.js';
import {
  COPILOT_TRACK_ORDER,
  COPILOT_TRACKS
} from '../core/copilotKnowledgeData.js';
import {
  detectCopilotTrackFromContext,
  extractProtectedTokens,
  precleanVietnameseRaw
} from '../core/copilotLocalMatcher.js';

const CJK_RE = /[\u4E00-\u9FFF]/;
const VI_DIACRITIC_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;
const PURE_BADGE_RE = /^(?:STEP\s*\d+|P\.\d+\.\d+|OK|NG|①|②|③|④|⑤|⑥|⑦|⑧|⑨|⑩|⑪|⑫|\d+)$/i;

function unescapeXml(str = '') {
  return String(str || '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

function escXml(str = '') {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function parseAttrMap(tagStr = '') {
  const attrs = {};
  for (const m of tagStr.matchAll(/([A-Za-z0-9_:-]+)\s*=\s*"([^"]*)"/g)) {
    attrs[m[1]] = unescapeXml(m[2]);
  }
  return attrs;
}

function resolveRelTarget(baseDir, target) {
  const cleanTarget = String(target || '').replace(/\\/g, '/');
  if (cleanTarget.startsWith('/')) return cleanTarget.replace(/^\/+/, '');
  const parts = `${baseDir}/${cleanTarget}`.split('/');
  const stack = [];
  for (const p of parts) {
    if (!p || p === '.') continue;
    if (p === '..') stack.pop();
    else stack.push(p);
  }
  return stack.join('/');
}

function parseSharedStrings(xmlText = '') {
  if (!xmlText) return [];
  const list = [];
  for (const m of xmlText.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) {
    const pieces = [];
    for (const tm of m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
      pieces.push(unescapeXml(tm[1]));
    }
    list.push(pieces.join(''));
  }
  return list;
}

function readCellTextMap(sheetXml = '', sharedStrings = []) {
  const cells = {};
  for (const m of sheetXml.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)) {
    const attrs = parseAttrMap(m[1]);
    const ref = attrs.r;
    if (!ref) continue;
    const t = attrs.t || '';
    const inner = m[2];
    if (t === 's') {
      const vm = inner.match(/<v>(\d+)<\/v>/);
      if (vm) cells[ref] = sharedStrings[Number(vm[1])] || '';
    } else if (t === 'inlineStr') {
      const pieces = [];
      for (const tm of inner.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)) {
        pieces.push(unescapeXml(tm[1]));
      }
      cells[ref] = pieces.join('');
    } else {
      const vm = inner.match(/<v>([\s\S]*?)<\/v>/);
      if (vm) cells[ref] = unescapeXml(vm[1]);
    }
  }
  return cells;
}

function extractParagraphsFromTxBody(txBodyXml = '') {
  const paras = [];
  for (const pm of txBodyXml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const runs = [];
    for (const tm of pm[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)) {
      runs.push(unescapeXml(tm[1]));
    }
    const text = runs.join('').replace(/\s+/g, ' ').trim();
    if (text) paras.push(text);
  }
  return paras;
}

function classifyParagraphsByLang(paragraphs = []) {
  const viList = [];
  const zhList = [];
  const enList = [];

  for (const raw of paragraphs) {
    const line = String(raw || '').trim();
    if (!line) continue;
    if (CJK_RE.test(line)) {
      zhList.push(line);
    } else if (VI_DIACRITIC_RE.test(line)) {
      viList.push(line);
    } else {
      enList.push(line);
    }
  }

  // If a sheet had ASCII-only Vietnamese (no diacritics and no EN/ZH separation), treat single Latin block as VI
  if (viList.length === 0 && enList.length > 0 && zhList.length === 0) {
    return {
      rawVi: enList.join(' '),
      oldEn: '',
      oldZh: ''
    };
  }

  return {
    rawVi: viList.join(' ').trim(),
    oldEn: enList.join(' ').trim(),
    oldZh: zhList.join(' ').trim()
  };
}

function estimateAnchorSizePt(anchorXml = '') {
  const fromM = anchorXml.match(/<xdr:from>([\s\S]*?)<\/xdr:from>/);
  const toM = anchorXml.match(/<xdr:to>([\s\S]*?)<\/xdr:to>/);
  if (fromM && toM) {
    const fc = Number((fromM[1].match(/<xdr:col>(\d+)<\/xdr:col>/) || [])[1] ?? 0);
    const fr = Number((fromM[1].match(/<xdr:row>(\d+)<\/xdr:row>/) || [])[1] ?? 0);
    const tc = Number((toM[1].match(/<xdr:col>(\d+)<\/xdr:col>/) || [])[1] ?? fc + 6);
    const tr = Number((toM[1].match(/<xdr:row>(\d+)<\/xdr:row>/) || [])[1] ?? fr + 5);
    const colSpan = Math.max(2, tc - fc);
    const rowSpan = Math.max(2, tr - fr);
    return {
      widthPt: Number((colSpan * 45.5).toFixed(1)),
      heightPt: Number((rowSpan * 11.2).toFixed(1))
    };
  }
  const extM = anchorXml.match(/<xdr:ext\b([^>]*)\/?>/);
  if (extM) {
    const attrs = parseAttrMap(extM[1]);
    const cx = Number(attrs.cx) || 0;
    const cy = Number(attrs.cy) || 0;
    if (cx > 0 && cy > 0) {
      return {
        widthPt: Number(Math.max(80, cx / 12700).toFixed(1)),
        heightPt: Number(Math.max(36, cy / 12700).toFixed(1))
      };
    }
  }
  return { widthPt: 260, heightPt: 66 };
}

function sanitizeSheetKey(name = '') {
  const s = String(name || 'SH')
    .replace(/[^A-Za-z0-9]+/g, '')
    .toUpperCase()
    .slice(0, 10);
  return s || 'SH';
}

/**
 * Extract all instruction Floating TextBoxes (`<xdr:sp>` with `<xdr:txBody>`) from a VBA-converted MOI `.xlsx` file.
 */
export async function extractTextBoxesFromVbaXlsx(arrayBuffer, fileName = 'MOI_VBA.xlsx', _libOrProject = null) {
  const archive = openZipArchive(arrayBuffer);
  const workbookXml = await archive.getText('xl/workbook.xml');
  const wbRelsXml = await archive.getText('xl/_rels/workbook.xml.rels');
  if (!workbookXml || !wbRelsXml) {
    throw new Error('Tệp .xlsx không có cấu trúc xl/workbook.xml hợp lệ.');
  }

  const sharedStringsXml = (await archive.getText('xl/sharedStrings.xml')) || '';
  const sharedStrings = parseSharedStrings(sharedStringsXml);

  const wbRels = new Map();
  for (const m of wbRelsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const attrs = parseAttrMap(m[1]);
    if (attrs.Id && attrs.Target) {
      wbRels.set(attrs.Id, resolveRelTarget('xl', attrs.Target));
    }
  }

  const sheets = [];
  for (const m of workbookXml.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const attrs = parseAttrMap(m[1]);
    const rid = attrs['r:id'];
    const targetPath = wbRels.get(rid);
    if (targetPath) {
      sheets.push({
        name: attrs.name || 'Sheet',
        sheetPath: targetPath
      });
    }
  }

  const boxes = [];
  const usedBoxIds = new Set();
  const trackCounts = Object.fromEntries(COPILOT_TRACK_ORDER.map((t) => [t, 0]));
  const drawingPathsSeen = new Set();

  for (const sh of sheets) {
    const sheetXml = await archive.getText(sh.sheetPath);
    if (!sheetXml) continue;

    const cellMap = readCellTextMap(sheetXml, sharedStrings);
    const stationCode = String(cellMap.I4 || cellMap.I3 || sh.name || '').trim();
    const descPieces = ['J4', 'J3', 'K4', 'L4', 'J5', 'J6']
      .map((r) => cellMap[r])
      .filter(Boolean);
    const stationDesc = descPieces.join(' ').trim();
    const track = detectCopilotTrackFromContext(sh.name, stationCode, stationDesc);

    // Find drawing relationships for this sheet
    const sheetDir = sh.sheetPath.slice(0, sh.sheetPath.lastIndexOf('/'));
    const sheetFile = sh.sheetPath.slice(sh.sheetPath.lastIndexOf('/') + 1);
    const sheetRelsPath = `${sheetDir}/_rels/${sheetFile}.rels`;
    const sheetRelsXml = await archive.getText(sheetRelsPath);
    if (!sheetRelsXml) continue;

    const drawingTargets = [];
    for (const rm of sheetRelsXml.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      const attrs = parseAttrMap(rm[1]);
      if (attrs.Type && attrs.Type.toLowerCase().includes('/drawing') && attrs.Target) {
        drawingTargets.push(resolveRelTarget(sheetDir, attrs.Target));
      }
    }

    const sheetKey = sanitizeSheetKey(stationCode || sh.name);

    for (const drawingPath of drawingTargets) {
      const drawingXml = await archive.getText(drawingPath);
      if (!drawingXml) continue;
      drawingPathsSeen.add(drawingPath);

      const anchorRe = /<xdr:(?:twoCellAnchor|oneCellAnchor)\b[\s\S]*?<\/xdr:(?:twoCellAnchor|oneCellAnchor)>/g;
      let shapeOrdinal = 0;

      for (const am of drawingXml.matchAll(anchorRe)) {
        const anchorXml = am[0];
        const spMatch = anchorXml.match(/<xdr:sp\b[\s\S]*?<\/xdr:sp>/);
        if (!spMatch) continue;
        const spXml = spMatch[0];
        const txMatch = spXml.match(/<xdr:txBody\b[\s\S]*?<\/xdr:txBody>/);
        if (!txMatch) continue;

        shapeOrdinal += 1;
        const paragraphs = extractParagraphsFromTxBody(txMatch[0]);
        if (paragraphs.length === 0) continue;

        const joined = paragraphs.join(' ').trim();
        if (joined.length < 4 || PURE_BADGE_RE.test(joined)) continue;

        const cNvPrM = spXml.match(/<xdr:cNvPr\b([^>]*)\/?>/);
        const cNvAttrs = cNvPrM ? parseAttrMap(cNvPrM[1]) : {};
        const shapeId = String(cNvAttrs.id || shapeOrdinal);
        const shapeName = String(cNvAttrs.name || `Shape ${shapeId}`);

        let boxId = `${sheetKey}_S${shapeId}`;
        let dup = 2;
        while (usedBoxIds.has(boxId)) {
          boxId = `${sheetKey}_S${shapeId}_${dup}`;
          dup += 1;
        }
        usedBoxIds.add(boxId);

        const langParts = classifyParagraphsByLang(paragraphs);
        if (!langParts.rawVi && !langParts.oldEn && !langParts.oldZh) continue;

        const sizePt = estimateAnchorSizePt(anchorXml);
        const protectedTokens = extractProtectedTokens(langParts.rawVi);

        trackCounts[track] = (trackCounts[track] || 0) + 1;
        boxes.push({
          boxId,
          sheetName: sh.name,
          sheetPath: sh.sheetPath,
          drawingPath,
          shapeId,
          shapeOrdinal,
          shapeName,
          stationCode,
          stationDesc,
          track,
          rawVi: langParts.rawVi,
          cleanedVi: precleanVietnameseRaw(langParts.rawVi),
          oldEn: langParts.oldEn,
          oldZh: langParts.oldZh,
          allParagraphs: paragraphs,
          protectedTokens,
          boxWidthPt: sizePt.widthPt,
          boxHeightPt: sizePt.heightPt
        });
      }
    }
  }

  return {
    fileName,
    sheetCount: sheets.length,
    drawingCount: drawingPathsSeen.size,
    boxes,
    trackCounts
  };
}

/**
 * Format hard-case boxes for one Specialist Copilot track into a clean Markdown table ready to paste.
 */
export function formatTrackBatchForCopilot(trackItems = [], trackId = 'AS') {
  const normTrack = COPILOT_TRACKS[trackId] ? trackId : 'AS';
  const header = [
    `Phân loại lô MOI phiên ${normTrack} theo đúng Instructions_${normTrack}.md và Library_${normTrack}.xlsx.`,
    `Loại bỏ hoàn toàn mã BOM PN, thông số thiết bị (lực siết, nhiệt độ, điện áp, cân nặng) và mã tọa độ linh kiện (EC1, CN1, U5, ①②) khỏi kết quả; thay vị trí bằng mã posRef trực quan.`,
    `Chỉ xuất duy nhất bảng Markdown 8 cột (BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi), không dịch Anh/Trung, không giải thích.`,
    '',
    '| BoxID | Raw_VI | Top_5_Candidates |',
    '|---|---|---|'
  ];

  const lines = (trackItems || []).map((entry) => {
    const box = entry.box || entry;
    const analysis = entry.analysis || null;
    const cands = (analysis?.top5Candidates || [])
      .slice(0, 5)
      .map((c) => c.id)
      .join(', ');
    const safeVi = String(box.rawVi || '')
      .replace(/\|/g, '/')
      .replace(/\r?\n/g, ' ')
      .trim();
    return `| ${box.boxId} | ${safeVi} | ${cands} |`;
  });

  return [...header, ...lines].join('\n');
}

function buildInjectedTxBodyXml(compiledItem, boxMeta, libOrProject = null) {
  const activeLangs = resolveActiveLangOrder(libOrProject?.meta);
  const byLang = compiledItem?.compiled?.byLang || {};
  const lines = activeLangs
    .map((lg) => ({ lang: lg, text: String(byLang[lg] || '').trim() }))
    .filter((ln) => ln.text);

  if (lines.length === 0) return null;

  const fit = solveTextBoxFit(
    lines,
    Number(boxMeta?.boxWidthPt) || 260,
    Number(boxMeta?.boxHeightPt) || 66,
    11,
    7.0
  );
  const szHundredth = Math.round(fit.fontSizePt * 100);
  const lrIns = fit.tightMargins ? 32000 : 54000;
  const tbIns = fit.tightMargins ? 18000 : 36000;

  const parasXml = lines
    .map(
      (ln) =>
        `<a:p><a:pPr algn="l"><a:spcAft><a:spcPts val="200"/></a:spcAft></a:pPr><a:r><a:rPr lang="en-US" sz="${szHundredth}" dirty="0"><a:solidFill><a:srgbClr val="000000"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:rPr><a:t xml:space="preserve">${escXml(ln.text)}</a:t></a:r></a:p>`
    )
    .join('');

  return `<xdr:txBody><a:bodyPr wrap="square" lIns="${lrIns}" tIns="${tbIns}" rIns="${lrIns}" bIns="${tbIns}" anchor="t" vertOverflow="overflow"><a:normAutofit/></a:bodyPr><a:lstStyle/>${parasXml}</xdr:txBody>`;
}

/**
 * Build ZIP entries for the non-destructively updated VBA `.xlsx` workbook:
 * Replaces ONLY `<xdr:txBody>` inside matched `<xdr:sp>` elements; every other ZIP entry
 * (`xl/media/*`, `xl/worksheets/*`, `xl/styles.xml`, etc.) is copied byte-for-byte untouched.
 */
export async function buildInjectedVbaXlsxEntries(
  originalInput,
  extractedBoxes = [],
  compiledMap = new Map(),
  libOrProject = null
) {
  const archive = openZipArchive(originalInput);
  const allPaths = archive.listPaths();

  // Group compiled replacements by drawingPath -> shapeId & shapeOrdinal
  const updatesByDrawing = new Map();
  for (const box of extractedBoxes || []) {
    const compiledItem =
      compiledMap instanceof Map ? compiledMap.get(box.boxId) : compiledMap?.[box.boxId];
    if (!compiledItem || compiledItem.source === 'PENDING_COPILOT') continue;
    const newTxBody = buildInjectedTxBodyXml(compiledItem, box, libOrProject);
    if (!newTxBody) continue;

    if (!updatesByDrawing.has(box.drawingPath)) {
      updatesByDrawing.set(box.drawingPath, []);
    }
    updatesByDrawing.get(box.drawingPath).push({
      shapeId: String(box.shapeId),
      shapeOrdinal: Number(box.shapeOrdinal),
      newTxBody
    });
  }

  const entries = [];
  let injectedCount = 0;
  let untouchedEntriesCount = 0;

  for (const path of allPaths) {
    const drawingUpdates = updatesByDrawing.get(path);
    if (!drawingUpdates || drawingUpdates.length === 0) {
      const rawBytes = await archive.getBytes(path);
      if (rawBytes) {
        entries.push({ path, content: rawBytes });
        untouchedEntriesCount += 1;
      }
      continue;
    }

    const drawingXml = await archive.getText(path);
    if (!drawingXml) continue;

    let shapeOrdinal = 0;
    const updatedXml = drawingXml.replace(
      /<xdr:sp\b[\s\S]*?<\/xdr:sp>/g,
      (spXml) => {
        if (!/<xdr:txBody\b[\s\S]*?<\/xdr:txBody>/.test(spXml)) {
          return spXml;
        }
        shapeOrdinal += 1;
        const cNvPrM = spXml.match(/<xdr:cNvPr\b([^>]*)\/?>/);
        const cNvAttrs = cNvPrM ? parseAttrMap(cNvPrM[1]) : {};
        const sid = String(cNvAttrs.id || shapeOrdinal);

        const match =
          drawingUpdates.find((u) => u.shapeId === sid && u.shapeOrdinal === shapeOrdinal) ||
          drawingUpdates.find((u) => u.shapeId === sid);
        if (!match) return spXml;

        injectedCount += 1;
        return spXml.replace(/<xdr:txBody\b[\s\S]*?<\/xdr:txBody>/, match.newTxBody);
      }
    );

    entries.push({ path, content: updatedXml });
  }

  return {
    entries,
    injectedCount,
    untouchedEntriesCount
  };
}

/**
 * Inject compiled trilingual TextBoxes directly into the original VBA `.xlsx` file and return a `.xlsx` Blob.
 */
export async function injectCompiledTextBoxesIntoVbaXlsx(
  originalInput,
  extractedBoxes = [],
  compiledMap = new Map(),
  libOrProject = null
) {
  const { entries, injectedCount, untouchedEntriesCount } = await buildInjectedVbaXlsxEntries(
    originalInput,
    extractedBoxes,
    compiledMap,
    libOrProject
  );
  const blob = await buildZipBlob(entries);
  return { blob, injectedCount, untouchedEntriesCount };
}
