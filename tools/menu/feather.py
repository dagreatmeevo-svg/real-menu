# Fade the rendered table shadow to nothing in an ellipse, so no picture edge shows on the colour bands.
# python tools/menu/feather.py menu/img/<dish>.(png|webp) ...   -> writes .webp
import sys, os
import numpy as np
from PIL import Image
for p in sys.argv[1:]:
    A = np.array(Image.open(p).convert('RGBA')).astype(float); h, w = A.shape[:2]
    y, x = np.mgrid[:h, :w]
    solid = A[..., 3] > 250
    ys, xs = np.nonzero(solid); cx, cy = (xs.min() + xs.max()) / 2, ys.max() - 0.12 * h
    f = np.clip((1 - np.hypot((x - cx) / (0.50 * w), (y - cy) / (0.27 * h))) / 0.45, 0, 1); f = f * f * (3 - 2 * f)
    near = np.zeros_like(solid)                      # keep the antialiased burger outline as it is
    for dx in (-2, 0, 2):
        for dy in (-2, 0, 2): near |= np.roll(np.roll(solid, dx, 1), dy, 0)
    A[..., 3] = np.where(near, A[..., 3], A[..., 3] * f)
    Image.fromarray(A.astype('uint8')).save(os.path.splitext(p)[0] + '.webp', quality=88, method=6)
