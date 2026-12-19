/**
 * lineBalanceExporter.js
 * Standalone Zero-Dependency OpenXML (.xlsx) EMS Line Balance & Capacity Report Exporter.
 *
 * Generates an executive-grade 2-sheet Excel workbook with 100% live dynamic Excel formulas
 * + exact pre-calculated cached values (`fullCalcOnLoad="1"`):
 * - Sheet 1 (`LineBalance`):
 *     * Project & Production Targets block (Model, FG PN, Takt Time, Target UPH, Shift Hours, Efficiency %)
 *     * Live KPI Dashboard (Total Stations, Total OP, Total Work Content, HC-Weighted LOB%, Balance Loss%,
 *       Bottleneck C.T. & Station, Line UPH @100%, Effective UPH, UPPH)
 *     * Native OpenXML Excel Combo Chart (`xl/charts/chart1.xml`): Clustered Column bars (`Eff. C.T.`)
 *       + dashed green `Target Takt` line + solid red `Bottleneck` line — updates live when cells change!
 *     * 16-Column Station Balance Table linked live from `Step_Detail` via `=SUMIF()` & `=COUNTIF()`,
 *       with Conditional Formatting on Status (`BOTTLENECK` / `OVER TAKT` / `OK`)
 *     * Shift Capacity Breakdown (`8h` / `10h` / `11h`), Theoretical Min OP (`=ROUNDUP()`), & Sign-off bar
 * - Sheet 2 (`Step_Detail`):
 *     * Complete Step-by-Step Time Study breakdown (Station.No, Process, Step, Photos, VI/ZH Action Labels,
 *       Operation Summary, Qty, Calc C.T., editable Manual C.T., Effective C.T. `=IF(ISNUMBER(...))`, Tool, Remark)
 */

import {
  computeLineBalance,
  estimateSubMediaCtSec,
  computeStepCtSec
} from '../core/lineBalance.js';
import { aggregateStationBomAndTools } from '../core/bomAggregator.js';
import { compileStepContent, resolveEffectiveSubParams } from '../core/clauseCompiler.js';
import { findActionLabelById } from '../core/labelRegistry.js';
import { isOkNgRole, isEmptyActionLabel } from '../core/schema.js';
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

// ---------------- OpenXML Stylesheet (Executive EMS IE Corporate Theme + Conditional Format DXFs) ----------------
function buildLineBalanceStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <numFmts count="4">
    <numFmt numFmtId="164" formatCode="0.00"/>
    <numFmt numFmtId="165" formatCode="0.0%"/>
    <numFmt numFmtId="166" formatCode="#,##0"/>
    <numFmt numFmtId="167" formatCode="+#,##0;-#,##0;0"/>
  </numFmts>
  <fonts count="12">
    <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="14"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><i/><sz val="9.5"/><color rgb="FFE0F2FE"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
    <font><b/><sz val="9.5"/><color rgb="FF334155"/><name val="Calibri"/></font>
    <font><b/><sz val="10"/><color rgb="FF1D4ED8"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FF0F172A"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFDC2626"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FF059669"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFD97706"/><name val="Calibri"/></font>
    <font><b/><sz val="10.5"/><color rgb="FFBE123C"/><name val="Calibri"/></font>
    <font><sz val="8.5"/><color rgb="FF94A3B8"/><name val="Calibri"/></font>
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
  <cellXfs count="31">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" indent="1"/>
    </xf>
    <xf numFmtId="0" fontId="2" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" indent="1"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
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
    <xf numFmtId="164" fontId="6" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="166" fontId="6" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="7" fillId="6" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="7" fillId="6" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="8" fillId="7" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="9" fillId="8" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="10" fillId="9" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="166" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="6" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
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
    <xf numFmtId="164" fontId="6" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="11" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="6" fillId="11" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="166" fontId="6" fillId="11" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="165" fontId="6" fillId="11" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="167" fontId="6" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="right" vertical="center"/>
    </xf>
    <xf numFmtId="164" fontId="11" fillId="10" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center"/>
    </xf>
    <xf numFmtId="0" fontId="4" fillId="10" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="center" indent="1"/>
    </xf>
  </cellXfs>
  <dxfs count="3">
    <dxf>
      <font><b/><color rgb="FFB91C1C"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFFEE2E2"/><bgColor rgb="FFFEE2E2"/></patternFill></fill>
    </dxf>
    <dxf>
      <font><b/><color rgb="FFB45309"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFFEF3C7"/><bgColor rgb="FFFEF3C7"/></patternFill></fill>
    </dxf>
    <dxf>
      <font><b/><color rgb="FF047857"/></font>
      <fill><patternFill patternType="solid"><fgColor rgb="FFD1FAE5"/><bgColor rgb="FFD1FAE5"/></patternFill></fill>
    </dxf>
  </dxfs>
</styleSheet>`;
}

// Style index aliases matching cellXfs above
const S = {
  DEFAULT: 0,
  BANNER_TITLE: 1,
  BANNER_SUB: 2,
  SEC_HDR: 3,
  KPI_LBL: 4,
  META_VAL: 5,
  INPUT_DEC: 6,
  INPUT_INT: 7,
  INPUT_PCT: 8,
  KPI_DEC: 9,
  KPI_INT: 10,
  KPI_BN_DEC: 11,
  KPI_BN_TXT: 12,
  KPI_LOB_OK: 13,
  KPI_LOB_WARN: 14,
  KPI_LOSS_PCT: 15,
  TH: 16,
  TD_INT: 17,
  TD_STATION: 18,
  TD_LEFT: 19,
  TD_CTR: 20,
  TD_DEC: 21,
  TD_BOLD_DEC: 22,
  TD_PCT: 23,
  TOT_LBL: 24,
  TOT_DEC: 25,
  TOT_INT: 26,
  TOT_PCT: 27,
  CAP_GAP: 28,
  HELPER_REF: 29,
  SIGNOFF: 30
};

/**
 * Build Native OpenXML Combo Chart (`xl/charts/chart1.xml`):
 * - Clustered Column (`barChart`): Station `Eff. C.T. (s)` with numeric value labels above every bar
 * - Line overlay (`lineChart`): Dashed green `Target Takt (s)` + Solid red `Bottleneck (s)`
 * Strictly adheres to ECMA-376 CT_BarSer, CT_LineSer, CT_DLbls, CT_CatAx, CT_ValAx element sequence.
 */
function buildLineBalanceChartXml(stationRows, tStart, tEnd, taktSec, bottleneckSec) {
  const safeRows = stationRows.length > 0 ? stationRows : [{ stationCode: '-', ctPerHcSec: 0 }];
  const ptCount = safeRows.length;

  const strCachePts = safeRows
    .map((r, idx) => `<c:pt idx="${idx}"><c:v>${escXml(r.stationCode)}</c:v></c:pt>`)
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

  const catRange = `LineBalance!$B$${tStart}:$B$${tEnd}`;
  const ctRange = `LineBalance!$J$${tStart}:$J$${tEnd}`;
  const taktRange = `LineBalance!$Q$${tStart}:$Q$${tEnd}`;
  const bnRange = `LineBalance!$R$${tStart}:$R$${tEnd}`;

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
            <a:pPr><a:defRPr sz="1150" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr>
            <a:r>
              <a:rPr lang="en-US" sz="1150" b="1"><a:solidFill><a:srgbClr val="0F172A"/></a:solidFill><a:latin typeface="Calibri"/></a:rPr>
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
            <a:solidFill><a:srgbClr val="2563EB"/></a:solidFill>
            <a:ln w="6350"><a:solidFill><a:srgbClr val="1D4ED8"/></a:solidFill></a:ln>
          </c:spPr>
          <c:invertIfNegative val="0"/>
          <c:dLbls>
            <c:numFmt formatCode="0.0" sourceLinked="0"/>
            <c:txPr>
              <a:bodyPr/>
              <a:lstStyle/>
              <a:p><a:pPr><a:defRPr sz="900" b="1"><a:solidFill><a:srgbClr val="1E293B"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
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
        <c:gapWidth val="75"/>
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
            <a:ln w="25400" cap="flat"><a:solidFill><a:srgbClr val="10B981"/></a:solidFill><a:prstDash val="dash"/></a:ln>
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
        <c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="94A3B8"/></a:solidFill></a:ln></c:spPr>
        <c:txPr>
          <a:bodyPr/>
          <a:lstStyle/>
          <a:p><a:pPr><a:defRPr sz="950" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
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
          <a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="475569"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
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
        <a:p><a:pPr><a:defRPr sz="950" b="1"><a:solidFill><a:srgbClr val="334155"/></a:solidFill><a:latin typeface="Calibri"/></a:defRPr></a:pPr><a:endParaRPr lang="en-US"/></a:p>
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
  // Anchor chart across A10:P25 (0-based cols 0..15, rows 9..24)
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
      <xdr:col>15</xdr:col><xdr:colOff>1050000</xdr:colOff>
      <xdr:row>24</xdr:row><xdr:rowOff>180000</xdr:rowOff>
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
 * Collect flattened Step rows for Sheet 2 (`Step_Detail`).
 */
function buildStepDetailRowsData(project) {
  const rows = [];
  for (const station of project.stations || []) {
    for (const step of station.steps || []) {
      const mainSubs = (step.subItems || []).filter((s) => !isOkNgRole(s.role));
      const activeSubs = mainSubs.filter((s) => !isEmptyActionLabel(s));
      const primarySub = activeSubs[0] || mainSubs[0] || step.subItems?.[0] || null;

      const primaryLbl = primarySub && !isEmptyActionLabel(primarySub)
        ? findActionLabelById(primarySub.actionLabelId, project)
        : null;

      const calcCtSec = Number(
        (step.subItems || []).reduce((acc, s) => acc + estimateSubMediaCtSec(s, project), 0).toFixed(2)
      );
      const hasManual =
        step.ctManualSec !== null && step.ctManualSec !== undefined && step.ctManualSec !== '' && Number.isFinite(Number(step.ctManualSec));
      const manualCtSec = hasManual ? Number(Number(step.ctManualSec).toFixed(2)) : null;
      const effStepCtSec = computeStepCtSec(step, project);

      const totalQty = activeSubs.reduce((acc, s) => acc + Math.max(1, resolveEffectiveSubParams(s).qtyNumeric || 1), 0) || 1;
      const compiled = compileStepContent(step, project);
      const opDesc = compiled.instructionsByLang?.vi || compiled.instructionsByLang?.en || compiled.instructionsByLang?.zh || '-';

      const photoTags = (step.subItems || []).map((s) => s.badge).filter(Boolean).join(', ');
      const toolsSet = new Set();
      const remarkParts = [];
      for (const s of step.subItems || []) {
        const eff = resolveEffectiveSubParams(s);
        if (eff.toolName) toolsSet.add(eff.toolSpec ? `${eff.toolName} (${eff.toolSpec})` : eff.toolName);
        if (eff.location) remarkParts.push(`Pos: ${eff.location}`);
        if (eff.partCode) remarkParts.push(`PN: ${eff.partCode}`);
      }

      rows.push({
        stationCode: station.stationCode,
        family: station.family || 'ASSY',
        stepLabel: step.stepNo > 0 ? `STEP ${step.stepNo}` : 'OK/NG',
        photoTags: photoTags || '-',
        labelVi: primaryLbl?.shortName?.vi || (isOkNgRole(primarySub?.role) ? 'Mẫu OK/NG' : 'Trống'),
        labelZh: primaryLbl?.shortName?.zh || '-',
        opDesc,
        qty: totalQty,
        calcCtSec,
        manualCtSec,
        effStepCtSec,
        tools: [...toolsSet].join('; ') || '-',
        remark: [...new Set(remarkParts)].join(' | ') || ''
      });
    }
  }
  return rows;
}

/**
 * Build Sheet 2 (`Step_Detail`) XML.
 */
function buildStepDetailSheetXml(project, stepRows) {
  const rowsXml = [];
  const merges = [];
  const m = project.meta || {};

  // Row 1..2: Title Banner
  rowsXml.push(
    `<row r="1" ht="24" customHeight="1">${spanMergedStr(
      1,
      1,
      14,
      S.BANNER_TITLE,
      `STATION STEP TIME STUDY BREAKDOWN — ${m.modelName || 'MODEL'} (${m.fgPn || '-'})`,
      merges
    )}</row>`
  );
  rowsXml.push(
    `<row r="2" ht="17" customHeight="1">${spanMergedStr(
      2,
      1,
      14,
      S.BANNER_SUB,
      'Chi tiết thời gian từng Step — Liên kết ngược tự động sang Sheet "LineBalance" qua =SUMIF() · Sửa ô xanh (Manual C.T.) để chạy What-If',
      merges
    )}</row>`
  );
  rowsXml.push(`<row r="3" ht="7" customHeight="1"/>`);

  // Row 4: Table Header
  const headers = [
    'No.',
    'Station.No',
    'Process',
    'Step',
    'Photos',
    'Action Label (VI)',
    'Action Label (ZH)',
    'Operation Description',
    'Qty',
    'Calc C.T. (s)',
    'Manual C.T. (s)',
    'Effective C.T. (s)',
    'Tool / Equipment',
    'Remark'
  ];
  rowsXml.push(
    `<row r="4" ht="24" customHeight="1">${headers.map((t, i) => cellStr(`${colLetter(i + 1)}4`, S.TH, t)).join('')}</row>`
  );

  // Data Rows starting at Row 5 (always guarantee at least 1 valid row for SUMIF/COUNTIF ranges!)
  const effectiveRows =
    stepRows.length > 0
      ? stepRows
      : [
          {
            stationCode: '-',
            family: '-',
            stepLabel: '-',
            photoTags: '-',
            labelVi: 'Chưa có thao tác',
            labelZh: '-',
            opDesc: '-',
            qty: 0,
            calcCtSec: 0,
            manualCtSec: null,
            effStepCtSec: 0,
            tools: '-',
            remark: ''
          }
        ];

  const startRow = 5;
  const endRow = startRow + effectiveRows.length - 1;

  effectiveRows.forEach((item, idx) => {
    const r = startRow + idx;
    const manualCell = item.manualCtSec !== null ? cellNum(`K${r}`, S.INPUT_DEC, item.manualCtSec) : cellStr(`K${r}`, S.INPUT_DEC, '');
    const rowCells =
      cellNum(`A${r}`, S.TD_INT, idx + 1) +
      cellStr(`B${r}`, S.TD_STATION, item.stationCode) +
      cellStr(`C${r}`, S.TD_CTR, item.family) +
      cellStr(`D${r}`, S.TD_CTR, item.stepLabel) +
      cellStr(`E${r}`, S.TD_CTR, item.photoTags) +
      cellStr(`F${r}`, S.TD_LEFT, item.labelVi) +
      cellStr(`G${r}`, S.TD_LEFT, item.labelZh) +
      cellStr(`H${r}`, S.TD_LEFT, item.opDesc) +
      cellNum(`I${r}`, S.TD_INT, item.qty) +
      cellNum(`J${r}`, S.TD_DEC, item.calcCtSec) +
      manualCell +
      cellFormulaNum(`L${r}`, S.TD_BOLD_DEC, `IF(ISNUMBER(K${r}),K${r},J${r})`, item.effStepCtSec) +
      cellStr(`M${r}`, S.TD_LEFT, item.tools) +
      cellStr(`N${r}`, S.TD_LEFT, item.remark);
    rowsXml.push(`<row r="${r}" ht="20" customHeight="1">${rowCells}</row>`);
  });

  // Total Row
  const totR = endRow + 1;
  const sumCalc = Number(effectiveRows.reduce((a, b) => a + b.calcCtSec, 0).toFixed(2));
  const sumEff = Number(effectiveRows.reduce((a, b) => a + b.effStepCtSec, 0).toFixed(2));
  const sumQty = effectiveRows.reduce((a, b) => a + b.qty, 0);

  const totCells =
    spanMergedStr(totR, 1, 8, S.TOT_LBL, 'TOTAL STEP WORK CONTENT (TỔNG THỜI GIAN CÁC BƯỚC)', merges) +
    cellFormulaNum(`I${totR}`, S.TOT_INT, `SUM(I${startRow}:I${endRow})`, sumQty) +
    cellFormulaNum(`J${totR}`, S.TOT_DEC, `SUM(J${startRow}:J${endRow})`, sumCalc) +
    cellStr(`K${totR}`, S.TOT_LBL, '') +
    cellFormulaNum(`L${totR}`, S.TOT_DEC, `SUM(L${startRow}:L${endRow})`, sumEff) +
    spanMergedStr(totR, 13, 14, S.TOT_LBL, `${effectiveRows.length} steps`, merges);
  rowsXml.push(`<row r="${totR}" ht="22" customHeight="1">${totCells}</row>`);

  const colWidths = [5.5, 12.5, 10, 9.5, 12.5, 22, 18, 42, 6.5, 11.5, 12.5, 13.5, 22, 18];
  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:N${totR}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  ${colsXml}
  <sheetData>${rowsXml.join('')}</sheetData>
  <mergeCells count="${merges.length}">${merges.join('')}</mergeCells>
  <printOptions horizontalCentered="1" verticalCentered="0"/>
  <pageMargins left="0.3" right="0.3" top="0.4" bottom="0.4" header="0.2" footer="0.2"/>
  <pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/>
</worksheet>`,
    startRow,
    endRow,
    totalRow: totR
  };
}

/**
 * Build Sheet 1 (`LineBalance`) XML with KPI Dashboard, Native Chart Space, 16-Col Station Table,
 * Conditional Formatting, Shift Capacity Plan (`8h/10h/11h`), and Sign-off Footer.
 */
function buildLineBalanceSummarySheetXml(project, lb, stepRangeInfo, options = {}) {
  const rowsXml = [];
  const merges = [];
  const m = project.meta || {};
  const shiftHoursDefault = Number(options.shiftHours) > 0 ? Number(options.shiftHours) : 8;
  const effPct = lb.lineEfficiency || 0.85;

  const rawStations = project.stations || [];
  const stationCount = Math.max(1, rawStations.length);
  const tStart = 28;
  const tEnd = tStart + stationCount - 1;
  const totR = tEnd + 1;

  // Row 1..2: Executive Banner
  rowsXml.push(
    `<row r="1" ht="26" customHeight="1">${spanMergedStr(
      1,
      1,
      16,
      S.BANNER_TITLE,
      `LINE BALANCE & PRODUCTION CAPACITY REPORT — ${m.modelName || 'MODEL'}`,
      merges
    )}</row>`
  );
  rowsXml.push(
    `<row r="2" ht="17" customHeight="1">${spanMergedStr(
      2,
      1,
      16,
      S.BANNER_SUB,
      'Báo cáo Cân bằng Chuyền chuẩn EMS IE (HC-Weighted LOB%) · Liên kết công thức động 2 chiều với Sheet "Step_Detail" & Biểu đồ Excel gốc',
      merges
    )}</row>`
  );
  rowsXml.push(`<row r="3" ht="7" customHeight="1"/>`);

  // Rows 4..8: Executive 2-Card Dashboard (Left A4:F8 Project/Inputs, Right H4:P8 Live KPIs)
  const lobStyle = lb.lobPercent >= 85 ? S.KPI_LOB_OK : S.KPI_LOB_WARN;
  const lobDecimal = Number((lb.lobPercent / 100).toFixed(4));
  const lossDecimal = Number((lb.balanceLossPercent / 100).toFixed(4));

  // Row 4
  rowsXml.push(
    `<row r="4" ht="20" customHeight="1">${
      spanMergedStr(4, 1, 2, S.KPI_LBL, 'Model', merges) +
      spanMergedStr(4, 3, 4, S.META_VAL, m.modelName || '-', merges) +
      cellStr('E4', S.KPI_LBL, 'Date') +
      cellStr('F4', S.META_VAL, m.updatedDate || '') +
      cellStr('G4', S.DEFAULT, '') +
      spanMergedStr(4, 8, 9, S.KPI_LBL, 'Total Stations (Trạm)', merges) +
      spanMergedFormulaNum(4, 10, 11, S.KPI_INT, `COUNTA(B${tStart}:B${tEnd})`, lb.stationCount, merges) +
      spanMergedStr(4, 12, 13, S.KPI_LBL, 'Bottleneck C.T. (s)', merges) +
      spanMergedFormulaNum(4, 14, 16, S.KPI_BN_DEC, `IFERROR(MAX(J${tStart}:J${tEnd}),0)`, lb.bottleneckCtSec, merges)
    }</row>`
  );

  // Row 5
  rowsXml.push(
    `<row r="5" ht="20" customHeight="1">${
      spanMergedStr(5, 1, 2, S.KPI_LBL, 'FG PN', merges) +
      spanMergedStr(5, 3, 4, S.META_VAL, m.fgPn || '-', merges) +
      cellStr('E5', S.KPI_LBL, 'Doc.No') +
      cellStr('F5', S.META_VAL, m.docNoPrefix || '-') +
      cellStr('G5', S.DEFAULT, '') +
      spanMergedStr(5, 8, 9, S.KPI_LBL, 'Total Headcount (OP)', merges) +
      spanMergedFormulaNum(5, 10, 11, S.KPI_INT, `SUM(I${tStart}:I${tEnd})`, lb.totalHc, merges) +
      spanMergedStr(5, 12, 13, S.KPI_LBL, 'Bottleneck Station', merges) +
      spanMergedFormulaStr(
        5,
        14,
        16,
        S.KPI_BN_TXT,
        `IF(N4>0,IFERROR(INDEX(B${tStart}:B${tEnd},MATCH(N4,J${tStart}:J${tEnd},0)),"-"),"-")`,
        lb.bottleneckStationCode || '-',
        merges
      )
    }</row>`
  );

  // Row 6
  rowsXml.push(
    `<row r="6" ht="20" customHeight="1">${
      spanMergedStr(6, 1, 2, S.KPI_LBL, 'Target Takt Time (s)', merges) +
      spanMergedNum(6, 3, 4, S.INPUT_DEC, lb.taktTimeSec, merges) +
      cellStr('E6', S.KPI_LBL, 'Target UPH') +
      cellFormulaNum('F6', S.KPI_INT, 'IF(C6>0,INT(3600/C6),0)', lb.targetUph) +
      cellStr('G6', S.DEFAULT, '') +
      spanMergedStr(6, 8, 9, S.KPI_LBL, 'Total Work Content (s)', merges) +
      spanMergedFormulaNum(6, 10, 11, S.KPI_DEC, `SUM(H${tStart}:H${tEnd})`, lb.totalWorkContentSec, merges) +
      spanMergedStr(6, 12, 13, S.KPI_LBL, 'Line UPH (@100%)', merges) +
      spanMergedFormulaNum(6, 14, 16, S.KPI_INT, 'IF(N4>0,INT(3600/N4),0)', lb.lineUph, merges)
    }</row>`
  );

  // Row 7
  rowsXml.push(
    `<row r="7" ht="20" customHeight="1">${
      spanMergedStr(7, 1, 2, S.KPI_LBL, 'Work Hours / Shift', merges) +
      spanMergedNum(7, 3, 4, S.INPUT_INT, shiftHoursDefault, merges) +
      cellStr('E7', S.KPI_LBL, 'Line Eff. %') +
      cellNum('F7', S.INPUT_PCT, effPct) +
      cellStr('G7', S.DEFAULT, '') +
      spanMergedStr(7, 8, 9, S.KPI_LBL, 'LOB Rate (HC-Weighted)', merges) +
      spanMergedFormulaNum(7, 10, 11, lobStyle, 'IF(J5*N4>0,J6/(J5*N4),0)', lobDecimal, merges) +
      spanMergedStr(7, 12, 13, S.KPI_LBL, 'Effective UPH (@Eff%)', merges) +
      spanMergedFormulaNum(7, 14, 16, S.KPI_INT, 'ROUND(N6*F7,0)', lb.effectiveLineUph, merges)
    }</row>`
  );

  // Row 8
  const shiftDefaultOut = Math.round(lb.lineUph * shiftHoursDefault * effPct);
  rowsXml.push(
    `<row r="8" ht="20" customHeight="1">${
      spanMergedStr(8, 1, 2, S.KPI_LBL, 'Shift Output (Eff.)', merges) +
      spanMergedFormulaNum(8, 3, 4, S.KPI_INT, 'ROUND(N6*C7*F7,0)', shiftDefaultOut, merges) +
      cellStr('E8', S.KPI_LBL, '10h Output') +
      cellFormulaNum('F8', S.KPI_INT, 'ROUND(N6*10*F7,0)', lb.shiftOutputs.h10Eff) +
      cellStr('G8', S.DEFAULT, '') +
      spanMergedStr(8, 8, 9, S.KPI_LBL, 'Balance Loss Rate (%)', merges) +
      spanMergedFormulaNum(8, 10, 11, S.KPI_LOSS_PCT, 'IF(J7>0,1-J7,0)', lossDecimal, merges) +
      spanMergedStr(8, 12, 13, S.KPI_LBL, 'UPPH (Pcs / OP / Hr)', merges) +
      spanMergedFormulaNum(8, 14, 16, S.KPI_DEC, 'IF(J5>0,N6/J5,0)', lb.upph, merges)
    }</row>`
  );

  // Row 9: Spacer; Rows 10..25: Reserved for Native Excel Combo Chart (`A10:P25`); Row 26: Spacer
  rowsXml.push(`<row r="9" ht="8" customHeight="1"/>`);
  for (let r = 10; r <= 25; r += 1) {
    rowsXml.push(`<row r="${r}" ht="15.5" customHeight="1"/>`);
  }
  rowsXml.push(`<row r="26" ht="8" customHeight="1"/>`);

  // Row 27: Main Station Table Header (`A27:P27` + chart ref helpers `Q27:R27` outside Print_Area)
  const mainHeaders = [
    'No.',
    'Station.No',
    'Station Description',
    'Process',
    'Steps',
    'Step Sum\nC.T. (s)',
    'Manual Adj.\nC.T. (s)',
    'Total\nC.T. (s)',
    'OP\n(HC)',
    'Eff. C.T.\n(s/OP)',
    'Station\nUPH',
    'Load %',
    'Loss Time\n(s)',
    'Status',
    'Tool / Equipment',
    'Remark'
  ];
  const hdrCells =
    mainHeaders.map((t, idx) => cellStr(`${colLetter(idx + 1)}27`, S.TH, t)).join('') +
    cellStr('Q27', S.HELPER_REF, 'Takt Ref') +
    cellStr('R27', S.HELPER_REF, 'BN Ref');
  rowsXml.push(`<row r="27" ht="28" customHeight="1">${hdrCells}</row>`);

  // Rows 28..tEnd: Station Data Rows
  const stepStart = stepRangeInfo.startRow;
  const stepEnd = stepRangeInfo.endRow;
  const enrichedList = lb.stations || [];

  const stationRowsForChart = [];
  if (rawStations.length === 0) {
    const r = tStart;
    stationRowsForChart.push({ stationCode: '-', ctPerHcSec: 0 });
    rowsXml.push(
      `<row r="${r}" ht="20" customHeight="1">${
        cellNum(`A${r}`, S.TD_INT, 1) +
        cellStr(`B${r}`, S.TD_STATION, '-') +
        cellStr(`C${r}`, S.TD_LEFT, 'Chưa có công đoạn') +
        cellStr(`D${r}`, S.TD_CTR, '-') +
        cellFormulaNum(`E${r}`, S.TD_INT, `COUNTIF(Step_Detail!$B$${stepStart}:$B$${stepEnd},B${r})`, 0) +
        cellFormulaNum(`F${r}`, S.TD_DEC, `SUMIF(Step_Detail!$B$${stepStart}:$B$${stepEnd},B${r},Step_Detail!$L$${stepStart}:$L$${stepEnd})`, 0) +
        cellStr(`G${r}`, S.INPUT_DEC, '') +
        cellFormulaNum(`H${r}`, S.TD_BOLD_DEC, `IF(ISNUMBER(G${r}),G${r},F${r})`, 0) +
        cellNum(`I${r}`, S.INPUT_INT, 1) +
        cellFormulaNum(`J${r}`, S.TD_BOLD_DEC, `IF(I${r}>0,H${r}/I${r},0)`, 0) +
        cellFormulaNum(`K${r}`, S.TD_INT, `IF(J${r}>0,INT(3600/J${r}),0)`, 0) +
        cellFormulaNum(`L${r}`, S.TD_PCT, `IF($N$4>0,J${r}/$N$4,0)`, 0) +
        cellFormulaNum(`M${r}`, S.TD_DEC, `IF(J${r}>0,($N$4-J${r})*I${r},0)`, 0) +
        cellFormulaStr(`N${r}`, S.TD_CTR, `IF(J${r}=0,"-",IF(ABS(J${r}-$N$4)<0.001,"BOTTLENECK",IF(J${r}>$C$6,"OVER TAKT","OK")))`, '-') +
        cellStr(`O${r}`, S.TD_LEFT, '-') +
        cellStr(`P${r}`, S.TD_LEFT, '') +
        cellFormulaNum(`Q${r}`, S.HELPER_REF, '$C$6', lb.taktTimeSec) +
        cellFormulaNum(`R${r}`, S.HELPER_REF, '$N$4', lb.bottleneckCtSec)
      }</row>`
    );
  } else {
    rawStations.forEach((station, idx) => {
      const r = tStart + idx;
      const stM = enrichedList[idx];
      const bt = aggregateStationBomAndTools(station);
      const descParts = [station.stationTitle?.vi, station.stationTitle?.zh].filter(Boolean);
      const stDesc = descParts.join(' / ') || station.stationCode;
      const toolsStr =
        bt.tools.length > 0
          ? bt.tools.map((t) => (t.toolSpec ? `${t.toolName} (${t.toolSpec})` : t.toolName)).join('; ')
          : '-';
      const remarkParts = [];
      if (bt.bom.length > 0) remarkParts.push(`${bt.bom.length} BOM PN`);
      if (station.historyNote) remarkParts.push(station.historyNote);
      const remarkStr = remarkParts.join(' · ');

      const hasManualStCt =
        station.ctManualSec !== null &&
        station.ctManualSec !== undefined &&
        station.ctManualSec !== '' &&
        Number.isFinite(Number(station.ctManualSec));
      const manualCell = hasManualStCt
        ? cellNum(`G${r}`, S.INPUT_DEC, Number(Number(station.ctManualSec).toFixed(2)))
        : cellStr(`G${r}`, S.INPUT_DEC, '');

      const statusText =
        stM.ctPerHcSec <= 0
          ? '-'
          : stM.isBottleneck
          ? 'BOTTLENECK'
          : stM.exceedsTakt
          ? 'OVER TAKT'
          : 'OK';

      stationRowsForChart.push({ stationCode: station.stationCode, ctPerHcSec: stM.ctPerHcSec });

      const rowCells =
        cellNum(`A${r}`, S.TD_INT, idx + 1) +
        cellStr(`B${r}`, S.TD_STATION, station.stationCode) +
        cellStr(`C${r}`, S.TD_LEFT, stDesc) +
        cellStr(`D${r}`, S.TD_CTR, station.family || 'ASSY') +
        cellFormulaNum(`E${r}`, S.TD_INT, `COUNTIF(Step_Detail!$B$${stepStart}:$B$${stepEnd},B${r})`, stM.stepCount) +
        cellFormulaNum(
          `F${r}`,
          S.TD_DEC,
          `SUMIF(Step_Detail!$B$${stepStart}:$B$${stepEnd},B${r},Step_Detail!$L$${stepStart}:$L$${stepEnd})`,
          stM.ctCalculatedSec
        ) +
        manualCell +
        cellFormulaNum(`H${r}`, S.TD_BOLD_DEC, `IF(ISNUMBER(G${r}),G${r},F${r})`, stM.effectiveCtSec) +
        cellNum(`I${r}`, S.INPUT_INT, stM.hc) +
        cellFormulaNum(`J${r}`, S.TD_BOLD_DEC, `IF(I${r}>0,H${r}/I${r},0)`, stM.ctPerHcSec) +
        cellFormulaNum(`K${r}`, S.TD_INT, `IF(J${r}>0,INT(3600/J${r}),0)`, stM.stationUph) +
        cellFormulaNum(`L${r}`, S.TD_PCT, `IF($N$4>0,J${r}/$N$4,0)`, Number((stM.loadRatioPercent / 100).toFixed(4))) +
        cellFormulaNum(`M${r}`, S.TD_DEC, `IF(J${r}>0,($N$4-J${r})*I${r},0)`, stM.lossTimeSec) +
        cellFormulaStr(
          `N${r}`,
          S.TD_CTR,
          `IF(J${r}=0,"-",IF(ABS(J${r}-$N$4)<0.001,"BOTTLENECK",IF(J${r}>$C$6,"OVER TAKT","OK")))`,
          statusText
        ) +
        cellStr(`O${r}`, S.TD_LEFT, toolsStr) +
        cellStr(`P${r}`, S.TD_LEFT, remarkStr) +
        cellFormulaNum(`Q${r}`, S.HELPER_REF, '$C$6', lb.taktTimeSec) +
        cellFormulaNum(`R${r}`, S.HELPER_REF, '$N$4', lb.bottleneckCtSec);

      rowsXml.push(`<row r="${r}" ht="22" customHeight="1">${rowCells}</row>`);
    });
  }

  // Total / Line Summary Row
  const sumSteps = enrichedList.reduce((a, b) => a + b.stepCount, 0);
  const sumCalcCt = Number(enrichedList.reduce((a, b) => a + b.ctCalculatedSec, 0).toFixed(2));
  const totRowCells =
    spanMergedStr(totR, 1, 4, S.TOT_LBL, 'TOTAL / LINE SUMMARY (TỔNG HỢP CHUYỀN)', merges) +
    cellFormulaNum(`E${totR}`, S.TOT_INT, `SUM(E${tStart}:E${tEnd})`, sumSteps) +
    cellFormulaNum(`F${totR}`, S.TOT_DEC, `SUM(F${tStart}:F${tEnd})`, sumCalcCt) +
    cellStr(`G${totR}`, S.TOT_LBL, '') +
    cellFormulaNum(`H${totR}`, S.TOT_DEC, `SUM(H${tStart}:H${tEnd})`, lb.totalWorkContentSec) +
    cellFormulaNum(`I${totR}`, S.TOT_INT, `SUM(I${tStart}:I${tEnd})`, lb.totalHc) +
    cellFormulaNum(`J${totR}`, S.TOT_DEC, `IFERROR(MAX(J${tStart}:J${tEnd}),0)`, lb.bottleneckCtSec) +
    cellFormulaNum(`K${totR}`, S.TOT_INT, `IF(J${totR}>0,INT(3600/J${totR}),0)`, lb.lineUph) +
    cellFormulaNum(`L${totR}`, S.TOT_PCT, `IF(I${totR}*J${totR}>0,H${totR}/(I${totR}*J${totR}),0)`, lobDecimal) +
    cellFormulaNum(`M${totR}`, S.TOT_DEC, `SUM(M${tStart}:M${tEnd})`, lb.totalLossTimeSec) +
    cellFormulaNum(`N${totR}`, S.TOT_PCT, `IF(L${totR}>0,1-L${totR},0)`, lossDecimal) +
    spanMergedStr(totR, 15, 16, S.TOT_LBL, 'LOB% = SUM(Total C.T.) / (OP × Bottleneck)', merges);
  rowsXml.push(`<row r="${totR}" ht="23" customHeight="1">${totRowCells}</row>`);

  // Shift Capacity & Manpower Plan Block (`totR + 2 .. totR + 5`)
  const capSpacer = totR + 1;
  const capHdr = totR + 2;
  const cap8 = totR + 3;
  const cap10 = totR + 4;
  const cap11 = totR + 5;
  const signSpacer = totR + 6;
  const signRow = totR + 7;

  rowsXml.push(`<row r="${capSpacer}" ht="8" customHeight="1"/>`);
  rowsXml.push(
    `<row r="${capHdr}" ht="21" customHeight="1">${
      spanMergedStr(capHdr, 1, 2, S.TH, 'Shift Schedule', merges) +
      cellStr(`C${capHdr}`, S.TH, 'Hours') +
      spanMergedStr(capHdr, 4, 5, S.TH, 'Output @100% (Pcs)', merges) +
      spanMergedStr(capHdr, 6, 7, S.TH, 'Effective Output (@Eff%)', merges) +
      spanMergedStr(capHdr, 8, 9, S.TH, 'Target Shift Output', merges) +
      spanMergedStr(capHdr, 10, 11, S.TH, 'Gap vs Target', merges) +
      spanMergedStr(capHdr, 12, 16, S.TH, 'Manpower & Pitch Time Analysis', merges)
    }</row>`
  );

  const shifts = [
    {
      row: cap8,
      label: 'Shift 8h (Ca hành chính)',
      hrs: 8,
      rawOut: lb.shiftOutputs.h8Raw,
      effOut: lb.shiftOutputs.h8Eff,
      tgtOut: lb.targetUph * 8,
      rightLbl: 'Theoretical Min OP (Lý thuyết)',
      rightFormula: 'IF($C$6>0,ROUNDUP($J$6/$C$6,0),0)',
      rightCached: lb.theoreticalMinHc,
      rightStyle: S.KPI_INT
    },
    {
      row: cap10,
      label: 'Shift 10h (Tăng ca 2h)',
      hrs: 10,
      rawOut: lb.shiftOutputs.h10Raw,
      effOut: lb.shiftOutputs.h10Eff,
      tgtOut: lb.targetUph * 10,
      rightLbl: 'Actual OP vs Min OP (Chênh lệch)',
      rightFormula: `$J$5-N${cap8}`,
      rightCached: lb.totalHc - lb.theoreticalMinHc,
      rightStyle: S.CAP_GAP
    },
    {
      row: cap11,
      label: 'Shift 11h (Ca tối đa)',
      hrs: 11,
      rawOut: lb.shiftOutputs.h11Raw,
      effOut: lb.shiftOutputs.h11Eff,
      tgtOut: lb.targetUph * 11,
      rightLbl: 'Avg Work Content / OP (s)',
      rightFormula: 'IF($J$5>0,$J$6/$J$5,0)',
      rightCached: lb.totalHc > 0 ? Number((lb.totalWorkContentSec / lb.totalHc).toFixed(2)) : 0,
      rightStyle: S.KPI_DEC
    }
  ];

  for (const sh of shifts) {
    const r = sh.row;
    const gapVal = sh.effOut - sh.tgtOut;
    rowsXml.push(
      `<row r="${r}" ht="20" customHeight="1">${
        spanMergedStr(r, 1, 2, S.KPI_LBL, sh.label, merges) +
        cellNum(`C${r}`, S.TD_INT, sh.hrs) +
        spanMergedFormulaNum(r, 4, 5, S.TD_INT, `$N$6*C${r}`, sh.rawOut, merges) +
        spanMergedFormulaNum(r, 6, 7, S.KPI_INT, `ROUND($N$6*C${r}*$F$7,0)`, sh.effOut, merges) +
        spanMergedFormulaNum(r, 8, 9, S.TD_INT, `$F$6*C${r}`, sh.tgtOut, merges) +
        spanMergedFormulaNum(r, 10, 11, S.CAP_GAP, `F${r}-H${r}`, gapVal, merges) +
        spanMergedStr(r, 12, 13, S.KPI_LBL, sh.rightLbl, merges) +
        spanMergedFormulaNum(r, 14, 16, sh.rightStyle, sh.rightFormula, sh.rightCached, merges)
      }</row>`
    );
  }

  // Sign-Off Row
  rowsXml.push(`<row r="${signSpacer}" ht="8" customHeight="1"/>`);
  rowsXml.push(
    `<row r="${signRow}" ht="22" customHeight="1">${
      spanMergedStr(signRow, 1, 5, S.SIGNOFF, `Prepared by (IE): ${m.preparedBy || ''}`, merges) +
      spanMergedStr(signRow, 6, 10, S.SIGNOFF, `Checked by: ${m.approvedBy1 || ''}`, merges) +
      spanMergedStr(signRow, 11, 16, S.SIGNOFF, `Approved by: ${m.approvedBy2 || ''}`, merges)
    }</row>`
  );

  // Column widths (`A..P` printable 16 cols + `Q..R` chart ref helper cols outside Print_Area)
  const colWidths = [5, 11.5, 25, 9.5, 6.5, 10.5, 10.5, 10.5, 7, 10.5, 9, 8.5, 10, 13, 19, 17, 8, 8];
  const colsXml = `<cols>${colWidths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join('')}</cols>`;

  const condFmtXml = `
  <conditionalFormatting sqref="N${tStart}:N${tEnd}">
    <cfRule type="cellIs" dxfId="0" priority="1" operator="equal"><formula>&quot;BOTTLENECK&quot;</formula></cfRule>
    <cfRule type="cellIs" dxfId="1" priority="2" operator="equal"><formula>&quot;OVER TAKT&quot;</formula></cfRule>
    <cfRule type="cellIs" dxfId="2" priority="3" operator="equal"><formula>&quot;OK&quot;</formula></cfRule>
  </conditionalFormatting>`;

  return {
    xml: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>
  <dimension ref="A1:R${signRow}"/>
  <sheetViews><sheetView tabSelected="1" workbookViewId="0" showGridLines="1"/></sheetViews>
  ${colsXml}
  <sheetData>${rowsXml.join('')}</sheetData>
  <mergeCells count="${merges.length}">${merges.join('')}</mergeCells>
  ${condFmtXml}
  <printOptions horizontalCentered="1" verticalCentered="0"/>
  <pageMargins left="0.25" right="0.25" top="0.35" bottom="0.35" header="0.15" footer="0.15"/>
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
 * Assemble all OpenXML entries for a standalone 2-sheet Line Balance `.xlsx` workbook.
 */
export function buildLineBalanceWorkbookEntries(project, options = {}) {
  const lb = computeLineBalance(project, options);
  const stepRows = buildStepDetailRowsData(project);
  const stepSheet = buildStepDetailSheetXml(project, stepRows);
  const summarySheet = buildLineBalanceSummarySheetXml(project, lb, stepSheet, options);
  const chartXml = buildLineBalanceChartXml(
    summarySheet.stationRowsForChart,
    summarySheet.tStart,
    summarySheet.tEnd,
    lb.taktTimeSec,
    lb.bottleneckCtSec
  );

  const zipEntries = [
    { path: 'xl/worksheets/sheet1.xml', content: summarySheet.xml },
    { path: 'xl/worksheets/sheet2.xml', content: stepSheet.xml },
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
    <sheet name="Step_Detail" sheetId="2" r:id="rId2"/>
  </sheets>
  <definedNames>
    <definedName name="_xlnm.Print_Area" localSheetId="0">'LineBalance'!$A$1:$P$${summarySheet.signRow}</definedName>
    <definedName name="_xlnm.Print_Area" localSheetId="1">'Step_Detail'!$A$1:$N$${stepSheet.totalRow}</definedName>
    <definedName name="_xlnm.Print_Titles" localSheetId="1">'Step_Detail'!$1:$4</definedName>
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

  return { zipEntries, metrics: lb, summarySheet, stepSheet };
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
