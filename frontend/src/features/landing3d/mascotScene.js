import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

// Small 3D views of the frog mascot, with a see-through background.
// Reference-inspired Cassie is built by scripts/build-reference-frog.mjs.
// The camera-kit version is used here; the pond uses the same frog without props.
// Both export Idle (breathing/blinking) and Leap (used by the pond) clips.
// (The earlier capybara mascot is still in frontend/blender/capybara.py and public/models/capybara.glb.)
//
// createMascotScene(canvas, { still }) - the whole frog idling at about 30 frames a second (no hopping: Sai's call;
//   the "Leap" clip is still in the model if it's ever wanted). Returns a function that stops it and frees its memory.
// mascotHeadPicture(size) - draws the frog's face once and resolves to a picture (a data URL),
//   for small badges. No 3D keeps running afterwards.
//
// The earlier Blender frog assets remain available in public/models.
const CASSIE_KIT = "camera";
const MODEL_URL = "/models/frog_reference_camera.glb";
// The camera kit is wider (the tripod stands beside her), so its view is pulled back and moved over a little
const FULL_VIEW = CASSIE_KIT === "camera"
  ? { from: [0.56, 1.35, 3.05], at: [0.32, 0.45, 0] }
  : { from: [0.35, 1.4, 3.0], at: [0, 0.4, 0] };

// plain: just Cassie herself, no camera - the smooth Blender one from the pond (blender/pond_cassie.py), with her
// dive gear hidden. Used in the AI Editor chat's header.
const PLAIN_URL = "/models/frog_pond_diver.glb";
const PLAIN_VIEW = { from: [0.35, 1.4, 3.0], at: [0, 0.45, 0] };
// director: Cassie as a film director (beret, clapperboard, director's chair), built in Blender by
// blender/director_cassie.py. "sit" is in the AI Editor chat's header; "stand" (next to the chair) is the other choice.
const DIRECTOR_URLS = { sit: "/models/cassie_director_sit.glb", stand: "/models/cassie_director_stand.glb",
  detective: "/models/cassie_find.glb",
  analyst: "/models/cassie_analyst.glb" };   // analyst: blender/analyst_cassie.py, on the Trend Analysis page   // the same detective costume used for the How It Works portrait

// Download each model once; every view makes its own copy of it
const modelPromises = new Map();
function loadModel(url = MODEL_URL) {
  if (!modelPromises.has(url)) {
    modelPromises.set(url, new GLTFLoader().loadAsync(url).catch((error) => {
      modelPromises.delete(url);   // let a later try download it again
      throw error;
    }));
  }
  return modelPromises.get(url);
}

function setUp(canvas, width, height) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.setSize(width, height, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#fff8e8", "#8a6a48", 1.7));
  const sun = new THREE.DirectionalLight("#fff3dc", 2.4);
  sun.position.set(3, 6, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  for (const side of ["left", "bottom"]) sun.shadow.camera[side] = -3;
  for (const side of ["right", "top"]) sun.shadow.camera[side] = 3;
  scene.add(sun);

  // A soft shadow on the "floor" so it looks like it's sitting on the panel
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShadowMaterial({ opacity: 0.18 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  return { renderer, scene };
}

// Put a copy of the Blender frog in the scene, with its idle loop playing
// Point the camera at a model from the front and a little above, far enough back that all of it fits
function frameAll(camera, object, closeness = 0.8, side = 0.12) {   // closeness: lower = closer; side: how far round to the right
  const box = new THREE.Box3().setFromObject(object);
  const center = box.getCenter(new THREE.Vector3());
  const radius = box.getSize(new THREE.Vector3()).length() / 2;
  const fit = radius / Math.sin(THREE.MathUtils.degToRad(Math.min(camera.fov, camera.fov * camera.aspect) / 2));
  camera.position.copy(center).add(new THREE.Vector3(side, 0.38, 1).normalize().multiplyScalar(fit * closeness));
  camera.lookAt(center);
}

function addMascot(scene, gltf, turn = 0.45) {
  const frog = gltf.scene.clone(true);
  frog.traverse((object) => {
    if (object.isMesh) {
      object.castShadow = !object.material.transparent;
      object.receiveShadow = true;
    }
    if (object.userData.divingGear) object.visible = false;   // the pond Cassie's dive gear stays off here
  });
  frog.rotation.y = turn;   // turned a little toward the side, so it reads as 3D
  scene.add(frog);
  const mixer = new THREE.AnimationMixer(frog);
  const clip = (name) => gltf.animations.find((item) => item.name === name);
  mixer.clipAction(clip("Idle")).play();
  return { mixer, frog };
}

function freeAll(scene, renderer) {
  const seen = new Set();
  scene.traverse((object) => {
    for (const thing of [object.geometry, object.material]) {
      if (thing && !seen.has(thing)) { seen.add(thing); thing.dispose(); }
    }
  });
  renderer.dispose();
  renderer.forceContextLoss();
}

export function createMascotScene(canvas, { still = false, plain = false, director = null } = {}) {
  const view = plain ? PLAIN_VIEW : FULL_VIEW;
  const url = director ? DIRECTOR_URLS[director] ?? DIRECTOR_URLS.sit : plain ? PLAIN_URL : MODEL_URL;
  const width = canvas.clientWidth || 160;
  const height = canvas.clientHeight || 130;
  const { renderer, scene } = setUp(canvas, width, height);
  // From the front, a little above
  const camera = new THREE.PerspectiveCamera(28, width / height, 0.1, 50);
  camera.position.set(...view.from);
  camera.lookAt(...view.at);

  let stopped = false;
  let mixer = null;
  let frame = 0;
  let timer = 0;
  const clock = new THREE.Clock();
  function loop() {
    mixer.update(clock.getDelta());
    renderer.render(scene, camera);
    timer = setTimeout(() => { frame = requestAnimationFrame(loop); }, 1000 / 30 - 4);
  }
  loadModel(url).then((gltf) => {
    if (stopped) return;
    let frog;
    const turn = director === "detective" ? 0.13 : director ? 0.3 : 0.45;
    ({ mixer, frog } = addMascot(scene, gltf, turn));
    // the analyst stands beside her easel: framed straight on, whole and centred (not cut off at the sides)
    if (director) frameAll(camera, frog, director === "analyst" ? 0.9 : 0.8, director === "analyst" ? 0 : 0.12);   // the chair makes her bigger than the other models, so fit the view to her
    if (still) {
      mixer.update(0);
      renderer.render(scene, camera);
    } else {
      loop();
    }
  }).catch(() => {});   // no model: the space just stays empty

  return () => {
    stopped = true;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    freeAll(scene, renderer);
  };
}

export async function mascotHeadPicture(size) {
  const gltf = await loadModel();
  const canvas = document.createElement("canvas");
  const { renderer, scene } = setUp(canvas, size, size);
  addMascot(scene, gltf).mixer.update(0);
  // Close on the frog's face and big eyes
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(0.3, 1.05, 1.65);
  camera.lookAt(0.02, 0.76, 0);
  renderer.render(scene, camera);
  const picture = canvas.toDataURL("image/png");
  freeAll(scene, renderer);
  return picture;
}
