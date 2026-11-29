/** Build the four How-it-works stage costumes; originals remain untouched.
 * node frontend/scripts/build-stage-cassies.mjs
 */
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';
import { buildFrog, T } from './build-reference-frog.mjs';
import { decorateUpload } from './cassie-stages/upload.mjs';
import { decorateDetective } from './cassie-stages/detective.mjs';
import { decorateDirector } from './cassie-stages/director.mjs';
import { decorateAstronaut } from './cassie-stages/astronaut.mjs';

const stages = { upload: decorateUpload, find: decorateDetective, edit: decorateDirector, post: decorateAstronaut };
for (const [stage, decorate] of Object.entries(stages)) {
  const { scene, animations } = buildFrog();
  decorate(scene);
  scene.name = `Cassie_${stage}`;
  scene.userData.stage = stage;
  scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(scene);
  const buffer = await new GLTFExporter().parseAsync(scene, { binary: true, animations });
  const output = new URL(`../public/models/cassie_${stage}.glb`, import.meta.url);
  await writeFile(output, Buffer.from(buffer));
  console.log(`${stage}: ${buffer.byteLength} bytes; bounds ${box.min.toArray().map(n=>n.toFixed(2))} to ${box.max.toArray().map(n=>n.toFixed(2))}`);
}
