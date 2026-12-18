/**
 * bomAggregator.js
 * Aggregates Station-level Tools (Tool/Equipment | Spec | Chú ý) and
 * 2-items-per-row BOM (BOM PN | Usage | PN Description | Remark) for A7:S54 bottom docking.
 * Only renders tables when actual Tool or BOM items are declared on the Station.
 */

import { resolveEffectiveSubParams } from './clauseCompiler.js';

export function aggregateStationBomAndTools(station) {
  const toolMap = new Map();
  const bomMap = new Map();

  for (const step of station?.steps || []) {
    for (const sub of step.subItems || []) {
      if (sub.role === 'OK_SAMPLE' || sub.role === 'NG_SAMPLE') continue;
      const eff = resolveEffectiveSubParams(sub);
      const toolNote = String(sub.params?.toolNote || '').trim();

      // 1. Collect Tool / Equipment (only when explicitly specified by user or label)
      if (eff.toolName) {
        const toolKey = `${eff.toolName.toUpperCase()}__${eff.toolSpec.toUpperCase()}`;
        if (!toolMap.has(toolKey)) {
          toolMap.set(toolKey, {
            toolName: eff.toolName,
            toolSpec: eff.toolSpec || '',
            toolNote: toolNote || '',
            stepRefs: [step.stepNo]
          });
        } else {
          const entry = toolMap.get(toolKey);
          if (toolNote && !entry.toolNote.includes(toolNote)) {
            entry.toolNote = entry.toolNote ? `${entry.toolNote}; ${toolNote}` : toolNote;
          }
          if (!entry.stepRefs.includes(step.stepNo)) entry.stepRefs.push(step.stepNo);
        }
      }

      // 2. Collect BOM Material
      if (eff.partCode || eff.partName) {
        const bomKey = eff.partCode
          ? `PN:${eff.partCode.toUpperCase()}`
          : `NM:${eff.partName.toUpperCase()}`;
        if (!bomMap.has(bomKey)) {
          bomMap.set(bomKey, {
            partCode: eff.partCode || '',
            partName: eff.partName || '',
            qty: eff.qtyNumeric || 1,
            locations: [...eff.locationsList],
            stepRefs: [step.stepNo]
          });
        } else {
          const entry = bomMap.get(bomKey);
          entry.qty += eff.qtyNumeric || 1;
          if (!entry.partName && eff.partName) entry.partName = eff.partName;
          for (const loc of eff.locationsList) {
            if (!entry.locations.includes(loc)) entry.locations.push(loc);
          }
          if (!entry.stepRefs.includes(step.stepNo)) entry.stepRefs.push(step.stepNo);
        }
      }
    }
  }

  const tools = [...toolMap.values()];
  const bom = [...bomMap.values()].map((b) => ({
    ...b,
    remark: b.locations.length > 0 ? b.locations.join(', ') : ''
  }));

  const bomPairedRows = [];
  for (let i = 0; i < bom.length; i += 2) {
    bomPairedRows.push([bom[i], bom[i + 1] || null]);
  }

  // Exact bottom row count occupied inside A7:S54:
  // Tools section (if tools.length > 0): 1 header row + tools.length rows
  // BOM section (if bomPairedRows.length > 0): 1 header row + bomPairedRows.length rows
  const toolSectionRows = tools.length > 0 ? 1 + tools.length : 0;
  const bomSectionRows = bomPairedRows.length > 0 ? 1 + bomPairedRows.length : 0;

  return {
    tools,
    bom,
    bomPairedRows,
    hasTools: tools.length > 0,
    hasBom: bomPairedRows.length > 0,
    toolSectionRows,
    bomSectionRows,
    totalTableRows: toolSectionRows + bomSectionRows
  };
}
