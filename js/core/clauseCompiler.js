/**
 * clauseCompiler.js
 * Deterministic Trilingual Clause Compiler (VI / ZH 简体 / EN):
 * - Accuracy & Brevity First: direct imperative factory instructions, zero filler words
 * - NO "1. / 2. / 3." step number prefixes inside content boxes
 * - NO red warning (※) lines inside content boxes
 * - NO BOM Part Codes ({partCode}) inside operation sentences (aggregated solely into bottom BOM PN table)
 * - Suppresses redundant quantity "1" in prose (only emits {qty} when qty >= 2, while preserving qtyNumeric >= 1 for BOM & C.T.)
 * - Crisp period-separated multi-photo P.X.1 / P.X.2 fusion matching factory reference (`... (P.1.1). ... (P.1.2).`)
 */

import {
  resolveActiveLangOrder,
  getEffectivePolarityOptions,
  findActionLabelById,
  isEmptyActionLabel
} from './labelRegistry.js';

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];

/**
 * Built-in electronics shop-floor glossary (sorted longest-first) so Vietnamese material/tool names
 * entered once by IE engineers translate cleanly into ZH & EN without leaking mixed languages!
 */
const SHOP_FLOOR_TERM_DICT = [
  { vi: 'tô vít điện', zh: '电动起子', en: 'electric driver' },
  { vi: 'súng quét mã vạch', zh: '扫码枪', en: 'barcode scanner' },
  { vi: 'súng quét mã', zh: '扫码枪', en: 'barcode scanner' },
  { vi: 'súng bắn keo', zh: '点胶枪', en: 'glue dispenser' },
  { vi: 'mỏ hàn nhiệt', zh: '恒温烙铁', en: 'soldering iron' },
  { vi: 'khuôn hàn sóng', zh: '过炉治具', en: 'wave carrier' },
  { vi: 'jig lắp ráp', zh: '组装治具', en: 'assembly jig' },
  { vi: 'jig đo kiểm', zh: '测试治具', en: 'test fixture' },
  { vi: 'pad tản nhiệt', zh: '导热垫', en: 'thermal pad' },
  { vi: 'kem tản nhiệt', zh: '散热膏', en: 'thermal paste' },
  { vi: 'miếng tản nhiệt', zh: '导热垫', en: 'thermal pad' },
  { vi: 'thanh đồng', zh: '铜排', en: 'busbar' },
  { vi: 'tản nhiệt', zh: '散热片', en: 'heatsink' },
  { vi: 'biến áp xung', zh: '脉冲变压器', en: 'pulse transformer' },
  { vi: 'biến áp', zh: '变压器', en: 'transformer' },
  { vi: 'cuộn lọc', zh: '滤波电感', en: 'choke coil' },
  { vi: 'cuộn cảm', zh: '电感', en: 'inductor' },
  { vi: 'tụ hóa', zh: '电解电容', en: 'electrolytic capacitor' },
  { vi: 'tụ điện', zh: '电容', en: 'capacitor' },
  { vi: 'cầu chỉnh lưu', zh: '整流桥', en: 'bridge rectifier' },
  { vi: 'điện trở', zh: '电阻', en: 'resistor' },
  { vi: 'cầu chì', zh: '保险丝', en: 'fuse' },
  { vi: 'nắp chắn rf', zh: '屏蔽罩', en: 'RF shield cover' },
  { vi: 'lồng chắn sóng', zh: '屏蔽罩', en: 'RF shield' },
  { vi: 'cáp fpc', zh: 'FPC排线', en: 'FPC ribbon cable' },
  { vi: 'dây nguồn', zh: '电源线', en: 'power cord' },
  { vi: 'cáp nguồn', zh: '电源线', en: 'power cable' },
  { vi: 'dây cáp', zh: '排线', en: 'cable' },
  { vi: 'giắc cắm', zh: '插座', en: 'connector' },
  { vi: 'anten', zh: '天线', en: 'antenna' },
  { vi: 'ống kính', zh: '镜头模组', en: 'lens module' },
  { vi: 'thấu kính', zh: '透镜', en: 'optical lens' },
  { vi: 'gioăng cao su', zh: '硅胶防水圈', en: 'silicone gasket' },
  { vi: 'gioăng chống nước', zh: '防水胶圈', en: 'waterproof O-ring' },
  { vi: 'tấm mylar', zh: '绝缘麦拉片', en: 'insulator Mylar' },
  { vi: 'băng keo nhiệt', zh: '高温胶带', en: 'high-temp tape' },
  { vi: 'keo rtv', zh: 'RTV硅胶', en: 'RTV adhesive' },
  { vi: 'quạt tản nhiệt', zh: '散热风扇', en: 'cooling fan' },
  { vi: 'quạt', zh: '风扇', en: 'fan' },
  { vi: 'loa', zh: '喇叭', en: 'speaker' },
  { vi: 'con lăn', zh: '滚轮', en: 'scroll wheel' },
  { vi: 'nút bấm', zh: '按键', en: 'button' },
  { vi: 'phím bấm', zh: '键帽', en: 'keycap' },
  { vi: 'đệm chân', zh: '脚垫', en: 'footpad' },
  { vi: 'vỏ dưới', zh: '下盖', en: 'bottom cover' },
  { vi: 'vỏ trên', zh: '上盖', en: 'top cover' },
  { vi: 'nắp dưới', zh: '下盖', en: 'bottom cover' },
  { vi: 'nắp trên', zh: '上盖', en: 'top cover' },
  { vi: 'cụm pcba', zh: 'PCBA组件', en: 'PCBA module' },
  { vi: 'bản mạch', zh: 'PCBA', en: 'PCBA' },
  { vi: 'tem mã vạch', zh: '条码标签', en: 'barcode label' },
  { vi: 'tem thông số', zh: '铭牌标签', en: 'rating label' },
  { vi: 'túi esd', zh: '防静电袋', en: 'ESD bag' },
  { vi: 'hộp màu', zh: '彩盒', en: 'gift box' },
  { vi: 'thùng carton', zh: '外箱', en: 'outer carton' },
  { vi: 'sách hdsd', zh: '说明书', en: 'user manual' },
  { vi: 'vít', zh: '螺丝', en: 'screw' }
];

export function localizeTermForLang(rawTerm = '', lang = 'vi') {
  const clean = String(rawTerm || '').trim();
  if (!clean) return '';
  // Strip bilingual parenthetical hints like "Vỏ dưới (Bottom Housing)" -> clean target language
  let text = clean.replace(/\s*\([^)]*[A-Za-z]{3,}[^)]*\)\s*/g, (m) => (lang === 'en' ? m : ' ')).trim();
  if (lang === 'vi') return text;

  let out = text;
  for (const entry of SHOP_FLOOR_TERM_DICT) {
    const escaped = entry.vi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
    if (re.test(out)) {
      out = out.replace(re, entry[lang]);
    }
  }
  if (lang === 'en') {
    out = out.replace(/\(\s*([^)]+)\s*\)/g, '$1');
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

export function toCircledNumber(n) {
  const idx = Number(n) - 1;
  return idx >= 0 && idx < CIRCLED_NUMS.length ? CIRCLED_NUMS[idx] : `(${n})`;
}

/**
 * Derive effective locations & quantity from explicit params + drawn canvas annotations.
 */
export function resolveEffectiveSubParams(sub) {
  const rawLocs = Array.isArray(sub.params?.locations)
    ? sub.params.locations
    : String(sub.params?.locations || '')
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);

  const boxLabels = (sub.annotations || [])
    .filter((a) => a.type === 'REGION_BOX' && a.label && String(a.label).trim())
    .map((a) => String(a.label).trim());

  const seqPins = (sub.annotations || [])
    .filter((a) => a.type === 'SEQ_PIN')
    .sort((a, b) => (a.num || 0) - (b.num || 0))
    .map((a) => toCircledNumber(a.num || 1));

  let mergedLocs = [...rawLocs];
  for (const lbl of boxLabels) {
    if (!mergedLocs.includes(lbl)) mergedLocs.push(lbl);
  }
  if (mergedLocs.length === 0 && seqPins.length > 0) {
    mergedLocs = [seqPins.join('→')];
  }

  const locationsText = mergedLocs.join(', ');
  let qtyNum = Number(sub.params?.qty);
  if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
    qtyNum = Math.max(1, rawLocs.length || boxLabels.length || seqPins.length || 1);
  } else if (qtyNum === 1 && (rawLocs.length > 1 || boxLabels.length > 1 || seqPins.length > 1)) {
    qtyNum = Math.max(rawLocs.length, boxLabels.length, seqPins.length);
  }

  return {
    locationsList: mergedLocs,
    locations: locationsText,
    partCode: String(sub.params?.partCode || '').trim(),
    partName: String(sub.params?.partName || '').trim(),
    // Only emit quantity in instruction prose when >= 2 (avoids redundant "1" / "1 pcs" clutter)
    qty: qtyNum > 1 ? String(qtyNum) : '',
    qtyNumeric: qtyNum,
    polarityId: sub.params?.polarity || 'NONE',
    toolName: String(sub.params?.toolName || '').trim(),
    toolSpec: String(sub.params?.toolSpec || '').trim()
  };
}

function normalizeEnglishNumberAgreement(str) {
  return str
    .replace(/\bscrew\s+screw\b/gi, 'screw')
    .replace(/\bscrews\s+screw\b/gi, 'screws')
    .replace(/\bmaterial\s+(bottom cover|top cover|PCBA|lens module|optical lens|RF shield)/gi, '$1')
    .replace(/\bsub-assembly\s+(PCBA module|PCBA)/gi, '$1')
    .replace(/\bscrew\s+([^\s,;]+)\s+screws?\b/gi, '$1 screw')
    .replace(/\b([2-9]|\d{2,})\s+screws?\s+(M\d[^\s,;]*)/gi, '$1 $2 screws')
    .replace(/\bscrew\s+(M\d[^\s,;]*)/gi, '$1 screw')
    .replace(/\b([2-9]|\d{2,})\s+([^\s,;]+)\s+screw\b/gi, '$1 $2 screws')
    .replace(/\b([2-9]|\d{2,})\s+(electrolytic capacitor|capacitor|pulse transformer|transformer|choke coil|inductor|resistor)\b/gi, '$1 $2s')
    .replace(/\b([2-9]|\d{2,})\s+polarized part\b/gi, '$1 polarized parts')
    .replace(/\b([2-9]|\d{2,})\s+component\b/gi, '$1 components')
    .replace(/\b([2-9]|\d{2,})\s+part\b/gi, '$1 parts')
    .replace(/\b([2-9]|\d{2,})\s+screw\b/gi, '$1 screws')
    .replace(/\b([2-9]|\d{2,})\s+clamp\b/gi, '$1 clamps')
    .replace(/\b([2-9]|\d{2,})\s+accessory\b/gi, '$1 accessories')
    .replace(/\b(Fasten|Lock)\s+(screws|clamps)\b/g, (_m, v, n) => {
      return `${v} ${n === 'screws' ? 'screw' : 'clamp'}`;
    });
}

/**
 * Evaluate conditional [[ ... {var} ... ]] blocks AND plain {var} placeholders safely,
 * ensuring user-edited templates always coordinate cleanly.
 */
export function interpolateConditionalTemplate(template = '', vars = {}, lang = 'vi') {
  if (!template) return '';

  // 1. Evaluate [[ ... ]] optional blocks
  let processed = template.replace(/\[\[([\s\S]*?)\]\]/g, (_match, inner) => {
    const tokens = [...inner.matchAll(/\{\s*([a-zA-Z0-9_]+)\s*\}/g)].map((m) => m[1]);
    if (tokens.length === 0) return inner;
    const allPresent = tokens.every((tk) => {
      const val = vars[tk];
      return val !== undefined && val !== null && String(val).trim() !== '';
    });
    if (!allPresent) return '';
    return inner.replace(/\{\s*([a-zA-Z0-9_]+)\s*\}/g, (_m2, tk) => String(vars[tk] ?? '').trim());
  });

  // 2. Replace any direct {var} tokens outside [[ ... ]]
  processed = processed.replace(/\{\s*([a-zA-Z0-9_]+)\s*\}/g, (_m, tk) => String(vars[tk] ?? '').trim());

  // 3. Strip truly empty brackets/parentheses left behind when optional variables are omitted
  //    (Never strip polarity signs like (-), (+), or (+/-)!)
  processed = processed
    .replace(/\(\s*[:：]?\s*\)/g, '')
    .replace(/（\s*[:：]?\s*）/g, '')
    .replace(/\[\s*[:：]?\s*\]/g, '')
    .replace(/【\s*[:：]?\s*】/g, '');

  // 4. Strip any accidental leading "1. ", "2. " numbering if user pasted numbered text into template
  processed = processed.replace(/^\s*\d+\s*[.)、]\s*/, '');

  // 5. Clean whitespace, adjacent duplicate nouns (e.g. "vít Vít M2.5" / "螺丝M2.5螺丝") & punctuation
  if (lang === 'zh') {
    processed = processed
      .replace(/螺丝([^，。；]{0,16}?)螺丝/g, '$1螺丝')
      .replace(/元件\s*([^\u0000-\u007F]{2,})/g, '$1')
      .replace(/物料\s*(下盖|上盖|外壳|镜头模组)/g, '$1')
      .replace(/半成品\s*(PCBA组件|PCBA)/g, '$1')
      .replace(/插入PCB\s+([A-Z0-9])/g, '插入 $1')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([，。；：、）】])/g, '$1')
      .replace(/([（【])\s+/g, '$1')
      .replace(/([\u4E00-\u9FFF])\s+([\u4E00-\u9FFF])/g, '$1$2')
      .trim();
  } else {
    if (lang === 'vi') {
      processed = processed
        .replace(/\bvít\s+vít\b/gi, 'vít')
        .replace(/\bcụm\s+cụm\b/gi, 'cụm')
        .replace(/\bvật tư\s+(vỏ|nắp|ống kính|thấu kính|bản mạch|cụm)/gi, '$1')
        .replace(/\blinh kiện\s+(tụ|biến áp|cuộn|điện trở|cầu)/gi, (m, p1) => p1.toLowerCase());
    }
    processed = processed
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;:)\]])/g, '$1')
      .replace(/([(\[])\s+/g, '$1')
      .trim();
    if (lang === 'en') {
      processed = processed.replace(/\b(component|polarized part|part)\s+(electrolytic capacitor|capacitor|pulse transformer|transformer|choke coil|inductor|resistor|fuse|busbar|heatsink)/gi, '$2');
      processed = normalizeEnglishNumberAgreement(processed);
    }
  }

  return processed;
}

function upperFirstSentence(str = '', lang = 'vi') {
  if (!str || lang === 'zh') return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function compileSubMediaClause(sub, lang = 'vi', libOrProject = null) {
  if (!sub || isEmptyActionLabel(sub)) return '';
  const labelDef = findActionLabelById(sub.actionLabelId, libOrProject);
  if (!labelDef || labelDef.isSpecialEmpty) return '';
  const eff = resolveEffectiveSubParams(sub);
  const polMap = getEffectivePolarityOptions(libOrProject);
  const polObj = polMap[eff.polarityId] || polMap.NONE;
  const polarityText = polObj.text?.[lang] || '';

  // Never emit BOM Part Code (partCode) inside operation Floating TextBox instructions;
  // partCode is exclusively aggregated into the bottom BOM PN table.
  const vars = {
    locations: eff.locations,
    partCode: '',
    partName: localizeTermForLang(eff.partName, lang),
    qty: eff.qty,
    polarityText,
    toolName: localizeTermForLang(eff.toolName, lang),
    toolSpec: eff.toolSpec
  };

  const tpl = labelDef.templates?.[lang] || labelDef.templates?.vi || '';
  return interpolateConditionalTemplate(tpl, vars, lang);
}

/**
 * Fuse multi-image P.X.1 / P.X.2 clauses according to grouped TextBox rules:
 * - 0 active TextBoxes (all Empty): returns '' -> no Floating TextBox rendered underneath
 * - 1 active TextBox across >=2 grouped photos: stretches 1 TextBox beneath all photos & appends
 *   combined reference `(P.X.1, P.X.2, ...)` at the end of the instruction
 * - >=2 active TextBoxes: merges clauses in order, matching each action to its `(P.X.Y)` photo reference
 *   (attaching any intermediate Empty photo's P.X.Y to its partner action so no photo is orphaned).
 */
function fuseSubClausesForLang(step, lang = 'vi', libOrProject = null) {
  const subs = (step.subItems || []).filter((s) => s.role !== 'OK_SAMPLE' && s.role !== 'NG_SAMPLE');
  if (subs.length === 0) return '';

  if (subs.length === 1) {
    const c1 = compileSubMediaClause(subs[0], lang, libOrProject).replace(/[.。]+$/, '');
    if (!c1) return '';
    const endDot = lang === 'zh' ? '。' : '.';
    return `${upperFirstSentence(c1, lang)}${endDot}`;
  }

  const entries = subs.map((sub, idx) => {
    const pxy = sub.pxyCode || `P.${step.stepNo}.${idx + 1}`;
    const isInsetRole =
      !isEmptyActionLabel(sub) && (sub.role === 'DETAIL_INSET' || sub.role === 'OK_NG_COMPARE');
    const rawClause = isInsetRole
      ? ''
      : compileSubMediaClause(sub, lang, libOrProject).replace(/[.。]+$/, '');
    return { sub, idx, pxy, isInsetRole, rawClause };
  });

  const activeClauseEntries = entries.filter((e) => e.rawClause !== '');
  if (activeClauseEntries.length === 0) {
    return '';
  }

  const hasInsetRole = entries.some((e) => e.isInsetRole);

  // Case B: Grouped Step with ONLY 1 TextBox -> reference ALL P.X.1, P.X.2, ... at the end!
  if (activeClauseEntries.length === 1 && !hasInsetRole) {
    const allPxy = entries.map((e) => e.pxy).join(', ');
    const tag = lang === 'zh' ? `（${allPxy}）` : ` (${allPxy})`;
    const endDot = lang === 'zh' ? '。' : '.';
    return `${upperFirstSentence(activeClauseEntries[0].rawClause, lang)}${tag}${endDot}`;
  }

  // Case A (and mixed multi-clause + empty groups): >= 2 TextBoxes -> match each clause to its P.X.Y(s)
  const clauseBuckets = [];
  const pendingLeadingPxy = [];

  for (const e of entries) {
    if (e.isInsetRole) {
      if (clauseBuckets.length > 0) {
        const prev = clauseBuckets[clauseBuckets.length - 1];
        if (e.sub.role === 'DETAIL_INSET') {
          prev.suffixes.push(
            lang === 'vi'
              ? ` (chi tiết xem ${e.pxy})`
              : lang === 'zh'
              ? `（细节见 ${e.pxy}）`
              : ` (see detail ${e.pxy})`
          );
        } else if (e.sub.role === 'OK_NG_COMPARE') {
          prev.suffixes.push(
            lang === 'vi'
              ? ` (tiêu chuẩn OK/NG xem ${e.pxy})`
              : lang === 'zh'
              ? `（OK/NG标准见 ${e.pxy}）`
              : ` (OK/NG standard in ${e.pxy})`
          );
        }
      } else {
        pendingLeadingPxy.push(e.pxy);
      }
      continue;
    }

    if (e.rawClause) {
      const pxyRefs = [...pendingLeadingPxy, e.pxy];
      pendingLeadingPxy.length = 0;
      clauseBuckets.push({
        clause: upperFirstSentence(e.rawClause, lang),
        pxyRefs,
        suffixes: []
      });
    } else {
      // Empty sub-photo inside a multi-clause group: attach its P.X.Y to the current active clause (or buffer if leading)
      if (clauseBuckets.length > 0) {
        clauseBuckets[clauseBuckets.length - 1].pxyRefs.push(e.pxy);
      } else {
        pendingLeadingPxy.push(e.pxy);
      }
    }
  }

  if (clauseBuckets.length === 0) return '';

  const sentences = clauseBuckets.map((b) => {
    const pxyJoined = b.pxyRefs.join(', ');
    const tag = lang === 'zh' ? `（${pxyJoined}）` : ` (${pxyJoined})`;
    return `${b.clause}${tag}${b.suffixes.join('')}`;
  });

  if (lang === 'zh') {
    return `${sentences.join('。')}。`;
  }
  return `${sentences.join('. ')}.`;
}

/**
 * Compile Step Trilingual Instructions (strictly clean text: zero "1. 2. 3." prefixes, zero red warnings).
 */
export function compileStepContent(step, project) {
  const activeLangs = resolveActiveLangOrder(project?.meta);

  const instructionsByLang = {};
  for (const lang of ['vi', 'zh', 'en']) {
    if (step.manualTextOverride && step.manualTextOverride[lang] !== undefined) {
      instructionsByLang[lang] = String(step.manualTextOverride[lang])
        .replace(/^\s*\d+\s*[.)、]\s*/, '')
        .trim();
    } else {
      instructionsByLang[lang] = fuseSubClausesForLang(step, lang, project);
    }
  }

  const lines = [];
  for (const lang of activeLangs) {
    const txt = instructionsByLang[lang];
    if (txt) {
      lines.push({ lang, text: txt });
    }
  }

  return {
    stepNo: step.stepNo,
    activeLangs,
    isManualEdited: Boolean(step.manualTextOverride),
    hasTextBox: lines.length > 0,
    instructionsByLang,
    lines
  };
}
