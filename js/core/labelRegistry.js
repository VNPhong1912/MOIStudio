/**
 * labelRegistry.js
 * Process-Flow Trilingual MOI Library (VI · ZH 简体 · EN)
 *
 * Engineering Principles:
 * 1. Organized strictly by Universal Manufacturing Process Flow (NEVER split by product):
 *    Covers shared operations across Wi-Fi/RF devices, Cameras, Smart Doorbells, Keyboards,
 *    Mice, Laptop Power Adapters, and AI Server Power Supplies.
 * 2. Accuracy First: Each label states only verifiable physical actions without fabricating
 *    non-existent latches, wire channels, or part codes inside operation text.
 * 3. Concise & Direct: Imperative shop-floor phrasing in all 3 languages (VI / ZH / EN),
 *    zero filler words, zero dangling prepositions when optional [[...]] variables are omitted.
 */

import { LABEL_COPILOT_META, familyToCopilotTrack } from './copilotKnowledgeData.js';

export const LIB_SCHEMA_VERSION = 3;

export const LANG_ITEMS = [
  { code: 'vi', short: 'Việt', badge: 'VI', fullName: 'Tiếng Việt' },
  { code: 'zh', short: 'Trung', badge: 'ZH', fullName: 'Tiếng Trung (简体)' },
  { code: 'en', short: 'Anh', badge: 'EN', fullName: 'Tiếng Anh (EN)' }
];

export const LANG_MODES = {
  VI_ZH_EN: { id: 'VI_ZH_EN', label: 'Việt + Trung Giản thể + Anh', langs: ['vi', 'zh', 'en'] },
  VI_ZH:    { id: 'VI_ZH',    label: 'Việt + Trung Giản thể',       langs: ['vi', 'zh'] },
  VI_EN:    { id: 'VI_EN',    label: 'Việt + Anh',                  langs: ['vi', 'en'] },
  VI_ONLY:  { id: 'VI_ONLY',  label: 'Chỉ Tiếng Việt',              langs: ['vi'] },
  ZH_ONLY:  { id: 'ZH_ONLY',  label: 'Chỉ Tiếng Trung (简体中文)',   langs: ['zh'] },
  EN_ONLY:  { id: 'EN_ONLY',  label: 'Chỉ Tiếng Anh (English)',     langs: ['en'] }
};

/**
 * Resolve active ordered languages (Meanee-style: first toggled ON is written first).
 */
export function resolveActiveLangOrder(meta = {}) {
  const valid = new Set(['vi', 'zh', 'en']);
  if (Array.isArray(meta?.langOrder)) {
    const seen = new Set();
    const out = [];
    for (const code of meta.langOrder) {
      if (valid.has(code) && !seen.has(code)) {
        seen.add(code);
        out.push(code);
      }
    }
    if (out.length > 0) return out;
  }
  const legacyKey = meta?.langMode || 'VI_EN_ZH';
  return [...(LANG_MODES[legacyKey]?.langs || ['vi', 'en', 'zh'])];
}

/**
 * Toggle a language code inside `langOrder`:
 * - If currently OFF: appends to the end of `langOrder` (enabled earlier = written earlier).
 * - If currently ON: removes it (keeps at least 1 active language).
 */
export function toggleLanguageInOrder(currentOrder = ['vi', 'en', 'zh'], langCode = 'vi') {
  const order = Array.isArray(currentOrder) ? [...currentOrder] : ['vi', 'en', 'zh'];
  const idx = order.indexOf(langCode);
  if (idx >= 0) {
    if (order.length <= 1) return order;
    order.splice(idx, 1);
    return order;
  }
  order.push(langCode);
  return order;
}

export const SYSTEM_VARIABLES = [
  {
    token: 'posText',
    label: 'Vị trí trực quan {posText}',
    bindingDesc: 'Tự sinh chỉ dẫn trực quan theo ảnh (vd: tại vị trí đánh dấu vàng / tại 2 vị trí / theo thứ tự đánh số) — KHÔNG in mã tọa độ PCB vào câu chữ',
    chipInsert: {
      vi: '[[ {posText}]]',
      zh: '[[（{posText}）]]',
      en: '[[ {posText}]]'
    }
  },
  {
    token: 'partName',
    label: 'Tên liệu {partName}',
    bindingDesc: 'Tên vật tư ngắn gọn Tiếng Việt (mã BOM PN chỉ nằm ở bảng BOM đáy trang, không in vào câu)',
    chipInsert: {
      vi: '[[ {partName}]]',
      zh: '[[{partName}]]',
      en: '[[ {partName}]]'
    }
  },
  {
    token: 'qty',
    label: 'Số lượng {qty}',
    bindingDesc: 'Tự hiển thị khi SL > 1, nhân hệ số C.T. & cộng dồn Usage bảng BOM',
    chipInsert: {
      vi: '[[ {qty}]]',
      zh: '[[{qty}]]',
      en: '[[ {qty}]]'
    }
  },
  {
    token: 'polarityText',
    label: 'Cực tính {polarityText}',
    bindingDesc: 'Tự gọi cụm từ chỉ hướng / cực tính (+/-, vạch trắng, Pin 1, cạnh vát, mũi tên)',
    chipInsert: {
      vi: '[[ ({polarityText})]]',
      zh: '[[（{polarityText}）]]',
      en: '[[ ({polarityText})]]'
    }
  }
];

export const POLARITY_OPTIONS = {
  NONE: {
    id: 'NONE',
    label: 'Không phân cực',
    text: { vi: '', zh: '', en: '' }
  },
  PLUS_MINUS: {
    id: 'PLUS_MINUS',
    label: 'Dấu cực (+/-)',
    text: { vi: 'đúng cực (+/-)', zh: '对准(+/-)极性', en: 'match (+/-) polarity' }
  },
  WHITE_STRIPE: {
    id: 'WHITE_STRIPE',
    label: 'Vạch trắng âm (-)',
    text: { vi: 'vạch trắng về dấu (-)', zh: '白边朝向(-)极', en: 'white stripe to (-)' }
  },
  LONG_SHORT_PIN: {
    id: 'LONG_SHORT_PIN',
    label: 'Chân dài (+) / ngắn (-)',
    text: { vi: 'chân dài (+), chân ngắn (-)', zh: '长脚(+)、短脚(-)', en: 'long lead (+), short lead (-)' }
  },
  NOTCH_PIN1: {
    id: 'NOTCH_PIN1',
    label: 'Khuyết / Chấm Pin 1',
    text: { vi: 'khuyết/chấm trùng Pin 1', zh: '缺口/圆点对准Pin1', en: 'notch/dot to Pin 1' }
  },
  CHAMFER_EDGE: {
    id: 'CHAMFER_EDGE',
    label: 'Cạnh vát (Chamfer)',
    text: { vi: 'cạnh vát trùng vạch in PCB', zh: '斜角边对准丝印', en: 'chamfer to silkscreen mark' }
  },
  ARROW_DIR: {
    id: 'ARROW_DIR',
    label: 'Chiều mũi tên',
    text: { vi: 'theo chiều mũi tên', zh: '按箭头方向', en: 'follow arrow direction' }
  },
  LABEL_OUTWARD: {
    id: 'LABEL_OUTWARD',
    label: 'Mặt chữ quay ra ngoài',
    text: { vi: 'mặt chữ quay ra ngoài', zh: '字面朝外', en: 'printed face outward' }
  }
};

export const STATION_FAMILIES = {
  SMT: {
    id: 'SMT',
    copilotTrack: 'SMT',
    nameVi: 'Dây chuyền SMT (In thiếc · Gắn chip · AOI)',
    prefixes: ['SMT', 'SPI', 'PNP', 'REFLOW', 'DEPANEL', 'XRAY'],
    defaultTitle: { vi: 'Công đoạn SMT', zh: 'SMT贴片作业', en: 'SMT Surface Mount' },
    badgeColor: '#0284c7'
  },
  INPUT: {
    id: 'INPUT',
    copilotTrack: 'HI',
    nameVi: 'Đầu chuyền & Gá khuôn (Input)',
    prefixes: ['IN', 'INPUT', 'LOAD'],
    defaultTitle: { vi: 'Đầu chuyền & Gá khuôn', zh: '投入及装治具', en: 'Line Input & Carrier Load' },
    badgeColor: '#2563eb'
  },
  HI_DIP: {
    id: 'HI_DIP',
    copilotTrack: 'HI',
    nameVi: 'Cắm linh kiện PTH (HI / DIP)',
    prefixes: ['HI', 'DIP', 'PTH', 'AI', 'MI'],
    defaultTitle: { vi: 'Cắm linh kiện PTH', zh: '手插插件作业', en: 'PTH Hand Insertion' },
    badgeColor: '#0891b2'
  },
  WAVE: {
    id: 'WAVE',
    copilotTrack: 'HI',
    nameVi: 'Hàn sóng & Cắt chân (Wave)',
    prefixes: ['WS', 'WAVE', 'UNLOAD', 'OUT', 'CUT', 'TRIM'],
    defaultTitle: { vi: 'Hàn sóng & Ra khuôn', zh: '波峰焊及下板', en: 'Wave Solder & Unload' },
    badgeColor: '#d97706'
  },
  VI_TU: {
    id: 'VI_TU',
    copilotTrack: 'TU',
    nameVi: 'Ngoại quan, Bổ hàn & Keo (VI / TU)',
    prefixes: ['VI', 'TU', 'QC', 'OQC', 'CHK', 'CHECK', 'AOI', 'GLUE'],
    defaultTitle: { vi: 'Kiểm ngoại quan & Bổ hàn', zh: '目检及补焊作业', en: 'Visual Inspect & Touch-Up' },
    badgeColor: '#7c3aed'
  },
  ASSEMBLY: {
    id: 'ASSEMBLY',
    copilotTrack: 'AS',
    nameVi: 'Lắp ráp hoàn thiện (Assembly)',
    prefixes: ['A', 'AS', 'ASM', 'ASSY', 'FA', 'OP', 'MECH'],
    defaultTitle: { vi: 'Lắp ráp công đoạn', zh: '组装作业', en: 'Assembly Operation' },
    badgeColor: '#059669'
  },
  TEST: {
    id: 'TEST',
    copilotTrack: 'TEST',
    nameVi: 'Đo kiểm & Lão hóa (Test / Burn-in)',
    prefixes: ['FT', 'FCT', 'ICT', 'TST', 'TEST', 'ATE', 'HIPOT', 'BURN', 'AGING', 'RF', 'FW'],
    defaultTitle: { vi: 'Đo kiểm chức năng & An toàn', zh: '功能及安规测试', en: 'Functional & Safety Test' },
    badgeColor: '#dc2626'
  },
  PACKING: {
    id: 'PACKING',
    copilotTrack: 'PK',
    nameVi: 'Đóng gói xuất xưởng (Packing)',
    prefixes: ['PK', 'PACK', 'PKG', 'CARTON', 'OBA', 'FQC'],
    defaultTitle: { vi: 'Vệ sinh & Đóng gói', zh: '终检及包装作业', en: 'Final QC & Packing' },
    badgeColor: '#4f46e5'
  }
};

export const BUILTIN_ACTION_LABELS = [
  // ===================== 1. INPUT (ĐẦU CHUYỀN & GÁ KHUÔN) =====================
  {
    id: 'IN_PLACE_CARRIER',
    family: 'INPUT',
    shortName: { vi: 'Đặt PCB vào khuôn', zh: '基板放入治具', en: 'Place PCB in Carrier' },
    baseCtSec: 2.4,
    perUnitCtSec: 0,
    defaultTool: { name: 'Khuôn gá (Carrier Jig)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chốt định vị hoặc chiều đặt mạch vào khuôn.'
    },
    templates: {
      vi: 'Đặt bản mạch[[ {partName}]] vào khuôn[[ {posText}]][[ ({polarityText})]], khớp đúng chốt định vị',
      zh: '将基板[[{partName}]]放入治具[[（{posText}）]][[（{polarityText}）]]，对准定位柱平放',
      en: 'Place PCB[[ {partName}]] into carrier[[ {posText}]][[ ({polarityText})]], aligned with guide pins'
    }
  },
  {
    id: 'IN_LOCK_CLAMP',
    family: 'INPUT',
    shortName: { vi: 'Khóa chốt giữ khuôn', zh: '扣紧治具锁扣', en: 'Lock Carrier Clamps' },
    baseCtSec: 1.8,
    perUnitCtSec: 0.5,
    defaultTool: null,
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Đánh số thứ tự các tai khóa chốt trên khuôn.'
    },
    templates: {
      vi: 'Gạt khóa[[ {qty}]] chốt giữ[[ {posText}]], cố định mạch sát đáy khuôn',
      zh: '[[{posText}]]扣紧[[{qty}个]]定位锁扣，确认基板平贴治具',
      en: 'Lock[[ {qty}]] clamps[[ {posText}]] to hold board flat in carrier'
    }
  },
  {
    id: 'IN_CHECK_SCAN',
    family: 'INPUT',
    shortName: { vi: 'Kiểm PCB & Quét mã MES', zh: '检查基板并扫码', en: 'Check PCB & Scan MES' },
    baseCtSec: 2.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Súng quét mã (Barcode Scanner)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí tem mã vạch S/N trên PCB.'
    },
    templates: {
      vi: 'Kiểm tra ngoại quan PCB và quét mã vạch[[ {posText}]] lên MES',
      zh: '目检基板外观无异常，[[{posText}]]扫描条码过站',
      en: 'Check PCB appearance and scan barcode[[ {posText}]] into MES'
    }
  },
  {
    id: 'IN_MASK_SHIELD',
    family: 'INPUT',
    shortName: { vi: 'Đắp nắp che hàn / Dán keo nhiệt', zh: '装挡锡盖 / 贴高温胶', en: 'Apply Solder Shield / Tape' },
    baseCtSec: 2.2,
    perUnitCtSec: 0.8,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng cấm hàn cần đắp nắp che hoặc dán băng keo chịu nhiệt.'
    },
    templates: {
      vi: 'Lắp nắp che hàn / dán băng keo nhiệt[[ {partName}]][[ {posText}]] che kín vùng cấm hàn',
      zh: '[[{posText}]]装上挡锡盖/贴高温胶带[[{partName}]]，遮蔽禁焊区',
      en: 'Apply solder shield or high-temp tape[[ {partName}]][[ {posText}]] over keep-out zone'
    }
  },

  // ===================== 2. HI / DIP (CẮM LINH KIỆN PTH) =====================
  {
    id: 'DIP_INSERT_POLAR',
    family: 'HI_DIP',
    shortName: { vi: 'Cắm kiện phân cực (+/-)', zh: '插件（有极性）', en: 'Insert Polarized Part' },
    baseCtSec: 0.9,
    perUnitCtSec: 2.1,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí cắm trên PCB và chọn Cực tính.'
    },
    templates: {
      vi: 'Cắm[[ {qty}]] linh kiện[[ {partName}]][[ {posText}]], đúng cực tính[[ ({polarityText})]], ấn sát mặt PCB',
      zh: '[[{posText}]]将[[{qty}颗]]元件[[{partName}]]插入PCB，确认极性[[（{polarityText}）]]并贴紧板面',
      en: 'Insert[[ {qty}]] polarized part[[ {partName}]][[ {posText}]][[ ({polarityText})]] flush with PCB'
    }
  },
  {
    id: 'DIP_INSERT_STD',
    family: 'HI_DIP',
    shortName: { vi: 'Cắm kiện không phân cực', zh: '插件（无极性）', en: 'Insert Non-Polar Part' },
    baseCtSec: 0.8,
    perUnitCtSec: 1.8,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí cắm trên ảnh PCB.'
    },
    templates: {
      vi: 'Cắm[[ {qty}]] linh kiện[[ {partName}]][[ {posText}]], ấn sát mặt PCB không kênh nghiêng',
      zh: '[[{posText}]]将[[{qty}颗]]元件[[{partName}]]插入PCB，插到底贴紧板面无歪斜',
      en: 'Insert[[ {qty}]] component[[ {partName}]][[ {posText}]] flush with PCB without tilt'
    }
  },
  {
    id: 'DIP_PREFORM_LOCK',
    family: 'HI_DIP',
    shortName: { vi: 'Ấn kịch ngàm / Bẻ chân giữ', zh: '扣合卡扣 / 折脚固定', en: 'Snap Clip / Clinch Leads' },
    baseCtSec: 1.4,
    perUnitCtSec: 1.0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh ngàm khóa hoặc chân linh kiện cần cố định.'
    },
    templates: {
      vi: 'Ấn linh kiện[[ {partName}]][[ {posText}]] vào kịch ngàm giữ, đảm bảo đứng thẳng',
      zh: '[[{posText}]]按压元件[[{partName}]]使卡扣锁紧到位，保持垂直',
      en: 'Press part[[ {partName}]][[ {posText}]] until retaining clip locks upright'
    }
  },
  {
    id: 'DIP_HEATSINK_BUSBAR',
    family: 'HI_DIP',
    shortName: { vi: 'Cắm cụm Tản nhiệt / Thanh đồng', zh: '插装散热片 / 铜排', en: 'Insert Heatsink / Busbar' },
    baseCtSec: 1.8,
    perUnitCtSec: 2.5,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh lỗ chân tản nhiệt / thanh đồng công suất trên PCB.'
    },
    templates: {
      vi: 'Cắm[[ {qty}]] cụm tản nhiệt[[ {partName}]][[ {posText}]], ấn kịch chân xuống mặt PCB',
      zh: '[[{posText}]]将[[{qty}组]]散热组件[[{partName}]]插装到底，贴平PCB',
      en: 'Insert[[ {qty}]] heatsink/busbar[[ {partName}]][[ {posText}]] fully seated on PCB'
    }
  },

  // ===================== 3. WAVE SOLDER (HÀN SÓNG & CẮT CHÂN) =====================
  {
    id: 'WS_LOAD_CHAIN',
    family: 'WAVE',
    shortName: { vi: 'Đưa khuôn vào Hàn sóng', zh: '治具投入波峰焊', en: 'Load Wave Solder' },
    baseCtSec: 2.8,
    perUnitCtSec: 0,
    defaultTool: { name: 'Máy hàn sóng (Wave Solder)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Đánh dấu hướng đưa khuôn lên ray xích hàn sóng.'
    },
    templates: {
      vi: 'Kiểm tra linh kiện không nghiêng đổ, đặt khuôn lên ray hàn sóng đúng chiều[[ ({polarityText})]]',
      zh: '确认元件无歪斜浮高，将治具按方向推入波峰焊导轨[[（{polarityText}）]]',
      en: 'Verify parts sit upright, then feed carrier onto wave solder rail[[ ({polarityText})]]'
    }
  },
  {
    id: 'WS_UNLOAD_CARRIER',
    family: 'WAVE',
    shortName: { vi: 'Mở khuôn lấy mạch & Hồi khuôn', zh: '下板及治具回流', en: 'Unload PCBA & Return Jig' },
    baseCtSec: 3.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Găng tay cách nhiệt ESD', spec: '' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Đánh dấu chốt mở khuôn và hướng trả khuôn rỗng.'
    },
    templates: {
      vi: 'Mở chốt khuôn[[ {posText}]], đặt PCBA lên băng tải nguội và trả khuôn về ray hồi',
      zh: '[[{posText}]]打开治具锁扣，取出PCBA放至冷却线并将空治具放回回流线',
      en: 'Release clamps[[ {posText}]], place PCBA on cooling belt, and return carrier'
    }
  },
  {
    id: 'WS_TRIM_LEADS',
    family: 'WAVE',
    shortName: { vi: 'Cắt chân linh kiện & Thổi vụn', zh: '切脚及清理脚屑', en: 'Trim Leads & Clean Clippings' },
    baseCtSec: 2.0,
    perUnitCtSec: 0.9,
    defaultTool: { name: 'Kìm cắt chân khí nén / Máy cắt chân', spec: '≤ 1.8 mm' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh các chân dài cần cắt ngắn (chiều cao cắt ghi ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Cắt chân linh kiện[[ {posText}]] đạt chiều cao chuẩn và làm sạch vụn chân',
      zh: '[[{posText}]]修剪引脚至规定高度，清理残留脚屑',
      en: 'Trim component leads[[ {posText}]] to spec height and clear clippings'
    }
  },

  // ===================== 4. VI & TOUCH-UP (NGOẠI QUAN, BỔ HÀN & ĐIỂM KEO) =====================
  {
    id: 'VI_CHECK_SOLDER',
    family: 'VI_TU',
    shortName: { vi: 'Kiểm mặt mối hàn PTH', zh: '目检锡面焊点', en: 'Inspect Solder Joints' },
    baseCtSec: 2.0,
    perUnitCtSec: 1.0,
    defaultTool: { name: 'Đèn kính lúp (Magnifier Lamp)', spec: '' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Đánh số lộ trình kiểm tra hoặc khoanh vùng mối hàn trọng điểm.'
    },
    templates: {
      vi: 'Kiểm tra mặt hàn[[ {posText}]]: mối hàn bóng đều, không bắc cầu, thiếu thiếc hay hàn giả',
      zh: '[[{posText}]]目检锡面：焊点饱满，无连锡、少锡、空焊或针孔',
      en: 'Inspect solder side[[ {posText}]]: full wetting, no bridge, cold joint, or pinhole'
    }
  },
  {
    id: 'VI_CHECK_COMP_SIDE',
    family: 'VI_TU',
    shortName: { vi: 'Kiểm mặt linh kiện', zh: '目检元件面', en: 'Inspect Component Side' },
    baseCtSec: 2.0,
    perUnitCtSec: 0.9,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh các linh kiện cần kiểm cực tính, độ cao hoặc thiếu kiện.'
    },
    templates: {
      vi: 'Kiểm tra mặt linh kiện[[ {posText}]]: không thiếu kiện, ngược cực[[ ({polarityText})]] hoặc kênh cao',
      zh: '[[{posText}]]目检元件面：无缺件、极性错误[[（{polarityText}）]]或浮高歪斜',
      en: 'Inspect component side[[ {posText}]]: no missing part, wrong polarity[[ ({polarityText})]], or lift'
    }
  },
  {
    id: 'TU_SOLDER_REPAIR',
    family: 'VI_TU',
    shortName: { vi: 'Hàn tay / Bổ hàn mỏ hàn', zh: '烙铁焊线 / 补焊', en: 'Manual Solder / Touch-Up' },
    baseCtSec: 2.2,
    perUnitCtSec: 2.4,
    defaultTool: { name: 'Mỏ hàn nhiệt (Soldering Iron)', spec: '350 ± 10°C' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chân hàn hoặc dây điện cần hàn (nhiệt độ mỏ hàn nằm ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Dùng mỏ hàn bổ hàn[[ {partName}]][[ {posText}]], vệ sinh sạch xỉ thiếc',
      zh: '用恒温烙铁[[{posText}]]补焊[[{partName}]]，清理残留锡渣',
      en: 'Solder[[ {partName}]][[ {posText}]] with iron and clean excess dross'
    }
  },
  {
    id: 'TU_DISPENSE_GLUE',
    family: 'VI_TU',
    shortName: { vi: 'Tra keo cố định / RTV', zh: '点固定胶 / 硅胶', en: 'Dispense RTV / Adhesive' },
    baseCtSec: 1.8,
    perUnitCtSec: 1.8,
    defaultTool: { name: 'Súng bắn keo (Glue Dispenser)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chân tụ / cuộn cảm / thấu kính cần tra keo chống rung.'
    },
    templates: {
      vi: 'Tra keo[[ {partName}]][[ {posText}]] đều đủ lượng, không lem vào chân giắc',
      zh: '[[{posText}]]点涂固定胶[[{partName}]]，胶量均匀且勿污染插座',
      en: 'Dispense adhesive[[ {partName}]][[ {posText}]] evenly without fouling pins'
    }
  },

  // ===================== 5. ASSEMBLY (LẮP RÁP CƠ KHÍ, TẢN NHIỆT, CÁP, VÍT, VỎ) =====================
  {
    id: 'ASM_MOUNT_PART',
    family: 'ASSEMBLY',
    shortName: { vi: 'Lắp linh kiện / Chi tiết cơ khí', zh: '组装结构件 / 配件', en: 'Assemble Part / Module' },
    baseCtSec: 1.5,
    perUnitCtSec: 1.8,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí lắp bản mạch, nút bấm, thấu kính, con lăn, quạt, nắp chắn...'
    },
    templates: {
      vi: 'Lắp[[ {qty}]] chi tiết[[ {partName}]][[ {posText}]][[ ({polarityText})]] khớp khít định vị',
      zh: '[[{posText}]]组装[[{qty}个]]配件[[{partName}]][[（{polarityText}）]]，确认贴合到位',
      en: 'Assemble[[ {qty}]] part[[ {partName}]][[ {posText}]][[ ({polarityText})]] until fully seated'
    }
  },
  {
    id: 'ASM_FASTEN_SCREW',
    family: 'ASSEMBLY',
    shortName: { vi: 'Bắt vít lực theo thứ tự', zh: '按顺序锁附螺丝', en: 'Fasten Torque Screws' },
    baseCtSec: 1.0,
    perUnitCtSec: 2.3,
    defaultTool: { name: 'Tô vít điện (Torque Driver)', spec: '2.0 ± 0.2 kgf·cm' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Chấm số 1, 2, 3 lên từng lỗ vít (lực siết ghi ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Bắt chặt[[ {qty}]] vít[[ {partName}]][[ {posText}]]',
      zh: '[[{posText}]]锁紧[[{qty}颗]][[{partName}]]螺丝固定',
      en: 'Fasten[[ {qty}]] screw[[ {partName}]][[ {posText}]]'
    }
  },
  {
    id: 'ASM_CONNECT_CABLE',
    family: 'ASSEMBLY',
    shortName: { vi: 'Cắm giắc cáp (Connector)', zh: '插接排线插头', en: 'Plug Cable Connector' },
    baseCtSec: 1.6,
    perUnitCtSec: 1.8,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh cổng cắm giắc cáp trên bản mạch.'
    },
    templates: {
      vi: 'Cắm đầu cáp[[ {partName}]] kịch vào cổng[[ {posText}]][[ ({polarityText})]]',
      zh: '[[{posText}]]将排线[[{partName}]]插头插到底接入插座[[（{polarityText}）]]',
      en: 'Plug cable[[ {partName}]] connector fully[[ {posText}]][[ ({polarityText})]]'
    }
  },
  {
    id: 'ASM_LOCK_FPC_COAX',
    family: 'ASSEMBLY',
    shortName: { vi: 'Cắm cáp FPC / Anten & Khóa lẫy', zh: '插FPC / 天线并扣紧', en: 'Connect FPC / Coax & Latch' },
    baseCtSec: 2.0,
    perUnitCtSec: 2.2,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh lẫy khóa cáp bẹt FPC (Camera/Phím) hoặc đầu bấm anten IPEX (Wifi).'
    },
    templates: {
      vi: 'Cắm cáp[[ {partName}]][[ {posText}]] kịch vạch chuẩn và ấn khóa chặt lẫy',
      zh: '[[{posText}]]将排线/天线[[{partName}]]插接到位，压下锁扣扣紧',
      en: 'Insert cable[[ {partName}]][[ {posText}]] to mark and lock retaining latch'
    }
  },
  {
    id: 'ASM_ROUTE_WIRE',
    family: 'ASSEMBLY',
    shortName: { vi: 'Đi dây & Cài rãnh chống kẹp', zh: '理线卡入走线槽', en: 'Route Wires in Channel' },
    baseCtSec: 1.6,
    perUnitCtSec: 1.2,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh các móc gài rãnh dây cần luồn gọn tránh trụ vít cấn dây.'
    },
    templates: {
      vi: 'Cài gọn dây[[ {partName}]][[ {posText}]] vào rãnh, không chồng chéo hay cấn dây',
      zh: '[[{posText}]]将线材[[{partName}]]理顺卡入线槽，确认无交叉压线',
      en: 'Route wire[[ {partName}]] neatly into channel[[ {posText}]] without pinching'
    }
  },
  {
    id: 'ASM_THERMAL_TIM',
    family: 'ASSEMBLY',
    shortName: { vi: 'Dán Pad / Bôi kem tản nhiệt', zh: '贴导热垫 / 涂散热膏', en: 'Apply Thermal Pad / Paste' },
    baseCtSec: 1.8,
    perUnitCtSec: 1.8,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh lưng IC, MOSFET hoặc mặt tản nhiệt cần phủ Pad / kem tản nhiệt.'
    },
    templates: {
      vi: 'Dán Pad / bôi kem tản nhiệt[[ {partName}]] phủ đều[[ {posText}]], không bọt khí',
      zh: '[[{posText}]]贴导热垫/涂散热膏[[{partName}]]，覆盖均匀无气泡',
      en: 'Apply thermal pad or paste[[ {partName}]] evenly[[ {posText}]] without air bubbles'
    }
  },
  {
    id: 'ASM_SEAL_GASKET',
    family: 'ASSEMBLY',
    shortName: { vi: 'Lắp Gioăng chống nước / Mylar cách điện', zh: '装防水圈 / 绝缘麦拉', en: 'Fit Gasket / Insulator Mylar' },
    baseCtSec: 1.8,
    perUnitCtSec: 1.5,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh rãnh gioăng cao su (Camera/Chuông cửa) hoặc tấm Mylar cách điện (Nguồn).'
    },
    templates: {
      vi: 'Lắp gioăng/tấm cách điện[[ {partName}]] khít vào rãnh[[ {posText}]][[ ({polarityText})]], không xoắn hay hở mép',
      zh: '[[{posText}]]将密封圈/绝缘片[[{partName}]]平整装入槽位[[（{polarityText}）]]，无扭曲翘边',
      en: 'Seat gasket/insulator[[ {partName}]] flat[[ {posText}]][[ ({polarityText})]] without twist or gap'
    }
  },
  {
    id: 'ASM_CLOSE_WELD_CASE',
    family: 'ASSEMBLY',
    shortName: { vi: 'Đóng sập vỏ / Hàn siêu âm', zh: '合盖扣紧 / 超音波熔接', en: 'Snap Cover / Ultrasonic Weld' },
    baseCtSec: 2.2,
    perUnitCtSec: 0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh khớp ngàm đóng nắp vỏ (thông số hàn siêu âm nằm ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Đóng khít vỏ[[ {partName}]][[ {posText}]] vào hết ngàm, khe vỏ đều không kẹp dây',
      zh: '[[{posText}]]合上外壳[[{partName}]]压合扣紧，缝隙均匀无夹线',
      en: 'Close cover[[ {partName}]][[ {posText}]] until fully snapped/welded with even seam'
    }
  },
  {
    id: 'ASM_TORQUE_MARK',
    family: 'ASSEMBLY',
    shortName: { vi: 'Chấm sơn dấu lực vít', zh: '螺丝点漆标记', en: 'Apply Torque Seal Mark' },
    baseCtSec: 1.2,
    perUnitCtSec: 0.6,
    defaultTool: { name: 'Bút sơn đánh dấu lực (Torque Marker)', spec: '' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Đánh số các đầu vít công suất / thanh đồng cần chấm sơn xác nhận lực.'
    },
    templates: {
      vi: 'Kiểm đủ vít và chấm sơn đánh dấu lực lên[[ {qty}]] đầu vít[[ {posText}]]',
      zh: '确认无漏锁后，[[{posText}]]对[[{qty}颗]]螺丝头点漆标记',
      en: 'Verify all screws tight and apply torque seal mark on[[ {qty}]] screw heads[[ {posText}]]'
    }
  },
  {
    id: 'ASM_PASTE_LABEL',
    family: 'ASSEMBLY',
    shortName: { vi: 'Dán Tem / Foam / Footpad', zh: '贴标签 / 泡棉 / 脚垫', en: 'Apply Label / Foam / Footpad' },
    baseCtSec: 1.4,
    perUnitCtSec: 1.8,
    defaultTool: { name: 'Nhíp ESD (ESD Tweezers)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh ô định vị dán tem thông số, tem MAC/SN, đệm Foam hoặc Footpad chuột/phím.'
    },
    templates: {
      vi: 'Dán[[ {qty}]] tấm[[ {partName}]][[ {posText}]][[ ({polarityText})]] ngay ngắn, miết phẳng',
      zh: '[[{posText}]]将[[{qty}贴]]标签/辅料[[{partName}]]粘贴平整[[（{polarityText}）]]并压平',
      en: 'Apply[[ {qty}]] label/pad[[ {partName}]][[ {posText}]][[ ({polarityText})]] and press flat'
    }
  },
  {
    id: 'ASM_PLACE_JIG',
    family: 'ASSEMBLY',
    shortName: { vi: 'Đặt cụm chi tiết vào Jig lắp', zh: '半成品放入组装治具', en: 'Place Unit in Assembly Jig' },
    baseCtSec: 2.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Jig lắp ráp (Assembly Jig)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh lòng khuôn định vị đặt bán thành phẩm.'
    },
    templates: {
      vi: 'Đặt cụm[[ {partName}]] vào lòng Jig[[ {posText}]][[ ({polarityText})]], nằm phẳng không kênh',
      zh: '将半成品[[{partName}]]放入治具定位槽[[（{posText}）]][[（{polarityText}）]]，确认平贴到位',
      en: 'Place sub-assembly[[ {partName}]] flat into assembly jig[[ {posText}]][[ ({polarityText})]]'
    }
  },
  {
    id: 'ASM_CHECK_MAT',
    family: 'ASSEMBLY',
    shortName: { vi: 'Kiểm vật tư trước lắp', zh: '组装前物料点检', en: 'Check Material Appearance' },
    baseCtSec: 1.8,
    perUnitCtSec: 0.4,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh bề mặt vỏ / ống kính / phím cần kiểm trầy xước trước khi lắp.'
    },
    templates: {
      vi: 'Kiểm tra vật tư[[ {partName}]] đúng chủng loại, bề mặt không trầy xước hay nứt vỡ',
      zh: '点检物料[[{partName}]]规格无误，表面无刮伤、裂纹或异物',
      en: 'Verify material[[ {partName}]] type and check surface has no scratch or crack'
    }
  },

  // ===================== 6. TEST (ICT, AN TOÀN HI-POT, BURN-IN, FCT / RF / AV) =====================
  {
    id: 'TST_LOAD_FIXTURE',
    family: 'TEST',
    shortName: { vi: 'Gá Jig Test & Cắm đầu đo', zh: '放入测试治具并接线', en: 'Load Test Fixture & Probes' },
    baseCtSec: 2.8,
    perUnitCtSec: 0,
    defaultTool: { name: 'Jig đo kiểm (Test Fixture)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh giắc cắm nguồn/tín hiệu và cần gạt khóa Jig Test.'
    },
    templates: {
      vi: 'Đặt sản phẩm vào Jig đo, cắm đầu đo / hạ cần ép[[ {posText}]] chắc chắn',
      zh: '将待测品放入测试治具，[[{posText}]]接好测试端/下压手柄到位',
      en: 'Load unit into test fixture and engage probes/clamp[[ {posText}]]'
    }
  },
  {
    id: 'TST_RUN_JUDGE',
    family: 'TEST',
    shortName: { vi: 'Chạy FCT/ATE & Phân loại PASS/FAIL', zh: '扫码测试并判定良品', en: 'Run FCT/ATE & Judge PASS/FAIL' },
    baseCtSec: 4.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Hệ thống Test ATE & Súng Scan', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng màn hình báo PASS/FAIL (tên chương trình Test ghi ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Quét mã chạy Test, xem kết quả[[ {posText}]]: PASS chuyển tiếp, FAIL bỏ khay NG',
      zh: '扫码启动测试，[[{posText}]]确认结果：PASS流下站，FAIL贴标入NG盒',
      en: 'Scan to run test and check result[[ {posText}]]: pass PASS unit; isolate FAIL in NG bin'
    }
  },
  {
    id: 'TST_HIPOT_SAFETY',
    family: 'TEST',
    shortName: { vi: 'Đo An toàn điện Hi-Pot / Tiếp địa', zh: '安规耐压测试 (Hi-Pot)', en: 'Run Hi-Pot Safety Test' },
    baseCtSec: 4.2,
    perUnitCtSec: 0,
    defaultTool: { name: 'Máy đo an toàn điện (Hi-Pot Tester)', spec: 'AC 3.0kV / 3s' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh cổng kết nối máy đo Hi-Pot (điện áp & thời gian nằm ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Kết nối đầu đo AC/DC[[ {posText}]], chạy kiểm an toàn điện Hi-Pot và xác nhận báo PASS',
      zh: '[[{posText}]]接好AC/DC测试线，启动安规耐压测试并确认PASS',
      en: 'Connect AC/DC leads[[ {posText}]], run Hi-Pot safety test, and confirm PASS'
    }
  },
  {
    id: 'TST_BURNIN_AGING',
    family: 'TEST',
    shortName: { vi: 'Cắm tải Lão hóa (Burn-in)', zh: '上架通电老化 (Burn-in)', en: 'Load Burn-in Aging Rack' },
    baseCtSec: 3.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Xe / Tủ lão hóa tải (Burn-in Rack)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh khe cắm tải và đèn báo trạng thái trên xe Burn-in.'
    },
    templates: {
      vi: 'Cắm sản phẩm lên kệ Burn-in[[ {posText}]], cấp tải lão hóa và kiểm đèn báo',
      zh: '[[{posText}]]将产品接入老化架，通电负载老化并确认指示灯正常',
      en: 'Plug unit into burn-in slot[[ {posText}]], apply aging load, and check LED'
    }
  },
  {
    id: 'TST_PERIPHERAL_AV_RF',
    family: 'TEST',
    shortName: { vi: 'Test Phím / Chuột / Hình ảnh / Âm thanh', zh: '按键/光学/音视频功能点检', en: 'Test Keys / Optical / Audio-Video' },
    baseCtSec: 4.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Trạm Test Chức năng', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh cụm phím/con lăn (Phím/Chuột), ống kính/loa/mic (Camera/Chuông) hoặc đèn RF (Wifi).'
    },
    templates: {
      vi: 'Thao tác kiểm tra chức năng[[ {posText}]] theo màn hình, xác nhận 100% PASS',
      zh: '按屏幕提示[[{posText}]]逐项测试功能，确认全部项目PASS',
      en: 'Test functional items[[ {posText}]] per screen prompt and confirm 100% PASS'
    }
  },

  // ===================== 7. PACKING (VỆ SINH, PHỤ KIỆN, TÚI/KHAY & ĐÓNG THÙNG) =====================
  {
    id: 'PK_FINAL_VERIFY',
    family: 'PACKING',
    shortName: { vi: 'Vệ sinh & Đối chiếu tem cuối', zh: '外观清洁及核对标签', en: 'Final Clean & Label Check' },
    baseCtSec: 2.8,
    perUnitCtSec: 0,
    defaultTool: { name: 'Khăn sạch không bụi', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh bề mặt sản phẩm và tem S/N / MAC cần kiểm trước khi đóng gói.'
    },
    templates: {
      vi: 'Vệ sinh sạch bề mặt, kiểm tra ngoại quan và đối chiếu tem mã vạch[[ {posText}]] rõ nét',
      zh: '清洁产品表面无脏污刮伤，[[{posText}]]核对条码标签清晰完整',
      en: 'Wipe exterior clean, inspect cosmetics, and verify barcode label[[ {posText}]] is legible'
    }
  },
  {
    id: 'PK_BAG_TRAY',
    family: 'PACKING',
    shortName: { vi: 'Bó dây, Vào túi ESD / Xếp khay', zh: '扎线装袋及摆入托盘', en: 'Bag Unit & Arrange in Tray' },
    baseCtSec: 2.4,
    perUnitCtSec: 0.9,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chiều đặt sản phẩm vào túi ESD, khay vách ngăn hoặc hộp màu.'
    },
    templates: {
      vi: 'Cho sản phẩm vào túi/khay[[ {partName}]][[ {posText}]][[ ({polarityText})]], xếp đúng chiều',
      zh: '[[{posText}]]将良品装入包装袋/托盘[[{partName}]][[（{polarityText}）]]，按方向整齐摆放',
      en: 'Place unit into bag/tray[[ {partName}]][[ {posText}]][[ ({polarityText})]] in proper orientation'
    }
  },
  {
    id: 'PK_KITTING_ACCESSORY',
    family: 'PACKING',
    shortName: { vi: 'Bỏ phụ kiện / Sách HDSD / Cáp', zh: '放入配件 / 说明书', en: 'Pack Accessories & Manual' },
    baseCtSec: 2.0,
    perUnitCtSec: 1.0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh ngăn đặt cáp nguồn, đầu thu USB, bộ ốc treo hoặc sách hướng dẫn trong hộp.'
    },
    templates: {
      vi: 'Đặt đủ[[ {qty}]] phụ kiện[[ {partName}]][[ {posText}]] vào hộp, không để sót',
      zh: '[[{posText}]]将[[{qty}件]]配件[[{partName}]]放入盒内，确认齐全无漏装',
      en: 'Place[[ {qty}]] accessory[[ {partName}]] into box[[ {posText}]]; verify nothing is missing'
    }
  },
  {
    id: 'PK_SEAL_CARTON',
    family: 'PACKING',
    shortName: { vi: 'Đóng thùng, Dán tem & Quét MES', zh: '封箱、贴标及扫码过站', en: 'Seal Carton, Label & Scan' },
    baseCtSec: 4.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Băng keo & Súng Scan MES', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí dán tem thùng ngoài (Carton Label).'
    },
    templates: {
      vi: 'Kiểm đủ số lượng[[ ({qty} hộp)]], dán kín thùng[[ {partName}]], dán tem thùng[[ {posText}]] và quét mã MES',
      zh: '核对数量[[（{qty}盒）]]无误后封好外箱[[{partName}]]，[[{posText}]]贴外箱标并扫码过站',
      en: 'Verify full quantity[[ ({qty} units)]], seal carton[[ {partName}]], apply carton label[[ {posText}]], and scan MES'
    }
  },

  // ===================== 8. SMT (IN THIẾC · GẮN CHIP · REFLOW · AOI · TÁCH BẢN) =====================
  {
    id: 'SMT_LOAD_FEEDER',
    family: 'SMT',
    shortName: { vi: 'Nạp & Quét cuộn liệu Feeder', zh: '上料及扫码核对飞达', en: 'Load & Scan SMT Feeder' },
    baseCtSec: 3.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Súng quét mã vạch', spec: 'MES' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh khe Feeder hoặc tem cuộn liệu SMT.'
    },
    templates: {
      vi: 'Quét mã xác nhận cuộn liệu[[ {partName}]] và nạp vào khe Feeder[[ {posText}]] đúng vị trí',
      zh: '扫码核对料盘[[{partName}]]并[[{posText}]]装入对应飞达槽位',
      en: 'Scan reel[[ {partName}]] and load onto Feeder slot[[ {posText}]]'
    }
  },
  {
    id: 'SMT_PRINT_SPI',
    family: 'SMT',
    shortName: { vi: 'In kem hàn & Kiểm tra SPI', zh: '锡膏印刷及SPI检测', en: 'Solder Paste Print & SPI' },
    baseCtSec: 3.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Máy in kem hàn', spec: 'SPI' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng pad kiểm tra độ dày và độ lệch kem hàn SPI.'
    },
    templates: {
      vi: 'In kem hàn và kiểm tra SPI[[ {partName}]][[ {posText}]]: kem hàn đều, không lệch hay thiếu thiếc',
      zh: '[[{posText}]]印刷锡膏并通过SPI检测[[{partName}]]：焊膏均匀无偏位少锡',
      en: 'Print solder paste and inspect SPI[[ {partName}]][[ {posText}]]: uniform deposit, no offset or insufficiency'
    }
  },
  {
    id: 'SMT_PICK_PLACE',
    family: 'SMT',
    shortName: { vi: 'Gắn chip SMT & Kiểm mẫu đầu', zh: 'SMT贴片及首件确认', en: 'SMT Placement & First Article' },
    baseCtSec: 3.0,
    perUnitCtSec: 0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chiều đưa mạch lên máy gắn chip.'
    },
    templates: {
      vi: 'Nạp bản mạch[[ {partName}]] chạy máy gắn chip[[ {posText}]][[ ({polarityText})]] và xác nhận mẫu đầu tiên',
      zh: '将基板[[{partName}]]送入贴片机[[（{posText}）]][[（{polarityText}）]]并完成首件确认',
      en: 'Feed PCB[[ {partName}]] into pick-and-place[[ {posText}]][[ ({polarityText})]] and verify first article'
    }
  },
  {
    id: 'SMT_REFLOW_PROFILE',
    family: 'SMT',
    shortName: { vi: 'Chạy lò Reflow & Kiểm nhiệt', zh: '回流焊过炉及炉温确认', en: 'Reflow Oven & Thermal Profile' },
    baseCtSec: 2.5,
    perUnitCtSec: 0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chiều chạy mạch vào lò Reflow (nhiệt độ hồ sơ lò nằm ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Kiểm thông số lò Reflow và đưa bản mạch[[ {partName}]] qua lò[[ ({polarityText})]] ổn định',
      zh: '确认回流焊炉温并将基板[[{partName}]]平稳过炉[[（{polarityText}）]]',
      en: 'Verify reflow profile and feed PCB[[ {partName}]] smoothly through oven[[ ({polarityText})]]'
    }
  },
  {
    id: 'SMT_AOI_XRAY',
    family: 'SMT',
    shortName: { vi: 'Kiểm AOI / X-Ray sau hàn', zh: 'AOI / X-Ray 焊后检测', en: 'AOI / X-Ray Inspection' },
    baseCtSec: 3.5,
    perUnitCtSec: 0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí IC/BGA cần xác nhận trên AOI / X-Ray.'
    },
    templates: {
      vi: 'Kiểm tra AOI / X-Ray[[ {partName}]][[ {posText}]], xác nhận đạt chuẩn không lệch hay hở hàn',
      zh: '[[{posText}]]通过AOI/X-Ray检测[[{partName}]]，确认无偏位虚焊',
      en: 'Inspect via AOI/X-Ray[[ {partName}]][[ {posText}]]; confirm no offset or open solder'
    }
  },
  {
    id: 'SMT_DEPANEL_ROUTER',
    family: 'SMT',
    shortName: { vi: 'Tách bản mạch (Router / V-cut)', zh: '分板机分板作业', en: 'Depanel PCB (Router / V-cut)' },
    baseCtSec: 3.2,
    perUnitCtSec: 0.4,
    defaultTool: { name: 'Máy tách bản', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh đường cắt V-cut hoặc vị trí tách bản mạch.'
    },
    templates: {
      vi: 'Tách bản mạch[[ {partName}]] thành[[ {qty}]] bản đơn[[ {posText}]] và làm sạch bụi cạnh mạch',
      zh: '[[{posText}]]将拼板[[{partName}]]分板成[[{qty}片]]单板并清理板边粉尘',
      en: 'Depanel PCB[[ {partName}]] into[[ {qty}]] boards[[ {posText}]] and clean edge dust'
    }
  },

  // ===================== 9. BỔ SUNG CHUYÊN SÂU (ASSY / TEST / PACK) =====================
  {
    id: 'ASM_PEEL_FILM',
    family: 'ASSEMBLY',
    shortName: { vi: 'Bóc màng bảo vệ ống kính / mặt', zh: '撕除镜头 / 表面保护膜', en: 'Peel Protective Film' },
    baseCtSec: 1.5,
    perUnitCtSec: 0.4,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh khu vực bóc màng bảo vệ ống kính, màn hình hoặc mặt bóng.'
    },
    templates: {
      vi: 'Bóc sạch[[ {qty}]] màng bảo vệ[[ {partName}]][[ {posText}]], không để lại vết keo hay dấu vân tay',
      zh: '[[{posText}]]撕净[[{qty}张]]保护膜[[{partName}]]，表面无残胶及指纹',
      en: 'Peel off[[ {qty}]] protective film[[ on {partName}]][[ {posText}]], leaving no residue or fingerprints'
    }
  },
  {
    id: 'TST_FLASH_FW',
    family: 'TEST',
    shortName: { vi: 'Nạp Firmware / Ghi mã MAC', zh: '烧录固件 / 写入MAC码', en: 'Flash Firmware / Write MAC' },
    baseCtSec: 4.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Jig đo kiểm', spec: 'FW' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh cổng nạp hoặc trạng thái PASS trên màn hình nạp Firmware (phiên bản FW nằm ở cột Spec).'
    },
    templates: {
      vi: 'Kết nối cổng nạp[[ {posText}]], nạp Firmware và xác nhận hoàn tất báo PASS',
      zh: '[[{posText}]]连接烧录接口，烧录固件并确认显示PASS',
      en: 'Connect programming port[[ {posText}]], flash firmware, and confirm PASS'
    }
  },
  {
    id: 'PK_FOLD_BOX',
    family: 'PACKING',
    shortName: { vi: 'Gấp hộp màu & Lót xốp', zh: '折彩盒及放缓冲泡棉', en: 'Fold Gift Box & Insert Foam' },
    baseCtSec: 2.8,
    perUnitCtSec: 0.4,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí gấp mép hộp hoặc đặt đệm xốp chống sốc.'
    },
    templates: {
      vi: 'Gấp dựng hộp[[ {partName}]], đặt[[ {qty}]] đệm xốp[[ {posText}]] ngay ngắn không rách mép',
      zh: '折好彩盒[[{partName}]]并[[{posText}]]放入[[{qty}件]]缓冲泡棉，边角平整无破损',
      en: 'Fold box[[ {partName}]] and place[[ {qty}]] protective foam[[ {posText}]] neatly without tears'
    }
  },
  {
    id: 'PK_WEIGH_CHECK',
    family: 'PACKING',
    shortName: { vi: 'Cân trọng lượng kiểm thiếu', zh: '称重检查防漏装', en: 'Weigh Check for Completeness' },
    baseCtSec: 2.2,
    perUnitCtSec: 0,
    defaultTool: { name: 'Cân điện tử', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh màn hình cân điện tử (dải trọng lượng đạt chuẩn ghi ở cột Spec bảng Tool/Equipment).'
    },
    templates: {
      vi: 'Đặt[[ {partName}]] lên cân điện tử kiểm trọng lượng đạt chuẩn[[ {posText}]]',
      zh: '将[[{partName}]]放上电子秤核对重量达标[[（{posText}）]]',
      en: 'Place[[ {partName}]] on digital scale and verify weight within spec[[ {posText}]]'
    }
  }
];

/**
 * Detect Station Family from a user-entered Station Label (e.g. "Input", "HI1", "DIP2", "WS1", "VI1", "A1", "HIPOT1", "FT1", "PK1").
 */
export function detectStationFamily(stationCode = '') {
  const clean = String(stationCode || '').trim().toUpperCase().replace(/[^A-Z]/g, '');
  if (!clean) return 'ASSEMBLY';

  const candidates = [];
  for (const fam of Object.values(STATION_FAMILIES)) {
    for (const pfx of fam.prefixes) {
      if (clean === pfx || clean.startsWith(pfx)) {
        candidates.push({ familyId: fam.id, len: pfx.length });
      }
    }
  }
  if (candidates.length > 0) {
    candidates.sort((a, b) => b.len - a.len);
    return candidates[0].familyId;
  }
  return 'ASSEMBLY';
}

export function buildDefaultStationTitle(stationCode = '', familyId = null) {
  const famId = familyId || detectStationFamily(stationCode);
  const fam = STATION_FAMILIES[famId] || STATION_FAMILIES.ASSEMBLY;
  const numMatch = String(stationCode || '').trim().match(/(\d+)$/);
  const suffix = numMatch ? ` ${numMatch[1]}` : '';
  return {
    vi: `${fam.defaultTitle.vi}${suffix}`,
    zh: `${fam.defaultTitle.zh}${suffix}`,
    en: `${fam.defaultTitle.en}${suffix}`
  };
}

/**
 * Normalize library source: accepts either a `project` object or `{ customActionLabels, labelOverrides, deletedBuiltinIds }` or raw array.
 */
function extractLibraryState(libOrProject) {
  if (!libOrProject) {
    return { customActionLabels: [], labelOverrides: {}, polarityOverrides: {}, deletedBuiltinIds: [] };
  }
  if (Array.isArray(libOrProject)) {
    return { customActionLabels: libOrProject, labelOverrides: {}, polarityOverrides: {}, deletedBuiltinIds: [] };
  }
  return {
    customActionLabels: libOrProject.customActionLabels || [],
    labelOverrides: libOrProject.labelOverrides || {},
    polarityOverrides: libOrProject.polarityOverrides || {},
    deletedBuiltinIds: libOrProject.deletedBuiltinIds || []
  };
}

export function getEffectivePolarityOptions(libOrProject = null) {
  const { polarityOverrides } = extractLibraryState(libOrProject);
  const out = {};
  for (const [k, def] of Object.entries(POLARITY_OPTIONS)) {
    const ov = polarityOverrides[k];
    out[k] = ov
      ? {
          ...def,
          label: ov.label ?? def.label,
          text: {
            vi: ov.text?.vi ?? def.text.vi,
            zh: ov.text?.zh ?? def.text.zh,
            en: ov.text?.en ?? def.text.en
          },
          isOverridden: true
        }
      : { ...def, text: { ...def.text }, isOverridden: false };
  }
  return out;
}

export function savePolarityOverride(project, polarityId, updated) {
  if (!POLARITY_OPTIONS[polarityId]) return;
  project.polarityOverrides = project.polarityOverrides || {};
  project.polarityOverrides[polarityId] = {
    label: updated.label ?? POLARITY_OPTIONS[polarityId].label,
    text: {
      vi: updated.vi ?? POLARITY_OPTIONS[polarityId].text.vi,
      zh: updated.zh ?? POLARITY_OPTIONS[polarityId].text.zh,
      en: updated.en ?? POLARITY_OPTIONS[polarityId].text.en
    }
  };
}

export function resetPolarityOverride(project, polarityId) {
  if (project.polarityOverrides) {
    delete project.polarityOverrides[polarityId];
  }
}

function enrichCopilotFields(lbl) {
  const meta = LABEL_COPILOT_META[lbl.id] || null;
  const copilotTrack = lbl.copilotTrack || meta?.copilotTrack || familyToCopilotTrack(lbl.family);
  const viTriggers = Array.isArray(lbl.viTriggers) && lbl.viTriggers.length > 0
    ? lbl.viTriggers
    : (meta?.viTriggers || [String(lbl.shortName?.vi || '').toLowerCase()].filter(Boolean));
  const notFor = lbl.notFor !== undefined ? lbl.notFor : (meta?.notFor || '');
  return {
    ...lbl,
    copilotTrack,
    viTriggers,
    notFor
  };
}

export function getAllEffectiveActionLabels(libOrProject = null) {
  const { customActionLabels, labelOverrides, deletedBuiltinIds } = extractLibraryState(libOrProject);
  const deletedSet = new Set(deletedBuiltinIds);

  const builtins = BUILTIN_ACTION_LABELS.filter((b) => !deletedSet.has(b.id)).map((b) => {
    const ov = labelOverrides[b.id];
    if (!ov) {
      return enrichCopilotFields({ ...b, isBuiltin: true, isOverridden: false });
    }
    return enrichCopilotFields({
      ...b,
      ...ov,
      id: b.id,
      shortName: { ...b.shortName, ...(ov.shortName || {}) },
      templates: { ...b.templates, ...(ov.templates || {}) },
      defaultTool: ov.defaultTool !== undefined ? ov.defaultTool : b.defaultTool,
      promptConfig: { ...b.promptConfig, ...(ov.promptConfig || {}) },
      isBuiltin: true,
      isOverridden: true
    });
  });

  const customs = customActionLabels.map((c) =>
    enrichCopilotFields({
      ...c,
      isBuiltin: false,
      isCustom: true
    })
  );

  return [...builtins, ...customs];
}

export const EMPTY_ACTION_LABEL_ID = 'EMPTY_TEXT';

export const EMPTY_ACTION_LABEL_DEF = Object.freeze({
  id: EMPTY_ACTION_LABEL_ID,
  family: 'EMPTY',
  isSpecialEmpty: true,
  shortName: {
    vi: '∅ Trống (Không chữ)',
    zh: '∅ 空白（无文字框）',
    en: '∅ Empty (No TextBox)'
  },
  baseCtSec: 0,
  perUnitCtSec: 0,
  defaultTool: null,
  promptConfig: {
    focusTool: 'SELECT',
    hintVi: 'Ảnh không kèm ô nội dung bên dưới'
  },
  templates: {
    vi: '',
    zh: '',
    en: ''
  }
});

export function isEmptyActionLabel(idOrSub) {
  if (!idOrSub) return false;
  if (typeof idOrSub === 'string') return idOrSub === EMPTY_ACTION_LABEL_ID;
  return Boolean(idOrSub.textEmpty) || idOrSub.actionLabelId === EMPTY_ACTION_LABEL_ID;
}

export function getActionLabelsForFamily(familyId, libOrProject = null) {
  const all = getAllEffectiveActionLabels(libOrProject);
  const primary = all.filter((a) => a.family === familyId);
  const others = all.filter((a) => a.family !== familyId);
  return { primary, others };
}

export function getActionLabelsByCopilotTrack(trackId, libOrProject = null) {
  const target = String(trackId || 'AS').toUpperCase();
  const all = getAllEffectiveActionLabels(libOrProject);
  const primary = all.filter((a) => a.copilotTrack === target);
  const others = all.filter((a) => a.copilotTrack !== target);
  return { primary, others };
}

export function findActionLabelById(actionLabelId, libOrProject = null) {
  if (actionLabelId === EMPTY_ACTION_LABEL_ID) {
    return EMPTY_ACTION_LABEL_DEF;
  }
  const all = getAllEffectiveActionLabels(libOrProject);
  return all.find((a) => a.id === actionLabelId) || all[0] || BUILTIN_ACTION_LABELS[0];
}

/**
 * Update any Action Label (either built-in via `project.labelOverrides[id]` or custom in `project.customActionLabels`).
 */
export function saveActionLabelUpdate(project, updatedLabel) {
  project.labelOverrides = project.labelOverrides || {};
  project.customActionLabels = project.customActionLabels || [];

  const isBuiltin = BUILTIN_ACTION_LABELS.some((b) => b.id === updatedLabel.id);
  const family = updatedLabel.family || 'ASSEMBLY';
  const rawTriggers = Array.isArray(updatedLabel.viTriggers)
    ? updatedLabel.viTriggers
    : typeof updatedLabel.viTriggers === 'string'
    ? updatedLabel.viTriggers.split(/[,;\n]+/)
    : null;
  const cleanTriggers = rawTriggers
    ? rawTriggers.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean)
    : undefined;

  const cleanPayload = {
    id: updatedLabel.id,
    family,
    copilotTrack: updatedLabel.copilotTrack || familyToCopilotTrack(family),
    shortName: {
      vi: String(updatedLabel.shortName?.vi || 'Thao tác').trim(),
      zh: String(updatedLabel.shortName?.zh || updatedLabel.shortName?.vi || '').trim(),
      en: String(updatedLabel.shortName?.en || updatedLabel.shortName?.vi || '').trim()
    },
    baseCtSec: Math.max(0, Number(updatedLabel.baseCtSec) || 0),
    perUnitCtSec: Math.max(0, Number(updatedLabel.perUnitCtSec) || 0),
    defaultTool: updatedLabel.defaultTool?.name
      ? { name: String(updatedLabel.defaultTool.name).trim(), spec: String(updatedLabel.defaultTool.spec || '').trim() }
      : null,
    promptConfig: {
      focusTool: updatedLabel.promptConfig?.focusTool || 'REGION_BOX',
      hintVi: String(updatedLabel.promptConfig?.hintVi || '').trim()
    },
    templates: {
      vi: String(updatedLabel.templates?.vi || '').trim(),
      zh: String(updatedLabel.templates?.zh || '').trim(),
      en: String(updatedLabel.templates?.en || '').trim()
    }
  };
  if (cleanTriggers && cleanTriggers.length > 0) {
    cleanPayload.viTriggers = cleanTriggers;
  }
  if (updatedLabel.notFor !== undefined) {
    cleanPayload.notFor = String(updatedLabel.notFor || '').trim();
  }

  if (isBuiltin) {
    project.labelOverrides[updatedLabel.id] = cleanPayload;
  } else {
    const idx = project.customActionLabels.findIndex((c) => c.id === updatedLabel.id);
    if (idx >= 0) {
      project.customActionLabels[idx] = { ...cleanPayload, isCustom: true };
    } else {
      project.customActionLabels.push({ ...cleanPayload, isCustom: true });
    }
  }
  return findActionLabelById(updatedLabel.id, project);
}

/**
 * Reset an overridden built-in label back to factory default, or delete a custom label.
 */
export function resetOrDeleteActionLabel(project, actionLabelId) {
  project.labelOverrides = project.labelOverrides || {};
  project.customActionLabels = project.customActionLabels || [];
  project.deletedBuiltinIds = project.deletedBuiltinIds || [];

  const isBuiltin = BUILTIN_ACTION_LABELS.some((b) => b.id === actionLabelId);
  if (isBuiltin) {
    if (project.labelOverrides[actionLabelId]) {
      delete project.labelOverrides[actionLabelId];
      return { action: 'RESET_BUILTIN' };
    }
    return { action: 'NO_OP_BUILTIN' };
  }

  project.customActionLabels = project.customActionLabels.filter((c) => c.id !== actionLabelId);
  return { action: 'DELETED_CUSTOM' };
}

/**
 * Reset all built-in label & polarity overrides back to the latest factory standard while preserving custom labels.
 */
export function resetAllBuiltinOverrides(project) {
  if (!project) return;
  project.labelOverrides = {};
  project.polarityOverrides = {};
  project.deletedBuiltinIds = [];
}

export function createCustomActionLabel({
  family = 'ASSEMBLY',
  copilotTrack = '',
  shortVi = 'Thao tác mới',
  shortZh = '',
  shortEn = '',
  templateVi = '',
  templateZh = '',
  templateEn = '',
  viTriggers = [],
  notFor = '',
  baseCtSec = 2.0,
  perUnitCtSec = 0,
  defaultTool = null,
  focusTool = 'REGION_BOX',
  hintVi = 'Khoanh vùng thao tác trên ảnh và điền biến số nếu có.'
}) {
  const id = `CUSTOM_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const cleanTriggers = (Array.isArray(viTriggers) ? viTriggers : String(viTriggers || '').split(/[,;\n]+/))
    .map((t) => String(t || '').trim().toLowerCase())
    .filter(Boolean);
  return {
    id,
    isCustom: true,
    family,
    copilotTrack: copilotTrack || familyToCopilotTrack(family),
    shortName: {
      vi: shortVi,
      zh: shortZh || (templateZh ? templateZh.slice(0, 14) : shortVi),
      en: shortEn || (templateEn ? templateEn.slice(0, 24) : shortVi)
    },
    viTriggers: cleanTriggers.length > 0 ? cleanTriggers : [String(shortVi || '').trim().toLowerCase()].filter(Boolean),
    notFor: String(notFor || '').trim(),
    baseCtSec: Number(baseCtSec) >= 0 ? Number(baseCtSec) : 2.0,
    perUnitCtSec: Number(perUnitCtSec) >= 0 ? Number(perUnitCtSec) : 0,
    defaultTool: defaultTool?.name ? { name: defaultTool.name, spec: defaultTool.spec || '' } : null,
    promptConfig: {
      focusTool,
      hintVi
    },
    templates: {
      vi: templateVi || shortVi,
      zh: templateZh || templateVi || shortVi,
      en: templateEn || templateVi || shortVi
    }
  };
}
