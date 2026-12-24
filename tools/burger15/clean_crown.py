# Remove lettuce-green scan colour that was baked onto the top of the bun (seen from above in AR).
# Only the texture changes; geometry stays the scan. Rewrites burger15.glb and burger15.usdz.
#   python tools/burger15/clean_crown.py <models dir>
import io, json, struct, sys, zipfile, os
import cv2
import numpy as np
from scipy.spatial import cKDTree
M = sys.argv[1]
b = open(f'{M}/burger15.glb', 'rb').read()
L = struct.unpack('<I', b[12:16])[0]
j = json.loads(b[20:20 + L]); buf = b[28 + L:]
def acc(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]
    t = {5126: '<f4', 5125: '<u4', 5123: '<u2'}[a['componentType']]; n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    return np.frombuffer(buf, t, a['count'] * n, v.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, n)
pr = j['meshes'][0]['primitives'][0]
P, UV, I = acc(pr['attributes']['POSITION']), acc(pr['attributes']['TEXCOORD_0']), acc(pr['indices']).reshape(-1, 3)
iv = j['images'][0]['bufferView']; v = j['bufferViews'][iv]; o = v.get('byteOffset', 0)
jpg = buf[o:o + v['byteLength']]
img = cv2.imdecode(np.frombuffer(jpg, np.uint8), 1); H, W = img.shape[:2]
y = P[:, 1]; top = y.min() + 0.62 * (y.max() - y.min())           # the bun crown; real lettuce is far below
T = I[(y[I] > top).all(1)]
# 3D position of every crown texel (the atlas is hundreds of small islands, so neighbours are found in 3D, not in the image)
pos = np.zeros((H, W, 3), np.float32); crown = np.zeros((H, W), bool)
for t in T:
    q = UV[t] * [W, H] - 0.5
    x0, y0 = np.floor(q.min(0)).astype(int) - 1; x1, y1 = np.ceil(q.max(0)).astype(int) + 1
    x0, y0 = max(x0, 0), max(y0, 0); x1, y1 = min(x1, W - 1), min(y1, H - 1)
    gx, gy = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
    d = (q[1, 1] - q[2, 1]) * (q[0, 0] - q[2, 0]) + (q[2, 0] - q[1, 0]) * (q[0, 1] - q[2, 1])
    if abs(d) < 1e-9: continue
    l0 = ((q[1, 1] - q[2, 1]) * (gx - q[2, 0]) + (q[2, 0] - q[1, 0]) * (gy - q[2, 1])) / d
    l1 = ((q[2, 1] - q[0, 1]) * (gx - q[2, 0]) + (q[0, 0] - q[2, 0]) * (gy - q[2, 1])) / d
    l2 = 1 - l0 - l1; m = (l0 > -0.02) & (l1 > -0.02) & (l2 > -0.02)
    pos[gy[m], gx[m]] = l0[m, None] * P[t[0]] + l1[m, None] * P[t[1]] + l2[m, None] * P[t[2]]; crown[gy[m], gx[m]] = True
lab = cv2.cvtColor(img, cv2.COLOR_BGR2LAB).astype(np.float32)
cy, cx = np.nonzero(crown); X = pos[cy, cx]; C = lab[cy, cx]
med = np.median(C[:, 1])
seed = (C[:, 1] < med - 7) & (C[:, 2] > 136)                         # greener than the bun, and yellowish (not grey shadow)
tree = cKDTree(X[seed]); near = tree.query(X, distance_upper_bound=0.0012, workers=4)[0] < np.inf      # plus 1.2 mm around it
clean = ~near; pick = np.random.default_rng(0).permutation(np.nonzero(clean)[0])[:60000]
dist, idx = cKDTree(X[pick]).query(X[near], k=60, workers=4)
w = 1 / (dist + 0.0008) ** 2; w /= w.sum(1, keepdims=True)
col = (C[pick][idx] * w[..., None]).sum(1)
rng = np.random.default_rng(1); col[:, 0] += rng.normal(0, 2.0, len(col))                              # the bun's own fine grain
lab[cy[near], cx[near]] = np.clip(col, 0, 255)
new = img.copy(); fixed = cv2.cvtColor(np.clip(lab, 0, 255).astype(np.uint8), cv2.COLOR_LAB2BGR)
ch = np.zeros((H, W), bool); ch[cy[near], cx[near]] = True; new[ch] = fixed[ch]
for _ in range(3):                                                    # carry the new colour into the island margins
    ring = cv2.dilate(ch.astype(np.uint8), np.ones((3, 3), np.uint8)).astype(bool) & ~ch & ~crown
    s_ = cv2.blur(np.where(ch[..., None], new, 0).astype(np.float32), (3, 3)); n_ = cv2.blur(ch.astype(np.float32), (3, 3))
    new[ring] = (s_[ring] / n_[ring][:, None]).astype(np.uint8); ch |= ring
# Faces the scan could not texture all point at one shared texel, which was bright green: make it bun-coloured.
Q = UV[I] * [W, H]; d1, d2 = Q[:, 1] - Q[:, 0], Q[:, 2] - Q[:, 0]
flat = np.abs(d1[:, 0] * d2[:, 1] - d1[:, 1] * d2[:, 0]) < 0.02
used = np.zeros((H, W), np.uint8)
for q in Q[~flat]: cv2.fillConvexPoly(used, np.round(q).astype(np.int32), 1)
seen = P[I[flat]].mean(1); seen = seen[seen[:, 1] > top]            # the visible ones on the crown decide the colour
newlab = cv2.cvtColor(new, cv2.COLOR_BGR2LAB)[cy, cx]
around = np.unique(cKDTree(X).query(seen, k=400, workers=4)[1])
bun = cv2.cvtColor(np.uint8([[np.median(newlab[around], 0)]]), cv2.COLOR_LAB2BGR)[0, 0]
for u, v_ in np.unique(np.floor(Q[flat].reshape(-1, 2)).astype(int), axis=0):
    x0, y0 = max(u - 24, 0), max(v_ - 24, 0); win = (slice(y0, v_ + 25), slice(x0, u + 25))
    free = used[win] == 0; new[win][free] = bun; new[max(v_ - 1, 0):v_ + 2, max(u - 1, 0):u + 2] = bun
print('untextured faces', int(flat.sum()), '-> bgr', bun)
print('crown texels', len(X), 'recoloured', int(near.sum()), 'median a*', med)
J = cv2.imencode('.jpg', new, [cv2.IMWRITE_JPEG_QUALITY, 93])[1].tobytes()
# ---- GLB: rebuild the buffer with the new image
parts, off = [], 0
for k, bv in enumerate(j['bufferViews']):
    d = J if k == iv else buf[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
    bv['byteOffset'], bv['byteLength'] = off, len(d); d += b'\0' * (-len(d) % 4); parts.append(d); off += len(d)
B = b''.join(parts); j['buffers'][0]['byteLength'] = len(B)
js = json.dumps(j, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4)
open(f'{M}/burger15.glb', 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(js) + len(B)) + struct.pack('<I4s', len(js), b'JSON') + js + struct.pack('<I4s', len(B), b'BIN\0') + B)
# ---- USDZ: stored zip, every file's data aligned to 64 bytes
src = zipfile.ZipFile(f'{M}/burger15.usdz'); items = [(n, src.read(n)) for n in src.namelist()]; src.close()
with open(f'{M}/burger15.usdz.tmp', 'wb') as f, zipfile.ZipFile(f, 'w', zipfile.ZIP_STORED) as z:
    for n, d in items:
        if n.lower().endswith('.jpg'): d = J
        zi = zipfile.ZipInfo(n, (2026, 12, 24, 0, 0, 0)); pad = -(f.tell() + 30 + len(n.encode())) % 64
        if 0 < pad < 4: pad += 64
        zi.extra = struct.pack('<HH', 0x1986, pad - 4) + b'\0' * (pad - 4) if pad else b''
        z.writestr(zi, d)
os.replace(f'{M}/burger15.usdz.tmp', f'{M}/burger15.usdz')
z = zipfile.ZipFile(f'{M}/burger15.usdz'); raw = open(f'{M}/burger15.usdz', 'rb').read()
for i in z.infolist():
    a, c = struct.unpack('<HH', raw[i.header_offset + 26:i.header_offset + 30]); print(i.filename, i.file_size, 'aligned', (i.header_offset + 30 + a + c) % 64 == 0)
