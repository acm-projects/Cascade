/** Detective Cassie's tailored coat, deerstalker and hand-held magnifier. */
import { T, m, mat, group, mesh, orb, block, rod } from '../build-reference-frog.mjs';

export function decorateDetective(scene) {
  const body = scene.getObjectByName('Body');
  const head = scene.getObjectByName('Head');
  const coat = mat('#bf9561', .88, true);
  const lapel = mat('#e4bc83', .82, true);
  const seam = mat('#765334', .82);
  const brass = mat('#cda450', .4);
  brass.metalness = .45;
  const dark = mat('#39433c', .68);
  const hatFabric = mat('#ac8658', .92, true);

  // The open, double-breasted coat retains a little cream shirt at the collar.
  const tailoring = group('DetectiveTrenchCoat', body);
  block('CoatBody', tailoring, [0, .165, -.02], [.51, .32, .43], coat, .065);
  for (const side of [-1, 1]) {
    const suffix = side < 0 ? 'Left' : 'Right';
    block(`CoatFront${suffix}`, tailoring, [side * .137, .155, .218], [.235, .30, .045], coat, .025);
    block(`CoatPocket${suffix}`, tailoring, [side * .17, .095, .247], [.12, .065, .015], lapel, .012);
    const pocketSeam = block(`PocketFlap${suffix}`, tailoring, [side * .17, .126, .26], [.12, .018, .012], seam, .005);
    pocketSeam.rotation.z = side * .07;

    // Crisp lapel polygons form a recognisable V beneath Cassie's chin.
    const shape = new T.Shape();
    shape.moveTo(side * .045, .325);
    shape.lineTo(side * .21, .325);
    shape.lineTo(side * .155, .235);
    shape.lineTo(side * .19, .225);
    shape.lineTo(side * .055, .15);
    shape.closePath();
    mesh(`TrenchLapel${suffix}`, new T.ExtrudeGeometry(shape, { depth: .015, bevelEnabled: false }), lapel, tailoring, [0, 0, .249]);
    for (const y of [.17, .235]) orb(`BrassButton${suffix}${y}`, tailoring, [side * .075, y, .276], [.012, .012, .009], brass);
    const arm = scene.getObjectByName(`Arm${suffix}`);
    orb(`TrenchSleeve${suffix}`, arm, [side * .04, -.023, .026], [.083, .095, .083], coat, true);
    block(`TrenchCuff${suffix}`, arm, [side * .026, -.092, .11], [.13, .045, .105], lapel, .012);
    block(`ShoulderEpaulette${suffix}`, tailoring, [side * .235, .305, .025], [.105, .025, .17], lapel, .01);
  }
  block('CoatBelt', tailoring, [0, .117, .265], [.50, .036, .018], seam, .008);
  const buckle = mesh('BeltBuckle', new T.TorusGeometry(.023, .005, 6, 4), brass, tailoring, [0, .117, .28]);
  buckle.rotation.z = Math.PI / 4;
  block('HangingBeltEnd', tailoring, [.085, .082, .277], [.028, .10, .014], seam, .007).rotation.z = -.2;

  // An oversized soft deerstalker sits over the eye sockets, never over the smile.
  const hat = group('DetectiveDeerstalker', head, [0, .415, -.055]);
  orb('DeerstalkerCrown', hat, [0, .065, -.025], [.385, .145, .25], hatFabric, true);
  orb('FrontHatBrim', hat, [0, -.004, .105], [.43, .025, .31], coat, true);
  orb('BackHatBrim', hat, [0, -.002, -.195], [.38, .024, .22], coat, true);
  // The dark centre seam and crossing bands suggest checked wool without textures.
  const band = mesh('HatCentreSeam', new T.TorusGeometry(.255, .009, 6, 32, Math.PI), seam, hat, [0, .005, -.025]);
  band.rotation.y = Math.PI / 2;
  band.scale.set(1, .57, 1);
  for (const side of [-1, 1]) {
    const flap = orb(`DeerstalkerEarFlap${side}`, hat, [side * .348, -.012, -.035], [.058, .075, .13], coat, true);
    flap.rotation.z = side * -.25;
    orb(`HatFastener${side}`, hat, [side * .345, .021, .085], [.016, .016, .01], brass);
  }
  orb('HatTopButton', hat, [0, .212, -.025], [.024, .012, .024], seam);

  // Cassie holds the handle; the clear lens is outside the face silhouette.
  const tool = group('DetectiveMagnifier', body, [.31, .12, .24]);
  tool.rotation.z = -.29;
  rod('MagnifierHandle', tool, [0, 0, 0], [.105, .185, .045], .026, dark);
  rod('MagnifierFerrule', tool, [.092, .165, .039], [.125, .221, .053], .029, brass);
  const centre = [.18, .32, .075];
  mesh('MagnifierBrassRim', new T.TorusGeometry(.135, .015, 10, 48), brass, tool, centre);
  mesh('MagnifierInnerRim', new T.TorusGeometry(.118, .005, 8, 48), dark, tool, [centre[0], centre[1], centre[2] + .001]);
  const glass = mat('#b9eff3', .08);
  glass.transparent = true;
  glass.opacity = .15;
  glass.depthWrite = false;
  glass.side = T.DoubleSide;
  mesh('MagnifyingGlass', new T.CircleGeometry(.117, 48), glass, tool, [centre[0], centre[1], centre[2] + .002]);
  const reflection = mat('#f3ffff', .2);
  reflection.transparent = true;
  reflection.opacity = .75;
  const glint = mesh('LensReflection', new T.TorusGeometry(.092, .006, 6, 14, .72), reflection, tool, [centre[0], centre[1], centre[2] + .006]);
  glint.rotation.z = .7;
  return scene;
}
