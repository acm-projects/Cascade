// NOTE: frog_pond_diver.glb is now built in Blender by frontend/blender/pond_cassie.py (the same Cassie, remastered).
// Running this older three.js script would overwrite it with the code-built version.
/** Dedicated pond Cassie with a rounded rear silhouette and preloaded dive equipment.
 * node frontend/scripts/build-pond-cassie.mjs; older frog assets are preserved.
 */
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';
import { buildFrog, T, m, mat, group, mesh, orb, block } from './build-reference-frog.mjs';
const {scene,animations}=buildFrog();
// Smooth Cassie, like the stage pictures: the shared frog is built from faceted balls, so swap each for a
// smooth round sphere of the same size and turn flat shading off (the other frog models stay faceted).
scene.traverse(object=>{
 if(!object.isMesh)return;
 if(object.geometry.type==='IcosahedronGeometry')object.geometry=new T.SphereGeometry(1,40,28);
 if(object.material.flatShading){object.material=object.material.clone();object.material.flatShading=false;}
});
const body=scene.getObjectByName('Body'),head=scene.getObjectByName('Head');
// Extend only the back hemisphere, leaving the face and its features in place.
const headMesh=scene.getObjectByName('RoundHead');headMesh.geometry=headMesh.geometry.clone();
const positions=headMesh.geometry.attributes.position;
for(let i=0;i<positions.count;i++)if(positions.getZ(i)<0)positions.setZ(i,positions.getZ(i)*1.42);
positions.needsUpdate=true;headMesh.geometry.computeVertexNormals();
orb('RoundedRump',body,[0,.17,-.16],[.285,.235,.21],m.skin,true);
const spot=mat('#72d834',.8,true);
for(const [i,x,y,z,r] of [[0,-.12,.24,-.325,.034],[1,.12,.24,-.325,.034],[2,0,.30,-.29,.045],[3,-.07,.14,-.36,.025],[4,.07,.14,-.36,.025]])orb('BackMark'+i,body,[x,y,z],[r,r,.012],spot);
const aqua=mat('#20c5d8',.3),yellow=mat('#ffd53a',.45),navy=mat('#1d4355',.65),silver=mat('#d0e4e7',.35);
function gear(name,parent,at){const g=group(name,parent,at);g.userData.divingGear=true;return g;}
// The dive mask (like a classic snorkel mask): one rounded yellow frame with a pale-blue glass lens across both eyes,
// sitting just in front of them (the eyeballs reach z 0.31), and a dark strap that wraps around the outside of the
// eye bumps and the back of the head, so nothing cuts into her eyes.
const goggles=gear('DivingGoggles',head,[0,0,0]);
const MASK={x:0,y:.23,z:.35,w:.8,h:.34,r:.15,rim:.04};   // just over the eyes, clear of the cheeks and smile
function roundedRect(w,h,r){const s=new T.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
const frameShape=roundedRect(MASK.w,MASK.h,MASK.r);
frameShape.holes.push(roundedRect(MASK.w-MASK.rim*2,MASK.h-MASK.rim*2,MASK.r-MASK.rim*.8));
const frameGeo=new T.ExtrudeGeometry(frameShape,{depth:.05,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:3,curveSegments:16});
frameGeo.translate(0,0,-.025);
mesh('MaskFrame',frameGeo,yellow,goggles,[MASK.x,MASK.y,MASK.z]);
const glass=new T.MeshStandardMaterial({color:'#9fe4ff',transparent:true,opacity:.38,roughness:.08,metalness:.1,depthWrite:false});
mesh('MaskGlass',new T.ShapeGeometry(roundedRect(MASK.w-MASK.rim*2+.01,MASK.h-MASK.rim*2+.01,MASK.r-MASK.rim*.8),12),glass,goggles,[MASK.x,MASK.y,MASK.z-.005]);
const glint=new T.MeshBasicMaterial({color:'#ffffff',transparent:true,opacity:.85});
for(const [x,y,w,h] of [[-.22,.33,.1,.022],[-.25,.29,.05,.018],[.16,.33,.1,.022],[.13,.29,.05,.018]]){
 const g=mesh('MaskGlint',new T.PlaneGeometry(w,h),glint,goggles,[x,y,MASK.z+.004]);g.rotation.z=.55;
}
for(const side of [-1,1])block('MaskStrapClip'+side,goggles,[side*(MASK.w/2+.005),MASK.y,MASK.z-.05],[.05,.09,.09],navy,.015);
const strapPath=new T.CatmullRomCurve3([[.42,.23,.3],[.44,.22,.1],[.41,.2,-.12],[.3,.18,-.29],[0,.17,-.37],[-.3,.18,-.29],[-.41,.2,-.12],[-.44,.22,.1],[-.42,.23,.3]].map(p=>new T.Vector3(...p)));
mesh('MaskStrap',new T.TubeGeometry(strapPath,64,.026,10,false),navy,goggles,[0,0,0]);
// The snorkel: a yellow tube clipped to the right of the mask, a red cap on top, a blue mouthpiece by her mouth
const snorkel=gear('DivingSnorkel',head,[0,0,0]);
const red=mat('#ff4d4d',.45),blue=mat('#3d9be0',.4);
const tubePoints=[[.2,-.1,.33],[.4,-.1,.3],[.53,-.02,.24],[.54,.2,.2],[.53,.42,.17]].map(p=>new T.Vector3(...p));
mesh('YellowSnorkel',new T.TubeGeometry(new T.CatmullRomCurve3(tubePoints),40,.03,12,false),yellow,snorkel,[0,0,0]);
mesh('SnorkelCap',new T.CylinderGeometry(.042,.038,.07,16),red,snorkel,[.53,.45,.17]);
block('SnorkelMouthpiece',snorkel,[.17,-.1,.335],[.1,.06,.05],blue,.02);
mesh('SnorkelClip',new T.TorusGeometry(.04,.012,8,16),blue,snorkel,[.54,.2,.2]).rotation.x=Math.PI/2;
const harness=gear('DivingHarness',body,[0,0,0]);
for(const x of [-.18,.18]){
 block('ScubaShoulderStrap'+x,harness,[x,.22,.22],[.036,.29,.025],navy,.01);
 block('ScubaBuckle'+x,harness,[x,.15,.244],[.052,.05,.018],silver,.008);
}
const tank=gear('DivingAirTank',body,[0,.18,-.37]);
mesh('TankCylinder',new T.CylinderGeometry(.10,.10,.30,24),aqua,tank,[0,0,0]);
for(const y of [-.15,.15])orb('TankCap'+y,tank,[0,y,0],[.10,.06,.10],aqua);
mesh('TankBand',new T.CylinderGeometry(.104,.104,.048,24),navy,tank,[0,-.025,0]);
block('AirValve',tank,[0,.22,0],[.06,.06,.06],navy,.01);
const hose=new T.CatmullRomCurve3([[.01,.20,-.01],[.18,.28,0],[.30,.24,.25],[.28,.22,.49]].map(p=>new T.Vector3(...p)));
mesh('AirHose',new T.TubeGeometry(hose,24,.014,8,false),navy,tank,[0,0,0]);
for(const side of [-1,1]){
 const label=side<0?'Left':'Right';const fin=gear('DiveFins'+label,scene.getObjectByName('HindLeg'+label),[side*.025,-.15,.26]);
 block('FinShoe'+label,fin,[0,0,0],[.18,.08,.17],yellow,.022);
 const shape=new T.Shape();shape.moveTo(-.075,0);shape.lineTo(-.13,.30);shape.quadraticCurveTo(0,.33,.13,.30);shape.lineTo(.075,0);shape.closePath();
 const blade=mesh('FinBlade'+label,new T.ExtrudeGeometry(shape,{depth:.018,bevelEnabled:true,bevelSize:.006,bevelThickness:.004,bevelSegments:1,steps:1}),yellow,fin,[0,-.015,.04]);blade.rotation.x=Math.PI/2;
}
scene.name='CassiePondDiver';
const buffer=await new GLTFExporter().parseAsync(scene,{binary:true,animations});
await writeFile(new URL('../public/models/frog_pond_diver.glb',import.meta.url),Buffer.from(buffer));
console.log(`Pond Cassie: ${buffer.byteLength} bytes; rounded back, Idle + Leap, six optional dive-gear groups.`);
