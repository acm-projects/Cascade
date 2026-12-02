/** Build analyst Cassie (Trend Analysis page) on the same reference frog as the How It Works stages.
 * node frontend/scripts/build-analyst-cassie.mjs
 * (This replaces the smooth Blender version from blender/analyst_cassie.py, which writes the same file.)
 */
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';
import { buildFrog, T } from './build-reference-frog.mjs';
import { decorateAnalyst, analystIdle } from './cassie-stages/analyst.mjs';

const { scene, animations } = buildFrog();
decorateAnalyst(scene);
scene.name = 'Cassie_analyst';
scene.updateMatrixWorld(true);
const box = new T.Box3().setFromObject(scene);
const buffer = await new GLTFExporter().parseAsync(scene, { binary: true, animations: analystIdle(animations) });
const output = new URL('../public/models/cassie_analyst.glb', import.meta.url);
await writeFile(output, Buffer.from(buffer));
console.log(`analyst: ${buffer.byteLength} bytes; bounds ${box.min.toArray().map(n => n.toFixed(2))} to ${box.max.toArray().map(n => n.toFixed(2))}`);
