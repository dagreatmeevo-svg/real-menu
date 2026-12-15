// On-device measurements for the physical test procedure (docs/BURGER15_TEST.md).
// What the phone CAN measure: frame rate, tracking state, camera pose noise, how much ARCore
// re-estimated the anchor, and how the customer moved around the dish.
// What it CANNOT measure: drift of the virtual burger against the real table. That needs a
// physical reference mark (coin / sticker) and a screen recording.
import * as THREE from 'three';

export class Metrics {
  constructor() { this.reset(); }

  reset() {
    this.t0 = performance.now();
    this.frames = [];             // frame timestamps, last 2 s
    this.frameTimes = [];         // all frame intervals (ms) since placement, capped
    this.pos = [];                // last 120 viewer positions
    this.jitterSamples = [];
    this.trackingLostEvents = 0;
    this.trackingLostMs = 0;
    this.lostSince = 0;
    this.anchorSupported = false;
    this.anchorTracked = false;
    this.anchorStart = null;
    this.anchorNow = null;
    this.anchorMaxStep = 0;
    this.anchorUntrackedFrames = 0;
    this.sectors = new Array(12).fill(false);
    this.minElevation = 90;
    this.maxElevation = -90;
    this.minDist = Infinity;
    this.maxDist = 0;
    this.placedAt = 0;
    this.taps = 0;
    this.tapsIgnored = 0;
  }

  frame(now, viewerPos, tracked) {
    const last = this.frames.length ? this.frames[this.frames.length - 1] : 0;
    this.frames.push(now);
    while (this.frames.length && now - this.frames[0] > 2000) this.frames.shift();
    if (last && this.placedAt) {
      this.frameTimes.push(now - last);
      if (this.frameTimes.length > 20000) this.frameTimes.splice(0, 5000);
    }
    if (!tracked) {
      if (!this.lostSince) { this.lostSince = now; this.trackingLostEvents++; }
    } else if (this.lostSince) {
      this.trackingLostMs += now - this.lostSince;
      this.lostSince = 0;
    }
    if (viewerPos && tracked) {
      this.pos.push(viewerPos.clone());
      if (this.pos.length > 120) this.pos.shift();
      const n = this.pos.length;
      if (n >= 3) {
        // second difference: smooth hand motion contributes < 0.5 mm per frame, tracking noise shows up directly
        const d = this.pos[n - 1].clone().sub(this.pos[n - 2].clone().multiplyScalar(2)).add(this.pos[n - 3]);
        this.jitterSamples.push(d.lengthSq());
        if (this.jitterSamples.length > 120) this.jitterSamples.shift();
      }
    } else {
      this.pos.length = 0;
    }
  }

  dishView(viewerPos, dishPos) {
    const v = viewerPos.clone().sub(dishPos);
    const dist = v.length();
    const elev = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(v.y / dist, -1, 1)));
    const az = (Math.atan2(v.x, v.z) + Math.PI * 2) % (Math.PI * 2);
    this.sectors[Math.floor(az / (Math.PI / 6)) % 12] = true;
    this.minDist = Math.min(this.minDist, dist);
    this.maxDist = Math.max(this.maxDist, dist);
    this.minElevation = Math.min(this.minElevation, elev);
    this.maxElevation = Math.max(this.maxElevation, elev);
    this.dist = dist;
    this.elev = elev;
  }

  anchor(pos, tracked) {
    this.anchorTracked = tracked;
    if (!tracked) { this.anchorUntrackedFrames++; return; }
    if (!this.anchorStart) this.anchorStart = pos.clone();
    if (this.anchorNow) this.anchorMaxStep = Math.max(this.anchorMaxStep, pos.distanceTo(this.anchorNow));
    this.anchorNow = pos.clone();
  }

  get fps() {
    const f = this.frames;
    return f.length > 1 ? (f.length - 1) * 1000 / (f[f.length - 1] - f[0]) : 0;
  }
  get jitterMm() {
    const s = this.jitterSamples;
    if (!s.length) return 0;
    return Math.sqrt(s.reduce((a, b) => a + b, 0) / s.length / 6) * 1000;
  }
  get motionMm() {      // camera travel range over the last ~2 s: "am I holding still?"
    if (this.pos.length < 2) return 0;
    const b = new THREE.Box3().setFromPoints(this.pos);
    return b.getSize(new THREE.Vector3()).length() * 1000;
  }
  get anchorShiftMm() {
    return this.anchorStart && this.anchorNow ? this.anchorNow.distanceTo(this.anchorStart) * 1000 : 0;
  }

  report(extra = {}) {
    const ft = [...this.frameTimes].sort((a, b) => a - b);
    const pct = p => ft.length ? +ft[Math.min(ft.length - 1, Math.floor(ft.length * p))].toFixed(1) : null;
    const lost = this.trackingLostMs + (this.lostSince ? performance.now() - this.lostSince : 0);
    return {
      version: 'Burger15',
      when: new Date().toISOString(),
      device: navigator.userAgent,
      session_s: +((performance.now() - this.t0) / 1000).toFixed(1),
      placed_s: this.placedAt ? +((performance.now() - this.placedAt) / 1000).toFixed(1) : 0,
      fps_now: +this.fps.toFixed(1),
      frame_ms_median: pct(0.5),
      frame_ms_p95: pct(0.95),
      frame_ms_p99: pct(0.99),
      tracking_lost_events: this.trackingLostEvents,
      tracking_lost_s: +(lost / 1000).toFixed(1),
      camera_pose_jitter_mm: +this.jitterMm.toFixed(2),
      anchor_supported: this.anchorSupported,
      anchor_shift_since_placement_mm: +this.anchorShiftMm.toFixed(1),
      anchor_max_single_update_mm: +(this.anchorMaxStep * 1000).toFixed(1),
      anchor_untracked_frames: this.anchorUntrackedFrames,
      walkaround_sectors_30deg: this.sectors.filter(Boolean).length + '/12',
      lowest_view_deg_above_table: isFinite(this.minElevation) ? +this.minElevation.toFixed(0) : null,
      highest_view_deg: +this.maxElevation.toFixed(0),
      closest_cm: isFinite(this.minDist) ? +(this.minDist * 100).toFixed(0) : null,
      farthest_cm: +(this.maxDist * 100).toFixed(0),
      screen_taps_after_placement: this.tapsIgnored,
      ...extra,
    };
  }
}
