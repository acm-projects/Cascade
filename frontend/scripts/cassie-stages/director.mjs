/** Director costume for reference Cassie. Exported as real mesh geometry, no textures. */
import { T, m, mat, group, mesh, orb, block, rod } from '../build-reference-frog.mjs';

export function decorateDirector(scene) {
  const root = scene.getObjectByName('Frog');
  const body = scene.getObjectByName('Body');
  const head = scene.getObjectByName('Head');
  if (!root || !body || !head) throw new Error('Director Cassie requires the reference frog hierarchy.');
  const felt = mat('#151922', .97);
  const band = mat('#0b0f16', .85);
  const chalk = mat('#fff9e7', .7);
  const wood = mat('#b97939', .68);
  const woodEnd = mat('#e0ab64', .72);
  const canvas = mat('#232b34', .94);
  const brass = mat('#cfaa5c', .4);

  // A soft black beret, perched behind the eyes and slouched toward her left.
  const beret = group('DirectorBeret', head, [.035, .432, -.065]);
  beret.rotation.set(-.12, 0, -.19);
  orb('BeretFeltCrown', beret, [-.035, .025, -.014], [.305, .078, .225], felt);
  orb('BeretFold', beret, [-.105, .045, -.035], [.17, .055, .17], felt);
  const beretBand = mesh('BeretBand', new T.CylinderGeometry(.22, .215, .034, 36), band, beret, [0, -.025, 0], [1, 1, .76]);
  beretBand.rotation.z = -.025;
  const stem = rod('BeretStem', beret, [-.06, .085, -.04], [-.05, .128, -.038], .013, felt);
  stem.rotation.z = -.2;

  // The board is held at the left hand, low enough that Cassie's smile stays visible.
  const slate = group('DirectorClapperboard', body, [-.35, .177, .335]);
  slate.rotation.set(-.04, -.11, -.06);
  block('ClapperSlate', slate, [0, 0, 0], [.33, .223, .035], canvas, .015);
  block('ClapperSlateTopRail', slate, [0, .104, .001], [.345, .027, .041], band, .006);
  for (let i = 0; i < 3; i++) {
    block(`SlateChalkRule${i}`, slate, [0, .032 - i * .046, .021], [.267, .007, .003], chalk, .002);
  }
  block('SlateChalkDivider', slate, [.031, -.014, .022], [.006, .118, .003], chalk, .001);
  // Small marks imply scene/take notes without attempting tiny illegible lettering.
  for (let i = 0; i < 3; i++) {
    block(`SlateSceneMark${i}`, slate, [-.096 + i * .019, .059, .022], [.012, .017, .003], chalk, .001);
  }
  const hinge = group('ClapperHinge', slate, [-.163, .123, 0]);
  hinge.rotation.z = .18;
  block('ClapperStick', hinge, [.163, .009, .002], [.34, .041, .042], band, .006);
  // Inlaid angled white stripes are actual trapezoid faces, raised above the black stick.
  for (let i = 0; i < 5; i++) {
    const x = .018 + i * .064;
    const shape = new T.Shape();
    shape.moveTo(x, -.010); shape.lineTo(x + .029, -.010);
    shape.lineTo(x + .051, .028); shape.lineTo(x + .022, .028); shape.closePath();
    mesh(`ClapperWhiteStripe${i}`, new T.ShapeGeometry(shape), chalk, hinge, [0, 0, .024]);
  }
  const hingePin = mesh('ClapperHingePin', new T.CylinderGeometry(.012, .012, .054, 16), brass, slate, [-.156, .123, .005]);
  hingePin.rotation.x = Math.PI / 2;
  // One hand curls over the side of the slate, clearly holding it.
  const hand = scene.getObjectByName('LittleHandLeft');
  if (hand) {
    hand.position.set(-.055, -.075, .277);
    hand.rotation.z = -.18;
  }

  // Classic folding director's chair: black canvas, honey wood, and crossed legs.
  const chair = group('DirectorChair', root, [.73, 0, -.045]);
  chair.rotation.y = -.16;
  for (const side of [-1, 1]) {
    const x = side * .207;
    rod(`ChairCrossLegA${side}`, chair, [x, .025, -.175], [x, .36, .165], .021, wood);
    rod(`ChairCrossLegB${side}`, chair, [x, .025, .175], [x, .36, -.165], .021, wood);
    rod(`ChairBackUpright${side}`, chair, [x, .325, -.155], [x, .765, -.155], .021, wood);
    rod(`ChairArmFront${side}`, chair, [x, .345, .12], [x, .498, .12], .017, wood);
    block(`ChairArmrest${side}`, chair, [x, .502, -.015], [.06, .037, .34], woodEnd, .012);
    const bolt = mesh(`ChairPivotBolt${side}`, new T.CylinderGeometry(.014, .014, .048, 12), brass, chair, [x, .191, 0]);
    bolt.rotation.z = Math.PI / 2;
    block(`ChairFootFront${side}`, chair, [x, .019, .179], [.07, .036, .065], woodEnd, .01);
    block(`ChairFootBack${side}`, chair, [x, .019, -.179], [.07, .036, .065], woodEnd, .01);
  }
  rod('ChairFrontSeatRail', chair, [-.225, .344, .15], [.225, .344, .15], .019, wood);
  rod('ChairBackSeatRail', chair, [-.225, .344, -.15], [.225, .344, -.15], .019, wood);
  block('ChairCanvasSeat', chair, [0, .362, 0], [.397, .026, .296], canvas, .012);
  block('ChairCanvasBack', chair, [0, .631, -.155], [.411, .205, .028], canvas, .015);
  block('ChairBackTopSeam', chair, [0, .716, -.138], [.375, .008, .004], brass, .001);
  block('ChairBackBottomSeam', chair, [0, .546, -.138], [.375, .008, .004], brass, .001);
  // A small movie-camera symbol sewn into the backrest, readable at portrait scale.
  block('ChairMovieBadge', chair, [-.013, .638, -.133], [.082, .047, .008], chalk, .005);
  const badgeLens = new T.Shape();
  badgeLens.moveTo(.034, .015); badgeLens.lineTo(.065, .030); badgeLens.lineTo(.065, -.030); badgeLens.lineTo(.034, -.015); badgeLens.closePath();
  mesh('ChairMovieBadgeLens', new T.ShapeGeometry(badgeLens), chalk, chair, [0, .638, -.128]);
  scene.userData.stage = 'edit';
  scene.userData.costume = 'Director Cassie with a black beret, striped clapperboard, and folding director chair';
  return scene;
}
