// Cassie swimming on the Projects page (components/CassieSwimmer.jsx): the real 3D pond Cassie in her diving
// gear (goggles, snorkel, air tank, fins), turned to face right, leaning into a swim. Her fins flutter-kick,
// her arms paddle, and she bobs and drifts a little, like she's treading water next to your projects.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";

const DIVER_URL = "/models/frog_pond_diver.glb";   // built by scripts/build-pond-cassie.mjs
const FACING = 0.65;   // turned this far to the right (radians): facing right, but you still see her face
const LEAN = 0.32;     // leaning forward into the swim

export async function createSwimmerScene(canvas, { still = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight("#e8fbff", "#1d5a6e", 2.0));
  const sun = new THREE.DirectionalLight("#fff6e0", 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const rim = new THREE.DirectionalLight("#7ff0ff", 1.2);   // a cool light from behind, like light through water
  rim.position.set(-3, 2, -3);
  scene.add(rim);

  const draco = new DRACOLoader().setDecoderPath("/draco/");
  const gltf = await new GLTFLoader().setDRACOLoader(draco).loadAsync(DIVER_URL).finally(() => draco.dispose());
  const model = gltf.scene;
  model.traverse((object) => { if (object.userData.divingGear) object.visible = true; });   // all her gear on

  // turn (outer) and lean (inner), so the lean is always forward, toward where she's facing
  const lean = new THREE.Group();
  lean.add(model);
  lean.rotation.x = LEAN;
  const turn = new THREE.Group();
  turn.add(lean);
  turn.rotation.y = FACING;
  scene.add(turn);

  // Frame all of her, snorkel tip to fins, whatever shape the box is, with room for her bobbing and turning
  const box = new THREE.Box3().setFromObject(turn);
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const halfHeight = (size.y / 2) * 1.2;
  const halfWidth = (Math.max(size.x, size.z) / 2) * 1.15;
  function frameHer() {
    const slope = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const distance = Math.max(halfHeight / slope, halfWidth / (slope * camera.aspect)) + size.z / 2;
    camera.position.set(center.x, center.y + distance * 0.06, center.z + distance);
    camera.lookAt(center);
  }

  // The parts that move, with where they started
  const part = (name) => {
    const object = model.getObjectByName(name);
    return object ? { object, x: object.rotation.x, y: object.rotation.y, z: object.rotation.z } : null;
  };
  const legs = [part("HindLegLeft"), part("HindLegRight")];
  const arms = [part("ArmLeft"), part("ArmRight")];
  const head = part("Head");

  function fit() {
    const parent = canvas.parentElement;
    const width = parent.clientWidth || 1;
    const height = parent.clientHeight || 1;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    frameHer();
  }

  function pose(time) {
    // flutter kick: the legs swing opposite ways, quickly
    legs.forEach((leg, i) => {
      if (leg) leg.object.rotation.x = leg.x + Math.sin(time * 7 + i * Math.PI) * 0.45;
    });
    // arms paddle in slow circles, out of step with each other
    arms.forEach((arm, i) => {
      if (!arm) return;
      const side = i === 0 ? 1 : -1;
      arm.object.rotation.x = arm.x + Math.sin(time * 2.6 + i * Math.PI) * 0.5;
      arm.object.rotation.z = arm.z + side * (0.15 + Math.cos(time * 2.6 + i * Math.PI) * 0.18);
    });
    // her head bobs a little with each kick and looks around now and then
    if (head) {
      head.object.rotation.x = head.x + Math.sin(time * 3.5) * 0.05;
      head.object.rotation.y = head.y + Math.sin(time * 0.7) * 0.18;
    }
    // the whole body: bob up and down, drift side to side, rock with the strokes
    turn.position.y = Math.sin(time * 1.4) * 0.06;
    turn.position.x = Math.sin(time * 0.5) * 0.05;
    turn.rotation.y = FACING + Math.sin(time * 0.6) * 0.08;
    lean.rotation.x = LEAN + Math.sin(time * 1.4 + 0.6) * 0.06;
    lean.rotation.z = Math.sin(time * 2.6) * 0.05;
  }

  let frame = 0;
  let stopped = false;
  const start = performance.now();
  function draw() {
    pose(still ? 0.6 : (performance.now() - start) / 1000);
    renderer.render(scene, camera);
  }
  function loop() {
    if (stopped) return;
    draw();
    frame = requestAnimationFrame(loop);
  }
  const observer = new ResizeObserver(() => { fit(); draw(); });
  observer.observe(canvas.parentElement);
  fit();
  if (still) draw();
  else loop();

  return {
    stop() {
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
