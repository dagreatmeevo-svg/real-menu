# Real Menu

AR smart menu for restaurants. A QR code on each dish opens a page that shows the dish in 3D:
rotate it 360°, explode it into ingredient layers, see it through the phone camera, or place it
on the real table with WebXR (Android Chrome).

- `index.html` – the viewer. Opens `?dish=<id>` from `dishes.json`, falls back to a built-in burger.
- `dishes.json` – menu: id, English/Arabic name, model path, real size, layer names.
- `models/` – compressed GLB files (≤ 5 MB each).
- `PIPELINE.md` – how to turn one real dish into a model.
- `tools/` – scan (COLMAP + OpenMVS), Blender helpers, QR code generator.

## Credits

- Burger model: ["Burger Realistic (Free)"](https://sketchfab.com/3d-models/burger-realistic-free-18e59d7dbd2243c69f469e0f056f44c4)
  by erebus3d, licensed [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Split into named layers, rescaled and compressed.
- [three.js](https://threejs.org) r128 (MIT).

## Burger15 (Dec 2026): world-tracked AR

`Burger15.html` replaces the paper/wood trackers (Burger14, Paper14 and Wood14 stay as they were):

- **Android Chrome + ARCore:** WebXR `immersive-ar` in the page. One tap places the dish on a detected table plane and anchors it (`XRAnchor`). It cannot be moved again except with **Reset placement**.
- **iPhone:** AR Quick Look (`models/burger15.usdz`, scaling disabled).
- **Everything else:** an interactive 3D preview labelled "3D preview · not AR".
- Any dish of any restaurant: `ar/?r=<restaurant>&d=<dish>` reads `catalog/<restaurant>.json`.
- Add `?debug=1` for the measurement panel used in `docs/BURGER15_TEST.md`.
- Background and decisions: `docs/ARCHITECTURE.md`. Printable tracking placemat: `placemat/`.
- Model: `tools/burger15/build_model.py` (Blender) turns the scan into `burger15.glb` / `.usdz` with smooth normals. Then `gltf-transform meshopt` produces `burger15.web.glb`.
- Emulator logic test: `tools/burger15/emu/index.html?debug=1` (IWER; not evidence of tracking quality).

## Demo menu (Dec 2026)

`menu/?r=<restaurant>` is the page a table QR opens: Arabic first, English toggle, prices, one colour band per dish. Each dish links to `ar/?r=<restaurant>&d=<dish>` (3D, "see what's inside", AR). The site root redirects to it; old `?dish=` QR codes still open the old viewer.

- Everything is read from `catalog/<restaurant>.json`: name, description, `price_iqd`, picture, colours, layers, credit. Demo prices are examples.
- `tools/menu/build_dishes.py` (Blender) makes the plain GLB, the iPhone USDZ (JPG textures only: Quick Look cannot read WebP) and the menu picture from the same model. Then `gltf-transform webp` + `meshopt` make `<dish>.web.glb`, and `tools/menu/feather.py` softens the picture's shadow.
- Emulator check for any dish: `tools/burger15/emu/index.html?debug=1&d=<dish>`. Run one at a time; several at once drop taps.

### Camera view (phones without AR tracking)

`ar/camview.js` opens the rear camera inside the page when the browser has no WebXR AR, or when AR refuses to start. The dish sits on the table plane using the phone's motion sensors: it holds its place while the phone turns or tilts, one tap locks it, a drag turns it, a pinch adjusts size. It does **not** follow the phone when the customer walks (that needs ARCore / Quick Look), and the page says so. Size assumes a 70 degree camera held about 38 cm above the table, so it is approximate.

On a computer the dish page shows a QR code instead (`tools/menu/make_codes.py`). `tools/burger15/clean_crown.py` removed the green scan colour from the top of the scanned bun.
