/**
 * copilotKnowledgeData.js
 * Single Source of Truth for the 2-Tier MOI Compression Funnel & 6 Specialist Copilot Tracks:
 * - Tracks: SMT | HI | TU | AS | TEST | PK
 * - ~130 Electronics Shop-Floor Trilingual Glossary Terms (VI / ZH 简体 / EN + VI machine-translation aliases)
 * - 36+ Vietnamese Filler-Cut Rules (for CUSTOM fallback & local cleanup)
 * - Per-Label Vietnamese Trigger Keywords & Disambiguation (`notFor`) metadata
 * - Traditional-to-Simplified Chinese Leak Detector Map
 * - 48 Few-Shot Examples (8 per specialist track) + 20-Case Golden Benchmark
 *
 * Strictly neutral technical Vietnamese prose (zero personal pronouns).
 */

export const COPILOT_TRACK_ORDER = Object.freeze(['SMT', 'HI', 'TU', 'AS', 'TEST', 'PK']);

export const COPILOT_TRACKS = Object.freeze({
  SMT: {
    id: 'SMT',
    code: 'SMT',
    labelVi: 'SMT (In thiếc · Gắn chip · Reflow · AOI)',
    shortVi: 'SMT',
    families: ['SMT'],
    sheetPrefixes: ['SMT', 'SP', 'SPI', 'PNP', 'CHIP', 'REFLOW', 'AOI', 'DEPANEL', 'ROUTER', 'XRAY'],
    titleKeywords: ['smt', 'feeder', 'kem hàn', 'in thiếc', 'gắn chip', 'reflow', 'spi', 'aoi', 'tách bản', 'x-ray', 'cuộn liệu'],
    domainContextVi:
      'Phiên SMT phụ trách các công đoạn dán linh kiện bề mặt tự động: nạp cuộn liệu vào khay Feeder và quét mã chống nhầm liệu, in kem hàn qua lưới thép Stencil và kiểm SPI, giám sát máy gắn chip (Pick & Place), kiểm hồ sơ nhiệt lò hàn đối lưu Reflow, kiểm ngoại quan tự động AOI/X-Ray, và tách bản mạch (V-cut/Router) thành bản đơn.',
    commonTrapsVi:
      'Không nhầm nạp cuộn liệu Feeder SMT (`SMT_LOAD_FEEDER`) với cắm linh kiện chân xuyên lỗ PTH; không nhầm kiểm tra máy AOI/X-Ray (`SMT_AOI_XRAY`) với soi mắt thường sau hàn sóng; không nhầm tách bản mạch (`SMT_DEPANEL_ROUTER`) với cắt chân linh kiện sau hàn sóng.',
    color: '#0284c7'
  },
  HI: {
    id: 'HI',
    code: 'HI',
    labelVi: 'HI / PTH (Đầu chuyền · Cắm kiện · Hàn sóng)',
    shortVi: 'HI',
    families: ['INPUT', 'HI_DIP', 'WAVE'],
    sheetPrefixes: ['IN', 'INPUT', 'LOAD', 'HI', 'DIP', 'PTH', 'AI', 'MI', 'WS', 'WAVE', 'TRIM', 'CUT', 'UNLOAD'],
    titleKeywords: ['đầu chuyền', 'input', 'cắm kiện', 'cắm linh kiện', 'dip', 'pth', 'hàn sóng', 'wave', 'khuôn hàn', 'cắt chân', 'ra khuôn'],
    domainContextVi:
      'Phiên HI phụ trách dây chuyền cắm linh kiện xuyên lỗ PTH (từ đầu chuyền đến cuối lò hàn sóng): quét mã PCB đầu vào, đặt bản mạch vào khuôn hàn sóng (Wave Carrier), gạt khóa chốt giữ khuôn, dán băng keo nhiệt / đậy nắp che vùng cấm hàn, cắm linh kiện có cực tính (tụ hóa, diode, LED, cầu chỉnh lưu) và không cực tính (biến áp, cuộn lọc, cầu chì, cổng cắm), cắm tản nhiệt/busbar, đưa khuôn qua lò hàn sóng, mở khuôn ra mạch và cắt chân linh kiện thừa.',
    commonTrapsVi:
      'Phân biệt thật kỹ `DIP_INSERT_POLAR` (có yêu cầu cực tính: vạch trắng âm (-), dấu (+/-), chân dài, chấm Pin 1) với `DIP_INSERT_STD` (không yêu cầu cực tính). Không nhầm đặt PCB vào khuôn hàn sóng (`IN_PLACE_CARRIER`) với đưa khuôn đã cắm đủ kiện lên ray lò hàn sóng (`WS_LOAD_CHAIN`).',
    color: '#0891b2'
  },
  TU: {
    id: 'TU',
    code: 'TU',
    labelVi: 'TU / VI (Soi ngoại quan · Bổ hàn · Keo)',
    shortVi: 'TU',
    families: ['VI_TU'],
    sheetPrefixes: ['VI', 'TU', 'TOUCH', 'REWORK', 'SOLDER', 'GLUE', 'RTV', 'COAT', 'QC', 'CHK'],
    titleKeywords: ['ngoại quan', 'mối hàn', 'bổ hàn', 'hàn tay', 'mỏ hàn', 'tra keo', 'rtv', 'phủ keo', 'touch-up', 'soi hàn'],
    domainContextVi:
      'Phiên TU phụ trách cụm công đoạn kiểm tra sau hàn sóng và hoàn thiện mạch trước khi lắp ráp vỏ: soi ngoại quan mặt mối hàn (bắc cầu, thiếu thiếc, hàn giả, bi thiếc), soi mặt linh kiện (ngược cực, thiếu kiện, kênh cao), dùng mỏ hàn nhiệt hàn tay / bổ hàn dây nguồn và chân linh kiện kèm thông số nhiệt độ (℃), và dùng súng bắn keo tra keo cố định RTV/Silicone lên thân tụ, biến áp, cuộn lọc.',
    commonTrapsVi:
      'Phân biệt rõ soi mặt mối hàn mặt dưới (`VI_CHECK_SOLDER`) với soi mặt linh kiện mặt trên (`VI_CHECK_COMP_SIDE`). Phân biệt chỉ soi kiểm (`VI_*`) với cầm mỏ hàn bổ hàn (`TU_SOLDER_REPAIR`) hoặc tra keo RTV cố định (`TU_DISPENSE_GLUE`). KHÔNG đưa nhiệt độ mỏ hàn (`350±20℃`) hay mã tọa độ (`J1, J2, EC1`) vào nội dung — thông số nằm ở bảng Tool/Spec và vị trí khoanh trực tiếp trên ảnh.',
    color: '#7c3aed'
  },
  AS: {
    id: 'AS',
    code: 'AS',
    labelVi: 'ASSY (Lắp ráp · Bắt vít · Cáp · Vỏ · Tem)',
    shortVi: 'AS',
    families: ['ASSEMBLY'],
    sheetPrefixes: ['A', 'AS', 'ASM', 'ASSY', 'FA', 'SUB', 'MECH', 'SCREW', 'CASE', 'WELD'],
    titleKeywords: ['lắp ráp', 'bắt vít', 'cắm cáp', 'đi dây', 'tản nhiệt', 'gioăng', 'đóng vỏ', 'hàn siêu âm', 'dán tem', 'chấm sơn', 'bóc màng'],
    domainContextVi:
      'Phiên AS phụ trách dây chuyền lắp ráp cơ khí và hoàn thiện ngoại quan: kiểm vật tư, gá Jig lắp, lắp chi tiết/PCBA vào vỏ, cắm giắc cáp, khóa lẫy cáp FPC/anten, cài dây vào rãnh, dán pad/kem tản nhiệt, lắp gioăng/Mylar, đóng vỏ/hàn siêu âm, bắt vít, chấm sơn dấu lực, dán tem/đệm chân và bóc màng bảo vệ.',
    commonTrapsVi:
      'Phân biệt `ASM_CONNECT_CABLE` (giắc thường) vs `ASM_LOCK_FPC_COAX` (cáp FPC/anten có lẫy khóa); `ASM_FASTEN_SCREW` (bắt vít) vs `ASM_TORQUE_MARK` (chấm sơn dấu lực). KHÔNG đưa lực siết (`kgf·cm`), BOM PN hay tọa độ (`CN1`, `U1`, `①②`) vào nội dung; dùng `posRef` (`QTY_POS`/`YELLOW_MARK`/`MARKED`). Câu cấm dùng tô vít điện hoặc chỉ vặn tay BẮT BUỘC gán `CUSTOM`.',
    color: '#059669'
  },
  TEST: {
    id: 'TEST',
    code: 'TEST',
    labelVi: 'TEST (FCT · ATE · Hi-Pot · Burn-in · FW)',
    shortVi: 'TEST',
    families: ['TEST'],
    sheetPrefixes: ['FT', 'FCT', 'ICT', 'TST', 'TEST', 'T', 'ATE', 'HIPOT', 'HI-POT', 'BI', 'BURN', 'AGING', 'RF', 'FW'],
    titleKeywords: ['test', 'đo kiểm', 'fct', 'ate', 'ict', 'hi-pot', 'hipot', 'an toàn điện', 'tiếp địa', 'burn-in', 'lão hóa', 'firmware', 'nạp phần mềm'],
    domainContextVi:
      'Phiên TEST phụ trách toàn bộ trạm kiểm tra điện, phần mềm và an toàn sản phẩm: gá sản phẩm lên Jig đo và hạ cần ép / cắm đầu đo, quét mã chạy FCT/ATE tự động và phân loại PASS/FAIL, nạp phần mềm Firmware/MAC, đo cao áp an toàn điện Hi-Pot/tiếp địa, chạy lão hóa Burn-in và kiểm tra chức năng ngoại vi / hình ảnh camera / âm thanh / Wi-Fi RF.',
    commonTrapsVi:
      'Phân biệt gá lên Jig test (`TST_LOAD_FIXTURE`) với chạy bài đo & phán định PASS/FAIL (`TST_RUN_JUDGE`). Không gom đo cao áp Hi-Pot (`TST_HIPOT_SAFETY`), nạp Firmware (`TST_FLASH_FW`), lão hóa (`TST_BURNIN_AGING`) hay kiểm phím/loa/camera/RF (`TST_PERIPHERAL_AV_RF`) vào `TST_RUN_JUDGE`. Thông số kỹ thuật (`1500VAC / 3s`, `45℃ / 2h`, `V2.4`) và mã cổng (`J1`, `AC-IN`) nằm ở bảng Spec & ảnh khoanh, KHÔNG đưa vào câu nội dung.',
    color: '#dc2626'
  },
  PK: {
    id: 'PK',
    code: 'PK',
    labelVi: 'PACK (Vệ sinh · Túi · Hộp · Cân · Thùng)',
    shortVi: 'PK',
    families: ['PACKING'],
    sheetPrefixes: ['PK', 'PACK', 'PKG', 'OQC', 'FQC', 'OBA', 'BOX', 'CARTON', 'PALLET', 'WEIGH'],
    titleKeywords: ['đóng gói', 'packing', 'vệ sinh', 'túi esd', 'gấp hộp', 'phụ kiện', 'đóng thùng', 'carton', 'cân thùng', 'cân trọng lượng', 'pallet'],
    domainContextVi:
      'Phiên PK phụ trách khâu kiểm cuối và đóng gói xuất hàng: lau vệ sinh sạch bề mặt vỏ & đối chiếu tem cuối, cuộn dây và cho sản phẩm vào túi ESD/PE hoặc khay định hình, gấp dựng hộp màu & lót xốp chống sốc, bỏ đủ bộ phụ kiện (sách HDSD, dây nguồn, giá treo tường), đặt hộp/thùng lên cân điện tử kiểm trọng lượng chống thiếu phụ kiện, và đếm đủ số lượng đóng thùng carton, dán tem thùng, quét mã MES.',
    commonTrapsVi:
      'Phân biệt gấp hộp màu/lót xốp (`PK_FOLD_BOX`), bỏ phụ kiện (`PK_KITTING_ACCESSORY`), cho sản phẩm vào túi/khay (`PK_BAG_TRAY`), cân trọng lượng (`PK_WEIGH_CHECK`), và đóng thùng carton + quét MES (`PK_SEAL_CARTON`). Dải trọng lượng (`650±15g`, `12.5±0.3kg`) nằm ở Spec của Cân điện tử, KHÔNG đưa vào câu nội dung; chỉ giữ số lượng đóng gói (`20`, `2`, `4`).',
    color: '#4f46e5'
  }
});

/**
 * Controlled visual position pointers (`posRef`) replacing exact PCB coordinates (`EC1`, `CN1`, `U5`, `①②`)
 * inside Floating TextBox instructions across all 3 languages (VI / ZH 简体 / EN).
 */
export const POS_REF_OPTIONS = Object.freeze({
  NONE: {
    id: 'NONE',
    label: 'Không ghi cụm vị trí (dùng mã ảnh P.X.Y)',
    text: { vi: '', zh: '', en: '' }
  },
  QTY_POS: {
    id: 'QTY_POS',
    label: 'Tại N vị trí (khi SL >= 2)',
    text: { vi: 'tại {qty} vị trí', zh: '在{qty}处位置', en: 'at {qty} positions' }
  },
  MARKED: {
    id: 'MARKED',
    label: 'Tại vị trí đánh dấu',
    text: { vi: 'tại vị trí đánh dấu', zh: '在标记位置', en: 'at marked position' }
  },
  YELLOW_MARK: {
    id: 'YELLOW_MARK',
    label: 'Tại vị trí đánh dấu vàng',
    text: { vi: 'tại vị trí đánh dấu vàng', zh: '在黄色标记位置', en: 'at yellow-marked position' }
  },
  RED_MARK: {
    id: 'RED_MARK',
    label: 'Tại vị trí đánh dấu đỏ',
    text: { vi: 'tại vị trí đánh dấu đỏ', zh: '在红色标记位置', en: 'at red-marked position' }
  },
  BLUE_MARK: {
    id: 'BLUE_MARK',
    label: 'Tại vị trí đánh dấu xanh',
    text: { vi: 'tại vị trí đánh dấu xanh', zh: '在蓝色标记位置', en: 'at blue-marked position' }
  },
  SEQ_NUM: {
    id: 'SEQ_NUM',
    label: 'Theo thứ tự đánh số',
    text: { vi: 'theo thứ tự đánh số', zh: '按编号顺序', en: 'in numbered sequence' }
  }
});

/**
 * Resolve copilotTrack ('SMT'|'HI'|'TU'|'AS'|'TEST'|'PK') from a MOIStudio `family` id.
 */
export function familyToCopilotTrack(familyId = 'ASSEMBLY') {
  const f = String(familyId || 'ASSEMBLY').toUpperCase();
  if (f === 'SMT') return 'SMT';
  if (f === 'INPUT' || f === 'HI_DIP' || f === 'WAVE') return 'HI';
  if (f === 'VI_TU') return 'TU';
  if (f === 'TEST') return 'TEST';
  if (f === 'PACKING') return 'PK';
  return 'AS';
}

/**
 * 130+ Universal Electronics Shop-Floor Glossary Terms (VI / ZH 简体 / EN + Vietnamese aliases).
 * Covers Wi-Fi/RF, Cameras, Smart Doorbells, Keyboards, Mice, Laptop Power Adapters, and AI Server PSUs.
 * Ordered by runtime longest-first matcher in `clauseCompiler.js`.
 */
export const MASTER_SHOP_FLOOR_GLOSSARY = [
  // ---- Tools, Jigs & Equipment ----
  { track: 'AS', vi: 'tô vít điện', zh: '电动起子', en: 'electric driver', aliases: ['tuốc nơ vít điện', 'máy vặn vít điện', 'súng bắn vít', 'vít điện'] },
  { track: 'AS', vi: 'tô vít lực', zh: '扭力起子', en: 'torque driver', aliases: ['tuốc nơ vít lực', 'vít chỉnh lực'] },
  { track: 'PK', vi: 'súng quét mã vạch', zh: '扫码枪', en: 'barcode scanner', aliases: ['máy quét mã vạch', 'đầu đọc mã vạch', 'súng quét barcode'] },
  { track: 'PK', vi: 'súng quét mã', zh: '扫码枪', en: 'barcode scanner', aliases: ['máy quét mã', 'máy scan mã'] },
  { track: 'TU', vi: 'súng bắn keo', zh: '点胶枪', en: 'glue dispenser', aliases: ['máy tra keo', 'súng tra keo', 'ống bơm keo'] },
  { track: 'TU', vi: 'mỏ hàn nhiệt', zh: '恒温烙铁', en: 'soldering iron', aliases: ['tay hàn nhiệt', 'mỏ hàn chì', 'mỏ hàn thiếc'] },
  { track: 'TU', vi: 'mỏ hàn', zh: '烙铁', en: 'soldering iron', aliases: ['tay hàn'] },
  { track: 'HI', vi: 'khuôn hàn sóng', zh: '过炉治具', en: 'wave carrier', aliases: ['đồ gá hàn sóng', 'jig hàn sóng', 'khay hàn sóng', 'pallet hàn sóng'] },
  { track: 'AS', vi: 'jig lắp ráp', zh: '组装治具', en: 'assembly jig', aliases: ['khuôn lắp ráp', 'đồ gá lắp ráp'] },
  { track: 'TEST', vi: 'jig đo kiểm', zh: '测试治具', en: 'test fixture', aliases: ['khuôn đo kiểm', 'đồ gá test', 'jig test', 'bàn gá test'] },
  { track: 'SMT', vi: 'máy in kem hàn', zh: '锡膏印刷机', en: 'solder paste printer', aliases: ['máy in thiếc', 'máy in stencil'] },
  { track: 'SMT', vi: 'lưới thép stencil', zh: '钢网', en: 'stencil', aliases: ['khuôn lưới thép', 'tấm stencil'] },
  { track: 'SMT', vi: 'cuộn linh kiện', zh: '料盘', en: 'component reel', aliases: ['cuộn liệu', 'băng liệu smt'] },
  { track: 'SMT', vi: 'khay cấp liệu feeder', zh: '飞达', en: 'feeder', aliases: ['bộ nạp feeder', 'xe feeder'] },
  { track: 'SMT', vi: 'máy tách bản', zh: '分板机', en: 'depaneling machine', aliases: ['máy cắt bản mạch', 'máy router tách bản'] },
  { track: 'AS', vi: 'máy hàn siêu âm', zh: '超声波焊接机', en: 'ultrasonic welder', aliases: ['máy ép siêu âm', 'đầu hàn siêu âm'] },
  { track: 'HI', vi: 'kìm cắt chân', zh: '斜口钳', en: 'flush cutter', aliases: ['kềm cắt chân', 'kìm cắt linh kiện'] },
  { track: 'TU', vi: 'nhíp chống tĩnh điện', zh: '防静电镊子', en: 'ESD tweezers', aliases: ['nhíp gắp linh kiện', 'nhíp esd'] },
  { track: 'TU', vi: 'nhíp', zh: '镊子', en: 'tweezers', aliases: ['kẹp nhíp'] },
  { track: 'TU', vi: 'kính lúp phóng đại', zh: '放大镜', en: 'magnifier', aliases: ['đèn kính lúp'] },
  { track: 'AS', vi: 'bút chấm sơn lực', zh: '扭力记号笔', en: 'torque paint marker', aliases: ['bút sơn đánh dấu lực', 'bút chấm lực', 'bút sơn dấu vít'] },
  { track: 'PK', vi: 'cân điện tử', zh: '电子秤', en: 'digital scale', aliases: ['cân trọng lượng', 'bàn cân điện tử'] },
  { track: 'AS', vi: 'súng thổi khí ion', zh: '离子风枪', en: 'ion air gun', aliases: ['súng xịt khí', 'vòi thổi bụi'] },
  { track: 'PK', vi: 'máy dán thùng', zh: '封箱机', en: 'carton sealer', aliases: ['dụng cụ dán băng keo thùng'] },
  { track: 'TEST', vi: 'máy đo hi-pot', zh: '耐压测试仪', en: 'Hi-Pot tester', aliases: ['thiết bị đo cao áp', 'máy đo an toàn điện'] },
  { track: 'TEST', vi: 'đầu đo cao áp', zh: '高压测试探棒', en: 'HV test probe', aliases: ['que đo hi-pot', 'kẹp đo cao áp'] },
  { track: 'TEST', vi: 'kệ burn-in', zh: '老化架', en: 'burn-in rack', aliases: ['giá lão hóa', 'tủ burn-in'] },

  // ---- Thermal & Insulation ----
  { track: 'AS', vi: 'pad tản nhiệt', zh: '导热垫', en: 'thermal pad', aliases: ['miếng tản nhiệt', 'miếng đệm tản nhiệt', 'tấm dẫn nhiệt', 'tấm silicone tản nhiệt', 'miếng thermal pad'] },
  { track: 'AS', vi: 'kem tản nhiệt', zh: '散热膏', en: 'thermal paste', aliases: ['mỡ tản nhiệt', 'keo tản nhiệt'] },
  { track: 'AS', vi: 'miếng tản nhiệt', zh: '导热垫', en: 'thermal pad', aliases: [] },
  { track: 'HI', vi: 'thanh đồng', zh: '铜排', en: 'busbar', aliases: ['thanh dẫn đồng', 'cầu đồng'] },
  { track: 'HI', vi: 'tản nhiệt', zh: '散热片', en: 'heatsink', aliases: ['lá tản nhiệt', 'khối nhôm tản nhiệt', 'miếng nhôm tản nhiệt'] },
  { track: 'AS', vi: 'tấm mylar', zh: '绝缘麦拉片', en: 'insulator Mylar', aliases: ['miếng mylar', 'tấm cách điện mylar', 'phim cách điện'] },
  { track: 'AS', vi: 'tấm cách điện', zh: '绝缘片', en: 'insulation sheet', aliases: ['miếng cách điện', 'tấm phim cách điện'] },
  { track: 'HI', vi: 'băng keo nhiệt', zh: '高温胶带', en: 'high-temp tape', aliases: ['băng dính chịu nhiệt', 'băng keo kapton', 'băng keo vàng'] },
  { track: 'AS', vi: 'băng keo đồng', zh: '导电铜箔胶带', en: 'copper foil tape', aliases: ['băng dính đồng', 'băng keo lá đồng'] },
  { track: 'AS', vi: 'băng keo dẫn điện', zh: '导电布胶带', en: 'conductive tape', aliases: ['băng keo vải dẫn điện', 'miếng dán dẫn điện'] },
  { track: 'AS', vi: 'băng keo 2 mặt', zh: '双面胶', en: 'double-sided tape', aliases: ['băng dính hai mặt', 'keo 2 mặt'] },
  { track: 'TU', vi: 'keo rtv', zh: 'RTV硅胶', en: 'RTV adhesive', aliases: ['keo silicone rtv', 'keo trắng cố định'] },
  { track: 'TU', vi: 'keo phủ bảo vệ', zh: '三防漆', en: 'conformal coating', aliases: ['keo chống ẩm', 'sơn phủ pcb'] },
  { track: 'TU', vi: 'keo cố định', zh: '固定胶', en: 'fixing glue', aliases: ['keo dán linh kiện'] },
  { track: 'HI', vi: 'nắp che hàn', zh: '过炉保护盖', en: 'solder mask cover', aliases: ['miếng che vùng hàn', 'nắp bảo vệ chân cắm'] },

  // ---- Electronic Components (PTH, PSU, AI Power, RF) ----
  { track: 'HI', vi: 'biến áp xung', zh: '脉冲变压器', en: 'pulse transformer', aliases: ['biến áp cao tần'] },
  { track: 'HI', vi: 'biến áp', zh: '变压器', en: 'transformer', aliases: ['cục biến áp', 'cuộn biến áp'] },
  { track: 'HI', vi: 'cuộn lọc', zh: '滤波电感', en: 'choke coil', aliases: ['cuộn lọc nhiễu', 'cuộn dây lọc'] },
  { track: 'HI', vi: 'cuộn cảm', zh: '电感', en: 'inductor', aliases: ['cuộn dây cảm ứng'] },
  { track: 'HI', vi: 'tụ hóa', zh: '电解电容', en: 'electrolytic capacitor', aliases: ['tụ điện phân cực', 'tụ trụ'] },
  { track: 'HI', vi: 'tụ màng phim', zh: '薄膜电容', en: 'film capacitor', aliases: ['tụ x2', 'tụ an toàn'] },
  { track: 'HI', vi: 'tụ gốm', zh: '陶瓷电容', en: 'ceramic capacitor', aliases: ['tụ y', 'tụ đĩa'] },
  { track: 'HI', vi: 'tụ điện', zh: '电容', en: 'capacitor', aliases: ['con tụ'] },
  { track: 'HI', vi: 'cầu chỉnh lưu', zh: '整流桥', en: 'bridge rectifier', aliases: ['diode cầu'] },
  { track: 'HI', vi: 'điện trở', zh: '电阻', en: 'resistor', aliases: ['con trở', 'điện trở công suất'] },
  { track: 'HI', vi: 'cầu chì', zh: '保险丝', en: 'fuse', aliases: ['cầu chì ống', 'cầu chì bảo vệ'] },
  { track: 'HI', vi: 'rơ le', zh: '继电器', en: 'relay', aliases: ['con rơ-le'] },
  { track: 'HI', vi: 'quang trở', zh: '光耦', en: 'optocoupler', aliases: ['ic quang'] },
  { track: 'HI', vi: 'ổ cắm nguồn ac', zh: 'AC电源插座', en: 'AC inlet', aliases: ['giắc nguồn ac', 'cổng nguồn ac', 'đầu cắm ac'] },
  { track: 'HI', vi: 'cổng mạng rj45', zh: 'RJ45网口', en: 'RJ45 port', aliases: ['giắc mạng rj45', 'ổ cắm lan'] },
  { track: 'HI', vi: 'cổng usb', zh: 'USB接口', en: 'USB port', aliases: ['giắc usb', 'ổ cắm usb'] },
  { track: 'HI', vi: 'đèn led', zh: 'LED灯', en: 'LED', aliases: ['bóng led', 'đèn báo led'] },
  { track: 'HI', vi: 'công tắc nguồn', zh: '电源开关', en: 'power switch', aliases: ['nút công tắc', 'switch nguồn'] },
  { track: 'HI', vi: 'mosfet', zh: 'MOS管', en: 'MOSFET', aliases: ['linh kiện mosfet'] },
  { track: 'HI', vi: 'diode', zh: '二极管', en: 'diode', aliases: ['đi ốt', 'con diode'] },
  { track: 'SMT', vi: 'kem hàn', zh: '锡膏', en: 'solder paste', aliases: ['thiếc kem', 'hũ kem hàn'] },
  { track: 'TU', vi: 'thiếc hàn', zh: '焊锡', en: 'solder', aliases: ['chì hàn', 'dây thiếc'] },
  { track: 'TU', vi: 'mối hàn', zh: '焊点', en: 'solder joint', aliases: ['chân hàn', 'điểm hàn'] },

  // ---- Cables, RF, Camera, Doorbell, Keyboard, Mouse ----
  { track: 'AS', vi: 'nắp chắn rf', zh: '屏蔽罩', en: 'RF shield cover', aliases: ['lồng chắn nhiễu rf', 'nắp chụp chống nhiễu'] },
  { track: 'AS', vi: 'lồng chắn sóng', zh: '屏蔽罩', en: 'RF shield', aliases: ['khung chắn sóng'] },
  { track: 'AS', vi: 'cáp fpc', zh: 'FPC排线', en: 'FPC ribbon cable', aliases: ['dây cáp mềm fpc', 'cáp dẹt fpc', 'cáp ffc'] },
  { track: 'AS', vi: 'cáp đồng trục', zh: '同轴线', en: 'coaxial cable', aliases: ['dây anten đồng trục', 'dây rf'] },
  { track: 'AS', vi: 'dây nguồn dc', zh: 'DC输出线', en: 'DC output cable', aliases: ['cáp đầu ra dc', 'dây đầu ra dc'] },
  { track: 'AS', vi: 'dây nguồn', zh: '电源线', en: 'power cord', aliases: ['dây điện nguồn'] },
  { track: 'AS', vi: 'cáp nguồn', zh: '电源线', en: 'power cable', aliases: ['dây cáp nguồn'] },
  { track: 'AS', vi: 'dây loa', zh: '喇叭线', en: 'speaker wire', aliases: ['cáp loa'] },
  { track: 'AS', vi: 'dây cáp', zh: '排线', en: 'cable', aliases: ['sợi dây cáp', 'bó dây cáp'] },
  { track: 'AS', vi: 'giắc cắm', zh: '插座', en: 'connector', aliases: ['đầu giắc', 'chân giắc', 'đầu nối connector'] },
  { track: 'AS', vi: 'anten', zh: '天线', en: 'antenna', aliases: ['ăng-ten', 'cụm anten wifi'] },
  { track: 'AS', vi: 'mô-đun camera', zh: '摄像头模组', en: 'camera module', aliases: ['cụm camera', 'bo camera'] },
  { track: 'AS', vi: 'ống kính', zh: '镜头模组', en: 'lens module', aliases: ['cụm ống kính', 'lens camera'] },
  { track: 'AS', vi: 'thấu kính', zh: '透镜', en: 'optical lens', aliases: ['kính cảm biến', 'thấu kính pir'] },
  { track: 'AS', vi: 'màng bảo vệ', zh: '保护膜', en: 'protective film', aliases: ['miếng dán bảo vệ', 'màng nilon bảo vệ', 'màng kính'] },
  { track: 'AS', vi: 'gioăng cao su', zh: '硅胶防水圈', en: 'silicone gasket', aliases: ['ron cao su', 'vòng đệm cao su'] },
  { track: 'AS', vi: 'gioăng chống nước', zh: '防水胶圈', en: 'waterproof O-ring', aliases: ['ron chống nước', 'gioăng o-ring'] },
  { track: 'AS', vi: 'quạt tản nhiệt', zh: '散热风扇', en: 'cooling fan', aliases: ['cụm quạt làm mát', 'quạt server'] },
  { track: 'AS', vi: 'quạt', zh: '风扇', en: 'fan', aliases: [] },
  { track: 'AS', vi: 'loa', zh: '喇叭', en: 'speaker', aliases: ['cụm loa'] },
  { track: 'AS', vi: 'micro', zh: '麦克风', en: 'microphone', aliases: ['mic thu âm', 'đầu micro'] },
  { track: 'AS', vi: 'pin lithium', zh: '锂电池', en: 'lithium battery', aliases: ['khối pin', 'cụm pin sạc'] },
  { track: 'AS', vi: 'pin', zh: '电池', en: 'battery', aliases: ['viên pin'] },
  { track: 'AS', vi: 'con lăn', zh: '滚轮', en: 'scroll wheel', aliases: ['bánh xe cuộn chuột'] },
  { track: 'AS', vi: 'cảm biến quang', zh: '光学传感器', en: 'optical sensor', aliases: ['mắt đọc chuột', 'cảm biến chuột'] },
  { track: 'AS', vi: 'nút bấm', zh: '按键', en: 'button', aliases: ['nút nhấn', 'phím nhấn chuông'] },
  { track: 'AS', vi: 'phím bấm', zh: '键帽', en: 'keycap', aliases: ['nắp phím', 'mũ phím'] },
  { track: 'AS', vi: 'tấm màng phím', zh: '薄膜开关', en: 'membrane sheet', aliases: ['mạch màng bàn phím'] },
  { track: 'AS', vi: 'tấm nền kim loại', zh: '金属底板', en: 'metal backplate', aliases: ['khung thép bàn phím'] },
  { track: 'AS', vi: 'đệm chân', zh: '脚垫', en: 'footpad', aliases: ['miếng đệm chân', 'chân cao su', 'feet chuột'] },
  { track: 'AS', vi: 'miếng mút xốp', zh: '泡棉', en: 'foam pad', aliases: ['miếng foam', 'đệm xốp chống sốc'] },
  { track: 'AS', vi: 'giá treo tường', zh: '壁挂支架', en: 'wall mount bracket', aliases: ['đế treo tường', 'khung gắn tường'] },
  { track: 'AS', vi: 'vỏ dưới', zh: '下盖', en: 'bottom cover', aliases: ['thân vỏ dưới', 'đế dưới'] },
  { track: 'AS', vi: 'vỏ trên', zh: '上盖', en: 'top cover', aliases: ['thân vỏ trên', 'mặt trên'] },
  { track: 'AS', vi: 'nắp dưới', zh: '下盖', en: 'bottom cover', aliases: ['nắp đáy'] },
  { track: 'AS', vi: 'nắp trên', zh: '上盖', en: 'top cover', aliases: ['nắp mặt'] },
  { track: 'AS', vi: 'nắp pin', zh: '电池盖', en: 'battery cover', aliases: ['nắp che pin'] },
  { track: 'AS', vi: 'khung giữa', zh: '中框', en: 'middle frame', aliases: ['khung thân giữa'] },
  { track: 'AS', vi: 'vỏ kim loại', zh: '金属外壳', en: 'metal chassis', aliases: ['thân vỏ nguồn', 'khung vỏ thép'] },
  { track: 'AS', vi: 'cụm pcba', zh: 'PCBA组件', en: 'PCBA module', aliases: ['bản switch', 'bo mạch switch', 'cụm bo mạch'] },
  { track: 'AS', vi: 'bản mạch', zh: 'PCBA', en: 'PCBA', aliases: ['bo mạch chính', 'bảng mạch in', 'mạch chính', 'bản mạch chính'] },
  { track: 'AS', vi: 'vít', zh: '螺丝', en: 'screw', aliases: ['ốc vít', 'con vít', 'con ốc'] },

  // ---- Labels & Packing ----
  { track: 'PK', vi: 'tem mã vạch', zh: '条码标签', en: 'barcode label', aliases: ['tem barcode', 'nhãn mã vạch', 'tem sn', 'tem mac'] },
  { track: 'PK', vi: 'tem thông số', zh: '铭牌标签', en: 'rating label', aliases: ['tem nameplate', 'nhãn thông số kỹ thuật'] },
  { track: 'PK', vi: 'tem thùng', zh: '外箱标签', en: 'carton label', aliases: ['nhãn thùng carton', 'tem ngoài thùng'] },
  { track: 'PK', vi: 'tem niêm phong', zh: '封口贴', en: 'seal sticker', aliases: ['tem chống giả', 'tem niêm phong hộp'] },
  { track: 'PK', vi: 'túi esd', zh: '防静电袋', en: 'ESD bag', aliases: ['túi chống tĩnh điện'] },
  { track: 'PK', vi: 'túi pe', zh: 'PE袋', en: 'PE bag', aliases: ['túi nilon', 'túi bóng'] },
  { track: 'PK', vi: 'khay định hình', zh: '吸塑托盘', en: 'blister tray', aliases: ['khay nhựa', 'khay giấy pulp'] },
  { track: 'PK', vi: 'xốp chống sốc', zh: '缓冲泡棉', en: 'protective foam', aliases: ['tấm lót xốp', 'đệm epe'] },
  { track: 'PK', vi: 'hộp màu', zh: '彩盒', en: 'gift box', aliases: ['vỏ hộp màu', 'hộp sản phẩm'] },
  { track: 'PK', vi: 'thùng carton', zh: '外箱', en: 'outer carton', aliases: ['thùng giấy ngoài', 'thùng đóng gói'] },
  { track: 'PK', vi: 'sách hdsd', zh: '说明书', en: 'user manual', aliases: ['tài liệu hướng dẫn', 'sách hướng dẫn sử dụng', 'tờ hướng dẫn nhanh'] },
  { track: 'PK', vi: 'gói hút ẩm', zh: '干燥剂', en: 'desiccant pack', aliases: ['túi chống ẩm'] },
  { track: 'PK', vi: 'dây rút', zh: '扎带', en: 'cable tie', aliases: ['dây buộc cáp', 'dây thít'] },
  { track: 'PK', vi: 'màng co', zh: '热缩膜', en: 'shrink film', aliases: ['màng bọc pe'] },
  { track: 'PK', vi: 'pallet', zh: '栈板', en: 'pallet', aliases: ['ba lét', 'tấm kê pallet'] }
];

/**
 * Vietnamese Filler-Cut Rules (for deterministic pre-cleaning & Copilot CUSTOM fallback instructions).
 */
export const VI_FILLER_CUT_RULES = [
  { pattern: 'Người thao tác dùng hai tay / dùng tay phải / dùng tay trái', replacement: '(Xóa chủ ngữ — bắt đầu thẳng bằng động từ)', regex: /^(?:người\s+thao\s+tác|công\s+nhân|nhân\s+viên|op)\s+(?:dùng\s+(?:hai\s+tay|tay\s+trái|tay\s+phải|tay)\s+)?/i, replaceStr: '' },
  { pattern: 'Tiến hành thực hiện việc / bắt đầu tiến hành', replacement: '(Xóa cụm dẫn rườm rà)', regex: /\b(?:tiến\s+hành\s+thực\s+hiện(?:\s+việc)?|tiến\s+hành|thực\s+hiện\s+việc|bắt\s+đầu\s+tiến\s+hành)\s+/gi, replaceStr: '' },
  { pattern: 'Chú ý cần phải kiểm tra kỹ để đảm bảo rằng', replacement: 'Kiểm tra / Đảm bảo', regex: /\b(?:chú\s+ý\s+)?(?:cần\s+phải|phải\s+chú\s+ý)\s+kiểm\s+tra\s+(?:thật\s+)?kỹ(?:\s+lưỡng)?(?:\s+để\s+đảm\s+bảo(?:\s+rằng)?)?/gi, replaceStr: 'kiểm tra' },
  { pattern: 'Sau đó tiếp tục thực hiện bước tiếp theo là', replacement: 'sau đó', regex: /\bsau\s+đó\s+tiếp\s+tục(?:\s+thực\s+hiện(?:\s+bước\s+tiếp\s+theo\s+là)?)?\s+/gi, replaceStr: 'sau đó ' },
  { pattern: 'Dùng mắt thường quan sát kiểm tra xem có bị', replacement: 'Kiểm tra không', regex: /\bdùng\s+mắt\s+thường\s+quan\s+sát\s+kiểm\s+tra(?:\s+xem)?/gi, replaceStr: 'kiểm tra' },
  { pattern: 'Đặt sản phẩm vào đúng vị trí đã được quy định sẵn trên', replacement: 'Đặt sản phẩm vào', regex: /\bvào\s+đúng\s+vị\s+trí\s+(?:đã\s+được\s+)?quy\s+định(?:\s+sẵn)?\s+(?:trên|trong)\s+/gi, replaceStr: 'vào ' },
  { pattern: 'Tuyệt đối không được để xảy ra tình trạng', replacement: 'không', regex: /\btuyệt\s+đối\s+không\s+được\s+để\s+(?:xảy\s+ra\s+tình\s+trạng\s+)?/gi, replaceStr: 'không ' },
  { pattern: 'Xác nhận lại một lần nữa xem đã ... hay chưa', replacement: 'Xác nhận đã ...', regex: /\bxác\s+nhận\s+lại\s+một\s+lần\s+nữa(?:\s+xem)?/gi, replaceStr: 'xác nhận' },
  { pattern: 'Lấy ra từ khay / hộp đựng vật tư', replacement: 'Lấy', regex: /\blấy\s+ra\s+từ\s+(?:khay|hộp)\s+(?:đựng\s+)?vật\s+tư\s+/gi, replaceStr: 'lấy ' },
  { pattern: 'Nhấn xuống cho thật chắc chắn không bị lỏng lẻo', replacement: 'ấn chặt không lỏng', regex: /\bnhấn\s+xuống\s+cho\s+(?:thật\s+)?chắc\s+chắn(?:\s+không\s+bị\s+lỏng\s+lẻo)?/gi, replaceStr: 'ấn chặt không lỏng' },
  { pattern: 'Như hình minh họa / như hình vẽ bên trên', replacement: '(Thay bằng mã (P.X.Y) gọn cuối vế)', regex: /\b(?:như\s+hình\s+(?:minh\s+họa|ảnh|vẽ)(?:\s+bên\s+trên)?|xem\s+hình\s+bên\s+trên)\b/gi, replaceStr: '' },
  { pattern: 'Tiền tố đánh số "1.", "2.", "Step 1:", gạch đầu dòng "-", dấu "※"', replacement: '(Xóa sạch)', regex: /^\s*(?:step\s*\d+\s*[:.-]?|\d+\s*[.)、]|[-•▪※*]+)\s*/gim, replaceStr: '' },
  { pattern: 'Mã vật tư BOM PN dài (VD: 90402-000080A093, PN: 12345-ABC)', replacement: '(Xóa khỏi câu thao tác — đã có bảng BOM đáy trang)', regex: /\s*[（(]?\s*(?:(?:bom\s*)?p\/?n\s*[:#]?\s*)?\b[A-Z0-9]{4,6}-[A-Z0-9]{5,14}\b\s*[)）]?/gi, replaceStr: ' ' },
  { pattern: 'Thông số thiết bị / lực vít / nhiệt độ / điện áp / cân nặng (VD: 3.5±0.5 kgf·cm, 350±20℃, 1500VAC/3s, 650±15g)', replacement: '(Xóa khỏi câu thao tác — đã có cột Spec bảng Tool/Equipment đáy trang)', regex: /\b(?:lực\s+siết|lực|nhiệt\s+độ|đạt\s+chuẩn|đạt)?\s*\d+(?:\.\d+)?(?:\s*[±+-]\s*\d+(?:\.\d+)?)?\s*(?:kgf[·.*]?cm|N[·.*]?m|℃|°C|VAC|VDC|kV|mm|kg|g)\b(?:\s*\/\s*\d+(?:\.\d+)?\s*(?:s|sec|min|h))?/giu, replaceStr: ' ' },
  { pattern: 'Mã tọa độ linh kiện chính xác (VD: EC1, EC2, CN1, J3, U5, ①②③)', replacement: '(Thay bằng posRef trực quan như MARKED / YELLOW_MARK / QTY_POS / SEQ_NUM hoặc bỏ nếu đã có P.X.Y)', regex: null, replaceStr: '' }
];

/**
 * Traditional Chinese characters that must NEVER leak into Simplified Chinese (简体) output.
 */
export const TRAD_TO_SIMP_ZH_MAP = Object.freeze({
  '線': '线',
  '絲': '丝',
  '貼': '贴',
  '檢': '检',
  '裝': '装',
  '鎖': '锁',
  '電': '电',
  '標': '标',
  '籤': '签',
  '確': '确',
  '認': '认',
  '機': '机',
  '導': '导',
  '熱': '热',
  '絕': '绝',
  '緣': '缘',
  '蓋': '盖',
  '點': '点',
  '膠': '胶',
  '殼': '壳',
  '掃': '扫',
  '碼': '码',
  '測': '测',
  '試': '试',
  '壓': '压',
  '極': '极',
  '腳': '脚',
  '組': '组',
  '風': '风',
  '網': '网',
  '盤': '盘',
  '紙': '纸',
  '說': '说',
  '書': '书',
  '護': '护',
  '無': '无',
  '與': '与',
  '並': '并',
  '對': '对',
  '準': '准',
  '緊': '紧',
  '針': '针',
  '銅': '铜',
  '錫': '锡',
  '爐': '炉',
  '彎': '弯',
  '關': '关',
  '開': '开',
  '頭': '头',
  '鏡': '镜',
  '鍵': '键',
  '滾': '滚',
  '輪': '轮',
  '墊': '垫',
  '條': '条',
  '顆': '颗',
  '個': '个',
  '處': '处',
  '將': '将',
  '從': '从',
  '設': '设',
  '備': '备',
  '產': '产',
  '體': '体',
  '動': '动',
  '實': '实',
  '驗': '验',
  '氣': '气',
  '溫': '温'
});

/**
 * Per-Label Copilot Classification Metadata:
 * - `copilotTrack`: Specialist Copilot session ('SMT'|'HI'|'TU'|'AS'|'TEST'|'PK')
 * - `viTriggers`: Vietnamese trigger phrases used by BOTH Tier-1 Local Matcher AND Copilot Knowledge Table
 * - `notFor`: Explicit disambiguation rule preventing weak Copilot from confusing similar verbs
 */
export const LABEL_COPILOT_META = Object.freeze({
  // ---- SMT (6 labels) ----
  SMT_LOAD_FEEDER: {
    copilotTrack: 'SMT',
    viTriggers: ['nạp cuộn liệu', 'lắp feeder', 'thay cuộn liệu', 'quét mã cuộn liệu', 'gắn cuộn smt', 'feeder'],
    notFor: 'Không dùng cho cắm linh kiện chân xuyên lỗ PTH (dùng nhóm HI)'
  },
  SMT_PRINT_SPI: {
    copilotTrack: 'SMT',
    viTriggers: ['in kem hàn', 'in thiếc', 'kiểm spi', 'kiểm tra kem hàn', 'vệ sinh lưới thép', 'stencil'],
    notFor: 'Không dùng cho bổ hàn tay bằng mỏ hàn (dùng TU_SOLDER_REPAIR)'
  },
  SMT_PICK_PLACE: {
    copilotTrack: 'SMT',
    viTriggers: ['gắn chip', 'chạy máy gắn', 'nạp mạch lên máy smt', 'kiểm bản đầu tiên', 'first article'],
    notFor: 'Không dùng cho cắm kiện tay HI/DIP'
  },
  SMT_REFLOW_PROFILE: {
    copilotTrack: 'SMT',
    viTriggers: ['lò reflow', 'hàn đối lưu', 'đưa mạch vào lò', 'kiểm nhiệt lò reflow'],
    notFor: 'Không dùng cho lò hàn sóng PTH (dùng WS_LOAD_CHAIN)'
  },
  SMT_AOI_XRAY: {
    copilotTrack: 'SMT',
    viTriggers: ['kiểm aoi', 'soi aoi', 'kiểm x-ray', 'soi x-ray', 'xác nhận lỗi aoi', 'màn hình aoi'],
    notFor: 'Không dùng cho soi ngoại quan bằng mắt thường sau hàn sóng (dùng VI_CHECK_SOLDER)'
  },
  SMT_DEPANEL_ROUTER: {
    copilotTrack: 'SMT',
    viTriggers: ['tách bản', 'cắt bản mạch', 'bẻ bản', 'máy router', 'v-cut', 'cắt rãnh mạch'],
    notFor: 'Không dùng cho cắt chân linh kiện sau hàn sóng (dùng WS_TRIM_LEADS)'
  },

  // ---- HI (INPUT + HI_DIP + WAVE: 11 labels) ----
  IN_PLACE_CARRIER: {
    copilotTrack: 'HI',
    viTriggers: ['đặt bản mạch vào khuôn', 'đặt pcb vào khuôn', 'gá mạch vào khuôn', 'đặt mạch vào khuôn hàn', 'vào lòng khuôn', 'khuôn hàn sóng'],
    notFor: 'Không dùng cho đặt cụm vỏ vào Jig lắp ráp cơ khí (dùng ASM_PLACE_JIG) hay Jig Test (dùng TST_LOAD_FIXTURE)'
  },
  IN_LOCK_CLAMP: {
    copilotTrack: 'HI',
    viTriggers: ['khóa chốt', 'gạt chốt', 'gạt khóa', 'chốt giữ khuôn', 'khóa tai khuôn', 'kẹp giữ khuôn'],
    notFor: 'Không dùng cho khóa lẫy cáp FPC (dùng ASM_LOCK_FPC_COAX)'
  },
  IN_CHECK_SCAN: {
    copilotTrack: 'HI',
    viTriggers: ['quét mã pcb', 'quét mã vạch lên mes', 'quét barcode đầu chuyền', 'scan mes đầu vào', 'kiểm ngoại quan pcb và quét'],
    notFor: 'Không dùng cho quét tem thùng carton lúc đóng gói (dùng PK_SEAL_CARTON)'
  },
  IN_MASK_SHIELD: {
    copilotTrack: 'HI',
    viTriggers: ['nắp che hàn', 'dán băng keo nhiệt', 'che vùng cấm hàn', 'che băng keo vàng', 'kapton', 'đắp nắp che'],
    notFor: 'Không dùng cho dán tem mã vạch hay pad tản nhiệt ở ASSY'
  },
  DIP_INSERT_POLAR: {
    copilotTrack: 'HI',
    viTriggers: ['cắm tụ hóa', 'cắm kiện phân cực', 'cắm linh kiện phân cực', 'đúng cực tính', 'vạch trắng về dấu', 'vạch trắng cực âm', 'chân dài', 'cắm diode', 'cắm cầu chỉnh lưu', 'cắm led'],
    notFor: 'Không dùng nếu linh kiện không có yêu cầu cực tính hoặc là cắm dây cáp ASSY'
  },
  DIP_INSERT_STD: {
    copilotTrack: 'HI',
    viTriggers: ['cắm linh kiện', 'cắm kiện', 'cắm biến áp', 'cắm cuộn cảm', 'cắm cuộn lọc', 'cắm cầu chì', 'cắm điện trở', 'cắm rơ le', 'cắm cổng usb', 'cắm rj45', 'cắm ổ cắm ac'],
    notFor: 'Không dùng cho linh kiện phân cực (dùng DIP_INSERT_POLAR) hoặc cắm cáp/giắc dây (dùng ASM_CONNECT_CABLE)'
  },
  DIP_PREFORM_LOCK: {
    copilotTrack: 'HI',
    viTriggers: ['ấn kịch ngàm', 'bẻ chân giữ', 'bẻ chân linh kiện', 'cài ngàm giữ mạch', 'ép sát chân đứng thẳng'],
    notFor: 'Không dùng cho đóng sập vỏ nhựa (dùng ASM_CLOSE_WELD_CASE)'
  },
  DIP_HEATSINK_BUSBAR: {
    copilotTrack: 'HI',
    viTriggers: ['cắm tản nhiệt', 'cắm cụm tản nhiệt', 'cắm thanh đồng', 'cắm busbar', 'lắp phiến tản nhiệt lên pcb'],
    notFor: 'Không dùng cho dán pad/bôi kem tản nhiệt (dùng ASM_THERMAL_TIM)'
  },
  WS_LOAD_CHAIN: {
    copilotTrack: 'HI',
    viTriggers: ['đưa khuôn vào hàn sóng', 'đặt khuôn lên ray hàn sóng', 'qua lò hàn sóng', 'chạy hàn sóng'],
    notFor: 'Không dùng cho đặt PCB vào khuôn đầu chuyền (dùng IN_PLACE_CARRIER)'
  },
  WS_UNLOAD_CARRIER: {
    copilotTrack: 'HI',
    viTriggers: ['mở khuôn lấy mạch', 'ra khuôn', 'tháo khuôn', 'hồi khuôn', 'trả khuôn về ray hồi', 'lấy pcba khỏi khuôn'],
    notFor: 'Không dùng cho gá mạch vào khuôn đầu chuyền'
  },
  WS_TRIM_LEADS: {
    copilotTrack: 'HI',
    viTriggers: ['cắt chân linh kiện', 'cắt chân', 'cắt bỏ chân thừa', 'thổi vụn chân'],
    notFor: 'Không dùng cho tách bản mạch SMT (dùng SMT_DEPANEL_ROUTER)'
  },

  // ---- TU (VI_TU: 4 labels) ----
  VI_CHECK_SOLDER: {
    copilotTrack: 'TU',
    viTriggers: ['kiểm mặt hàn', 'soi mối hàn', 'kiểm tra mối hàn', 'bắc cầu', 'thiếu thiếc', 'hàn giả', 'mặt mối hàn'],
    notFor: 'Không dùng cho kiểm mặt linh kiện (dùng VI_CHECK_COMP_SIDE) hoặc bổ hàn tay (dùng TU_SOLDER_REPAIR)'
  },
  VI_CHECK_COMP_SIDE: {
    copilotTrack: 'TU',
    viTriggers: ['kiểm mặt linh kiện', 'soi mặt kiện', 'thiếu kiện', 'ngược cực', 'kênh cao', 'kiểm linh kiện mặt trên'],
    notFor: 'Không dùng cho kiểm mặt mối hàn mặt dưới (dùng VI_CHECK_SOLDER)'
  },
  TU_SOLDER_REPAIR: {
    copilotTrack: 'TU',
    viTriggers: ['hàn tay', 'bổ hàn', 'dùng mỏ hàn', 'hàn dây', 'hàn chân', 'sửa mối hàn', 'chấm hàn'],
    notFor: 'Không dùng cho soi kiểm không hàn (dùng VI_CHECK_SOLDER)'
  },
  TU_DISPENSE_GLUE: {
    copilotTrack: 'TU',
    viTriggers: ['tra keo', 'bắn keo', 'bôi keo cố định', 'keo rtv', 'chấm keo', 'keo silicone cố định'],
    notFor: 'Không dùng cho bôi kem tản nhiệt (dùng ASM_THERMAL_TIM)'
  },

  // ---- AS (ASSEMBLY: 13 labels) ----
  ASM_MOUNT_PART: {
    copilotTrack: 'AS',
    viTriggers: ['lắp chi tiết', 'lắp bản mạch vào nắp', 'lắp nắp chắn', 'lắp ống kính', 'lắp loa', 'lắp quạt', 'lắp nút bấm', 'lắp phím', 'lắp con lăn', 'lắp pin', 'đặt bản mạch vào vỏ', 'gắn chi tiết'],
    notFor: 'Không dùng nếu thao tác chính là bắt vít (ASM_FASTEN_SCREW), cắm cáp (ASM_CONNECT_CABLE) hoặc đóng sập vỏ hoàn thiện (ASM_CLOSE_WELD_CASE)'
  },
  ASM_FASTEN_SCREW: {
    copilotTrack: 'AS',
    viTriggers: ['bắt vít', 'vặn vít', 'siết vít', 'bắt ốc', 'tô vít điện', 'lực siết', 'kgf'],
    notFor: 'Không dùng nếu chỉ chấm sơn đánh dấu sau khi đã bắt vít (dùng ASM_TORQUE_MARK)'
  },
  ASM_CONNECT_CABLE: {
    copilotTrack: 'AS',
    viTriggers: ['cắm cáp', 'cắm giắc', 'cắm dây cáp', 'cắm đầu cáp', 'cắm dây loa', 'cắm dây nguồn', 'cắm dây quạt', 'kết nối giắc'],
    notFor: 'Không dùng cho cáp mềm FPC / đồng trục cần khóa lẫy (dùng ASM_LOCK_FPC_COAX)'
  },
  ASM_LOCK_FPC_COAX: {
    copilotTrack: 'AS',
    viTriggers: ['cáp fpc', 'cáp ffc', 'cáp đồng trục', 'dây anten', 'khóa lẫy', 'gạt lẫy khóa', 'ấn khóa lẫy'],
    notFor: 'Không dùng cho giắc cắm nhựa thường không có lẫy gạt (dùng ASM_CONNECT_CABLE)'
  },
  ASM_ROUTE_WIRE: {
    copilotTrack: 'AS',
    viTriggers: ['đi dây', 'cài dây vào rãnh', 'luồn dây', 'xếp gọn dây', 'chống kẹp dây', 'gài dây'],
    notFor: 'Không dùng cho cắm đầu giắc cáp (dùng ASM_CONNECT_CABLE)'
  },
  ASM_THERMAL_TIM: {
    copilotTrack: 'AS',
    viTriggers: ['pad tản nhiệt', 'kem tản nhiệt', 'mỡ tản nhiệt', 'miếng tản nhiệt', 'dán pad', 'bôi kem tản nhiệt'],
    notFor: 'Không dùng cho dán tem mã vạch/footpad (dùng ASM_PASTE_LABEL) hoặc tra keo RTV (dùng TU_DISPENSE_GLUE)'
  },
  ASM_SEAL_GASKET: {
    copilotTrack: 'AS',
    viTriggers: ['gioăng', 'ron cao su', 'o-ring', 'tấm mylar', 'tấm cách điện', 'miếng cách điện', 'chống nước'],
    notFor: 'Không dùng cho dán pad tản nhiệt (dùng ASM_THERMAL_TIM)'
  },
  ASM_CLOSE_WELD_CASE: {
    copilotTrack: 'AS',
    viTriggers: ['đóng vỏ', 'đóng nắp trên', 'úp vỏ', 'sập vỏ', 'ép vỏ vào ngàm', 'hàn siêu âm', 'ép siêu âm'],
    notFor: 'Không dùng cho lắp chi tiết nhỏ bên trong (dùng ASM_MOUNT_PART)'
  },
  ASM_TORQUE_MARK: {
    copilotTrack: 'AS',
    viTriggers: ['chấm sơn', 'đánh dấu lực', 'sơn dấu vít', 'bút chấm sơn', 'kiểm đủ vít và chấm sơn'],
    notFor: 'Không dùng cho thao tác bắt vít bằng tô vít (dùng ASM_FASTEN_SCREW)'
  },
  ASM_PASTE_LABEL: {
    copilotTrack: 'AS',
    viTriggers: ['dán tem', 'dán nhãn', 'dán đệm chân', 'dán footpad', 'dán miếng mút', 'dán foam', 'dán băng keo đồng', 'dán băng keo 2 mặt'],
    notFor: 'Không dùng cho dán pad tản nhiệt (ASM_THERMAL_TIM) hoặc dán tem thùng carton đóng gói (PK_SEAL_CARTON)'
  },
  ASM_PLACE_JIG: {
    copilotTrack: 'AS',
    viTriggers: ['đặt cụm vào jig', 'đặt vỏ vào jig lắp', 'gá sản phẩm vào đồ gá lắp'],
    notFor: 'Không dùng cho đặt PCB vào khuôn hàn sóng (IN_PLACE_CARRIER) hoặc Jig Test (TST_LOAD_FIXTURE)'
  },
  ASM_CHECK_MAT: {
    copilotTrack: 'AS',
    viTriggers: ['kiểm vật tư trước lắp', 'kiểm tra vỏ không trầy', 'kiểm tra linh kiện trước khi lắp', 'kiểm ngoại quan vật tư'],
    notFor: 'Không dùng cho vệ sinh & kiểm ngoại quan cuối chuyền đóng gói (PK_FINAL_VERIFY)'
  },
  ASM_PEEL_FILM: {
    copilotTrack: 'AS',
    viTriggers: ['bóc màng bảo vệ', 'lột màng bảo vệ', 'tháo màng nilon', 'bóc lớp phim bảo vệ', 'lột màng kính'],
    notFor: 'Không dùng cho dán tem hay dán miếng bảo vệ'
  },

  // ---- TEST (6 labels) ----
  TST_LOAD_FIXTURE: {
    copilotTrack: 'TEST',
    viTriggers: ['gá jig test', 'đặt vào jig đo', 'hạ cần ép', 'cắm đầu đo', 'kết nối cáp test'],
    notFor: 'Không dùng cho đặt vào Jig lắp ráp cơ khí (ASM_PLACE_JIG)'
  },
  TST_RUN_JUDGE: {
    copilotTrack: 'TEST',
    viTriggers: ['chạy test', 'chạy fct', 'chạy ate', 'quét mã chạy test', 'pass chuyển tiếp', 'fail bỏ khay ng', 'phân loại pass/fail'],
    notFor: 'Không dùng cho đo cao áp Hi-Pot (TST_HIPOT_SAFETY) hoặc nạp Firmware riêng (TST_FLASH_FW)'
  },
  TST_HIPOT_SAFETY: {
    copilotTrack: 'TEST',
    viTriggers: ['hi-pot', 'hipot', 'an toàn điện', 'đo cao áp', 'tiếp địa', 'đo cách điện', 'vac', 'vdc'],
    notFor: 'Không dùng cho chạy FCT chức năng thường (TST_RUN_JUDGE)'
  },
  TST_BURNIN_AGING: {
    copilotTrack: 'TEST',
    viTriggers: ['burn-in', 'lão hóa', 'cắm tải', 'kệ burn-in', 'chạy tải nhiệt', 'kiểm đèn báo lão hóa'],
    notFor: 'Không dùng cho FCT tức thời tại bàn (TST_RUN_JUDGE)'
  },
  TST_PERIPHERAL_AV_RF: {
    copilotTrack: 'TEST',
    viTriggers: ['test phím', 'test chuột', 'test camera', 'test hình ảnh', 'test âm thanh', 'test loa', 'test mic', 'test rf', 'test wifi', 'test nút bấm'],
    notFor: 'Không dùng cho đo Hi-Pot an toàn điện'
  },
  TST_FLASH_FW: {
    copilotTrack: 'TEST',
    viTriggers: ['nạp firmware', 'nạp phần mềm', 'nạp chương trình', 'flash fw', 'cập nhật firmware', 'ghi mac'],
    notFor: 'Không dùng cho chạy kiểm tra chức năng FCT thông thường (TST_RUN_JUDGE)'
  },

  // ---- PK (PACKING: 6 labels) ----
  PK_FINAL_VERIFY: {
    copilotTrack: 'PK',
    viTriggers: ['vệ sinh bề mặt', 'lau sạch bề mặt', 'đối chiếu tem cuối', 'kiểm ngoại quan cuối', 'thổi bụi sản phẩm'],
    notFor: 'Không dùng cho kiểm vật tư đầu vào lắp ráp (ASM_CHECK_MAT)'
  },
  PK_BAG_TRAY: {
    copilotTrack: 'PK',
    viTriggers: ['cho vào túi', 'vào túi esd', 'vào túi pe', 'bó dây', 'xếp vào khay', 'đặt vào khay định hình', 'cuộn dây nguồn'],
    notFor: 'Không dùng cho đóng thùng carton ngoài (PK_SEAL_CARTON)'
  },
  PK_FOLD_BOX: {
    copilotTrack: 'PK',
    viTriggers: ['gấp hộp', 'dựng hộp màu', 'lót xốp', 'đặt tấm xốp', 'đóng nắp hộp màu', 'dán tem niêm phong hộp'],
    notFor: 'Không dùng cho đóng thùng carton lớn xuất hàng (PK_SEAL_CARTON)'
  },
  PK_KITTING_ACCESSORY: {
    copilotTrack: 'PK',
    viTriggers: ['bỏ phụ kiện', 'sách hdsd', 'đặt phụ kiện vào hộp', 'bỏ dây cáp phụ kiện', 'gói hút ẩm', 'giá treo tường vào hộp'],
    notFor: 'Không dùng cho đặt bản thân sản phẩm vào túi ESD (PK_BAG_TRAY)'
  },
  PK_WEIGH_CHECK: {
    copilotTrack: 'PK',
    viTriggers: ['cân trọng lượng', 'đặt lên cân', 'cân điện tử', 'kiểm tra trọng lượng', 'kiểm tra cân nặng', 'cân hộp', 'cân thùng', 'trọng lượng chuẩn'],
    notFor: 'Không dùng cho quét mã đóng thùng không cân (PK_SEAL_CARTON)'
  },
  PK_SEAL_CARTON: {
    copilotTrack: 'PK',
    viTriggers: ['đóng thùng', 'dán kín thùng', 'dán tem thùng', 'quét mã thùng', 'xếp thùng lên pallet', 'carton'],
    notFor: 'Không dùng cho gấp hộp màu đơn lẻ (PK_FOLD_BOX)'
  }
});

/**
 * 48 Few-Shot Examples (8 per Specialist Copilot Track: SMT, HI, TU, AS, TEST, PK).
 * Clean 8-Column Schema (ZERO BOM PN, ZERO equipment specs, ZERO exact PCB coordinates inside content):
 * `BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi`
 */
export const COPILOT_FEW_SHOT_BY_TRACK = Object.freeze({
  SMT: [
    {
      boxId: 'SMT1_S10',
      rawVi: '1. Người thao tác dùng máy quét mã vạch kiểm tra cuộn liệu PN 90402-000123A01 rồi lắp vào khay feeder số F12 theo bảng tải liệu.',
      rows: [{ pxy: '', labelId: 'SMT_LOAD_FEEDER', partName: 'cuộn linh kiện', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'SMT1_S11',
      rawVi: 'Kiểm tra chất lượng in kem hàn trên máy SPI tại vùng đánh dấu vàng U1, U2 đảm bảo không lệch hay thiếu thiếc (P.1.1).',
      rows: [{ pxy: 'P.1.1', labelId: 'SMT_PRINT_SPI', partName: 'kem hàn', posRef: 'YELLOW_MARK', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'SMT2_S12',
      rawVi: 'Nạp bản mạch vào máy gắn chip theo chiều mũi tên và xác nhận mẫu đầu tiên (P.2.1).',
      rows: [{ pxy: 'P.2.1', labelId: 'SMT_PICK_PLACE', partName: '', posRef: 'NONE', qty: 1, polarity: 'ARROW_DIR', customVi: '' }]
    },
    {
      boxId: 'SMT3_S13',
      rawVi: 'Tiến hành kiểm tra nhiệt độ lò Reflow theo profile chuẩn 245±5℃ trước khi cho mạch chạy qua lò.',
      rows: [{ pxy: '', labelId: 'SMT_REFLOW_PROFILE', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'SMT4_S14',
      rawVi: 'Quan sát màn hình máy AOI kiểm tra lại các vị trí báo lỗi tại U3, R15 (P.1.1) rồi chuyển mạch đạt sang máy tách bản cắt rãnh V-cut (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'SMT_AOI_XRAY', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'SMT_DEPANEL_ROUTER', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'SMT5_S15',
      rawVi: 'Dùng máy X-Ray kiểm tra bọt khí mối hàn chân BGA tại vùng đánh dấu đỏ U1 đảm bảo tỷ lệ rỗng < 25%.',
      rows: [{ pxy: '', labelId: 'SMT_AOI_XRAY', partName: 'BGA', posRef: 'RED_MARK', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'SMT5_S16',
      rawVi: 'Đặt bảng mạch đã qua Reflow vào khuôn cắt máy Router tách thành 4 bản đơn, thổi sạch bụi cạnh mạch (P.1.1, P.1.2).',
      rows: [{ pxy: 'P.1.1, P.1.2', labelId: 'SMT_DEPANEL_ROUTER', partName: '', posRef: 'NONE', qty: 4, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'SMT6_S17',
      rawVi: 'Chú ý không dùng tay trần chạm vào vùng pad vàng Gold Finger ở cạnh mạch, cầm đúng 2 mép bản mạch đặt lên băng tải.',
      rows: [{ pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: 'Cầm 2 mép mạch đặt lên băng tải, không chạm vùng Gold Finger' }]
    }
  ],
  HI: [
    {
      boxId: 'IN1_S10',
      rawVi: '1. Người thao tác cầm bản mạch đặt vào lòng khuôn hàn sóng theo chiều mũi tên khớp chốt định vị (P.1.1). Sau đó gạt khóa 2 chốt giữ tại ①② sát đáy khuôn (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'IN_PLACE_CARRIER', partName: '', posRef: 'NONE', qty: 1, polarity: 'ARROW_DIR', customVi: '' },
        { pxy: 'P.1.2', labelId: 'IN_LOCK_CLAMP', partName: '', posRef: 'QTY_POS', qty: 2, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'IN1_S11',
      rawVi: 'Dùng súng quét mã vạch quét tem trên PCB tại vị trí khoanh vàng lên hệ thống MES và kiểm tra không trầy xước.',
      rows: [{ pxy: '', labelId: 'IN_CHECK_SCAN', partName: '', posRef: 'YELLOW_MARK', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'IN1_S12',
      rawVi: 'Dán băng keo nhiệt che kín chân giắc CN2 để chống dính thiếc khi qua hàn sóng.',
      rows: [{ pxy: '', labelId: 'IN_MASK_SHIELD', partName: 'băng keo nhiệt', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'HI1_S13',
      rawVi: '2. Lấy 2 con tụ hóa (PN: 90402-000881A01) cắm vào vị trí EC1, EC2 chú ý vạch trắng quay về dấu cực âm (-) và ấn sát mặt PCB.',
      rows: [{ pxy: '', labelId: 'DIP_INSERT_POLAR', partName: 'tụ hóa', posRef: 'QTY_POS', qty: 2, polarity: 'WHITE_STRIPE', customVi: '' }]
    },
    {
      boxId: 'HI2_S14',
      rawVi: 'Lấy biến áp xung cắm vào vị trí T1 trên mạch PCB ấn sát không bị kênh nghiêng (P.1.1). Tiếp theo cắm 2 cầu chì vào F1, F2 (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'DIP_INSERT_STD', partName: 'biến áp xung', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'DIP_INSERT_STD', partName: 'cầu chì', posRef: 'QTY_POS', qty: 2, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'HI3_S15',
      rawVi: 'Cắm cụm tản nhiệt nhôm vào vị trí đánh dấu rồi ấn kịch ngàm giữ xuống sát mặt mạch (P.2.1, P.2.2).',
      rows: [{ pxy: 'P.2.1, P.2.2', labelId: 'DIP_HEATSINK_BUSBAR', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'WS1_S16',
      rawVi: 'Mở chốt khuôn tại ①② lấy PCBA đặt lên băng tải nguội và trả khuôn về ray hồi (P.1.1). Dùng kìm cắt chân thừa tại EC1~EC4 đạt 1.5±0.3mm (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'WS_UNLOAD_CARRIER', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'WS_TRIM_LEADS', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'HI4_S17',
      rawVi: 'Lưu ý không bẻ cong chân tụ C5 quá 30 độ, chỉ giữ nhẹ thân tụ thẳng đứng khi đặt vào khuôn.',
      rows: [{ pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: 'Giữ thân tụ thẳng đứng khi đặt khuôn, không bẻ chân quá mức' }]
    }
  ],
  TU: [
    {
      boxId: 'VI1_S10',
      rawVi: '1. Dùng đèn kính lúp kiểm tra toàn bộ mặt mối hàn mặt dưới theo thứ tự ①②③ đảm bảo không bắc cầu, thiếu thiếc hay hàn giả.',
      rows: [{ pxy: '', labelId: 'VI_CHECK_SOLDER', partName: '', posRef: 'SEQ_NUM', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'VI1_S11',
      rawVi: 'Quan sát kỹ mặt linh kiện tại vị trí đánh dấu vàng đảm bảo không thiếu kiện, không ngược cực vạch trắng về dấu (-) hay kênh cao.',
      rows: [{ pxy: '', labelId: 'VI_CHECK_COMP_SIDE', partName: '', posRef: 'YELLOW_MARK', qty: 1, polarity: 'WHITE_STRIPE', customVi: '' }]
    },
    {
      boxId: 'TU1_S12',
      rawVi: 'Dùng mỏ hàn nhiệt thiết lập 350±20℃ hàn bổ sung dây nguồn tại vị trí J1, J2 rồi vệ sinh sạch xỉ thiếc.',
      rows: [{ pxy: '', labelId: 'TU_SOLDER_REPAIR', partName: 'dây nguồn', posRef: 'QTY_POS', qty: 2, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'TU1_S13',
      rawVi: 'Dùng súng bắn keo tra keo RTV cố định thân tụ tại vùng khoanh vàng đều đủ lượng không lem sang chân giắc (P.1.1).',
      rows: [{ pxy: 'P.1.1', labelId: 'TU_DISPENSE_GLUE', partName: 'keo rtv', posRef: 'YELLOW_MARK', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'TU2_S14',
      rawVi: 'Hàn tay chân cầu chì F1 bằng mỏ hàn 360±20℃ (P.1.1) sau đó kiểm tra lại mặt mối hàn bóng đều không hàn giả (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'TU_SOLDER_REPAIR', partName: 'cầu chì', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'VI_CHECK_SOLDER', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'TU2_S15',
      rawVi: 'Bôi keo cố định vào chân biến áp T1 và cuộn lọc L2 tại 2 vị trí đánh dấu (P.2.1, P.2.2).',
      rows: [{ pxy: 'P.2.1, P.2.2', labelId: 'TU_DISPENSE_GLUE', partName: 'keo cố định', posRef: 'QTY_POS', qty: 2, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'TU3_S16',
      rawVi: 'Dùng nhíp gắp sạch các hạt bi thiếc còn sót quanh chân IC U4 trước khi chuyển sang trạm lắp ráp.',
      rows: [{ pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: 'Dùng nhíp loại bỏ hạt thiếc dư tại vị trí đánh dấu' }]
    },
    {
      boxId: 'TU3_S17',
      rawVi: 'Kiểm mặt hàn tại vị trí khoanh đỏ bóng đều, không bắc cầu.',
      rows: [{ pxy: '', labelId: 'VI_CHECK_SOLDER', partName: '', posRef: 'RED_MARK', qty: 1, polarity: 'NONE', customVi: '' }]
    }
  ],
  AS: [
    {
      boxId: 'AS1_S10',
      rawVi: '1. Người thao tác cắm dây cáp vào bản switch tại CN1 (P.1.1). Sau đó đặt bản switch vào nắp dưới rồi dùng tô vít điện bắt chặt 2 con vít M2 tại ①② lực 3.5±0.5 kgf·cm (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'ASM_CONNECT_CABLE', partName: 'dây cáp', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'ASM_FASTEN_SCREW', partName: '', posRef: 'QTY_POS', qty: 2, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'AS1_S11',
      rawVi: 'Cắm cáp FPC camera vào cổng J3 tại vị trí đánh dấu vàng kịch vạch chuẩn rồi ấn khóa chặt lẫy giữ.',
      rows: [{ pxy: '', labelId: 'ASM_LOCK_FPC_COAX', partName: 'cáp fpc', posRef: 'YELLOW_MARK', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'AS2_S12',
      rawVi: 'Cài gọn dây loa vào rãnh nhựa theo thứ tự đánh số đảm bảo không bị chồng chéo hay cấn dây khi đóng vỏ.',
      rows: [{ pxy: '', labelId: 'ASM_ROUTE_WIRE', partName: 'dây loa', posRef: 'SEQ_NUM', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'AS2_S13',
      rawVi: 'Dán miếng pad tản nhiệt (PN: 88201-002310A01) phủ đều lên vị trí đánh dấu không để bọt khí (P.1.1).',
      rows: [{ pxy: 'P.1.1', labelId: 'ASM_THERMAL_TIM', partName: 'pad tản nhiệt', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'AS3_S14',
      rawVi: 'Lắp gioăng chống nước cao su khít vào rãnh vỏ trước không xoắn hay hở mép (P.1.1), sau đó đóng khít vỏ trên vào hết ngàm, khe vỏ đều không kẹp dây (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'ASM_SEAL_GASKET', partName: 'gioăng chống nước', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'ASM_CLOSE_WELD_CASE', partName: 'vỏ trên', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'AS4_S15',
      rawVi: 'Kiểm đủ 4 vít và dùng bút chấm sơn dấu lực lên 4 đầu vít tại ①②③④.',
      rows: [{ pxy: '', labelId: 'ASM_TORQUE_MARK', partName: '', posRef: 'QTY_POS', qty: 4, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'AS4_S16',
      rawVi: 'Dán 4 đệm chân cao su ngay ngắn vào 4 ô khung mặt đáy ①②③④ miết phẳng (P.1.1), sau đó bóc màng bảo vệ ống kính (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'ASM_PASTE_LABEL', partName: 'đệm chân', posRef: 'QTY_POS', qty: 4, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'ASM_PEEL_FILM', partName: 'ống kính', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'AS5_S17',
      rawVi: 'Chú ý không dùng tô vít điện ở công đoạn này, chỉ vặn gá 2 vít bằng tay 2 vòng để định vị khung quạt.',
      rows: [{ pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 2, polarity: 'NONE', customVi: 'Vặn gá tay 2 vít định vị khung quạt, không dùng tô vít điện' }]
    }
  ],
  TEST: [
    {
      boxId: 'FT1_S10',
      rawVi: '1. Đặt sản phẩm vào Jig đo, cắm đầu đo và hạ cần ép chắc chắn (P.1.1). Quét mã chạy FCT, PASS chuyển tiếp, FAIL bỏ khay NG (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'TST_LOAD_FIXTURE', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'TST_RUN_JUDGE', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'FT2_S11',
      rawVi: 'Kết nối cáp lập trình vào cổng J1 nạp Firmware phiên bản V2.4 và xác nhận báo PASS trên màn hình.',
      rows: [{ pxy: '', labelId: 'TST_FLASH_FW', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'HP1_S12',
      rawVi: 'Kết nối đầu đo cao áp vào cực AC-IN và vỏ đất, chạy đo an toàn điện Hi-Pot 1500VAC / 3s xác nhận báo PASS.',
      rows: [{ pxy: '', labelId: 'TST_HIPOT_SAFETY', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'BI1_S13',
      rawVi: 'Cắm sản phẩm lên kệ Burn-in tầng ①②, cấp tải lão hóa 45℃ / 2h và quan sát đèn báo hoạt động ổn định.',
      rows: [{ pxy: '', labelId: 'TST_BURNIN_AGING', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'FT3_S14',
      rawVi: 'Bấm kiểm tra toàn bộ phím bấm, con lăn chuột và loa theo giao diện test trên màn hình đảm bảo 100% PASS.',
      rows: [{ pxy: '', labelId: 'TST_PERIPHERAL_AV_RF', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'FT4_S15',
      rawVi: 'Quét mã chạy ATE tự động (P.1.1, P.1.2): đạt PASS chuyển tiếp, lỗi FAIL bỏ vào khay đỏ NG.',
      rows: [{ pxy: 'P.1.1, P.1.2', labelId: 'TST_RUN_JUDGE', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'FT5_S16',
      rawVi: 'Kiểm tra chất lượng hình ảnh camera ban đêm (IR) và tín hiệu Wi-Fi trên bảng đo RF tại vị trí đánh dấu xác nhận đạt 100% PASS.',
      rows: [{ pxy: '', labelId: 'TST_PERIPHERAL_AV_RF', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'FT6_S17',
      rawVi: 'Chờ đèn LED chuyển từ nhấp nháy đỏ sang xanh đứng im rồi mới rút nguồn test.',
      rows: [{ pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: 'Chờ đèn LED chuyển xanh đứng im mới rút nguồn test' }]
    }
  ],
  PK: [
    {
      boxId: 'PK1_S10',
      rawVi: '1. Lau vệ sinh sạch bề mặt vỏ, kiểm tra ngoại quan không trầy xước và đối chiếu tem mã vạch vị trí đánh dấu rõ nét.',
      rows: [{ pxy: '', labelId: 'PK_FINAL_VERIFY', partName: '', posRef: 'MARKED', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'PK1_S11',
      rawVi: 'Cuộn gọn dây nguồn, cho sản phẩm vào túi ESD và đặt vào khay định hình đúng chiều mặt chữ quay ra ngoài (P.1.1).',
      rows: [{ pxy: 'P.1.1', labelId: 'PK_BAG_TRAY', partName: 'túi esd', posRef: 'NONE', qty: 1, polarity: 'LABEL_OUTWARD', customVi: '' }]
    },
    {
      boxId: 'PK2_S12',
      rawVi: 'Gấp dựng hộp màu và đặt 2 tấm xốp chống sốc vào 2 đầu hộp (P.1.1). Bỏ đủ sách HDSD, dây nguồn và giá treo tường vào hộp (P.1.2).',
      rows: [
        { pxy: 'P.1.1', labelId: 'PK_FOLD_BOX', partName: 'hộp màu', posRef: 'NONE', qty: 2, polarity: 'NONE', customVi: '' },
        { pxy: 'P.1.2', labelId: 'PK_KITTING_ACCESSORY', partName: 'sách hdsd, dây nguồn, giá treo tường', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'PK3_S13',
      rawVi: 'Đặt hộp thành phẩm lên cân điện tử kiểm tra trọng lượng đạt 650±15g để xác nhận không thiếu phụ kiện.',
      rows: [{ pxy: '', labelId: 'PK_WEIGH_CHECK', partName: 'hộp màu', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'PK4_S14',
      rawVi: 'Đếm đủ 20 hộp xếp vào thùng carton, dán kín băng keo chữ H, dán tem thùng tại vị trí đánh dấu vàng và quét mã MES.',
      rows: [{ pxy: '', labelId: 'PK_SEAL_CARTON', partName: 'thùng carton', posRef: 'YELLOW_MARK', qty: 20, polarity: 'NONE', customVi: '' }]
    },
    {
      boxId: 'PK4_S15',
      rawVi: 'Đặt sản phẩm vào khay định hình (P.1.1, P.1.2) theo chiều mũi tên chỉ định.',
      rows: [{ pxy: 'P.1.1, P.1.2', labelId: 'PK_BAG_TRAY', partName: 'khay định hình', posRef: 'NONE', qty: 1, polarity: 'ARROW_DIR', customVi: '' }]
    },
    {
      boxId: 'PK5_S16',
      rawVi: 'Cân thùng carton xuất hàng đạt chuẩn 12.5±0.3kg trên cân điện tử (P.2.1), sau đó dán kín thùng và quét mã MES (P.2.2).',
      rows: [
        { pxy: 'P.2.1', labelId: 'PK_WEIGH_CHECK', partName: 'thùng carton', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' },
        { pxy: 'P.2.2', labelId: 'PK_SEAL_CARTON', partName: 'thùng carton', posRef: 'NONE', qty: 1, polarity: 'NONE', customVi: '' }
      ]
    },
    {
      boxId: 'PK6_S17',
      rawVi: 'Xếp tối đa 4 lớp thùng lên pallet gỗ, quấn 3 vòng màng co chắc chắn và dán phiếu kiểm pallet ở 2 mặt.',
      rows: [{ pxy: '', labelId: 'CUSTOM', partName: '', posRef: 'NONE', qty: 4, polarity: 'NONE', customVi: 'Xếp tối đa 4 lớp thùng lên pallet, quấn 3 vòng màng co và dán phiếu 2 mặt' }]
    }
  ]
});

/**
 * 20-Case Golden Benchmark spanning all 6 Specialist Tracks:
 * Verifies BOTH required visual/quantity/polarity tokens (`expectTokens`)
 * AND forbidden BOM PN / equipment spec / PCB coordinate exclusion (`forbiddenTokens`).
 */
export const GOLDEN_BENCHMARK_20_CASES = [
  { id: 'BM01', track: 'SMT', sheet: 'SMT1', rawVi: '1. Người thao tác quét mã cuộn linh kiện (PN: 90402-001122A01) và nạp vào khay feeder F08 đúng vị trí.', expectLabel: 'SMT_LOAD_FEEDER', expectTokens: [], forbiddenTokens: ['90402-001122A01', 'F08'] },
  { id: 'BM02', track: 'SMT', sheet: 'SMT2', rawVi: 'Kiểm tra kem hàn qua máy SPI tại vùng đánh dấu vàng U1, U5 đảm bảo không thiếu hay lệch thiếc.', expectLabel: 'SMT_PRINT_SPI', expectTokens: ['vàng'], forbiddenTokens: ['U1', 'U5'] },
  { id: 'BM03', track: 'SMT', sheet: 'SMT3', rawVi: 'Đặt bảng mạch đã qua lò Reflow vào máy tách bản cắt rãnh V-cut thành 4 bản đơn.', expectLabel: 'SMT_DEPANEL_ROUTER', expectTokens: ['4'], forbiddenTokens: [] },
  { id: 'BM04', track: 'HI', sheet: 'IN1', rawVi: '1. Cầm bản mạch đặt vào lòng khuôn hàn sóng theo chiều mũi tên (P.1.1). Sau đó gạt khóa 2 chốt giữ tại ①② (P.1.2).', expectLabel: 'IN_PLACE_CARRIER+IN_LOCK_CLAMP', expectTokens: ['P.1.1', 'P.1.2', '2'], forbiddenTokens: ['①②'] },
  { id: 'BM05', track: 'HI', sheet: 'HI1', rawVi: 'Lấy 2 tụ hóa (PN: 97402-000881A01) cắm vào EC1, EC2 chú ý vạch trắng về dấu cực âm (-) ấn sát mặt PCB.', expectLabel: 'DIP_INSERT_POLAR', expectTokens: ['2', '(-)'], forbiddenTokens: ['97402-000881A01', 'EC1', 'EC2'] },
  { id: 'BM06', track: 'HI', sheet: 'HI2', rawVi: 'Cắm biến áp xung vào vị trí T1 và cuộn lọc vào L1 ấn sát mặt mạch không kênh nghiêng.', expectLabel: 'DIP_INSERT_STD', expectTokens: [], forbiddenTokens: ['T1', 'L1'] },
  { id: 'BM07', track: 'HI', sheet: 'WS1', rawVi: 'Mở chốt khuôn tại ①② lấy PCBA ra băng tải nguội và trả khuôn về ray hồi.', expectLabel: 'WS_UNLOAD_CARRIER', expectTokens: [], forbiddenTokens: ['①②'] },
  { id: 'BM08', track: 'TU', sheet: 'VI1', rawVi: 'Kiểm tra mặt mối hàn mặt dưới theo thứ tự ①②③ đảm bảo bóng đều, không bắc cầu hay thiếu thiếc.', expectLabel: 'VI_CHECK_SOLDER', expectTokens: ['thứ tự'], forbiddenTokens: ['①②③'] },
  { id: 'BM09', track: 'TU', sheet: 'TU1', rawVi: 'Dùng mỏ hàn nhiệt 350±20℃ bổ hàn dây nguồn tại J1, J2 rồi vệ sinh sạch xỉ thiếc.', expectLabel: 'TU_SOLDER_REPAIR', expectTokens: [], forbiddenTokens: ['350±20℃', 'J1', 'J2'] },
  { id: 'BM10', track: 'TU', sheet: 'TU2', rawVi: 'Dùng súng bắn keo tra keo RTV vào thân tụ EC1, EC2 đều đủ lượng, không lem sang chân giắc.', expectLabel: 'TU_DISPENSE_GLUE', expectTokens: [], forbiddenTokens: ['EC1', 'EC2'] },
  { id: 'BM11', track: 'AS', sheet: 'AS1', rawVi: 'Cắm dây cáp vào bản switch tại CN1 (P.1.1). Lắp bản vào nắp dưới rồi dùng tô vít điện bắt chặt 2 vít M2 tại ①② lực 3.5±0.5 kgf·cm (P.1.2).', expectLabel: 'ASM_CONNECT_CABLE+ASM_FASTEN_SCREW', expectTokens: ['P.1.1', 'P.1.2', '2'], forbiddenTokens: ['CN1', '①②', '3.5±0.5 kgf·cm'] },
  { id: 'BM12', track: 'AS', sheet: 'AS2', rawVi: 'Cắm cáp FPC camera vào cổng J3 kịch vạch chuẩn và ấn khóa chặt lẫy.', expectLabel: 'ASM_LOCK_FPC_COAX', expectTokens: [], forbiddenTokens: ['J3'] },
  { id: 'BM13', track: 'AS', sheet: 'AS3', rawVi: 'Dán miếng pad tản nhiệt (PN: 88201-002310A01) phủ đều bề mặt U1, U2 không để bọt khí.', expectLabel: 'ASM_THERMAL_TIM', expectTokens: [], forbiddenTokens: ['88201-002310A01', 'U1', 'U2'] },
  { id: 'BM14', track: 'AS', sheet: 'AS4', rawVi: 'Kiểm đủ 4 vít và chấm sơn dấu lực lên 4 đầu vít tại ①②③④.', expectLabel: 'ASM_TORQUE_MARK', expectTokens: ['4'], forbiddenTokens: ['①②③④'] },
  { id: 'BM15', track: 'AS', sheet: 'AS5', rawVi: 'Chú ý không dùng tô vít điện bước này, chỉ vặn gá bằng tay 2 vít giữ khung quạt.', expectLabel: 'CUSTOM', expectTokens: ['2', 'không dùng'], forbiddenTokens: [] },
  { id: 'BM16', track: 'TEST', sheet: 'FT1', rawVi: 'Đặt sản phẩm vào Jig đo, hạ cần ép tại ① (P.1.1). Quét mã chạy FCT: PASS chuyển tiếp, FAIL bỏ khay NG (P.1.2).', expectLabel: 'TST_LOAD_FIXTURE+TST_RUN_JUDGE', expectTokens: ['P.1.1', 'P.1.2', 'PASS', 'FAIL'], forbiddenTokens: ['①'] },
  { id: 'BM17', track: 'TEST', sheet: 'HP1', rawVi: 'Kết nối đầu đo cao áp vào AC-IN chạy kiểm an toàn điện Hi-Pot 1500VAC / 3s xác nhận báo PASS.', expectLabel: 'TST_HIPOT_SAFETY', expectTokens: ['PASS'], forbiddenTokens: ['AC-IN', '1500VAC'] },
  { id: 'BM18', track: 'TEST', sheet: 'FW1', rawVi: 'Cắm cáp vào cổng J2 nạp Firmware V3.1 xác nhận hoàn tất báo PASS.', expectLabel: 'TST_FLASH_FW', expectTokens: ['PASS'], forbiddenTokens: ['J2', 'V3.1'] },
  { id: 'BM19', track: 'PK', sheet: 'PK1', rawVi: 'Đặt hộp màu lên cân điện tử kiểm tra trọng lượng đạt 650±15g đảm bảo đủ phụ kiện.', expectLabel: 'PK_WEIGH_CHECK', expectTokens: [], forbiddenTokens: ['650±15g'] },
  { id: 'BM20', track: 'PK', sheet: 'PK2', rawVi: 'Kiểm đủ 20 hộp, dán kín thùng carton, dán tem thùng tại vị trí đánh dấu vàng và quét mã MES.', expectLabel: 'PK_SEAL_CARTON', expectTokens: ['20', 'vàng', 'MES'], forbiddenTokens: [] }
];
