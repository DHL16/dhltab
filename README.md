# DHLtab

Extension DHLtab cho **Firefox** và **Edge**. Hiện có: khung phát hành (giai đoạn 0, đã chạy tốt) và **công cụ search thay Swift Selection Search** (giai đoạn S1, mục 9). Chưa có tính năng gom tab.

Giai đoạn 0 có mục đích **chứng minh đường phát hành chạy tốt**: cài một lần, tắt mở trình duyệt vẫn còn dữ liệu, cập nhật tự động, dùng được trên nhiều máy.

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


## 9. Giai đoạn S1: công cụ search (thay Swift Selection Search)

**Có gì:** bong bóng icon hiện khi bôi đen chữ; bảng công cụ (thêm, sửa, kéo đổi thứ tự, nhóm công cụ, dòng phân cách, Copy to clipboard, Open as link);
menu chuột phải “Search for...” xếp trong mục **DHLtab ▸**; phím tắt từng công cụ; danh sách chặn website; nhập/xuất file; **nhập file xuất của SSS**
(có xem trước và hoàn tác); đồng bộ qua Gist riêng tư. Mở cài đặt: nút “Mở cài đặt công cụ search” trên trang DHLtab, hoặc `about:addons` → DHLtab → Preferences.

### Cập nhật từ bản đang có
1. Giải nén **dhltab-s1-update.zip** vào đúng thư mục dự án `dhltab`, chọn **ghi đè** các file trùng. Gói này **không** chứa `config/release.json`, `docs/` và `.github/`, nên cấu hình GitHub của bạn được giữ nguyên.
2. Mở PowerShell trong thư mục dự án và chạy: `npm.cmd install` (cài thêm công cụ kiểm thử), rồi tùy chọn `npm.cmd test` (khoảng 96 bài test phải đạt).
3. Thử trước trên máy: `npm.cmd run build`, rồi nạp `dist\firefox\manifest.json` bằng “Load Temporary Add-on” (hoặc `dist\edge` bằng “Load unpacked” trên Edge).
   Nếu bạn đang cài bản đã ký của DHLtab thì tạm tắt nó đi để khỏi trùng.
4. Phát hành: `git add -A`, `git commit -m "S1: cong cu search"`, `git push`, `git tag v0.1.0`, `git push origin v0.1.0`.

**Quan trọng:** bản này **thêm quyền mới** (truy cập mọi trang web, menu chuột phải, ghi clipboard). Khi Firefox tự cập nhật, nó sẽ hiện thông báo xin quyền
ở biểu tượng menu (ba gạch) góc trên bên phải; bạn phải **cho phép** thì bản mới mới chạy. Edge cũng hỏi tương tự khi cập nhật.
Nếu thông báo này không hiện, vào `about:addons` → DHLtab → tab Permissions và bật quyền truy cập mọi trang web.

### Chuyển từ SSS sang DHLtab
1. Trong SSS: trang Options → mục “Storage & backup” → **Export options to file**. Giữ file đó.
2. Trong DHLtab: mở cài đặt công cụ search → “Lưu trữ và sao lưu” → **Nhập từ file…** → chọn file vừa xuất.
3. Xem bảng xem trước (số công cụ, nhóm, cài đặt chuyển được, cảnh báo) rồi bấm **Nhập**. Có thể bấm “Hoàn tác” ở đầu trang.
4. Kiểm tra bong bóng trên vài trang web.
5. **Tắt (hoặc gỡ) SSS** trong `about:addons` để khỏi hiện hai bong bóng cùng lúc.
6. Phím tắt “mở popup” và “bật/tắt popup” nằm ở trình duyệt, không đi theo file xuất. Đặt lại ở `about:addons` → bánh răng → “Manage Extension Shortcuts”.

### Danh sách kiểm tra bằng tay (những thứ máy chủ kiểm thử không thử được)
- [ ] Bôi đen chữ trên 5 trang khác nhau (báo, GitHub, Google, YouTube, một trang có iframe): bong bóng hiện đúng chỗ, icon hiện đủ
- [ ] Bấm chuột trái, giữa, phải vào một công cụ: mở đúng kiểu tab đã đặt
- [ ] Phím tắt công cụ (ví dụ G) khi đang bôi đen mà chưa hiện bong bóng, và khi đang gõ trong ô nhập (không được cướp phím)
- [ ] Menu chuột phải lên chữ đang chọn: thấy **DHLtab ▸ Search for “…” ▸** danh sách công cụ
- [ ] Công cụ kiểu nhóm (mở nhiều tab) mở đủ tab, tab đầu được chuyển tới
- [ ] Phím tắt “mở popup” hoạt động ngay cả trên trang nằm trong danh sách chặn
- [ ] Sửa công cụ ở máy 1, bấm “Đồng bộ ngay”; trên máy 2 bấm “Đồng bộ ngay”: dữ liệu về đủ
- [ ] Sau khi đồng bộ hoặc nhập nhầm, nút “Hoàn tác” ở đầu trang đưa về trạng thái trước

### Khác biệt trên Edge
- Menu chuột phải khi bôi đen chữ chỉ có một hành vi (như bấm trái); Edge không phân biệt chuột giữa/phải trong menu.
- Phím tắt toàn trình duyệt đổi ở `edge://extensions/shortcuts`.
- Mục “nhập công cụ có sẵn của trình duyệt” chưa có ở bản này (cả Firefox lẫn Edge).

### Chưa có ở S1 (sẽ làm ở S2)
Nút 🔎 nổi, popout hai phần có kết quả tìm trong DHLtab, bốn chế độ khi bôi đen, ghim bong bóng ở vị trí cố định, bảng ShortcutKey, nhập công cụ có sẵn của Firefox.
