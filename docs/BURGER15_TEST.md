# Burger15 physical test procedure

Burger15 is **not accepted** until these tests pass on real phones, with screen recordings.
The emulator run (see "What has already been verified") only proves that the code never moves the burger by
itself. It says nothing about ARCore's tracking quality on your phone.

## Setup (once)

1. **Phone:** Android with Chrome, on Google's ARCore list (developers.google.com/ar/devices).
   Check that *Google Play Services for AR* is installed and up to date in the Play Store.
2. **Open the test link:** `https://dagreatmeevo-svg.github.io/real-menu/Burger15.html?debug=1`
   - The badge at the top must say **"Live AR · tracked to your table"** (green).
     If it says **"3D preview · not AR"**, this phone/browser has no WebXR AR. Report it and stop. That alone
     answers the question.
   - `?debug=1` adds a green measurement panel, a green **10 cm ring** around the burger and a
     **Copy test report** button. Customers never see these.
3. **Reference mark:** put a coin (or a small sticker) on the table. When you place the burger, line up one
   of the green ring's tick marks with the coin edge. The coin is your ground truth for drift.
4. **Screen recording:** start Android's screen recorder before step 1 of each test.
5. Test on **(a)** a textured wooden table, **(b)** the printed placemat (`placemat/realmenu-placemat-A3.pdf`,
   A3, matte paper, 100 % scale), and **(c)** a plain/glossy table if you have one.

## Tests

For each test, write down the numbers from the green panel. At the end, tap **Copy test report** and paste it to me.

| # | Test | How | Pass criteria |
|---|---|---|---|
| 1 | **Still, 30 s** | Place the burger. Hold the phone still (elbows on the table) for 30 s at ~40 cm. | No visible shaking against the coin. Panel: `pose jitter` < 1 mm, `anchor shift` < 5 mm. |
| 2 | **Walk 360°** | Walk slowly all the way around the table, keeping the burger in view. | The burger stays on the coin mark the whole way. `360:` shows ■ in all 12 boxes. No "Tracking paused" during a slow walk on (a) and (b). |
| 3 | **Near / far** | Move from 1.5 m away to ~15 cm from the bun. | Size stays consistent with the coin. No clipping until ~1 cm. No popping. |
| 4 | **Low angle** | Lower the phone to table height (within ~5–10° of the surface). | The burger stays put. The bottom bun edge meets the table, not floating, not sinking. |
| 5 | **Look away** | Point the phone at the ceiling or a wall for 5 s, then back. | The burger may fade out (that is intended). It must reappear **on the coin mark**, not somewhere else, and not at a different size. |
| 6 | **Return to start** | After test 2, return to where you placed it. | The burger is back on the coin. Note the offset in mm. Pass: ≤ 1 cm after a full lap. |
| 7 | **Tap everywhere** | Tap the screen 10× in different places after placement. | The burger does not move at all. Panel: `taps ignored` counts up. |
| 8 | **Lighting** | Repeat 1 and 2 in bright light, dim restaurant light and one mixed/backlit window. | The same passes in bright and normal light. Dim light may show "Tracking paused". Record when it does. |
| 9 | **Performance** | Read from the report: `frame_ms_median`, `frame_ms_p95`, `fps_now`. | Median ≤ 17 ms (≈ 60 fps) or ≤ 34 ms on 30 fps phones. p95 < 40 ms. |
| 10 | **More phones** | Repeat 1, 2 and 7 on at least one other Android phone and on an iPhone (Quick Look). | iPhone: the burger stays fixed while walking. Note that Quick Look *allows* finger drag. That is Apple's UI. |
| 11 | **Reset** | Tap **Reset placement** and place it somewhere else. | The burger only moves after Reset plus a new tap. |
| 12 | **Wrong surface** | Aim at the floor or a wall during placement. | Wall: no reticle (horizontal only). Floor: reticle appears, so placement is the customer's choice. |

### Reading the panel
- `pose jitter`: ARCore camera-position noise, frame to frame. Under 1 mm is good. Several mm means poor tracking (texture or light).
- `motion(2s)`: how far the phone moved in 2 s. Use it to confirm you were really holding still in test 1.
- `anchor shift`: how much ARCore has re-estimated the table anchor since placement. Small (a few mm) is normal
  map refinement. A sudden large value means ARCore relocalised.
- `lost Nx`: how many times tracking was lost.
- `light ARCore|default`: whether real-room light estimation is driving the lighting.
- **True drift is the coin offset in your recording.** The phone cannot measure its own error.

## What has already been verified (emulator, 15 Dec 2026)
IWER WebXR emulator with a synthetic horizontal table plane, running the real `ar/` code:
- Hit-test finds the plane, the reticle appears, and "Tap anywhere to place it" shows after 6 consistent hits.
- One tap places the burger and creates an `XRAnchor`.
- 16 viewpoints (full 12-step circle, 7°–68° above the table, 18–117 cm away) with a stray tap at each:
  **burger moved 0.000 mm, rotated 0.000°, 29 taps ignored.**
- Reset hides the burger, re-enables scanning, and the next tap re-anchors it exactly at the new aim point.
- The 3D preview and the honest mode badge render on desktop and on a mobile-sized viewport.

**Not verified (needs your phone):** real tracking stability, jitter, drift, lighting estimation, DOM overlay
buttons inside the AR view, the camera permission flow, frame rate, Quick Look on iPhone, Scene Viewer fallback.
