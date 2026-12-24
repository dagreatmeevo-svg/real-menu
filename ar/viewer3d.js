// Interactive 3D preview (NOT augmented reality): orbit the real scan on a neutral stage.
// No automatic spinning; the customer drags to turn and pinches to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setExplode, LAYER_GAP } from './dish.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function startViewer(container, dishRoot, onFirstFrame) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.45;

  const hemi = new THREE.HemisphereLight(0xffffff, 0x8d7b68, 0.75);
  const sun = new THREE.DirectionalLight(0xfff3e4, 1.15);
  sun.position.set(0.25, 0.6, 0.35);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -0.18, right: 0.18, top: 0.18, bottom: -0.18, near: 0.05, far: 1.5 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.002;
  sun.shadow.radius = 6;
  scene.add(hemi, sun);
  scene.add(dishRoot);

  const size = dishRoot.userData.size;
  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 10);
  const target = new THREE.Vector3(0, size.y * 0.45, 0);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(target);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 0.14;
  controls.maxDistance = 0.8;
  controls.maxPolarAngle = Math.PI * 0.53;     // a little below the table edge, never underneath
  controls.autoRotate = false;

  function home() {
    camera.position.set(0, size.y * 2.2, 0.56);
    controls.target.copy(target);
    controls.update();
  }
  // The dish is centred in the free space between the page's title and its buttons, not behind them.
  let shift = null;
  function freeCentre() {
    const top = document.querySelector('#title')?.getBoundingClientRect().bottom || 0;
    const bottom = document.querySelector(document.body.classList.contains('open') ? '#actions' : 'footer')?.getBoundingClientRect().top || container.clientHeight;
    return container.clientHeight / 2 - (top + bottom) / 2;
  }
  function frame(dt) {
    const want = freeCentre();
    if (shift !== null && Math.abs(want - shift) < 0.5) return;
    shift = shift === null ? want : shift + (want - shift) * (1 - Math.exp(-dt / 0.14));
    const w = container.clientWidth, h = container.clientHeight;
    camera.setViewOffset(w, h, 0, shift, w, h);
  }
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 38 : 28;
    shift = null;
    frame(0);
  }
  home();
  resize();
  addEventListener('resize', resize);

  // ---- layers: open / close, with one label per ingredient following its layer
  const layers = dishRoot.userData.layers;
  const lift = Math.max(0, layers.length - 1) * LAYER_GAP;
  const labels = layers.map(l => {
    if (!l.label) return null;
    const e = document.createElement('div');
    e.className = 'layer-label';
    e.textContent = l.label;
    container.appendChild(e);
    return e;
  });
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let open = 0, wanted = 0;
  const v = new THREE.Vector3();
  function stepLayers(dt) {
    if (open !== wanted) {
      const before = open;
      open = still ? wanted : open + (wanted - open) * (1 - Math.exp(-dt / 0.14));
      if (Math.abs(open - wanted) < 0.002) open = wanted;
      setExplode(dishRoot, open);
      // keep the whole stack in frame: raise the target and step back by the same proportion
      const dy = (open - before) * lift * 0.5;
      controls.target.y += dy;
      camera.position.y += dy;
      const zoom = (1 + open * lift * 2.6) / (1 + before * lift * 2.6);
      camera.position.sub(controls.target).multiplyScalar(zoom).add(controls.target);
    }
    if (open < 0.02) { labels.forEach(e => e && (e.style.opacity = 0)); return; }
    const h = container.clientHeight;
    let last = Infinity;
    camera.updateMatrixWorld();
    layers.forEach((l, i) => {                      // bottom to top; keep labels at least 24 px apart
      if (!labels[i]) return;
      v.copy(l.center); v.y += i * LAYER_GAP * open;
      const y = Math.min((0.5 - v.project(camera).y / 2) * h, last - 24);
      last = y;
      labels[i].style.transform = `translateY(${y.toFixed(1)}px) translateY(-50%)`;
      labels[i].style.opacity = Math.max(0, open * 2 - 1);
    });
  }

  let running = true, prev = 0;
  renderer.setAnimationLoop(t => {
    const dt = Math.min(0.05, (t - prev) / 1000); prev = t;
    if (!running) return;
    controls.update();
    frame(dt);
    stepLayers(dt);
    renderer.render(scene, camera);
    if (onFirstFrame) { onFirstFrame(); onFirstFrame = null; }
  });

  return {
    home,
    setOpen(on) { wanted = on ? 1 : 0; },
    closeNow() { open = wanted = 0; setExplode(dishRoot, 0); labels.forEach(e => e && (e.style.opacity = 0)); home(); },
    pause() { running = false; },
    resume() { running = true; if (dishRoot.parent !== scene) scene.add(dishRoot); },
    renderer,
  };
}
