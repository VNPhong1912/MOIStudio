# Báo Cáo Thay Đổi MOI Studio Tại `FactoryCAD Studio` & Hợp Đồng Gộp Ngược (Re-Merge Contract)

> **Nguồn đối chiếu**: So sánh trực tiếp từng byte giữa `C:\Users\dell\.gemini\antigravity\scratch\moi-studio\` (kho MOI Studio gốc) và `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad\moi\` (bản MOI Studio đã tích hợp trong `FactoryCAD Studio` — mốc **Wave 38 → Wave 53**).
> **Mục đích**: Giúp phiên làm việc chuyên trách **MOI Studio** nắm trọn 100% các thay đổi đã thực hiện bên dự án Layout 3D, chủ động phát triển tính năng mới (như **Phễu 2 Tầng Copilot + Từ điển 120+ thuật ngữ**) ngay trên `moi-studio/`, và đảm bảo khi gộp ngược lại vào `web-factory-cad/moi/` sẽ **khớp ngay 100% không gãy cầu nối 3D**.
> **Ngày lập**: `2026-12-23`

---

## 1. Bức Tranh Tổng Quan Diff Giữa `moi-studio/` và `web-factory-cad/moi/`

Khi tích hợp MOI Studio vào `FactoryCAD Studio`, **19 tệp lõi vẫn giữ nguyên giống nhau 100% từng byte** — toàn bộ nâng cấp chỉ tập trung vào **2 tệp tạo mới** và **7 tệp chỉnh sửa** để kết nối 2 chiều với không gian Layout 3D:

### 1.1. 19 Tệp Giữ Nguyên 100% (Chưa hề chỉnh sửa bên Layout 3D)
Các tệp sau hoàn toàn giống bản gốc trong `moi-studio/`:
- `js/core/labelRegistry.js`, `js/core/clauseCompiler.js`, `js/core/schema.js`, `js/core/layoutSolver.js`, `js/core/bomAggregator.js`
- `js/export/zipReader.js`, `js/export/imageBaker.js`, `js/export/xlsxTemplateParser.js`
- `js/storage/idbStore.js`
- `js/ui/libraryWindow.js`, `js/ui/annotatorCanvas.js`
- `library.html`, `server.py`, `README.md`, `chay-moi-studio.bat`, `.gitignore`, `.nojekyll`, `.github/workflows/deploy-pages.yml`, `tests/verify_xlsx_package.mjs`

> **Ý nghĩa cực kỳ thuận lợi**: Phần lớn tính năng Phễu 2 Tầng Copilot (sửa `labelRegistry.js`, `clauseCompiler.js`, `libraryWindow.js`, `idbStore.js`, thêm 4 module `copilot*.js`) **không xung đột dòng nào** với lớp cầu nối 3D bên `web-factory-cad/moi/` (chỉ cần giữ nguyên phần mở rộng của `studio.css`, `index.html`, `app.js`, `verify_core_logic.mjs` và 2 tệp mới bên dưới).

---

## 2. Chi Tiết Toàn Bộ Các Thay Đổi Đã Thực Hiện Trên `web-factory-cad/moi/`

### 2.1. Hai Tệp Mới Được Tạo Trong `web-factory-cad/moi/`

1. **`moi/js/core/machineLibrary.js` (`604 dòng`) — Thư viện Máy Inline 1:1 với 3D**
   - Đồng bộ 1:1 với `web-factory-cad/js/core/moiMachineLibrary.js` gồm **28 máy Inline chuẩn** (đã loại trừ các máy bán tự động có OP đứng vận hành như `MCH_ICT_FCT_01`):
     - `SOLDER` (4): `FLUX` (`MCH_FLUX_SPRAY_01`), `WAVE` (`MCH_WAVE_SOLDER_PTH_01`), `REFLOW` (`MCH_REFLOW_OVEN_01`), `CURING` (`MCH_CURING_OVEN_01`).
     - `HANDLING` (6): **`JIGLOAD`** (`VIRTUAL_JIGLOAD_STATION` — kéo đổi vị trí tự do), **`UNJIG`** (`VIRTUAL_UNJIG_STATION` — `hasDefaultOp: true`), `INVERT` (`JIG_INVERTER_01`), `LOADER` (`MCH_LOADER_IN_01`), `UNLOAD` (`MCH_UNLOADER_OUT_01`), `BUFFER` (`MCH_BUFFER_NG_01`).
     - `INSPECT` (3): `AOI` (`MCH_AOI_INLINE_01`), `XRAY` (`MCH_XRAY_INSPECT_01`), `SPI` (`MCH_SPI_INLINE_01`).
     - `SMT` (2): `PRINT` (`MCH_STENCIL_PRINT_01`), `PNP` (`MCH_PICK_PLACE_01`).
     - `PROCESS` (5): `DISP` (`MCH_DISPENSER_01`), `LASER` (`MCH_LASER_MARK_01`), `ROUTER` (`MCH_ROUTER_CUT_01`), `SCREW` (`MCH_SCREW_XY_01`), `SCREWRB` (`MCH_SCREW_ROBOT_01`).
     - `ASSEMBLY` (2): `COAT` (`MCH_CONFORMAL_COAT_01`), `UWELD` (`MCH_ULTRASONIC_WELD_01`).
     - `PACKING` / `PACK` (5): `WEIGH` (`MCH_CHECKWEIGHER_01`), `SEAL` (`MCH_CASE_SEALER_01`), `WRAP` (`MCH_PALLET_WRAPPER_01`), `PALLETIZ` (`MCH_PALLETIZER_01`), `SHRINK` (`MCH_SHRINK_TUNNEL_01`).
     - `OVEN` (1): `BURNIN_WI` (`MCH_BURNIN_WALKIN_01`).
   - **Cơ chế tách mã**: `assetId` và `defaultCode` là bất biến (khớp 1:1 với 125 GLB/Contract 3D); kỹ sư được tự đổi mã hiển thị `aliasCode` và tạo máy tùy chỉnh (`CUSTOM_*`), lưu tại `localStorage['fc_moi_machine_lib_v1']` và đồng bộ qua `BroadcastChannel('fc_moi_machine_lib_sync_v1')`.
   - **Bộ chặn trùng mã OP**: `OP_STATION_PREFIX_RE = /^(HI|TU|AS|VI|IN|PK|OP|ST|T|P|A)\d+$/i` ngăn đặt bí danh máy trùng mã công đoạn OP.
   - **Hàm export chính**: `MACHINE_LIB_STORAGE_KEY`, `MACHINE_LIB_CHANNEL`, `OP_STATION_PREFIX_RE`, `MACHINE_CATEGORIES`, `DEFAULT_INLINE_MACHINES`, `normalizeMachineCode`, `loadMachineLibrary`, `saveMachineLibrary`, `validateMachineAlias`, `updateMachineAlias`, `resetMachineAlias`, `upsertCustomMachine`, `deleteCustomMachine`, `resolveMachineEntry`, `isInlineMachineStation`, `createMachineFlowNode`.

2. **`moi/js/export/modelLayoutBridge.js` (`286 dòng`) — Cầu nối JSON 2 Chiều Siêu Nhẹ (`~5–15 KB`, 0 Base64)**
   - Schema đầu ra: `MOI_BRIDGE_SCHEMA = 'moi_line_bridge_v1'`.
   - Kênh truyền: `MOI_BRIDGE_CHANNEL = 'factory_moi_bridge_v1'`, khóa lưu đệm `MOI_PENDING_HANDOFF_KEY = 'fc_moi_pending_bridge_v1'`.
   - `buildMoiToLayoutPayload(project, machineLib)`:
     - Giữ nguyên thứ tự lưu trình hỗn hợp gồm cả trạm OP (`kind: 'OP'`) lẫn nút Máy Inline (`kind: 'MACHINE'`, `hc: 0`).
     - **Tuyệt đối không nhúng ảnh base64 (`data:image/`)**.
     - Tự động nhận diện từ khóa Jig (`usesCarrierJig`, `releasesCarrierJig`), khử trùng `bomParts` theo mã liệu (1 mã BOM → 1 khay/thùng trên Layout 3D; `tools` chỉ mang metadata không sinh mô hình 3D).
   - `dispatchBridgeToLayout3D(project, machineLib)`: ghi `localStorage`, gửi `window.parent.postMessage({ type: 'MOI_TO_LAYOUT', payload }, '*')` khi chạy trong iframe hoặc `BroadcastChannel` khi chạy cửa sổ rời.
   - `exportMoiLinkJsonFile(project, machineLib)`: xuất tệp nhẹ `<LineCode>.moilink.json` để chia sẻ ngoại tuyến hoặc kéo thả vào Layout 3D.
   - `applyLayoutFeedbackToMoiProject(project, feedbackPayload)`: nhận phản hồi `LAYOUT_TO_MOI` từ mô phỏng 3D, cập nhật `hc` và `ctManualSec` cho các trạm OP khớp mã (`normalizeBridgeStationKey`) và giữ nguyên `hc = 0` ở các nút `MACHINE`.

---

### 2.2. Bảy Tệp Đã Chỉnh Sửa Trong `web-factory-cad/moi/`

| Tệp | Mức thay đổi | Nội dung đã sửa chi tiết |
| :--- | :---: | :--- |
| `index.html` | `+36 / -1` dòng | Thêm 2 nút trên thanh Flow: `#btnQuickAddMachine` (`+ Máy`) và `#btnOpenMachineLibrary`. Thêm 2 nút góc trên phải: `#btnSyncToLayout3D` (`3D`) và `#btnReturnToLayout3D` (chỉ hiện khi nhúng trong iframe). Thêm `#btnExportMoiLink` (`3D Link`) trong menu cài đặt. Thêm `#machineQuickPicker` và `<dialog id="machineLibraryDialog"><div id="machineLibraryMount"></div></dialog>`. |
| `css/studio.css` | `+373 / -1` dòng | Bổ sung toàn bộ style cho `.flow-add-mch-btn`, `.flow-machine-pill`, `.util-sync3d-btn`, `.util-return3d-btn`, `.machine-picker-popover`, `.machine-lib-dialog` / `.machine-lib-shell` (tương thích cả 2 giao diện Day & Night). |
| `js/core/lineBalance.js` | `+4 / -1` dòng | Lọc bỏ nút máy Inline (`st.kind !== 'MACHINE' && !st.machineAssetId`) trước khi tính `computeLineBalance()` để không làm sai lệch tổng HC và tỷ lệ cân bằng chuyền `LOB%`. |
| `js/export/lineBalanceExporter.js` | `+9 / -3` dòng | Lọc bỏ nút máy Inline (`HC = 0`) tại 3 điểm dựng sheet Line Balance Excel để bảng tính Excel chỉ thống kê trạm OP trực tiếp. |
| `js/export/xlsxExporter.js` | `+1 / -0` dòng | Bỏ qua nút máy Inline (`if (!station || station.kind === 'MACHINE' || station.machineAssetId) continue;`) khi xuất các trang MOI khổ B4. |
| `js/ui/app.js` | `+532 / -27` dòng | Tích hợp hoàn chỉnh nút máy Inline vào thanh Process Flow (kéo-thả đổi vị trí cùng trạm OP, nháy đúp đổi mã máy, không sinh trang B4), hộp chọn nhanh `#machineQuickPicker`, hộp thoại quản lý Thư viện Máy `#machineLibraryDialog`, nút đồng bộ `3D` / `.moilink.json` / quay về `3D`, và bộ lắng nghe `window.message` + `BroadcastChannel` (`LAYOUT_TO_MOI`, `MACHINE_LIB_SYNC`, `FACTORY_THEME_SYNC`). |
| `tests/verify_core_logic.mjs` | `+111 / -0` dòng | Bổ sung **Suite #17**: kiểm thử đủ 28 máy Inline, chặn trùng bí danh với mã OP (`HI1`) và máy trùng (`FLUX`), đổi `aliasCode` không làm đổi `assetId`/`defaultCode`, tạo máy tùy chỉnh `CUSTOM_*`, loại trừ nút `MACHINE` khỏi `LOB%` và Excel Line Balance, xác thực payload `moi_line_bridge_v1` có 0 byte base64, và xác thực vòng phản hồi ngược `LAYOUT_TO_MOI`. |

---

### 2.3. Phía Vỏ Chủ `FactoryCAD Studio` (Tham khảo ngữ cảnh — không thuộc `moi/`)
Phía `web-factory-cad/` hiện có 3 module giao tiếp trực tiếp với `moi/`:
- `index.html`: nhúng `<iframe id="moiStudioFrame" data-src="./moi/index.html">` chuyển đổi 1 chạm qua công tắc `3D | MOI`.
- `js/core/moiMachineLibrary.js`: bản sao 1:1 với `moi/js/core/machineLibrary.js` (cùng 28 máy Inline).
- `js/io/moiBridge.js` & `js/game/moiLineGenerator.js`: nhận `MOI_TO_LAYOUT`, dựng dây chuyền 3D không chồng lấn 2D AABB (có vòng hồi Jig `JIGLOAD` → `UNJIG`, tránh kẹt AOI/Reflow/Wave giữa chuyền, tự chạy DES và đẩy ngược KPI qua `LAYOUT_TO_MOI`).
- `tools/build_github_release.py`: tự động tách sạch thư mục `moi/` khi xuất bản GitHub Pages thuần 3D.

---

## 3. Các Yêu Cầu Bắt Buộc Để Gộp Ngược Vào `FactoryCAD Studio` Về Sau (Merge Contract)

Khi phiên `moi-studio/` phát triển tiếp (bao gồm **Phễu 2 Tầng Copilot**, **Từ điển 120+ thuật ngữ**, **QA Gate**, **XML Injector** hoặc các tính năng MOI mới), cần tuân thủ đúng **8 quy tắc bắt buộc** sau để khi gộp vào `web-factory-cad/moi/` đạt **0 xung đột & 0 lỗi hồi quy**:

### Quy tắc 1 — Đồng bộ nền trước khi phát triển (Khuyến nghị)
- Nên kéo **2 tệp mới** (`machineLibrary.js`, `modelLayoutBridge.js`) và **7 tệp đã sửa** ở Mục 2 từ `web-factory-cad/moi/` về `moi-studio/` làm nhánh chuẩn duy nhất, để `moi-studio/` đã bao gồm đầy đủ cầu nối 3D ngay từ lúc phát triển.

### Quy tắc 2 — Giữ nguyên 100% 7 `STATION_FAMILIES` hiện hữu
- Trong `js/core/labelRegistry.js`: **tuyệt đối không đổi tên hoặc xóa** 7 mã family hiện có (`INPUT`, `HI_DIP`, `WAVE`, `VI_TU`, `ASSEMBLY`, `TEST`, `PACKING`) vì `moiBridge.js` và `moiLineGenerator.js` đang ánh xạ trực tiếp theo 7 mã này.
- Được phép **thêm mới** `SMT` và các thuộc tính mở rộng (`copilotTrack`, `viTriggers`, `notFor`) theo kiểu cộng thêm (additive).

### Quy tắc 3 — Giữ nguyên toàn bộ Hợp đồng Nút Máy Inline (`kind: 'MACHINE'`)
- Mọi tính năng mới đọc `project.stations` (bao gồm xuất Excel, Copilot Bridge, thống kê, lưu trữ, reindex) **phải luôn nhận diện và bỏ qua** các nút máy có `st.kind === 'MACHINE' || Boolean(st.machineAssetId)` (vì các nút này có `hc = 0`, không có `steps`/ảnh và không phát sinh trang MOI B4).
- Không sửa hoặc xóa bất kỳ `assetId` / `defaultCode` nào trong danh sách **28 máy chuẩn** của `machineLibrary.js`. Nếu cần thêm máy mới, phải báo rõ danh sách `assetId` để đồng bộ 1:1 sang `web-factory-cad/js/core/moiMachineLibrary.js` và hợp đồng GLB bên 3D.

### Quy tắc 4 — Bảo toàn 5 Thông Điệp Cầu Nối & 7 DOM ID Kết Nối 3D
Không đổi tên hoặc xóa các hợp đồng giao tiếp giữa `moi/index.html` ↔ `web-factory-cad` sau:
- **Thông điệp `postMessage` / `BroadcastChannel`**:
  1. `MOI_TO_LAYOUT` (schema `moi_line_bridge_v1`, **0 base64 image**, giữ đủ `orderIndex`, `kind`, `stationCode`, `machineAssetId`, `hc`, `effectiveCtSec`, `usesCarrierJig`, `releasesCarrierJig`, `isVirtualJigLoad`, `isVirtualUnjig`, `hasDefaultOp`, `bomParts`).
  2. `MOI_RETURN_TO_3D` (khi bấm nút quay về 3D lúc nhúng iframe).
  3. `LAYOUT_TO_MOI` (cập nhật ngược `actualHc`, `simulatedCtSec` vào trạm OP).
  4. `MACHINE_LIB_SYNC` (đồng bộ thư viện máy qua `localStorage['fc_moi_machine_lib_v1']` & `BroadcastChannel('fc_moi_machine_lib_sync_v1')`).
  5. `FACTORY_THEME_SYNC` (`theme: 'day' | 'night'`, đồng bộ giao diện Cream/Dark từ `FactoryCAD Studio` vào iframe MOI).
- **7 DOM ID cố định trong `index.html`**: `#btnQuickAddMachine`, `#btnOpenMachineLibrary`, `#btnSyncToLayout3D`, `#btnReturnToLayout3D`, `#btnExportMoiLink`, `#machineQuickPicker`, `#machineLibraryDialog` (`#machineLibraryMount`).

### Quy tắc 5 — Tương thích chạy 100% Static Offline trong Iframe & Relative Path
- Mọi `import` JS, ảnh, CSS, liên kết `library.html` trong `moi/` **bắt buộc dùng đường dẫn tương đối** (`./` hoặc `../`), tuyệt đối không dùng đường dẫn gốc tuyệt đối (`/js/...`, `/css/...`) vì bên Layout 3D chạy tại đường dẫn con `./moi/index.html`.
- Không phụ thuộc backend server (không gọi `/api/*`), chạy thuần ES Modules trình duyệt + `zipReader.js` + `buildZipBlob` + `IndexedDB`.
- Mọi lưu trữ mở rộng mới (như `project.customGlossary`) phải được nạp/lưu sạch trong `js/core/schema.js` và `js/storage/idbStore.js` (`saveGlobalLibraryFromProject` / `applyGlobalLibraryToProject`) với fallback an toàn cho dự án cũ chưa có trường này.

### Quy tắc 6 — Cô lập hoàn toàn `moi/` khỏi lõi 3D & Giữ sạch chuẩn Ngôn ngữ
- Không sửa bất kỳ tệp nào ngoài thư mục `moi/` từ phiên MOI Studio.
- **Quy tắc Ngôn ngữ Kỹ thuật Trung lập (Red Line #5 của FactoryCAD Studio)**: Toàn bộ giao diện, thông báo toast, chú thích mã nguồn và tài liệu trong các module mới **không sử dụng đại từ nhân xưng tiếng Việt** (`ông`, `bà`, `tôi`, `tui`, `mình`, `bạn`, `chúng ta`, `chúng tôi`, `ta`, `anh`, `chị`) để vượt qua cổng kiểm duyệt tự động `verify_agent_gate.py` ngay khi gộp vào `web-factory-cad`.
- Giữ giao diện gọn, ưu tiên biểu tượng + nhãn ngắn 1–3 từ, không thêm đoạn văn giải thích rườm rà cố định trên khung làm việc.

### Quy tắc 7 — Danh sách Kiểm định Bắt buộc Trước Khi Bàn Giao Gộp Lại
Trước khi bàn giao từ `moi-studio/` sang `web-factory-cad/moi/`, bản mới cần đạt trọn bộ:
1. Toàn bộ tệp JS mới và sửa trong `moi/js/` vượt qua `node --check`.
2. `node tests/verify_core_logic.mjs` đạt **100% PASS** (giữ nguyên toàn bộ **17 suite hiện hữu**, bao gồm Suite #17 cầu nối 3D, cộng thêm các suite kiểm thử mới cho Copilot Bridge / QA Gate / XML Injector).
3. Kiểm thử thực tế cả 2 chế độ: chạy độc lập (`index.html`) và chạy nhúng iframe (`<iframe src="./moi/index.html">`) với chuyển đổi giao diện `day`/`night` (`FACTORY_THEME_SYNC`) và nút quay về 3D (`MOI_RETURN_TO_3D`).

### Quy tắc 8 — Quy trình Gộp Lại Vào `web-factory-cad/moi/` Sau Này
Khi `moi-studio/` hoàn thiện và sẵn sàng gộp lại vào `FactoryCAD Studio`:
1. Chép đồng bộ toàn bộ mã nguồn từ `moi-studio/` sang `web-factory-cad/moi/` (giữ nguyên cấu trúc 2 tệp cầu nối 3D).
2. Đăng ký các tệp mới của `moi/js/` vào `ROLE_WHITELISTS["manager"]` trong `web-factory-cad/tools/verify_agent_gate.py`.
3. Chạy trọn bộ nghiệm thu bên `web-factory-cad/`:
   - `node moi/tests/verify_core_logic.mjs`
   - `python tools/verify_agent_gate.py --all --strict-clones`
   - `python tools/build_github_release.py` + `node --check` toàn bộ `github-web/js/**/*.js` (bảo đảm bản GitHub Pages thuần 3D vẫn tách sạch `moi/`).
   - Chạy kiểm thử hồi quy `Test 151` & `Test 152` (28 máy 1:1 + cầu nối 2 chiều + mô phỏng 160s DES).
