# Tài Liệu Bàn Giao Kỹ Thuật: Hệ Thống Thư Viện Dùng Chung & Phễu 2 Tầng Rút Gọn MOI (`Local Auto-Engine + 6 Phiên Copilot`) Cho `ModelLayout`

> **Đích tích hợp**: `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad\moi\` (tích hợp trực tiếp vào phân hệ `MOI Studio` bên trong `FactoryCAD Studio` — mốc **Wave 53**).
> **Mục tiêu nghiệp vụ**: Xử lý hậu kỳ các tệp Excel MOI (`.xlsx`) xuất ra từ VBA tool công ty (đã có định dạng mới và bản dịch thô nhưng câu văn rườm rà) để **rút gọn, chuẩn hóa thuật ngữ 3 ngôn ngữ (`VI · EN · ZH 简体`) và ghi ngược tự động vào đúng Floating TextBox**, đạt ổn định **80%–90%** chất lượng phát hành ngay lượt chạy đầu tiên dù chỉ dùng **Microsoft Copilot bản yếu**.
> **Thời điểm chốt đặc tả**: `2026-12-23`

---

## 1. Bối Cảnh Tích Hợp Tại `web-factory-cad` (Wave 53)

- Phân hệ `MOIStudio` đã được gộp vào `web-factory-cad/moi/` (chuyển đổi trực tiếp qua nút `3D | MOI` trên máy cục bộ `http://127.0.0.1:8080`).
- **Tính cô lập tuyệt đối**: Toàn bộ tính năng mới trong tài liệu này nằm gọn trong thư mục `web-factory-cad/moi/`:
  - **Không** tác động tới đồ họa 3D Three.js r170, ngân sách VRAM (`<= 300 MB`), `simEngine.js`, hay 155 bài kiểm thử mô phỏng 3D.
  - **Không** phá vỡ cơ chế tách `moi/` khi đóng gói bản GitHub Pages thuần 3D (`tools/build_github_release.py` tự động loại bỏ thư mục `moi/`).
  - **1 nguồn tri thức duy nhất (`Single Source of Truth`)**: Dùng chung trực tiếp [labelRegistry.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/moi/js/core/labelRegistry.js), [clauseCompiler.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/moi/js/core/clauseCompiler.js), [zipReader.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/moi/js/export/zipReader.js), `buildZipBlob` của [xlsxExporter.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/moi/js/export/xlsxExporter.js) và giao diện [libraryWindow.js](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/moi/js/ui/libraryWindow.js).

---

## 2. Tư Duy Kiến Trúc Cốt Lõi: Phễu 2 Tầng + 6 Phiên Copilot Chỉ Đọc Tiếng Việt

Hai nguyên lý kỹ thuật đã được đánh giá và chốt để khắc phục hoàn toàn điểm yếu của Copilot:

1. **Copilot chỉ xử lý Tiếng Việt (`Classification + Slot Extraction`) — Thư viện `MOIStudio` tự ghép 3 ngôn ngữ**:
   - Không giao Copilot tự dịch hay tự viết lại cả 3 thứ tiếng `VI / EN / ZH` (rất dễ lệch thuật ngữ, lẫn chữ Phồn thể `繁體`, mất mã `P.1.1` hoặc hụt ngữ cảnh).
   - Copilot chỉ đọc câu **Tiếng Việt** đã dọn sạch ➔ chọn **`Label_ID`** trong gói chuyên biệt + bóc tham số (`partName`, `locations`, `qty`, `polarity`, `toolSpec`, `PXY`), hoặc chọn nhánh thoát **`CUSTOM`** + rút gọn Tiếng Việt.
   - Bộ biên dịch cứng `clauseCompiler.js` sinh ra đủ 3 ngôn ngữ `VI / EN / ZH (简体)` chuẩn tuyệt đối 100%.
2. **Phễu 2 Tầng (`Local Auto-Engine` ăn trước 60–70% ➔ Chỉ đẩy 30–40% ca khó sang đúng phiên Copilot trong 6 phiên)**:
   - Tầng 1 chạy hoàn toàn cục bộ trên trình duyệt (`< 0.5 giây`), tự giải quyết các ô đơn nghĩa có độ tin cậy cao (`AUTO_PASS`).
   - Tầng 2 chỉ gom các ô khó (nhiều ý trộn nhau, diễn đạt tự do, câu phủ định `"không dùng / tránh"`, hoặc thao tác lạ) chia sẵn theo **6 nhóm công đoạn chuyên biệt** để đẩy sang đúng phiên Copilot tương ứng.

```mermaid
flowchart TD
  A["1. File MOI .xlsx từ VBA Tool (đã có ảnh, khung B4 và câu Tiếng Việt dài)"]
  B["2. Trích Floating TextBox + Dọn rác (1.2.3, PN) + Bóc Protected Tokens + Chia 6 nhóm"]
  C["3. Tầng 1: Bộ khớp tự động Local (Confidence Router)"]
  D["AUTO_PASS (~60-70%): Khớp rõ 1 Label, không phủ định, không đa ý"]
  E["NEED_COPILOT (~30-40%): Chia bảng Tiếng Việt + Top 5 Label gợi ý cho 6 phiên"]
  F["4. 6 Phiên Copilot chuyên biệt: SMT | HI | TU | AS | TEST | PK (Chỉ đọc Tiếng Việt)"]
  G["5. Hợp nhất theo BoxID + Biên dịch 3 ngôn ngữ VI / EN / ZH Giản thể + Khử lặp từ"]
  H["6. Cổng QA Gate bằng Code cứng (Kiểm 100% số liệu, P.X.Y, lọt chữ Việt, Phồn thể)"]
  I["7. Ghi đè XML TextBox vào file .xlsx gốc (Giữ nguyên 100% ảnh, dấu khoanh, khung B4)"]

  A --> B --> C
  C --> D --> G
  C --> E --> F --> G
  G --> H --> I
```

---

## 3. Phân Chia 6 Phiên Chuyên Biệt & Khả Năng Tương Thích Ngược

Hệ thống sử dụng **1 Kho Thư viện gốc (`Master Library`)** trong `moi/js/core/labelRegistry.js` nhưng ánh xạ tường minh sang **6 gói/phiên chuyên biệt (`COPILOT_TRACKS`)**.

> **Lưu ý tương thích ngược bắt buộc**: Giữ nguyên 7 `STATION_FAMILIES` hiện hữu (`INPUT`, `HI_DIP`, `WAVE`, `VI_TU`, `ASSEMBLY`, `TEST`, `PACKING`) để không làm hỏng `moiLineGenerator.js`, `modelLayoutBridge.js` và các bài kiểm thử hiện có trong `moi/tests/verify_core_logic.mjs`. Chỉ **bổ sung thêm `SMT`** vào `STATION_FAMILIES` và thêm thuộc tính `copilotTrack` ánh xạ 1:1 sang 6 phiên:

| Mã phiên (`copilotTrack`) | Ánh xạ từ `family` trong `MOIStudio` | Tiền tố tên Sheet nhận diện tự động | Nhóm thao tác đặc trưng trong gói |
| :--- | :--- | :--- | :--- |
| **`SMT`** | `SMT` *(bổ sung mới)* | `SMT`, `SP`, `SPI`, `PNP`, `REFLOW`, `AOI`, `DEPANEL`, `XRAY` | Nạp/quét cuộn liệu Feeder, in kem hàn & kiểm SPI, gắn chip, lò Reflow, kiểm AOI/X-Ray, tách bản (Router/V-cut) |
| **`HI`** | `INPUT`, `HI_DIP`, `WAVE` | `IN`, `INPUT`, `LOAD`, `HI`, `DIP`, `PTH`, `WS`, `WAVE`, `TRIM` | Đặt PCB vào khuôn, khóa chốt, quét MES đầu vào, che nắp/keo nhiệt, cắm linh kiện phân cực/không phân cực, cắm tản nhiệt/thanh đồng, đưa qua hàn sóng, mở khuôn hồi khuôn, cắt chân |
| **`TU`** | `VI_TU` | `VI`, `TU`, `TOUCH`, `REWORK`, `SOLDER`, `GLUE`, `RTV`, `COAT` | Soi mặt mối hàn PTH, soi mặt linh kiện, hàn tay/bổ hàn mỏ hàn, tra keo cố định / RTV, phủ keo bảo vệ |
| **`AS`** | `ASSEMBLY` | `A`, `AS`, `ASSY`, `SUB`, `MECH`, `SCREW`, `CASE`, `WELD` | Kiểm vật tư, gá Jig lắp, lắp chi tiết cơ khí, bắt vít lực, chấm sơn dấu lực, cắm giắc/FPC/Anten, đi dây chống kẹp, dán pad/kem tản nhiệt, lắp gioăng/Mylar, đóng vỏ/hàn siêu âm, dán tem/footpad, bóc màng bảo vệ |
| **`TEST`** | `TEST` | `FT`, `FCT`, `ATE`, `TEST`, `T`, `HIPOT`, `HI-POT`, `BI`, `BURN`, `FW`, `RF` | Gá Jig đo, nạp Firmware, chạy FCT/ATE & phân loại PASS/FAIL, đo Hi-Pot/tiếp địa, cắm tải Burn-in, test phím/chuột/camera/âm thanh/RF |
| **`PK`** | `PACKING` | `PK`, `PACK`, `OQC`, `FQC`, `BOX`, `CARTON`, `PALLET`, `WEIGH` | Vệ sinh & đối chiếu tem cuối, vào túi ESD/khay, gấp hộp/lót xốp, bỏ phụ kiện/HDSD, cân trọng lượng thùng, đóng thùng/dán tem & quét MES, xếp Pallet |

---

## 4. Đặc Tả Kỹ Thuật 6 Bước Thực Thi & Cấu Trúc Dữ Liệu

### Bước 1: Mở Rộng Kho Tri Thức Dùng Chung (`Master Library` + Từ Điển ~120 Thuật Ngữ)
1. **Bổ sung trường siêu dữ liệu vào mỗi Label trong `moi/js/core/labelRegistry.js`**:
   - `copilotTrack`: `'SMT' | 'HI' | 'TU' | 'AS' | 'TEST' | 'PK'`
   - `viTriggers`: mảng cụm từ khóa Tiếng Việt đặc trưng (VD: `['bắt vít', 'vặn vít', 'siết vít', 'bắt ốc', 'tô vít']`)
   - `notFor`: 1 câu ngắn chống chọn nhầm cho các cặp đồng âm (VD với *Dán tem*: `"Không dùng cho pad tản nhiệt hoặc băng keo che hàn sóng"`)
   - Mở rộng thêm các Label thiết yếu: nhóm **`SMT`** (`5–6` mẫu lõi) và các thao tác hay gặp ở `AS / TEST / PK` (*Bóc màng bảo vệ ống kính/màn hình*, *Nạp Firmware*, *Gấp hộp & lót xốp*, *Cân trọng lượng kiểm thiếu phụ kiện*) — nâng tổng thư viện lõi lên **`~45–50` mẫu**.
2. **Mở rộng Từ điển Thuật ngữ Xưởng (`SHOP_FLOOR_TERM_DICT`) lên `~120+` mục** (tách thành dữ liệu sạch tại `moi/js/core/copilotKnowledgeData.js` và dùng chung trong `moi/js/core/clauseCompiler.js`):
   - Phủ 7 dòng sản phẩm (*Wi-Fi/RF, Camera, Chuông cửa, Bàn phím, Chuột, Nguồn Laptop, Nguồn AI*).
   - Hỗ trợ cột `aliasesVi[]` (từ dịch máy sai/dài hay gặp) ➔ `vi` chuẩn | `zh` (100% Giản thể `简体`) | `en` chuẩn.
   - Cho phép lưu từ điển bổ sung do kỹ sư thêm (`project.customGlossary` + đồng bộ IndexedDB `saveGlobalLibraryFromProject`).
3. **Bảng Luật Cắt Từ Thừa Tiếng Việt (`VI_FILLER_RULES`) & 6 Bộ Ví Dụ `Few-Shot`** (mỗi phiên `8–12` cặp ví dụ đặc trưng `Raw_VI ➔ Bảng 9 cột chuẩn`, gồm cả ca đa ảnh `P.1.1 / P.1.2`, ca có mã `PN`, ca có lực siết/cực tính, và ca ngoại lệ `CUSTOM`).

---

### Bước 2: Trình Trích TextBox, Dọn Rác & Bộ Khớp Tự Động Tầng 1 (`xlsxCopilotBridge.js` + `copilotLocalMatcher.js`)
Chạy **100% offline trên trình duyệt** bằng `moi/js/export/zipReader.js`:

1. **Trích xuất toàn bộ Floating TextBox (`<xdr:sp txBox="1">` và `<xdr:sp>` chứa `<xdr:txBody>`)**:
   - Duyệt toàn bộ Sheet trong `xl/workbook.xml` ➔ tìm `xl/worksheets/_rels/sheetN.xml.rels` ➔ đọc `xl/drawings/drawingM.xml`.
   - Gán khóa định danh bất biến cho từng TextBox: `BoxID = <SheetCode>_S<ShapeId>` (VD: `AS02_S14`).
   - Tự phân tách đoạn văn trong mỗi TextBox theo ngôn ngữ: nhận diện dòng `Raw_VI` (dựa trên dấu Tiếng Việt / quy tắc thứ tự dòng), đồng thời giữ lại `oldEn` và `oldZh` làm bản dự phòng cho các ô `CUSTOM`.
   - Tự suy ra `copilotTrack` (`SMT | HI | TU | AS | TEST | PK`) từ tên Sheet (cho phép kỹ sư đổi lại nhanh nếu tên Sheet đặt theo mã số kiểu `003-01-00_1` bằng cách quét thêm ô `Station.No` và `Station Description` ở vùng `I4`, `J4:M6`!).
2. **Tiền xử lý cơ học & Trích `Protected Tokens` (100% Regex)**:
   - Xóa tiền tố đánh số `^\s*\d+\s*[.)、]\s*`, gạch đầu dòng `^[-•▪]\s*`, ký hiệu `※`, mã vật tư dạng `PN` dài (`\b\d{5}-[A-Z0-9]{6,}\b`).
   - Tách vế đa ảnh khi gặp ranh giới `(P.\d+.\d+)` hoặc `（P.\d+.\d+）`.
   - Trích xuất tập **`Protected Tokens`** bắt buộc bảo toàn:
     - Mã ảnh: `P.\d+.\d+`
     - Mã vị trí mạch & ký hiệu đánh số: `CN\d+`, `J\d+`, `EC\d+(?:~EC?\d+)?`, `U\d+`, `R\d+`, `L\d+`, `①..⑫`
     - Thông số kỹ thuật định lượng: lực siết (`\d+(?:\.\d+)?(?:\s*±\s*\d+(?:\.\d+)?)?\s*kgf[·.]?cm`), nhiệt độ (`℃|°C`), điện áp (`VAC|VDC|kV`), thời gian (`\d+\s*s\b`), kích thước (`mm|cm`), số lượng (`\d+\s*(?:pcs|vít|con|cái|vị trí)`), cực tính (`+/-`, `(-)`, `Pin 1`).
3. **Bộ Chấm Điểm Tin Cậy Tầng 1 (`matchClauseLocally`)**:
   - Chỉ đối chiếu với các Label thuộc đúng `copilotTrack` (và `COMMON`).
   - Tính điểm khớp theo trọng số `viTriggers` + độ trùng khớp tham số (`toolSpec`, `polarity`, `locations`).
   - **4 Cờ Chặn An Toàn (`Safety Guards`)**: Tự động đẩy sang `NEED_COPILOT` nếu vướng bất kỳ cờ nào sau đây:
     1. `NEGATION_GUARD`: Câu chứa từ phủ định/cấm (`không dùng`, `không được`, `tránh`, `cấm`, `chỉ vặn tay`).
     2. `MULTI_ACTION_GUARD`: 1 vế đơn (không có `P.X.Y` tách giữa) dài `> 24` từ hoặc chứa `>= 2` cụm động từ thuộc 2 nhóm thao tác khác nhau.
     3. `LOW_MARGIN_GUARD`: Điểm cao nhất `< 85` hoặc chênh lệch giữa Top 1 và Top 2 `< 15` điểm (lưỡng lự).
     4. `NO_HIT_GUARD`: Không khớp từ khóa nào trong thư viện.
   - **Kết quả Tầng 1**:
     - Ô vượt qua cả 4 cờ ➔ đánh dấu **`AUTO_PASS`** (tự điền `Label_ID` + biến + biên dịch sẵn 3 ngôn ngữ).
     - Ô bị chặn ➔ đánh dấu **`NEED_COPILOT`**, tự chia vào bảng riêng theo 6 phiên (`Batch_SMT`, `Batch_HI`, `Batch_TU`, `Batch_AS`, `Batch_TEST`, `Batch_PK`), mỗi dòng đính kèm sẵn cột **`Top_5_Candidates`** (tối đa 5 `Label_ID` gần nhất).

---

### Bước 3: Gói Đào Tạo & Giao Thức 6 Phiên Copilot (`copilotPackExporter.js`)
Từ 1 nút xuất trong `MOIStudio`, sinh đồng bộ **6 gói chuyên biệt** (`Pack_SMT`, `Pack_HI`, `Pack_TU`, `Pack_AS`, `Pack_TEST`, `Pack_PK`) — hoặc tải gọn theo từng phiên cần dùng:

- **Tệp 1 — `01_Instructions_<TRACK>.md` (`< 2,500 ký tự`)**: Dán vào ô *Instructions* của Copilot Agent tương ứng (hoặc đầu Copilot Chat). Quy định 4 bước cứng:
  1. Chỉ đọc cột `Raw_VI` và ưu tiên chọn trong `Top_5_Candidates` hoặc danh sách Label thuộc đúng phiên `<TRACK>`.
  2. Nếu 1 `BoxID` chứa nhiều thao tác (nhiều `P.X.Y` hoặc 2 hành động tách biệt), tách thành nhiều dòng dùng chung `BoxID`.
  3. Bóc chính xác biến (`partName`, `locations`, `qty`, `polarity`, `toolSpec`, `PXY`), tuyệt đối không tự bịa số liệu hoặc làm mất `Protected Tokens`.
  4. Không chắc chắn hoặc thao tác dị biệt ➔ ghi `Label_ID = CUSTOM` và rút gọn câu Tiếng Việt ngắn nhất có thể vào cột `custom_vi`. Cấm dịch sang EN/ZH, cấm viết câu chào hay giải thích.
- **Tệp 2 — `02_Library_<TRACK>_VI.xlsx` (và bản `.md` bảng phẳng)**: Chỉ chứa Tiếng Việt (không mang rác EN/ZH vào ngữ cảnh Copilot), gồm 4 sheet sạch không gộp ô:
  - `01_Labels_<TRACK>`: `Label_ID | Tên ngắn VI | Từ khóa nhận diện | Không dùng cho (notFor) | Mẫu câu VI chuẩn`
  - `02_Polarity_Codes`: `Polarity_ID | Dấu hiệu nhận diện trong câu VI`
  - `03_Filler_Cut_VI`: Bảng cắt từ thừa Tiếng Việt cho ca `CUSTOM`
  - `04_Examples_<TRACK>`: `8–12` cặp mẫu `Raw_VI ➔ Bảng 9 cột đầu ra chuẩn`
- **Hợp đồng bảng đầu ra cố định 9 cột từ Copilot** (hỗ trợ cả Markdown Table copy từ Copilot Chat lẫn TSV/Excel copy-paste):

| BoxID | PXY | Label_ID | partName | locations | qty | polarity | toolSpec | custom_vi |
| :--- | :--- | :--- | :--- | :--- | :---: | :--- | :--- | :--- |
| `AS02_S14` | `P.1.1` | `ASM_CONNECT_CABLE` | `cáp loa` | `CN1` | `1` | `NONE` | | |
| `AS02_S14` | `P.1.2` | `ASM_FASTEN_SCREW` | `vít M2` | `①②` | `2` | `NONE` | `3.5±0.5 kgf·cm` | |

---

### Bước 4: Hợp Nhất, Khử Lặp Từ & Biên Dịch 3 Ngôn Ngữ (`clauseCompiler.js`)
- Dán gộp toàn bộ bảng trả về từ các phiên Copilot vào **1 khung nhận duy nhất** ➔ tự động hợp nhất theo khóa `BoxID` với kết quả `AUTO_PASS` của Tầng 1.
- Nâng cấp `moi/js/core/clauseCompiler.js`:
  - Thêm hàm **`dedupePhraseOverlap(sentence, lang)`**: Khử sạch lỗi trùng danh từ khi ghép biến vào khung câu (VD: `"đầu cáp dây cáp"` ➔ `"dây cáp"`, `"2 vít vít M2"` ➔ `"2 vít M2"`, `"螺丝M2螺丝"` ➔ `"M2螺丝"`, `"cable ribbon cable"` ➔ `"ribbon cable"`).
  - Ghép tự động nhiều dòng cùng `BoxID` thành `... (P.1.1). ... (P.1.2).` (hoặc `(P.1.1, P.1.2, P.1.3).` khi dùng chung 1 câu) theo đúng chuẩn `resolveActiveLangOrder(project.meta)`.
  - Với dòng `Label_ID = CUSTOM`: Dùng `custom_vi` của Copilot; dòng `EN / ZH` tự giữ bản cũ từ file VBA tool (hoặc cho kỹ sư sửa nhanh trực tiếp ngay trong bảng đối soát).

---

### Bước 5: Cổng Kiểm Lỗi Tự Động (`Rule-Based QA Gate`) & Vòng Tự Học
Chạy tự động bằng code thuần trên **100% số ô (cả Tầng 1 và Tầng 2)** trước khi cho phép xuất file `.xlsx`:

| Mã cờ QA | Mức độ | Quy tắc phát hiện (100% Code cứng) | Hành động hỗ trợ kỹ sư |
| :--- | :---: | :--- | :--- |
| `TOKEN_MISSING` | **ĐỎ** | Tập `Protected Tokens` của câu gốc có phần tử không xuất hiện trong câu sau rút gọn | Đánh dấu đậm Token bị mất, mở ô sửa trực tiếp tại chỗ |
| `INVALID_LABEL_ID` | **ĐỎ** | Copilot trả ra `Label_ID` không tồn tại trong Master Library | Gợi ý Top 3 Label gần nhất để bấm chọn lại 1 chạm |
| `VI_LEAK_IN_EN_ZH` | **VÀNG** | Regex phát hiện ký tự có dấu Tiếng Việt (`[àáạảãâ...đ]`) lọt vào câu `EN` hoặc `ZH` (gặp danh từ mới chưa có trong từ điển) | Hiện ô nhập nhanh bản dịch `EN / ZH` + nút **`+ Lưu vào Từ điển`** (tự biên dịch lại tức thì cho toàn bộ file!) |
| `TRAD_ZH_LEAK` | **VÀNG** | Phát hiện ký tự Phồn thể phổ biến (`線, 螺絲, 貼, 檢, 裝, 鎖, 電源, 標籤...`) lọt trong câu `ZH` | Tự đề xuất chuyển sang Giản thể chuẩn |
| `CUSTOM_REVIEW` | **VÀNG** | Ô thuộc nhánh `CUSTOM` (cần lướt kiểm tra bản dịch EN/ZH dự phòng) | Có nút **`+ Lưu thành Label mới`** để đẩy thẳng vào Master Library cho các model sau |
| `QA_PASS` | **XANH** | Vượt qua toàn bộ kiểm định | Tự duyệt, không cần chỉnh sửa |

---

### Bước 6: Ghi Đè XML Không Phá Hủy Vào File `.xlsx` Gốc (`Non-Destructive XML Injector`)
- Đọc toàn bộ entry gốc từ file `.xlsx` của VBA tool qua `zipReader.js`.
- Chỉ cập nhật các tệp `xl/drawings/drawing*.xml` có `BoxID` thay đổi:
  - Tìm đúng nút `<xdr:sp>` khớp `cNvPr/@id` ➔ thay duy nhất nội dung bên trong `<xdr:txBody>` bằng các đoạn `<a:p>` mới (`Times New Roman`, căn trái, `vertOverflow="overflow"`, `<a:normAutofit/>`, áp dụng `solveTextBoxFit` ước lượng cỡ chữ chống tràn theo kích thước neo `<xdr:from>`..`<xdr:to>`).
  - **Không sửa** `xl/media/*`, `xl/worksheets/*`, `xl/styles.xml`, khung in B4, dấu khoanh vùng, hay bảng BOM của file gốc.
- Đóng gói lại bằng `buildZipBlob` ➔ tải về tệp `<TenFileGoc>_MOI_Short.xlsx`.

---

## 5. Danh Mục Tệp Cần Tạo / Cập Nhật Trong `web-factory-cad`

| Tệp (tương đối từ `web-factory-cad/`) | Hành động | Vai trò |
| :--- | :--- | :--- |
| `moi/js/core/copilotKnowledgeData.js` | **Tạo mới** | Định nghĩa `COPILOT_TRACKS` (`SMT/HI/TU/AS/TEST/PK`), Từ điển thuật ngữ xưởng `~120+` mục, `VI_FILLER_RULES`, bộ `Few-Shot` theo 6 phiên và `Benchmark 20 Cases` |
| `moi/js/core/labelRegistry.js` | **Cập nhật** | Thêm nhóm `SMT`, gắn `copilotTrack`, `viTriggers`, `notFor` cho toàn bộ `45–50` Label; giữ 100% tương thích ngược 7 `STATION_FAMILIES` cũ |
| `moi/js/core/clauseCompiler.js` | **Cập nhật** | Dùng chung từ điển `~120+` mục (+ `project.customGlossary`), bổ sung `dedupePhraseOverlap()` khử lặp từ |
| `moi/js/core/copilotLocalMatcher.js` | **Tạo mới** | Tiền xử lý dọn rác, trích `Protected Tokens`, phân luồng 6 nhóm, chấm điểm Tầng 1 (`AUTO_PASS` vs `NEED_COPILOT` + Top 5 gợi ý), bộ parse bảng 9 cột từ Copilot và `Rule-Based QA Gate` |
| `moi/js/export/copilotPackExporter.js` | **Tạo mới** | Xuất tự động 6 gói chuyên biệt (`01_Instructions_<TRACK>.md`, `02_Library_<TRACK>_VI.xlsx`, `03_Playbook.md`) + `MOI_Copilot_Benchmark_20Cases.xlsx` |
| `moi/js/export/xlsxCopilotBridge.js` | **Tạo mới** | Trích Floating TextBox từ file `.xlsx` VBA tool (phân tích cả tên Sheet lẫn `I4/J4:M6`), xuất bảng `NEED_COPILOT` theo từng phiên, và ghi ngược `<xdr:txBody>` không phá hủy vào `.xlsx` gốc |
| `moi/js/ui/libraryWindow.js` & `moi/css/studio.css` | **Cập nhật** | Thêm Tab `Từ điển thuật ngữ` (tự thêm/sửa danh từ 3 ngôn ngữ) và Tab `Copilot Bridge` (Xuất 6 gói + Kéo-thả `.xlsx` ➔ Tầng 1 tự xử lý ➔ Copy bảng `NEED_COPILOT` cho từng phiên ➔ Dán kết quả ➔ Bảng đối soát `QA Gate` ➔ Xuất `.xlsx` hoàn chỉnh) |
| `moi/tests/verify_core_logic.mjs` | **Cập nhật** | Bổ sung các suite test cho: 6 `copilotTrack` & từ điển không trùng/không rỗng, `dedupePhraseOverlap`, Tầng 1 `AUTO_PASS` + 4 cờ `Safety Guards`, `QA Gate` (mất Token / lọt chữ Việt / Phồn thể), và kiểm thử vòng lặp đầy đủ `Trích .xlsx ➔ Hợp nhất Tầng 1+2 ➔ Ghi ngược .xlsx ➔ Audit XML` |

---

## 6. Quy Chuẩn Quản Trị & Cổng Kiểm Định Bắt Buộc Bên `web-factory-cad`

Khi triển khai bên phiên `ModelLayout` (`C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad`), bắt buộc thực hiện đúng quy trình trong [AGENTS.md](file:///C:/Users/dell/.gemini/antigravity/scratch/web-factory-cad/AGENTS.md):

1. **Chạy `--preflight` trước khi chỉnh sửa tệp** (kiểm tra danh sách tệp trong `tools/verify_agent_gate.py` nếu cần mở quyền sở hữu cho các tệp mới trong `moi/js/` dưới vai trò `manager`).
2. **Tuân thủ 6 Lằn Ranh Đỏ (Red Lines)**:
   - Không dùng đại từ nhân xưng tiếng Việt trong toàn bộ UI, thông báo, mã nguồn và tài liệu bên `web-factory-cad`.
   - Không sửa tay `github-web/*`, `js/lib/*`, không chạm vào bản sao lưu `../web-factory-cad-backup-20261217`, không tự ý `git push` khi chưa có chỉ định.
3. **Bộ lệnh nghiệm thu bắt buộc sau triển khai**:
   ```powershell
   cd "C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad"
   # 1. Kiểm tra cú pháp toàn bộ module MOI
   Get-ChildItem -Recurse -Filter '*.js' moi\js | ForEach-Object { node --check $_.FullName }
   # 2. Chạy toàn bộ bộ kiểm thử lõi MOI + Copilot Bridge + QA Gate
   node moi/tests/verify_core_logic.mjs
   # 3. Xác thực cổng governance 6 lớp của FactoryCAD Studio
   python tools/verify_agent_gate.py --role manager --strict-clones
   # 4. Đảm bảo bản build GitHub Pages thuần 3D vẫn tách sạch moi/ không lỗi cú pháp
   python tools/build_github_release.py
   Get-ChildItem -Recurse -Filter '*.js' github-web\js | ForEach-Object { node --check $_.FullName }
   ```

---

## 7. Mẫu Lệnh Khởi Động Cho Phiên Làm Việc Bên `ModelLayout`

Mở phiên trò chuyện mới với workspace đặt tại `C:\Users\dell\.gemini\antigravity\scratch\web-factory-cad` và dán trực tiếp yêu cầu sau:

> Đọc kỹ tài liệu bàn giao tại `C:\Users\dell\.gemini\antigravity\scratch\moi-studio\COPILOT_MOI_HANDOFF_FOR_LAYOUT.md` và `AGENTS.md`. Triển khai đầy đủ Hệ thống Thư viện Dùng chung & Phễu 2 Tầng rút gọn MOI (`Local Auto-Engine` xử lý trước 60–70% + xuất 6 gói Copilot chuyên biệt `SMT · HI · TU · AS · TEST · PK` chỉ đọc Tiếng Việt + hợp nhất biên dịch 3 ngôn ngữ VI/EN/ZH Giản thể + `Rule-Based QA Gate` + Trích/Ghi ngược Floating TextBox `.xlsx` không phá hủy) ngay trong phân hệ `web-factory-cad/moi/`. Triển khai cục bộ trên local (không `git push`), tuân thủ đầy đủ `--preflight`, 6 Lằn Ranh Đỏ và chạy trọn bộ kiểm định `moi/tests/verify_core_logic.mjs`, `verify_agent_gate.py` cùng kiểm chứng `build_github_release.py`.
