# MOI_TO_LAYOUT_REMERGE_REPORT — Bàn Giao Gộp Ngược Hệ Thống Đào Tạo 6 Phiên Copilot & Phễu 2 Tầng MOI

> **Nguồn đồng bộ:** `C:\Users\dell\.gemini\antigravity\scratch\moi-studio\`  
> **Đích gộp vào FactoryCAD Studio:** `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad\moi\`  
> **Tuân thủ hợp đồng:** 8/8 quy tắc trong `LAYOUT_TO_MOI_HANDOFF_AND_MERGE_CONTRACT.md` (giữ nguyên 100% Wave-53 3D Bridge).

---

## 1. Tóm Tắt Kiến Trúc Đã Triển Khai

1. **Một Nguồn Dữ Liệu Thống Nhất & Luật Phân Tách 3 Vùng Dữ Liệu MOI**:
   - Mở rộng và chuẩn hóa toàn bộ **46 mẫu thao tác 3 ngôn ngữ** (`VI / ZH 简体 / EN`, `LIB_SCHEMA_VERSION = 3`): **KHÔNG** in mã BOM PN, **KHÔNG** in thông số thiết bị (`kgf·cm`, `℃`, `VAC`, `g`, FW) và **KHÔNG** in mã tọa độ PCB chi tiết (`EC1`, `CN1`, `U5`, `①②`) vào ô chữ nội dung (TextBox); thông số nằm đúng bảng `Tool/Equipment | Spec`, mã liệu nằm đúng bảng `BOM PN`, còn vị trí dùng mã chỉ dẫn trực quan `posRef` (`tại 2 vị trí`, `tại vị trí đánh dấu vàng`, `theo thứ tự đánh số`, hoặc `(P.1.1)`).
   - Bổ sung **130+ thuật ngữ sản xuất điện tử** (`MASTER_SHOP_FLOOR_GLOSSARY`) kèm biến thể Tiếng Việt hay gặp + lưu bền vững `customGlossary` qua IndexedDB (`idbStore.js`) và JSON Export/Import.
   - Bộ chống lặp từ đa ngôn ngữ `dedupePhraseOverlap` (`clauseCompiler.js`) xử lý trùng danh từ/động từ trên cả 3 ngôn ngữ.

2. **Phễu Rút Gọn 2 Tầng & 6 Phiên Copilot Chuyên Biệt (`SMT | HI | TU | AS | TEST | PK`)**:
   - **Tầng 1 (Offline Auto-Engine — `copilotLocalMatcher.js`)**:
     - Tự động làm sạch BOM PN, thông số thiết bị, số thứ tự `1. 2.`, ký hiệu `※`, tách vế `P.X.Y`, nhận diện `posRef` trực quan (`YELLOW_MARK`, `RED_MARK`, `BLUE_MARK`, `QTY_POS`, `SEQ_NUM`, `MARKED`) và tự chốt ca chuẩn nội bộ.
     - 4 chốt chặn an toàn (`NEGATION_GUARD`, `MULTI_ACTION_GUARD`, `LOW_MARGIN_GUARD`, `NO_HIT_GUARD`) bảo đảm ca khó/câu cấm/câu ngoài mẫu chuyển chuẩn sang đúng phiên Copilot.
   - **Tầng 2 (6 gói đào tạo chuyên biệt — `copilotPackExporter.js`)**:
     - Mỗi phiên gồm `Instructions_<TRACK>.md` có cấu trúc chặt chẽ 7 mục (**Bối cảnh người dùng · Mục tiêu người dùng · Nhiệm vụ PHẢI làm & CẤM làm · Quy tắc 8 cột · Bảng tra cứu Label · Ví dụ kèm câu thành phẩm MOIStudio ghép · Checklist tự kiểm**, gọn dưới trần 8.000 ký tự M365 Copilot Agent) + `Library_<TRACK>.xlsx` **5 sheet phẳng** (`Labels`, `PosRef`, `Polarity`, `Filler_Cut`, `Examples`).
     - Bổ sung khung **Xem trước & Copy `.md`** trực tiếp ngay trong tab `Copilot Bridge (6 phiên)` để kỹ sư duyệt và dán thẳng vào Copilot không cần giải nén.
   - **Đọc / Ghi Ngược OpenXML Không Phá Hủy (`xlsxCopilotBridge.js`) & QA Gate Đảo Ngược**:
     - Nhận bảng **8 cột** (`BoxID | PXY | Label_ID | partName | posRef | qty | polarity | custom_vi`), kiểm **QA Gate đảo ngược** (chặn Đỏ `FORBIDDEN_CONTENT_LEAK` nếu còn lọt PN/Spec/tọa độ PCB, `PXY_OR_QTY_MISSING`, `INVALID_LABEL_ID`; báo Vàng `VI_LEAK_IN_EN_ZH`, `TRAD_ZH_LEAK`, `CUSTOM_REVIEW`; hiển thị ghi chú phụ `Spec/PN đã lọc` để đối chiếu bảng đáy trang) và ghi ngược vào `<xdr:txBody>` bảo toàn 100% ảnh gốc (`xl/media/*`).

3. **Giao Diện Gọn Trong Cửa Sổ Thư Viện (`libraryWindow.js`)**:
   - Không làm rối canvas chính của MOIStudio; hoạt động đồng bộ trên cả hộp thoại `<dialog>`, cửa sổ rời `library.html` và iframe `./moi/index.html` trong FactoryCAD Studio với 3 tab: `Mẫu câu (46+)` · `Từ điển (130+)` · `Copilot Bridge (6 phiên)`.

---

## 2. Danh Sách Tệp Mới & Tệp Đã Cập Nhật

### A. Tệp mới cần bổ sung vào `ROLE_WHITELISTS["manager"]` (trong `web-factory-cad/tools/verify_agent_gate.py`)
```python
"moi/js/core/copilotKnowledgeData.js",
"moi/js/core/copilotLocalMatcher.js",
"moi/js/export/copilotPackExporter.js",
"moi/js/export/xlsxCopilotBridge.js",
"moi/tests/verify_copilot_e2e.mjs",
```

### B. Tệp đã nâng cấp (đã đồng bộ trước nền Wave-53 3D Bridge từ `web-factory-cad/moi/`)
- `moi/js/core/labelRegistry.js`
- `moi/js/core/clauseCompiler.js`
- `moi/js/core/schema.js`
- `moi/js/storage/idbStore.js`
- `moi/js/ui/libraryWindow.js`
- `moi/css/studio.css`
- `moi/tests/verify_core_logic.mjs`

### C. Tệp nền Wave-53 3D Bridge giữ nguyên 100% không xung đột
- `moi/index.html` (giữ nguyên toàn bộ 7+ DOM ID cố định)
- `moi/js/ui/app.js` (giữ nguyên toàn bộ 5 sự kiện `postMessage`: `MOI_TO_LAYOUT`, `MOI_RETURN_TO_3D`, `LAYOUT_TO_MOI`, `MACHINE_LIB_SYNC`, `FACTORY_THEME_SYNC`)
- `moi/js/core/machineLibrary.js` (giữ nguyên 28 máy inline & `assetId`/`defaultCode`)
- `moi/js/export/modelLayoutBridge.js`
- `moi/js/core/lineBalance.js`
- `moi/js/export/lineBalanceExporter.js`
- `moi/js/export/xlsxExporter.js`

---

## 3. Kiểm Định Hợp Đồng Gộp (8/8 Quy Tắc Đạt)

| Quy tắc | Trạng thái | Chi tiết xác minh |
|---|---|---|
| 1. Nền Wave-53 3D Bridge | Đạt | Đã đồng bộ 9 tệp Wave-53 trước khi phát triển; Suite #17 qua 100%. |
| 2. 7 `STATION_FAMILIES` gốc | Đạt | Giữ nguyên 100% 7 nhóm cũ; chỉ bổ sung additive `SMT` + `copilotTrack`. |
| 3. Bỏ qua node máy inline `HC=0` | Đạt | Không tác động `machineLibrary.js` và logic loại trừ node máy trong `lineBalance.js`. |
| 4. 5 `postMessage` & 7 DOM ID cố định | Đạt | Kiểm tra tự động xác nhận đủ 100% DOM ID và tên thông điệp bridge. |
| 5. 100% đường dẫn tương đối & IDB an toàn | Đạt | Zero đường dẫn `/js/` hay `/css/`; `customGlossary` có fallback mảng rỗng cho dự án cũ. |
| 6. Zero đại từ nhân xưng Tiếng Việt (Red Line #5) | Đạt | Quét Regex toàn bộ 10 tệp mới/sửa trả về **0 vi phạm**. |
| 7. Bộ kiểm thử tự động & OpenXML | Đạt | `node --check` toàn bộ `js/**/*.js`, 19/19 Suite lõi + Suite #20 E2E + `verify_xlsx_package.mjs` + kiểm tra ZIP/XML Python trên file ghi ngược và 7 workbook trong gói 6 phiên đều ĐẠT. |
| 8. Danh sách đăng ký Governance Whitelist | Đạt | Liệt kê đầy đủ 5 tệp mới tại Mục 2A. |

---

## 4. Lệnh Chép Gộp & Kiểm Định Tại `web-factory-cad`

```powershell
$src = 'C:\Users\dell\.gemini\antigravity\scratch\moi-studio'
$dst = 'C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad\moi'

# 1. Chép 5 tệp mới
Copy-Item "$src\js\core\copilotKnowledgeData.js"   "$dst\js\core\"
Copy-Item "$src\js\core\copilotLocalMatcher.js"    "$dst\js\core\"
Copy-Item "$src\js\export\copilotPackExporter.js"  "$dst\js\export\"
Copy-Item "$src\js\export\xlsxCopilotBridge.js"    "$dst\js\export\"
Copy-Item "$src\tests\verify_copilot_e2e.mjs"      "$dst\tests\"

# 2. Chép 7 tệp đã nâng cấp
Copy-Item "$src\js\core\labelRegistry.js"          "$dst\js\core\"
Copy-Item "$src\js\core\clauseCompiler.js"         "$dst\js\core\"
Copy-Item "$src\js\core\schema.js"                 "$dst\js\core\"
Copy-Item "$src\js\storage\idbStore.js"            "$dst\js\storage\"
Copy-Item "$src\js\ui\libraryWindow.js"            "$dst\js\ui\"
Copy-Item "$src\css\studio.css"                    "$dst\css\"
Copy-Item "$src\tests\verify_core_logic.mjs"       "$dst\tests\"

# 3. Chạy kiểm định phía MOI & Governance Gate phía Layout
Set-Location 'C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad'
node moi/tests/verify_core_logic.mjs
node moi/tests/verify_copilot_e2e.mjs
python tools/verify_agent_gate.py --role manager --all
```
