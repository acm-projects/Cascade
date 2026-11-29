/** Dedicated pond Cassie with a rounded rear silhouette and preloaded dive equipment.
 * node frontend/scripts/build-pond-cassie.mjs; older frog assets are preserved.
 */
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { writeFile } from 'node:fs/promises';
import { buildFrog, T, m, mat, group, mesh, orb, block } from './build-reference-frog.mjs';
const {scene,animations}=buildFrog();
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
const goggles=gear('DivingGoggles',head,[0,0,0]);
for(const side of [-1,1]){
 mesh('GoggleRim'+side,new T.TorusGeometry(.205,.019,10,36),aqua,goggles,[side*.205,.202,.292],[1,1.04,1]);
 const glass=new T.MeshStandardMaterial({color:'#d0f8ff',transparent:true,opacity:.055,roughness:.1,depthWrite:false});
 orb('GoggleLens'+side,goggles,[side*.205,.202,.289],[.187,.19,.015],glass);
 block('GoggleSideClip'+side,goggles,[side*.408,.202,.16],[.035,.06,.10],navy,.01);
}
block('GoggleBridge',goggles,[0,.202,.292],[.07,.032,.035],aqua,.012);
const strap=mesh('GoggleStrap',new T.TorusGeometry(.37,.018,8,40),navy,goggles,[0,.15,-.035],[1.18,1,.80]);strap.rotation.x=Math.PI/2;
const snorkel=gear('DivingSnorkel',head,[0,0,0]);
const tubePoints=[[.31,-.065,.31],[.48,-.06,.28],[.51,.02,.20],[.51,.35,.10],[.51,.52,.08]].map(p=>new T.Vector3(...p));
mesh('YellowSnorkel',new T.TubeGeometry(new T.CatmullRomCurve3(tubePoints),40,.028,10,false),yellow,snorkel,[0,0,0]);
block('SnorkelTop',snorkel,[.51,.53,.08],[.09,.075,.075],yellow,.016);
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
