/**
 * machineLibrary.js
 * Lightweight Inline Machine Registry shared between MOIStudio and FactoryCAD Studio 3D.
 * - Excludes OP-tended Test/semi-auto stations (ICT/FCT, manual solder, semi-auto glue)
 * - Canonical `assetId` is immutable; users freely customize display/input `aliasCode`
 * - Zero GLB/texture payload (~3-4 KB JSON in localStorage)
 */

export const MACHINE_LIB_STORAGE_KEY = 'fc_moi_machine_lib_v1';
export const MACHINE_LIB_CHANNEL = 'fc_moi_machine_lib_sync_v1';

// Block alias collision with OP station code patterns (HI1, TU1, AS1, VI1, T1, P1, A1, OP1...)
export const OP_STATION_PREFIX_RE = /^(HI|TU|AS|VI|IN|PK|OP|ST|T|P|A)\d+$/i;

export const MACHINE_CATEGORIES = [
  { id: 'SOLDER',   label: 'Hàn & Sấy' },
  { id: 'OVEN',     label: 'Lò sấy & Burn-In' },
  { id: 'INSPECT',  label: 'Kiểm tra tự động' },
  { id: 'SMT',      label: 'SMT Inline' },
  { id: 'PROCESS',  label: 'Gia công / Lắp tự động' },
  { id: 'ASSEMBLY', label: 'Phủ keo & Hàn lắp ráp' },
  { id: 'HANDLING', label: 'Khuôn / Cấp phôi / Lật mạch' },
  { id: 'PACKING',  label: 'Đóng gói tự động' },
  { id: 'PACK',     label: 'Co màng & Đóng kiện' },
  { id: 'CUSTOM',   label: 'Máy tùy chỉnh' }
];

// Exact physical lengths (mm) & default cycle times (s) synced from FactoryCAD 103 Asset Contracts
export const DEFAULT_INLINE_MACHINES = [
  {
    assetId: 'MCH_FLUX_SPRAY_01',
    defaultCode: 'FLUX',
    aliasCode: 'FLUX',
    displayName: 'Buồng phun Flux tự động',
    category: 'SOLDER',
    lengthMm: 1100,
    widthMm: 1050,
    defaultCtSec: 3.5,
    builtIn: true
  },
  {
    assetId: 'MCH_WAVE_SOLDER_PTH_01',
    defaultCode: 'WAVE',
    aliasCode: 'WAVE',
    displayName: 'Lò hàn sóng PTH',
    category: 'SOLDER',
    lengthMm: 2580,
    widthMm: 1374,
    defaultCtSec: 8.0,
    builtIn: true
  },
  {
    assetId: 'MCH_REFLOW_OVEN_01',
    defaultCode: 'REFLOW',
    aliasCode: 'REFLOW',
    displayName: 'Lò hàn đối lưu (Reflow)',
    category: 'SOLDER',
    lengthMm: 3600,
    widthMm: 1350,
    defaultCtSec: 12.0,
    builtIn: true
  },
  {
    assetId: 'MCH_CURING_OVEN_01',
    defaultCode: 'CURING',
    aliasCode: 'CURING',
    displayName: 'Lò sấy băng tải (Curing)',
    category: 'SOLDER',
    lengthMm: 2400,
    widthMm: 1050,
    defaultCtSec: 10.0,
    builtIn: true
  },
  {
    assetId: 'VIRTUAL_JIGLOAD_STATION',
    defaultCode: 'JIGLOAD',
    aliasCode: 'JIGLOAD',
    displayName: 'Bộ cấp khuôn & nạp Jig (Jig Loader)',
    category: 'HANDLING',
    lengthMm: 1000,
    widthMm: 800,
    defaultCtSec: 3.0,
    isVirtualJigLoad: true,
    builtIn: true
  },
  {
    assetId: 'VIRTUAL_UNJIG_STATION',
    defaultCode: 'UNJIG',
    aliasCode: 'UNJIG',
    displayName: 'Trạm tháo khuôn & hồi Jig (có OP)',
    category: 'HANDLING',
    lengthMm: 1000,
    widthMm: 800,
    defaultCtSec: 4.0,
    isVirtualUnjig: true,
    hasDefaultOp: true,
    builtIn: true
  },
  {
    assetId: 'MCH_AOI_INLINE_01',
    defaultCode: 'AOI',
    aliasCode: 'AOI',
    displayName: 'Máy kiểm tra quang học AOI',
    category: 'INSPECT',
    lengthMm: 1200,
    widthMm: 1250,
    defaultCtSec: 4.2,
    builtIn: true
  },
  {
    assetId: 'MCH_XRAY_INSPECT_01',
    defaultCode: 'XRAY',
    aliasCode: 'XRAY',
    displayName: 'Máy kiểm tra X-Ray mối hàn',
    category: 'INSPECT',
    lengthMm: 1550,
    widthMm: 1370,
    defaultCtSec: 6.5,
    builtIn: true
  },
  {
    assetId: 'MCH_STENCIL_PRINT_01',
    defaultCode: 'PRINT',
    aliasCode: 'PRINT',
    displayName: 'Máy in kem thiếc (Stencil Printer)',
    category: 'SMT',
    lengthMm: 1300,
    widthMm: 1250,
    defaultCtSec: 5.0,
    builtIn: true
  },
  {
    assetId: 'MCH_PICK_PLACE_01',
    defaultCode: 'PNP',
    aliasCode: 'PNP',
    displayName: 'Máy gắp linh kiện SMT (Pick & Place)',
    category: 'SMT',
    lengthMm: 1800,
    widthMm: 1400,
    defaultCtSec: 7.0,
    builtIn: true
  },
  {
    assetId: 'MCH_DISPENSER_01',
    defaultCode: 'DISP',
    aliasCode: 'DISP',
    displayName: 'Máy điểm keo tự động (Dispenser)',
    category: 'PROCESS',
    lengthMm: 1000,
    widthMm: 920,
    defaultCtSec: 4.0,
    builtIn: true
  },
  {
    assetId: 'MCH_LASER_MARK_01',
    defaultCode: 'LASER',
    aliasCode: 'LASER',
    displayName: 'Máy khắc Laser QR tự động',
    category: 'PROCESS',
    lengthMm: 950,
    widthMm: 950,
    defaultCtSec: 2.5,
    builtIn: true
  },
  {
    assetId: 'MCH_ROUTER_CUT_01',
    defaultCode: 'ROUTER',
    aliasCode: 'ROUTER',
    displayName: 'Máy cắt mạch tự động (Router)',
    category: 'PROCESS',
    lengthMm: 1300,
    widthMm: 1150,
    defaultCtSec: 6.0,
    builtIn: true
  },
  {
    assetId: 'MCH_SCREW_XY_01',
    defaultCode: 'SCREW',
    aliasCode: 'SCREW',
    displayName: 'Máy bắt vít tự động X-Y',
    category: 'PROCESS',
    lengthMm: 1100,
    widthMm: 950,
    defaultCtSec: 4.5,
    builtIn: true
  },
  {
    assetId: 'MCH_SCREW_ROBOT_01',
    defaultCode: 'SCREWRB',
    aliasCode: 'SCREWRB',
    displayName: 'Máy bắt vít cánh tay Robot',
    category: 'PROCESS',
    lengthMm: 1250,
    widthMm: 1050,
    defaultCtSec: 3.8,
    builtIn: true
  },
  {
    assetId: 'JIG_INVERTER_01',
    defaultCode: 'INVERT',
    aliasCode: 'INVERT',
    displayName: 'Trạm lật mạch 180° (Inverter)',
    category: 'HANDLING',
    lengthMm: 840,
    widthMm: 804,
    defaultCtSec: 3.5,
    builtIn: true
  },
  {
    assetId: 'MCH_LOADER_IN_01',
    defaultCode: 'LOADER',
    aliasCode: 'LOADER',
    displayName: 'Máy cấp phôi Input tự động',
    category: 'HANDLING',
    lengthMm: 1200,
    widthMm: 900,
    defaultCtSec: 3.0,
    builtIn: true
  },
  {
    assetId: 'MCH_UNLOADER_OUT_01',
    defaultCode: 'UNLOAD',
    aliasCode: 'UNLOAD',
    displayName: 'Máy thu phôi Output tự động',
    category: 'HANDLING',
    lengthMm: 1200,
    widthMm: 900,
    defaultCtSec: 3.0,
    builtIn: true
  },
  {
    assetId: 'MCH_BUFFER_NG_01',
    defaultCode: 'BUFFER',
    aliasCode: 'BUFFER',
    displayName: 'Bộ đệm & Phân loại NG (Buffer)',
    category: 'HANDLING',
    lengthMm: 800,
    widthMm: 850,
    defaultCtSec: 2.0,
    builtIn: true
  },
  {
    assetId: 'MCH_CHECKWEIGHER_01',
    defaultCode: 'WEIGH',
    aliasCode: 'WEIGH',
    displayName: 'Máy cân kiểm tra (Checkweigher)',
    category: 'PACKING',
    lengthMm: 1180,
    widthMm: 869,
    defaultCtSec: 1.8,
    builtIn: true
  },
  {
    assetId: 'MCH_CASE_SEALER_01',
    defaultCode: 'SEAL',
    aliasCode: 'SEAL',
    displayName: 'Máy dán thùng Carton tự động',
    category: 'PACKING',
    lengthMm: 1480,
    widthMm: 976,
    defaultCtSec: 4.0,
    builtIn: true
  },
  {
    assetId: 'MCH_PALLET_WRAPPER_01',
    defaultCode: 'WRAP',
    aliasCode: 'WRAP',
    displayName: 'Máy quấn màng Pallet tự động',
    category: 'PACKING',
    lengthMm: 2529,
    widthMm: 1580,
    defaultCtSec: 18.0,
    builtIn: true
  },
  {
    assetId: 'MCH_PALLETIZER_01',
    defaultCode: 'PALLETIZ',
    aliasCode: 'PALLETIZ',
    displayName: 'Robot xếp Pallet (Palletizer)',
    category: 'PACKING',
    lengthMm: 2180,
    widthMm: 1390,
    defaultCtSec: 5.5,
    builtIn: true
  },
  {
    assetId: 'MCH_SPI_INLINE_01',
    defaultCode: 'SPI',
    aliasCode: 'SPI',
    displayName: 'Máy SPI 3D',
    category: 'INSPECT',
    lengthMm: 1200,
    widthMm: 1250,
    defaultCtSec: 4.0,
    builtIn: true
  },
  {
    assetId: 'MCH_CONFORMAL_COAT_01',
    defaultCode: 'COAT',
    aliasCode: 'COAT',
    displayName: 'Máy phủ keo',
    category: 'ASSEMBLY',
    lengthMm: 1400,
    widthMm: 1250,
    defaultCtSec: 5.0,
    builtIn: true
  },
  {
    assetId: 'MCH_ULTRASONIC_WELD_01',
    defaultCode: 'UWELD',
    aliasCode: 'UWELD',
    displayName: 'Hàn siêu âm',
    category: 'ASSEMBLY',
    lengthMm: 620,
    widthMm: 720,
    defaultCtSec: 4.5,
    builtIn: true
  },
  {
    assetId: 'MCH_SHRINK_TUNNEL_01',
    defaultCode: 'SHRINK',
    aliasCode: 'SHRINK',
    displayName: 'Lò co màng',
    category: 'PACK',
    lengthMm: 1600,
    widthMm: 850,
    defaultCtSec: 4.0,
    builtIn: true
  },
  {
    assetId: 'MCH_BURNIN_WALKIN_01',
    defaultCode: 'BURNIN_WI',
    aliasCode: 'BURNIN_WI',
    displayName: 'Buồng Burn-In',
    category: 'OVEN',
    lengthMm: 2600,
    widthMm: 2200,
    defaultCtSec: 12.0,
    builtIn: true
  }
];

export function normalizeMachineCode(raw) {
  return String(raw || '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '')
    .slice(0, 16);
}

export function isInlineMachineStation(station) {
  return Boolean(station && (station.kind === 'MACHINE' || station.machineAssetId));
}

export function validateMachineAlias(entries, assetId, nextAliasRaw) {
  const code = normalizeMachineCode(nextAliasRaw);
  if (!code || code.length < 2) {
    return { ok: false, code, error: 'Mã máy phải có ít nhất 2 ký tự (chữ cái / số).' };
  }
  if (OP_STATION_PREFIX_RE.test(code)) {
    return {
      ok: false,
      code,
      error: `Mã "${code}" trùng định dạng trạm OP (HI1, AS1, TU1, T1, P1...). Hãy dùng mã chữ không đánh số trạm OP.`
    };
  }
  const conflict = (entries || []).find(
    (item) =>
      item.assetId !== assetId &&
      (normalizeMachineCode(item.aliasCode) === code || normalizeMachineCode(item.defaultCode) === code)
  );
  if (conflict) {
    return {
      ok: false,
      code,
      error: `Mã "${code}" đã được gán cho máy "${conflict.displayName}" (${conflict.assetId}).`
    };
  }
  return { ok: true, code, error: '' };
}

function readRawStoredLibrary() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(MACHINE_LIB_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed?.entries) ? parsed.entries : Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function loadMachineLibrary() {
  const stored = readRawStoredLibrary();
  const storedByAssetId = new Map();
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (item && typeof item.assetId === 'string' && item.assetId.trim()) {
        storedByAssetId.set(item.assetId.trim(), item);
      }
    }
  }

  const merged = DEFAULT_INLINE_MACHINES.map((def) => {
    const ov = storedByAssetId.get(def.assetId);
    if (!ov) return { ...def };
    const safeAlias = normalizeMachineCode(ov.aliasCode) || def.defaultCode;
    return {
      ...def,
      // Canonical assetId & defaultCode are strictly immutable
      assetId: def.assetId,
      defaultCode: def.defaultCode,
      aliasCode: safeAlias,
      displayName: String(ov.displayName || def.displayName).trim() || def.displayName,
      defaultCtSec:
        Number.isFinite(Number(ov.defaultCtSec)) && Number(ov.defaultCtSec) >= 0
          ? Number(Number(ov.defaultCtSec).toFixed(2))
          : def.defaultCtSec,
      builtIn: true
    };
  });

  const builtInIds = new Set(DEFAULT_INLINE_MACHINES.map((d) => d.assetId));
  if (Array.isArray(stored)) {
    for (const item of stored) {
      if (!item?.assetId || builtInIds.has(item.assetId)) continue;
      const code = normalizeMachineCode(item.aliasCode || item.defaultCode || item.assetId);
      if (!code) continue;
      merged.push({
        assetId: String(item.assetId).trim(),
        defaultCode: normalizeMachineCode(item.defaultCode || code) || code,
        aliasCode: code,
        displayName: String(item.displayName || code).trim(),
        category: String(item.category || 'CUSTOM'),
        lengthMm: Math.max(400, Number(item.lengthMm) || 1200),
        widthMm: Math.max(400, Number(item.widthMm) || 1000),
        defaultCtSec: Math.max(0, Number(item.defaultCtSec) || 4.0),
        builtIn: false
      });
    }
  }
  return merged;
}

export function saveMachineLibrary(entries) {
  const clean = (entries || []).map((e) => ({
    assetId: String(e.assetId).trim(),
    defaultCode: normalizeMachineCode(e.defaultCode || e.aliasCode),
    aliasCode: normalizeMachineCode(e.aliasCode || e.defaultCode),
    displayName: String(e.displayName || e.aliasCode || e.assetId).trim(),
    category: String(e.category || 'CUSTOM'),
    lengthMm: Math.max(400, Number(e.lengthMm) || 1200),
    widthMm: Math.max(400, Number(e.widthMm) || 1000),
    defaultCtSec: Math.max(0, Number(e.defaultCtSec) || 0),
    isVirtualJigLoad: Boolean(e.isVirtualJigLoad),
    isVirtualUnjig: Boolean(e.isVirtualUnjig),
    hasDefaultOp: Boolean(e.hasDefaultOp),
    builtIn: Boolean(e.builtIn)
  }));

  const payload = {
    schema: 'fc_moi_machine_lib_v1',
    updatedAt: new Date().toISOString(),
    entries: clean
  };

  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(MACHINE_LIB_STORAGE_KEY, JSON.stringify(payload));
    }
  } catch {
    // Storage quota or headless mode
  }

  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(MACHINE_LIB_CHANNEL);
      ch.postMessage({ type: 'MACHINE_LIB_UPDATED', entries: clean });
      ch.close();
    }
  } catch {
    // Ignore when unavailable
  }

  return clean;
}

export function updateMachineAlias(assetId, nextAliasRaw, extra = {}, currentEntries = null) {
  const entries = currentEntries ? currentEntries.map((e) => ({ ...e })) : loadMachineLibrary();
  const target = entries.find((e) => e.assetId === assetId);
  if (!target) return { ok: false, error: 'Không tìm thấy máy trong thư viện.', entries };

  const check = validateMachineAlias(entries, assetId, nextAliasRaw);
  if (!check.ok) return { ok: false, error: check.error, entries };

  target.aliasCode = check.code;
  if (extra.displayName !== undefined && String(extra.displayName).trim()) {
    target.displayName = String(extra.displayName).trim();
  }
  if (extra.defaultCtSec !== undefined && Number.isFinite(Number(extra.defaultCtSec))) {
    target.defaultCtSec = Math.max(0, Number(Number(extra.defaultCtSec).toFixed(2)));
  }

  const saved = saveMachineLibrary(entries);
  return { ok: true, entry: saved.find((e) => e.assetId === assetId), entries: saved, error: '' };
}

export function resetMachineAlias(assetId, currentEntries = null) {
  const entries = currentEntries ? currentEntries.map((e) => ({ ...e })) : loadMachineLibrary();
  const def = DEFAULT_INLINE_MACHINES.find((d) => d.assetId === assetId);
  if (!def) return { ok: false, error: 'Chỉ khôi phục mặc định cho máy tích hợp sẵn.', entries };

  const idx = entries.findIndex((e) => e.assetId === assetId);
  if (idx >= 0) {
    entries[idx] = { ...def };
  }
  const saved = saveMachineLibrary(entries);
  return { ok: true, entry: saved[idx], entries: saved, error: '' };
}

export function upsertCustomMachine(input, currentEntries = null) {
  const entries = currentEntries ? currentEntries.map((e) => ({ ...e })) : loadMachineLibrary();
  const alias = normalizeMachineCode(input?.aliasCode || input?.defaultCode);
  const canonicalId = String(input?.assetId || `CUSTOM_${alias}`).trim();

  const check = validateMachineAlias(entries, canonicalId, alias);
  if (!check.ok) return { ok: false, error: check.error, entries };

  const builtIn = DEFAULT_INLINE_MACHINES.some((d) => d.assetId === canonicalId);
  const nextObj = {
    assetId: canonicalId,
    defaultCode: builtIn
      ? DEFAULT_INLINE_MACHINES.find((d) => d.assetId === canonicalId).defaultCode
      : check.code,
    aliasCode: check.code,
    displayName: String(input?.displayName || check.code).trim(),
    category: String(input?.category || 'CUSTOM'),
    lengthMm: Math.max(400, Number(input?.lengthMm) || 1200),
    widthMm: Math.max(400, Number(input?.widthMm) || 1000),
    defaultCtSec: Math.max(0, Number(input?.defaultCtSec) || 4.0),
    builtIn
  };

  const idx = entries.findIndex((e) => e.assetId === canonicalId);
  if (idx >= 0) entries[idx] = { ...entries[idx], ...nextObj };
  else entries.push(nextObj);

  const saved = saveMachineLibrary(entries);
  return { ok: true, entry: saved.find((e) => e.assetId === canonicalId), entries: saved, error: '' };
}

export function deleteCustomMachine(assetId, currentEntries = null) {
  const entries = currentEntries ? currentEntries.map((e) => ({ ...e })) : loadMachineLibrary();
  const target = entries.find((e) => e.assetId === assetId);
  if (!target || target.builtIn) {
    return { ok: false, error: 'Không thể xóa máy hệ thống tích hợp sẵn.', entries };
  }
  const filtered = entries.filter((e) => e.assetId !== assetId);
  const saved = saveMachineLibrary(filtered);
  return { ok: true, entries: saved, error: '' };
}

export function resolveMachineEntry(query, entries = null) {
  if (!query) return null;
  const list = entries || loadMachineLibrary();
  const raw = String(query).trim();
  const byAsset = list.find((e) => e.assetId === raw);
  if (byAsset) return byAsset;

  const norm = normalizeMachineCode(raw);
  if (!norm) return null;
  const byAlias = list.find((e) => normalizeMachineCode(e.aliasCode) === norm);
  if (byAlias) return byAlias;

  return list.find((e) => normalizeMachineCode(e.defaultCode) === norm) || null;
}

export function createMachineFlowNode(entry, customCtSec = null) {
  const ctVal =
    customCtSec !== null && customCtSec !== undefined && Number.isFinite(Number(customCtSec))
      ? Math.max(0, Number(customCtSec))
      : Number(entry.defaultCtSec) || 0;
  return {
    stationId: `mch_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    kind: 'MACHINE',
    machineAssetId: entry.assetId,
    defaultCode: entry.defaultCode,
    stationCode: entry.aliasCode || entry.defaultCode,
    family: 'MACHINE',
    stationTitle: entry.displayName || entry.aliasCode,
    category: entry.category || 'PROCESS',
    lengthMm: Math.max(400, Number(entry.lengthMm) || 1200),
    isVirtualJigLoad: Boolean(entry.isVirtualJigLoad),
    isVirtualUnjig: Boolean(entry.isVirtualUnjig),
    hasDefaultOp: Boolean(entry.hasDefaultOp),
    hc: 0,
    ctManualSec: ctVal,
    steps: []
  };
}
