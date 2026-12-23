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
import {
  MASTER_SHOP_FLOOR_GLOSSARY,
  POS_REF_OPTIONS
} from './copilotKnowledgeData.js';

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];

/**
 * Merge built-in ~130-term `MASTER_SHOP_FLOOR_GLOSSARY` with project-level `customGlossary` overrides.
 * Custom entries override built-in entries having the same normalized Vietnamese key.
 */
export function getEffectiveGlossary(libOrProject = null) {
  const customList = Array.isArray(libOrProject?.customGlossary) ? libOrProject.customGlossary : [];
  const byKey = new Map();

  for (const item of MASTER_SHOP_FLOOR_GLOSSARY) {
    const key = String(item.vi || '').trim().toLowerCase();
    if (!key) continue;
    byKey.set(key, {
      track: item.track || 'AS',
      vi: String(item.vi).trim(),
      zh: String(item.zh || '').trim(),
      en: String(item.en || '').trim(),
      aliases: Array.isArray(item.aliases) ? [...item.aliases] : [],
      isCustom: false
    });
  }

  for (const c of customList) {
    const key = String(c?.vi || '').trim().toLowerCase();
    if (!key) continue;
    const prev = byKey.get(key);
    const aliases = Array.isArray(c.aliases)
      ? c.aliases.map((a) => String(a || '').trim()).filter(Boolean)
      : typeof c.aliases === 'string'
      ? c.aliases.split(/[,;|]+/).map((a) => a.trim()).filter(Boolean)
      : prev?.aliases || [];
    byKey.set(key, {
      track: c.track || prev?.track || 'AS',
      vi: String(c.vi).trim(),
      zh: String(c.zh || prev?.zh || '').trim(),
      en: String(c.en || prev?.en || '').trim(),
      aliases,
      isCustom: true
    });
  }

  return Array.from(byKey.values());
}

/**
 * Flatten effective glossary entries (canonical `vi` + all `aliases`) sorted longest-first
 * so multi-word shop-floor terms match before single-word sub-terms.
 */
function buildSortedGlossaryMatchers(libOrProject = null) {
  const entries = getEffectiveGlossary(libOrProject);
  const pairs = [];
  for (const e of entries) {
    if (e.vi) {
      pairs.push({ pattern: e.vi, zh: e.zh, en: e.en, len: e.vi.length });
    }
    for (const al of e.aliases || []) {
      const cleanAl = String(al || '').trim();
      if (cleanAl) {
        pairs.push({ pattern: cleanAl, zh: e.zh, en: e.en, len: cleanAl.length });
      }
    }
  }
  pairs.sort((a, b) => b.len - a.len);
  return pairs;
}

export function localizeTermForLang(rawTerm = '', lang = 'vi', libOrProject = null) {
  const clean = String(rawTerm || '').trim();
  if (!clean) return '';
  // Strip bilingual parenthetical hints like "Vỏ dưới (Bottom Housing)" -> clean target language
  let text = clean.replace(/\s*\([^)]*[A-Za-z]{3,}[^)]*\)\s*/g, (m) => (lang === 'en' ? m : ' ')).trim();
  if (lang === 'vi') return text;

  const matchers = buildSortedGlossaryMatchers(libOrProject);
  let out = text;
  for (const entry of matchers) {
    const target = entry[lang];
    if (!target) continue;
    const escaped = entry.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'giu');
    if (re.test(out)) {
      out = out.replace(re, target);
    }
  }
  if (lang === 'en') {
    out = out.replace(/\(\s*([^)]+)\s*\)/g, '$1');
  }
  return out.replace(/\s{2,}/g, ' ').trim();
}

/**
 * Collapse duplicated adjacent nouns/verbs generated when a template noun meets a user-provided `partName`
 * (e.g. "bắt vít vít M2.5", "dán tem tem mã vạch", "fasten screw screw", "贴标签条码标签").
 */
export function dedupePhraseOverlap(str = '', lang = 'vi') {
  let out = String(str || '');
  if (!out) return '';

  if (lang === 'zh') {
    out = out
      .replace(/螺丝([^，。；]{0,16}?)螺丝/g, '$1螺丝')
      .replace(/标签([^，。；]{0,12}?)标签/g, '$1标签')
      .replace(/排线([^，。；]{0,12}?)排线/g, '$1排线')
      .replace(/胶带([^，。；]{0,12}?)胶带/g, '$1胶带')
      .replace(/薄膜([^，。；]{0,12}?)薄膜/g, '$1薄膜')
      .replace(/保护膜([^，。；]{0,12}?)保护膜/g, '$1保护膜')
      .replace(/纸箱([^，。；]{0,12}?)纸箱/g, '$1纸箱')
      .replace(/外箱([^，。；]{0,12}?)外箱/g, '$1外箱')
      .replace(/元件\s*([^\u0000-\u007F]{2,})/g, '$1')
      .replace(/物料\s*(下盖|上盖|外壳|镜头模组|面壳|底壳|风扇|喇叭)/g, '$1')
      .replace(/半成品\s*(PCBA组件|PCBA)/g, '$1')
      .replace(/插入PCB\s+([A-Z0-9])/g, '插入 $1')
      .replace(/([\u4E00-\u9FFF]{2,4})\1/g, '$1');
    return out;
  }

  if (lang === 'vi') {
    out = out
      .replace(/\b(vít|cụm|tem|cáp|dây|vỏ|nắp|khay|túi|hộp|thùng|khuôn|bản|màng|keo)\s+\1\b/giu, '$1')
      .replace(/\b(dán|bắt|cắm|lắp|đặt|kiểm|quét|bóc|đóng|gấp|cân)\s+\1\b/giu, '$1')
      .replace(/\bdây\s+dây\s+cáp\b/giu, 'dây cáp')
      .replace(/\bcáp\s+dây\s+cáp\b/giu, 'dây cáp')
      .replace(/\btem\s+tem\s+/giu, 'tem ')
      .replace(/\bvật tư\s+(vỏ|nắp|ống kính|thấu kính|bản mạch|cụm|tụ|biến áp|quạt|loa|phím|con lăn)/giu, '$1')
      .replace(/\blinh kiện\s+(tụ|biến áp|cuộn|điện trở|cầu|ic|mosfet|diode)/giu, (_m, p1) => p1.toLowerCase());
    return out;
  }

  // English
  out = out
    .replace(/\b(screw|screws|label|labels|cable|tape|film|box|carton|bag|jig|fixture|cover|housing|part|module)\s+\1\b/gi, '$1')
    .replace(/\b(install|insert|attach|fasten|apply|connect|scan|peel|fold|weigh|pack)\s+\1\b/gi, '$1')
    .replace(/\blabel\s+([a-z0-9-]+\s+)?label\b/gi, (_m, mid) => `${mid || ''}label`.trim())
    .replace(/\bcable\s+([a-z0-9-]+\s+)?cable\b/gi, (_m, mid) => `${mid || ''}cable`.trim())
    .replace(/\btape\s+([a-z0-9-]+\s+)?tape\b/gi, (_m, mid) => `${mid || ''}tape`.trim())
    .replace(/\bfilm\s+([a-z0-9-]+\s+)?film\b/gi, (_m, mid) => `${mid || ''}film`.trim())
    .replace(/\bbox\s+([a-z0-9-]+\s+)?box\b/gi, (_m, mid) => `${mid || ''}box`.trim())
    .replace(/\bcarton\s+([a-z0-9-]+\s+)?carton\b/gi, (_m, mid) => `${mid || ''}carton`.trim())
    .replace(/\b(component|polarized part|part)\s+(electrolytic capacitor|capacitor|pulse transformer|transformer|choke coil|inductor|resistor|fuse|busbar|heatsink)/gi, '$2');
  return out;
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
    .replace(/\bFasten\s+screw\s+at\s+([2-9]|\d{2,})\s+positions\b/g, 'Fasten screws at $1 positions')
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
  processed = dedupePhraseOverlap(processed, lang);
  if (lang === 'zh') {
    processed = processed
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([，。；：、）】])/g, '$1')
      .replace(/([（【])\s+/g, '$1')
      .replace(/([\u4E00-\u9FFF])\s+([\u4E00-\u9FFF])/g, '$1$2')
      .trim();
  } else {
    processed = processed
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;:)\]])/g, '$1')
      .replace(/([(\[])\s+/g, '$1')
      .trim();
    if (lang === 'en') {
      processed = normalizeEnglishNumberAgreement(processed);
      processed = dedupePhraseOverlap(processed, 'en');
    }
  }

  return processed;
}

function upperFirstSentence(str = '', lang = 'vi') {
  if (!str || lang === 'zh') return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

/**
 * Resolve clean trilingual visual position pointer (`posText`) from explicit `sub.params.posRef`
 * or drawn photo annotations (`SEQ_PIN` / `REGION_BOX`) — NEVER printing raw PCB codes (`EC1`, `CN1`, `U5`, `①②`).
 */
export function resolveVisualPosText(sub, eff, lang = 'vi') {
  const rawPosRef = String(sub?.params?.posRef || '').trim().toUpperCase();
  const qtyNum = Number(eff?.qtyNumeric) || 1;

  if (rawPosRef && rawPosRef !== 'NONE' && POS_REF_OPTIONS[rawPosRef]) {
    if (rawPosRef === 'QTY_POS') {
      if (qtyNum >= 2) {
        return POS_REF_OPTIONS.QTY_POS.text[lang].replace('{qty}', String(qtyNum));
      }
      return POS_REF_OPTIONS.MARKED.text[lang];
    }
    return POS_REF_OPTIONS[rawPosRef].text[lang] || '';
  }

  // Automatic visual pointer when IE draws annotations directly on MOIStudio canvas (zero raw codes in prose)
  const anns = Array.isArray(sub?.annotations) ? sub.annotations : [];
  const hasSeqPins = anns.some((a) => a.type === 'SEQ_PIN');
  const hasBoxes = anns.some((a) => a.type === 'REGION_BOX');

  if (hasSeqPins) {
    if (qtyNum >= 2) {
      return POS_REF_OPTIONS.QTY_POS.text[lang].replace('{qty}', String(qtyNum));
    }
    return POS_REF_OPTIONS.SEQ_NUM.text[lang];
  }
  if (hasBoxes || (eff?.locationsList?.length || 0) > 0) {
    const count = Math.max(eff?.locationsList?.length || 0, qtyNum);
    if (count >= 2) {
      return POS_REF_OPTIONS.QTY_POS.text[lang].replace('{qty}', String(count));
    }
    return POS_REF_OPTIONS.MARKED.text[lang];
  }
  return '';
}

export function compileSubMediaClause(sub, lang = 'vi', libOrProject = null) {
  if (!sub || isEmptyActionLabel(sub)) return '';
  const labelDef = findActionLabelById(sub.actionLabelId, libOrProject);
  if (!labelDef || labelDef.isSpecialEmpty) return '';
  const eff = resolveEffectiveSubParams(sub);
  const polMap = getEffectivePolarityOptions(libOrProject);
  const polObj = polMap[eff.polarityId] || polMap.NONE;
  const polarityText = polObj.text?.[lang] || '';

  const posText = resolveVisualPosText(sub, eff, lang);
  const posAlreadyHasQty = /\b\d+\b/.test(posText) || /\d/.test(posText);

  // Strictly enforce MOI 3-Zone Separation Law:
  // - partCode  -> ONLY bottom BOM PN table (never in TextBox prose)
  // - toolSpec  -> ONLY bottom Tool/Equipment Spec column (never in TextBox prose)
  // - locations -> ONLY visual callouts on photo (prose uses clean `posText` like "tại 2 vị trí" / "tại vị trí đánh dấu vàng")
  const vars = {
    locations: '',
    posText,
    partCode: '',
    partName: localizeTermForLang(eff.partName, lang, libOrProject),
    // Avoid double-counting ("bắt 2 vít tại 2 vị trí" -> "bắt vít tại 2 vị trí")
    qty: posAlreadyHasQty ? '' : eff.qty,
    polarityText,
    toolName: localizeTermForLang(eff.toolName, lang, libOrProject),
    toolSpec: ''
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
