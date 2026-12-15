# Printable A3 placemat that helps ARCore find the table plane fast:
# dense, high-contrast, non-repeating detail at several scales (ARCore tracks corners/texture, not colour).
# It is NOT an image target: the burger pose still comes from ARCore world tracking.
import numpy as np, qrcode, sys
import arabic_reshaper
from bidi.algorithm import get_display
AR = lambda t: get_display(arabic_reshaper.reshape(t))
from PIL import Image, ImageDraw, ImageFont
url = sys.argv[1]
DPI = 200
W, H = round(420 / 25.4 * DPI), round(297 / 25.4 * DPI)          # A3 landscape
mm = DPI / 25.4
rng = np.random.default_rng(15)
img = Image.new('RGB', (W, H), (244, 236, 222))
d = ImageDraw.Draw(img)
ink = [(38, 28, 20), (120, 54, 28), (196, 120, 48), (70, 90, 60), (160, 150, 135)]
# multi-scale scatter: big shapes give features from far away, small ones close up
for scale, n in ((14, 260), (6, 1400), (2.5, 6000)):
    for _ in range(n):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        s = scale * mm * rng.uniform(.5, 1.5)
        c = ink[rng.integers(len(ink))]
        k = rng.integers(4)
        if k == 0: d.ellipse([x - s, y - s, x + s, y + s], outline=c, width=max(2, int(s / 5)))
        elif k == 1:
            a = rng.uniform(0, np.pi); d.line([x - s * np.cos(a), y - s * np.sin(a), x + s * np.cos(a), y + s * np.sin(a)], fill=c, width=max(2, int(s / 4)))
        elif k == 2:
            p = [(x + s * np.cos(t), y + s * np.sin(t)) for t in rng.uniform(0, 2 * np.pi) + np.array([0, 2.1, 4.2])]
            d.polygon(p, fill=c)
        else: d.rectangle([x - s / 2, y - s / 2, x + s / 2, y + s / 2], fill=c)
# clear area for the dish: 16 cm circle with a thin guide ring
cx, cy, r = W * 0.42, H * 0.5, 80 * mm
d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(244, 236, 222))
d.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(38, 28, 20), width=int(1.2 * mm))
for _ in range(900):
    a, rr = rng.uniform(0, 2 * np.pi), r * np.sqrt(rng.uniform(0, .8))
    x, y = cx + rr * np.cos(a), cy + rr * np.sin(a)
    if abs(y - cy) < 13 * mm and abs(x - cx) < 34 * mm: continue
    s = mm * rng.uniform(.6, 1.6)
    d.ellipse([x - s, y - s, x + s, y + s], fill=(150, 128, 104))
for t in np.linspace(0, 2 * np.pi, 24, endpoint=False):     # ticks keep texture near the dish
    d.line([cx + r * .9 * np.cos(t), cy + r * .9 * np.sin(t), cx + r * np.cos(t), cy + r * np.sin(t)], fill=(38, 28, 20), width=int(.8 * mm))
try: f1 = ImageFont.truetype('georgiab.ttf', int(9 * mm)); f2 = ImageFont.truetype('arial.ttf', int(4.2 * mm)); f3 = ImageFont.truetype('tahoma.ttf', int(4.6 * mm))
except OSError: f1 = f2 = f3 = ImageFont.load_default()
d.text((cx, cy - 6 * mm), 'Real Menu', font=f1, fill=(38, 28, 20), anchor='mm')
d.text((cx, cy + 6 * mm), 'AIM HERE · TAP TO PLACE', font=f2, fill=(120, 54, 28), anchor='mm')
# QR panel
q = qrcode.QRCode(border=2, box_size=10, error_correction=qrcode.constants.ERROR_CORRECT_M); q.add_data(url); q.make()
qi = q.make_image(fill_color='black', back_color='white').convert('RGB').resize((int(62 * mm), int(62 * mm)), Image.NEAREST)
qx, qy = int(W * 0.80 - qi.width / 2), int(H * 0.5 - qi.height / 2)
d.rectangle([qx - 14 * mm, qy - 6 * mm, qx + qi.width + 14 * mm, qy + qi.height + 22 * mm], fill=(255, 255, 255), outline=(38, 28, 20), width=int(.8 * mm))
img.paste(qi, (qx, qy))
d.text((qx + qi.width / 2, qy + qi.height + 7 * mm), 'Scan · see it on your table', font=f2, fill=(38, 28, 20), anchor='mm')
d.text((qx + qi.width / 2, qy + qi.height + 14 * mm), AR('امسح الرمز وشاهد الطبق على طاولتك'), font=f3, fill=(38, 28, 20), anchor='mm')
img.save('placemat/realmenu-placemat-A3.png', dpi=(DPI, DPI))
img.save('placemat/realmenu-placemat-A3.pdf', resolution=DPI)
img.resize((W // 4, H // 4), Image.LANCZOS).save('placemat/preview.jpg', quality=85)
print(W, H)
