// Loads one dish as a real-size Object3D whose origin is the centre of its footprint on the table.
// +Z of the returned group is the dish's front.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export async function loadDish(dish, root, onProgress) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(new URL(dish.web_glb || dish.glb, root).href, e => {
    if (onProgress && e.total) onProgress(e.loaded / e.total);
  });
  const model = gltf.scene;
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true;
    o.receiveShadow = false;           // a scan self-shadowing itself shows acne, not detail
    const m = o.material;
    if (m.map) m.map.anisotropy = 8;
  });

  // Real size: the scan is already in metres. `scale` is a correction factor once the real dish is measured.
  model.scale.setScalar(dish.scale || 1);
  const box = new THREE.Box3().setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.set(-c.x, -box.min.y, -c.z);      // footprint centre at origin, bottom on y = 0

  const dishRoot = new THREE.Group();
  dishRoot.name = 'dish';
  const front = new THREE.Group();
  front.rotation.y = THREE.MathUtils.degToRad(dish.front_yaw_deg || 0);
  front.add(model);
  dishRoot.add(front);

  const size = box.getSize(new THREE.Vector3());
  dishRoot.add(contactShadow(size.x, size.z));
  const shadowCatcher = new THREE.Mesh(
    new THREE.CircleGeometry(Math.max(size.x, size.z) * 1.6, 48).rotateX(-Math.PI / 2),
    new THREE.ShadowMaterial({ opacity: 0.32, depthWrite: false })
  );
  shadowCatcher.position.y = 0.0006;
  shadowCatcher.receiveShadow = true;
  shadowCatcher.renderOrder = 1;
  dishRoot.add(shadowCatcher);

  dishRoot.userData.size = size;
  dishRoot.userData.layers = (dish.layers || []).map(l => ({ ...l, obj: model.getObjectByName(l.node) })).filter(l => l.obj)
    .map(l => ({ ...l, baseY: l.obj.position.y, center: new THREE.Box3().setFromObject(l.obj).getCenter(new THREE.Vector3()) }));
  return dishRoot;
}

// Lift the layers apart to show what is inside. t = 0 closed, 1 open. AR always uses t = 0.
export const LAYER_GAP = 0.02;
export function setExplode(dishRoot, t) {
  dishRoot.userData.layers.forEach((l, i) => { l.obj.position.y = l.baseY + i * LAYER_GAP * t; });
}

// Soft ambient-occlusion pad right under the food: this is what makes it "sit" on the table.
function contactShadow(w, d) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0.0, 'rgba(0,0,0,0.62)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.48)');
  grad.addColorStop(0.78, 'rgba(0,0,0,0.16)');
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const pad = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.22, d * 1.22).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false })
  );
  pad.position.y = 0.0004;
  pad.renderOrder = 0;
  return pad;
}

// Fade the whole dish in/out (used while tracking is lost). Opaque materials are switched to
// transparent only during the fade so normal rendering keeps full depth sorting.
export function setDishOpacity(dishRoot, a) {
  dishRoot.visible = a > 0.01;
  dishRoot.traverse(o => {
    if (!o.isMesh) return;
    const m = o.material;
    if (m.userData.baseOpacity === undefined) {
      m.userData.baseOpacity = m.opacity;
      m.userData.baseTransparent = m.transparent;
    }
    m.opacity = m.userData.baseOpacity * a;
    const t = m.userData.baseTransparent || a < 0.999;
    if (m.transparent !== t) { m.transparent = t; m.needsUpdate = true; }
  });
}
