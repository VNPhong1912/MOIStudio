/**
 * copilotLocalMatcher.js
 * Tier-1 Offline Auto-Engine, 4 Safety Guards, Copilot 8-Column Table Parser,
 * Trilingual Merge Compiler, and Inverted Rule-Based QA Gate enforcing the 3-Zone MOI Law:
 *  - BOM PN (`partCode`)        -> Bottom BOM PN table ONLY (forbidden in TextBox prose)
 *  - Equipment Specs (`kgf·cm`, `℃`, `VAC`, `g`) -> Bottom Tool/Equipment Spec column ONLY (forbidden in prose)
 *  - Exact PCB Coordinates (`EC1`, `CN1`, `U5`, `①②`) -> Visual callouts on photo ONLY (prose uses clean `posRef`)
 *  - Prose keeps ONLY concise action + short `partName` + visual `posRef` + `qty >= 2` + `polarity` + `P.X.Y`.
 */

import {
  COPILOT_TRACK_ORDER,
  COPILOT_TRACKS,
  POS_REF_OPTIONS,
  VI_FILLER_CUT_RULES,
  TRAD_TO_SIMP_ZH_MAP,
  familyToCopilotTrack
} from './copilotKnowledgeData.js';
import {
  detectStationFamily,
  getAllEffectiveActionLabels,
  getActionLabelsByCopilotTrack,
  resolveActiveLangOrder,
  findActionLabelById
} from './labelRegistry.js';
import {
  compileSubMediaClause,
  getEffectiveGlossary,
  localizeTermForLang,
  dedupePhraseOverlap
} from './clauseCompiler.js';

const CIRCLED_RUN_RE = /[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]+/g;
const PXY_RE = /P\.\d+\.\d+/gi;
const BOM_PN_PATTERNS = [
  /\(\s*(?:PN|P\/N|M[ãa]\s*li[ệe]u|Part\s*No\.?)\s*[:：]?\s*[A-Z0-9][A-Z0-9._-]{5,}\s*\)/giu,
  /\b(?:PN|P\/N|M[ãa]\s*li[ệe]u|Part\s*No\.?)\s*[:：]\s*[A-Z0-9][A-Z0-9._-]{5,}\b/giu,
  /\b\d{4,6}-[A-Z0-9]{4,14}\b/g
];

const EQUIP_SPEC_RE =
  /\b\d+(?:\.\d+)?(?:\s*[±+-]\s*\d+(?:\.\d+)?)?\s*(?:kgf[·.*]?cm|N[·.*]?m|℃|°C|VAC|VDC|kV|mV|mA|uF|µF|nF|pF|mΩ|Ω|kΩ|MΩ|MHz|GHz|mm|cm|kg|g)\b(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:s|sec|min|h))?/gi;

const EXACT_COORD_RE =
  /\b(?:AC-IN|DC-OUT|EC\d+|CN\d+|JP\d+|CON\d+|TP\d+|FB\d+|VR\d+|RV\d+|CY\d+|CX\d+|BD\d+|ZD\d+|HS\d+|J\d+|U\d+|Q\d+|D\d+|C\d+|R\d+|L\d+|T\d+|F\d+)(?:\s*[~-]\s*(?:[A-Z]{1,3})?\d+)?\b/g;

// Operational prohibitions/exceptions that MUST route to Copilot instead of blind local templating.
const PROHIBITION_NEGATION_RE =
  /(?:không\s+(?:được|dùng|sử\s+dụng|vặn\s+chặt|siết\s+chặt|cắm\s+ngay|rút\s+ngay|thao\s+tác|chạm|bẻ)|cấm\s+\p{L}+|tuyệt\s+đối\s+không|chỉ\s+(?:vặn\s+gá|gá\s+tay|dùng\s+tay|siết\s+nhẹ|giữ\s+nhẹ)|ngoại\s+trừ|trừ\s+trường\s+hợp|chờ\s+[^.,;]{3,40}\s+mới|tránh\s+dùng)/iu;

const MULTI_STEP_CONNECTOR_RE = /\b(?:sau\s+đó|tiếp\s+theo|kế\s+tiếp|sau\s+khi\s+xong)\b/iu;

const VI_DIACRITIC_WORD_RE =
  /[A-Za-zÀ-ỹ]*[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ][A-Za-zÀ-ỹ-]*/gu;

const TOOL_TERMS_SET = new Set([
  'tô vít điện',
  'tô vít lực',
  'súng quét mã vạch',
  'súng quét mã',
  'súng bắn keo',
  'mỏ hàn nhiệt',
  'mỏ hàn',
  'khuôn hàn sóng',
  'jig lắp ráp',
  'jig đo kiểm',
  'máy in kem hàn',
  'máy tách bản',
  'máy hàn siêu âm',
  'kìm cắt chân',
  'nhíp chống tĩnh điện',
  'nhíp',
  'kính lúp phóng đại',
  'bút chấm sơn lực',
  'cân điện tử'
]);

const VALID_POS_REFS = new Set(Object.keys(POS_REF_OPTIONS));

/**
 * Extract equipment technical specs and BOM PNs present in raw VBA text so QA Gate can display
 * them as a non-intrusive reference note for cross-checking against the bottom Tool/Spec & BOM tables.
 */
export function extractSpecAndBomNotes(rawText = '') {
  const src = String(rawText || '');
  const strippedSpecs = [];
  const strippedBomPns = [];

  for (const m of src.matchAll(EQUIP_SPEC_RE)) {
    const val = m[0].replace(/\s+/g, ' ').trim();
    if (val && !strippedSpecs.includes(val)) strippedSpecs.push(val);
  }
  for (const m of src.matchAll(/\bV\d+\.\d+(?:\.\d+)?\b/g)) {
    if (!strippedSpecs.includes(m[0])) strippedSpecs.push(m[0]);
  }
  for (const m of src.matchAll(/\b\d{4,6}-[A-Z0-9]{4,14}\b/g)) {
    if (!strippedBomPns.includes(m[0])) strippedBomPns.push(m[0]);
  }
  return { strippedSpecs, strippedBomPns };
}

/**
 * Strip inline BOM Part Numbers, step numbers ("1. "), and warning markers ("※") cleanly.
 */
export function stripBomPnAndNoise(rawText = '') {
  let out = String(rawText || '').replace(/\r\n/g, '\n');
  for (const re of BOM_PN_PATTERNS) {
    out = out.replace(re, ' ');
  }
  out = out
    .replace(/^\s*(?:Bước\s*\d+\s*[:.)-]|\d+\s*[.)、])\s*/iu, '')
    .replace(/[※★☆●•▪►]+/g, ' ')
    .replace(/\(\s*\)/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out;
}

/**
 * Clean verbose Vietnamese raw text using `VI_FILLER_CUT_RULES` (including stripping equipment specs
 * and BOM PN) while preserving operational negations, photo refs, visual color pointers, and quantities.
 */
export function precleanVietnameseRaw(rawVi = '') {
  let out = stripBomPnAndNoise(rawVi);
  for (const rule of VI_FILLER_CUT_RULES) {
    if (rule?.regex instanceof RegExp) {
      out = out.replace(rule.regex, rule.replaceStr ?? '');
    }
  }
  out = out
    .replace(/^\s*[,;:\-–]+\s*/, '')
    .replace(/\(\s*[:：]?\s*\)/g, '')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return out;
}

/**
 * Detect which of the 6 specialist Copilot tracks (`SMT | HI | TU | AS | TEST | PK`) owns a station/sheet.
 */
export function detectCopilotTrackFromContext(sheetName = '', stationCode = '', stationDesc = '') {
  const codeCandidates = [String(stationCode || '').trim(), String(sheetName || '').trim()].filter(Boolean);

  for (const raw of codeCandidates) {
    const upper = raw.toUpperCase().replace(/[^A-Z0-9_-]/g, ' ');
    const tokens = upper.split(/[\s_-]+/).filter(Boolean);
    for (const tok of tokens) {
      const prefixOnly = tok.replace(/\d+.*$/, '');
      for (const trackId of COPILOT_TRACK_ORDER) {
        const prefixes = COPILOT_TRACKS[trackId].sheetPrefixes;
        if (prefixes.includes(tok) || (prefixOnly.length >= 2 && prefixes.includes(prefixOnly))) {
          return trackId;
        }
      }
    }
    for (const tok of tokens) {
      if (/^A\d+$/.test(tok)) return 'AS';
      if (/^T\d+$/.test(tok)) return 'TEST';
    }
  }

  const descLow = `${stationDesc || ''} ${sheetName || ''} ${stationCode || ''}`.toLowerCase();
  let bestTrack = null;
  let bestHits = 0;
  for (const trackId of COPILOT_TRACK_ORDER) {
    let hits = 0;
    for (const kw of COPILOT_TRACKS[trackId].titleKeywords) {
      if (descLow.includes(kw.toLowerCase())) hits += kw.length >= 5 ? 2 : 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestTrack = trackId;
    }
  }
  if (bestTrack) return bestTrack;

  if (codeCandidates.length > 0) {
    return familyToCopilotTrack(detectStationFamily(codeCandidates[0]));
  }
  return 'AS';
}

/**
 * Extract ONLY the protected visual/operational tokens that MUST survive into TextBox prose:
 * - Photo refs (`P.1.1`, `P.1.2`)
 * - Polarity markers (`(-)`, `(+/-)`)
 * - Critical status/system keywords (`PASS`, `FAIL`, `MES`)
 * - Standalone meaningful quantities >= 2 (`2`, `4`, `20`)
 *
 * Explicitly EXCLUDES BOM PN, equipment specs (`kgf·cm`, `℃`, `VAC`, `g`), and exact PCB coordinates
 * (`EC1`, `CN1`, `U5`, `①②`), which belong in bottom tables and photo callouts!
 */
export function extractProtectedTokens(rawVi = '') {
  const cleanNoPn = stripBomPnAndNoise(rawVi).replace(EQUIP_SPEC_RE, ' ');
  if (!cleanNoPn) return [];

  const tokens = [];
  const seen = new Set();
  const addTok = (tok) => {
    const t = String(tok || '').trim();
    if (!t) return;
    const key = t.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tokens.push(t);
    }
  };

  // 1. P.X.Y photo references
  for (const m of cleanNoPn.matchAll(PXY_RE)) {
    addTok(m[0].toUpperCase());
  }

  // 2. Polarity signs
  for (const pm of cleanNoPn.match(/\(\+\/-\)|\(-\)/gi) || []) {
    addTok(pm);
  }

  // 3. Critical status / MES keywords
  for (const m of cleanNoPn.matchAll(/\b(?:PASS|FAIL|MES)\b/g)) {
    addTok(m[0]);
  }

  // 4. Standalone meaningful quantities (>= 2) tied to parts/actions
  const maskedPxy = cleanNoPn.replace(PXY_RE, ' ');
  const qtyRe =
    /\b([2-9]|[1-9]\d+)\s+(?:vít|con\s+vít|tụ|tụ\s+hóa|chốt|bản|hộp|tấm|đệm|vòng|lớp|phím|linh\s+kiện|đầu\s+vít|cái|chiếc|pcs|cuộn|khay|cáp|vị\s+trí)\b/giu;
  for (const m of maskedPxy.matchAll(qtyRe)) {
    addTok(m[1]);
  }

  return tokens;
}

/**
 * Detect any FORBIDDEN content leaking into compiled TextBox prose:
 * - BOM Part Numbers (`90402-000881A01`, `PN: ...`)
 * - Equipment specs (`3.5±0.5 kgf·cm`, `350±20℃`, `1500VAC`, `650±15g`)
 * - Exact PCB component coordinates (`EC1`, `CN1`, `J3`, `U5`, `①②`)
 */
export function detectForbiddenContentLeaks(text = '') {
  const src = String(text || '');
  if (!src) return [];
  const leaks = [];
  const add = (val) => {
    const v = String(val || '').trim();
    if (v && !leaks.includes(v)) leaks.push(v);
  };

  for (const m of src.matchAll(/\b\d{4,6}-[A-Z0-9]{4,14}\b/g)) add(m[0]);
  for (const m of src.matchAll(/\b(?:PN|P\/N)\s*[:：]\s*[A-Z0-9._-]+/gi)) add(m[0]);
  for (const m of src.matchAll(EQUIP_SPEC_RE)) add(m[0]);

  const maskedPxy = src.replace(PXY_RE, ' ');
  for (const m of maskedPxy.matchAll(EXACT_COORD_RE)) add(m[0]);
  for (const m of maskedPxy.matchAll(CIRCLED_RUN_RE)) add(m[0]);

  return leaks;
}

/**
 * Split raw Vietnamese instruction text into ordered P.X.Y clauses while preserving shared multi-ref tags
 * like `(P.1.1, P.1.2)`.
 */
export function splitRawByPxyClauses(rawVi = '') {
  // Keep raw specs out of split text while retaining structure for local matching
  const cleaned = stripBomPnAndNoise(rawVi);
  if (!cleaned) return [];

  const groupRe = /[（(]\s*(P\.\d+\.\d+(?:\s*[,，/&]\s*P\.\d+\.\d+)*)\s*[)）]/gi;
  const matches = [...cleaned.matchAll(groupRe)];

  if (matches.length === 0) {
    return [{ pxy: '', text: cleaned }];
  }

  if (matches.length === 1) {
    const pxyVal = matches[0][1]
      .replace(/[，/&]+/g, ', ')
      .replace(/\s*,\s*/g, ', ')
      .toUpperCase();
    const stripped = cleaned.replace(matches[0][0], ' ').replace(/\s+([,.;:])/g, '$1').replace(/\s{2,}/g, ' ').trim();
    return [{ pxy: pxyVal, text: stripped }];
  }

  const firstIdx = matches[0].index;
  const startsWithTag = firstIdx <= 3;
  const segments = [];

  if (startsWithTag) {
    for (let i = 0; i < matches.length; i += 1) {
      const cur = matches[i];
      const next = matches[i + 1];
      const start = cur.index + cur[0].length;
      const end = next ? next.index : cleaned.length;
      const pxyVal = cur[1].replace(/[，/&]+/g, ', ').replace(/\s*,\s*/g, ', ').toUpperCase();
      const text = cleaned
        .slice(start, end)
        .replace(/^[\s.:;,\-–]+/, '')
        .replace(/[\s.;,]+$/, '')
        .trim();
      if (text) segments.push({ pxy: pxyVal, text });
    }
  } else {
    let cursor = 0;
    for (let i = 0; i < matches.length; i += 1) {
      const cur = matches[i];
      const pxyVal = cur[1].replace(/[，/&]+/g, ', ').replace(/\s*,\s*/g, ', ').toUpperCase();
      let text = cleaned
        .slice(cursor, cur.index)
        .replace(/^[\s.;,:\-–]+/, '')
        .replace(/[\s,;:\-–]+$/, '')
        .trim();
      text = text.replace(/^(?:sau\s+đó|rồi|và|tiếp\s+theo)\s+/iu, '').trim();
      cursor = cur.index + cur[0].length;
      if (text) segments.push({ pxy: pxyVal, text });
    }
    const tail = cleaned.slice(cursor).replace(/^[\s.;,:\-–]+/, '').trim();
    if (tail && tail.length >= 6 && segments.length > 0) {
      segments[segments.length - 1].text = `${segments[segments.length - 1].text} ${tail}`.trim();
    }
  }

  return segments.length > 0 ? segments : [{ pxy: '', text: cleaned }];
}

function detectPolarityFromVietnamese(clauseVi = '') {
  const low = String(clauseVi || '').toLowerCase();
  if (/vạch\s+trắng|cực\s+âm|\(-\)|âm\s*\(-\)/i.test(low)) return 'WHITE_STRIPE';
  if (/chân\s+dài|chân\s+ngắn/i.test(low)) return 'LONG_SHORT_PIN';
  if (/chấm\s+tròn|pin\s*1|chân\s*1|khuyết|chống\s+ngược/i.test(low)) return 'NOTCH_PIN1';
  if (/cạnh\s+vát|góc\s+vát|chamfer/i.test(low)) return 'CHAMFER_EDGE';
  if (/mũi\s+tên|vạch\s+định\s+vị/i.test(low)) return 'ARROW_DIR';
  if (/mặt\s+chữ|mặt\s+tem|quay\s+ra\s+ngoài/i.test(low)) return 'LABEL_OUTWARD';
  if (/\(\+\/-\)|đúng\s+cực|phân\s+cực/i.test(low)) return 'PLUS_MINUS';
  return 'NONE';
}

function detectPosRefFromVietnamese(clauseVi = '', qty = 1, rawCoordCount = 0, hasPxy = false, labelDef = null) {
  const low = String(clauseVi || '').toLowerCase();
  if (/(?:đánh\s+dấu|khoanh|khung|vùng|màu)\s+vàng/i.test(low)) return 'YELLOW_MARK';
  if (/(?:đánh\s+dấu|khoanh|khung|vùng|màu)\s+đỏ/i.test(low)) return 'RED_MARK';
  if (/(?:đánh\s+dấu|khoanh|khung|vùng|màu)\s+xanh/i.test(low)) return 'BLUE_MARK';
  if (/theo\s+thứ\s+tự/i.test(low)) return 'SEQ_NUM';

  const multiPosLabels = new Set([
    'ASM_FASTEN_SCREW',
    'ASM_TORQUE_MARK',
    'ASM_PASTE_LABEL',
    'IN_LOCK_CLAMP',
    'DIP_INSERT_POLAR',
    'DIP_INSERT_STD',
    'TU_SOLDER_REPAIR',
    'TU_DISPENSE_GLUE'
  ]);
  if (qty >= 2 && multiPosLabels.has(labelDef?.id)) {
    return 'QTY_POS';
  }
  if (/vị\s+trí\s+đánh\s+dấu|vùng\s+đánh\s+dấu/i.test(low)) return 'MARKED';
  if (rawCoordCount >= 1 && !hasPxy && labelDef?.id !== 'WS_UNLOAD_CARRIER' && labelDef?.id !== 'TST_BURNIN_AGING') {
    return 'MARKED';
  }
  return 'NONE';
}

/**
 * Extract structured MOI parameters (`partName`, `posRef`, `qty`, `polarity`) from one Vietnamese clause.
 * Strictly omits equipment specs and exact PCB coordinates from prose slots!
 */
export function extractSlotsFromVietnameseClause(clauseVi = '', labelDef = null, libOrProject = null, hasPxy = false) {
  const text = stripBomPnAndNoise(clauseVi);
  const low = text.toLowerCase();

  // Count raw PCB coordinates & circled pins solely to infer `qty` & visual `posRef`
  const maskedPxy = text.replace(PXY_RE, ' ').replace(EQUIP_SPEC_RE, ' ');
  const rawCoords = [...maskedPxy.matchAll(EXACT_COORD_RE)].map((m) => m[0]);
  const circledCount = (text.match(/[①②③④⑤⑥⑦⑧⑨⑩⑪⑫]/g) || []).length;

  // 1. Polarity
  const polarity = detectPolarityFromVietnamese(text);

  // 2. partName (match concise glossary material term — NEVER BOM PN, NEVER tool names, NEVER screw torque)
  let partName = '';
  const glossary = getEffectiveGlossary(libOrProject);
  const candidates = [];
  for (const g of glossary) {
    const terms = [g.vi, ...(g.aliases || [])].filter(Boolean);
    for (const term of terms) {
      const normT = term.toLowerCase();
      if (TOOL_TERMS_SET.has(normT)) continue;
      const esc = normT.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'iu');
      if (re.test(low)) {
        candidates.push({ canonical: g.vi, len: normT.length, idx: low.search(re) });
        break;
      }
    }
  }
  candidates.sort((a, b) => b.len - a.len || a.idx - b.idx);
  const filtered = candidates.filter((c) => {
    if ((labelDef?.id === 'ASM_TORQUE_MARK' || labelDef?.id === 'ASM_FASTEN_SCREW') && c.canonical === 'vít') {
      return false;
    }
    if (labelDef?.id === 'DIP_INSERT_POLAR' || labelDef?.id === 'DIP_INSERT_STD') {
      if (c.canonical === 'bản mạch' && candidates.length > 1) return false;
    }
    if (
      labelDef?.id === 'TST_RUN_JUDGE' ||
      labelDef?.id === 'TST_HIPOT_SAFETY' ||
      labelDef?.id === 'TST_FLASH_FW' ||
      labelDef?.id === 'TST_LOAD_FIXTURE' ||
      labelDef?.id === 'TST_BURNIN_AGING' ||
      labelDef?.id === 'VI_CHECK_SOLDER' ||
      labelDef?.id === 'VI_CHECK_COMP_SIDE' ||
      labelDef?.id === 'WS_UNLOAD_CARRIER'
    ) {
      return false;
    }
    return true;
  });
  if (filtered.length > 0) {
    partName = filtered[0].canonical;
  }

  // 3. Quantity
  let qty = 1;
  const qtyMatch = maskedPxy.match(
    /\b([2-9]|[1-9]\d+)\s+(?:vít|con\s+vít|tụ|tụ\s+hóa|chốt|bản|hộp|tấm|đệm|vòng|lớp|phím|linh\s+kiện|đầu\s+vít|cái|chiếc|pcs|cuộn|khay|cáp|vị\s+trí)\b/iu
  );
  if (qtyMatch) {
    qty = Number(qtyMatch[1]) || 1;
  } else if (
    circledCount >= 2 &&
    (labelDef?.id === 'ASM_FASTEN_SCREW' || labelDef?.id === 'ASM_TORQUE_MARK' || labelDef?.id === 'IN_LOCK_CLAMP')
  ) {
    qty = circledCount;
  } else if (
    rawCoords.length >= 2 &&
    (labelDef?.id === 'DIP_INSERT_POLAR' || labelDef?.id === 'DIP_INSERT_STD' || labelDef?.id === 'TU_SOLDER_REPAIR')
  ) {
    qty = rawCoords.length;
  }

  // 4. Visual Position Pointer (`posRef`)
  const posRef = detectPosRefFromVietnamese(text, qty, rawCoords.length + circledCount, hasPxy, labelDef);

  return {
    partName,
    posRef,
    qty,
    polarity
  };
}

/**
 * Score a single Vietnamese clause against all effective labels (prioritizing its specialist track)
 * and evaluate the 4 Safety Guards to decide `AUTO_PASS` vs `NEED_COPILOT`.
 */
export function matchClauseLocally(clauseVi = '', trackId = 'AS', libOrProject = null, hasPxy = false) {
  const cleanForScore = stripBomPnAndNoise(clauseVi);
  const low = cleanForScore.toLowerCase();
  const normTrack = COPILOT_TRACKS[trackId] ? trackId : 'AS';
  const { primary, others } = getActionLabelsByCopilotTrack(normTrack, libOrProject);
  const allCandidates = [...primary, ...others];

  const scored = [];
  for (const lbl of allCandidates) {
    const inTrack = lbl.copilotTrack === normTrack;
    const triggers =
      Array.isArray(lbl.viTriggers) && lbl.viTriggers.length > 0
        ? lbl.viTriggers
        : [String(lbl.shortName?.vi || '').toLowerCase()].filter(Boolean);

    let bestTrigScore = 0;
    let extraHits = 0;
    const matchedTriggers = [];

    for (const trig of triggers) {
      const t = String(trig || '').trim().toLowerCase();
      if (!t) continue;
      const esc = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const re = new RegExp(`(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, 'iu');
      if (re.test(low)) {
        matchedTriggers.push(t);
        const s = Math.min(4.2, 1.35 + t.length * 0.13);
        if (s > bestTrigScore) {
          if (bestTrigScore > 0) extraHits += 1;
          bestTrigScore = s;
        } else {
          extraHits += 1;
        }
      }
    }

    if (bestTrigScore <= 0) continue;

    let score = bestTrigScore + Math.min(1.8, extraHits * 0.65);
    if (inTrack) {
      score += 0.65;
    } else {
      score *= 0.82;
    }

    const pol = detectPolarityFromVietnamese(cleanForScore);
    if (lbl.id === 'DIP_INSERT_POLAR' && pol !== 'NONE') score += 1.25;
    if (lbl.id === 'DIP_INSERT_STD' && pol !== 'NONE') score -= 0.45;
    if (lbl.id === 'ASM_FASTEN_SCREW' && /kgf|n[·.]?m|tô\s+vít/i.test(cleanForScore)) score += 0.7;
    if (lbl.id === 'ASM_TORQUE_MARK' && /chấm\s+sơn|dấu\s+lực|bút\s+sơn/i.test(cleanForScore)) score += 1.0;
    if (lbl.id === 'ASM_LOCK_FPC_COAX' && /\bfpc\b|\bcoax\b|lẫy\s+giữ|cài\s+lẫy/i.test(cleanForScore)) score += 0.9;
    if (lbl.id === 'ASM_THERMAL_TIM' && /tản\s+nhiệt|thermal|bọt\s+khí/i.test(cleanForScore)) score += 0.8;
    if (lbl.id === 'ASM_PEEL_FILM' && /bóc\s+màng|lột\s+màng|seal\s+bảo\s+vệ/i.test(cleanForScore)) score += 0.9;
    if (lbl.id === 'TU_SOLDER_REPAIR' && /℃|°c|mỏ\s+hàn|bổ\s+hàn|hàn\s+tay/i.test(cleanForScore)) score += 0.9;
    if (lbl.id === 'TU_DISPENSE_GLUE' && /keo|rtv|bắn\s+keo|tra\s+keo/i.test(cleanForScore)) score += 0.9;
    if (lbl.id === 'TST_HIPOT_SAFETY' && /hi-?pot|vac|vdc|cao\s+áp|an\s+toàn\s+điện/i.test(cleanForScore)) score += 1.1;
    if (lbl.id === 'TST_FLASH_FW' && /firmware|\bfw\b|nạp\s+phần\s+mềm|flash/i.test(cleanForScore)) score += 1.1;
    if (lbl.id === 'TST_BURNIN_AGING' && /burn-?in|lão\s+hóa|chạy\s+tải/i.test(cleanForScore)) score += 1.0;
    if (lbl.id === 'PK_WEIGH_CHECK' && /cân|trọng\s+lượng|\d+\s*(?:±\s*\d+)?\s*(?:g|kg)\b/i.test(cleanForScore)) score += 1.0;
    if (lbl.id === 'PK_SEAL_CARTON' && /thùng\s+carton|dán\s+kín\s+thùng|quét\s+mã\s+mes|băng\s+keo\s+chữ\s+h/i.test(cleanForScore)) score += 0.85;
    if (lbl.id === 'SMT_DEPANEL_ROUTER' && /tách\s+bản|v-?cut|router/i.test(cleanForScore)) score += 1.0;
    if (lbl.id === 'SMT_LOAD_FEEDER' && /feeder|cuộn\s+linh\s+kiện|cuộn\s+liệu/i.test(cleanForScore)) score += 1.0;

    scored.push({
      id: lbl.id,
      shortVi: lbl.shortName?.vi || lbl.id,
      notFor: lbl.notFor || '',
      track: lbl.copilotTrack,
      score: Number(score.toFixed(2)),
      matchedTriggers,
      labelDef: lbl
    });
  }

  scored.sort((a, b) => b.score - a.score);
  const top1 = scored[0] || null;
  const top2 = scored[1] || null;
  const margin = top1 ? Number((top1.score - (top2?.score || 0)).toFixed(2)) : 0;

  const guards = [];
  if (PROHIBITION_NEGATION_RE.test(cleanForScore)) {
    guards.push('NEGATION_GUARD');
  }

  const subSentences = cleanForScore
    .split(/[.。]\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 16);
  const hasExplicitTwoSteps =
    (subSentences.length >= 2 && top2 && top2.score >= 2.2) ||
    (MULTI_STEP_CONNECTOR_RE.test(cleanForScore) && top1 && top2 && top2.score >= 2.35 && top1.id !== top2.id);
  if (hasExplicitTwoSteps) {
    guards.push('MULTI_ACTION_GUARD');
  }

  if (!top1 || top1.score < 1.85) {
    guards.push('NO_HIT_GUARD');
  } else if (top1.score < 2.4 || margin < 0.65) {
    guards.push('LOW_MARGIN_GUARD');
  }

  const decision = guards.length === 0 ? 'AUTO_PASS' : 'NEED_COPILOT';
  const slots = top1
    ? extractSlotsFromVietnameseClause(cleanForScore, top1.labelDef, libOrProject, hasPxy)
    : { partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE' };

  const topCandidates = scored.slice(0, 5).map(({ id, shortVi, score, notFor }) => ({ id, shortVi, score, notFor }));
  if (topCandidates.length < 5) {
    const existing = new Set(topCandidates.map((c) => c.id));
    for (const p of primary) {
      if (!existing.has(p.id)) {
        topCandidates.push({ id: p.id, shortVi: p.shortName?.vi || p.id, score: 0, notFor: p.notFor || '' });
        existing.add(p.id);
      }
      if (topCandidates.length >= 5) break;
    }
  }

  return {
    decision,
    score: top1?.score || 0,
    margin,
    guards,
    labelId: top1?.id || 'CUSTOM',
    slots,
    topCandidates
  };
}

/**
 * Run Tier-1 Offline Auto-Engine across all extracted TextBoxes, partitioning into
 * `autoPassed` and per-track `needCopilotByTrack` (`SMT | HI | TU | AS | TEST | PK`).
 */
export function analyzeExtractedBoxesTier1(extractedBoxes = [], libOrProject = null) {
  const autoPassed = [];
  const needCopilot = [];
  const needCopilotByTrack = {};
  for (const t of COPILOT_TRACK_ORDER) {
    needCopilotByTrack[t] = [];
  }
  const boxResults = new Map();

  for (const box of extractedBoxes || []) {
    const track = COPILOT_TRACKS[box.track]
      ? box.track
      : detectCopilotTrackFromContext(box.sheetName, box.stationCode, box.stationDesc);

    const clauses = splitRawByPxyClauses(box.rawVi || '');
    const clauseMatches = clauses.map((c) => ({
      pxy: c.pxy,
      text: c.text,
      match: matchClauseLocally(c.text, track, libOrProject, Boolean(c.pxy))
    }));

    const allPassed =
      clauseMatches.length > 0 && clauseMatches.every((cm) => cm.match.decision === 'AUTO_PASS');

    const candMap = new Map();
    for (const cm of clauseMatches) {
      for (const cand of cm.match.topCandidates || []) {
        const prev = candMap.get(cand.id);
        if (!prev || cand.score > prev.score) {
          candMap.set(cand.id, cand);
        }
      }
    }
    const top5Candidates = Array.from(candMap.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const guards = Array.from(new Set(clauseMatches.flatMap((cm) => cm.match.guards || [])));

    const rows = clauseMatches.map((cm) => ({
      boxId: box.boxId,
      pxy: cm.pxy,
      labelId: cm.match.labelId,
      partName: cm.match.slots.partName,
      posRef: cm.match.slots.posRef || 'NONE',
      qty: cm.match.slots.qty,
      polarity: cm.match.slots.polarity,
      customVi: cm.match.labelId === 'CUSTOM' ? precleanVietnameseRaw(cm.text) : ''
    }));

    const rec = {
      boxId: box.boxId,
      track,
      decision: allPassed ? 'AUTO_PASS' : 'NEED_COPILOT',
      guards,
      clauseMatches,
      rows,
      top5Candidates
    };
    boxResults.set(box.boxId, rec);

    if (allPassed) {
      autoPassed.push(rec);
    } else {
      needCopilot.push(rec);
      needCopilotByTrack[track].push({ box, analysis: rec });
    }
  }

  const total = (extractedBoxes || []).length;
  const autoPassRate = total > 0 ? Number(((autoPassed.length / total) * 100).toFixed(1)) : 0;

  return {
    summary: {
      total,
      autoPassCount: autoPassed.length,
      needCopilotCount: needCopilot.length,
      autoPassRate,
      needByTrackCounts: Object.fromEntries(
        COPILOT_TRACK_ORDER.map((t) => [t, needCopilotByTrack[t].length])
      )
    },
    autoPassed,
    needCopilot,
    needCopilotByTrack,
    boxResults
  };
}

function cleanCellValue(val = '', fallback = '') {
  const s = String(val || '').trim();
  if (!s || /^(-+|–|—|none|null|n\/a|không|trống)$/i.test(s)) {
    return fallback;
  }
  return s;
}

/**
 * Parse 8-column Copilot output pasted as Markdown pipe table OR Tab-separated Excel rows:
 * `BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi`
 * (Also gracefully parses legacy 9-column rows if pasted, discarding toolSpec & raw PCB coordinates!)
 */
export function parseCopilotTableOutput(rawText = '') {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n');
  const rows = [];
  const byBoxId = new Map();
  const warnings = [];

  for (let i = 0; i < lines.length; i += 1) {
    const rawLine = lines[i].trim();
    if (!rawLine) continue;
    if (rawLine.startsWith('```')) continue;

    let cols = [];
    if (rawLine.includes('|')) {
      if (/^\|?[\s:|-]+\|?$/.test(rawLine) && rawLine.includes('-')) continue;
      cols = rawLine
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
    } else if (rawLine.includes('\t')) {
      cols = rawLine.split('\t').map((c) => c.trim());
    } else {
      continue;
    }

    if (cols.length < 3) continue;
    if (/^box\s*id$/i.test(cols[0]) || /^label[_\s]*id$/i.test(cols[2] || '')) continue;

    const boxId = String(cols[0] || '').trim();
    if (!boxId) continue;

    const pxy = cleanCellValue(cols[1] || '', '').replace(/[()（）]/g, '').trim();
    const labelId = String(cols[2] || '').trim().toUpperCase();
    const partName = cleanCellValue(cols[3] || '', '');

    // Detect clean 8-column schema vs legacy 9-column schema
    const isLegacy9Col = cols.length >= 9;
    const rawPosOrLoc = cleanCellValue(cols[4] || '', '').toUpperCase();
    const qtyRaw = cleanCellValue(cols[5] || '', '');
    const qtyNum = Number(qtyRaw);
    const qty = Number.isFinite(qtyNum) && qtyNum >= 1 ? Math.round(qtyNum) : 1;
    const polarity = cleanCellValue(cols[6] || '', 'NONE').toUpperCase() || 'NONE';
    const customVi = cleanCellValue(isLegacy9Col ? cols[8] || '' : cols[7] || '', '');

    let posRef = 'NONE';
    if (VALID_POS_REFS.has(rawPosOrLoc)) {
      posRef = rawPosOrLoc;
    } else if (rawPosOrLoc && qty >= 2) {
      posRef = 'QTY_POS';
    } else if (rawPosOrLoc) {
      posRef = 'MARKED';
    }

    if (!labelId) {
      warnings.push(`Dòng ${i + 1} (${boxId}): thiếu Label_ID.`);
      continue;
    }

    const rowObj = {
      boxId,
      pxy,
      labelId,
      partName,
      posRef,
      qty,
      polarity,
      customVi
    };
    rows.push(rowObj);
    if (!byBoxId.has(boxId)) byBoxId.set(boxId, []);
    byBoxId.get(boxId).push(rowObj);
  }

  return { rows, byBoxId, warnings };
}

function normalizeTokenForCompare(str = '') {
  return String(str || '')
    .toLowerCase()
    .replace(/\s+/g, '');
}

function isProtectedTokenPresent(token = '', compiledVi = '') {
  const tokNorm = normalizeTokenForCompare(token);
  const outNorm = normalizeTokenForCompare(compiledVi);
  if (!tokNorm) return true;
  if (outNorm.includes(tokNorm)) return true;

  if (token === '(-)' && /(?:\(-\)|vạch\s+trắng|cực\s+âm)/i.test(compiledVi)) return true;
  if (token === '(+/-)' && /(?:\(\+\/-\)|đúng\s+cực|phân\s+cực)/i.test(compiledVi)) return true;

  if (/^\d+$/.test(token)) {
    const numRe = new RegExp(`(?<!\\d)${token}(?!\\d)`);
    if (numRe.test(compiledVi)) return true;
  }
  return false;
}

function detectLeakedVietnameseWords(text = '') {
  if (!text) return [];
  const matches = text.match(VI_DIACRITIC_WORD_RE) || [];
  const unique = [];
  const seen = new Set();
  for (const m of matches) {
    const clean = m.trim();
    const key = clean.toLowerCase();
    if (clean.length >= 2 && !seen.has(key)) {
      seen.add(key);
      unique.push(clean);
    }
  }
  return unique;
}

function detectTraditionalChineseChars(zhText = '') {
  const hits = [];
  const seen = new Set();
  for (const ch of String(zhText || '')) {
    if (TRAD_TO_SIMP_ZH_MAP[ch] && !seen.has(ch)) {
      seen.add(ch);
      hits.push({ trad: ch, simp: TRAD_TO_SIMP_ZH_MAP[ch] });
    }
  }
  return hits;
}

export function normalizeTraditionalToSimplifiedZh(zhText = '') {
  let out = '';
  for (const ch of String(zhText || '')) {
    out += TRAD_TO_SIMP_ZH_MAP[ch] || ch;
  }
  return out;
}

function upperFirst(str = '', lang = 'vi') {
  if (!str || lang === 'zh') return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Compile one list of structured 8-column rows (for a single BoxID) into deterministic trilingual lines (`vi`, `en`, `zh`).
 */
export function compileRowsForBox(rows = [], originalBox = {}, libOrProject = null) {
  const validIds = new Set(getAllEffectiveActionLabels(libOrProject).map((l) => l.id));
  const invalidLabelIds = [];
  let usedCustom = false;

  const langClauses = { vi: [], en: [], zh: [] };

  for (const row of rows || []) {
    const pxy = String(row.pxy || '').trim();
    const lid = String(row.labelId || '').trim().toUpperCase();

    if (lid === 'CUSTOM') {
      usedCustom = true;
      const customVi = dedupePhraseOverlap(
        String(row.customVi || precleanVietnameseRaw(originalBox.rawVi || '')).trim(),
        'vi'
      ).replace(/[.。]+$/, '');
      const fallbackEn = originalBox.oldEn
        ? String(originalBox.oldEn).trim().replace(/[.。]+$/, '')
        : localizeTermForLang(customVi, 'en', libOrProject);
      const fallbackZh = originalBox.oldZh
        ? String(originalBox.oldZh).trim().replace(/[.。]+$/, '')
        : localizeTermForLang(customVi, 'zh', libOrProject);

      if (customVi) {
        langClauses.vi.push({ text: upperFirst(customVi, 'vi'), pxy });
        langClauses.en.push({ text: upperFirst(fallbackEn, 'en'), pxy });
        langClauses.zh.push({ text: fallbackZh, pxy });
      }
      continue;
    }

    if (!validIds.has(lid)) {
      invalidLabelIds.push(lid);
      continue;
    }

    const labelDef = findActionLabelById(lid, libOrProject);
    const virtualSub = {
      actionLabelId: labelDef.id,
      textEmpty: false,
      params: {
        partName: row.partName || '',
        posRef: VALID_POS_REFS.has(String(row.posRef || '').toUpperCase())
          ? String(row.posRef).toUpperCase()
          : 'NONE',
        locations: [],
        qty: Number(row.qty) >= 1 ? Number(row.qty) : 1,
        polarity: row.polarity || 'NONE',
        toolName: labelDef.defaultTool?.name || '',
        toolSpec: ''
      },
      annotations: []
    };

    for (const lg of ['vi', 'en', 'zh']) {
      let c = compileSubMediaClause(virtualSub, lg, libOrProject).replace(/[.。]+$/, '');
      c = dedupePhraseOverlap(c, lg);
      if (c) {
        langClauses[lg].push({ text: upperFirst(c, lg), pxy });
      }
    }
  }

  const byLang = {};
  for (const lg of ['vi', 'en', 'zh']) {
    const items = langClauses[lg];
    if (items.length === 0) {
      byLang[lg] = '';
      continue;
    }
    const parts = items.map((it) => {
      if (!it.pxy) return it.text;
      const tag = lg === 'zh' ? `（${it.pxy}）` : ` (${it.pxy})`;
      return `${it.text}${tag}`;
    });
    byLang[lg] = lg === 'zh' ? `${parts.join('。')}。` : `${parts.join('. ')}.`;
  }

  const activeLangs = resolveActiveLangOrder(libOrProject?.meta);
  const lines = activeLangs
    .map((lg) => ({ lang: lg, text: byLang[lg] || '' }))
    .filter((ln) => ln.text);

  return {
    byLang,
    lines,
    invalidLabelIds,
    usedCustom
  };
}

/**
 * Execute inverted deterministic QA Gate enforcing the 3-Zone MOI Law:
 * - RED (`error`): `INVALID_LABEL_ID`, `PXY_OR_QTY_MISSING`, `FORBIDDEN_CONTENT_LEAK` (BOM PN / Spec / PCB coords leaked!)
 * - YELLOW (`warn`): `VI_LEAK_IN_EN_ZH`, `TRAD_ZH_LEAK`, `CUSTOM_REVIEW`
 * - GREEN (`pass`): `QA_PASS` + `strippedSpecs` / `strippedBomPns` cross-check note for bottom tables.
 */
export function auditCompiledBox(box, compiled, _usedRows = [], _libOrProject = null) {
  const qaFlags = [];
  const missingTokens = [];

  if (compiled.invalidLabelIds.length > 0) {
    qaFlags.push('INVALID_LABEL_ID');
  }

  const protectedTokens = Array.isArray(box.protectedTokens)
    ? box.protectedTokens
    : extractProtectedTokens(box.rawVi || '');
  for (const tok of protectedTokens) {
    if (!isProtectedTokenPresent(tok, compiled.byLang.vi || '')) {
      missingTokens.push(tok);
    }
  }
  if (missingTokens.length > 0) {
    qaFlags.push('PXY_OR_QTY_MISSING');
  }

  // Inverted Law: Flag if BOM PN, equipment specs (`kgf·cm`, `℃`, `VAC`, `g`), or PCB coords (`EC1`, `CN1`, `①②`) leaked!
  const forbiddenLeaks = detectForbiddenContentLeaks(compiled.byLang.vi || '');
  if (forbiddenLeaks.length > 0) {
    qaFlags.push('FORBIDDEN_CONTENT_LEAK');
  }

  const leakedEn = detectLeakedVietnameseWords(compiled.byLang.en || '');
  const leakedZh = detectLeakedVietnameseWords(compiled.byLang.zh || '');
  const leakedViWords = Array.from(new Set([...leakedEn, ...leakedZh]));
  if (leakedViWords.length > 0) {
    qaFlags.push('VI_LEAK_IN_EN_ZH');
  }

  const tradZhChars = detectTraditionalChineseChars(compiled.byLang.zh || '');
  if (tradZhChars.length > 0) {
    qaFlags.push('TRAD_ZH_LEAK');
  }

  if (compiled.usedCustom) {
    qaFlags.push('CUSTOM_REVIEW');
  }

  let severity = 'pass';
  if (
    qaFlags.includes('INVALID_LABEL_ID') ||
    qaFlags.includes('PXY_OR_QTY_MISSING') ||
    qaFlags.includes('FORBIDDEN_CONTENT_LEAK')
  ) {
    severity = 'error';
  } else if (qaFlags.length > 0) {
    severity = 'warn';
  } else {
    qaFlags.push('QA_PASS');
  }

  const notes = extractSpecAndBomNotes(box.rawVi || '');

  return {
    severity,
    qaFlags,
    missingTokens,
    forbiddenLeaks,
    leakedViWords,
    tradZhChars,
    invalidLabelIds: compiled.invalidLabelIds,
    strippedSpecs: notes.strippedSpecs,
    strippedBomPns: notes.strippedBomPns
  };
}

/**
 * Merge Tier-1 local passes + pasted Copilot 8-column rows by `boxId`, compile trilingual output,
 * and run the inverted deterministic QA Gate across every box.
 */
export function compileAndAuditMergedBoxes(
  extractedBoxes = [],
  tier1Result = null,
  copilotRowsOrText = [],
  libOrProject = null
) {
  const parsedCopilot =
    typeof copilotRowsOrText === 'string'
      ? parseCopilotTableOutput(copilotRowsOrText)
      : {
          rows: Array.isArray(copilotRowsOrText) ? copilotRowsOrText : [],
          byBoxId: (() => {
            const m = new Map();
            for (const r of Array.isArray(copilotRowsOrText) ? copilotRowsOrText : []) {
              if (!r?.boxId) continue;
              if (!m.has(r.boxId)) m.set(r.boxId, []);
              m.get(r.boxId).push(r);
            }
            return m;
          })(),
          warnings: []
        };

  const t1 = tier1Result || analyzeExtractedBoxesTier1(extractedBoxes, libOrProject);
  const items = [];
  const compiledMap = new Map();

  let passCount = 0;
  let warnCount = 0;
  let errorCount = 0;
  let pendingCount = 0;

  for (const box of extractedBoxes || []) {
    const t1Rec = t1.boxResults.get(box.boxId);
    const copilotRows = parsedCopilot.byBoxId.get(box.boxId) || null;

    let source = 'PENDING_COPILOT';
    let rows = [];
    if (copilotRows && copilotRows.length > 0) {
      source = 'COPILOT';
      rows = copilotRows;
    } else if (t1Rec && t1Rec.decision === 'AUTO_PASS') {
      source = 'TIER1_AUTO';
      rows = t1Rec.rows;
    }

    if (source === 'PENDING_COPILOT') {
      pendingCount += 1;
      const notes = extractSpecAndBomNotes(box.rawVi || '');
      const pendingItem = {
        boxId: box.boxId,
        sheetName: box.sheetName,
        stationCode: box.stationCode,
        track: t1Rec?.track || box.track || 'AS',
        source,
        rawVi: box.rawVi,
        rows: t1Rec?.rows || [],
        compiled: {
          byLang: { vi: box.rawVi || '', en: box.oldEn || '', zh: box.oldZh || '' },
          lines: [],
          invalidLabelIds: [],
          usedCustom: false
        },
        qa: {
          severity: 'pending',
          qaFlags: ['PENDING_COPILOT'],
          missingTokens: [],
          forbiddenLeaks: [],
          leakedViWords: [],
          tradZhChars: [],
          invalidLabelIds: [],
          strippedSpecs: notes.strippedSpecs,
          strippedBomPns: notes.strippedBomPns
        }
      };
      items.push(pendingItem);
      continue;
    }

    const compiled = compileRowsForBox(rows, box, libOrProject);
    const qa = auditCompiledBox(box, compiled, rows, libOrProject);
    if (qa.severity === 'error') errorCount += 1;
    else if (qa.severity === 'warn') warnCount += 1;
    else passCount += 1;

    const item = {
      boxId: box.boxId,
      sheetName: box.sheetName,
      stationCode: box.stationCode,
      track: t1Rec?.track || box.track || 'AS',
      source,
      rawVi: box.rawVi,
      rows,
      compiled,
      qa
    };
    items.push(item);
    compiledMap.set(box.boxId, item);
  }

  return {
    items,
    compiledMap,
    parseWarnings: parsedCopilot.warnings || [],
    stats: {
      total: items.length,
      passCount,
      warnCount,
      errorCount,
      pendingCount
    }
  };
}
