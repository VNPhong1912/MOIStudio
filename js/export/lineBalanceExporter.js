/**
 * lineBalanceExporter.js
 * Tier-1 EMS IE Line Balance & Capacity Report Exporter (.xlsx, Zero-Dependency, Offline).
 *
 * Strictly adheres to corporate MOI typography & IE reporting standards:
 * - Uniform Times New Roman 11pt across all tables, KPIs, headers, footers, and native Excel Charts
 * - Zero Step / P.X.Y clutter — clean 1-row-per-Station executive structure
 * - Sheet 1 (`LineBalance`):
 *     * Executive Dashboard: Model/FG PN/Doc.No, Target Takt/UPH, Line Eff%, Allowance (PF&D) %, Indirect OP,
 *       HC-Weighted LOB%, Balance Loss%, Bottleneck C.T. & Station, Line UPH, Effective UPH, Direct UPPH
 *     * Native Color-Coded Excel Combo Chart (`xl/charts/chart1.xml`):
 *       Per-bar highlight (Red Bottleneck / Amber Over-Takt / Corporate Blue OK), X-axis `Station (OP)`,
 *       dashed emerald `Target Takt` line + solid red `Bottleneck` line — 100% live in Excel!
 *     * Crisp 13-Column Station Table (`A..M`, Zebra striping, Native Excel DataBar on `Load %`,
 *       4-state Conditional Formatting on `Action / Status`: BOTTLENECK / ADD OP / COMBINE? / BALANCED,
 *       `Req. OP = ROUNDUP(Std C.T./Takt, 0)`) linked live from `Time_Study` via `=INDEX(...,MATCH(...))`
 *     * Side-by-Side Management Summary: Process Group Breakdown (`=SUMIF` by Process) + Shift Capacity (`8h/10h/11h`),
 *       Theoretical Min OP, & Total UPPH (including Indirect OP)
 * - Sheet 2 (`Time_Study`):
 *     * Clean Stopwatch Time Study (1 row per Station, `MOI Base C.T.` + 5 editable blue `T1..T5` stopwatch columns
 *       -> `Obs. C.T. = IF(COUNT(T1:T5)>0, AVERAGE(T1:T5), Base)` -> `Std. C.T. = Obs × (1 + Allowance%)`)
 *     * Tool / Jig / Equipment Preparation Plan with `Total Qty Needed` dynamically linked to Station OP (`=OP`)!
 */

import { computeLineBalance } from '../core/lineBalance.js';
import { aggregateStationBomAndTools } from '../core/bomAggregator.js';
import { buildZipBlob } from './xlsxExporter.js';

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

function cellStr(ref, styleId, text = '') {
  if (text === '' || text === null || text === undefined) {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  return `<c r="${ref}" s="${styleId}" t="inlineStr"><is><t xml:space="preserve">${escXml(text)}</t></is></c>`;
}

function cellNum(ref, styleId, num) {
  if (num === '' || num === null || num === undefined || !Number.isFinite(Number(num))) {
    return `<c r="${ref}" s="${styleId}"/>`;
  }
  return `<c r="${ref}" s="${styleId}"><v>${Number(num)}</v></c>`;
}

function cellFormulaNum(ref, styleId, formula, cachedNum = 0) {
  const safeVal = Number.isFinite(Number(cachedNum)) ? Number(cachedNum) : 0;
  return `<c r="${ref}" s="${styleId}"><f>${escXml(formula)}</f><v>${safeVal}</v></c>`;
}

function cellFormulaStr(ref, styleId, formula, cachedStr = '') {
  return `<c r="${ref}" s="${styleId}" t="str"><f>${escXml(formula)}</f><v>${escXml(cachedStr)}</v></c>`;
}

function spanStyledEmpty(rowNo, cStart, cEnd, styleId) {
  let out = '';
  for (let c = cStart; c <= cEnd; c += 1) {
    out += `<c r="${colLetter(c)}${rowNo}" s="${styleId}"/>`;
  }
  return out;
}

function spanMergedStr(rowNo, cStart, cEnd, styleId, text, merges) {
  if (cEnd > cStart) merges.push(`<mergeCell ref="${colLetter(cStart)}${rowNo}:${colLetter(cEnd)}${rowNo}"/>`);
  return cellStr(`${colLetter(cStart)}${rowNo}`, styleId, text) + (cEnd > cStart ? spanStyledEmpty(rowNo, cStart + 1, cEnd, styleId) : '');
}

function spanMergedNum(rowNo, cStart, cEnd, styleId, num, merges) {
  if (cEnd > cStart) merges.push(`<mergeCell ref="${colLetter(cStart)}${rowNo}:${colLetter(cEnd)}${rowNo}"/>`);
  return cellNum(`${colLetter(cStart)}${rowNo}`, styleId, num) + (cEnd > cStart ? spanStyledEmpty(rowNo, cStart + 1, cEnd, styleId) : '');
}

function spanMergedFormulaNum(rowNo, cStart, cEnd, styleId, formula, cachedNum, merges) {
  if (cEnd > cStart) merges.push(`<mergeCell ref="${colLetter(cStart)}${rowNo}:${colLetter(cEnd)}${rowNo}"/>`);
  return (
    cellFormulaNum(`${colLetter(cStart)}${rowNo}`, styleId, formula, cachedNum) +
    (cEnd > cStart ? spanStyledEmpty(rowNo, cStart + 1, cEnd, styleId) : '')
  );
}

function spanMergedFormulaStr(rowNo, cStart, cEnd, styleId, formula, cachedStr, merges) {
  if (cEnd > cStart) merges.push(`<mergeCell ref="${colLetter(cStart)}${rowNo}:${colLetter(cEnd)}${rowNo}"/>`);
  return (
    cellFormulaStr(`${colLetter(cStart)}${rowNo}`, styleId, formula, cachedStr) +
    (cEnd > cStart ? spanStyledEmpty(rowNo, cStart + 1, cEnd, styleId) : '')
  );
}

// ---------------- OpenXML Stylesheet (Strict Times New Roman 11pt EMS Standard + 4-State DXFs) ----------------
function buildLineBalanceStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="0.00"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
    <numFmt numFmtId="166" formatCode="#,##0"/>
    <numFmt numFmtId="167" formatCode="+#,##0;-#,##0;0"/>
  </numFmts>
  <fonts count="11">
    <font><sz val="11"/><color rgb="FF0F172A"/><name val="Times New Roman"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
    <font><i/><sz val="11"/><color rgb="FFE0F2FE"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FF1E293B"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FF1D4ED8"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FFDC2626"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FF059669"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FFD97706"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FFBE123C"/><name val="Times New Roman"/></font>
    <font><sz val="11"/><color rgb="FF94A3B8"/><name val="Times New Roman"/></font>
  </fonts>
  <fills count="12">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF0F172A"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF1F5F9"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFEFF6FF"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFEF2F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFECFDF5"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFFBEB"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF1F2"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>
  </fills>
  <borders count="3">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
    <border>
      <left style="thin"><color rgb="FF94A3B8"/></left>
      <right style="thin"><color rgb="FF94A3B8"/></right>
      <top style="medium"><color rgb="FF1E3A5F"/></top>
      <bottom style="double"><color rgb="FF1E3A5F"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="36">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" indent="1"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" indent="1"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="4" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" indent="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="164" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="166" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="5" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="166" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="6" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="6" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="7" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="8" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="9" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="166" fontId="0" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="0" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="4" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="0" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="11" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="4" fillId="11" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="166" fontId="4" fillId="11" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="4" fillId="11" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="167" fontId="4" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="10" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
  </cellXfs>
  <dxfs count="4">
    <dxf>
      <font><b/><color rgb="FFB91C1C"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor rgb="FFFEE2E2"/></patternFill></fill>
    </dxf>
    <dxf>
      <font><b/><color rgb="FFB45309"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor rgb="FFFEF3C7"/></patternFill></fill>
    </dxf>
    <dxf>
      <font><b/><color rgb="FF0369A1"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFE0F2FE"/><bgColor rgb="FFE0F2FE"/></patternFill></fill>
    </dxf>
    <dxf>
      <font><b/><color rgb="FF047857"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor rgb="FFD1FAE5"/></patternFill></fill>
    </dxf>
  </dxfs>
</styleSheet>`;
}

const S = {
  DEFAULT: 0,
  BANNER_TITLE: 1,
  BANNER_SUB: 2,
  KPI_LBL: 3,
  META_VAL: 4,
  INPUT_DEC: 5,
  INPUT_INT: 6,
  INPUT_PCT: 7,
  KPI_DEC: 8,
  KPI_INT: 9,
  KPI_BN_DEC: 10,
  KPI_BN_TXT: 11,
  KPI_LOB_OK: 12,
  KPI_LOB_WARN: 13,
  KPI_LOSS_PCT: 14,
  TH: 15,
  TD_INT: 16,
  TD_STATION: 17,
  TD_LEFT: 18,
  TD_CTR: 19,
  TD_DEC: 20,
  TD_BOLD_DEC: 21,
  TD_PCT: 22,
  Z_INT: 23,
  Z_STATION: 24,
  Z_LEFT: 25,
  Z_CTR: 26,
  Z_DEC: 27,
  Z_BOLD_DEC: 28,
  Z_PCT: 29,
  TOT_LBL: 30,
  TOT_DEC: 31,
  TOT_INT: 32,
  TOT_PCT: 33,
  CAP_GAP: 34,
  HELPER_REF: 35
};

/**
 * Native Color-Coded OpenXML Combo Chart (`xl/charts/chart1.xml`) strictly in Times New Roman 11pt:
 * - Clustered Column (`barChart`) with per-bar `<c:dPt>` highlighting:
 *     * Red (#DC2626) for Bottleneck station
 *     * Amber (#F59E0B) for Over-Takt stations
 *     * Corporate Blue (#1D4ED8) for Balanced stations
 * - X-axis categories include OP count (`IN1 (1 OP)`, `DIP1 (2 OP)`)
 * - Line overlay (`lineChart`): Dashed emerald `Target Takt` + Solid red `Bottleneck`
 */
function buildLineBalanceChartXml(stationRows, tStart, tEnd, taktSec, bottleneckSec) {
  const safeRows =
    stationRows.length > 0
      ? stationRows
      : [{ chartLabel: '-', ctPerHcSec: 0, isBottleneck: false, exceedsTakt: false }];
  const ptCount = safeRows.length;

  const strCachePts = safeRows
    .map((r, idx) => `<c:pt idx="${idx}"><c:v>${escXml(r.chartLabel)}</c:v></c:pt>`)
    .join('');
  const ctCachePts = safeRows
    .map((r, idx) => `<c:pt idx="${idx}"><c:v>${Number(r.ctPerHcSec || 0)}</c:v></c:pt>`)
    .join('');
  const taktCachePts = safeRows
    .map((_, idx) => `<c:pt idx="${idx}"><c:v>${Number(taktSec || 0)}</c:v></c:pt>`)
    .join('');
  const bnCachePts = safeRows
    .map((_, idx) => `<c:pt idx="${idx}"><c:v>${Number(bottleneckSec || 0)}</c:v></c:pt>`)
    .join('');

  // Per-bar color overrides (<c:dPt> strictly after <c:invertIfNegative> and before <c:dLbls>)
  const dPtsXml = safeRows
    .map((r, idx) => {
      if (r.isBottleneck) {
        return `<c:dPt><c:idx val="${idx}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="DC2626"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="991B1B"/></a:solidFill></a:ln></c:spPr></c:dPt>`;
      }
      if (r.exceedsTakt) {
        return `<c:dPt><c:idx val="${idx}"/><c:bubble3D val="0"/><c:spPr><a:solidFill><a:srgbClr val="F59E0B"/></a:solidFill><a:ln w="6350"><a:solidFill><a:srgbClr val="B45309"/></a:solidFill></a:ln></c:spPr></c:dPt>`;
      }
      return '';
    })
    .join('');

  const catRange = `LineBalance!$N$${tStart}:$N$${tEnd}`;
  const ctRange = `LineBalance!$H$${tStart}:$H$${tEnd}`;
  const taktRange = `LineBalance!$O$${tStart}:$O$${tEnd}`;
  const bnRange = `LineBalance!$P$${tStart}:$P$${tEnd}`;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"
              xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
              xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <c:date1904 val="0"/>
  <c:lang val="en-US"/>
  <c:roundedCorners val="0"/>
  <c:chart>
    <c:title>
      <c:tx>
        <c:rich>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p>
            <a:pPr><a:defRPr sz="1100" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:defRPr></a:pPr>
            <a:r>
              <a:rPr lang="en-US" sz="1100" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:rPr>
              <a:t>LINE BALANCE CHART — EFFECTIVE C.T. vs TARGET TAKT &amp; BOTTLENECK (Sec)</a:t>
            </a:r>
          </a:p>
        </c:rich>
      </c:tx>
      <c:overlay val="0"/>
    </c:title>
    <c:autoTitleDeleted val="0"/>
    <c:plotArea>
      <c:layout/>
      <c:barChart>
        <c:barDir val="col"/>
        <c:grouping val="clustered"/>
        <c:varyColors val="0"/>
        <c:ser>
          <c:idx val="0"/>
          <c:order val="0"/>
          <c:tx><c:v>Eff. C.T. (s)</c:v></c:tx>
          <c:spPr>
            <a:solidFill><a:srgbClr val="1D4ED8"/></a:solidFill>
            <a:ln w="6350"><a:solidFill><a:srgbClr val="1E3A8A"/></a:solidFill></a:ln>
          </c:spPr>
          <c:invertIfNegative val="0"/>
          ${dPtsXml}
          <c:dLbls>
            <c:numFmt formatCode="0.0" sourceLinked="0"/>
            <c:txPr>
              <a:bodyPr/>
              <a:lstStyle/>
              <a:p><a:pPr><a:defRPr sz="1100" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
            </c:txPr>
            <c:dLblPos val="outEnd"/>
            <c:showLegendKey val="0"/>
            <c:showVal val="1"/>
            <c:showCatName val="0"/>
            <c:showSerName val="0"/>
            <c:showPercent val="0"/>
            <c:showBubbleSize val="0"/>
          </c:dLbls>
          <c:cat>
            <c:strRef>
              <c:f>${catRange}</c:f>
              <c:strCache><c:ptCount val="${ptCount}"/>${strCachePts}</c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f>${ctRange}</c:f>
              <c:numCache><c:formatCode>0.00</c:formatCode><c:ptCount val="${ptCount}"/>${ctCachePts}</c:numCache>
            </c:numRef>
          </c:val>
        </c:ser>
        <c:gapWidth val="72"/>
        <c:axId val="1001"/>
        <c:axId val="1002"/>
      </c:barChart>
      <c:lineChart>
        <c:grouping val="standard"/>
        <c:varyColors val="0"/>
        <c:ser>
          <c:idx val="1"/>
          <c:order val="1"/>
          <c:tx><c:v>Target Takt (s)</c:v></c:tx>
          <c:spPr>
            <a:ln w="25400" cap="flat"><a:solidFill><a:srgbClr val="059669"/></a:solidFill><a:prstDash val="dash"/></a:ln>
          </c:spPr>
          <c:marker><c:symbol val="none"/></c:marker>
          <c:cat>
            <c:strRef>
              <c:f>${catRange}</c:f>
              <c:strCache><c:ptCount val="${ptCount}"/>${strCachePts}</c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f>${taktRange}</c:f>
              <c:numCache><c:formatCode>0.00</c:formatCode><c:ptCount val="${ptCount}"/>${taktCachePts}</c:numCache>
            </c:numRef>
          </c:val>
          <c:smooth val="0"/>
        </c:ser>
        <c:ser>
          <c:idx val="2"/>
          <c:order val="2"/>
          <c:tx><c:v>Bottleneck (s)</c:v></c:tx>
          <c:spPr>
            <a:ln w="28575" cap="flat"><a:solidFill><a:srgbClr val="DC2626"/></a:solidFill><a:prstDash val="solid"/></a:ln>
          </c:spPr>
          <c:marker><c:symbol val="none"/></c:marker>
          <c:cat>
            <c:strRef>
              <c:f>${catRange}</c:f>
              <c:strCache><c:ptCount val="${ptCount}"/>${strCachePts}</c:strCache>
            </c:strRef>
          </c:cat>
          <c:val>
            <c:numRef>
              <c:f>${bnRange}</c:f>
              <c:numCache><c:formatCode>0.00</c:formatCode><c:ptCount val="${ptCount}"/>${bnCachePts}</c:numCache>
            </c:numRef>
          </c:val>
          <c:smooth val="0"/>
        </c:ser>
        <c:axId val="1001"/>
        <c:axId val="1002"/>
      </c:lineChart>
      <c:catAx>
        <c:axId val="1001"/>
        <c:scaling><c:orientation val="minMax"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="b"/>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="64748B"/></a:solidFill></a:ln></c:spPr>
        <c:txPr>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p><a:pPr><a:defRPr sz="1100" b="1"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
        </c:txPr>
        <c:crossAx val="1002"/>
        <c:crosses val="autoZero"/>
        <c:auto val="1"/>
        <c:lblAlgn val="ctr"/>
        <c:lblOffset val="100"/>
      </c:catAx>
      <c:valAx>
        <c:axId val="1002"/>
        <c:scaling><c:orientation val="minMax"/><c:min val="0"/></c:scaling>
        <c:delete val="0"/>
        <c:axPos val="l"/>
        <c:majorGridlines>
          <c:spPr><a:ln w="6350"><a:solidFill><a:srgbClr val="E2E8F0"/></a:solidFill></a:ln></c:spPr>
        </c:majorGridlines>
        <c:numFmt formatCode="0.0" sourceLinked="0"/>
        <c:majorTickMark val="none"/>
        <c:minorTickMark val="none"/>
        <c:tickLblPos val="nextTo"/>
        <c:spPr><a:ln><a:noFill/></a:ln></c:spPr>
        <c:txPr>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p><a:pPr><a:defRPr sz="1100"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
        </c:txPr>
        <c:crossAx val="1001"/>
        <c:crosses val="autoZero"/>
        <c:crossBetween val="between"/>
      </c:valAx>
    </c:plotArea>
    <c:legend>
      <c:legendPos val="t"/>
      <c:overlay val="0"/>
      <c:txPr>
        <a:bodyPr/>
        <a:lstStyle/>
        <a:p><a:pPr><a:defRPr sz="1100" b="1"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill><a:latin typeface="Times New Roman"/><a:ea typeface="Times New Roman"/><a:cs typeface="Times New Roman"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
      </c:txPr>
    </c:legend>
    <c:plotVisOnly val="0"/>
    <c:dispBlanksAs val="gap"/>
  </c:chart>
  <c:spPr>
    <a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill>
    <a:ln w="9525"><a:solidFill><a:srgbClr val="CBD5E1"/></a:solidFill></a:ln>
  </c:spPr>
</c:chartSpace>`;
}

function buildChartDrawingXml() {
  // Anchor cleanly inside A10:M26 (0-based cols 0..12, rows 9..25)
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing"
          xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"
          xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <xdr:twoCellAnchor>
    <xdr:from>
      <xdr:col>0</xdr:col><xdr:colOff>19050</xdr:colOff>
      <xdr:row>9</xdr:row><xdr:rowOff>19050</xdr:rowOff>
    </xdr:from>
    <xdr:to>
      <xdr:col>12</xdr:col><xdr:colOff>1100000</xdr:colOff>
      <xdr:row>25</xdr:row><xdr:rowOff>180000</xdr:rowOff>
    </xdr:to>
    <xdr:graphicFrame macro="">
      <xdr:nvGraphicFramePr>
        <xdr:cNvPr id="2" name="LineBalance_Chart"/>
        <xdr:cNvGraphicFramePr/>
      </xdr:nvGraphicFramePr>
      <xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm>
      <a:graphic>
        <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart">
          <c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart"
                   xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"
                   r:id="rId1"/>
        </a:graphicData>
      </a:graphic>
    </xdr:graphicFrame>
    <xdr:clientData/>
  </xdr:twoCellAnchor>
</xdr:wsDr>`;
}

/**
 * Build Sheet 2 (`Time_Study`):
 * - Block 1: Clean 1-row-per-Station Stopwatch Time Study (`T1..T5` -> `Obs. C.T.` -> `Std. C.T.`) — ZERO Step/P.X.Y clutter!
 * - Block 2: Tool / Jig / Equipment Preparation Plan dynamically multiplying `Qty Needed = Qty/OP × Station OP` from Sheet 1!
 */
function buildTimeStudySheetXml(project, lb, lbTStart, lbTEnd, allowancePct = 0) {
  const rowsXml = [];
  const merges = [];
  const m = project.meta || {};
  const rawStations = (project.stations || []).filter(
    (st) => st && st.kind !== 'MACHINE' && !st.machineAssetId
  );
  const enriched = lb.stations || [];

  rowsXml.push(
    `<row r="1" ht="26" customHeight="1">${spanMergedStr(
      1,
      1,
      13,
      S.BANNER_TITLE,
      `TIME STUDY (STOPWATCH T1–T5) & EQUIPMENT PLAN — ${m.modelName || 'MODEL'}`,
      merges
    )}</row>`
  );
  rowsXml.push(
    `<row r="2" ht="18" customHeight="1">${spanMergedStr(
      2,
      1,
      13,
      S.BANNER_SUB,
      'Nhập số đo thực tế T1–T5 (ô xanh) để tự động tính Obs. C.T., áp Allowance % và cập nhật ngược sang Sheet "LineBalance"',
      merges
    )}</row>`
  );
  rowsXml.push(`<row r="3" ht="7" customHeight="1"/>`);

  const headers = [
    'No.',
    'Station.No',
    'Station Description',
    'Process',
    'MOI Base\nC.T. (s)',
    'T1 (s)',
    'T2 (s)',
    'T3 (s)',
    'T4 (s)',
    'T5 (s)',
    'Obs. C.T.\n(s)',
    'Std. C.T.\n(s)',
    'Remark'
  ];
  rowsXml.push(
    `<row r="4" ht="30" customHeight="1">${headers.map((t, i) => cellStr(`${colLetter(i + 1)}4`, S.TH, t)).join('')}</row>`
  );

  const tsStart = 5;
  const stationItems =
    rawStations.length > 0
      ? rawStations.map((st, i) => {
          const stM = enriched[i];
          const desc = [st.stationTitle?.vi, st.stationTitle?.zh].filter(Boolean).join(' / ') || st.stationCode;
          return {
            stationCode: st.stationCode,
            desc,
            family: st.family || 'ASSY',
            baseCt: stM.effectiveCtSec,
            hc: stM.hc,
            remark: st.historyNote || ''
          };
        })
      : [{ stationCode: '-', desc: 'Chưa có công đoạn', family: '-', baseCt: 0, hc: 1, remark: '' }];

  const tsEnd = tsStart + stationItems.length - 1;

  stationItems.forEach((it, idx) => {
    const r = tsStart + idx;
    const zebra = idx % 2 === 1;
    const stdCt = Number((it.baseCt * (1 + allowancePct)).toFixed(2));
    const cells =
      cellNum(`A${r}`, zebra ? S.Z_INT : S.TD_INT, idx + 1) +
      cellStr(`B${r}`, zebra ? S.Z_STATION : S.TD_STATION, it.stationCode) +
      cellStr(`C${r}`, zebra ? S.Z_LEFT : S.TD_LEFT, it.desc) +
      cellStr(`D${r}`, zebra ? S.Z_CTR : S.TD_CTR, it.family) +
      cellNum(`E${r}`, zebra ? S.Z_DEC : S.TD_DEC, it.baseCt) +
      cellStr(`F${r}`, S.INPUT_DEC, '') +
      cellStr(`G${r}`, S.INPUT_DEC, '') +
      cellStr(`H${r}`, S.INPUT_DEC, '') +
      cellStr(`I${r}`, S.INPUT_DEC, '') +
      cellStr(`J${r}`, S.INPUT_DEC, '') +
      cellFormulaNum(`K${r}`, zebra ? S.Z_BOLD_DEC : S.TD_BOLD_DEC, `IF(COUNT(F${r}:J${r})>0,ROUND(AVERAGE(F${r}:J${r}),2),E${r})`, it.baseCt) +
      cellFormulaNum(`L${r}`, zebra ? S.Z_BOLD_DEC : S.TD_BOLD_DEC, `ROUND(K${r}*(1+LineBalance!$F$7),2)`, stdCt) +
      cellStr(`M${r}`, zebra ? S.Z_LEFT : S.TD_LEFT, it.remark);
    rowsXml.push(`<row r="${r}" ht="22" customHeight="1">${cells}</row>`);
  });

  const tsTot = tsEnd + 1;
  const sumBase = Number(stationItems.reduce((a, b) => a + b.baseCt, 0).toFixed(2));
  const sumStd = Number(stationItems.reduce((a, b) => a + b.baseCt * (1 + allowancePct), 0).toFixed(2));

  rowsXml.push(
    `<row r="${tsTot}" ht="24" customHeight="1">${
      spanMergedStr(tsTot, 1, 4, S.TOT_LBL, 'TOTAL LINE WORK CONTENT', merges) +
      cellFormulaNum(`E${tsTot}`, S.TOT_DEC, `SUM(E${tsStart}:E${tsEnd})`, sumBase) +
      spanMergedStr(tsTot, 6, 10, S.TOT_LBL, 'Auto Avg(T1:T5) when filled', merges) +
      cellFormulaNum(`K${tsTot}`, S.TOT_DEC, `SUM(K${tsStart}:K${tsEnd})`, sumBase) +
      cellFormulaNum(`L${tsTot}`, S.TOT_DEC, `SUM(L${tsStart}:L${tsEnd})`, sumStd) +
      cellStr(`M${tsTot}`, S.TOT_LBL, '')
    }</row>`
  );

  // Block 2: Tool / Jig / Equipment Preparation Plan (auto-scales Qty = Qty/OP * Station OP!)
  const eqRows = [];
  rawStations.forEach((st, idx) => {
    const bt = aggregateStationBomAndTools(st);
    const stHc = enriched[idx]?.hc || 1;
    for (const t of bt.tools) {
      eqRows.push({
        stationCode: st.stationCode,
        family: st.family || 'ASSY',
        toolName: t.toolName,
        toolSpec: t.toolSpec || '-',
        qtyPerOp: 1,
        op: stHc,
        note: t.toolNote || ''
      });
    }
  });

  let lastRow = tsTot;
  if (eqRows.length > 0) {
    const eqSpacer = tsTot + 1;
    const eqBanner = tsTot + 2;
    const eqHdr = tsTot + 3;
    const eqStart = tsTot + 4;
    const eqEnd = eqStart + eqRows.length - 1;
    const eqTot = eqEnd + 1;
    lastRow = eqTot;

    rowsXml.push(`<row r="${eqSpacer}" ht="10" customHeight="1"/>`);
    rowsXml.push(
      `<row r="${eqBanner}" ht="22" customHeight="1">${spanMergedStr(
        eqBanner,
        1,
        13,
        S.BANNER_SUB,
        'TOOL / JIG / EQUIPMENT PREPARATION PLAN (Tự động nhân số lượng theo OP từng trạm trên Sheet LineBalance)',
        merges
      )}</row>`
    );
    rowsXml.push(
      `<row r="${eqHdr}" ht="26" customHeight="1">${
        cellStr(`A${eqHdr}`, S.TH, 'No.') +
        cellStr(`B${eqHdr}`, S.TH, 'Station.No') +
        cellStr(`C${eqHdr}`, S.TH, 'Process') +
        spanMergedStr(eqHdr, 4, 6, S.TH, 'Tool / Jig / Equipment', merges) +
        spanMergedStr(eqHdr, 7, 8, S.TH, 'Specification', merges) +
        cellStr(`I${eqHdr}`, S.TH, 'Qty/OP') +
        cellStr(`J${eqHdr}`, S.TH, 'OP') +
        cellStr(`K${eqHdr}`, S.TH, 'Total Qty') +
        spanMergedStr(eqHdr, 12, 13, S.TH, 'Note', merges)
      }</row>`
    );

    eqRows.forEach((eq, idx) => {
      const r = eqStart + idx;
      const zebra = idx % 2 === 1;
      const opFormula = `IFERROR(INDEX(LineBalance!$G$${lbTStart}:$G$${lbTEnd},MATCH(B${r},LineBalance!$B$${lbTStart}:$B$${lbTEnd},0)),1)`;
      const cells =
        cellNum(`A${r}`, zebra ? S.Z_INT : S.TD_INT, idx + 1) +
        cellStr(`B${r}`, zebra ? S.Z_STATION : S.TD_STATION, eq.stationCode) +
        cellStr(`C${r}`, zebra ? S.Z_CTR : S.TD_CTR, eq.family) +
        spanMergedStr(r, 4, 6, zebra ? S.Z_LEFT : S.TD_LEFT, eq.toolName, merges) +
        spanMergedStr(r, 7, 8, zebra ? S.Z_LEFT : S.TD_LEFT, eq.toolSpec, merges) +
        cellNum(`I${r}`, S.INPUT_INT, eq.qtyPerOp) +
        cellFormulaNum(`J${r}`, zebra ? S.Z_INT : S.TD_INT, opFormula, eq.op) +
        cellFormulaNum(`K${r}`, zebra ? S.Z_INT : S.TD_INT, `I${r}*J${r}`, eq.qtyPerOp * eq.op) +
        spanMergedStr(r, 12, 13, zebra ? S.Z_LEFT : S.TD_LEFT, eq.note, merges);
      rowsXml.push(`<row r="${r}" ht="22" customHeight="1">${cells}</row>`);
    });

    const sumEqQty = eqRows.reduce((a, b) => a + b.qtyPerOp * b.op, 0);
    rowsXml.push(
      `<row r="${eqTot}" ht="24" customHeight="1">${
        spanMergedStr(eqTot, 1, 10, S.TOT_LBL, 'TOTAL EQUIPMENT UNITS REQUIRED', merges) +
        cellFormulaNum(`K${eqTot}`, S.TOT_INT, `SUM(K${eqStart}:K${eqEnd})`, sumEqQty) +
        spanMergedStr(eqTot, 12, 13, S.TOT_LBL, `${eqRows.length} items`, merges)
      }</row>`
    );
  }

  const colWidths = [6, 13, 28, 11, 12, 8.5, 8.5, 8.5, 8.5, 8.5, 12, 12, 20];
  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:M${lastRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  ${colsXml}
  <sheetData>${rowsXml.join('')}</sheetData>
  <mergeCells count="${merges.length}">${merges.join('')}</mergeCells>
  <printOptions horizontalCentered="1" verticalCentered="0"/>
  <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`,
    tsStart,
    tsEnd,
    lastRow
  };
}

/**
 * Build Sheet 1 (`LineBalance`) XML — Strict Times New Roman 11pt, 13 Clean Columns (`A..M`),
 * Native Color-Coded Combo Chart, DataBar on `Load %`, 4-State Action/Status Conditional Formatting,
 * Process Group Summary (`=SUMIF`), and Shift Capacity (`8h/10h/11h`) + Direct/Total UPPH.
 */
function buildLineBalanceSummarySheetXml(project, lb, tsStart, tsEnd, options = {}) {
  const rowsXml = [];
  const merges = [];
  const m = project.meta || {};
  const effPct = lb.lineEfficiency || 0.85;
  const allowancePct = Number.isFinite(Number(options.allowancePct)) ? Number(options.allowancePct) : 0;
  const indirectOp = Math.max(0, Number(options.indirectOp) || 0);

  const rawStations = (project.stations || []).filter(
    (st) => st && st.kind !== 'MACHINE' && !st.machineAssetId
  );
  const stationCount = Math.max(1, rawStations.length);
  const tStart = 29;
  const tEnd = tStart + stationCount - 1;
  const totR = tEnd + 1;

  // Row 1..2: Corporate Header Banner
  rowsXml.push(
    `<row r="1" ht="28" customHeight="1">${spanMergedStr(
      1,
      1,
      13,
      S.BANNER_TITLE,
      `LINE BALANCE & PRODUCTION CAPACITY REPORT — ${m.modelName || 'MODEL'}`,
      merges
    )}</row>`
  );
  rowsXml.push(
    `<row r="2" ht="19" customHeight="1">${spanMergedStr(
      2,
      1,
      13,
      S.BANNER_SUB,
      'Báo cáo Cân bằng Chuyền chuẩn EMS IE · Công thức liên kết sống 100% (Times New Roman 11pt · HC-Weighted LOB%)',
      merges
    )}</row>`
  );
  rowsXml.push(`<row r="3" ht="7" customHeight="1"/>`);

  // Rows 4..8: Executive 2-Card Dashboard (Left A4:F8 Inputs & Meta, Right H4:M8 Live KPIs)
  const lobStyle = lb.lobPercent >= 85 ? S.KPI_LOB_OK : S.KPI_LOB_WARN;
  const lobDecimal = Number((lb.lobPercent / 100).toFixed(4));
  const lossDecimal = Number((lb.balanceLossPercent / 100).toFixed(4));
  const totalOpAll = lb.totalHc + indirectOp;

  // Row 4
  rowsXml.push(
    `<row r="4" ht="21" customHeight="1">${
      spanMergedStr(4, 1, 2, S.KPI_LBL, 'Model', merges) +
      spanMergedStr(4, 3, 4, S.META_VAL, m.modelName || '-', merges) +
      cellStr('E4', S.KPI_LBL, 'Date') +
      cellStr('F4', S.META_VAL, m.updatedDate || '') +
      cellStr('G4', S.DEFAULT, '') +
      spanMergedStr(4, 8, 9, S.KPI_LBL, 'Total Stations', merges) +
      cellFormulaNum('J4', S.KPI_INT, `COUNTA(B${tStart}:B${tEnd})`, lb.stationCount) +
      spanMergedStr(4, 11, 12, S.KPI_LBL, 'Bottleneck C.T. (s)', merges) +
      cellFormulaNum('M4', S.KPI_BN_DEC, `IFERROR(MAX(H${tStart}:H${tEnd}),0)`, lb.bottleneckCtSec)
    }</row>`
  );

  // Row 5
  rowsXml.push(
    `<row r="5" ht="21" customHeight="1">${
      spanMergedStr(5, 1, 2, S.KPI_LBL, 'FG PN', merges) +
      spanMergedStr(5, 3, 4, S.META_VAL, m.fgPn || '-', merges) +
      cellStr('E5', S.KPI_LBL, 'Doc.No') +
      cellStr('F5', S.META_VAL, m.docNoPrefix || '-') +
      cellStr('G5', S.DEFAULT, '') +
      spanMergedStr(5, 8, 9, S.KPI_LBL, 'Direct OP (HC)', merges) +
      cellFormulaNum('J5', S.KPI_INT, `SUM(G${tStart}:G${tEnd})`, lb.totalHc) +
      spanMergedStr(5, 11, 12, S.KPI_LBL, 'Bottleneck Station', merges) +
      cellFormulaStr(
        'M5',
        S.KPI_BN_TXT,
        `IF(M4>0,IFERROR(INDEX(B${tStart}:B${tEnd},MATCH(M4,H${tStart}:H${tEnd},0)),"-"),"-")`,
        lb.bottleneckStationCode || '-'
      )
    }</row>`
  );

  // Row 6
  rowsXml.push(
    `<row r="6" ht="21" customHeight="1">${
      spanMergedStr(6, 1, 2, S.KPI_LBL, 'Target Takt (s)', merges) +
      spanMergedNum(6, 3, 4, S.INPUT_DEC, lb.taktTimeSec, merges) +
      cellStr('E6', S.KPI_LBL, 'Target UPH') +
      cellFormulaNum('F6', S.KPI_INT, 'IF(C6>0,INT(3600/C6),0)', lb.targetUph) +
      cellStr('G6', S.DEFAULT, '') +
      spanMergedStr(6, 8, 9, S.KPI_LBL, 'Total Std. C.T. (s)', merges) +
      cellFormulaNum('J6', S.KPI_DEC, `SUM(F${tStart}:F${tEnd})`, lb.totalWorkContentSec) +
      spanMergedStr(6, 11, 12, S.KPI_LBL, 'Line UPH (@100%)', merges) +
      cellFormulaNum('M6', S.KPI_INT, 'IF(M4>0,INT(3600/M4),0)', lb.lineUph)
    }</row>`
  );

  // Row 7
  rowsXml.push(
    `<row r="7" ht="21" customHeight="1">${
      spanMergedStr(7, 1, 2, S.KPI_LBL, 'Line Efficiency', merges) +
      spanMergedNum(7, 3, 4, S.INPUT_PCT, effPct, merges) +
      cellStr('E7', S.KPI_LBL, 'Allowance %') +
      cellNum('F7', S.INPUT_PCT, allowancePct) +
      cellStr('G7', S.DEFAULT, '') +
      spanMergedStr(7, 8, 9, S.KPI_LBL, 'LOB Rate (%)', merges) +
      cellFormulaNum('J7', lobStyle, 'IF(J5*M4>0,J6/(J5*M4),0)', lobDecimal) +
      spanMergedStr(7, 11, 12, S.KPI_LBL, 'Effective UPH', merges) +
      cellFormulaNum('M7', S.KPI_INT, 'ROUND(M6*C7,0)', lb.effectiveLineUph)
    }</row>`
  );

  // Row 8
  rowsXml.push(
    `<row r="8" ht="21" customHeight="1">${
      spanMergedStr(8, 1, 2, S.KPI_LBL, 'Indirect OP', merges) +
      spanMergedNum(8, 3, 4, S.INPUT_INT, indirectOp, merges) +
      cellStr('E8', S.KPI_LBL, 'Total OP') +
      cellFormulaNum('F8', S.KPI_INT, 'J5+C8', totalOpAll) +
      cellStr('G8', S.DEFAULT, '') +
      spanMergedStr(8, 8, 9, S.KPI_LBL, 'Balance Loss (%)', merges) +
      cellFormulaNum('J8', S.KPI_LOSS_PCT, 'IF(J7>0,1-J7,0)', lossDecimal) +
      spanMergedStr(8, 11, 12, S.KPI_LBL, 'Direct UPPH', merges) +
      cellFormulaNum('M8', S.KPI_DEC, 'IF(J5>0,M6/J5,0)', lb.upph)
    }</row>`
  );

  // Row 9: Spacer; Rows 10..26: Native Color-Coded Excel Combo Chart (`A10:M26`); Row 27: Spacer
  rowsXml.push(`<row r="9" ht="8" customHeight="1"/>`);
  for (let r = 10; r <= 26; r += 1) {
    rowsXml.push(`<row r="${r}" ht="16" customHeight="1"/>`);
  }
  rowsXml.push(`<row r="27" ht="8" customHeight="1"/>`);

  // Row 28: Clean 13-Column Station Table Header (ZERO Step/P.X.Y clutter!)
  const mainHeaders = [
    'No.',
    'Station.No',
    'Station Description',
    'Process',
    'Obs. C.T.\n(s)',
    'Std. C.T.\n(s)',
    'OP\n(HC)',
    'Eff. C.T.\n(s/OP)',
    'Station\nUPH',
    'Load %',
    'Loss Time\n(s)',
    'Req.\nOP',
    'Action / Status'
  ];
  const hdrCells =
    mainHeaders.map((t, i) => cellStr(`${colLetter(i + 1)}28`, S.TH, t)).join('') +
    cellStr('N28', S.HELPER_REF, 'Axis Label') +
    cellStr('O28', S.HELPER_REF, 'Takt Ref') +
    cellStr('P28', S.HELPER_REF, 'BN Ref');
  rowsXml.push(`<row r="28" ht="30" customHeight="1">${hdrCells}</row>`);

  const enrichedList = lb.stations || [];
  const stationRowsForChart = [];

  if (rawStations.length === 0) {
    const r = tStart;
    stationRowsForChart.push({ chartLabel: '- (1 OP)', ctPerHcSec: 0, isBottleneck: false, exceedsTakt: false });
    rowsXml.push(
      `<row r="${r}" ht="22" customHeight="1">${
        cellNum(`A${r}`, S.TD_INT, 1) +
        cellStr(`B${r}`, S.TD_STATION, '-') +
        cellStr(`C${r}`, S.TD_LEFT, 'Chưa có công đoạn') +
        cellStr(`D${r}`, S.TD_CTR, '-') +
        cellFormulaNum(`E${r}`, S.TD_DEC, `IFERROR(INDEX(Time_Study!$K$${tsStart}:$K$${tsEnd},MATCH(B${r},Time_Study!$B$${tsStart}:$B$${tsEnd},0)),0)`, 0) +
        cellFormulaNum(`F${r}`, S.TD_BOLD_DEC, `ROUND(E${r}*(1+$F$7),2)`, 0) +
        cellNum(`G${r}`, S.INPUT_INT, 1) +
        cellFormulaNum(`H${r}`, S.TD_BOLD_DEC, `IF(G${r}>0,F${r}/G${r},0)`, 0) +
        cellFormulaNum(`I${r}`, S.TD_INT, `IF(H${r}>0,INT(3600/H${r}),0)`, 0) +
        cellFormulaNum(`J${r}`, S.TD_PCT, `IF($M$4>0,H${r}/$M$4,0)`, 0) +
        cellFormulaNum(`K${r}`, S.TD_DEC, `IF(H${r}>0,($M$4-H${r})*G${r},0)`, 0) +
        cellFormulaNum(`L${r}`, S.TD_INT, `IF($C$6>0,ROUNDUP(F${r}/$C$6,0),0)`, 0) +
        cellFormulaStr(`M${r}`, S.TD_CTR, `IF(H${r}=0,"-",IF(ABS(H${r}-$M$4)<0.001,"BOTTLENECK",IF(H${r}>$C$6,"ADD OP / KAIZEN",IF(J${r}<0.65,"COMBINE?","BALANCED"))))`, '-') +
        cellFormulaStr(`N${r}`, S.HELPER_REF, `B${r}&" ("&G${r}&" OP)"`, '- (1 OP)') +
        cellFormulaNum(`O${r}`, S.HELPER_REF, '$C$6', lb.taktTimeSec) +
        cellFormulaNum(`P${r}`, S.HELPER_REF, '$M$4', lb.bottleneckCtSec)
      }</row>`
    );
  } else {
    rawStations.forEach((station, idx) => {
      const r = tStart + idx;
      const zebra = idx % 2 === 1;
      const stM = enrichedList[idx];
      const desc = [station.stationTitle?.vi, station.stationTitle?.zh].filter(Boolean).join(' / ') || station.stationCode;
      const stdCt = Number((stM.effectiveCtSec * (1 + allowancePct)).toFixed(2));
      const reqOp = lb.taktTimeSec > 0 && stdCt > 0 ? Math.ceil(stdCt / lb.taktTimeSec) : 0;
      const loadRatio = lb.bottleneckCtSec > 0 ? stM.ctPerHcSec / lb.bottleneckCtSec : 0;
      const actionStatus =
        stM.ctPerHcSec <= 0
          ? '-'
          : stM.isBottleneck
          ? 'BOTTLENECK'
          : stM.exceedsTakt
          ? 'ADD OP / KAIZEN'
          : loadRatio < 0.65
          ? 'COMBINE?'
          : 'BALANCED';
      const chartLbl = `${station.stationCode} (${stM.hc} OP)`;

      stationRowsForChart.push({
        chartLabel: chartLbl,
        ctPerHcSec: stM.ctPerHcSec,
        isBottleneck: stM.isBottleneck,
        exceedsTakt: stM.exceedsTakt
      });

      const cells =
        cellNum(`A${r}`, zebra ? S.Z_INT : S.TD_INT, idx + 1) +
        cellStr(`B${r}`, zebra ? S.Z_STATION : S.TD_STATION, station.stationCode) +
        cellStr(`C${r}`, zebra ? S.Z_LEFT : S.TD_LEFT, desc) +
        cellStr(`D${r}`, zebra ? S.Z_CTR : S.TD_CTR, station.family || 'ASSY') +
        cellFormulaNum(
          `E${r}`,
          zebra ? S.Z_DEC : S.TD_DEC,
          `IFERROR(INDEX(Time_Study!$K$${tsStart}:$K$${tsEnd},MATCH(B${r},Time_Study!$B$${tsStart}:$B$${tsEnd},0)),0)`,
          stM.effectiveCtSec
        ) +
        cellFormulaNum(`F${r}`, zebra ? S.Z_BOLD_DEC : S.TD_BOLD_DEC, `ROUND(E${r}*(1+$F$7),2)`, stdCt) +
        cellNum(`G${r}`, S.INPUT_INT, stM.hc) +
        cellFormulaNum(`H${r}`, zebra ? S.Z_BOLD_DEC : S.TD_BOLD_DEC, `IF(G${r}>0,F${r}/G${r},0)`, stM.ctPerHcSec) +
        cellFormulaNum(`I${r}`, zebra ? S.Z_INT : S.TD_INT, `IF(H${r}>0,INT(3600/H${r}),0)`, stM.stationUph) +
        cellFormulaNum(`J${r}`, zebra ? S.Z_PCT : S.TD_PCT, `IF($M$4>0,H${r}/$M$4,0)`, Number(loadRatio.toFixed(4))) +
        cellFormulaNum(`K${r}`, zebra ? S.Z_DEC : S.TD_DEC, `IF(H${r}>0,($M$4-H${r})*G${r},0)`, stM.lossTimeSec) +
        cellFormulaNum(`L${r}`, zebra ? S.Z_INT : S.TD_INT, `IF($C$6>0,ROUNDUP(F${r}/$C$6,0),0)`, reqOp) +
        cellFormulaStr(
          `M${r}`,
          zebra ? S.Z_CTR : S.TD_CTR,
          `IF(H${r}=0,"-",IF(ABS(H${r}-$M$4)<0.001,"BOTTLENECK",IF(H${r}>$C$6,"ADD OP / KAIZEN",IF(J${r}<0.65,"COMBINE?","BALANCED"))))`,
          actionStatus
        ) +
        cellFormulaStr(`N${r}`, S.HELPER_REF, `B${r}&" ("&G${r}&" OP)"`, chartLbl) +
        cellFormulaNum(`O${r}`, S.HELPER_REF, '$C$6', lb.taktTimeSec) +
        cellFormulaNum(`P${r}`, S.HELPER_REF, '$M$4', lb.bottleneckCtSec);

      rowsXml.push(`<row r="${r}" ht="23" customHeight="1">${cells}</row>`);
    });
  }

  // Total / Line Summary Row
  const sumReqOp = enrichedList.reduce(
    (acc, s) => acc + (lb.taktTimeSec > 0 && s.effectiveCtSec > 0 ? Math.ceil((s.effectiveCtSec * (1 + allowancePct)) / lb.taktTimeSec) : 0),
    0
  );
  rowsXml.push(
    `<row r="${totR}" ht="25" customHeight="1">${
      spanMergedStr(totR, 1, 4, S.TOT_LBL, 'TOTAL / LINE SUMMARY', merges) +
      cellFormulaNum(`E${totR}`, S.TOT_DEC, `SUM(E${tStart}:E${tEnd})`, lb.totalWorkContentSec) +
      cellFormulaNum(`F${totR}`, S.TOT_DEC, `SUM(F${tStart}:F${tEnd})`, Number((lb.totalWorkContentSec * (1 + allowancePct)).toFixed(2))) +
      cellFormulaNum(`G${totR}`, S.TOT_INT, `SUM(G${tStart}:G${tEnd})`, lb.totalHc) +
      cellFormulaNum(`H${totR}`, S.TOT_DEC, `IFERROR(MAX(H${tStart}:H${tEnd}),0)`, lb.bottleneckCtSec) +
      cellFormulaNum(`I${totR}`, S.TOT_INT, `IF(H${totR}>0,INT(3600/H${totR}),0)`, lb.lineUph) +
      cellFormulaNum(`J${totR}`, S.TOT_PCT, `IF(G${totR}*H${totR}>0,F${totR}/(G${totR}*H${totR}),0)`, lobDecimal) +
      cellFormulaNum(`K${totR}`, S.TOT_DEC, `SUM(K${tStart}:K${tEnd})`, lb.totalLossTimeSec) +
      cellFormulaNum(`L${totR}`, S.TOT_INT, `SUM(L${tStart}:L${tEnd})`, sumReqOp) +
      cellFormulaNum(`M${totR}`, S.TOT_PCT, `IF(J${totR}>0,1-J${totR},0)`, lossDecimal)
    }</row>`
  );

  // Side-by-Side Management Summary Blocks (`totR + 2 ..`)
  // Left (`A..F`): Process Group Breakdown (`=COUNTIF`, `=SUMIF` by Process family)
  // Right (`H..M`): Shift Capacity (`8h / 10h / 11h`) & Manpower / Total UPPH Analysis
  const uniqueFamilies = [...new Set((rawStations || []).map((s) => s.family || 'ASSY'))];
  if (uniqueFamilies.length === 0) uniqueFamilies.push('ASSY');

  const rightRowsSpec = [
    { kind: 'SHIFT', label: 'Shift 8h (Hành chính)', hrs: 8, raw: lb.shiftOutputs.h8Raw, eff: lb.shiftOutputs.h8Eff, tgt: lb.targetUph * 8 },
    { kind: 'SHIFT', label: 'Shift 10h (Tăng ca 2h)', hrs: 10, raw: lb.shiftOutputs.h10Raw, eff: lb.shiftOutputs.h10Eff, tgt: lb.targetUph * 10 },
    { kind: 'SHIFT', label: 'Shift 11h (Ca tối đa)', hrs: 11, raw: lb.shiftOutputs.h11Raw, eff: lb.shiftOutputs.h11Eff, tgt: lb.targetUph * 11 },
    { kind: 'KPI', label: 'Theoretical Min OP (Lý thuyết)', formula: 'IF($C$6>0,ROUNDUP($J$6/$C$6,0),0)', cached: lb.theoreticalMinHc, style: S.KPI_INT },
    { kind: 'KPI', label: 'Total UPPH (Incl. Indirect OP)', formula: 'IF($F$8>0,$M$6/$F$8,0)', cached: totalOpAll > 0 ? Number((lb.lineUph / totalOpAll).toFixed(2)) : 0, style: S.KPI_DEC }
  ];

  const sumBlockSpacer = totR + 1;
  const sumBlockHdr = totR + 2;
  const sumBlockStart = totR + 3;
  const leftTotalIdx = uniqueFamilies.length; // Total row for Left Process table
  const blockBodyRows = Math.max(uniqueFamilies.length + 1, rightRowsSpec.length);
  const signSpacer = sumBlockStart + blockBodyRows;
  const signRow = signSpacer + 1;

  rowsXml.push(`<row r="${sumBlockSpacer}" ht="9" customHeight="1"/>`);
  rowsXml.push(
    `<row r="${sumBlockHdr}" ht="24" customHeight="1">${
      cellStr(`A${sumBlockHdr}`, S.TH, 'Process') +
      cellStr(`B${sumBlockHdr}`, S.TH, 'Stations') +
      cellStr(`C${sumBlockHdr}`, S.TH, 'Direct OP') +
      cellStr(`D${sumBlockHdr}`, S.TH, '% OP') +
      cellStr(`E${sumBlockHdr}`, S.TH, 'Std. C.T.') +
      cellStr(`F${sumBlockHdr}`, S.TH, 'Avg/OP') +
      cellStr(`G${sumBlockHdr}`, S.DEFAULT, '') +
      spanMergedStr(sumBlockHdr, 8, 9, S.TH, 'Shift Capacity / KPI', merges) +
      cellStr(`J${sumBlockHdr}`, S.TH, 'Hrs') +
      cellStr(`K${sumBlockHdr}`, S.TH, '@100%') +
      cellStr(`L${sumBlockHdr}`, S.TH, 'Eff. Out') +
      cellStr(`M${sumBlockHdr}`, S.TH, 'Gap / Val')
    }</row>`
  );

  const procEndRow = sumBlockStart + uniqueFamilies.length - 1;

  for (let i = 0; i < blockBodyRows; i += 1) {
    const r = sumBlockStart + i;
    let leftXml = '';
    if (i < uniqueFamilies.length) {
      const fam = uniqueFamilies[i];
      const famStations = enrichedList.filter((s) => (s.family || 'ASSY') === fam);
      const famCount = famStations.length;
      const famOp = famStations.reduce((a, b) => a + b.hc, 0);
      const famCt = Number(famStations.reduce((a, b) => a + b.effectiveCtSec * (1 + allowancePct), 0).toFixed(2));
      const famPct = lb.totalHc > 0 ? Number((famOp / lb.totalHc).toFixed(4)) : 0;
      const famAvg = famOp > 0 ? Number((famCt / famOp).toFixed(2)) : 0;
      const z = i % 2 === 1;
      leftXml =
        cellStr(`A${r}`, z ? S.Z_STATION : S.TD_STATION, fam) +
        cellFormulaNum(`B${r}`, z ? S.Z_INT : S.TD_INT, `COUNTIF($D$${tStart}:$D$${tEnd},A${r})`, famCount) +
        cellFormulaNum(`C${r}`, z ? S.Z_INT : S.TD_INT, `SUMIF($D$${tStart}:$D$${tEnd},A${r},$G$${tStart}:$G$${tEnd})`, famOp) +
        cellFormulaNum(`D${r}`, z ? S.Z_PCT : S.TD_PCT, `IF($J$5>0,C${r}/$J$5,0)`, famPct) +
        cellFormulaNum(`E${r}`, z ? S.Z_DEC : S.TD_DEC, `SUMIF($D$${tStart}:$D$${tEnd},A${r},$F$${tStart}:$F$${tEnd})`, famCt) +
        cellFormulaNum(`F${r}`, z ? S.Z_DEC : S.TD_DEC, `IF(C${r}>0,E${r}/C${r},0)`, famAvg);
    } else if (i === leftTotalIdx) {
      const avgAll = lb.totalHc > 0 ? Number((lb.totalWorkContentSec / lb.totalHc).toFixed(2)) : 0;
      leftXml =
        cellStr(`A${r}`, S.TOT_LBL, 'TOTAL') +
        cellFormulaNum(`B${r}`, S.TOT_INT, `SUM(B${sumBlockStart}:B${procEndRow})`, lb.stationCount) +
        cellFormulaNum(`C${r}`, S.TOT_INT, `SUM(C${sumBlockStart}:C${procEndRow})`, lb.totalHc) +
        cellFormulaNum(`D${r}`, S.TOT_PCT, `SUM(D${sumBlockStart}:D${procEndRow})`, lb.totalHc > 0 ? 1 : 0) +
        cellFormulaNum(`E${r}`, S.TOT_DEC, `SUM(E${sumBlockStart}:E${procEndRow})`, Number((lb.totalWorkContentSec * (1 + allowancePct)).toFixed(2))) +
        cellFormulaNum(`F${r}`, S.TOT_DEC, `IF(C${r}>0,E${r}/C${r},0)`, avgAll);
    } else {
      leftXml = spanStyledEmpty(r, 1, 6, S.DEFAULT);
    }

    let rightXml = '';
    if (i < rightRowsSpec.length) {
      const rr = rightRowsSpec[i];
      if (rr.kind === 'SHIFT') {
        const gap = rr.eff - rr.tgt;
        rightXml =
          spanMergedStr(r, 8, 9, S.KPI_LBL, rr.label, merges) +
          cellNum(`J${r}`, S.TD_INT, rr.hrs) +
          cellFormulaNum(`K${r}`, S.TD_INT, `$M$6*J${r}`, rr.raw) +
          cellFormulaNum(`L${r}`, S.KPI_INT, `ROUND($M$6*J${r}*$C$7,0)`, rr.eff) +
          cellFormulaNum(`M${r}`, S.CAP_GAP, `L${r}-($F$6*J${r})`, gap);
      } else {
        rightXml =
          spanMergedStr(r, 8, 11, S.KPI_LBL, rr.label, merges) +
          spanMergedFormulaNum(r, 12, 13, rr.style, rr.formula, rr.cached, merges);
      }
    } else {
      rightXml = spanStyledEmpty(r, 8, 13, S.DEFAULT);
    }

    rowsXml.push(`<row r="${r}" ht="22" customHeight="1">${leftXml}${cellStr(`G${r}`, S.DEFAULT, '')}${rightXml}</row>`);
  }

  // Sign-Off Row
  rowsXml.push(`<row r="${signSpacer}" ht="8" customHeight="1"/>`);
  rowsXml.push(
    `<row r="${signRow}" ht="24" customHeight="1">${
      spanMergedStr(signRow, 1, 4, S.KPI_LBL, `Prepared by (IE): ${m.preparedBy || ''}`, merges) +
      spanMergedStr(signRow, 5, 9, S.KPI_LBL, `Checked by (PE/ME): ${m.approvedBy1 || ''}`, merges) +
      spanMergedStr(signRow, 10, 13, S.KPI_LBL, `Approved by (Mgr): ${m.approvedBy2 || ''}`, merges)
    }</row>`
  );

  // 13 Crisp Printable Columns (`A..M`) calibrated for Times New Roman 11pt + 3 Chart Helper Columns (`N..P`) outside Print_Area
  const colWidths = [5.5, 13, 28, 10.5, 11.5, 11.5, 8, 11.5, 10.5, 11, 11, 8.5, 17.5, 14, 8, 8];
  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  const condFmtXml = `
  <conditionalFormatting sqref="J${tStart}:J${tEnd}">
    <cfRule type="dataBar" priority="1">
      <dataBar minLength="0" maxLength="100">
        <cfvo type="num" val="0"/>
        <cfvo type="num" val="1"/>
        <color rgb="FF93C5FD"/>
      </dataBar>
    </cfRule>
  </conditionalFormatting>
  <conditionalFormatting sqref="M${tStart}:M${tEnd}">
    <cfRule type="cellIs" dxfId="0" priority="2" operator="equal"><formula>&quot;BOTTLENECK&quot;</formula></cfRule>
    <cfRule type="cellIs" dxfId="1" priority="3" operator="equal"><formula>&quot;ADD OP / KAIZEN&quot;</formula></cfRule>
    <cfRule type="cellIs" dxfId="2" priority="4" operator="equal"><formula>&quot;COMBINE?&quot;</formula></cfRule>
    <cfRule type="cellIs" dxfId="3" priority="5" operator="equal"><formula>&quot;BALANCED&quot;</formula></cfRule>
  </conditionalFormatting>`;

  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:P${signRow}"/>
  <sheetViews><sheetView tabSelected="1" workbookViewId="0" showGridLines="1"/></sheetViews>
  ${colsXml}
  <sheetData>${rowsXml.join('')}</sheetData>
  <mergeCells count="${merges.length}">${merges.join('')}</mergeCells>
  ${condFmtXml}
  <printOptions horizontalCentered="1" verticalCentered="0"/>
  <pageMargins left="0.25" right="0.25" top="0.3" bottom="0.3" header="0.15" footer="0.15"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="1"/>
  <drawing r:id="rId1"/>
</worksheet>`,
    tStart,
    tEnd,
    signRow,
    stationRowsForChart
  };
}

/**
 * Assemble all OpenXML parts for the standalone 2-sheet Tier-1 EMS Line Balance `.xlsx` workbook.
 */
export function buildLineBalanceWorkbookEntries(project, options = {}) {
  const lb = computeLineBalance(project, options);
  const rawStations = (project.stations || []).filter(
    (st) => st && st.kind !== 'MACHINE' && !st.machineAssetId
  );
  const lbTStart = 29;
  const lbTEnd = lbTStart + Math.max(1, rawStations.length) - 1;
  const allowancePct = Number.isFinite(Number(options.allowancePct)) ? Number(options.allowancePct) : 0;

  const timeStudySheet = buildTimeStudySheetXml(project, lb, lbTStart, lbTEnd, allowancePct);
  const summarySheet = buildLineBalanceSummarySheetXml(project, lb, timeStudySheet.tsStart, timeStudySheet.tsEnd, options);
  const chartXml = buildLineBalanceChartXml(
    summarySheet.stationRowsForChart,
    summarySheet.tStart,
    summarySheet.tEnd,
    lb.taktTimeSec,
    lb.bottleneckCtSec
  );

  const zipEntries = [
    { path: 'xl/worksheets/sheet1.xml', content: summarySheet.xml },
    { path: 'xl/worksheets/sheet2.xml', content: timeStudySheet.xml },
    {
      path: 'xl/worksheets/_rels/sheet1.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/>
</Relationships>`
    },
    { path: 'xl/drawings/drawing1.xml', content: buildChartDrawingXml() },
    {
      path: 'xl/drawings/_rels/drawing1.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart1.xml"/>
</Relationships>`
    },
    { path: 'xl/charts/chart1.xml', content: chartXml },
    { path: 'xl/styles.xml', content: buildLineBalanceStylesXml() },
    {
      path: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="LineBalance" sheetId="1" r:id="rId1"/>
    <sheet name="Time_Study" sheetId="2" r:id="rId2"/>
  </sheets>
  <definedNames>
    <definedName name="_xlnm.Print_Area" localSheetId="0">'LineBalance'!$A$1:$M$${summarySheet.signRow}</definedName>
    <definedName name="_xlnm.Print_Area" localSheetId="1">'Time_Study'!$A$1:$M$${timeStudySheet.lastRow}</definedName>
    <definedName name="_xlnm.Print_Titles" localSheetId="1">'Time_Study'!$1:$4</definedName>
  </definedNames>
  <calcPr calcId="191029" fullCalcOnLoad="1"/>
</workbook>`
    },
    {
      path: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
    },
    {
      path: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
    },
    {
      path: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>
  <Override PartName="/xl/charts/chart1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawingml.chart+xml"/>
</Types>`
    }
  ];

  return { zipEntries, metrics: lb, summarySheet, timeStudySheet };
}

/**
 * Export standalone EMS Line Balance & Capacity `.xlsx` workbook and trigger browser download.
 */
export async function exportLineBalanceToXlsx(project, options = {}) {
  const { zipEntries, metrics } = buildLineBalanceWorkbookEntries(project, options);
  const blob = await buildZipBlob(zipEntries);
  const safeModel = String(project?.meta?.modelName || 'Model').replace(/[^a-zA-Z0-9_-]/g, '_');
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `LineBalance_${safeModel}_${stamp}.xlsx`;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { filename, metrics };
}
