# Cẩm Nang Tự Vận Hành & Giải Phẫu Hệ Thống `MOIStudio`
*(Tài liệu độc lập cho chủ sở hữu hệ thống — có thể tự vận hành, sao lưu, khắc phục sự cố và tự chỉnh sửa cơ bản hoàn toàn không cần AI hay hỗ trợ IT)*

---

## PHẦN 1: BẢN CHẤT HỆ THỐNG — CHẠY NHỜ THỨ GÌ?

Hiểu một cách ngắn gọn nhất: **`MOIStudio` không có máy chủ (Backend), không dùng cơ sở dữ liệu ngoài, không dùng thư viện trả phí và không gọi bất kỳ API AI nào.**

Hệ thống chỉ gồm 3 thành phần cơ bản chạy trực tiếp trên trình duyệt web (Chrome / Edge):
1. **HTML + CSS** (`index.html`, `library.html`, `css/studio.css`): Tạo giao diện hiển thị tờ MOI khổ B4 và các khay công cụ.
2. **JavaScript thuần (ES Modules trong thư mục `js/`)**: Đóng vai trò giống hệt bộ macro VBA nhưng chạy trong trình duyệt — tự ghép câu 3 ngôn ngữ, tự xếp ảnh/TextBox, tự vẽ khung khoanh/kính lúp, và tự nén file `.xlsx` (bản chất `.xlsx` là một file `.zip` chứa các file văn bản `.xml` + ảnh `.png`).
3. **Bộ nhớ cục bộ của trình duyệt (`IndexedDB` & `localStorage`)**: Lưu tự động dự án đang làm, ảnh đã tải lên, thư viện câu dịch tự sửa, và khung `.xlsx` mẫu công ty ngay trên ổ cứng máy tính đang dùng.

> **Lợi ích lớn nhất**: Chỉ cần chép trọn thư mục `moi-studio` vào USB hoặc đẩy lên GitHub Pages là dùng được vĩnh viễn ở bất kỳ đâu, không bao giờ hết hạn bản quyền và không sợ lộ dữ liệu công ty ra mạng ngoài.

---

## PHẦN 2: CÁCH KHỞI CHẠY & SAO LƯU DỮ LIỆU

### 2.1. Ba cách chạy hệ thống
> **Lưu ý quan trọng**: Không mở bằng cách nháy đúp thẳng vào tệp `index.html` (địa chỉ `file:///...`) vì trình duyệt Chrome/Edge chặn nạp các tệp JavaScript Module ở chế độ `file://` (sẽ ra màn hình trắng hoặc không bấm được nút). Luôn mở qua giao thức `http://` hoặc `https://` theo một trong 3 cách sau:

1. **Chạy trên máy cá nhân (Nhanh nhất — 1 nháy đúp)**:
   - Nháy đúp vào tệp `chay-moi-studio.bat` trong thư mục `moi-studio`.
   - Tệp này tự khởi động máy chủ tĩnh mini `server.py` tại cổng `8095` và tự mở trình duyệt tại địa chỉ `http://127.0.0.1:8095`.
   - Khi dùng xong, chỉ cần đóng cửa sổ đen Command Prompt.
2. **Chạy trên máy không cài Python (dùng Node.js hoặc VS Code)**:
   - Mở Terminal tại thư mục `moi-studio` và chạy: `npx serve -l 8095` (hoặc cài extension *Live Server* trong VS Code rồi bấm *Go Live*).
3. **Chạy trực tuyến không cần cài gì (GitHub Pages)**:
   - Mở trực tiếp đường dẫn trang web tĩnh đã xuất bản từ kho GitHub `VNPhong1912/MOIStudio` trên trình duyệt (vẫn chạy 100% cục bộ trong RAM trình duyệt máy đang mở, dữ liệu và ảnh không bị gửi đi đâu).

### 2.2. Dữ liệu được lưu ở đâu & Cách bảo vệ khỏi mất dữ liệu
- Mọi thao tác được **tự động lưu sau 0.35 giây** vào 2 ngăn bộ nhớ của trình duyệt:
  - **`IndexedDB` (`MOIStudioDB`)**: Lưu dự án đang mở (kèm ảnh), thư viện 3 ngôn ngữ tùy chỉnh, khay ảnh Input, và khay Clipboard.
  - **`localStorage`**: Lưu giao diện Sáng/Tối (`moi_studio_theme`) và khung Excel mẫu công ty (`moi_excel_template_v1`).
- **Khi nào có nguy cơ mất dữ liệu?** Khi xóa toàn bộ lịch sử/dữ liệu duyệt web (*Clear browsing data / Site data*), cài lại Windows, hoặc chuyển sang máy tính khác.
- **Thói quen an toàn bắt buộc**: Sau khi làm xong 1 model hoặc chỉnh sửa nhiều trong Thư viện, bấm **Cài đặt (⚙️) ➔ Xuất JSON** để tải về 1 tệp `.json` dự phòng (tệp này chứa trọn vẹn dự án + ảnh + khay Input + Clipboard + Thư viện tùy chỉnh). Khi sang máy khác chỉ cần bấm **Cài đặt (⚙️) ➔ Mở JSON** là khôi phục nguyên trạng 100%.

---

## PHẦN 3: HƯỚNG DẪN SỬ DỤNG THỰC CHIẾN TỪ A ĐẾN Z

### 3.1. Bố cục 5 vùng trên màn hình
1. **Thanh trên cùng (Lưu trình dây chuyền & Tiện ích)**:
   - Bên trái/giữa: Hàng thẻ ngang các công đoạn (`IN1`, `DIP1`, `VI1`, `A1`, `A2`...) như các sheet Excel. Bấm `+` để thêm trạm mới, kéo thả để đổi thứ tự trạm, chuột phải vào thẻ trạm để đổi tên / nhân bản / copy / xóa.
   - Góc trên bên phải: `Undo / Redo` ➔ `Thư viện (3 ngôn ngữ)` ➔ `Chuyển Day/Night` ➔ `Nạp khung Excel mẫu (.xlsx)` ➔ `Cài đặt (⚙️)` ➔ `Nút tỷ lệ Cân bằng chuyền (VD: 88.5% — bấm để xuất Excel Line Balance)` ➔ `Nút .XLSX (xuất bộ MOI khổ B4)`.
2. **Khay bên trái (Kho ảnh Input dùng chung)**:
   - Kéo thả toàn bộ ảnh chụp ngoài chuyền vào đây. Ảnh trong khay có thể dùng cho nhiều công đoạn; di chuột vào sẽ phóng to xem trước; có nút thu gọn để rộng chỗ làm việc.
3. **Vùng giữa (Trang MOI khổ B4 trực quan)**:
   - Hiển thị trực tiếp tờ MOI chuẩn `A1:S55`.
   - **Nháy đúp trực tiếp** vào ô `Model`, `FG PN`, `Doc.No`, `Ver`, `Station.No`, `Station Description`, `HC`, `C.T(Sec)`, `History Update`, `Prepared by / Approved by` để sửa thẳng ngay trên tờ MOI.
   - **Nháy đúp trực tiếp** vào bất kỳ ô **TextBox** nào để sửa câu chữ thủ công khi cần.
4. **Khay bên phải (2 Tab: Công cụ & Clipboard)**:
   - **Tab Công cụ**: Hiện khi bấm chuột trái vào 1 ảnh — chọn nhanh 2 Label gợi ý theo nhóm công đoạn hoặc chọn trong danh sách đầy đủ, nhập Vị trí (`Location`), Số lượng (`Qty`), Cực tính (`Polarity`), Dụng cụ (`Tool/Spec`), Mã liệu (`BOM PN` — chỉ đưa xuống bảng BOM đáy trang, không ghi vào ô thao tác), C.T. thủ công.
   - **Tab Clipboard**: Lưu tạm các ảnh đã khoanh/chỉnh sẵn để kéo thả sang trạm khác tái sử dụng.
5. **Thanh dưới đáy (Thanh thẻ ảnh kéo-thả)**:
   - Hiển thị gọn từng ảnh trong công đoạn dưới dạng thẻ `Step 1`, `Step 2`, `P.1.1`, `P.1.2`, `OK`, `NG`.

### 3.2. Quy trình 6 bước lập 1 bộ MOI hoàn chỉnh
1. **Bước 1 — Thiết lập chung (Chỉ làm 1 lần đầu)**:
   - Mở **Cài đặt (⚙️)**: Chọn thứ tự bật/tắt ngôn ngữ theo kiểu Meanee (*bật ngôn ngữ nào trước thì in dòng đó trước*, ví dụ `VI ➔ EN ➔ ZH`), bật/tắt biểu tượng `ESD / RoHS / PPE`, tải logo công ty (nếu có).
   - **Nạp khung Excel chuẩn công ty (rất nên làm 1 lần trên máy công ty)**: Kéo thả trực tiếp file `.xlsx` MOI chuẩn đang in đẹp 1 trang B4 ở công ty thả thẳng vào màn hình MOIStudio (hoặc bấm biểu tượng **Khung bảng tính** trên góc phải). Hệ thống tự ghi nhớ vĩnh viễn khung cột/dòng/lề/cỡ giấy đó để lần xuất sau in ra khớp 100% 1 trang.
2. **Bước 2 — Dựng lưu trình trạm**:
   - Tạo danh sách công đoạn trên thanh trên cùng theo đúng tên thực tế (`IN1`, `HI1`, `DIP1`, `VI1`, `A1`, `FT1`, `PK1`...). Hệ thống tự đoán nhóm công đoạn (`INPUT`, `HI_DIP`, `VI_TU`, `ASSEMBLY`, `TEST`, `PACKING`) dựa trên tiền tố tên trạm để gợi ý đúng Label thao tác.
3. **Bước 3 — Kéo ảnh vào trang MOI**:
   - Kéo ảnh từ khay Input bên trái thả vào giữa tờ MOI (*kéo trước xếp trước*).
4. **Bước 4 — Gắn nhãn & Đánh dấu lên ảnh**:
   - **Bấm chuột phải thẳng vào ảnh** để mở Menu nhanh đầy đủ (không phải cuộn):
     - Chọn Label thao tác (2 gợi ý hàng đầu + dropdown đầy đủ + trạng thái **Trống `∅`** để ẩn chữ).
     - Bật công cụ đánh dấu bằng biểu tượng:
       - **Con trỏ**: Chọn, kéo di chuyển hoặc bấm `Delete` xóa từng dấu khoanh/số đã vẽ.
       - **Hình vuông (Khoanh vùng)**: Bấm lần 1 = nét liền, bấm lần 2 = nét đứt, `Esc` để tắt. Khi khoanh xong hiện ô điền vị trí (`CN1`, `EC1`...) tự đồng bộ vào câu văn.
       - **Số tròn (1, 2, 3...)**: Bấm lên ảnh để gắn thứ tự thao tác.
       - **Kính lúp**: Bấm nhiều lần để tăng cỡ phóng to (tối đa 3 cấp), `Esc` để tắt.
       - **Cắt ảnh (Crop)** & **Xoay 90°** (hoặc bấm phím **`R`**).
       - Gắn trạng thái **`OK`** (nhãn góc xanh lá) hoặc **`NG`** (nhãn góc đỏ).
5. **Bước 5 — Gộp / Tách Step & Xóa TextBox**:
   - **Gộp nhiều ảnh chung 1 Step (`P.1.1`, `P.1.2`...)**: Kéo 1 thẻ ảnh ở thanh dưới đáy đè giữ lên thẻ ảnh khác khoảng `0.45 giây` (khi viền phát sáng thì thả ra). Ảnh giữ nguyên kích thước, chỉ gộp/kéo dài TextBox bên dưới và tự sinh `P.X.1`, `P.X.2`.
   - **Gộp cụm `OK/NG` với nhóm chính**: Kéo tay cầm nhóm `#` hoặc thẻ `OK/NG` đè giữ lên Step chính ➔ `OK/NG` xếp vào ô ảnh (tối đa 4 ảnh nhỏ/ô) và TextBox của nhóm chính tự kéo dài che phủ đáy cả cụm.
   - **Tách ảnh ra thành Step độc lập**: Nhấn giữ `0.5 giây` vào thẻ ảnh đang nằm trong cụm ở thanh dưới đáy.
   - **Xóa bỏ TextBox bên dưới (chỉ giữ ảnh)**: Bấm chọn khung TextBox rồi bấm phím **`Delete`** (hoặc bấm nút `✕` góc trên phải TextBox, hoặc chọn trạng thái `∅` trong Menu). Khi nhóm có 3 ảnh mà chỉ giữ lại 1 TextBox, TextBox tự kéo dài dưới cả 3 ảnh và tự gắn tham chiếu cuối câu `(P.1.1, P.1.2, P.1.3)`.
6. **Bước 6 — Xuất kết quả**:
   - Bấm **`.XLSX`**: Tải bộ file MOI nhiều sheet (mỗi trạm 1 sheet, tự tách trang `1/2`, `2/2` nếu vượt quá `10` ô/trang) với Floating TextBox chỉnh sửa được trực tiếp trong Excel.
   - Bấm **nút tỷ lệ `%` (VD `88.5%`)**: Tải file **Line Balance `.xlsx`** chuẩn `Times New Roman 11pt` gồm 2 Sheet (`LineBalance` có Biểu đồ cột phân màu + công thức sống & `Time_Study` bấm giờ `T1–T5` + định mức Tool/Jig theo OP).

### 3.3. Bảng Phím Tắt Nhanh
| Phím / Thao tác | Tác dụng |
| :--- | :--- |
| **`R`** | Xoay ảnh đang chọn `90°` theo chiều kim đồng hồ (giữ khớp tọa độ vùng khoanh) |
| **`Esc`** | Hủy công cụ đang vẽ (Khoanh / Số / Kính lúp / Crop) về lại con trỏ chọn |
| **`Delete` / `Backspace`** | Xóa dấu khoanh/pin đang chọn trên ảnh, **hoặc** xóa khung TextBox đang được chọn |
| **`Ctrl + Z` / `Ctrl + Y`** | Hoàn tác / Làm lại toàn cục (nhớ tối đa 35 bước) |
| **`Ctrl + C` / `Ctrl + X` / `Ctrl + V`** | Sao chép / Cắt / Dán ảnh (kèm đủ thuộc tính, dấu khoanh, label) hoặc cả công đoạn |
| **`Ctrl + Cuộn chuột`** | Phóng to / thu nhỏ tờ MOI giữa màn hình |
| **Chuột phải vào ảnh** | Mở menu nhanh ngay tại vị trí ảnh |
| **Nháy đúp ô tiêu đề / TextBox** | Sửa chữ trực tiếp trên tờ MOI |

---

## PHẦN 4: GIẢI PHẪU 7 LOGIC LÕI BÊN TRONG HỆ THỐNG

Phần này giải thích rõ **hệ thống suy nghĩ và tính toán bằng công thức nào** để có thể kiểm soát hoặc giải thích lại cho người khác (kể cả khi bàn giao cho IT):

```mermaid
flowchart LR
  U["1. Đầu vào của IE<br/>Ảnh + Tên trạm + Label + Tham số"] --> S["2. schema.js<br/>Đánh số STEP / P.X.Y / OK-NG"]
  S --> C["3. clauseCompiler.js<br/>Tra labelRegistry.js ghép câu VI/ZH/EN"]
  S --> B["4. bomAggregator.js<br/>Gom bảng Tool & BOM 2 cột"]
  S --> LB["5. lineBalance.js<br/>Tính C.T, UPH, UPPH, LOB%"]
  C --> L["6. layoutSolver.js<br/>Xếp 1..5 / 6..10 ô & đo chống tràn chữ"]
  B --> L
  L --> K["7. imageBaker.js<br/>Nướng ảnh 1:1 + dấu khoanh + nhãn góc"]
  K --> X1["8A. xlsxExporter.js<br/>Đóng gói MOI .xlsx (kèm khung mẫu công ty)"]
  LB --> X2["8B. lineBalanceExporter.js<br/>Đóng gói Line Balance .xlsx (Công thức + Biểu đồ)"]
```

### Logic 1: Cây phân cấp `Station ➔ Step ➔ SubMedia` (`js/core/schema.js`)
- Một dự án (`Project`) gồm danh sách công đoạn (`stations[]`).
- Mỗi công đoạn gồm danh sách bước (`steps[]`).
- Mỗi bước gồm 1 hoặc nhiều ảnh con (`subItems[]`).
- Hàm `reindexProject()` tự động đánh lại nhãn góc mỗi khi thêm/xóa/gộp/tách:
  - Bước có **1 ảnh chính**: Góc trái `STEP X`, góc phải trống.
  - Bước có **≥ 2 ảnh chính**: Ảnh đầu góc trái `STEP X` + góc phải `P.X.1`; ảnh 2..K góc trái trống + góc phải `P.X.2`..`P.X.K`.
  - Ảnh **`OK` / `NG`**: Góc trái trống, góc phải `OK` (xanh lá) hoặc `NG` (đỏ), **không bao giờ ăn mất số thứ tự `STEP X`** của thao tác chính.

### Logic 2: Thư viện & Biên dịch câu điều kiện (`js/core/labelRegistry.js` + `js/core/clauseCompiler.js`)
- Mỗi Label trong thư viện lưu 3 mẫu câu `vi`, `zh`, `en` với các biến điều kiện dạng `{?location:tại vị trí {location}}`, `{?qty:({qty} pcs)}`, `{?polarity:, đúng chiều {polarity}}`, `{?tool: bằng {tool}}`.
- Khi biên dịch:
  - Biến nào **có dữ liệu** thì tự điền vào đúng ngữ pháp cả 3 tiếng; biến nào **bỏ trống** thì cụm đi kèm biến mất sạch sẽ (không bao giờ để sót dấu phẩy thừa hay khoảng trắng kép).
  - **Không bao giờ** sinh số thứ tự `1. 2. 3.`, không sinh dòng chú ý đỏ `※`, và **cố tình bỏ qua `partCode`** trong TextBox thao tác (`partCode` chỉ chảy vào `bomAggregator.js` để in ở bảng BOM đáy trang).
  - Nếu 1 Step có nhiều ảnh chính cùng có nội dung: tự ghép thành `<Thao tác 1> (P.1.1). <Thao tác 2> (P.1.2).`.
  - Nếu 1 Step có nhiều ảnh nhưng các ảnh phụ đặt trạng thái Trống (`EMPTY_TEXT`): giữ nội dung duy nhất và gắn đuôi `(P.1.1, P.1.2, P.1.3).`.

### Logic 3: Bố cục tuần tự 1..10 ô & Chống khuất chữ (`js/core/layoutSolver.js`)
- Mỗi trang MOI chứa tối đa **10 ô** (`MAX_CELLS_PER_PAGE = 10`, `MAX_COLS_PER_ROW = 5`).
- Nếu trạm có **1..5 ô**: Xếp toàn bộ trên **1 hàng ngang duy nhất** để phóng to ảnh hết cỡ; TextBox bên dưới tự giãn chiều cao xuống khoảng trắng còn trống để chứa trọn văn bản ở cỡ `11pt`.
- Nếu trạm có **6..10 ô**: Tự chuyển sang **2 hàng × 5 cột**, ô `1..5` ở hàng 1 từ trái sang phải, ô `6..10` bắt đầu từ cột 1 hàng 2 từ trái sang phải.
- **Thuật toán chống khuất chữ 2 lớp**:
  1. Đo ngắt dòng theo **nguyên từ** (tiếng Việt/Anh) và **từng ký tự** (tiếng Trung) trong `measureWrappedTextHeightPt()` ➔ nếu đoạn 3 ngôn ngữ quá dài, tự giãn khung TextBox hoặc hạ cỡ chữ mượt từ `11pt` xuống tối thiểu `7.0pt` (`solveTextBoxFit()`).
  2. Trên Web có thêm `fitLiveDomTextBoxes()` đo trực tiếp chiều cao hiển thị thực tế; trong Excel gắn thẻ OpenXML `vertOverflow="overflow"` + `<a:normAutofit/>`.
- Khi trạm không có Tool/BOM: Ẩn hoàn toàn bảng đáy, mở rộng vùng trắng chứa ảnh xuống hết dòng `54`.

### Logic 4: Bảo toàn tỷ lệ ảnh `1:1` khi xuất Excel (`js/export/imageBaker.js` + `js/export/xlsxExporter.js`)
- Trong Excel, tọa độ ảnh được neo theo ô (cột/dòng), nếu nướng ảnh theo 1 kích thước cố định thì ảnh vuông sẽ bị kéo dẹt thành chữ nhật.
- Hàm `computeIsotropicSlotBakeSize()` tính kích thước vật lý chính xác bằng đơn vị `point` của từng ô trên trang Excel (kể cả khi 19 cột `A..S` có độ rộng không bằng nhau!), sau đó tạo ảnh `.png` có đúng tỷ lệ chiều rộng/chiều cao đó và vẽ ảnh gốc theo kiểu `contain` giữ nguyên tỷ lệ `1:1`. Nhờ vậy ảnh vuông ngoài đời vào Excel vẫn vuông tuyệt đối.

### Logic 5: Đọc & Sao chép 1:1 khung Excel công ty (`js/export/zipReader.js` + `js/export/xlsxTemplateParser.js`)
- File `.xlsx` thực chất là tệp nén ZIP chứa các tệp XML (`xl/workbook.xml`, `xl/styles.xml`, `xl/worksheets/sheet1.xml`, `xl/drawings/drawing1.xml`).
- Khi kéo thả file `.xlsx` mẫu công ty vào Web:
  - `zipReader.js` giải nén trực tiếp trong trình duyệt bằng API gốc `DecompressionStream('deflate-raw')` (không cần thư viện ngoài).
  - `xlsxTemplateParser.js` trích xuất đúng **6 thông số quyết định việc in đúng 1 trang của Excel**:
    1. **Font chuẩn `Normal (fontId=0)`** trong `xl/styles.xml` (vì Excel dùng độ rộng chữ số `'0'` của Font 0 để tính chiều rộng vật lý mọi cột!).
    2. **Độ rộng riêng lẻ của từng cột `A..S`** (`<cols>`).
    3. **Chiều cao từng dòng `1..55/56`** (`<row ht>`).
    4. **Vùng in gốc** (`_xlnm.Print_Area`).
    5. **Thiết lập trang in** (`<pageSetup>`: mã khổ giấy `paperSize`, `scale`, `fitToPage`, `DPI`, xóa an toàn liên kết `r:id` của driver máy in cũ để tránh lỗi mở file).
    6. **Lề & căn giữa** (`<pageMargins>`, `<printOptions>`) cùng cỡ chữ mặc định của TextBox trong file mẫu.
  - Khi bấm xuất `.XLSX`, `xlsxExporter.js` sao chép nguyên xi toàn bộ 6 thông số trên rồi mới đổ ảnh và TextBox vào đúng khung.

### Logic 6: Công thức Cân bằng chuyền (`js/core/lineBalance.js` + `js/export/lineBalanceExporter.js`)
Mọi công thức trên Web và trong file Excel xuất ra khớp nhau tuyệt đối theo chuẩn **EMS HC-Weighted**:
- **Thời gian chuẩn trạm**: $\text{Std. C.T.} = \text{Obs. C.T.} \times (1 + \text{Allowance \%})$ (mặc định `Allowance = 0%`, có thể sửa ngay trong ô xanh trên Excel thành `5%–10%`).
- **Nhịp thực tế theo người**: $\text{Eff. C.T.} = \frac{\text{Std. C.T.}}{\text{OP (HC)}}$
- **Trạm cổ chai (Bottleneck)**: $\text{Bottleneck C.T.} = \max(\text{Eff. C.T.}_i)$
- **Sản lượng lý thuyết theo giờ**: $\text{Line UPH} = \lfloor \frac{3600}{\text{Bottleneck C.T.}} \rfloor$, $\text{Effective UPH} = \text{Line UPH} \times \text{Line Eff.\%}$
- **Hiệu suất nhân lực**: $\text{Direct UPPH} = \frac{\text{Line UPH}}{\text{Direct OP}}$, $\text{Total UPPH} = \frac{\text{Line UPH}}{\text{Direct OP} + \text{Indirect OP}}$
- **Hiệu suất cân bằng chuyền (LOB %)**:
  $$\text{LOB \%} = \frac{\sum \text{Std. C.T.}_i}{\text{Direct OP} \times \text{Bottleneck C.T.}}, \qquad \text{Balance Loss \%} = 1 - \text{LOB \%}$$
- **Thời gian tổn thất từng trạm**: $\text{Loss Time}_i = (\text{Bottleneck C.T.} - \text{Eff. C.T.}_i) \times \text{OP}_i$
- **Số người cần thiết theo Takt**: $\text{Req. OP}_i = \lceil \frac{\text{Std. C.T.}_i}{\text{Target Takt}} \rceil$
- **Liên kết 2 Sheet sống trong Excel**: Sửa thời gian bấm giờ `T1–T5` ở Sheet `Time_Study` ➔ tự nhảy `Obs. C.T.` ➔ tự nhảy `LineBalance` ➔ tự nhảy Biểu đồ cột phân màu ➔ sửa `OP` trên `LineBalance` tự nhảy số lượng Tool/Jig cần chuẩn bị trên `Time_Study`.

### Logic 7: Sơ đồ tự chỉnh sửa nhanh bằng tay (Không cần AI)
Nếu sau này muốn tự thay đổi vài thông số cố định trong mã nguồn (chỉ cần mở bằng Notepad / VS Code, sửa số rồi lưu lại và bấm `F5` trên trình duyệt):

| Muốn tự sửa cái gì? | Mở đúng tệp này | Tìm từ khóa này để sửa |
| :--- | :--- | :--- |
| Thêm/sửa câu mẫu 3 ngôn ngữ mặc định | `js/core/labelRegistry.js` | `BUILTIN_ACTION_LABELS` *(hoặc sửa trực tiếp trong cửa sổ Thư viện ngay trên Web, không cần chạm code)* |
| Đổi tên hãng (`LITEON®`), mã tài liệu mặc định, Takt Time mặc định | `js/core/schema.js` | `export function createProject` (`brandText`, `docNoPrefix`, `taktTimeSec`) |
| Đổi số ảnh tối đa 1 trang (`10`) hoặc số cột 1 hàng (`5`) | `js/core/layoutSolver.js` | `MAX_CELLS_PER_PAGE`, `MAX_COLS_PER_ROW`, `MAX_OK_NG_PER_CELL` |
| Đổi hiệu suất chuyền mặc định (`85%`) của Line Balance | `js/core/lineBalance.js` | `lineEfficiency` (`0.85`) |
| Đổi cỡ chữ / màu bảng / ngưỡng tô màu Line Balance | `js/export/lineBalanceExporter.js` | `buildLineBalanceStylesXml` và chuỗi `"COMBINE?"` (`0.65`) |
| Đổi cổng chạy cục bộ (`8095`) nếu trùng cổng máy tính | `chay-moi-studio.bat` | Sửa số `8095` thành số khác (VD `8099`) |

---

## PHẦN 5: XỬ LÝ SỰ CỐ THƯỜNG GẶP (KHÔNG CẦN IT HAY AI)

| Hiện tượng | Nguyên nhân | Cách xử lý tự làm trong 30 giây |
| :--- | :--- | :--- |
| **Mở `index.html` bị trắng trang / nút không bấm được** | Mở trực tiếp qua `file://` thay vì `http://` | Đóng tab đó, nháy đúp `chay-moi-studio.bat` rồi dùng ở địa chỉ `http://127.0.0.1:8095`. |
| **Xuất MOI `.xlsx` mang in bị tách ra 2–4 trang B4** | Khung mặc định khác độ rộng cột hoặc Font `Normal` của máy in công ty | Kéo thả chính file `.xlsx` mẫu đang in chuẩn 1 trang ở công ty thả thẳng vào trang MOIStudio (1 lần duy nhất) rồi bấm xuất lại `.XLSX`. |
| **Chuyển máy tính không thấy dự án & thư viện cũ** | Dữ liệu nằm trong bộ nhớ trình duyệt máy cũ | Ở máy cũ bấm **Cài đặt (⚙️) ➔ Xuất JSON**, chép tệp `.json` sang máy mới ➔ bấm **Mở JSON**. |
| **Ứng dụng bị đơ hoặc dữ liệu thử nghiệm bị rối** | Dữ liệu lưu tạm trong IndexedDB bị đầy ảnh quá nặng | Bấm **Cài đặt (⚙️) ➔ Dự án mới (trống)**; hoặc bấm `F12` ➔ tab **Application** ➔ **Storage** ➔ **Clear site data** rồi tải lại trang `F5` (nhớ xuất JSON sao lưu trước khi xóa). |
| **Muốn kiểm tra hệ thống sau khi tự sửa tay 1 dòng code** | Cần chắc chắn không gõ nhầm dấu ngoặc/cú pháp | Mở PowerShell tại thư mục `moi-studio` và chạy: `node tests/verify_core_logic.mjs` — nếu hiện `ALL 16 ISO B4 A1:S54 SUITES PASSED CLEANLY!` nghĩa là toàn bộ logic lõi vẫn hoạt động hoàn hảo 100%. |
