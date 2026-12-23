# DHLtab (giai đoạn 0)

Khung dự án cho extension DHLtab trên **Firefox** và **Edge**. Giai đoạn này chưa có tính năng gom tab; mục đích là
**chứng minh đường phát hành chạy tốt**: cài một lần, tắt mở trình duyệt vẫn còn dữ liệu, cập nhật tự động, dùng được trên nhiều máy.

Bấm nút DHLtab trên toolbar sẽ mở trang kiểm tra: phiên bản đang chạy, lịch sử cập nhật, ô ghi chú thử để xem dữ liệu còn sau khi
khởi động lại, và sao lưu/khôi phục bằng file JSON (có hoàn tác).

## Cần có

- Node.js 22 trở lên và git
- Chạy một lần: `npm install`

## 1. Chạy thử nhanh (không cần tài khoản nào)

```
npm install
npm run build
```

- **Firefox:** mở `about:debugging#/runtime/this-firefox`, bấm “Load Temporary Add-on…”, chọn `dist/firefox/manifest.json`.
  Cách này **mất khi tắt Firefox**, chỉ để xem thử.
- **Edge:** mở `edge://extensions`, bật “Developer mode”, bấm “Load unpacked”, chọn thư mục `dist/edge`.

Để dùng lâu dài, hãy phát hành theo mục 2 đến 4.

## 2. Chuẩn bị một lần (đều miễn phí)

1. **GitHub:** tạo kho **công khai** (ví dụ tên `dhltab`) và đẩy mã này lên. Kho công khai là cần thiết để file cập nhật tải được mà không cần đăng nhập.
   Trong kho không có bí mật nào: khóa ký nằm trong “Secrets”, token Gist chỉ nằm trên máy bạn.
2. **Bật GitHub Pages:** Settings → Pages → Source: “Deploy from a branch”, Branch: `main`, thư mục `/docs`.
3. **Điền `config/release.json`:** `githubUser` (tên tài khoản GitHub) và `githubRepo` (tên kho).
   **Không đổi `geckoId` sau khi đã ký bản đầu tiên.** Đổi ID nghĩa là Firefox coi đây là một extension khác và dữ liệu cũ không còn.
4. **Khóa ký của Mozilla:** đăng nhập https://addons.mozilla.org/developers/addon/api/key/ , tạo khóa. Bạn sẽ có hai giá trị
   (JWT issuer và JWT secret). Trong kho GitHub: Settings → Secrets and variables → Actions → New repository secret:
   - `AMO_JWT_ISSUER` = JWT issuer
   - `AMO_JWT_SECRET` = JWT secret
5. **Edge:** tạo tài khoản nhà phát triển (miễn phí) tại Partner Center của Microsoft cho Edge Add-ons.

## 3. Phát hành bản đầu tiên (0.0.1)

```
git add -A
git commit -m "Giai đoạn 0"
git push
git tag v0.0.1
git push origin v0.0.1
```

Workflow “Release” sẽ: kiểm thử, đóng gói, ký bản Firefox, cập nhật `docs/updates.json` và `docs/download/`, tạo GitHub Release.
Theo dõi ở tab Actions của kho.

- **Firefox:** mở `https://<tài-khoản>.github.io/<kho>/` và bấm “Cài DHLtab cho Firefox”. Nếu Firefox chỉ tải file về:
  `about:addons` → bánh răng → “Install Add-on From File…” → chọn file đã tải.
- **Edge:** tải file `dhltab-edge-0.0.1.zip` trong GitHub Release, rồi trong Partner Center tạo extension mới và tải file lên.
  Ở phần Availability chọn chế độ **Hidden** (không hiện trong tìm kiếm của cửa hàng). Ở phần Properties, dán địa chỉ
  `https://<tài-khoản>.github.io/<kho>/privacy.html` làm chính sách quyền riêng tư. Gửi duyệt. Khi được duyệt, bạn có trang
  extension riêng; mở trang đó trên mỗi máy Edge để cài. Tên các mục trong Partner Center có thể khác chút tùy giao diện hiện hành.

## 4. Kiểm tra cập nhật tự động (bản 0.0.2)

1. Đổi `"version"` trong `package.json` thành `0.0.2`.
2. `git commit -am "Bản 0.0.2"`, `git push`, `git tag v0.0.2`, `git push origin v0.0.2`.
3. Edge: tải file zip mới trong Release lên Partner Center (mục Update), chờ duyệt.
4. Firefox: chờ khoảng một ngày, hoặc ép ngay: `about:addons` → bánh răng → “Check for Updates”.
5. Mở trang DHLtab: dòng “Đã tự cập nhật từ 0.0.1 lên 0.0.2” xuất hiện, và ghi chú thử bạn đã lưu vẫn còn nguyên.

Quy tắc phiên bản: mỗi lần phát hành **phải tăng số** (Mozilla và Microsoft đều từ chối phiên bản trùng hoặc thấp hơn). Dùng dạng `0.0.2`, `0.1.0`, `1.0.0`.

## 5. Ký bằng tay trên máy (không dùng GitHub Actions)

```
copy .env.example .env      (điền hai khóa vào .env, không commit)
npm run build:release
npm run sign:firefox        (cần WEB_EXT_API_KEY và WEB_EXT_API_SECRET trong môi trường)
npm run updates
git add docs && git commit -m "updates.json" && git push
```

## 6. Tiêu chí hoàn thành giai đoạn 0

- [ ] Cài bản 0.0.1 trên 2 máy (ít nhất một máy Firefox), nút DHLtab mở được trang kiểm tra
- [ ] Lưu ghi chú thử, tắt hẳn trình duyệt, mở lại: ghi chú còn
- [ ] Phát hành 0.0.2: Firefox tự cập nhật, lịch sử hiện “Đã tự cập nhật”, ghi chú vẫn còn
- [ ] Bản Edge được cửa hàng duyệt và cài được từ liên kết riêng (ghi lại thời gian chờ duyệt để biết nhịp phát hành)
- [ ] Xuất sao lưu JSON rồi nhập lại thành công, và nút “Hoàn tác lần nhập gần nhất” hoạt động

## 7. Xử lý sự cố

- **Ký thất bại, báo phiên bản đã tồn tại:** tăng số phiên bản rồi phát hành lại, không dùng lại số cũ.
- **Ký thất bại, báo lỗi manifest:** gửi nguyên văn thông báo lỗi, sẽ chỉnh `scripts/lib/manifest.mjs`.
- **Firefox không tự cập nhật:** kiểm tra mở được `https://<tài-khoản>.github.io/<kho>/updates.json` trên trình duyệt; kiểm tra Pages đã bật; kiểm tra phiên bản trong file lớn hơn phiên bản đang cài.
- **`npm run build:release` báo thiếu githubUser:** chưa điền `config/release.json`.
- **Lint có một cảnh báo về Firefox cho Android:** bình thường, DHLtab chỉ nhắm tới máy tính.

## 8. Lưu ý cho các giai đoạn sau

- Mỗi lần thêm **quyền mới** vào manifest, trình duyệt sẽ hỏi bạn xác nhận khi cập nhật (Firefox có thể tạm tắt extension cho đến khi bạn đồng ý). Quyền “truy cập mọi trang web” cho nút tìm kiếm sẽ là một lần như vậy.
- Mã trong `src/` được đưa nguyên vào gói, không qua bundler hay minify, nên dễ kiểm duyệt. Content script (nút tìm kiếm ở các giai đoạn sau) là script thường, không dùng được `import` trực tiếp, sẽ xử lý khi tới đó.

## Cấu trúc

```
src/                 mã nguồn extension (đưa nguyên vào gói)
  background.js      nút toolbar, ghi lịch sử cài đặt
  manager.*          trang kiểm tra / quản lý
  lib/adapter.js     khác biệt Firefox / Edge nằm ở đây
  lib/meta.js        lịch sử cài đặt, lượt mở
  lib/backup.js      sao lưu, nhập, hoàn tác
config/release.json  tên, ID Firefox, tài khoản và kho GitHub
scripts/             đóng gói, ký, tạo updates.json
test/                kiểm thử (npm test)
docs/                GitHub Pages: updates.json, file .xpi, chính sách quyền riêng tư
.github/workflows/   phát hành tự động khi đẩy tag vX.Y.Z
```
