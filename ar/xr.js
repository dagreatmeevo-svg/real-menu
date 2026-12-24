// Android Chrome: WebXR immersive-ar on ARCore.
//
// Design rules (each one fixes a failure of the old paper tracker):
// - The phone's pose comes from ARCore visual-inertial tracking, never from detecting a shape in the image.
// - The dish is placed ONCE, on a horizontal plane found by hit-testing from the screen centre.
// - After placement the dish is attached to an XRAnchor. ARCore keeps the anchor fixed to the real table;
//   we never recompute the dish position from the camera image again.
// - Taps after placement do nothing. Only the Reset button removes the anchor.
// - When ARCore reports limited tracking, the dish fades out instead of sliding with the phone,
//   and fades back in at its anchored pose when tracking recovers.
import * as THREE from 'three';
import { setDishOpacity } from './dish.js';
import { Metrics } from './metrics.js';

const UP = new THREE.Vector3(0, 1, 0);

export async function xrSupported() {
  if (!('xr' in navigator) || !window.isSecureContext) return false;
  try { return await navigator.xr.isSessionSupported('immersive-ar'); } catch { return false; }
}

export async function startAR({ dishRoot, overlay, ui, debug, onEnd }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');
  renderer.domElement.className = 'xr-canvas';
  document.body.appendChild(renderer.domElement);

  // near plane 1 cm: you can bring the phone right up to the bun without clipping
  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.01, 30);
  const scene = new THREE.Scene();

  // ---- lighting: defaults, replaced by ARCore's light estimate when available
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8d7b68, 1.3);
  scene.add(hemi);
  const probe = new THREE.LightProbe();
  probe.intensity = 0;
  scene.add(probe);
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -0.18;
  sun.shadow.camera.right = sun.shadow.camera.top = 0.18;
  sun.shadow.camera.near = 0.05;
  sun.shadow.camera.far = 1.2;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.002;
  sun.shadow.radius = 6;
  scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3(0.35, 1, 0.45).normalize();

  // ---- placement reticle: a ring the exact size of the dish's footprint (so customers see real size)
  const size = dishRoot.userData.size;
  const r = Math.max(size.x, size.z) / 2;
  const reticle = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(r * 1.02, r * 1.1, 64).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
  );
  const dot = new THREE.Mesh(
    new THREE.CircleGeometry(r * 0.06, 24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false })
  );
  reticle.add(ring, dot);
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);

  // debug: 10 cm ring with ticks every 90 deg, to line up a coin on the real table
  let testRing = null;
  if (debug) {
    testRing = new THREE.Group();
    testRing.add(new THREE.Mesh(new THREE.RingGeometry(0.099, 0.101, 96).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: 0x00ffaa, depthWrite: false, toneMapped: false })));
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.PlaneGeometry(0.002, 0.02).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x00ffaa, depthWrite: false, toneMapped: false }));
      const a = i * Math.PI / 2;
      t.position.set(Math.sin(a) * 0.1, 0, Math.cos(a) * 0.1);
      t.rotation.y = a;
      testRing.add(t);
    }
    testRing.position.y = 0.001;
  }

  const holder = new THREE.Group();           // world pose of the placed dish
  holder.add(dishRoot);
  if (testRing) holder.add(testRing);
  holder.visible = false;
  scene.add(holder);

  // ---- session
  let session;
  try {
    session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['anchors', 'dom-overlay', 'light-estimation'],
      domOverlay: { root: overlay },
    });
  } catch (e) {                               // camera refused, or AR services missing: leave no dead canvas behind
    holder.remove(dishRoot);
    renderer.domElement.remove();
    renderer.dispose();
    throw e;
  }
  // Taps on our own buttons must not reach the XR session as "select".
  overlay.addEventListener('beforexrselect', e => { if (e.target.closest('button,a,[data-noxr]')) e.preventDefault(); });

  await renderer.xr.setSession(session);
  const metrics = new Metrics();
  const viewerSpace = await session.requestReferenceSpace('viewer');
  let hitSource = await session.requestHitTestSource({ space: viewerSpace });

  let lightProbeXR = null;
  try {
    if (session.enabledFeatures?.includes('light-estimation') !== false && session.requestLightProbe) {
      lightProbeXR = await session.requestLightProbe();
    }
  } catch { lightProbeXR = null; }

  const S = {
    phase: 'scanning',          // scanning -> placed
    lastHit: null,
    lastHitPose: null,
    hitStable: 0,
    anchor: null,
    anchorOffset: null,         // inverse(anchorPose) * placedPose
    placedMatrix: new THREE.Matrix4(),
    target: new THREE.Matrix4(),
    displayPos: new THREE.Vector3(),
    displayQuat: new THREE.Quaternion(),
    opacity: 0,
    trackedSince: 0,
    lostSince: 0,
    lastTime: 0,
    lightEstimated: false,
  };
  metrics.anchorSupported = !!(session.enabledFeatures ? session.enabledFeatures.includes('anchors') : XRFrame.prototype.createAnchor);
  ui.state('scanning');

  // ---- tap: places once, ignored afterwards
  session.addEventListener('select', () => {
    if (S.phase !== 'scanning') { metrics.tapsIgnored++; return; }
    if (!S.lastHit || S.hitStable < 6) return;  // need a few consistent frames on a real plane
    S.placeRequested = true;                    // anchors can only be created inside an active XRFrame
  });

  function place() {
    const hitPose = S.lastHitPose;
    const p = new THREE.Vector3().setFromMatrixPosition(hitPose);
    const cam = renderer.xr.getCamera();
    const c = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
    const yaw = Math.atan2(c.x - p.x, c.z - p.z);   // front of the dish faces the customer, decided once
    S.placedMatrix.compose(p, new THREE.Quaternion().setFromAxisAngle(UP, yaw), new THREE.Vector3(1, 1, 1));
    S.displayPos.copy(p);
    S.displayQuat.setFromAxisAngle(UP, yaw);
    S.phase = 'placed';
    S.opacity = 0;
    metrics.reset();
    metrics.anchorSupported = !!(S.lastHit.createAnchor);
    metrics.placedAt = performance.now();
    reticle.visible = false;
    holder.visible = true;
    if (hitSource) { hitSource.cancel(); hitSource = null; }
    ui.state('placed');
    if (S.lastHit.createAnchor) {
      const hitForAnchor = S.lastHit;
      hitForAnchor.createAnchor().then(a => {
        if (S.phase !== 'placed') { a.delete(); return; }
        S.anchor = a;
      }).catch(() => { S.anchor = null; ui.note('Anchors unavailable: using world-tracked position without anchor refinement.'); });
    }
  }

  async function resetPlacement() {
    if (S.anchor) { try { S.anchor.delete(); } catch {} }
    S.anchor = null;
    S.anchorOffset = null;
    S.phase = 'scanning';
    S.hitStable = 0;
    holder.visible = false;
    setDishOpacity(dishRoot, 0);
    hitSource = await session.requestHitTestSource({ space: viewerSpace });
    ui.state('scanning');
  }

  const tmpM = new THREE.Matrix4(), tmpP = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  const anchorM = new THREE.Matrix4();

  renderer.setAnimationLoop((time, frame) => {
    if (!frame) return;
    const dt = S.lastTime ? Math.min(0.1, (time - S.lastTime) / 1000) : 0.016;
    S.lastTime = time;
    const ref = renderer.xr.getReferenceSpace();
    const viewer = frame.getViewerPose(ref);
    // ARCore "limited" tracking surfaces as emulatedPosition (orientation from the gyro only)
    const tracked = !!viewer && !viewer.emulatedPosition;
    const vp = viewer ? new THREE.Vector3(viewer.transform.position.x, viewer.transform.position.y, viewer.transform.position.z) : null;
    metrics.frame(time, vp, tracked);

    if (tracked) { S.lostSince = 0; if (!S.trackedSince) S.trackedSince = time; }
    else { S.trackedSince = 0; if (!S.lostSince) S.lostSince = time; }

    // ---- light estimate
    if (lightProbeXR) {
      const est = frame.getLightEstimate(lightProbeXR);
      if (est) {
        probe.sh.fromArray(est.sphericalHarmonicsCoefficients);
        probe.intensity = 1;
        hemi.intensity = 0.25;
        const i = est.primaryLightIntensity;
        const k = Math.max(i.x, i.y, i.z, 1e-3);
        sun.color.setRGB(i.x / k, i.y / k, i.z / k);
        sun.intensity = THREE.MathUtils.clamp(k, 0.2, 3);
        const d = est.primaryLightDirection;
        sunDir.set(d.x, d.y, d.z);
        if (sunDir.y < 0.25) sunDir.y = 0.25;        // light from below the table is a bad estimate
        sunDir.normalize();
        S.lightEstimated = true;
      }
    }

    if (S.phase === 'scanning') {
      reticle.visible = false;
      if (hitSource && tracked) {
        const hits = frame.getHitTestResults(hitSource);
        let good = null;
        for (const h of hits) {
          const pose = h.getPose(ref);
          if (!pose) continue;
          tmpM.fromArray(pose.transform.matrix);
          const n = new THREE.Vector3(0, 1, 0).applyMatrix4(new THREE.Matrix4().extractRotation(tmpM));
          if (n.y > 0.94) { good = { h, m: tmpM.clone() }; break; }   // horizontal, facing up
        }
        if (good) {
          const p = new THREE.Vector3().setFromMatrixPosition(good.m);
          const prev = S.lastHitPose ? new THREE.Vector3().setFromMatrixPosition(S.lastHitPose) : null;
          S.hitStable = prev && prev.distanceTo(p) < 0.05 ? S.hitStable + 1 : 1;
          S.lastHit = good.h;
          S.lastHitPose = good.m;
          // reticle is upright (gravity), yawed to face the user like the dish will be
          const cam = renderer.xr.getCamera();
          const c = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
          reticle.matrix.compose(p, new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(c.x - p.x, c.z - p.z)), new THREE.Vector3(1, 1, 1));
          reticle.visible = true;
          ui.state(S.hitStable >= 6 ? 'ready' : 'scanning');
          if (S.placeRequested && S.hitStable >= 6) { S.placeRequested = false; place(); }
        } else {
          S.hitStable = 0;
          S.lastHit = null;
          S.placeRequested = false;
          ui.state('scanning');
        }
      } else if (!tracked) {
        ui.state('lost');
      }
    }

    if (S.phase === 'placed') {
      // target pose = anchor pose * offset (anchor follows ARCore's map refinements of the table)
      if (S.anchor) {
        const ok = frame.trackedAnchors ? frame.trackedAnchors.has(S.anchor) : true;
        const ap = ok ? frame.getPose(S.anchor.anchorSpace, ref) : null;
        if (ap) {
          anchorM.fromArray(ap.transform.matrix);
          if (!S.anchorOffset) S.anchorOffset = anchorM.clone().invert().multiply(S.placedMatrix);
          S.target.multiplyMatrices(anchorM, S.anchorOffset);
          metrics.anchor(tmpP.setFromMatrixPosition(anchorM), true);
        } else {
          metrics.anchor(null, false);
        }
      } else {
        S.target.copy(S.placedMatrix);
      }
      S.target.decompose(tmpP, tmpQ, tmpS);
      // keep the dish upright: only the yaw of the anchored pose is used
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(tmpQ);
      tmpQ.setFromAxisAngle(UP, Math.atan2(fwd.x, fwd.z));

      // Anchor refinements are usually a few mm. Blend those over ~0.1 s so they never "pop".
      // Large corrections (relocalisation) happen while hidden, so snap.
      const jump = S.displayPos.distanceTo(tmpP);
      if (S.opacity < 0.05 || jump > 0.08) { S.displayPos.copy(tmpP); S.displayQuat.copy(tmpQ); }
      else {
        const a = 1 - Math.exp(-dt / 0.1);
        S.displayPos.lerp(tmpP, a);
        S.displayQuat.slerp(tmpQ, a);
      }
      holder.position.copy(S.displayPos);
      holder.quaternion.copy(S.displayQuat);

      // visibility: fade out within 0.2 s of lost tracking, fade in once tracking is stable for 0.25 s
      const anchorOk = !S.anchor || metrics.anchorTracked;
      const show = tracked && anchorOk && time - S.trackedSince > 250;
      S.opacity = THREE.MathUtils.clamp(S.opacity + (show ? dt / 0.25 : -dt / 0.2), 0, 1);
      setDishOpacity(dishRoot, S.opacity);
      ui.state(show ? 'placed' : (S.lostSince && time - S.lostSince > 6000 ? 'lost-long' : 'lost'));

      if (vp) metrics.dishView(vp, S.displayPos);

      // shadow light follows the dish so its small shadow map stays sharp
      sun.target.position.copy(S.displayPos);
      sun.position.copy(S.displayPos).addScaledVector(sunDir, 0.6);
    }

    if (debug) ui.debug(metrics, { lightEstimated: S.lightEstimated, phase: S.phase, anchor: !!S.anchor, hitStable: S.hitStable });
    renderer.render(scene, camera);
  });

  if (debug) window.__burger15 = { S, holder, metrics, resetPlacement, session };   // test harness hook (debug only)
  ui.onReset(() => resetPlacement());
  ui.onExit(() => session.end());
  ui.onReport(() => metrics.report({ light_estimation: S.lightEstimated, anchor_created: !!S.anchor }));

  session.addEventListener('end', () => {
    const rep = metrics.report({ light_estimation: S.lightEstimated, anchor_created: !!S.anchor });
    console.log('[Burger15 report]', JSON.stringify(rep));
    renderer.setAnimationLoop(null);
    if (S.anchor) { try { S.anchor.delete(); } catch {} }
    holder.remove(dishRoot);
    renderer.domElement.remove();
    renderer.dispose();
    onEnd && onEnd(rep);
  });
}
