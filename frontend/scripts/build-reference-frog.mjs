/** Rebuild Cassie's reference-inspired models: node frontend/scripts/build-reference-frog.mjs.
 * Procedural mesh source; no Blender dependency. Old frog assets are never overwritten.
 * +Y up, +Z forward. Idle and Leap match the existing app animation contract.
 */
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

// GLTFExporter uses the browser FileReader interface for its binary container.
globalThis.FileReader = class {
  readAsArrayBuffer(blob) { blob.arrayBuffer().then(result => { this.result=result; this.onloadend?.(); }); }
  readAsDataURL(blob) { blob.arrayBuffer().then(result => { this.result=`data:${blob.type};base64,${Buffer.from(result).toString('base64')}`; this.onloadend?.(); }); }
};
const mat=(color,roughness=.7,flatShading=false)=>new T.MeshStandardMaterial({color,roughness,flatShading});
const m={skin:mat('#83ee24',.72,true),head:mat('#87f32b',.68,true),dark:mat('#56bd27',.75,true),feet:mat('#a2f72e',.65,true),cream:mat('#f7ffce',.7),white:mat('#ffffff',.22),pupil:mat('#102d38',.12),pink:mat('#f99abd',.65),smile:mat('#24522e',.65),black:mat('#24333d'),blue:mat('#5eadd7',.3),red:mat('#ff5555')};
function group(name,parent,at=[0,0,0]) {const g=new T.Group();g.name=name;g.position.set(...at);parent.add(g);return g;}
function mesh(name,geo,material,parent,at,scale=[1,1,1]){const o=new T.Mesh(geo,material);o.name=name;o.position.set(...at);o.scale.set(...scale);parent.add(o);return o;}
function orb(name,parent,at,scale,material,faceted=false){return mesh(name,faceted?new T.IcosahedronGeometry(1,2):new T.SphereGeometry(1,32,24),material,parent,at,scale);}
function block(name,parent,at,size,material,r=.04){return mesh(name,new RoundedBoxGeometry(...size,3,r),material,parent,at);}
function rod(name,parent,a,b,r,material){const delta=new T.Vector3(...b).sub(new T.Vector3(...a));const o=mesh(name,new T.CylinderGeometry(r,r,delta.length(),10),material,parent,new T.Vector3(...a).add(new T.Vector3(...b)).multiplyScalar(.5).toArray());o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());return o;}
export function buildFrog(cameraKit = false){
 const scene=new T.Scene();scene.name='CassieReference';scene.userData={description:'Reference-inspired round lime frog with glossy eyes, pink cheeks and a U-shaped smile',generator:'Cascade build-reference-frog.mjs'};
 const root=group('Frog',scene);const body=group('Body',root,[0,.12,0]);
 orb('Torso',body,[0,.19,-.03],[.285,.255,.23],m.skin,true);
 block('CreamBelly',body,[0,.19,.185],[.40,.245,.10],m.cream,.055);
 const head=group('Head',body,[0,.48,.015]);
 orb('RoundHead',head,[0,0,0],[.46,.245,.29],m.head,true);
 const eyes=[];
 for(const side of [-1,1]){
  const label=side<0?'Left':'Right'; const eye=group('Eye'+label,head,[side*.205,.19,.04]);eyes.push(eye);
  orb('EyeSocket'+label,eye,[0,0,-.025],[.208,.22,.205],m.skin,true);
  orb('EyeWhite'+label,eye,[0,.012,.052],[.187,.198,.185],m.white);
  orb('GlossyPupil'+label,eye,[-.022,-.018,.205],[.112,.128,.067],m.pupil);
  orb('LargeHighlight'+label,eye,[-.055,.043,.266],[.035,.038,.014],m.white);
  orb('SmallHighlight'+label,eye,[.005,-.072,.271],[.017,.018,.01],m.white);
  orb('Blush'+label,head,[side*.325,-.085,.224],[.057,.032,.022],m.pink);
 }
 const smilePoints=Array.from({length:25},(_,i)=>{const t=Math.PI*i/24;return new T.Vector3(-.05*Math.cos(t),-.065-.038*Math.sin(t),.294);});
 mesh('HappySmile',new T.TubeGeometry(new T.CatmullRomCurve3(smilePoints),32,.012,8,false),m.smile,head,[0,0,0]);
 for(const x of [-.05,.05])orb('SmileEnd'+x,head,[x,-.065,.294],[.012,.012,.012],m.smile);
 const legs=[],arms=[];
 for(const side of [-1,1]){
  const label=side<0?'Left':'Right';const leg=group('HindLeg'+label,root,[side*.245,.19,-.055]);legs.push(leg);
  orb('FoldedThigh'+label,leg,[side*.045,-.025,0],[.14,.18,.18],m.dark,true);
  orb('Shin'+label,leg,[side*.03,-.09,.14],[.10,.10,.12],m.skin,true);
  block('Foot'+label,leg,[side*.025,-.155,.22],[.17,.07,.23],m.feet,.025);
  const arm=group('Arm'+label,body,[side*.255,.23,.06]);arms.push(arm);
  orb('UpperArm'+label,arm,[side*.055,-.035,.025],[.075,.105,.075],m.skin,true);
  block('LittleHand'+label,arm,[side*.025,-.11,.13],[.12,.105,.12],m.feet,.035);
 }
 if(cameraKit){
  const kit=group('CameraKit',root,[.64,0,-.03]);
  for(const a of [0,2.094,4.189])rod('Tripod'+a,kit,[0,.55,0],[Math.sin(a)*.15,.015,Math.cos(a)*.15],.012,m.black);
  block('Camera',kit,[0,.65,0],[.23,.15,.13],m.black,.025);
  block('Viewfinder',kit,[-.04,.75,0],[.09,.045,.09],m.black,.01);
  const ring=mesh('LensRing',new T.CylinderGeometry(.062,.062,.035,24),m.blue,kit,[0,.65,.08]);ring.rotation.x=Math.PI/2;
  orb('Lens',kit,[0,.65,.102],[.042,.042,.012],m.pupil);orb('LensShine',kit,[-.012,.666,.114],[.012,.012,.004],m.white);
  orb('RecordLight',kit,[.082,.696,.07],[.012,.012,.008],m.red);
 }
 const idle=[new T.VectorKeyframeTrack('Body.scale',[0,1,2,3,4],[1,1,1,1,1.025,1,1,1,1,1,1.025,1,1,1,1])];
 for(const eye of eyes)idle.push(new T.VectorKeyframeTrack(eye.name+'.scale',[0,2.8,2.93,3.06,4],[1,1,1,1,1,1,1,.08,1,1,1,1,1,1,1]));
 const leap=[new T.VectorKeyframeTrack('Body.scale',[0,.13,.27,.46,.64,.8],[1,1,1,1.08,.8,1.02,.94,1.12,1,.96,1.04,1,1.08,.84,1,1,1,1]),new T.VectorKeyframeTrack('Body.position',[0,.13,.27,.46,.64,.8],[0,.12,0,0,.08,0,0,.15,0,0,.15,0,0,.08,0,0,.12,0])];
 for(const leg of legs){const values=[0,-.2,-1.1,-.8,.1,0].flatMap(a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),a).toArray());leap.push(new T.QuaternionKeyframeTrack(leg.name+'.quaternion',[0,.13,.27,.46,.64,.8],values));}
 for(const arm of arms){const values=[0,.1,-.65,-.4,.1,0].flatMap(a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),a).toArray());leap.push(new T.QuaternionKeyframeTrack(arm.name+'.quaternion',[0,.13,.27,.46,.64,.8],values));}
 return {scene,animations:[new T.AnimationClip('Idle',4,idle),new T.AnimationClip('Leap',.8,leap)]};
}
export { T, m, mat, group, mesh, orb, block, rod };

// Importing the builder for stage costumes never rewrites the original reference assets.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const kit of [false, true]) {
    const { scene, animations } = buildFrog(kit);
    const output = new URL(`../public/models/frog_reference${kit ? '_camera' : ''}.glb`, import.meta.url);
    const buffer = await new GLTFExporter().parseAsync(scene, { binary: true, animations });
    await writeFile(output, Buffer.from(buffer));
    console.log(`${output.pathname}: ${buffer.byteLength} bytes; Idle + Leap`);
  }
}
