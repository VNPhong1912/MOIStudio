# MOIStudio

**MOIStudio** — Hệ thống biên dịch tài liệu hướng dẫn thao tác sản xuất (**MOI — Manufacturing Operation Instruction**) và dàn trang tự động khổ B4/A4 dựa trên cấu trúc phân cấp **Station Label ➔ Step ➔ P.X.Y**.

## Tính năng cốt lõi

- **Tự động hóa MOI theo Nhãn công đoạn (`Station Label` & `Action Label`)**:
  - Hỗ trợ 7 họ công đoạn điện tử (`Input`, `HI / DIP`, `Wave Solder`, `VI / Touch-up`, `Assembly`, `Test`, `Packing`).
  - Phân cấp đa ảnh con trong một bước (`P.1.1`, `P.1.2`...), tự động nối câu và đánh lại chỉ mục khi gộp, tách hoặc đảo thứ tự bước.
- **Cửa sổ Thư viện Nội dung & Bản dịch độc lập (`Việt · Trung · Anh`)**:
  - Mở dưới dạng cửa sổ nổi riêng hoặc tách hẳn thành cửa sổ trình duyệt độc lập (`library.html`) đồng bộ trực tiếp qua `BroadcastChannel` + `IndexedDB`.
  - Bảng chỉnh sửa trực tiếp 3 cột `Tiếng Việt (VI)` · `Tiếng Trung (ZH)` · `Tiếng Anh (EN)` kèm thanh chèn biến phối hợp hệ thống (`{locations}`, `{partCode}`, `{partName}`, `{qty}`, `{polarityText}`, `{toolName}`, `{toolSpec}`).
- **Khoanh vùng vị trí trực tiếp trên ảnh PCB / Lắp ráp**:
  - Khoanh vùng nhập vị trí (`CN1`, `EC2`...), đánh số thứ tự `①→②→③`, kính lúp phóng đại chi tiết và nhãn `OK / NG`, tự động đồng bộ xuống bảng `Tools & BOM` ở đáy trang.
- **Hoạt động 100% Offline / Static Web & Xuất `.xlsx` chuẩn OpenXML**:
  - Không phụ thuộc backend hay thư viện ngoài; xuất trực tiếp file `.xlsx` khổ B4 ngang có nhúng ảnh đã kết xuất nhãn `P.X.Y` và in PDF B4.
