/**
 * bomAggregator.js
 * Automatically aggregates Station-level Tools & BOM from all Steps / SubMedia.
 * Pairs items 2-per-row for the bottom-up docked MOI Tools & BOM table.
 */

import { resolveEffectiveSubParams } from './clauseCompiler.js';

export function aggregateStationBomAndTools(station) {
  const toolMap = new Map();
  const bomMap = new Map();

  for (const step of station?.steps || []) {
    for (const sub of step.subItems || []) {
      const eff = resolveEffectiveSubParams(sub);

      // 1. Collect Tool / Fixture
      if (eff.toolName) {
        const toolKey = `${eff.toolName.toUpperCase()}__${eff.toolSpec.toUpperCase()}`;
        if (!toolMap.has(toolKey)) {
          toolMap.set(toolKey, {
            toolName: eff.toolName,
            toolSpec: eff.toolSpec || '-',
            stepRefs: [step.stepNo]
          });
        } else {
          const entry = toolMap.get(toolKey);
          if (!entry.stepRefs.includes(step.stepNo)) entry.stepRefs.push(step.stepNo);
        }
      }

      // 2. Collect Material / BOM Component
      if (eff.partCode || eff.partName) {
        const bomKey = eff.partCode
          ? `PN:${eff.partCode.toUpperCase()}`
          : `NM:${eff.partName.toUpperCase()}`;
        if (!bomMap.has(bomKey)) {
          bomMap.set(bomKey, {
            partCode: eff.partCode || '-',
            partName: eff.partName || (eff.partCode ? 'Linh kiện / Material' : '-'),
            qty: eff.qtyNumeric || 1,
            locations: [...eff.locationsList],
            stepRefs: [step.stepNo]
          });
        } else {
          const entry = bomMap.get(bomKey);
          entry.qty += eff.qtyNumeric || 1;
          if (!entry.partName || entry.partName === 'Linh kiện / Material') {
            if (eff.partName) entry.partName = eff.partName;
          }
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
    remark: b.locations.length > 0 ? b.locations.join(', ') : `Step ${b.stepRefs.join(',')}`
  }));

  // Build 2-items-per-row paired rows (Tools section on top, BOM section on bottom)
  const toolPairedRows = [];
  for (let i = 0; i < tools.length; i += 2) {
    toolPairedRows.push([tools[i], tools[i + 1] || null]);
  }

  const bomPairedRows = [];
  for (let i = 0; i < bom.length; i += 2) {
    bomPairedRows.push([bom[i], bom[i + 1] || null]);
  }

  return {
    tools,
    bom,
    toolPairedRows,
    bomPairedRows,
    totalTableRows:
      (toolPairedRows.length > 0 ? toolPairedRows.length + 1 : 0) +
      (bomPairedRows.length > 0 ? bomPairedRows.length + 1 : 0)
  };
}
