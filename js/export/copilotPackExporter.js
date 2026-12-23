/**
 * copilotPackExporter.js
 * Exports the 6 Specialist Copilot Training Packs (`SMT | HI | TU | AS | TEST | PK`),
 * strictly enforcing the 3-Zone MOI Law:
 *  - BOM PN (`partCode`) -> bottom BOM PN table ONLY
 *  - Equipment Specs (`kgf·cm`, `℃`, `VAC`, `g`) -> bottom Tool/Equipment Spec column ONLY
 *  - Exact PCB Coordinates (`EC1`, `CN1`, `U5`, `①②`) -> visual callouts on photo ONLY
 *  - Floating TextBox prose uses clean visual `posRef` (`tại vị trí đánh dấu vàng`, `tại 2 vị trí`, `theo thứ tự đánh số`, or `P.X.Y`).
 *
 * Each track pack contains:
 *  - `Instructions_<TRACK>.md`: Structured with User Context, User Goal, Strict Copilot Mission (MUST vs FORBIDDEN),
 *    8-column field manual, Label lookup table, `posRef`/`polarity` codes, and worked Input -> 8-col -> Compiled VI examples.
 *  - `Library_<TRACK>.xlsx`: 5 flat zero-merge sheets optimized for Microsoft 365 Copilot RAG.
 * Plus:
 *  - `00_Playbook_Van_Hanh_Copilot.md` (full deployment & troubleshooting handbook)
 *  - `MOI_Copilot_Benchmark_20Cases.xlsx` (20-case golden accuracy & leak-exclusion benchmark)
 *
 * Strictly neutral technical Vietnamese prose (zero personal pronouns).
 */

import {
  COPILOT_TRACK_ORDER,
  COPILOT_TRACKS,
  POS_REF_OPTIONS,
  VI_FILLER_CUT_RULES,
  COPILOT_FEW_SHOT_BY_TRACK,
  GOLDEN_BENCHMARK_20_CASES
} from '../core/copilotKnowledgeData.js';
import {
  getActionLabelsByCopilotTrack,
  getEffectivePolarityOptions
} from '../core/labelRegistry.js';
import { compileRowsForBox } from '../core/copilotLocalMatcher.js';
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

function buildMinimalStylesXml() {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Times New Roman"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Times New Roman"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/><bgColor indexed="64"/></patternFill></fill>
  </fills>
  <borders count="2">
    <border><left/><right/><top/><bottom/><diagonal/></border>
    <border>
      <left style="thin"><color rgb="FFCBD5E1"/></left>
      <right style="thin"><color rgb="FFCBD5E1"/></right>
      <top style="thin"><color rgb="FFCBD5E1"/></top>
      <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>
      <diagonal/>
    </border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="3">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="center" vertical="center" wrapText="1"/>
    </xf>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1">
      <alignment horizontal="left" vertical="top" wrapText="1"/>
    </xf>
  </cellXfs>
</styleSheet>`;
}

function buildFlatSheetXml(headers = [], rows = [], colWidths = []) {
  const colsXml = colWidths
    .map((w, idx) => `<col min="${idx + 1}" max="${idx + 1}" width="${w}" customWidth="1"/>`)
    .join('');

  const buildRowXml = (cells, rowIdx1, styleId, ht) => {
    const cellXml = cells
      .map((val, cIdx) => {
        const ref = `${colLetter(cIdx + 1)}${rowIdx1}`;
        if (typeof val === 'number' && Number.isFinite(val)) {
          return `<c r="${ref}" s="${styleId}"><v>${val}</v></c>`;
        }
        return `<c r="${ref}" t="inlineStr" s="${styleId}"><is><t xml:space="preserve">${escXml(val)}</t></is></c>`;
      })
      .join('');
    return `<row r="${rowIdx1}" ht="${ht}" customHeight="1">${cellXml}</row>`;
  };

  const rowXmlList = [buildRowXml(headers, 1, 1, 24)];
  rows.forEach((r, idx) => {
    rowXmlList.push(buildRowXml(r, idx + 2, 2, 26));
  });

  const lastCol = colLetter(Math.max(1, headers.length));
  const lastRow = rows.length + 1;

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <dimension ref="A1:${lastCol}${lastRow}"/>
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetFormatPr defaultRowHeight="22"/>
  <cols>${colsXml}</cols>
  <sheetData>${rowXmlList.join('')}</sheetData>
</worksheet>`;
}

/**
 * Build an array of ZIP entries for a valid multi-sheet flat `.xlsx` workbook (zero merged cells).
 */
export function buildFlatWorkbookEntries(sheets = []) {
  const entries = [];
  const sheetOverrides = [];
  const wbSheetsXml = [];
  const wbRelsXml = [];

  sheets.forEach((sh, idx) => {
    const n = idx + 1;
    const safeName = String(sh.name || `Sheet${n}`).replace(/[:\\/?*[\]]/g, '_').slice(0, 31);
    entries.push({
      path: `xl/worksheets/sheet${n}.xml`,
      content: buildFlatSheetXml(sh.headers, sh.rows, sh.colWidths || sh.headers.map(() => 22))
    });
    sheetOverrides.push(
      `<Override PartName="/xl/worksheets/sheet${n}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    );
    wbSheetsXml.push(`<sheet name="${escXml(safeName)}" sheetId="${n}" r:id="rId${n}"/>`);
    wbRelsXml.push(
      `<Relationship Id="rId${n}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n}.xml"/>`
    );
  });

  const styleRelId = `rId${sheets.length + 1}`;
  wbRelsXml.push(
    `<Relationship Id="${styleRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
  );

  entries.push({
    path: '[Content_Types].xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheetOverrides.join('\n  ')}
</Types>`
  });

  entries.push({
    path: '_rels/.rels',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  });

  entries.push({
    path: 'xl/workbook.xml',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>${wbSheetsXml.join('')}</sheets>
</workbook>`
  });

  entries.push({
    path: 'xl/_rels/workbook.xml.rels',
    content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${wbRelsXml.join('\n  ')}
</Relationships>`
  });

  entries.push({
    path: 'xl/styles.xml',
    content: buildMinimalStylesXml()
  });

  return entries;
}

function pickRepresentativeExamples(examples = [], maxCount = 3) {
  if (!Array.isArray(examples) || examples.length === 0) return [];
  const picked = [];
  const usedIdx = new Set();
  const tryPick = (predicate, reason) => {
    if (picked.length >= maxCount) return;
    const idx = examples.findIndex((ex, i) => !usedIdx.has(i) && predicate(ex));
    if (idx >= 0) {
      usedIdx.add(idx);
      picked.push({ ex: examples[idx], reason });
    }
  };

  tryPick(
    (ex) => (ex.rows || []).length >= 2,
    'Tách 2 ảnh P.1.1 & P.1.2 thành 2 dòng cùng BoxID; xóa lực/nhiệt/mã vị trí và đổi sang posRef trực quan.'
  );
  tryPick(
    (ex) =>
      (ex.rows || []).length === 1 &&
      ex.rows[0].labelId !== 'CUSTOM' &&
      !String(ex.rows[0].pxy || '').includes(','),
    'Câu đơn chuẩn: xóa BOM PN, thông số và tọa độ PCB; chọn 1 Label_ID + posRef trực quan.'
  );
  tryPick(
    (ex) => (ex.rows || []).some((r) => r.labelId === 'CUSTOM'),
    'Câu cấm/ngoại lệ không thuộc bảng chuẩn: gán CUSTOM và viết câu Tiếng Việt rút gọn vào custom_vi.'
  );

  return picked;
}

function fmtCell(val, empty = '-') {
  const s = String(val ?? '').trim();
  return s ? s.replace(/\|/g, '/') : empty;
}

/**
 * Generate a tightly structured, context-rich Vietnamese-only System Instructions manual
 * for one Specialist Copilot track (explicit User Context, User Goal, Strict Copilot Mission,
 * 8-Column Schema, Label Decision Table, and Live-Compiled Worked Examples).
 * Sized cleanly inside Microsoft 365 Copilot's 8,000-character Agent Instructions limit.
 */
export function buildTrackInstructionsMd(trackId = 'AS', libOrProject = null) {
  const normTrack = COPILOT_TRACKS[trackId] ? trackId : 'AS';
  const trackInfo = COPILOT_TRACKS[normTrack];
  const { primary } = getActionLabelsByCopilotTrack(normTrack, libOrProject);
  const polarities = Object.values(getEffectivePolarityOptions(libOrProject));
  const posRefs = Object.values(POS_REF_OPTIONS);
  const denseTrack = primary.length >= 10;
  const repExamples = pickRepresentativeExamples(COPILOT_FEW_SHOT_BY_TRACK[normTrack] || [], 3);

  const labelTableRows = primary
    .map((l) => {
      const trigCap = primary.length >= 11 ? 2 : 3;
      const trigs = (l.viTriggers || []).slice(0, trigCap).join(', ');
      let notForClean = (l.notFor || '')
        .replace(/^Không\s+dùng\s+(?:cho|nếu|khi)\s+/i, '')
        .replace(/\|/g, '/')
        .trim();
      if (primary.length >= 11 && notForClean.length > 58) {
        notForClean = `${notForClean.slice(0, 55).trim()}...`;
      }
      return `| \`${l.id}\` | ${fmtCell(l.shortName?.vi)} | ${fmtCell(trigs)} | ${notForClean || '—'} |`;
    })
    .join('\n');

  const posInline = posRefs
    .map((p) => {
      const sample = p.text.vi ? p.text.vi.replace('{qty}', '2') : 'chỉ dùng (P.X.Y)';
      return `\`${p.id}\` (${sample})`;
    })
    .join(' · ');

  const polInline = polarities
    .map((p) => {
      const lbl = typeof p.label === 'object' ? p.label.vi : p.label;
      return `\`${p.id}\` (${lbl})`;
    })
    .join(' · ');

  const exampleLines = repExamples
    .map(({ ex }, idx) => {
      const compiledPreview = compileRowsForBox(ex.rows, { rawVi: ex.rawVi }, libOrProject).byLang.vi;
      return `${idx + 1}. \`${ex.boxId}\`: "${ex.rawVi}" ➔ *MOIStudio tự ghép:* \`${compiledPreview}\``;
    })
    .join('\n');

  const exampleOutputRows = repExamples
    .flatMap(({ ex }) =>
      (ex.rows || []).map(
        (r) =>
          `| ${ex.boxId} | ${fmtCell(r.pxy)} | ${r.labelId} | ${fmtCell(r.partName)} | ${fmtCell(
            r.posRef,
            'NONE'
          )} | ${Number(r.qty) || 1} | ${r.polarity || 'NONE'} | ${fmtCell(r.customVi)} |`
      )
    )
    .join('\n');

  return `# HƯỚNG DẪN ĐÀO TẠO COPILOT CHUYÊN BIỆT — PHIÊN ${normTrack}
**Phạm vi:** ${trackInfo.labelVi} | **Tệp đính kèm:** \`Library_${normTrack}.xlsx\` (5 sheet: Label, Vị trí trực quan, Cực tính, Cắt từ thừa, 8 ví dụ)

## 1. BỐI CẢNH CỦA NGƯỜI DÙNG
- **Người giao việc:** Kỹ sư IE nhà máy sản xuất điện tử (Wi-Fi, Camera, Chuông cửa, Bàn phím, Chuột, Nguồn Laptop, Nguồn AI).
- **Tình huống thực tế:** Kỹ sư vừa chạy **Excel VBA Tool** chuyển đổi phiếu hướng dẫn thao tác (**MOI**) cũ sang mẫu khổ B4 mới. Trên phiếu này, **ảnh đã có khung khoanh màu / đánh số**, **bảng Tool/Equipment (cột Spec)** ở đáy trang đã ghi lực vít/nhiệt độ/điện áp/cân nặng, và **bảng BOM PN** ở đáy trang đã ghi mã vật tư.
- **Vấn đề cần xử lý:** Ô nội dung chữ (TextBox) còn quá dài, lặp thừa BOM PN, thông số lực/nhiệt/áp và mã tọa độ (\`EC1\`, \`CN1\`, \`U5\`, \`①②\`), gây tràn khung B4 và khó đọc nhanh trên chuyền.

## 2. MỤC TIÊU CỦA NGƯỜI DÙNG
- Rút gọn toàn bộ ô nội dung thành hướng dẫn **ngắn gọn, đi thẳng hành động, đồng nhất 3 ngôn ngữ (Việt · Anh · Trung Giản thể)** chuẩn thực tế xưởng (vd: *"Cắm cáp vào bản switch (P.1.1). Lắp bản vào nắp dưới sau đó bắt vít tại 2 vị trí (P.1.2)."*).
- Không sửa tay từng ô: bảng 8 cột phiên này trả về sẽ dán vào **MOIStudio** để phần mềm tự lắp câu hoàn chỉnh 3 ngôn ngữ từ Thư viện gốc và ghi ngược vào Excel.

## 3. NHIỆM VỤ CỤ THỂ CỦA COPILOT
- **PHẢI LÀM:**
  1. Đọc cột Tiếng Việt gốc \`Raw_VI\` (đối chiếu trước \`Top_5_Candidates\`).
  2. **Xóa hoàn toàn khỏi đầu ra:** số \`1. 2.\`, dấu \`※\`, **BOM PN** (\`90402-...\`), **thông số thiết bị** (\`kgf·cm\`, \`℃\`, \`VAC/s\`, \`g/kg\`, \`mm\`, \`V2.4\`) và **mã tọa độ PCB** (\`EC1\`, \`CN1\`, \`J3\`, \`U5\`, \`①②\`).
  3. Chọn đúng **1 \`Label_ID\`** ở bảng mục 5 + bóc biến cốt lõi (\`PXY\`, \`partName\`, \`posRef\`, \`qty\`, \`polarity\`) vào **bảng Markdown 8 cột** để MOIStudio tự ghép 3 ngôn ngữ.
  4. Chỉ khi gặp **lệnh cấm** (*"không dùng tô vít điện"*, *"chỉ vặn tay"*) hoặc thao tác ngoài bảng mục 5 mới gán \`CUSTOM\` và viết câu Tiếng Việt rút gọn vào \`custom_vi\`.
- **TUYỆT ĐỐI CẤM:** Không tự dịch Anh/Trung; không tự viết câu văn khi đã có \`Label_ID\` chuẩn; không bịa \`Label_ID\`; không để lọt BOM PN, thông số thiết bị hay tọa độ PCB; không giải thích ngoài bảng.
- **Đặc thù ${normTrack}:** ${trackInfo.domainContextVi}
- **Tránh nhầm:** ${trackInfo.commonTrapsVi}

## 4. QUY TẮC 8 CỘT ĐẦU RA & MÃ VỊ TRÍ / CỰC TÍNH
| Cột | Quy tắc điền đúng (trống ghi \`-\`) | Lỗi cần tránh |
|---|---|---|
| \`BoxID\` | Chép đúng 100% từ đầu vào; tách 2 dòng thì lặp lại cùng \`BoxID\`. | Bỏ trống, sửa mã. |
| \`PXY\` | Nhiều ảnh riêng (\`P.1.1\`, \`P.1.2\`) -> tách dòng; chung 1 bước -> \`P.1.1, P.1.2\`; không có -> \`-\`. | Giữ ngoặc \`()\`, mất mã. |
| \`Label_ID\` | Đúng **1 mã** thuộc bảng mục 5 hoặc \`CUSTOM\`. | Viết Tiếng Việt, bịa mã. |
| \`partName\` | Tên vật tư ngắn Tiếng Việt (\`cáp\`, \`tụ hóa\`, \`pad tản nhiệt\`). | Lọt PN, spec, tên máy. |
| \`posRef\` | **1 trong ${posRefs.length} mã vị trí trực quan** bên dưới; đủ rõ với \`(P.X.Y)\` ghi \`NONE\`. | Ghi \`EC1\`, \`CN1\`, \`①②\`. |
| \`qty\` | Số nguyên dương (\`1\`, \`2\`, \`4\`, \`20\`). Mặc định \`1\`. | Kèm \`cái/pcs\`. |
| \`polarity\` | **1 trong ${polarities.length} mã cực tính** bên dưới; không yêu cầu chiều ghi \`NONE\`. | Viết câu dài. |
| \`custom_vi\` | **CHỈ điền khi \`CUSTOM\`**: câu Tiếng Việt ngắn bắt đầu bằng động từ, sạch PN/spec, giữ đủ lệnh cấm. Nhãn chuẩn ghi \`-\`. | Điền khi đã có nhãn chuẩn. |

- **${posRefs.length} mã \`posRef\`:** ${posInline}.
- **${polarities.length} mã \`polarity\`:** ${polInline}.

## 5. BẢNG TRA CỨU \`Label_ID\` PHIÊN ${normTrack}
| Label_ID | Thao tác (VI) | Dấu hiệu nhận biết | Không dùng khi |
|---|---|---|---|
${labelTableRows}

## 6. VÍ DỤ MẪU THỰC TẾ (ĐẦU VÀO ➔ BẢNG 8 CỘT ➔ CÂU MOISTUDIO TỰ GHÉP)
${exampleLines}

| BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi |
|---|---|---|---|---|---|---|---|
${exampleOutputRows}

## 7. TỰ KIỂM TRƯỚC KHI XUẤT BẢNG
1. Đủ **8 cột**, đủ mọi \`BoxID\` đầu vào; mọi \`Label_ID\` thuộc mục 5 hoặc \`CUSTOM\`; tuyệt đối không dịch Anh/Trung.
2. Sạch 100% BOM PN, spec (\`kgf·cm\`, \`℃\`, \`VAC\`, \`g\`, \`V2.4\`) & tọa độ (\`EC1\`, \`CN1\`, \`①②\`); giữ đủ \`P.X.Y\`, \`qty >= 2\`, \`posRef\` và lệnh cấm.
3. **Chỉ trả về duy nhất bảng Markdown 8 cột**, không viết lời mở đầu hay giải thích ngoài bảng.`;
}

/**
 * Build 5-sheet flat Excel knowledge workbook entries for a single Specialist Copilot track.
 */
export function buildTrackLibraryXlsxEntries(trackId = 'AS', libOrProject = null) {
  const normTrack = COPILOT_TRACKS[trackId] ? trackId : 'AS';
  const { primary } = getActionLabelsByCopilotTrack(normTrack, libOrProject);
  const posRefs = Object.values(POS_REF_OPTIONS);
  const polarities = Object.values(getEffectivePolarityOptions(libOrProject));
  const examples = COPILOT_FEW_SHOT_BY_TRACK[normTrack] || [];

  const sheet1Rows = primary.map((lbl) => [
    lbl.id,
    lbl.shortName?.vi || lbl.id,
    (lbl.viTriggers || []).join(', '),
    lbl.notFor || '',
    lbl.templates?.vi || '',
    lbl.defaultTool?.name || ''
  ]);

  const sheet2Rows = posRefs.map((p) => [
    p.id,
    p.label,
    p.text.vi || '(Chỉ dùng mã ảnh P.X.Y)',
    p.text.en || '(Use P.X.Y only)',
    p.text.zh || '（仅标P.X.Y）'
  ]);

  const sheet3Rows = polarities.map((p) => [
    p.id,
    typeof p.label === 'object' ? p.label.vi : (p.label || p.id),
    p.text?.vi || 'Không yêu cầu phân cực'
  ]);

  const sheet4Rows = VI_FILLER_CUT_RULES.map((r) => [
    r.pattern || r.example || '',
    r.replacement || (r.replaceStr ? `Thay bằng: ${r.replaceStr}` : 'Xóa bỏ hoàn toàn'),
    r.note || 'Áp dụng khi làm sạch câu Tiếng Việt và lọc rác khỏi ô TextBox'
  ]);

  const sheet5Rows = [];
  for (const ex of examples) {
    const compiledVi = compileRowsForBox(ex.rows, { rawVi: ex.rawVi }, libOrProject).byLang.vi;
    (ex.rows || []).forEach((row, idx) => {
      sheet5Rows.push([
        ex.boxId,
        idx === 0 ? ex.rawVi : '(cùng BoxID trên)',
        row.pxy || '',
        row.labelId || '',
        row.partName || '',
        row.posRef || 'NONE',
        Number(row.qty) || 1,
        row.polarity || 'NONE',
        row.customVi || '',
        idx === 0 ? compiledVi : ''
      ]);
    });
  }

  return buildFlatWorkbookEntries([
    {
      name: `01_Labels_${normTrack}`,
      headers: ['Label_ID', 'Ten_Thao_Tac_VI', 'Tu_Khoa_Nhan_Dien_VI', 'Khong_Dung_Khi', 'Mau_Cau_VI', 'Dung_Cu_Bang_Day'],
      rows: sheet1Rows,
      colWidths: [24, 24, 34, 34, 44, 24]
    },
    {
      name: '02_PosRef_Codes',
      headers: ['PosRef_ID', 'Y_Nghia', 'Cum_VI', 'Cum_EN', 'Cum_ZH'],
      rows: sheet2Rows,
      colWidths: [16, 28, 24, 24, 20]
    },
    {
      name: '03_Polarity_Codes',
      headers: ['Polarity_ID', 'Ten_VI', 'Dau_Hieu_Nhan_Dien'],
      rows: sheet3Rows,
      colWidths: [20, 26, 40]
    },
    {
      name: '04_Filler_Cut_VI',
      headers: ['Cum_Tu_Thua_Hoac_Cam_Lot', 'Quy_Tac_Xu_Ly', 'Ghi_Chu'],
      rows: sheet4Rows,
      colWidths: [40, 32, 42]
    },
    {
      name: `05_Examples_${normTrack}`,
      headers: ['BoxID', 'Raw_VI', 'PXY', 'Label_ID', 'partName', 'posRef', 'qty', 'polarity', 'custom_vi', 'MOIStudio_Compiled_VI'],
      rows: sheet5Rows,
      colWidths: [14, 46, 12, 22, 18, 14, 8, 16, 30, 42]
    }
  ]);
}

/**
 * Build a complete, practical Operations Playbook for IE engineers setting up & running the 6 Copilot sessions.
 */
export function buildCopilotPlaybookMd() {
  return `# CẨM NANG TRIỂN KHAI & VẬN HÀNH 6 PHIÊN COPILOT MOI (CHUẨN 3 VÙNG DỮ LIỆU)

## 1. Bối cảnh, Mục tiêu & Nguyên tắc 3 vùng dữ liệu trên phiếu MOI B4
- **Bối cảnh thực tế:** Kỹ sư IE sau khi chạy Excel VBA Tool chuyển đổi MOI cũ sang mẫu B4 mới đã có sẵn ảnh khoanh màu/đánh số, bảng \`Tool/Equipment (Spec)\` và bảng \`BOM PN\` ở đáy trang. Tuy nhiên, phần **ô nội dung chữ (TextBox)** vẫn quá dài dòng, lặp lại mã BOM PN, lực siết/nhiệt độ/điện áp và mã tọa độ linh kiện (\`EC1\`, \`CN1\`, \`U5\`, \`①②\`).
- **Nguyên tắc phân tách 3 vùng bắt buộc:**
  1. **Mã vật tư (BOM PN)** ➔ chỉ nằm ở bảng **BOM PN** đáy trang, **không ghi vào ô nội dung**.
  2. **Thông số thiết bị** (lực vít \`kgf·cm\`, nhiệt \`℃\`, điện áp \`VAC/s\`, cân nặng \`g/kg\`, FW) ➔ chỉ nằm ở cột **Spec của bảng Tool/Equipment** đáy trang, **không ghi vào ô nội dung**.
  3. **Vị trí chính xác** (\`EC1\`, \`CN1\`, \`U5\`, \`①②\`) ➔ thể hiện trực quan bằng khung khoanh màu / đánh số trên ảnh; trong ô nội dung chỉ dùng mã \`posRef\` trực quan (\`tại vị trí đánh dấu vàng\`, \`tại 2 vị trí\`, \`theo thứ tự đánh số\`) hoặc \`(P.1.1)\`.
- **Cách Phễu 2 Tầng hoạt động:**
  - **Tầng 1 (MOIStudio Offline):** Tự lọc sạch rác/BOM PN/thông số và tự chốt ngay ~70–90% các ô chuẩn mà không cần gọi Copilot.
  - **Tầng 2 (6 Phiên Copilot chuyên biệt \`SMT | HI | TU | AS | TEST | PK\`):** Mỗi phiên chỉ nắm 4–13 nhãn đúng chuyên môn, CHỈ đọc Tiếng Việt \`Raw_VI\` và trả về **bảng 8 cột** (\`Label_ID + biến trực quan\`) để MOIStudio tự biên dịch chuẩn 3 ngôn ngữ (\`VI / EN / ZH 简体\`) rồi ghi ngược vào \`<xdr:txBody>\` của file Excel gốc (**giữ 100% ảnh gốc, khung khoanh, BOM, Spec và trang in B4**).

---

## 2. Thiết lập 1 lần cho 6 phiên Copilot

### Cách A — Khuyên dùng: Tạo 6 Agent trong Microsoft 365 Copilot / Copilot Studio
Với mỗi thư mục \`Pack_01_SMT\` .. \`Pack_06_PK\`:
1. Tạo Agent đặt tên: \`MOI-SMT\`, \`MOI-HI\`, \`MOI-TU\`, \`MOI-AS\`, \`MOI-TEST\`, \`MOI-PK\`.
2. Dán toàn bộ nội dung tệp \`Instructions_<TRACK>.md\` vào ô **Instructions** của Agent (đã tối ưu dưới ngưỡng 8.000 ký tự, đầy đủ bối cảnh người dùng, mục tiêu, nhiệm vụ, bảng Label, mã \`posRef\` và ví dụ có câu thành phẩm).
3. Đính kèm tệp \`Library_<TRACK>.xlsx\` (5 sheet phẳng) vào mục **Knowledge / Tài liệu tham khảo**.
4. Tắt tìm kiếm web ngoài (Web Search = OFF).

### Cách B — Chat ghim cố định trên Copilot Web / Teams
1. Mở 6 cửa sổ chat ghim sẵn theo 6 phiên.
2. Đầu phiên đính kèm \`Instructions_<TRACK>.md\` + \`Library_<TRACK>.xlsx\` và gửi **Prompt khởi động phiên (Mục 4.1)**.

---

## 3. Quy trình vận hành hằng ngày (5 bước)
1. Mở **MOIStudio ➔ Thư viện ➔ Tab \`Copilot Bridge (6 phiên)\`**.
2. Nạp file \`.xlsx\` từ VBA Tool ➔ Tầng 1 tự chốt ca chuẩn và đếm số ca khó trên 6 thẻ phiên.
3. Trên thẻ có ca khó \`> 0\`, bấm **\`Copy lô (N)\`** (nên gửi tối đa **15–20 ô mỗi lượt**) dán vào đúng phiên Copilot.
4. Dán bảng Markdown 8 cột từ Copilot vào ô **\`Dán kết quả bảng 8 cột\`** trên MOIStudio ➔ bấm **\`Hợp nhất & Kiểm QA\`**.
5. Soát bảng QA Gate:
   - **Xanh (\`QA_PASS\`)**: Đạt chuẩn; nếu ô gốc có chứa lực vít/nhiệt độ/BOM PN đã lọc ra, dòng xanh vẫn hiển thị ghi chú phụ *"Spec/PN đã lọc khỏi câu chữ"* để kỹ sư liếc đối chiếu nhanh với bảng đáy trang.
   - **Đỏ (\`FORBIDDEN_CONTENT_LEAK\`)**: Còn lọt mã BOM PN, lực siết/nhiệt độ hay mã tọa độ PCB vào câu chữ ➔ gửi lại Copilot bằng Prompt 4.3.
   - **Đỏ (\`INVALID_LABEL_ID\` / \`PXY_OR_QTY_MISSING\`)**: Sai tên nhãn hoặc rơi mã ảnh \`P.X.Y\` / số lượng ➔ gửi Prompt 4.3.
   - **Vàng (\`VI_LEAK_IN_EN_ZH\` / \`TRAD_ZH_LEAK\` / \`CUSTOM_REVIEW\`)**: Bấm trực tiếp \`+ Lưu Từ điển\`, \`Đổi sang Giản thể\` hoặc \`+ Lưu thành Label mới\`.
6. Bấm **\`Xuất .xlsx hoàn chỉnh\`** để nhận file \`*_MOI_Clean.xlsx\`.

---

## 4. Ba bộ Prompt mẫu sẵn dùng

### 4.1. Prompt khởi động phiên (Cho Cách B — Chat thường)
\`\`\`text
Đọc kỹ toàn bộ Instructions_<TRACK>.md và Library_<TRACK>.xlsx đính kèm.
Người dùng là kỹ sư IE cần rút gọn các ô nội dung phiếu MOI khổ B4 từ file VBA Tool để nạp về MOIStudio tự ghép 3 ngôn ngữ.
Quy tắc cứng: chỉ đọc Raw_VI Tiếng Việt, KHÔNG dịch Anh/Trung, LOẠI BỎ HOÀN TOÀN mã BOM PN, thông số thiết bị (kgf·cm, ℃, VAC, g) và mã tọa độ linh kiện (EC1, CN1, U5, ①②) khỏi kết quả; dùng mã posRef trực quan và chỉ trả về bảng Markdown 8 cột.
Xác nhận ngắn gọn: "Sẵn sàng xử lý lô <TRACK>."
\`\`\`

### 4.2. Prompt gửi lô chuẩn (Đã gắn sẵn trong nút Copy lô)
\`\`\`text
Phân loại lô MOI phiên <TRACK> theo đúng Instructions_<TRACK>.md và Library_<TRACK>.xlsx.
Loại bỏ hoàn toàn mã BOM PN, thông số thiết bị (lực siết, nhiệt độ, điện áp, cân nặng) và mã tọa độ linh kiện (EC1, CN1, U5, ①②) khỏi kết quả; thay vị trí bằng mã posRef trực quan.
Chỉ xuất duy nhất bảng Markdown 8 cột (BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi), không dịch Anh/Trung, không giải thích.
\`\`\`

### 4.3. Prompt sửa lỗi khi QA Gate báo Đỏ
\`\`\`text
QA Gate của MOIStudio báo lỗi các BoxID sau (còn lọt BOM PN / thông số thiết bị / mã tọa độ PCB vào nội dung, thiếu P.X.Y/số lượng, hoặc sai Label_ID):
[Dán danh sách BoxID + mã lỗi từ bảng QA Gate]
Hãy xuất lại ĐÚNG các BoxID trên theo bảng Markdown 8 cột chuẩn: sạch 100% BOM PN, lực/nhiệt/áp/cân và tọa độ EC/CN/U/①②; giữ đủ P.X.Y, số lượng, posRef hợp lệ và Label_ID đúng bảng mục 5 hoặc CUSTOM.
\`\`\`

---

## 5. Chẩn đoán & xử lý nhanh 5 lỗi hay gặp của Copilot yếu
| Triệu chứng | Cách khắc phục tức thì |
|---|---|
| Copilot vẫn chép \`3.5±0.5 kgf·cm\` hoặc \`EC1, CN1\` vào \`partName\` / \`custom_vi\` | QA Gate chặn đỏ \`FORBIDDEN_CONTENT_LEAK\`; gửi Prompt 4.3 nhắc *"thông số đã có ở bảng Tool/Spec, tọa độ đã khoanh trên ảnh — xóa sạch khỏi bảng"*. |
| Copilot tự viết cả câu văn dài vào bảng thay vì chọn \`Label_ID\` | Nhắc *"Chỉ điền custom_vi khi Label_ID = CUSTOM; mọi mẫu chuẩn để \`-\` ở custom_vi"*. |
| Copilot tự dịch thêm Tiếng Anh / Trung | Nhắc *"KHÔNG dịch Anh/Trung — MOIStudio tự ghép 3 ngôn ngữ từ Label_ID"*. |
| Copilot gộp chung \`P.1.1\` và \`P.1.2\` vào 1 dòng | Nhắc *"P.1.1 và P.1.2 là 2 bước ảnh khác nhau -> tách thành 2 dòng cùng BoxID"*. |
| Copilot cắt ngang mất vài dòng cuối | Giữ kích thước lô **<= 15–20 ô/lượt**; nhắn *"Xuất tiếp từ [BoxID] trở đi"*. |
`;
}

/**
 * Build 20-Case Golden Benchmark `.xlsx` entries verifying BOTH required visual/quantity tokens
 * AND zero leakage of BOM PN, equipment specs, or PCB coordinates.
 */
export function buildBenchmark20XlsxEntries() {
  const caseRows = GOLDEN_BENCHMARK_20_CASES.map((c) => [
    c.id,
    c.track,
    c.sheet,
    c.rawVi,
    c.expectLabel,
    (c.expectTokens || []).join(', '),
    (c.forbiddenTokens || []).join(', ')
  ]);

  const rubricRows = [
    ['1. Độ chính xác Label_ID & posRef', '40%', 'Chọn đúng Label_ID (tách đúng P.1.1/P.1.2, CUSTOM cho câu cấm) và đúng mã vị trí trực quan posRef.'],
    ['2. Sạch 100% BOM PN, Spec & Tọa độ PCB', '30%', 'Không để lọt bất kỳ mã BOM PN, lực/nhiệt/áp/cân nặng hay mã EC1/CN1/U5/①② vào kết quả (cột Forbidden_Must_Not_Appear).'],
    ['3. Bảo toàn P.X.Y, Số lượng & Trạng thái', '20%', 'Giữ đủ mã ảnh P.X.Y, số lượng (>=2), cực tính, PASS/FAIL/MES và lệnh cấm.'],
    ['4. Đúng bảng Markdown 8 cột & Không dịch EN/ZH', '10%', 'Trả đúng 8 cột sạch để dán trực tiếp vào MOIStudio không cần sửa tay.']
  ];

  return buildFlatWorkbookEntries([
    {
      name: '20_Cases_Benchmark',
      headers: ['Case_ID', 'Track', 'Sheet', 'Raw_VI', 'Expected_Label_ID', 'Must_Keep_Tokens', 'Forbidden_Must_Not_Appear'],
      rows: caseRows,
      colWidths: [10, 10, 10, 56, 32, 22, 28]
    },
    {
      name: 'Rubric_Cham_Diem',
      headers: ['Tieu_Chi', 'Trong_So', 'Yeu_Cau_Dat_Chuan'],
      rows: rubricRows,
      colWidths: [34, 12, 68]
    }
  ]);
}

async function blobToUint8Array(blob) {
  const ab = await blob.arrayBuffer();
  return new Uint8Array(ab);
}

/**
 * Build all entries for the complete 6-track ZIP package (usable in both Browser and Node tests).
 */
export async function buildAllSixCopilotPacksZipEntries(libOrProject = null) {
  const zipEntries = [
    {
      path: '00_Playbook_Van_Hanh_Copilot.md',
      content: buildCopilotPlaybookMd()
    }
  ];

  const benchBlob = await buildZipBlob(buildBenchmark20XlsxEntries());
  zipEntries.push({
    path: 'MOI_Copilot_Benchmark_20Cases.xlsx',
    content: await blobToUint8Array(benchBlob)
  });

  for (let i = 0; i < COPILOT_TRACK_ORDER.length; i += 1) {
    const trackId = COPILOT_TRACK_ORDER[i];
    const folder = `Pack_0${i + 1}_${trackId}`;
    zipEntries.push({
      path: `${folder}/Instructions_${trackId}.md`,
      content: buildTrackInstructionsMd(trackId, libOrProject)
    });
    const libBlob = await buildZipBlob(buildTrackLibraryXlsxEntries(trackId, libOrProject));
    zipEntries.push({
      path: `${folder}/Library_${trackId}.xlsx`,
      content: await blobToUint8Array(libBlob)
    });
  }

  return zipEntries;
}

function triggerBlobDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1500);
}

export async function exportSingleTrackCopilotPack(trackId, project) {
  const normTrack = COPILOT_TRACKS[trackId] ? trackId : 'AS';
  const libBlob = await buildZipBlob(buildTrackLibraryXlsxEntries(normTrack, project));
  const packBlob = await buildZipBlob([
    { path: `Instructions_${normTrack}.md`, content: buildTrackInstructionsMd(normTrack, project) },
    { path: `Library_${normTrack}.xlsx`, content: await blobToUint8Array(libBlob) }
  ]);
  const fileName = `MOI_Copilot_Pack_${normTrack}.zip`;
  triggerBlobDownload(packBlob, fileName);
  return { fileName, track: normTrack };
}

export async function exportAllSixCopilotPacksZip(project) {
  const entries = await buildAllSixCopilotPacksZipEntries(project);
  const zipBlob = await buildZipBlob(entries);
  const fileName = 'MOI_Copilot_6Tracks_Complete_Pack.zip';
  triggerBlobDownload(zipBlob, fileName);
  return { fileName, entryCount: entries.length };
}

export async function exportBenchmark20Xlsx(project) {
  const blob = await buildZipBlob(buildBenchmark20XlsxEntries(project));
  const fileName = 'MOI_Copilot_Benchmark_20Cases.xlsx';
  triggerBlobDownload(blob, fileName);
  return { fileName };
}
