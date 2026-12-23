/**
 * idbStore.js
 * Offline-first IndexedDB persistence for MOI Studio projects, high-res image blobs,
 * custom learned Action Labels, plus a realistic PTH + Assembly demo project builder.
 */

import {
  createProject,
  createStation,
  createStep,
  createSubMedia,
  reindexProject
} from '../core/schema.js';
import { LIB_SCHEMA_VERSION } from '../core/labelRegistry.js';

const DB_NAME = 'moi_studio_standalone_v1';
const DB_VER = 1;

function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('kv')) {
        db.createObjectStore('kv');
      }
      if (!db.objectStoreNames.contains('images')) {
        db.createObjectStore('images');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(storeName, key) {
  const db = await openDb();
  if (!db) return null;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(storeName, key, val) {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(val, key);
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
  });
}

function stripLegacyPartCodeFromTemplates(templates = {}) {
  const out = { ...templates };
  for (const lg of ['vi', 'zh', 'en']) {
    if (typeof out[lg] === 'string') {
      out[lg] = out[lg]
        .replace(/\[\[\s*[（(]?\s*\{\s*partCode\s*\}\s*[)）]?\s*\]\]/g, '')
        .replace(/[（(]\s*\{\s*partCode\s*\}\s*[)）]/g, '')
        .replace(/\{\s*partCode\s*\}/g, '')
        .trim();
    }
  }
  return out;
}

export async function saveGlobalLibraryFromProject(project) {
  const libPayload = {
    schemaVer: LIB_SCHEMA_VERSION,
    labelOverrides: project.labelOverrides || {},
    polarityOverrides: project.polarityOverrides || {},
    customActionLabels: project.customActionLabels || [],
    deletedBuiltinIds: project.deletedBuiltinIds || [],
    customGlossary: Array.isArray(project.customGlossary) ? project.customGlossary : []
  };
  await idbSet('kv', 'global_library_v1', libPayload);
}

export async function applyGlobalLibraryToProject(project) {
  const savedLib = await idbGet('kv', 'global_library_v1');
  if (!savedLib) {
    project.customGlossary = Array.isArray(project.customGlossary) ? project.customGlossary : [];
    return project;
  }

  // When upgrading from schema v1 -> v2, reset stale verbose v1 built-in overrides
  // so the concise v2 process library takes effect immediately, while keeping all custom labels!
  const isCurrentSchema = savedLib.schemaVer === LIB_SCHEMA_VERSION;
  if (isCurrentSchema) {
    const cleanedOverrides = {};
    for (const [k, ov] of Object.entries(savedLib.labelOverrides || {})) {
      cleanedOverrides[k] = {
        ...ov,
        templates: stripLegacyPartCodeFromTemplates(ov.templates || {})
      };
    }
    project.labelOverrides = { ...cleanedOverrides, ...(project.labelOverrides || {}) };
    project.polarityOverrides = { ...(savedLib.polarityOverrides || {}), ...(project.polarityOverrides || {}) };
  } else {
    project.labelOverrides = project.labelOverrides || {};
    project.polarityOverrides = project.polarityOverrides || {};
  }

  project.deletedBuiltinIds = Array.from(
    new Set([...(savedLib.deletedBuiltinIds || []), ...(project.deletedBuiltinIds || [])])
  );
  const existingIds = new Set((project.customActionLabels || []).map((l) => l.id));
  for (const lbl of savedLib.customActionLabels || []) {
    if (!existingIds.has(lbl.id)) {
      project.customActionLabels = project.customActionLabels || [];
      project.customActionLabels.push({
        ...lbl,
        templates: stripLegacyPartCodeFromTemplates(lbl.templates || {})
      });
    }
  }

  // Merge custom glossary terms safely (project terms win on same Vietnamese key)
  const mergedGlossaryMap = new Map();
  for (const term of savedLib.customGlossary || []) {
    const k = String(term?.vi || '').trim().toLowerCase();
    if (k) mergedGlossaryMap.set(k, term);
  }
  for (const term of project.customGlossary || []) {
    const k = String(term?.vi || '').trim().toLowerCase();
    if (k) mergedGlossaryMap.set(k, term);
  }
  project.customGlossary = Array.from(mergedGlossaryMap.values());

  if (!isCurrentSchema) {
    await saveGlobalLibraryFromProject(project);
  }
  return project;
}

export async function saveActiveProject(project) {
  const clone = structuredClone(project);
  for (const st of clone.stations || []) {
    for (const stp of st.steps || []) {
      for (const sub of stp.subItems || []) {
        if (sub.imageDataUrl) {
          const assetKey = sub.imageAssetId || `asset_${sub.subId}`;
          sub.imageAssetId = assetKey;
          await idbSet('images', assetKey, sub.imageDataUrl);
          sub.imageDataUrl = '';
        }
      }
    }
  }
  await idbSet('kv', 'active_project', clone);
  await saveGlobalLibraryFromProject(clone);
  return true;
}

export async function loadActiveProject() {
  const proj = await idbGet('kv', 'active_project');
  if (!proj) return null;
  for (const st of proj.stations || []) {
    for (const stp of st.steps || []) {
      for (const sub of stp.subItems || []) {
        if (!sub.imageDataUrl && sub.imageAssetId) {
          const storedUrl = await idbGet('images', sub.imageAssetId);
          if (storedUrl) sub.imageDataUrl = storedUrl;
        }
      }
    }
  }
  await applyGlobalLibraryToProject(proj);
  return reindexProject(proj);
}

/**
 * Generate clean technical SVG illustration data-URLs for demo steps so users can see
 * P.1.1 / P.1.2, Location boxes, and Sequence Pins working immediately upon launch.
 */
function makeTechDiagramDataUrl({ title, subtitle, bg = '#1e293b', boardColor = '#0f5132', accent = '#38bdf8', pads = [] }) {
  const padShapes = pads
    .map(
      (p) => `
      <circle cx="${p.x}" cy="${p.y}" r="${p.r || 18}" fill="#fbbf24" stroke="#78350f" stroke-width="3"/>
      <circle cx="${p.x}" cy="${p.y}" r="6" fill="#1e293b"/>
      <text x="${p.x}" y="${p.y + (p.r || 18) + 18}" fill="#e2e8f0" font-family="monospace" font-size="15" font-weight="bold" text-anchor="middle">${p.name || ''}</text>
    `
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <rect width="800" height="600" fill="${bg}"/>
    <rect x="70" y="70" width="660" height="450" rx="18" fill="#334155" stroke="#64748b" stroke-width="4"/>
    <rect x="120" y="110" width="560" height="370" rx="10" fill="${boardColor}" stroke="${accent}" stroke-width="3"/>
    <line x1="150" y1="190" x2="650" y2="190" stroke="rgba(255,255,255,0.14)" stroke-width="2" stroke-dasharray="8 6"/>
    <line x1="150" y1="360" x2="650" y2="360" stroke="rgba(255,255,255,0.14)" stroke-width="2" stroke-dasharray="8 6"/>
    ${padShapes}
    <rect x="120" y="532" width="560" height="44" rx="8" fill="rgba(15,23,42,0.85)"/>
    <text x="400" y="553" fill="#f8fafc" font-family="sans-serif" font-size="17" font-weight="bold" text-anchor="middle">${title}</text>
    <text x="400" y="571" fill="#94a3b8" font-family="sans-serif" font-size="12" text-anchor="middle">${subtitle}</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

/**
 * Build a realistic 4-station PTH + Assembly sample project matching the exact user scenario:
 * 1. Input: Step 1 has 2 sub-images (P.1.1 Place PCB into Carrier + P.1.2 Lock Clamps), Step 2 inserts 2 parts
 * 2. DIP1 (HI1): Insert polarized capacitors EC1, EC2 + transformer T1 with region boxes
 * 3. VI1: Visual inspect solder joints ① -> ② -> ③
 * 4. A1: Check material -> Mount into Jig -> Fasten screws X, Y, Z
 */
export function buildDemoPthLineProject() {
  // Station 1: Input
  const stInput = createStation('Input', {
    stationTitle: { vi: 'Đầu chuyền & Gá khuôn', zh: '投入及装治具', en: 'Line Input & Carrier Load' }
  });

  const subIn11 = createSubMedia(
    'IN_PLACE_CARRIER',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'PCB -> CARRIER JIG',
        subtitle: 'Đặt bản mạch vào lòng khuôn theo mũi tên định vị',
        pads: [{ x: 200, y: 290, name: 'GUIDE-L' }, { x: 600, y: 290, name: 'GUIDE-R' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: { partCode: 'PCB-PWR-01A', polarity: 'ARROW_DIR', toolName: 'Khuôn hàn sóng (Wave Carrier)' }
    }
  );

  const subIn12 = createSubMedia(
    'IN_LOCK_CLAMP',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'LOCK CARRIER CLAMPS',
        subtitle: 'Gạt khóa chặt 2 chốt định vị trái & phải',
        boardColor: '#115e59',
        pads: [{ x: 155, y: 290, name: 'CLAMP-1' }, { x: 645, y: 290, name: 'CLAMP-2' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      role: 'CHAINED_ACTION',
      params: { qty: 2 },
      annotations: [
        { type: 'SEQ_PIN', num: 1, xPct: 0.19, yPct: 0.48 },
        { type: 'SEQ_PIN', num: 2, xPct: 0.81, yPct: 0.48 }
      ]
    }
  );

  const subIn2 = createSubMedia(
    'DIP_INSERT_STD',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'PRE-INSERT CN1 & L1',
        subtitle: 'Cắm 2 con liệu đầu chuyền tại CN1, L1',
        pads: [{ x: 290, y: 250, name: 'CN1' }, { x: 500, y: 310, name: 'L1' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: {
        locations: ['CN1', 'L1'],
        partName: 'Header & Cuộn lọc',
        partCode: '430-10021-00',
        qty: 2
      },
      annotations: [
        { type: 'REGION_BOX', xPct: 0.29, yPct: 0.34, wPct: 0.15, hPct: 0.19, label: 'CN1' },
        { type: 'REGION_BOX', xPct: 0.55, yPct: 0.44, wPct: 0.15, hPct: 0.19, label: 'L1' }
      ]
    }
  );

  // Add OK & NG comparison reference photos onto Station 1 Step 1 so the first screen showcases
  // the exact `Mẫu MOI mới` layout (STEP 1 + P.1.1 + P.1.2 + Floating TextBox on left, OK / NG stacked on right!)
  const subInOk = createSubMedia(
    'IN_PLACE_CARRIER',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'STANDARD SEATING (OK)',
        subtitle: 'Bản mạch nằm phẳng sát đáy khuôn, dây gọn',
        boardColor: '#0f5132',
        pads: [{ x: 400, y: 270, r: 22, name: 'FLAT-OK' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    { role: 'OK_SAMPLE', params: { toolName: '' } }
  );

  const subInNg = createSubMedia(
    'IN_PLACE_CARRIER',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'TILTED / UNLOCKED (NG)',
        subtitle: 'Lỗi kênh mạch hoặc quên gạt khóa chốt',
        boardColor: '#7f1d1d',
        pads: [{ x: 400, y: 270, r: 22, name: 'LIFT-NG' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    { role: 'NG_SAMPLE', params: { toolName: '' } }
  );

  // Clear default tool on Input demo so user also sees clean full workspace vs BOM table;
  // keep OK/NG as a standalone pure-photo cell next to Step 1 (ready to drag-group into Step 1 anytime!)
  subIn11.params.toolName = '';
  stInput.steps.push(createStep([subIn11, subIn12]), createStep([subInOk, subInNg]));

  // Station 2: HI1 (DIP1)
  const stHi1 = createStation('HI1', {
    stationTitle: { vi: 'Cắm linh kiện PTH 1', zh: '手插插件 1', en: 'Hand Insertion 1' }
  });

  const subHi1 = createSubMedia(
    'DIP_INSERT_POLAR',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'INSERT E-CAP EC1, EC2 (+/-)',
        subtitle: 'Cắm tụ phân cực EC1, EC2 đúng vạch trắng âm (-)',
        pads: [{ x: 280, y: 260, r: 24, name: 'EC1 (-)' }, { x: 430, y: 260, r: 24, name: 'EC2 (-)' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: {
        locations: ['EC1', 'EC2'],
        partName: 'Tụ hóa 470uF/35V',
        partCode: '97402-47035A',
        qty: 2,
        polarity: 'WHITE_STRIPE'
      },
      annotations: [
        { type: 'REGION_BOX', xPct: 0.28, yPct: 0.35, wPct: 0.14, hPct: 0.2, label: 'EC1' },
        { type: 'REGION_BOX', xPct: 0.47, yPct: 0.35, wPct: 0.14, hPct: 0.2, label: 'EC2' }
      ]
    }
  );

  const subHi2 = createSubMedia(
    'DIP_INSERT_STD',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'INSERT TRANSFORMER T1',
        subtitle: 'Cắm biến áp nguồn T1 sát mặt PCB',
        pads: [{ x: 520, y: 310, r: 34, name: 'T1' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: {
        locations: ['T1'],
        partName: 'Biến áp xung',
        partCode: '610-00892-01',
        qty: 1
      },
      annotations: [
        { type: 'REGION_BOX', xPct: 0.56, yPct: 0.41, wPct: 0.18, hPct: 0.23, label: 'T1' }
      ]
    }
  );

  stHi1.steps.push(createStep([subHi1]), createStep([subHi2]));

  // Station 3: VI1
  const stVi1 = createStation('VI1', {
    stationTitle: { vi: 'Kiểm ngoại quan sau hàn', zh: '炉后目检 1', en: 'Post-Wave Visual Inspect' }
  });

  const subVi1 = createSubMedia(
    'VI_CHECK_SOLDER',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'SOLDER SIDE Z-PATTERN CHECK',
        subtitle: 'Kiểm tra mặt mối hàn theo lộ trình ① -> ② -> ③',
        boardColor: '#1e3a8a',
        pads: [
          { x: 230, y: 220, name: 'ZONE-1' },
          { x: 410, y: 290, name: 'ZONE-2' },
          { x: 575, y: 350, name: 'ZONE-3' }
        ]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      annotations: [
        { type: 'SEQ_PIN', num: 1, xPct: 0.29, yPct: 0.37 },
        { type: 'SEQ_PIN', num: 2, xPct: 0.51, yPct: 0.48 },
        { type: 'SEQ_PIN', num: 3, xPct: 0.72, yPct: 0.58 }
      ]
    }
  );

  stVi1.steps.push(createStep([subVi1]));

  // Station 4: A1 (Assembly)
  const stA1 = createStation('A1', {
    stationTitle: { vi: 'Lắp ráp vỏ & Bắt vít', zh: '组装及锁螺丝', en: 'Housing Assembly & Screw' }
  });

  const subA1 = createSubMedia(
    'ASM_CHECK_MAT',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'CHECK HOUSING & PCBA',
        subtitle: 'Kiểm tra vỏ dưới không trầy xước',
        boardColor: '#374151',
        pads: [{ x: 400, y: 290, r: 28, name: 'BTM-CASE' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: { partName: 'Vỏ dưới', partCode: '701-88210-A', qty: 1 }
    }
  );

  const subA2 = createSubMedia(
    'ASM_PLACE_JIG',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'MOUNT HOUSING + PCBA INTO JIG',
        subtitle: 'Đặt cụm PCBA khớp chốt Jig lắp',
        boardColor: '#065f46',
        pads: [{ x: 400, y: 290, r: 26, name: 'ASSY-JIG' }]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: { partName: 'Cụm PCBA', polarity: 'ARROW_DIR', toolName: 'Jig lắp ráp' }
    }
  );

  const subA3 = createSubMedia(
    'ASM_FASTEN_SCREW',
    {
      imageDataUrl: makeTechDiagramDataUrl({
        title: 'FASTEN 3x M2.5 SCREWS',
        subtitle: 'Bắt 3 vít M2.5 theo thứ tự ① -> ② -> ③',
        boardColor: '#0f5132',
        pads: [
          { x: 220, y: 200, r: 16, name: 'S1' },
          { x: 580, y: 200, r: 16, name: 'S2' },
          { x: 400, y: 390, r: 16, name: 'S3' }
        ]
      }),
      naturalWidth: 800,
      naturalHeight: 600
    },
    [],
    {
      params: {
        partName: 'Vít M2.5×6',
        partCode: '97100-02506N',
        qty: 3,
        toolName: 'Tô vít điện',
        toolSpec: '2.0 ± 0.2 kgf·cm'
      },
      annotations: [
        { type: 'SEQ_PIN', num: 1, xPct: 0.275, yPct: 0.333 },
        { type: 'SEQ_PIN', num: 2, xPct: 0.725, yPct: 0.333 },
        { type: 'SEQ_PIN', num: 3, xPct: 0.5, yPct: 0.65 }
      ]
    }
  );

  stA1.steps.push(createStep([subA1]), createStep([subA2]), createStep([subA3]));

  return createProject({
    meta: {
      modelName: 'PSU-240W-PRO',
      fgPn: '900-24001-A0',
      docNoPrefix: 'MOI-',
      version: 'A0',
      taktTimeSec: 12.0,
      langMode: 'VI_ZH_EN',
      pageSize: 'B4_LANDSCAPE',
      singleImageBadgeMode: 'STEP_ONLY'
    },
    stations: [stInput, stHi1, stVi1, stA1]
  });
}
