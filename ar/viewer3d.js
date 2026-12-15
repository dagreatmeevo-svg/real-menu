// Interactive 3D preview (NOT augmented reality): orbit the real scan on a neutral stage.
// No automatic spinning; the customer drags to turn and pinches to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export function startViewer(container, dishRoot) {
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
  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 38 : 28;
    camera.updateProjectionMatrix();
  }
  home();
  resize();
  addEventListener('resize', resize);

  let running = true;
  renderer.setAnimationLoop(() => {
    if (!running) return;
    controls.update();
    renderer.render(scene, camera);
  });

  return {
    home,
    pause() { running = false; },
    resume() { running = true; if (dishRoot.parent !== scene) scene.add(dishRoot); },
    renderer,
  };
}
