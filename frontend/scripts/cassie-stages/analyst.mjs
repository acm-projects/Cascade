/** Analyst Cassie for the Trend Analysis page: the same reference frog as the How It Works stages (no clothes), beside
 * an easel with a bar chart and a red trend line going up, pointing at the top of the trend line with a long pointer.
 * Built by scripts/build-analyst-cassie.mjs into public/models/cassie_analyst.glb.
 * three.js axes: +Y up, +Z toward you. Cassie's left (the easel side) is -X.
 */
import { T, mat, group, mesh, block, rod } from '../build-reference-frog.mjs';

export const POINTER_ARM = 'ArmLeft';
// How her pointer arm rests: reaching out sideways toward the easel, a little forward
export const POINTER_REST = new T.Euler(-0.25, 0, -1.15);

export function decorateAnalyst(scene) {
  const root = scene.getObjectByName('Frog');
  const wood = mat('#c08a55', .7);
  const paper = mat('#ffffff', .7);
  const ink = mat('#3b4a59', .6);
  const red = mat('#e0483b', .5);
  const stick = mat('#8a5a32', .55);

  // The easel stands to her left, turned a little toward her
  const easel = group('Easel', root, [-0.82, 0, -0.08]);
  easel.rotation.y = T.MathUtils.degToRad(18);
  const top = [0, 1.08, -0.02];
  for (const [name, foot] of [['LegLeft', [-0.3, 0, 0.12]], ['LegRight', [0.3, 0, 0.12]], ['LegBack', [0, 0, -0.32]]]) {
    rod(name, easel, top, foot, .022, wood);
  }
  block('Ledge', easel, [0, .45, .1], [.64, .035, .1], wood, .012);
  block('BoardFrame', easel, [0, .74, .075], [.6, .5, .03], wood, .012);
  block('BoardFace', easel, [0, .745, .095], [.54, .44, .012], paper, .004);
  // The chart: three bars going up, an axis, and a red trend line with dots over them
  for (const [i, [h, color]] of [[.12, '#3d9be0'], [.2, '#5cc236'], [.29, '#ff9a3c']].entries()) {
    block(`ChartBar${i}`, easel, [-.15 + i * .15, .57 + h / 2, .104], [.09, h, .008], mat(color, .5), .003);
  }
  block('ChartAxis', easel, [0, .565, .104], [.46, .01, .008], ink, .002);
  const points = [[-.2, .7], [-.07, .76], [.06, .8], [.2, .92]];
  for (let i = 0; i < points.length - 1; i++) {
    rod(`TrendLine${i}`, easel, [points[i][0], points[i][1], .11], [points[i + 1][0], points[i + 1][1], .11], .008, red);
  }
  for (const [i, [x, y]] of points.entries()) block(`TrendDot${i}`, easel, [x, y, .112], [.028, .028, .01], red, .008);

  // Her left arm reaches toward the easel holding a long wooden pointer; its red tip rests on the top trend dot
  const arm = scene.getObjectByName(POINTER_ARM);
  arm.rotation.copy(POINTER_REST);
  scene.updateMatrixWorld(true);
  const grip = new T.Box3().setFromObject(scene.getObjectByName('LittleHandLeft')).getCenter(new T.Vector3());
  const target = easel.localToWorld(new T.Vector3(.2, .92, .13));
  const way = target.clone().sub(grip).normalize();
  const pointer = group('Pointer', root);
  rod('PointerStick', pointer, grip.clone().addScaledVector(way, -.07).toArray(), target.clone().addScaledVector(way, -.03).toArray(), .012, stick);
  rod('PointerTip', pointer, target.clone().addScaledVector(way, -.035).toArray(), target.toArray(), .016, red);
  arm.attach(pointer);   // kept on her arm (same place in the world), so it moves when she taps
  return scene;
}

/** Her Idle clip plus two quick taps on the chart with the pointer arm. */
export function analystIdle(animations) {
  const idle = animations.find(clip => clip.name === 'Idle');
  const times = [0, .6, .75, .9, 1.05, 1.2, 4];
  const lifts = [0, 0, .06, 0, .06, 0, 0];
  const values = lifts.flatMap(lift => new T.Quaternion().setFromEuler(new T.Euler(POINTER_REST.x, POINTER_REST.y, POINTER_REST.z + lift)).toArray());
  idle.tracks.push(new T.QuaternionKeyframeTrack(`${POINTER_ARM}.quaternion`, times, values));
  return animations;
}
