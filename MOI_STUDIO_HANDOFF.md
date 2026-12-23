# Tài Liệu Bàn Giao Kiến Trúc `MOIStudio` & Đặc Tả Kết Nối `ModelLayout` (3D)

> **Mục đích**: Cung cấp đầy đủ ngữ cảnh kỹ thuật, cấu trúc dữ liệu, quy tắc bất biến và đặc tả tích hợp 2 chiều giữa **`MOIStudio`** và **`ModelLayout` (`FactoryCAD Studio`)** để chuyển sang phiên làm việc mới triển khai trực tiếp mà không mất ngữ cảnh.
> **Thời điểm chốt trạng thái**: `2026-12-19`

---

## 1. Bản Đồ 2 Kho Mã Nguồn & Trạng Thái Hiện Tại

| Hệ thống | Đường dẫn cục bộ | Git / Trạng thái hiện tại | Công nghệ |
| :--- | :--- | :--- | :--- |
| **`MOIStudio`** | `C:\Users\dell\.gemini\antigravity\scratch\moi-studio` | Remote: `https://github.com/VNPhong1912/MOIStudio` (`main` @ `06d2b5f`). Hiện có **5 tệp đang chỉnh cục bộ chưa push** (nâng cấp Line Balance Pro `Times New Roman 11pt`, bỏ `Step`/`P.X.Y` trong LB, nút hiển thị trực tiếp tỷ lệ `LOB%`). | HTML/CSS/Vanilla ES Modules thuần, 0 dependency, 100% offline, IndexedDB + `localStorage`, xuất OpenXML `.xlsx` trực tiếp trên trình duyệt. |
| **`ModelLayout` (`FactoryCAD Studio`)** | `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad` | Branch hiện tại @ `cc2a975` (*Wave 37b*). Thư mục backup bất khả xâm phạm: `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad-backup-20261217`. | Three.js r170, WebGL 60 FPS, Discrete-Event Simulation, A* Vehicle/Crowd Flow, 103 GLB Contract Assets, hệ quản trị 5-Agent + Pre-Flight Hook (`AGENTS.md`). |

### Trạng thái 5 tệp cục bộ mới nhất của `MOIStudio` (chưa commit/push)
- `index.html`, `css/studio.css`, `js/ui/app.js`: Thay chữ `LB` trên nút xuất Line Balance bằng tỷ lệ **`LOB%`** trực tiếp theo thời gian thực (`#lbRateBadgeText`, đổi màu Xanh `≥85%` / Vàng `70–84.9%` / Đỏ `<70%`), không mở popup LB Studio.
- `js/export/lineBalanceExporter.js`: Nâng cấp file xuất Line Balance `.xlsx` sang chuẩn **`Times New Roman 11pt`** toàn cục, bỏ hoàn toàn cột `Step` và mã ảnh `P.X.Y` trong file Line Balance, dùng 2 Sheet (`LineBalance` 13 cột + Biểu đồ kết hợp phân màu `Bottleneck/Over-Takt/OK` + `DataBar` cho `Load %` + tổng hợp nhóm `Process` + năng lực ca `8h/10h/11h`, và `Time_Study` bấm giờ `T1–T5` + định mức Tool/Jig theo `OP`).
- `tests/verify_core_logic.mjs`: Toàn bộ **16/16 bộ kiểm thử** đã vượt qua 100%.

---

## 2. Kiến Trúc Chi Tiết & Danh Mục Module `MOIStudio`

### 2.1. Cây tệp nguồn
```text
moi-studio/
├── index.html                        # Giao diện chính 5 vùng (Top Flow, Left Pool, Center B4 Sheet, Right Tools/Clipboard, Bottom Pill Bar)
├── library.html                      # Cửa sổ pop-out chỉnh sửa Thư viện 3 ngôn ngữ (VI / ZH / EN)
├── css/studio.css                    # Giao diện kính mờ Day/Night + định dạng trang in B4
├── js/
│   ├── core/
│   │   ├── schema.js                 # Mô hình Project/Station/Step/SubMedia, re-index STEP/P.X.Y, Crop/Rotate, resolveSheetTemplateMetrics
│   │   ├── labelRegistry.js          # 32+ Label chuẩn theo lưu trình (PTH/DIP/ASSY/TEST/PACK), cực tính, đa ngôn ngữ kiểu Meanee
│   │   ├── clauseCompiler.js         # Trình biên dịch câu song/tam ngữ sạch (không 1.2.3, không ※, không mã liệu trong TextBox)
│   │   ├── bomAggregator.js          # Gom Tool/Equipment và BOM 2 cột gắn đáy bảng (Rows 49..54)
│   │   ├── layoutSolver.js           # Giải bố cục tuần tự 1..5 (1 hàng) & 6..10 (2 hàng trái->phải), đo ngắt dòng chống khuất chữ
│   │   └── lineBalance.js            # Tính C.T., UPH, UPPH, Bottleneck, HC-Weighted LOB%, năng lực ca 8h/10h/11h, chuyển Step giữa trạm
│   ├── export/
│   │   ├── imageBaker.js             # Nướng ảnh PNG đẳng hướng 1:1 kèm nhãn góc (STEP X, P.X.Y, OK, NG), khung khoanh, kính lúp, pin số
│   │   ├── zipReader.js              # Trình đọc ZIP thuần JS (EOCD + Central Directory + DEFLATE-raw) chạy 100% offline
│   │   ├── xlsxTemplateParser.js     # Bóc tách khung Excel mẫu (.xlsx) công ty (cột A..S không đều, dòng 1..56, Font 0 MDW, PageSetup, PrintArea)
│   │   ├── xlsxExporter.js           # Xuất MOI .xlsx khổ B4 (hoặc sao chép 1:1 khung công ty đã nạp) kèm Floating TextBox thật
│   │   └── lineBalanceExporter.js    # Xuất báo cáo Line Balance .xlsx độc lập (2 Sheet, Times New Roman 11pt, 101+ công thức sống, Combo Chart gốc)
│   ├── storage/
│   │   └── idbStore.js               # Lưu trữ IndexedDB dự án + thư viện toàn cục + dữ liệu Demo
│   └── ui/
│       ├── app.js                    # Bộ điều khiển trung tâm (Undo/Redo 35 bước, Drag/Drop, Context Menu chuột phải, Live LOB%, Import .xlsx)
│       ├── annotatorCanvas.js        # Vẽ/chỉnh sửa vùng khoanh, số thứ tự, kính lúp, crop trực tiếp trên ảnh
│       └── libraryWindow.js          # Đồng bộ 2 chiều cửa sổ thư viện qua BroadcastChannel
└── tests/
    ├── verify_core_logic.mjs         # 16 bộ test hồi quy lõi + OpenXML
    └── verify_xlsx_package.mjs       # Kiểm thử tạo gói .xlsx thực tế
```

### 2.2. Các hàm xuất khẩu (Exports) trọng tâm phục vụ tích hợp
- `js/core/lineBalance.js`:
  - `computeStationMetrics(station, project)` ➔ `{ stationId, stationCode, family, hc, stepCount, subImageCount, stepMetrics, ctCalculatedSec, effectiveCtSec, isManualCt, ctPerHcSec, stationUph }`
  - `computeLineBalance(project, options)` ➔ `{ taktTimeSec, targetUph, lineEfficiency, stationCount, totalHc, totalWorkContentSec, totalLossTimeSec, theoreticalMinHc, bottleneckCtSec, bottleneckStationId, bottleneckStationCode, lineUph, effectiveLineUph, upph, lobPercent, balanceLossPercent, shiftOutputs, stations }`
  - `moveStepAcrossStations(project, fromStationId, stepId, toStationId, targetIndex)`
- `js/core/bomAggregator.js`:
  - `aggregateStationBomAndTools(station)` ➔ `{ tools, bom, bomPairedRows, hasTools, hasBom, toolSectionRows, bomSectionRows, totalTableRows }`
- `js/core/schema.js`:
  - `createProject`, `createStation`, `reindexProject`, `resolveSheetTemplateMetrics`
- `js/export/xlsxExporter.js`:
  - `buildZipBlob(entries)`, `exportProjectToXlsx(project)`
- `js/export/lineBalanceExporter.js`:
  - `buildLineBalanceWorkbookEntries(project, options)`, `exportLineBalanceToXlsx(project, options)`

---

## 3. Cấu Trúc Dữ Liệu Thực Tế Của `MOIStudio`

```json
{
  "projectId": "proj_...",
  "meta": {
    "modelName": "SB3892",
    "fgPn": "90402-000080A093",
    "docNoPrefix": "IED-31308QMS",
    "version": "1",
    "taktTimeSec": 18.0,
    "langOrder": ["vi", "en", "zh"],
    "excelTemplate": null,
    "brandText": "LITEON®",
    "updatedDate": "2026/12/19"
  },
  "stations": [
    {
      "stationId": "st_...",
      "stationCode": "IN1",
      "family": "INPUT",
      "stationTitle": { "vi": "Đầu chuyền & Gá khuôn", "zh": "投入及装治具", "en": "Line Input" },
      "hc": 1,
      "ctManualSec": null,
      "historyDate": "2026/12/19",
      "historyNote": "",
      "steps": [
        {
          "stepId": "stp_...",
          "stepNo": 1,
          "ctManualSec": null,
          "subItems": [
            {
              "subId": "sub_...",
              "role": "PRIMARY_ACTION",
              "actionLabelId": "IN_PLACE_JIG_LOCK",
              "topLeftBadge": "STEP 1",
              "topRightBadge": "P.1.1",
              "badge": "P.1.1",
              "params": {
                "location": "CN1",
                "qtyNumeric": 2,
                "polarity": "",
                "partCode": "90402-000080A093",
                "partName": "Switch PCBA",
                "toolName": "Khuôn hàn sóng",
                "toolSpec": "JIG-SB3892"
              }
            }
          ]
        }
      ]
    }
  ]
}
```

### Danh sách `station.family` chuẩn hóa trong `MOIStudio`
- `INPUT` (Đầu chuyền / Gá khuôn Carrier Jig)
- `HI_DIP` (Cắm linh kiện PTH / DIP)
- `WAVE` (Hàn sóng / Tháo khuôn / Làm mát)
- `VI_TU` (Kiểm ngoại quan VI / Hàn sửa Touch-up)
- `ASSEMBLY` (Lắp ráp cơ khí / Bắt vít / Dán tem / Đi dây)
- `TEST` (Kiểm thử chức năng / ATE / Hi-Pot / Laser)
- `PACKING` (Đóng gói / Dán tem thùng / Quét mã / Xếp Pallet)

---

## 4. Các Quy Tắc Bất Biến Của `MOIStudio` (Không Được Làm Hỏng)

### 4.1. Bất biến phía MOI (Tờ hướng dẫn khổ B4 `A1:S55`)
1. **Nội dung sạch**: Không tiền tố đánh số `"1. 2. 3."`, không dòng chú ý đỏ `※`, không in mã liệu `partCode` bên trong Floating TextBox thao tác (`partCode` chỉ tổng hợp ở bảng BOM đáy trang).
2. **Ảnh đẳng hướng `1:1`**: Không bóp méo ảnh vuông thành chữ nhật (`computeIsotropicSlotBakeSize` khớp tỷ lệ vật lý trên trang Excel, hỗ trợ cả cột `A..S` không đều của khung mẫu công ty).
3. **Bất biến kích thước ảnh khi gộp/tách Step**: Nhóm Step chỉ gộp/kéo giãn TextBox bên dưới (`P.X.1`, `P.X.2`...), giữ nguyên 100% kích thước ô ảnh; hỗ trợ xóa TextBox (`EMPTY_ACTION_LABEL_ID = 'EMPTY_TEXT'`).
4. **Bố cục tuần tự `1..10` ô/trang**: `1..5` ô xếp 1 hàng ngang tối đa kích thước ảnh; từ ô thứ `6..10` xếp 2 hàng từ trái sang phải; ô `OK/NG` là ô ảnh thuần (gom tối đa 4 ảnh nhỏ vào 1 ô), khi kéo gộp với nhóm chính thì TextBox nhóm chính kéo đè bên dưới.
5. **Nạp khung `.xlsx` công ty offline**: Không thêm lại nút Máy in / khung nhập `mm` thủ công; giữ tính năng kéo-thả file `.xlsx` mẫu chạy cục bộ 100% trong trình duyệt.
6. **Thanh ảnh kéo-thả đáy dưới**: Chỉ hiển thị gọn `Step 1`, `P.1.1`, `P.1.2`, `OK`, `NG` (không nối tên label dài).

### 4.2. Bất biến phía Line Balance
1. **Font chuẩn tuyệt đối**: `Times New Roman 11pt` toàn bộ bảng tính & biểu đồ.
2. **Không đưa `Step` và `P.X.Y` vào file Line Balance**: File Line Balance giữ cấu trúc gọn theo trạm (`LineBalance` 13 cột + `Time_Study` bấm giờ `T1–T5` + định mức Tool/Jig theo `OP`), vẫn giữ nguyên `STEP` / `P.X.Y` bên MOI.
3. **Công thức chuẩn HC-Weighted**: $\text{LOB\%} = \frac{\sum \text{Total Std. C.T.}}{\text{Total Direct OP} \times \text{Bottleneck C.T.}}$, liên kết sống 100% giữa `LineBalance` ⇄ `Time_Study`, biểu đồ kết hợp phân màu cột `Bottleneck` (Đỏ) / `Over-Takt` (Cam) / `Balanced` (Xanh dương) + đường `Target Takt` & `Bottleneck`.
4. **Nút trên thanh công cụ Web**: Hiển thị trực tiếp tỷ lệ `LOB%` (không mở modal LB Studio), bấm để xuất `.xlsx`.

---

## 5. Đặc Tả Kỹ Thuật Kết Nối & Đồng Bộ `MOIStudio` ⇄ `ModelLayout` (3D)

### 5.1. Giao thức gói cầu nối siêu nhẹ `moi_line_bridge_v1`
Tách hoàn toàn ảnh gốc (base64 hàng chục MB) khỏi gói cầu nối để đảm bảo ngân sách **VRAM `<= 300 MB`** của `ModelLayout`. Mỗi gói cầu nối chỉ nặng `~5–15 KB`:

```json
{
  "schema": "moi_line_bridge_v1",
  "direction": "MOI_TO_LAYOUT",
  "exportedAt": "2026-12-19T20:40:00Z",
  "lineMeta": {
    "lineCode": "SB3892",
    "fgPn": "90402-000080A093",
    "docNoPrefix": "IED-31308QMS",
    "version": "1",
    "taktTimeSec": 18.0,
    "targetUph": 200,
    "lineUph": 180,
    "upph": 30.0,
    "bottleneckCtSec": 20.0,
    "bottleneckStationCode": "DIP1",
    "lobPercent": 88.5,
    "totalHc": 6
  },
  "stations": [
    {
      "orderIndex": 1,
      "stationCode": "IN1",
      "normalizedKey": "IN1",
      "family": "INPUT",
      "title": { "vi": "Đầu chuyền & Gá khuôn", "zh": "投入及装治具", "en": "Line Input" },
      "hc": 1,
      "effectiveCtSec": 14.5,
      "ctPerHcSec": 14.5,
      "stationUph": 248,
      "usesCarrierJig": true,
      "releasesCarrierJig": false,
      "hasBomParts": true,
      "bomCount": 2,
      "tools": [{ "toolName": "Khuôn hàn sóng", "toolSpec": "JIG-SB3892" }],
      "stepsSummary": [
        { "stepNo": 1, "ctSec": 6.5, "vi": "Đặt bản mạch vào khuôn và khóa chốt định vị.", "zh": "将PCB放入治具并锁紧定位销。" }
      ]
    }
  ]
}
```

### 5.2. Hai kênh đồng bộ 100% không cần Backend Server (chạy tốt trên Local & GitHub Pages)
1. **Tệp ngoại tuyến `.moilink.json`**:
   - Bên `MOIStudio`: Nút xuất gói cầu nối `.moilink.json` (và nhập gói phản hồi `.moilink.json` từ 3D về).
   - Bên `ModelLayout`: Menu Dự án (`#projectMenuPop`) thêm mục **Nạp MOI Line (`.moilink.json`)** + hỗ trợ **kéo thả trực tiếp `.moilink.json`** vào vùng `#fileDropOverlay` trên viewport 3D + nút **Xuất phản hồi về MOI (`.moilink.json`)**.
2. **Đồng bộ thời gian thực 2 tab cùng trình duyệt (`BroadcastChannel('factory_moi_bridge_v1')`)**:
   - Khi mở song song `MOIStudio` và `ModelLayout` trên cùng origin (ví dụ `localhost` hoặc cùng tài khoản GitHub Pages), thao tác **Đẩy sang ModelLayout** truyền gói `moi_line_bridge_v1` trong `< 10ms` không cần lưu tệp trung gian; ngược lại `ModelLayout` phát sự kiện `LAYOUT_TO_MOI` để đồng bộ ngược `HC` và `C.T.` sau mô phỏng 3D.

### 5.3. Hai chế độ xử lý khi `ModelLayout` nhận gói `moi_line_bridge_v1`

#### Chế độ A: Đồng bộ vào dây chuyền 3D sẵn có (`Sync Existing Line`)
Khớp vào dữ liệu hiện hữu trong [state.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/js/core/state.js), [schema.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/js/core/schema.js), [assetContract.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/js/core/assetContract.js):
1. **Đồng bộ `Target UPH` của vạch sàn 5S (`floorMarkings[]`)**: Tìm `yellow_zone` / `yellow_esd` có `parseLineZoneTag(fm.label).lineKey === normalizeLabelKey(lineMeta.lineCode)` ➔ cập nhật `fm.targetUph = lineMeta.targetUph` (gọi sẵn `applyLineTargetUphToParts`).
2. **Đồng bộ thông số từng trạm (`parts[]`)**: Khớp không phân biệt hoa/thường theo `normalizeLabelKey(part.stationCode)` (với `OPR_`) hoặc `normalizeLabelKey(part.testCode)` (với máy `TEST`):
   - Giữ nguyên tọa độ `x, y, z (mm)` và góc `rotDeg` trên mặt bằng.
   - Ghi `part.cycleTimeSec = station.effectiveCtSec` (hoặc `part.inputCycleSec = station.ctPerHcSec` với `opRole === 'input'`, `part.testTimeSec = station.ctPerHcSec` với máy test) và bật `part.manualCycleTime = true`.
   - Đồng bộ `part.useJig = station.usesCarrierJig`, `part.releaseJig = station.releasesCarrierJig`.
   - Gắn trường metadata nhẹ `part.moiRef = { lineCode, stationCode, title, tools, bomCount, stepsSummary }` để hiển thị tóm tắt thao tác/dụng cụ ngay trên bảng thuộc tính (thuần DOM HTML, **tuyệt đối không tạo `CanvasTexture`** trong vòng lặp render 3D).
3. **Đối soát nhân lực (`HC Reconciler`)**: So sánh `station.hc` với số lượng `OPR_` thực tế mang cùng `stationCode` trong 3D; báo rõ trạm thiếu/thừa OP (cho phép sinh thêm OP song song hoặc giữ nguyên).
4. **Cập nhật đồ thị lưu trình (`factory.lineRoutings`)**: Đồng bộ thứ tự công đoạn `stations[0..N]` qua [flowchartEditor.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/js/ui/flowchartEditor.js) / `buildLineRoutingsFromOperators`.

#### Chế độ B: Tự dựng mới dây chuyền 3D từ gói MOI (`Smart 3D Line Generator — đơn vị mm`)
Áp dụng nghiêm **Law A (`mm` trong state/schema vs `m` trong Three.js)** của `web-factory-cad`:
1. **Tính chiều dài chuyền & vạch sàn 5S (`floorMarkings`)**:
   - Pitch dọc băng tải mỗi trạm: `1400 mm` (1 OP hoặc 2 OP đối diện 2 bên băng tải), `2600 mm` (nếu `hc >= 3`), `3000 mm` (nếu `family === 'WAVE'`).
   - Tạo khung `markingType: 'yellow_esd'`, `label: lineMeta.lineCode`, `targetUph: lineMeta.targetUph`, `levelId: store.activeLevelId`.
2. **Lắp chuỗi băng tải trung tâm (`CNV_`)**: Ghép các đốt băng tải nối liền đầu–cuối dọc tâm chuyền, đặt `pitchCm: 35`, `speedM_s` tương thích `taktTimeSec`.
3. **Đặt thiết bị & công nhân (`OPR_` / `STN_` / `STR_`) theo `station.family`**:
   - `INPUT`: Đặt bàn đầu chuyền + `OPR_` (`opRole: 'input'`, `stationCode`, `inputCycleSec`, `useJig`).
   - `HI_DIP` / `VI_TU` / `ASSEMBLY`: Đặt `hc` công nhân `OPR_` (`opRole: 'station'`, `stationCode`, `cycleTimeSec`, `manualCycleTime: true`) đối xứng 2 bên băng tải + kệ vật tư `STR_` phía sau nếu `hasBomParts === true`.
   - `WAVE`: Đặt cụm máy hàn sóng / làm mát + vị trí `releaseJig: true`.
   - `TEST`: Đặt trạm kiểm thử (`testCode: stationCode`, `testTimeSec`) gắn nhánh `PASS / FAIL`.
   - `PACKING`: Đặt bàn đóng gói + vị trí Carton / Pallet cuối chuyền (`opRole: 'packing'`).
4. **Tự sinh `lineRoutings` + Camera Bookmark** để chuyển sang tab `Simulate` chạy mô phỏng 60 FPS ngay lập tức.

#### Phản hồi ngược từ 3D về `MOIStudio` (`LAYOUT_TO_MOI`)
- Đóng gói số liệu sau khi chạy mô phỏng 3D (`stationCode`, `actualHc`, `simulatedCtSec`, `bottleneckFlag`, `actualLineUph`) gửi ngược qua `.moilink.json` hoặc `BroadcastChannel`.
- Bên `MOIStudio` cho phép xác nhận áp dụng lại `hc` và `ctManualSec` cho các trạm khớp mã ➔ tự tính lại `UPH`, `LOB%` trên nút góc phải và trên Header các tờ MOI B4.

---

## 6. Quy Chuẩn Quản Trị Bắt Buộc Khi Triển Khai Trên `web-factory-cad`

Khi thực thi phần phía **`ModelLayout` (`C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad`)**, phiên làm việc mới **BẮT BUỘC** tuân thủ đầy đủ bộ quy tắc trong `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad\AGENTS.md`:

1. **Đọc `AGENTS.md` trước tiên** và thực hiện **Pre-Flight Data Handshake (`--preflight`)** trước mọi `edit_file` / `write_file` trong `web-factory-cad` (bị chặn vật lý bởi `PreToolUse` hook nếu thiếu biên nhận `.git/agent_preflight_receipt.json`):
   ```powershell
   cd "C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad"
   python tools/verify_agent_gate.py --preflight --role <role> --targets "<files>" --reads "AGENTS.md,<deps>" --symbols "<file:symbol>" --contracts "<1,4,5>"
   ```
2. **Phân bổ đúng Ma trận sở hữu 5-Agent (không chồng chéo tệp)**:
   - `io-pathfinding-specialist`: `js/io/projectStore.js` (thêm trình đọc/kiểm định `parseAndValidateMoiBridgeJson`), `js/core/schema.js` (nếu cần trường lưu `moiBridge`), `js/ui/flowchartEditor.js` (đồng bộ đồ thị lưu trình theo thứ tự trạm MOI).
   - `cinema-i18n-specialist`: `js/core/i18n.js` (bổ sung đầy đủ khóa `vi / zh / en` tỷ lệ `1:1:1`, tuyệt đối không đại từ nhân xưng tiếng Việt).
   - `manager`: Tích hợp trung tâm tại `js/core/state.js`, `js/game/opPlacement.js`, `js/app.js`, `index.html`, `css/studio.css` (và module mới `js/export/modelLayoutBridge.js` bên `moi-studio`).
   - `contract-auditor` (chỉ đọc) & `qa-webgl-verifier`: Kiểm toán độc lập toàn bộ hợp đồng & chạy cổng kiểm định.
3. **6 Lằn Ranh Đỏ (Red Lines)**:
   - **Không sử dụng đại từ nhân xưng tiếng Việt** (`ông`, `bà`, `tôi`, `tui`, `mình`, `bạn`, `chúng ta`, `chúng tôi`, `ta`, `anh`, `chị`) trong UI, tài liệu, log, i18n hoặc câu trả lời.
   - Không thêm bảng cảnh báo an toàn/công thái học, nút `Next` mô phỏng, `#levelContextPill`, `#levelModeStrip`, `#floorStackCallout`, `ion_fan_small`, hay chỗ gác chân băng tải.
   - Không bật `preserveDrawingBuffer: true` trên renderer chính (`scene3d.js`).
   - Không đụng `../web-factory-cad-backup-20261217`, không sửa tay `github-web/*` hoặc `js/lib/*`, không chạy `git push` khi chưa có yêu cầu trực tiếp.
   - Tuân thủ **Law A (`mm` vs `m`)** và **Law B (`.clone()` bắt buộc đặt `userData._sharedCached = false` trên bản sao từng thực thể)**.
4. **Cổng kiểm định bắt buộc sau khi hoàn tất mã nguồn**:
   ```powershell
   # Phía MOIStudio
   cd "C:\Users\dell\.gemini\antigravity\scratch\moi-studio"
   node tests/verify_core_logic.mjs

   # Phía ModelLayout (web-factory-cad)
   cd "C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad"
   python tools/verify_agent_gate.py --role manager --strict-clones
   node "$HOME/.gemini/antigravity/brain/f80dedf2-9d55-450f-85d7-964646eb4b2a/scratch/verify_motion_logic.mjs"
   python tools/validate_asset.py --all
   ```

---

## 7. Gợi Ý Lệnh Khởi Động Cho Phiên Làm Việc Mới

Khi mở phiên trò chuyện mới (nên đặt workspace tại `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad`), có thể dán trực tiếp yêu cầu sau:

> Đọc kỹ tài liệu bàn giao tại `C:\Users\dell\.gemini\antigravity\scratch\moi-studio\MOI_STUDIO_HANDOFF.md` và `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad\AGENTS.md`. Triển khai kết nối & đồng bộ 2 chiều giữa `MOIStudio` và `ModelLayout` (`web-factory-cad`) theo giao thức `moi_line_bridge_v1` (hỗ trợ cả tệp `.moilink.json` kéo-thả lẫn `BroadcastChannel`, gồm Chế độ A đồng bộ chuyền 3D sẵn có, Chế độ B tự dựng chuyền 3D mới chuẩn `mm`, xem tóm tắt MOI trên Control Panel trạm 3D, và xuất phản hồi ngược về `MOIStudio`). Triển khai cục bộ trên local trước, không `git push`, tuân thủ đầy đủ quy trình `--preflight`, 5-Agent và các cổng kiểm định của `web-factory-cad`.
