/**
 * labelRegistry.js
 * Pure domain registry for Station Families, Built-in Action Labels, Polarity Rules,
 * and User-Editable Library Overrides & Custom Labels (preserving full system variable binding).
 */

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
    return out;
  }
  const legacyKey = meta?.langMode || 'VI_ZH_EN';
  return [...(LANG_MODES[legacyKey]?.langs || ['vi', 'zh', 'en'])];
}

/**
 * Toggle a language code inside `langOrder`:
 * - If currently OFF -> append to end (written after previously enabled languages).
 * - If currently ON -> turn OFF (remove from list; remaining languages shift rank up).
 */
export function toggleLanguageInOrder(currentOrder = [], langCode = 'vi') {
  const clean = resolveActiveLangOrder({ langOrder: currentOrder });
  const idx = clean.indexOf(langCode);
  if (idx >= 0) {
    clean.splice(idx, 1);
    return clean;
  }
  if (['vi', 'zh', 'en'].includes(langCode)) {
    clean.push(langCode);
  }
  return clean;
}

export const SYSTEM_VARIABLES = [
  {
    token: 'locations',
    label: 'Vị trí {locations}',
    bindingDesc: 'Liên kết tự động với khung Khoanh Vị trí / Chấm ①②③ trên ảnh & cột Vị trí bảng BOM',
    chipInsert: {
      vi: '[[ tại vị trí {locations}]]',
      zh: '[[ {locations} 位置]]',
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
    token: 'partCode',
    label: 'Mã liệu {partCode}',
    bindingDesc: 'Liên kết với ô Mã liệu P/N & tự động gom nhóm cộng dồn số lượng bảng BOM',
    chipInsert: {
      vi: '[[ ({partCode})]]',
      zh: '[[ ({partCode})]]',
      en: '[[ ({partCode})]]'
    }
  },
  {
    token: 'qty',
    label: 'Số lượng {qty}',
    bindingDesc: 'Tự đếm theo số vùng khoanh / điểm chấm ①②③, nhân hệ số C.T. & cộng tổng BOM',
    chipInsert: {
      vi: '[[ ({qty} pcs)]]',
      zh: '[[ ({qty}pcs)]]',
      en: '[[ ({qty} pcs)]]'
    }
  },
  {
    token: 'polarityText',
    label: 'Cực tính {polarityText}',
    bindingDesc: 'Tự gọi bản dịch chiều phân cực (+/-, vạch trắng, Pin 1, mũi tên)',
    chipInsert: {
      vi: '[[ ({polarityText})]]',
      zh: '[[（{polarityText}）]]',
      en: '[[ ({polarityText})]]'
    }
  },
  {
    token: 'toolName',
    label: 'Dụng cụ {toolName}',
    bindingDesc: 'Tự động đưa tên dụng cụ / đồ gá xuống bảng Tools & Fixtures đáy trang',
    chipInsert: {
      vi: '[[ {toolName}]]',
      zh: '[[{toolName}]]',
      en: '[[ {toolName}]]'
    }
  },
  {
    token: 'toolSpec',
    label: 'Thông số/Lực {toolSpec}',
    bindingDesc: 'Tự động hiển thị lực siết / nhiệt độ và đưa xuống cột Spec bảng Tools',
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
    label: 'Cực dương / âm (+/-)',
    text: { vi: 'đúng ký hiệu cực (+/-)', zh: '对准正负极(+/-)标示', en: 'matching (+/-) polarity mark' }
  },
  WHITE_STRIPE: {
    id: 'WHITE_STRIPE',
    label: 'Vạch trắng cực âm (-)',
    text: { vi: 'vạch trắng quay về phía cực âm (-)', zh: '白边朝向负极(-)丝印', en: 'white stripe facing negative (-) mark' }
  },
  LONG_SHORT_PIN: {
    id: 'LONG_SHORT_PIN',
    label: 'Chân dài (+) / Chân ngắn (-)',
    text: { vi: 'chân dài vào lỗ (+), chân ngắn vào lỗ (-)', zh: '长脚插(+)孔、短脚插(-)孔', en: 'long lead in (+), short lead in (-)' }
  },
  NOTCH_PIN1: {
    id: 'NOTCH_PIN1',
    label: 'Khuyết / Chấm Pin 1',
    text: { vi: 'đầu khuyết / chấm tròn trùng dấu Pin 1 trên PCB', zh: '缺口/圆点对准PCB上Pin1标记', en: 'notch/dot aligned with PCB Pin 1 mark' }
  },
  ARROW_DIR: {
    id: 'ARROW_DIR',
    label: 'Chiều mũi tên định vị',
    text: { vi: 'theo đúng chiều mũi tên định vị', zh: '按定位箭头方向', en: 'following alignment arrow direction' }
  }
};

export const STATION_FAMILIES = {
  INPUT: {
    id: 'INPUT',
    nameVi: 'Đầu chuyền / Gá khuôn (Input)',
    prefixes: ['IN', 'INPUT', 'LOAD'],
    defaultTitle: { vi: 'Đầu chuyền & Gá khuôn', zh: '投入工位 (Input)', en: 'Line Input & Carrier Loading' },
    badgeColor: '#2563eb'
  },
  HI_DIP: {
    id: 'HI_DIP',
    nameVi: 'Cắm linh kiện PTH (HI / DIP)',
    prefixes: ['HI', 'DIP', 'PTH', 'AI'],
    defaultTitle: { vi: 'Cắm linh kiện PTH', zh: '手插工位 (HI/DIP)', en: 'PTH Hand Insertion' },
    badgeColor: '#0891b2'
  },
  WAVE: {
    id: 'WAVE',
    nameVi: 'Hàn sóng & Ra khuôn (Wave)',
    prefixes: ['WS', 'WAVE', 'UNLOAD', 'OUT'],
    defaultTitle: { vi: 'Hàn sóng & Tháo khuôn', zh: '波峰焊及下板', en: 'Wave Solder & Unload' },
    badgeColor: '#d97706'
  },
  VI_TU: {
    id: 'VI_TU',
    nameVi: 'Kiểm ngoại quan & Bổ hàn (VI / Touch-up)',
    prefixes: ['VI', 'TU', 'QC', 'OQC', 'CHK', 'CHECK'],
    defaultTitle: { vi: 'Kiểm tra ngoại quan (VI)', zh: '目检工位 (VI)', en: 'Visual Inspection' },
    badgeColor: '#7c3aed'
  },
  ASSEMBLY: {
    id: 'ASSEMBLY',
    nameVi: 'Lắp ráp hoàn thiện (Assembly)',
    prefixes: ['A', 'ASM', 'ASSY', 'FA', 'OP'],
    defaultTitle: { vi: 'Lắp ráp công đoạn', zh: '组装工位 (Assembly)', en: 'Assembly Operation' },
    badgeColor: '#059669'
  },
  TEST: {
    id: 'TEST',
    nameVi: 'Đo kiểm Điện / Chức năng (ICT / FCT)',
    prefixes: ['FT', 'FCT', 'ICT', 'TST', 'TEST', 'ATE'],
    defaultTitle: { vi: 'Kiểm tra chức năng (Test)', zh: '测试工位 (Test)', en: 'Functional Test' },
    badgeColor: '#dc2626'
  },
  PACKING: {
    id: 'PACKING',
    nameVi: 'Đóng gói hoàn thiện (Packing)',
    prefixes: ['PK', 'PACK', 'PKG', 'CARTON'],
    defaultTitle: { vi: 'Đóng gói thành phẩm', zh: '包装工位 (Packing)', en: 'Final Packing' },
    badgeColor: '#4f46e5'
  }
};

export const BUILTIN_ACTION_LABELS = [
  // ===================== 1. INPUT =====================
  {
    id: 'IN_CHECK_SCAN',
    family: 'INPUT',
    shortName: { vi: 'Kiểm PCB & Quét mã S/N', zh: '检查基板并扫码', en: 'Inspect PCB & Scan S/N' },
    baseCtSec: 2.8,
    perUnitCtSec: 0,
    defaultTool: { name: 'Súng quét mã vạch (Barcode Scanner)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí tem Barcode S/N trên bản mạch (nếu có).'
    },
    templates: {
      vi: 'Lấy bản mạch[[ ({partCode})]] kiểm tra ngoại quan không trầy xước/biến dạng và dùng súng quét mã Barcode[[ tại vị trí {locations}]] lên hệ thống MES',
      zh: '取基板[[ ({partCode})]]目检外观无刮伤变形，并使用扫码枪扫描[[ {locations} 处]]条码过站',
      en: 'Pick PCB[[ ({partCode})]], inspect visually for damage, and scan barcode[[ at {locations}]] into MES system'
    }
  },
  {
    id: 'IN_PLACE_CARRIER',
    family: 'INPUT',
    shortName: { vi: 'Đặt sản phẩm vào khuôn (Carrier/Jig)', zh: '基板放入过炉治具', en: 'Place PCB into Carrier/Jig' },
    baseCtSec: 2.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Khuôn hàn sóng / Đồ gá (Carrier Jig)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Đánh dấu chốt định vị hoặc chiều đặt bản mạch vào khuôn.'
    },
    templates: {
      vi: 'Đặt bản mạch[[ ({partCode})]] vào khuôn định vị[[ ({polarityText})]] khớp đúng các chốt dẫn hướng',
      zh: '将基板[[ ({partCode})]]放入定位治具内[[（{polarityText}）]]，对准导向定位柱平放',
      en: 'Place PCB[[ ({partCode})]] into carrier fixture[[ ({polarityText})]], aligning properly with guide pins'
    }
  },
  {
    id: 'IN_LOCK_CLAMP',
    family: 'INPUT',
    shortName: { vi: 'Khóa chốt định vị khuôn', zh: '扣紧治具定位锁扣', en: 'Lock Carrier Positioning Clamps' },
    baseCtSec: 2.0,
    perUnitCtSec: 0.5,
    defaultTool: null,
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Chấm số ①, ② vào các vị trí tai khóa chốt định vị trên khuôn.'
    },
    templates: {
      vi: 'Gạt khóa chặt[[ {qty}]] chốt định vị[[ tại vị trí {locations}]] để cố định bản mạch nằm phẳng sát đáy khuôn',
      zh: '按顺序扣紧[[ {locations} 处]][[ {qty} 个]]定位锁扣，确保基板平贴治具无松动',
      en: 'Lock[[ {qty}]] positioning clamps[[ at {locations}]] securely so PCB sits flat inside carrier'
    }
  },

  // ===================== 2. HI / DIP =====================
  {
    id: 'DIP_INSERT_STD',
    family: 'HI_DIP',
    shortName: { vi: 'Cắm linh kiện (Không phân cực)', zh: '插件（无极性元件）', en: 'Insert PTH Component (Non-polar)' },
    baseCtSec: 0.8,
    perUnitCtSec: 1.8,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng cắm trên ảnh PCB và nhập Vị trí (VD: CN1, L2) + Mã liệu.'
    },
    templates: {
      vi: 'Lấy linh kiện[[ {partName}]][[ ({partCode})]][[ số lượng {qty} pcs]] cắm chính xác vào vị trí[[ {locations}]] trên bản mạch, ấn sát mặt PCB',
      zh: '取[[{partName}]]元件[[ ({partCode})]][[ {qty}pcs]]准确插入PCB[[ {locations}]]位置，插到底贴紧板面',
      en: 'Pick[[ {partName}]] component[[ ({partCode})]][[ ({qty} pcs)]] and insert into PCB[[ location {locations}]] flush against board surface'
    }
  },
  {
    id: 'DIP_INSERT_POLAR',
    family: 'HI_DIP',
    shortName: { vi: 'Cắm linh kiện Phân cực (+/-)', zh: '插件（有极性元件）', en: 'Insert Polarized Component (+/-)' },
    baseCtSec: 1.0,
    perUnitCtSec: 2.2,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng cắm trên PCB -> Điền Vị trí (VD: EC1, D2), Mã liệu và Chiều cực tính (+/-).'
    },
    templates: {
      vi: 'Lấy linh kiện[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] cắm vào vị trí[[ {locations}]], xác nhận đúng chiều phân cực[[ ({polarityText})]] và ấn sát mặt bản',
      zh: '取[[{partName}]]元件[[ ({partCode})]][[ ({qty}pcs)]]插入[[ {locations}]]位置，确认极性正确[[（{polarityText}）]]并贴紧板面',
      en: 'Pick[[ {partName}]] component[[ ({partCode})]][[ ({qty} pcs)]] and insert at[[ {locations}]], verifying correct polarity[[ ({polarityText})]] and flush seating'
    }
  },
  {
    id: 'DIP_PREFORM_LOCK',
    family: 'HI_DIP',
    shortName: { vi: 'Gài ngàm / Nắn chỉnh định vị kiện', zh: '扣合卡扣 / 扶正元件', en: 'Snap Clip / Align Inserted Part' },
    baseCtSec: 1.5,
    perUnitCtSec: 1.0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng chân ngàm hoặc thân linh kiện cần ấn kịch chốt.'
    },
    templates: {
      vi: 'Ấn nhẹ thân[[ {partName}]] tại[[ {locations}]] cho ngàm định vị khóa chặt vào lỗ PCB, kiểm tra linh kiện thẳng đứng không nghiêng',
      zh: '轻按[[ {locations} 处]][[{partName}]]本体使卡扣锁入PCB孔位，确认元件垂直无歪斜',
      en: 'Press[[ {partName}]] body at[[ {locations}]] until retaining clip snaps into PCB hole; verify vertical alignment'
    }
  },

  // ===================== 3. WAVE SOLDER =====================
  {
    id: 'WS_LOAD_CHAIN',
    family: 'WAVE',
    shortName: { vi: 'Đưa khuôn vào xích Hàn sóng', zh: '治具投入波峰焊导轨', en: 'Feed Carrier into Wave Solder Rail' },
    baseCtSec: 3.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Máy hàn sóng (Wave Solder Machine)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Đánh dấu hướng mũi tên đưa khuôn vào thanh ray xích ngón.'
    },
    templates: {
      vi: 'Kiểm tra tổng thể linh kiện không nghiêng đổ, đặt khuôn lên ray dẫn máy hàn sóng đúng chiều mũi tên[[ (Thông số: {toolSpec})]]',
      zh: '确认元件无歪斜漏插后，将治具按箭头方向平稳推入波峰焊导轨[[（参数：{toolSpec}）]]',
      en: 'Verify all inserted parts sit upright, then feed carrier onto wave solder conveyor rail following arrow direction[[ (Spec: {toolSpec})]]'
    }
  },
  {
    id: 'WS_UNLOAD_CARRIER',
    family: 'WAVE',
    shortName: { vi: 'Mở chốt tháo mạch & Hồi khuôn', zh: '波峰焊下板及治具回流', en: 'Unload PCB & Return Carrier' },
    baseCtSec: 3.8,
    perUnitCtSec: 0,
    defaultTool: { name: 'Găng tay cách nhiệt ESD', spec: '' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Đánh dấu vị trí mở chốt tháo bản mạch và hướng đặt khuôn rỗng về băng tải hồi.'
    },
    templates: {
      vi: 'Mở chốt khóa khuôn[[ tại {locations}]], nhấc bản mạch đặt nhẹ lên băng tải làm mát và đặt khuôn rỗng xuống đường băng tải hồi',
      zh: '打开治具[[ {locations}]]锁扣，双手平稳取出PCBA放至冷却皮带线，并将空治具放回下层回流线',
      en: 'Release carrier clamps[[ at {locations}]], lift PCBA gently onto cooling belt, and place empty carrier onto return conveyor'
    }
  },

  // ===================== 4. VI & TOUCH-UP =====================
  {
    id: 'VI_CHECK_SOLDER',
    family: 'VI_TU',
    shortName: { vi: 'Kiểm ngoại quan mặt mối hàn PTH', zh: '目检焊点品质 (VI)', en: 'Visual Inspect Solder Joints' },
    baseCtSec: 2.0,
    perUnitCtSec: 1.2,
    defaultTool: { name: 'Đèn kính lúp chiếu sáng (Magnifier Lamp)', spec: '' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Chấm lộ trình tia mắt kiểm tra ①→②→③ hoặc khoanh các vùng mối hàn trọng điểm.'
    },
    templates: {
      vi: 'Kiểm tra ngoại quan mặt hàn theo lộ trình[[ {locations}]]: xác nhận mối hàn bóng đều, không bắc cầu ngắn mạch, không thiếu thiếc hoặc sót chân',
      zh: '按[[ {locations}]]顺序目检锡面品质：确认焊点饱满光亮，无连锡短路、少锡、空焊或针孔不良',
      en: 'Visually inspect solder side along[[ {locations}]]: confirm wetting is uniform without solder bridging, insufficient solder, or missed leads'
    }
  },
  {
    id: 'VI_CHECK_COMP_SIDE',
    family: 'VI_TU',
    shortName: { vi: 'Kiểm mặt linh kiện (Thiếu / Ngược cực / Kênh)', zh: '目检元件面（缺件/极性/浮高）', en: 'Inspect Component Side (Missing/Polarity/Lift)' },
    baseCtSec: 2.0,
    perUnitCtSec: 1.0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh các vị trí linh kiện phân cực / dễ kênh cần kiểm tra đối chiếu OK-NG.'
    },
    templates: {
      vi: 'Lật kiểm tra mặt linh kiện[[ tại các vị trí {locations}]]: đảm bảo không thiếu kiện, đúng chiều cực tính[[ ({polarityText})]], linh kiện không kênh nghiêng',
      zh: '翻转目检元件面[[ {locations} 重点位置]]：确认无缺件、极性方向正确[[（{polarityText}）]]、无浮高歪斜',
      en: 'Inspect component side[[ focusing on {locations}]]: verify zero missing parts, correct polarity[[ ({polarityText})]], and zero tilted/lifted bodies'
    }
  },
  {
    id: 'TU_SOLDER_REPAIR',
    family: 'VI_TU',
    shortName: { vi: 'Bổ hàn / Sửa mối hàn bằng mỏ hàn', zh: '烙铁补焊 / 修锡作业', en: 'Manual Touch-up Soldering' },
    baseCtSec: 2.5,
    perUnitCtSec: 2.5,
    defaultTool: { name: 'Mỏ hàn nhiệt không chì (Lead-Free Iron)', spec: '350 ± 10°C' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh chân hàn cần bổ sung thiếc; điền mã dây thiếc (nếu có) và nhiệt độ mỏ hàn.'
    },
    templates: {
      vi: 'Dùng mỏ hàn[[ ({toolSpec})]] và dây thiếc[[ {partName}]][[ ({partCode})]] bổ hàn mối lỗi tại[[ {locations}]], sau đó vệ sinh sạch xỉ thiếc dư',
      zh: '使用恒温烙铁[[（{toolSpec}）]]及锡丝[[{partName}]][[ ({partCode})]]对[[ {locations}]]焊点进行补焊，并清理残留锡渣',
      en: 'Use temperature-controlled soldering iron[[ ({toolSpec})]] with solder wire[[ {partName}]][[ ({partCode})]] to touch up[[ {locations}]], then clean excess dross'
    }
  },

  // ===================== 5. ASSEMBLY =====================
  {
    id: 'ASM_CHECK_MAT',
    family: 'ASSEMBLY',
    shortName: { vi: 'Kiểm liệu trước lắp ráp', zh: '组装前物料点检', en: 'Pre-Assembly Material Check' },
    baseCtSec: 2.0,
    perUnitCtSec: 0.5,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh điểm nhận diện mã vật tư / ngoại quan bề mặt cần kiểm trước khi lắp.'
    },
    templates: {
      vi: 'Lấy và kiểm tra ngoại quan[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] đảm bảo đúng mã liệu, không trầy xước, nứt vỡ hay biến dạng',
      zh: '取物料[[{partName}]][[ ({partCode})]][[ ({qty}pcs)]]确认料号正确，目检外观无刮伤、裂纹或变形异物',
      en: 'Pick and inspect[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] to verify correct P/N and ensure surface is free of scratches, cracks, or deformation'
    }
  },
  {
    id: 'ASM_PLACE_JIG',
    family: 'ASSEMBLY',
    shortName: { vi: 'Đặt bán thành phẩm vào khuôn / Jig lắp', zh: '半成品放入组装治具', en: 'Mount Sub-assembly onto Jig' },
    baseCtSec: 2.2,
    perUnitCtSec: 0,
    defaultTool: { name: 'Đồ gá lắp ráp (Assembly Jig)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Đánh dấu hướng đặt chi tiết vào lòng khuôn / Jig định vị.'
    },
    templates: {
      vi: 'Đặt[[ {partName}]][[ ({partCode})]] ngay ngắn vào lòng khuôn định vị[[ ({polarityText})]], kiểm tra nằm khít không kênh lệch',
      zh: '将[[{partName}]][[ ({partCode})]]平稳放入组装治具定位槽内[[（{polarityText}）]]，确认贴合到位无翘起',
      en: 'Place[[ {partName}]][[ ({partCode})]] squarely into assembly jig cavity[[ ({polarityText})]] and confirm stable seating'
    }
  },
  {
    id: 'ASM_MOUNT_PART',
    family: 'ASSEMBLY',
    shortName: { vi: 'Lắp ghép chi tiết / Linh kiện cơ khí', zh: '安装结构件 / 辅料', en: 'Assemble Mechanical Part' },
    baseCtSec: 1.5,
    perUnitCtSec: 2.0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí lắp chi tiết X, Y, Z và nhập Mã liệu / Số lượng.'
    },
    templates: {
      vi: 'Lắp[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] vào vị trí[[ {locations}]][[ ({polarityText})]] cho khớp hết các ngàm định vị',
      zh: '将[[{partName}]][[ ({partCode})]][[ ({qty}pcs)]]组装至[[ {locations}]]位置[[（{polarityText}）]]，按压使定位卡扣完全扣合',
      en: 'Assemble[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] onto[[ {locations}]][[ ({polarityText})]] until alignment tabs engage fully'
    }
  },
  {
    id: 'ASM_FASTEN_SCREW',
    family: 'ASSEMBLY',
    shortName: { vi: 'Bắn vít lực theo thứ tự ①→②→③', zh: '按顺序锁附螺丝', en: 'Fasten Screws with Torque Driver' },
    baseCtSec: 1.0,
    perUnitCtSec: 2.4,
    defaultTool: { name: 'Tô vít điện (Electric Screwdriver)', spec: '1.8 ± 0.2 kgf·cm' },
    promptConfig: {
      focusTool: 'SEQ_PIN',
      hintVi: 'Click chấm ①, ②, ③ lên từng lỗ vít trên ảnh (hệ thống tự đếm số ốc Qty) và nhập Lực siết.'
    },
    templates: {
      vi: 'Dùng[[ {toolName}]] bắn chặt[[ {qty}]] vít[[ {partName}]][[ ({partCode})]] theo đúng thứ tự[[ {locations}]][[ (Lực siết: {toolSpec})]]',
      zh: '使用[[{toolName}]]按[[ {locations}]]顺序锁紧[[ {qty} 颗]][[{partName}]]螺丝[[ ({partCode})]][[（扭力：{toolSpec}）]]',
      en: 'Use[[ {toolName}]] to fasten[[ {qty}]] screws[[ {partName}]][[ ({partCode})]] following sequence[[ {locations}]][[ (Torque: {toolSpec})]]'
    }
  },
  {
    id: 'ASM_CONNECT_CABLE',
    family: 'ASSEMBLY',
    shortName: { vi: 'Cắm cáp / Khóa lẫy FPC & Đi dây', zh: '插接排线 / 扣紧卡扣', en: 'Connect Cable / Lock FPC Latch' },
    baseCtSec: 2.0,
    perUnitCtSec: 2.2,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh cổng Connector / lẫy khóa FPC hoặc rãnh luồn dây.'
    },
    templates: {
      vi: 'Cắm đầu cáp[[ {partName}]][[ ({partCode})]] vào cổng[[ {locations}]] kịch vạch chuẩn, gạt khóa chặt lẫy và cài dây gọn vào rãnh dẫn',
      zh: '将[[{partName}]]排线[[ ({partCode})]]插接至[[ {locations}]]连接器到位并扣紧锁扣，按走线槽整理固定线材',
      en: 'Connect[[ {partName}]] cable[[ ({partCode})]] fully into[[ {locations}]] connector, lock retaining latch, and route wire neatly in guide channel'
    }
  },
  {
    id: 'ASM_PASTE_LABEL',
    family: 'ASSEMBLY',
    shortName: { vi: 'Dán Tem / Foam / Băng keo Mylar', zh: '粘贴标签 / 泡棉 / 麦拉', en: 'Apply Label / Foam / Mylar Tape' },
    baseCtSec: 1.5,
    perUnitCtSec: 2.2,
    defaultTool: { name: 'Nhíp chống tĩnh điện (ESD Tweezers)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh khung vị trí dán tem / Foam và nhập Mã liệu.'
    },
    templates: {
      vi: 'Bóc[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] dán ngay ngắn vào khung định vị[[ {locations}]][[ ({polarityText})]], miết phẳng đều bề mặt',
      zh: '撕取[[{partName}]][[ ({partCode})]][[ ({qty}pcs)]]对准[[ {locations}]]定位框端正粘贴[[（{polarityText}）]]并按压抚平',
      en: 'Peel[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] and apply squarely inside[[ {locations}]] alignment frame[[ ({polarityText})]], pressing flat'
    }
  },

  // ===================== 6. TEST =====================
  {
    id: 'TST_LOAD_FIXTURE',
    family: 'TEST',
    shortName: { vi: 'Đặt sản phẩm vào Jig Test & Hạ cần ép', zh: '放入测试治具并下压', en: 'Load DUT into Test Fixture' },
    baseCtSec: 3.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Jig đo kiểm (Test Fixture)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vị trí đặt sản phẩm và tay gạt / nút nhấn đóng Jig Test.'
    },
    templates: {
      vi: 'Đặt sản phẩm khớp vào lòng[[ {toolName}]], hạ tay ép / kết nối đầu đo[[ tại {locations}]] chắc chắn[[ ({toolSpec})]]',
      zh: '将待测品平稳放入[[{toolName}]]定位槽内，下压手柄/连接[[ {locations}]]测试接头到位[[（{toolSpec}）]]',
      en: 'Place unit squarely into[[ {toolName}]], lower clamp handle and engage test probes[[ at {locations}]][[ ({toolSpec})]]'
    }
  },
  {
    id: 'TST_RUN_JUDGE',
    family: 'TEST',
    shortName: { vi: 'Quét mã chạy Test & Phân loại PASS / FAIL', zh: '扫码启动测试并判定良品/不良', en: 'Run Test & Judge PASS / FAIL' },
    baseCtSec: 4.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Hệ thống phần mềm Test & Súng Scan', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh vùng màn hình hiển thị kết quả xanh PASS / đỏ FAIL; điền tên chương trình Test vào Thông số.'
    },
    templates: {
      vi: 'Quét mã khởi động chương trình[[ {toolSpec}]] và quan sát màn hình[[ tại {locations}]]: báo xanh PASS thì chuyển trạm sau; báo đỏ FAIL thì cách ly vào khay NG',
      zh: '扫码启动[[ {toolSpec}]]测试程序并确认[[ {locations}]]屏幕结果：显示绿色PASS流入下工位，红色FAIL贴标放入不良盒',
      en: 'Scan to start[[ {toolSpec}]] test program and check[[ {locations}]] display: pass green PASS unit downstream; isolate red FAIL unit in NG bin'
    }
  },

  // ===================== 7. PACKING =====================
  {
    id: 'PK_FINAL_VERIFY',
    family: 'PACKING',
    shortName: { vi: 'Vệ sinh & Đối chiếu ngoại quan / Tem cuối', zh: '外观清洁及终检核对标签', en: 'Final Clean & Label Verification' },
    baseCtSec: 3.0,
    perUnitCtSec: 0,
    defaultTool: { name: 'Khăn phòng sạch (Cleanroom Wiper)', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh các vị trí bề mặt & tem S/N cần kiểm xác nhận lần cuối trước khi vô bọc.'
    },
    templates: {
      vi: 'Vệ sinh sạch bề mặt sản phẩm, kiểm tra ngoại quan lần cuối và đối chiếu tem mã vạch[[ tại {locations}]] rõ nét, không bong tróc',
      zh: '擦拭清洁产品表面，终检外观无异常并核对[[ {locations}]]条码标签清晰完整无翘起',
      en: 'Wipe product surface clean, perform final cosmetic check, and verify barcode label[[ at {locations}]] is legible and intact'
    }
  },
  {
    id: 'PK_BAG_TRAY',
    family: 'PACKING',
    shortName: { vi: 'Cho vào túi ESD / Xếp khay vách ngăn', zh: '装防静电袋 / 摆入吸塑托盘', en: 'Pack into ESD Bag / Partition Tray' },
    baseCtSec: 2.5,
    perUnitCtSec: 1.0,
    defaultTool: null,
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Điền Mã liệu túi ESD / khay nhựa và chiều xếp sản phẩm vào khay.'
    },
    templates: {
      vi: 'Cho sản phẩm vào[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]] đúng chiều quy định[[ ({polarityText})]], xếp gọn vào khay bảo vệ',
      zh: '将良品装入[[{partName}]][[ ({partCode})]][[ ({qty}pcs)]][[（{polarityText}）]]，按规定方向整齐摆入包装托盘内',
      en: 'Place OK unit into[[ {partName}]][[ ({partCode})]][[ ({qty} pcs)]][[ ({polarityText})]] and arrange neatly in protective tray'
    }
  },
  {
    id: 'PK_SEAL_CARTON',
    family: 'PACKING',
    shortName: { vi: 'Đóng thùng Carton, Dán tem thùng & Quét MES', zh: '封箱、贴外箱标并扫码核对', en: 'Seal Carton, Apply Outer Label & Scan' },
    baseCtSec: 4.5,
    perUnitCtSec: 0,
    defaultTool: { name: 'Băng keo đóng thùng & Súng Scan', spec: '' },
    promptConfig: {
      focusTool: 'REGION_BOX',
      hintVi: 'Khoanh góc dán tem thùng ngoài (Carton Label) và điền mã thùng / băng keo.'
    },
    templates: {
      vi: 'Kiểm đủ số lượng trong thùng[[ {partName}]][[ ({partCode})]], dán kín băng keo chữ H, dán tem Carton[[ tại góc {locations}]] và quét đối chiếu hệ thống',
      zh: '核对装箱数量无误后使用[[{partName}]][[ ({partCode})]]工字封箱，于[[ {locations}]]处端正粘贴外箱标签并扫码核对',
      en: 'Verify full carton quantity[[ in {partName}]][[ ({partCode})]], H-seal carton, apply outer carton label[[ at {locations}]], and scan to confirm'
    }
  }
];

/**
 * Detect Station Family from a user-entered Station Label (e.g. "Input", "HI1", "DIP2", "VI1", "A1", "FT1", "PK1").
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
    zh: `${fam.defaultTitle.zh.replace(/\s*\(.*\)$/, '')}${suffix}`,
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
  const result = {};
  for (const [key, base] of Object.entries(POLARITY_OPTIONS)) {
    const ov = polarityOverrides[key];
    result[key] = ov
      ? {
          ...base,
          label: ov.label || base.label,
          text: { ...base.text, ...(ov.text || {}) },
          isOverridden: true
        }
      : { ...base, isOverridden: false };
  }
  return result;
}

export function savePolarityOverride(project, polarityId, { label, vi, zh, en }) {
  if (!POLARITY_OPTIONS[polarityId]) return;
  project.polarityOverrides = project.polarityOverrides || {};
  project.polarityOverrides[polarityId] = {
    label: String(label || POLARITY_OPTIONS[polarityId].label).trim(),
    text: {
      vi: String(vi ?? '').trim(),
      zh: String(zh ?? '').trim(),
      en: String(en ?? '').trim()
    }
  };
}

export function resetPolarityOverride(project, polarityId) {
  if (project?.polarityOverrides && project.polarityOverrides[polarityId]) {
    delete project.polarityOverrides[polarityId];
  }
}

function mergeBuiltinWithOverride(builtin, ov) {
  if (!ov) return { ...builtin, isBuiltin: true, isOverridden: false };
  return {
    ...builtin,
    ...ov,
    id: builtin.id,
    isBuiltin: true,
    isOverridden: true,
    shortName: { ...builtin.shortName, ...(ov.shortName || {}) },
    defaultTool: ov.defaultTool !== undefined ? ov.defaultTool : builtin.defaultTool,
    promptConfig: { ...builtin.promptConfig, ...(ov.promptConfig || {}) },
    templates: { ...builtin.templates, ...(ov.templates || {}) }
  };
}

/**
 * Return the full effective list of Action Labels (Built-in merged with user overrides + Custom labels).
 */
export function getAllEffectiveActionLabels(libOrProject) {
  const { customActionLabels, labelOverrides, deletedBuiltinIds } = extractLibraryState(libOrProject);
  const hiddenSet = new Set(deletedBuiltinIds || []);

  const mergedBuiltins = BUILTIN_ACTION_LABELS
    .filter((b) => !hiddenSet.has(b.id))
    .map((b) => mergeBuiltinWithOverride(b, labelOverrides[b.id]));

  const customs = (customActionLabels || []).map((c) => ({
    ...c,
    isCustom: true,
    isBuiltin: false,
    isOverridden: false
  }));

  return [...mergedBuiltins, ...customs];
}

export function getActionLabelsForFamily(familyId, libOrProject = null) {
  const all = getAllEffectiveActionLabels(libOrProject);
  const primary = all.filter((a) => a.family === familyId);
  const others = all.filter((a) => a.family !== familyId);
  return { primary, others, all };
}

export function findActionLabelById(actionLabelId, libOrProject = null) {
  const all = getAllEffectiveActionLabels(libOrProject);
  return (
    all.find((a) => a.id === actionLabelId) ||
    BUILTIN_ACTION_LABELS.find((a) => a.id === actionLabelId) ||
    all[0] ||
    BUILTIN_ACTION_LABELS[0]
  );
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

export function createCustomActionLabel({
  family = 'ASSEMBLY',
  shortVi = 'Thao tác mới',
  shortZh = '',
  shortEn = '',
  templateVi = '',
  templateZh = '',
  templateEn = '',
  baseCtSec = 2.5,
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
