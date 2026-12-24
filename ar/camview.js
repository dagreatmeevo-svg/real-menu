// Live camera view for phones whose browser has no world tracking (no ARCore / no WebXR).
// The rear camera fills the screen and the dish is drawn over it at real scale.
//
// What it does: the phone's motion sensors give the camera's tilt and direction, so the dish sits on the
// table plane with the right perspective and stays put while the phone turns or tilts.
// What it cannot do: know that the phone has moved sideways or forwards. That needs xr.js / Quick Look,
// so the page tells the customer to stay in place, and never calls this "tracked to your table".
// Nothing is detected in the picture (that is what made the old paper tracker shake). One tap locks the dish;
// later taps do nothing, a one-finger drag turns the dish and a two-finger pinch adjusts its distance.
import * as THREE from 'three';
import { setDishOpacity } from './dish.js';

const LONG_SIDE_FOV = 70;          // degrees, main phone camera (23-26 mm equivalent), long side of the picture
const PHONE_HEIGHT = 0.38;         // metres above the table for a seated customer
const UP = new THREE.Vector3(0, 1, 0);

export const cameraAvailable = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

export async function startCameraView({ dishRoot, overlay, ui, onEnd }) {
  // iOS only grants motion access from inside the tap itself, so ask before anything is awaited
  const motion = window.DeviceOrientationEvent?.requestPermission?.().catch(() => 'denied');
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
  });
  await motion;

  const box = document.createElement('div');
  box.className = 'cam-view';
  const video = document.createElement('video');
  video.muted = video.playsInline = video.autoplay = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  box.append(video, renderer.domElement);
  overlay.before(box);
  await video.play().catch(() => {});

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.01, 10);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x8d7b68, 1.5);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -0.18, right: 0.18, top: 0.18, bottom: -0.18, near: 0.05, far: 1.2 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.002;
  sun.shadow.radius = 6;
  const holder = new THREE.Group();
  holder.add(dishRoot);
  scene.add(hemi, sun, sun.target, holder);
  setDishOpacity(dishRoot, 1);

  // ---- match the 3D camera to the visible part of the video (object-fit: cover)
  function resize() {
    const w = innerWidth, h = innerHeight, vw = video.videoWidth || w, vh = video.videoHeight || h;
    renderer.setPixelRatio(Math.min(2.5, devicePixelRatio));
    renderer.setSize(w, h);
    const s = Math.max(w / vw, h / vh);                                  // cover scale
    const f = Math.max(vw, vh) * s / 2 / Math.tan(THREE.MathUtils.degToRad(LONG_SIDE_FOV / 2));   // focal length in screen px
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(h / 2 / f));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();
  video.addEventListener('resize', resize);
  addEventListener('resize', resize);

  // ---- phone direction from the motion sensors (Y up)
  const goal = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(-42));
  const toCamera = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2);   // sensor frame -> looking out of the back
  const euler = new THREE.Euler(), roll = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  let sensors = false;
  function onMotion(e) {
    if (e.beta === null || e.gamma === null) return;
    const r = THREE.MathUtils.degToRad;
    euler.set(r(e.beta), r(e.alpha || 0), -r(e.gamma), 'YXZ');
    goal.setFromEuler(euler).multiply(toCamera)
      .multiply(roll.setFromAxisAngle(Z, -r(screen.orientation?.angle ?? window.orientation ?? 0)));
    if (!sensors) camera.quaternion.copy(goal);
    sensors = true;
  }
  addEventListener('deviceorientation', onMotion);
  camera.quaternion.copy(goal);

  // ---- state
  const S = { phase: 'aiming', ok: false, yaw: 0, turn: 0, zoom: 1, taps: 0 };
  const eye = new THREE.Vector3(0, PHONE_HEIGHT, 0), dir = new THREE.Vector3(), spot = new THREE.Vector3();
  function reset() { S.phase = 'aiming'; S.turn = 0; S.zoom = 1; }

  // ---- fingers
  const fingers = new Map();
  let travel = 0, multi = false, pinch = 0;
  const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  box.onpointerdown = e => {
    if (!fingers.size) { travel = 0; multi = false; }
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) { multi = true; pinch = gap(); }
  };
  box.onpointermove = e => {
    const p = fingers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    travel += Math.hypot(dx, dy);
    if (fingers.size === 2) { const g = gap(); S.zoom = THREE.MathUtils.clamp(S.zoom * pinch / g, 0.5, 2.2); pinch = g; }
    else if (!multi && travel > 10) S.turn += dx * 0.011;
  };
  box.onpointerup = box.onpointercancel = e => {
    if (!fingers.delete(e.pointerId) || fingers.size) return;
    if (e.type !== 'pointerup' || multi || travel > 10) return;
    if (S.phase === 'aiming' && S.ok) { S.phase = 'placed'; navigator.vibrate?.(15); }
    else S.taps++;
  };

  // ---- room light: brightness and tint of the picture, twice a second
  const px = document.createElement('canvas'); px.width = px.height = 8;
  const pg = px.getContext('2d', { willReadFrequently: true });
  const light = new THREE.Color(1, 1, 1), lightGoal = new THREE.Color(1, 1, 1);
  let level = 1, levelGoal = 1, lastLight = 0;
  function readLight(t) {
    if (t - lastLight < 500 || video.readyState < 2) return;
    lastLight = t;
    pg.drawImage(video, 0, 0, 8, 8);
    const d = pg.getImageData(0, 0, 8, 8).data;
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    const m = Math.max(1, (r + g + b) / 3), n = d.length / 4;
    levelGoal = THREE.MathUtils.clamp(0.55 + m / n / 255 * 1.0, 0.6, 1.25);
    lightGoal.setRGB(1 + (r / m - 1) * 0.3, 1 + (g / m - 1) * 0.3, 1 + (b / m - 1) * 0.3);   // a hint of the room's tint
  }

  let last = 0, ended = false;
  renderer.setAnimationLoop(t => {
    const dt = Math.min(0.1, (t - last) / 1000 || 0.016); last = t;
    // steady hand: small sensor noise is averaged out, real turns are followed at once
    const off = camera.quaternion.angleTo(goal);
    camera.quaternion.slerp(goal, 1 - Math.exp(-dt / (off < 0.006 ? 0.18 : off < 0.03 ? 0.07 : 0.025)));

    if (S.phase === 'aiming') {
      camera.position.copy(eye);
      dir.set(0, 0, -1).applyQuaternion(camera.quaternion);
      S.ok = dir.y < -0.26;                                             // at least 15 degrees down, so the spot is on the table
      if (S.ok) {
        spot.copy(eye).addScaledVector(dir, -PHONE_HEIGHT / dir.y); spot.y = 0;
        S.yaw = Math.atan2(eye.x - spot.x, eye.z - spot.z);
      }
      ui.state(S.ok ? 'ready' : 'scanning');
    } else ui.state('placed');
    camera.position.copy(eye).sub(spot).multiplyScalar(S.zoom).add(spot);
    holder.visible = S.ok || S.phase === 'placed';
    holder.position.copy(spot);
    holder.rotation.y = S.yaw + S.turn;

    readLight(t);
    const k = 1 - Math.exp(-dt / 0.6);
    level += (levelGoal - level) * k; light.lerp(lightGoal, k);
    hemi.color.copy(light); sun.color.copy(light);
    hemi.intensity = 1.5 * level; sun.intensity = 1.5 * level;
    sun.target.position.copy(spot);
    sun.position.set(-0.25, 0.5, 0.2).applyAxisAngle(UP, S.yaw).add(spot);
    renderer.render(scene, camera);
  });

  function end() {
    if (ended) return;
    ended = true;
    renderer.setAnimationLoop(null);
    stream.getTracks().forEach(tr => tr.stop());                        // camera light off
    removeEventListener('deviceorientation', onMotion);
    removeEventListener('resize', resize);
    removeEventListener('pagehide', end);
    holder.remove(dishRoot);
    box.remove();
    renderer.dispose();
    onEnd?.();
  }
  addEventListener('pagehide', end);
  stream.getVideoTracks()[0]?.addEventListener('ended', end);
  ui.onReset(reset);
  ui.onExit(end);
  return { S, holder, camera, end, get sensors() { return sensors; } };
}
