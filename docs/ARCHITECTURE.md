# Real Menu AR: architecture (Burger15)

Written 15 Dec 2026. Every platform claim below was checked against official documentation on that date
(sources at the end). Nothing here is proven on a phone yet; see `BURGER15_TEST.md`.

## 1. Why Burger14 / Paper14 failed

Paper14 never had **spatial tracking**. It had **2D shape detection**, and it guessed a 3D camera pose from
it on every frame:

| Symptom you saw | Root cause in `Paper14.html` |
|---|---|
| Constant shaking | The pose came from 4 corners of a colour-thresholded blob on a half-resolution mask (±2 px). A 1–2 px error at a corner becomes centimetres of depth error and several degrees of tilt. The `lerp(.55)` / `slerp(.4)` filter only smoothed it a little and added lag. |
| Drift / wrong size | The focal length was hard-coded (`focal=816`) for every phone. A wrong focal length gives a wrong distance and therefore a wrong size and perspective. |
| Tap moves the burger | `onpointerdown` moved `base.position` to wherever you tapped on the paper. |
| 360° walking unreliable | Tracking needed all four corners in view, at least 4 px inside the frame. Walking close, looking from low angles or seeing past an edge lost the paper. The pose then jumped or the burger vanished. |
| Not anchored to the world | No IMU fusion and no world map. The burger was re-placed from the image 20 times a second (`setInterval(analyze, 50)`), separately from the video frame it was drawn over. |
| Unstable when the angle changes | Homography from 4 points gets badly conditioned at oblique angles. The corner order could flip by 90° or 180° when the punch-hole score changed. |

Static photo tests passed because a single photo has no frame-to-frame noise, no latency and no motion.
**Detecting a rectangle is not tracking the world.**

## 2. What exists today (Dec 2026)

| Technology | Status | Tracking | Cost / licence | Verdict |
|---|---|---|---|---|
| **WebXR `immersive-ar` (Chrome Android)** | Hit Test, Anchors, Depth, Lighting Estimation: *shipped*. Plane Detection: developer trial. Image tracking: not shipped. | ARCore visual-inertial SLAM, plane hit-test, anchors | Free, open standard, any HTTPS host | **Primary path for Android** |
| ARCore (native app) | Mature | Same engine as above, plus Augmented Images | Free, but needs an app install | Not allowed by the "no app" rule |
| **Google Scene Viewer** | Documented, no deprecation notice | ARCore | Free | Backup for Android browsers without WebXR. Users can drag/rotate; only `resizable=false` is controllable |
| **Apple AR Quick Look** | iOS 12+, Safari | ARKit world tracking, native | Free | **Primary path for iPhone** |
| WebXR on iPhone Safari | **Not supported** (Vision Pro: VR only) | n/a | n/a | No browser world-tracking on iPhone without an SDK |
| 8th Wall | Hosted platform closed 28 Feb 2026. The engine binary (SLAM, image targets) is free under a *limited-use* licence; the MIT framework has **no SLAM** | Monocular SLAM in JS/WASM | Free, **but** the licence forbids paid products "whose value derives … substantially" from the engine; Niantic may abandon it at any time; community-maintained | Too risky as the core of a paid AR-menu product. Would need legal review |
| Zappar / Mattercraft | Active | Commercial WebAR (world + image) | Pro ≈ $315/month or $2,640/year with 12k views/year, then ~$30 per 1k views; self-hosting only on Enterprise (third-party figures, confirm with Zappar) | Possible later for iPhone-in-browser; costs scale with views |
| Variant Launch | Active | Real WebXR on Android; iOS via its own launcher (App Clip style) | $99–199 per project per month, or $999–1,999 per year (vendor site) | Best paid option for true WebXR on iPhone. Evaluate only if Quick Look is not good enough |
| MindAR / AR.js (open source) | Small maintenance | **Image only**, camera-vision, no IMU | Free (MIT) | Same failure class as Paper14: the target must stay in view, there is jitter, and walking 360° fails |

## 3. Decision

**Markerless world tracking with an anchor (approach A), using the platform's own AR engine:**

```
QR → https://…/Burger15.html
        │
        ├─ Android + Chrome + ARCore ─► WebXR immersive-ar in the page (our code, full control)
        │                                 hit-test → one tap → XRAnchor → locked
        ├─ iPhone / iPad ───────────────► AR Quick Look (USDZ, native ARKit), scaling disabled
        ├─ Android, no WebXR ───────────► camera view in the page (camview.js: turns with the phone, no walking)
        │                                 + optional Google AR viewer
        │                                 (Scene Viewer; returns to preview if no ARCore)
        ├─ in-app browser (Instagram …)─► "Open in Chrome" button
        └─ desktop ─────────────────────► "3D preview · not AR"
```

Why this wins:
- ARCore and ARKit fuse the camera with the gyroscope and accelerometer at camera rate and keep a map
  of the room. That is the only thing that keeps an object still while you walk around it. A JavaScript image
  tracker cannot match it on a phone.
- It's free, self-hosted on GitHub Pages, and has no per-view fees.
- One code path per platform, and every path says honestly what it is (the badge at the top of the page).

### Approach B (printed placemat) evaluated
- As a **pose source** (image tracking) it is worse for this product. WebXR image tracking is not
  shipped in Chrome. Pure-vision trackers jitter, and they lose the target at low angles, close up and
  when walking 360°, which is exactly your test list.
- As a **tracking aid** it is useful. ARCore needs visual texture to find a plane. Glossy, plain or
  very dark tables (common in restaurants) are hard to track. A matte placemat with dense, high-contrast,
  non-repeating detail makes plane detection faster and anchors more stable. It also tells the customer
  where to aim. See `placemat/`. The placemat does not drive the pose. ARCore still does.

## 4. Honest limitations

1. **Phones without ARCore get no live AR in the browser.** The browser cannot do world tracking on them. They get
   the 3D preview, labelled as such. (Google's supported-device list: developers.google.com/ar/devices.)
2. **iPhone gets Apple's Quick Look, not our page.** It is real ARKit world tracking and very stable. But Apple's
   UI lets the customer drag and rotate the model, and we cannot disable that. Scaling *is* disabled
   (`allowsContentScaling=0`). True in-browser AR on iPhone needs a paid SDK (Variant Launch, Zappar).
3. **Scene Viewer (backup path)** also lets the customer drag and rotate. Only scaling is locked.
4. **No occlusion.** A hand passing in front of the burger will not hide it. The WebXR Depth API exists
   but adds cost and noise; consider it later.
5. **Tracking quality depends on the table and the light.** Plain glossy tables and dim light degrade ARCore.
   The page then hides the burger ("Tracking paused") instead of letting it slide.
6. **The on-device numbers measure tracking noise and anchor corrections, not true drift.** True drift
   against the real table needs a physical mark and a recording (see the test plan).
7. **Burger size is not yet verified.** The scan's scale constant (`s = 0.053`) was set by hand. Measure the
   real burger and put the factor in `catalog/demo.json → scale`.

## 5. Multi-restaurant design

```
catalog/<restaurant>.json      restaurant name + dishes { id → name(en/ar), glb, web_glb, usdz, scale, front_yaw_deg, size_cm }
models/<dish>.glb              plain glTF for Scene Viewer
models/<dish>.web.glb          meshopt-compressed glTF for our WebXR page / 3D preview
models/<dish>.usdz             for iPhone Quick Look
ar/                            the engine: app.js (routing), xr.js (WebXR), viewer3d.js, dish.js, metrics.js
ar/index.html?r=<restaurant>&d=<dish>     generic page; one QR per dish
Burger15.html                  preset entry (r=demo, d=burger15)
```
Adding a dish means adding 3 model files and one JSON entry. Adding a restaurant means adding one JSON file.
No code changes for either. Later this can move to a CDN with per-restaurant analytics. The QR URLs
stay the same.

## 6. Sources (checked 15 Dec 2026)
- WebXR features in Chrome: https://developers.google.com/ar/develop/webxr/arcore-comparison
- Scene Viewer parameters: https://developers.google.com/ar/develop/scene-viewer
- AR Quick Look: https://developer.apple.com/augmented-reality/quick-look/
- 8th Wall status and licence: https://info.nianticspatial.com/blog/8th-wall-open-source, https://8thwall.org/docs/engine/license, https://github.com/8thwall/engine/blob/main/LICENSE
- Variant Launch pricing: https://launch.variant3d.com/
- Zappar pricing (third-party summary, confirm with vendor): https://www.banuba.com/blog/web-ar-sdk-pricing
- iOS WebXR status (no immersive-ar): https://threejsresources.com/webxr/browsers
