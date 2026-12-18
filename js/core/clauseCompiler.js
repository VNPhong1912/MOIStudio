/**
 * clauseCompiler.js
 * Deterministic Trilingual Clause Compiler (VI / ZH / EN):
 * - NO "1. / 2. / 3." step number prefixes inside content boxes
 * - NO red warning (※) lines inside content boxes
 * - Supports BOTH conditional [[ ... {var} ... ]] blocks AND plain {var} tokens edited by user,
 *   automatically cleaning empty parentheses (), （）, [] when optional variables are omitted.
 * - Multi-SubMedia fusion for P.X.1, P.X.2... across CHAINED_ACTION / DETAIL_INSET / OK_NG_COMPARE
 */

import {
  resolveActiveLangOrder,
  getEffectivePolarityOptions,
  findActionLabelById
} from './labelRegistry.js';

const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];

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

  const hasExplicitQtyContext =
    qtyNum > 1 ||
    Boolean(sub.params?.partCode?.trim()) ||
    Boolean(sub.params?.partName?.trim()) ||
    mergedLocs.length > 0;

  return {
    locationsList: mergedLocs,
    locations: locationsText,
    partCode: String(sub.params?.partCode || '').trim(),
    partName: String(sub.params?.partName || '').trim(),
    qty: hasExplicitQtyContext ? String(qtyNum) : '',
    qtyNumeric: qtyNum,
    polarityId: sub.params?.polarity || 'NONE',
    toolName: String(sub.params?.toolName || '').trim(),
    toolSpec: String(sub.params?.toolSpec || '').trim()
  };
}

/**
 * Evaluate conditional [[ ... {var} ... ]] blocks AND plain {var} placeholders safely,
 * ensuring user-edited templates always coordinate cleanly even if they write plain ({partCode}).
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

  // 3. Strip truly empty brackets/parentheses left behind when user wrote plain ({partCode}) or （{toolSpec}）
  //    (Never strip polarity signs like (-), (+), or (+/-)!)
  processed = processed
    .replace(/\(\s*[:：]?\s*\)/g, '')
    .replace(/（\s*[:：]?\s*）/g, '')
    .replace(/\[\s*[:：]?\s*\]/g, '')
    .replace(/【\s*[:：]?\s*】/g, '');

  // 4. Strip any accidental leading "1. ", "2. " numbering if user pasted numbered text into template
  processed = processed.replace(/^\s*\d+\s*[.)、]\s*/, '');

  // 5. Clean whitespace & punctuation artifacts
  if (lang === 'zh') {
    processed = processed
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([，。；：、）】])/g, '$1')
      .replace(/([（【])\s+/g, '$1')
      .trim();
  } else {
    processed = processed
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+([,.;:)\]])/g, '$1')
      .replace(/([(\[])\s+/g, '$1')
      .trim();
  }

  return processed;
}

function lowerFirstForJoin(str = '', lang = 'vi') {
  if (!str || lang === 'zh') return str;
  if (/^[A-Z0-9]{2,}/.test(str)) return str;
  return str.charAt(0).toLowerCase() + str.slice(1);
}

function upperFirstSentence(str = '', lang = 'vi') {
  if (!str || lang === 'zh') return str;
  return str.charAt(0).toUpperCase() + str.slice(1);
}

export function compileSubMediaClause(sub, lang = 'vi', libOrProject = null) {
  const labelDef = findActionLabelById(sub.actionLabelId, libOrProject);
  const eff = resolveEffectiveSubParams(sub);
  const polMap = getEffectivePolarityOptions(libOrProject);
  const polObj = polMap[eff.polarityId] || polMap.NONE;
  const polarityText = polObj.text?.[lang] || '';

  // Never emit BOM Part Code (partCode) inside operation Floating TextBox instructions;
  // partCode is exclusively aggregated into the bottom BOM PN table.
  const vars = {
    locations: eff.locations,
    partCode: '',
    partName: eff.partName,
    qty: eff.qty,
    polarityText,
    toolName: eff.toolName,
    toolSpec: eff.toolSpec
  };

  const tpl = labelDef.templates?.[lang] || labelDef.templates?.vi || '';
  return interpolateConditionalTemplate(tpl, vars, lang);
}

function fuseSubClausesForLang(step, lang = 'vi', libOrProject = null) {
  const subs = (step.subItems || []).filter((s) => s.role !== 'OK_SAMPLE' && s.role !== 'NG_SAMPLE');
  if (subs.length === 0) return '';

  if (subs.length === 1) {
    const c1 = compileSubMediaClause(subs[0], lang, libOrProject).replace(/[.。]+$/, '');
    if (!c1) return '';
    const endDot = lang === 'zh' ? '。' : '.';
    return `${upperFirstSentence(c1, lang)}${endDot}`;
  }

  // Multi-image step: P.X.1, P.X.2... (NO leading "1. / 2. / 3." prefix)
  const parts = [];
  subs.forEach((sub, idx) => {
    const pxy = sub.pxyCode || `P.${step.stepNo}.${idx + 1}`;
    if (idx === 0) {
      const c0 = compileSubMediaClause(sub, lang, libOrProject).replace(/[.。]+$/, '');
      parts.push(`${upperFirstSentence(c0, lang)} (${pxy})`);
      return;
    }

    if (sub.role === 'DETAIL_INSET') {
      if (lang === 'vi') parts.push(` (chi tiết vị trí / hướng lắp xem ${pxy})`);
      else if (lang === 'zh') parts.push(`（位置及极性细节参照 ${pxy}）`);
      else parts.push(` (see detail view ${pxy})`);
      return;
    }

    if (sub.role === 'OK_NG_COMPARE') {
      if (lang === 'vi') parts.push(` (đối chiếu tiêu chuẩn OK/NG tại ${pxy})`);
      else if (lang === 'zh') parts.push(`（OK/NG品质标准参照 ${pxy}）`);
      else parts.push(` (refer to OK/NG standard in ${pxy})`);
      return;
    }

    // Default: CHAINED_ACTION
    const cy = compileSubMediaClause(sub, lang, libOrProject).replace(/[.。]+$/, '');
    if (lang === 'vi') {
      parts.push(`, sau đó ${lowerFirstForJoin(cy, 'vi')} (${pxy})`);
    } else if (lang === 'zh') {
      parts.push(`，然后${cy} (${pxy})`);
    } else {
      parts.push(`, then ${lowerFirstForJoin(cy, 'en')} (${pxy})`);
    }
  });

  const endDot = lang === 'zh' ? '。' : '.';
  return `${parts.join('')}${endDot}`;
}

/**
 * Compile Step Trilingual Instructions (strictly clean text: zero "1. 2. 3." prefixes, zero red warnings).
 */
export function compileStepContent(step, project) {
  const activeLangs = resolveActiveLangOrder(project?.meta);

  const instructionsByLang = {};
  for (const lang of ['vi', 'zh', 'en']) {
    if (step.manualTextOverride && step.manualTextOverride[lang]) {
      instructionsByLang[lang] = String(step.manualTextOverride[lang]).replace(/^\s*\d+\s*[.)、]\s*/, '').trim();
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
    instructionsByLang,
    lines
  };
}
