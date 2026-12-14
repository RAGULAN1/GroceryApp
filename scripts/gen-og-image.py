"""Creates public/og-image.png - the picture shown when the website link is shared
(WhatsApp, Facebook, X). Needs Pillow:  python -m pip install --user pillow
Run:  python scripts/gen-og-image.py
The domain shown comes from SITE_URL in constants/store.js.
"""
import os
import re

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
store = open(os.path.join(ROOT, "constants", "store.js"), encoding="utf-8").read()
domain = re.search(r'SITE_URL\s*=\s*"https?://([^"/]+)', store).group(1)

W, H = 1200, 630
img = Image.new("RGB", (W, H), "#1A2E1A")
d = ImageDraw.Draw(img)


def font(size, bold=True):
    for name in (["arialbd.ttf", "segoeuib.ttf", "DejaVuSans-Bold.ttf"] if bold else ["arial.ttf", "segoeui.ttf", "DejaVuSans.ttf"]):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            pass
    return ImageFont.load_default()


# 2x2 grid of generic product photos (no third-party brand logos)
x0, y0, s, g = 640, 45, 262, 16
for k, pid in enumerate(["g1", "m2", "p1", "o1"]):
    photo = Image.open(os.path.join(ROOT, "assets", "products", f"{pid}.jpg")).resize((s, s))
    mask = Image.new("L", (s, s), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, s, s], 24, fill=255)
    img.paste(photo, (x0 + (k % 2) * (s + g), y0 + (k // 2) * (s + g)), mask)

d.text((64, 120), "Kadai Veedhi", font=font(74), fill="white")
d.text((66, 215), "Online grocery store, delivered to your door", font=font(30, False), fill="#C9D4C4")
for j, line in enumerate(["Rice, dal, millets & oils", "Masala, nuts & home care", "Delivered in 2 hours"]):
    d.text((66, 300 + j * 52), "•  " + line, font=font(32, False), fill="white")

label_font = font(32)
label_w = d.textlength(domain, font=label_font)
d.rounded_rectangle([64, 480, 64 + label_w + 48, 548], 14, fill="#C4622D")
d.text((88, 494), domain, font=label_font, fill="white")

img.save(os.path.join(ROOT, "public", "og-image.png"), optimize=True)
print("public/og-image.png for", domain)
