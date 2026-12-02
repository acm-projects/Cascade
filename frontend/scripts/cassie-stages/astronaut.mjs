/** Cassie heads for orbit: a spacesuit with a glass bubble helmet, and a toy rocket ready to launch. */
import { T, m, mat, group, mesh, orb, block, rod } from '../build-reference-frog.mjs';

export function decorateAstronaut(scene) {
  const root = scene.getObjectByName('Frog');
  const body = scene.getObjectByName('Body');
  const head = scene.getObjectByName('Head');
  const white = mat('#f4f7f0', .55);
  const seam = mat('#b6d0d8', .65);
  const navy = mat('#244c66', .55);
  const blue = mat('#54d4ef', .28);
  const red = mat('#ef5c46', .55);
  const orange = mat('#ffad42', .45);
  const gold = mat('#ffd867', .4);

  // The gloves stay green: her hands, face and huge eyes remain unmistakably Cassie.
  scene.getObjectByName('CreamBelly').visible = false;
  block('AstroSuitChest', body, [0, .19, .19], [.415, .26, .115], white, .055);
  block('AstroControlPanel', body, [0, .22, .255], [.18, .12, .025], navy, .018);
  block('AstroPanelScreen', body, [-.025, .235, .272], [.085, .042, .012], blue, .007);
  for (const [i, color] of [red, gold, blue].entries()) {
    orb(`AstroPanelButton${i}`, body, [-.05 + i * .05, .185, .274], [.012, .012, .006], color);
  }
  for (const side of [-1, 1]) {
    const label = side < 0 ? 'Left' : 'Right';
    scene.getObjectByName(`FoldedThigh${label}`).material = white;
    scene.getObjectByName(`Shin${label}`).material = white;
    scene.getObjectByName(`Foot${label}`).material = white;
    const arm = scene.getObjectByName(`Arm${label}`);
    scene.getObjectByName(`UpperArm${label}`).material = white;
    block(`AstroWristSeal${label}`, arm, [side * .025, -.078, .13], [.128, .045, .125], navy, .012);
    const foot = scene.getObjectByName(`Foot${label}`);
    block(`AstroBootSole${label}`, foot, [0, -.028, 0], [.178, .022, .235], navy, .008);
  }
  block('AstroLifeSupport', body, [0, .21, -.28], [.32, .31, .16], white, .04);
  for (const x of [-.105, .105]) {
    mesh(`AstroAirTank${x}`, new T.CylinderGeometry(.045, .045, .24, 12), seam, body, [x, .22, -.39]);
  }
  // A real bubble helmet: a clear glass dome over her whole head (big eyes and all), sitting on a chunky navy collar.
  // (It used to be a white ring round her face with a nearly invisible visor, so it read as just a ring.)
  const collar = mesh('AstroNeckSeal', new T.TorusGeometry(.4, .045, 12, 48), navy, body, [0, .2, .0]);
  collar.rotation.x = Math.PI / 2;
  collar.scale.set(1.18, .98, 1);
  mesh('AstroCollarTrim', new T.TorusGeometry(.4, .018, 8, 48), white, body, [0, .235, 0]).rotation.x = Math.PI / 2;

  const helmet = group('AstroHelmet', head, [0, .1, -.01]);
  const glass = new T.MeshStandardMaterial({
    color: '#d6f3ff', transparent: true, opacity: .2,
    roughness: .04, metalness: .15, depthWrite: false, side: T.DoubleSide,
  });
  // the dome: most of a sphere, open at the bottom where it meets the collar
  mesh('AstroHelmetDome', new T.SphereGeometry(1, 48, 32, 0, Math.PI * 2, 0, Math.PI * .76), glass, helmet, [0, 0, 0], [.6, .52, .55]);
  // shine on the glass: a long curved streak up the top left, and a little one beside it
  const streak = (radius, from, to, name, width) => {
    const points = Array.from({ length: 18 }, (_, i) => {
      const t = from + (to - from) * i / 17;
      return new T.Vector3(-Math.cos(t) * .6 * radius, Math.sin(t) * .52 * radius, .55 * Math.sqrt(Math.max(0, 1 - radius * radius)) + .02);
    });
    mesh(name, new T.TubeGeometry(new T.CatmullRomCurve3(points), 24, width, 6, false), white, helmet, [0, 0, 0]);
  };
  streak(.86, .55, 1.25, 'AstroVisorShine', .014);
  streak(.72, .7, .95, 'AstroVisorShineSmall', .01);
  for (const side of [-1, 1]) {   // little lights on the collar, either side
    orb(`AstroHelmetHinge${side}`, body, [side * .43, .215, .06], [.04, .04, .03], navy);
    orb(`AstroHingeLight${side}`, body, [side * .43, .225, .09], [.02, .02, .01], blue);
  }

  const rocket = group('PostRocket', root, [.79, .03, -.025]);
  rocket.rotation.z = -.075;
  const rocketWhite = mat('#fff9e9', .45);
  mesh('RocketHull', new T.CylinderGeometry(.155, .155, .65, 24), rocketWhite, rocket, [0, .64, 0]);
  orb('RocketShoulder', rocket, [0, .94, 0], [.155, .09, .155], rocketWhite);
  mesh('RocketNose', new T.ConeGeometry(.155, .28, 24), red, rocket, [0, 1.09, 0]);
  for (const y of [.365, .87]) {
    mesh(`RocketBlueBand${y}`, new T.CylinderGeometry(.16, .16, .035, 24), navy, rocket, [0, y, 0]);
  }
  const portRing = mesh('RocketPortholeRim', new T.TorusGeometry(.068, .014, 8, 32), navy, rocket, [0, .7, .153]);
  const port = mesh('RocketPorthole', new T.CircleGeometry(.059, 32), blue, rocket, [0, .7, .165]);
  orb('RocketWindowShine', rocket, [-.019, .72, .169], [.014, .022, .003], white);
  orb('RocketWindowShineSmall', rocket, [.019, .678, .17], [.008, .008, .003], white);

  // Four swept fins are true extruded shapes, not flat decals.
  const finShape = new T.Shape();
  finShape.moveTo(.12, .4);
  finShape.lineTo(.25, .23);
  finShape.lineTo(.25, .075);
  finShape.lineTo(.125, .17);
  finShape.closePath();
  const finGeometry = new T.ExtrudeGeometry(finShape, { depth: .035, bevelEnabled: true, bevelSegments: 2, steps: 1, bevelSize: .008, bevelThickness: .008 });
  finGeometry.translate(0, 0, -.0175);
  for (let i = 0; i < 4; i++) {
    const fin = mesh(`RocketFin${i}`, finGeometry, red, rocket, [0, 0, 0]);
    fin.rotation.y = i * Math.PI / 2;
  }
  mesh('RocketEngineBell', new T.CylinderGeometry(.09, .12, .09, 16), navy, rocket, [0, .27, 0]);
  const flame = mesh('RocketOrangeFlame', new T.ConeGeometry(.08, .21, 12), orange, rocket, [0, .13, 0]);
  flame.rotation.z = Math.PI;
  const core = mesh('RocketFlameCore', new T.ConeGeometry(.04, .14, 12), gold, rocket, [0, .16, .045]);
  core.rotation.z = Math.PI;
  scene.userData.stage = 'post';
  scene.userData.character = 'Astronaut Cassie in a glass bubble helmet, with a rocket ship';
  return scene;
}
