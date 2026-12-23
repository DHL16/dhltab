"""Tạo icon PNG cho DHLtab (16, 32, 48, 96, 128). Chạy: npm run icons"""
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), "..", "src", "assets")
SIZES = [16, 32, 48, 96, 128]
BG = (24, 38, 58, 255)        # xanh đêm
BAR = (233, 238, 245, 255)    # thanh tab sáng
ACCENT = (255, 176, 46, 255)  # vàng hổ phách: tab đang gửi

def draw(size):
    s = size * 8  # siêu mẫu để viền mượt
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    r = int(s * 0.22)
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=BG)
    pad = int(s * 0.18)
    bar_h = int(s * 0.14)
    gap = int(s * 0.11)
    total = bar_h * 3 + gap * 2
    top = (s - total) // 2
    widths = [1.0, 0.78, 0.56]
    cols = [BAR, BAR, ACCENT]
    for i in range(3):
        y = top + i * (bar_h + gap)
        w = int((s - 2 * pad) * widths[i])
        d.rounded_rectangle([pad, y, pad + w, y + bar_h], radius=bar_h // 2, fill=cols[i])
    return img.resize((size, size), Image.LANCZOS)

os.makedirs(OUT, exist_ok=True)
for n in SIZES:
    draw(n).save(os.path.join(OUT, f"icon-{n}.png"))
print("Đã tạo icon:", ", ".join(f"icon-{n}.png" for n in SIZES))
