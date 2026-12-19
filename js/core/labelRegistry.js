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

export const LIB_SCHEMA_VERSION = 2;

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
    token: 'locations',
    label: 'Vị trí {locations}',
    bindingDesc: 'Liên kết tự động với khung Khoanh Vị trí / Số thứ tự ①②③ trên ảnh & cột Remark bảng BOM',
    chipInsert: {
      vi: '[[ tại {locations}]]',
      zh: '[[ {locations} 处]]',
      en: '[[ at {locations}]]'
    }
  },
  {
    token: 'partName',
    label: 'Tên liệu {partName}',
    bindingDesc: 'Liên kết với ô Tên liệu & tự động tổng hợp xuống bảng BOM đáy trang',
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
      vi: '[[ ({qty} pcs)]]',
      zh: '[[（{qty}pcs）]]',
      en: '[[ ({qty} pcs)]]'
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
  },
  {
    token: 'toolName',
    label: 'Dụng cụ {toolName}',
    bindingDesc: 'Tự động đưa tên dụng cụ / đồ gá xuống bảng Tool/Equipment đáy trang',
    chipInsert: {
      vi: '[[ bằng {toolName}]]',
      zh: '[[使用{toolName}]]',
      en: '[[ using {toolName}]]'
    }
  },
  {
    token: 'toolSpec',
    label: 'Thông số {toolSpec}',
    bindingDesc: 'Hiển thị lực siết / nhiệt độ / điện áp và đưa xuống cột Spec bảng Tool/Equipment',
    chipInsert: {
      vi: '[[ ({toolSpec})]]',
      zh: '[[（{toolSpec}）]]',
      en: '[[ ({toolSpec})]]'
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
  INPUT: {
    id: 'INPUT',
    nameVi: 'Đầu chuyền & Gá khuôn (Input)',
    prefixes: ['IN', 'INPUT', 'LOAD', 'SMT'],
    defaultTitle: { vi: 'Đầu chuyền & Gá khuôn', zh: '投入及装治具', en: 'Line Input & Carrier Load' },
    badgeColor: '#2563eb'
  },
  HI_DIP: {
    id: 'HI_DIP',
    nameVi: 'Cắm linh kiện PTH (HI / DIP)',
    prefixes: ['HI', 'DIP', 'PTH', 'AI', 'MI'],
    defaultTitle: { vi: 'Cắm linh kiện PTH', zh: '手插插件作业', en: 'PTH Hand Insertion' },
    badgeColor: '#0891b2'
  },
  WAVE: {
    id: 'WAVE',
    nameVi: 'Hàn sóng & Cắt chân (Wave)',
    prefixes: ['WS', 'WAVE', 'UNLOAD', 'OUT', 'CUT', 'TRIM'],
    defaultTitle: { vi: 'Hàn sóng & Ra khuôn', zh: '波峰焊及下板', en: 'Wave Solder & Unload' },
    badgeColor: '#d97706'
  },
  VI_TU: {
    id: 'VI_TU',
    nameVi: 'Ngoại quan, Bổ hàn & Keo (VI / TU)',
    prefixes: ['VI', 'TU', 'QC', 'OQC', 'CHK', 'CHECK', 'AOI', 'GLUE'],
    defaultTitle: { vi: 'Kiểm ngoại quan & Bổ hàn', zh: '目检及补焊作业', en: 'Visual Inspect & Touch-Up' },
    badgeColor: '#7c3aed'
  },
  ASSEMBLY: {
    id: 'ASSEMBLY',
    nameVi: 'Lắp ráp hoàn thiện (Assembly)',
    prefixes: ['A', 'ASM', 'ASSY', 'FA', 'OP', 'MECH'],
    defaultTitle: { vi: 'Lắp ráp công đoạn', zh: '组装作业', en: 'Assembly Operation' },
    badgeColor: '#059669'
  },
  TEST: {
    id: 'TEST',
    nameVi: 'Đo kiểm & Lão hóa (Test / Burn-in)',
    prefixes: ['FT', 'FCT', 'ICT', 'TST', 'TEST', 'ATE', 'HIPOT', 'BURN', 'AGING', 'RF'],
    defaultTitle: { vi: 'Đo kiểm chức năng & An toàn', zh: '功能及安规测试', en: 'Functional & Safety Test' },
    badgeColor: '#dc2626'
  },
  PACKING: {
    id: 'PACKING',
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
      vi: 'Đặt bản mạch[[ {partName}]] vào khuôn[[ ({polarityText})]], khớp đúng chốt định vị',
      zh: '将基板[[{partName}]]放入治具[[（{polarityText}）]]，对准定位柱平放',
      en: 'Place PCB[[ {partName}]] into carrier[[ ({polarityText})]], aligned with guide pins'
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
      vi: 'Gạt khóa[[ {qty}]] chốt giữ[[ tại {locations}]], cố định mạch sát đáy khuôn',
      zh: '扣紧[[ {locations} 处]][[ {qty} 个]]定位锁扣，确认基板平贴治具',
      en: 'Lock[[ {qty}]] clamps[[ at {locations}]] to hold board flat in carrier'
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
      vi: 'Kiểm tra ngoại quan PCB và quét mã vạch[[ tại {locations}]] lên MES',
      zh: '目检基板外观无异常，扫描[[ {locations} 处]]条码过站',
      en: 'Check PCB appearance and scan barcode[[ at {locations}]] into MES'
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
      vi: 'Lắp nắp che hàn / dán băng keo nhiệt[[ {partName}]][[ tại {locations}]] che kín vùng cấm hàn',
      zh: '[[于 {locations} ]]装上挡锡盖/贴高温胶带[[{partName}]]，遮蔽禁焊区',
      en: 'Apply solder shield or high-temp tape[[ {partName}]][[ at {locations}]] over keep-out zone'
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
      hintVi: 'Khoanh vị trí cắm trên PCB, nhập Vị trí (EC1, D1...) và chọn Cực tính.'
    },
    templates: {
      vi: 'Cắm[[ {qty}]] linh kiện[[ {partName}]][[ vào {locations}]], đúng cực tính[[ ({polarityText})]], ấn sát mặt PCB',
      zh: '将[[ {qty} 颗]]元件[[{partName}]]插入PCB[[ {locations}]]，确认极性[[（{polarityText}）]]并贴紧板面',
      en: 'Insert[[ {qty}]] polarized part[[ {partName}]][[ into {locations}]][[ ({polarityText})]] flush with PCB'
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
      hintVi: 'Khoanh vị trí cắm trên PCB và nhập Vị trí (CN1, L1, T1...).'
    },
    templates: {
      vi: 'Cắm[[ {qty}]] linh kiện[[ {partName}]][[ vào {locations}]], ấn sát mặt PCB không kênh nghiêng',
      zh: '将[[ {qty} 颗]]元件[[{partName}]]插入PCB[[ {locations}]]，插到底贴紧板面无歪斜',
      en: 'Insert[[ {qty}]] component[[ {partName}]][[ into {locations}]] flush with PCB without tilt'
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
      vi: 'Ấn linh kiện[[ {partName}]][[ tại {locations}]] vào kịch ngàm giữ, đảm bảo đứng thẳng',
      zh: '按压[[ {locations} 处]]元件[[{partName}]]使卡扣锁紧到位，保持垂直',
      en: 'Press part[[ {partName}]][[ at {locations}]] until retaining clip locks upright'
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
      vi: 'Cắm[[ {qty}]] cụm tản nhiệt[[ {partName}]][[ vào {locations}]], ấn kịch chân xuống mặt PCB',
      zh: '将[[ {qty} 组]]散热组件[[{partName}]]插装[[至 {locations}]]孔位到底，贴平PCB',
      en: 'Insert[[ {qty}]] heatsink/busbar[[ {partName}]][[ into {locations}]] fully seated on PCB'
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
      vi: 'Kiểm tra linh kiện không nghiêng đổ, đặt khuôn lên ray hàn sóng đúng chiều[[ ({toolSpec})]]',
      zh: '确认元件无歪斜浮高，将治具按方向推入波峰焊导轨[[（{toolSpec}）]]',
      en: 'Verify parts sit upright, then feed carrier onto wave solder rail[[ ({toolSpec})]]'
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
      vi: 'Mở chốt khuôn[[ tại {locations}]], đặt PCBA lên băng tải nguội và trả khuôn về ray hồi',
      zh: '打开[[ {locations}]]治具锁扣，取出PCBA放至冷却线并将空治具放回回流线',
      en: 'Release clamps[[ at {locations}]], place PCBA on cooling belt, and return carrier'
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
      hintVi: 'Khoanh các chân dài cần cắt ngắn đảm bảo khoảng cách an toàn điện.'
    },
    templates: {
      vi: 'Cắt chân linh kiện[[ tại {locations}]] đạt chiều cao chuẩn[[ ({toolSpec})]] và làm sạch vụn chân',
      zh: '修剪[[ {locations}]]引脚至规定高度[[（{toolSpec}）]]，清理残留脚屑',
      en: 'Trim component leads[[ at {locations}]] to spec height[[ ({toolSpec})]] and clear clippings'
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
      vi: 'Kiểm tra mặt hàn[[ theo {locations}]]: mối hàn bóng đều, không bắc cầu, thiếu thiếc hay hàn giả',
      zh: '目检[[ {locations}]]锡面：焊点饱满，无连锡、少锡、空焊或针孔',
      en: 'Inspect solder side[[ along {locations}]]: full wetting, no bridge, cold joint, or pinhole'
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
      vi: 'Kiểm tra mặt linh kiện[[ tại {locations}]]: không thiếu kiện, ngược cực[[ ({polarityText})]] hoặc kênh cao',
      zh: '目检[[ {locations}]]元件面：无缺件、极性错误[[（{polarityText}）]]或浮高歪斜',
      en: 'Inspect component side[[ at {locations}]]: no missing part, wrong polarity[[ ({polarityText})]], or lift'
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
      hintVi: 'Khoanh chân hàn hoặc dây điện cần hàn và nhập nhiệt độ mỏ hàn.'
    },
    templates: {
      vi: 'Dùng mỏ hàn[[ ({toolSpec})]] hàn[[ {partName}]][[ tại {locations}]], vệ sinh sạch xỉ thiếc',
      zh: '用恒温烙铁[[（{toolSpec}）]]对[[ {locations}]]焊点[[/{partName}]]进行补焊，清理残留锡渣',
      en: 'Solder[[ {partName}]][[ at {locations}]] with iron[[ ({toolSpec})]] and clean excess dross'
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
      vi: 'Tra keo[[ {partName}]][[ vào {locations}]][[ ({toolSpec})]] đều đủ lượng, không lem vào chân giắc',
      zh: '[[于 {locations} ]]点涂固定胶[[{partName}]][[（{toolSpec}）]]，胶量均匀且勿污染插座',
      en: 'Dispense adhesive[[ {partName}]][[ at {locations}]][[ ({toolSpec})]] evenly without fouling pins'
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
      vi: 'Lắp[[ {qty}]] chi tiết[[ {partName}]][[ vào {locations}]][[ ({polarityText})]] khớp khít định vị',
      zh: '组装[[ {qty} 个]]配件[[{partName}]][[至 {locations}]][[（{polarityText}）]]，确认贴合到位',
      en: 'Assemble[[ {qty}]] part[[ {partName}]][[ onto {locations}]][[ ({polarityText})]] until fully seated'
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
      hintVi: 'Chấm số 1, 2, 3 lên từng lỗ vít theo thứ tự siết và nhập Lực siết.'
    },
    templates: {
      vi: 'Dùng tô vít điện bắt chặt[[ {qty}]] vít[[ {partName}]][[ tại {locations}]][[ (Lực: {toolSpec})]]',
      zh: '用电动起子[[按 {locations} 顺序]]锁紧[[ {qty} 颗]][[{partName}]]螺丝[[（扭力：{toolSpec}）]]',
      en: 'Use electric driver to fasten[[ {qty}]] screw[[ {partName}]][[ at {locations}]][[ (Torque: {toolSpec})]]'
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
      vi: 'Cắm đầu cáp[[ {partName}]] kịch vào cổng[[ {locations}]][[ ({polarityText})]]',
      zh: '将排线[[{partName}]]插头插到底接入[[ {locations}]]插座[[（{polarityText}）]]',
      en: 'Plug cable[[ {partName}]] connector fully[[ into {locations}]][[ ({polarityText})]]'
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
      vi: 'Cắm cáp[[ {partName}]][[ vào {locations}]] kịch vạch chuẩn và ấn khóa chặt lẫy',
      zh: '将排线/天线[[{partName}]]插接[[至 {locations}]]到位，压下锁扣扣紧',
      en: 'Insert cable[[ {partName}]][[ into {locations}]] to mark and lock retaining latch'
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
      vi: 'Cài gọn dây[[ {partName}]][[ vào rãnh {locations}]], đảm bảo không chồng chéo hay cấn dây',
      zh: '将线材[[{partName}]]理顺卡入[[ {locations}]]线槽，确认无交叉压线',
      en: 'Route wire[[ {partName}]] neatly[[ into {locations}]] channel without pinching'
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
      vi: 'Dán Pad / bôi kem tản nhiệt[[ {partName}]] phủ đều[[ bề mặt {locations}]], không bọt khí',
      zh: '[[于 {locations} ]]贴导热垫/涂散热膏[[{partName}]]，覆盖均匀无气泡',
      en: 'Apply thermal pad or paste[[ {partName}]] evenly[[ onto {locations}]] without air bubbles'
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
      vi: 'Lắp gioăng/tấm cách điện[[ {partName}]] khít vào rãnh[[ {locations}]][[ ({polarityText})]], không xoắn hay hở mép',
      zh: '将密封圈/绝缘片[[{partName}]]平整装入[[ {locations}]]槽位[[（{polarityText}）]]，无扭曲翘边',
      en: 'Seat gasket/insulator[[ {partName}]] flat[[ in {locations}]][[ ({polarityText})]] without twist or gap'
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
      hintVi: 'Khoanh khớp ngàm đóng nắp vỏ hoặc thông số máy hàn siêu âm.'
    },
    templates: {
      vi: 'Đóng khít vỏ[[ {partName}]][[ tại {locations}]] vào hết ngàm[[ ({toolSpec})]], khe vỏ đều không kẹp dây',
      zh: '合上外壳[[{partName}]][[对准 {locations} ]]压合扣紧[[（{toolSpec}）]]，缝隙均匀无夹线',
      en: 'Close cover[[ {partName}]][[ at {locations}]] until fully snapped/welded[[ ({toolSpec})]] with even seam'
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
      vi: 'Kiểm đủ vít và chấm sơn đánh dấu lực lên[[ {qty}]] đầu vít[[ tại {locations}]]',
      zh: '确认无漏锁后，[[于 {locations} 处]]对[[ {qty} 颗]]螺丝头点漆标记',
      en: 'Verify all screws tight and apply torque seal mark on[[ {qty}]] screw heads[[ at {locations}]]'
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
      vi: 'Dán[[ {qty}]] tấm[[ {partName}]] ngay ngắn[[ vào khung {locations}]][[ ({polarityText})]], miết phẳng',
      zh: '将[[ {qty} 贴]]标签/辅料[[{partName}]][[对准 {locations} ]]粘贴[[（{polarityText}）]]并压平',
      en: 'Apply[[ {qty}]] label/pad[[ {partName}]][[ inside {locations}]][[ ({polarityText})]] and press flat'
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
      vi: 'Đặt cụm[[ {partName}]] vào lòng Jig[[ ({polarityText})]], nằm phẳng không kênh',
      zh: '将半成品[[{partName}]]放入治具定位槽[[（{polarityText}）]]，确认平贴到位',
      en: 'Place sub-assembly[[ {partName}]] flat into assembly jig[[ ({polarityText})]]'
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
      vi: 'Đặt sản phẩm vào Jig đo, cắm đầu đo / hạ cần ép[[ tại {locations}]] chắc chắn',
      zh: '将待测品放入测试治具，接好[[ {locations}]]测试端/下压手柄到位',
      en: 'Load unit into test fixture and engage probes/clamp[[ at {locations}]]'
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
      hintVi: 'Khoanh vùng màn hình báo PASS/FAIL; nhập tên chương trình Test vào Thông số.'
    },
    templates: {
      vi: 'Quét mã chạy Test[[ ({toolSpec})]], xem kết quả[[ tại {locations}]]: PASS chuyển tiếp, FAIL bỏ khay NG',
      zh: '扫码启动测试[[（{toolSpec}）]]，确认[[ {locations}]]结果：PASS流下站，FAIL贴标入NG盒',
      en: 'Scan to run test[[ ({toolSpec})]] and check[[ {locations}]]: pass PASS unit; isolate FAIL in NG bin'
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
      hintVi: 'Khoanh cổng AC Input & DC Output kết nối máy đo Hi-Pot (Nguồn Laptop / Nguồn AI).'
    },
    templates: {
      vi: 'Kết nối đầu đo AC/DC[[ tại {locations}]], chạy kiểm Hi-Pot[[ ({toolSpec})]] và xác nhận báo PASS',
      zh: '接好[[ {locations}]]AC/DC测试线，启动安规耐压测试[[（{toolSpec}）]]并确认PASS',
      en: 'Connect AC/DC leads[[ at {locations}]], run Hi-Pot test[[ ({toolSpec})]], and confirm PASS'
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
      vi: 'Cắm sản phẩm lên kệ Burn-in[[ tại {locations}]], cấp tải lão hóa[[ ({toolSpec})]] và kiểm đèn báo',
      zh: '将产品接入老化架[[ {locations}]]，通电负载老化[[（{toolSpec}）]]并确认指示灯正常',
      en: 'Plug unit into burn-in slot[[ at {locations}]], apply aging load[[ ({toolSpec})]], and check LED'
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
      vi: 'Thao tác kiểm tra chức năng[[ tại {locations}]] theo màn hình[[ ({toolSpec})]], xác nhận 100% PASS',
      zh: '按屏幕提示逐项测试[[ {locations}]]功能[[（{toolSpec}）]]，确认全部项目PASS',
      en: 'Test functional items[[ at {locations}]] per screen prompt[[ ({toolSpec})]] and confirm 100% PASS'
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
      vi: 'Vệ sinh sạch bề mặt, kiểm tra ngoại quan và đối chiếu tem mã vạch[[ tại {locations}]] rõ nét',
      zh: '清洁产品表面无脏污刮伤，核对[[ {locations}]]条码标签清晰完整',
      en: 'Wipe exterior clean, inspect cosmetics, and verify barcode label[[ at {locations}]] is legible'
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
      vi: 'Cho sản phẩm vào túi/khay[[ {partName}]][[ tại {locations}]][[ ({polarityText})]], xếp đúng chiều',
      zh: '将良品装入包装袋/托盘[[{partName}]][[ {locations}]][[（{polarityText}）]]，按方向整齐摆放',
      en: 'Place unit into bag/tray[[ {partName}]][[ at {locations}]][[ ({polarityText})]] in proper orientation'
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
      vi: 'Đặt đủ[[ {qty}]] phụ kiện[[ {partName}]][[ vào ngăn {locations}]] trong hộp, không để sót',
      zh: '将[[ {qty} 件]]配件[[{partName}]]放入盒内[[ {locations}]]，确认齐全无漏装',
      en: 'Place[[ {qty}]] accessory[[ {partName}]] into box[[ at {locations}]]; verify nothing is missing'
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
      vi: 'Kiểm đủ số lượng, dán kín thùng[[ {partName}]], dán tem thùng[[ tại {locations}]] và quét mã MES',
      zh: '核对数量无误后封好外箱[[{partName}]]，[[于 {locations} ]]贴外箱标并扫码过站',
      en: 'Verify full quantity, seal carton[[ {partName}]], apply carton label[[ at {locations}]], and scan MES'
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

export function getAllEffectiveActionLabels(libOrProject = null) {
  const { customActionLabels, labelOverrides, deletedBuiltinIds } = extractLibraryState(libOrProject);
  const deletedSet = new Set(deletedBuiltinIds);

  const builtins = BUILTIN_ACTION_LABELS.filter((b) => !deletedSet.has(b.id)).map((b) => {
    const ov = labelOverrides[b.id];
    if (!ov) {
      return { ...b, isBuiltin: true, isOverridden: false };
    }
    return {
      ...b,
      ...ov,
      id: b.id,
      shortName: { ...b.shortName, ...(ov.shortName || {}) },
      templates: { ...b.templates, ...(ov.templates || {}) },
      defaultTool: ov.defaultTool !== undefined ? ov.defaultTool : b.defaultTool,
      promptConfig: { ...b.promptConfig, ...(ov.promptConfig || {}) },
      isBuiltin: true,
      isOverridden: true
    };
  });

  const customs = customActionLabels.map((c) => ({
    ...c,
    isBuiltin: false,
    isCustom: true
  }));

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
  const cleanPayload = {
    id: updatedLabel.id,
    family: updatedLabel.family || 'ASSEMBLY',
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
  shortVi = 'Thao tác mới',
  shortZh = '',
  shortEn = '',
  templateVi = '',
  templateZh = '',
  templateEn = '',
  baseCtSec = 2.0,
  perUnitCtSec = 0,
  defaultTool = null,
  focusTool = 'REGION_BOX',
  hintVi = 'Khoanh vùng thao tác trên ảnh và điền biến số nếu có.'
}) {
  const id = `CUSTOM_${Date.now().toString(36).toUpperCase()}_${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  return {
    id,
    isCustom: true,
    family,
    shortName: {
      vi: shortVi,
      zh: shortZh || (templateZh ? templateZh.slice(0, 14) : shortVi),
      en: shortEn || (templateEn ? templateEn.slice(0, 24) : shortVi)
    },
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
