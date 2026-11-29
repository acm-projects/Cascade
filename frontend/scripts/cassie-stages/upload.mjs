import { T, m, mat, group, mesh, orb, block, rod } from '../build-reference-frog.mjs';

// Upload Cassie is a little cloud courier delivering one video parcel.
export function decorateUpload(scene) {
  const root = scene.getObjectByName('Frog');
  const body = scene.getObjectByName('Body');
  const head = scene.getObjectByName('Head');
  const blue = mat('#237ea9');
  const blueLight = mat('#69dce8');
  const tan = mat('#dfab62');
  const tape = mat('#fff0c0');
  const strap = mat('#bc7138');
  const white = mat('#fffdf1');
  const orange = mat('#ffad46');

  // Soft blue delivery cap, perched above the eye sockets, with a curved visor.
  const cap = group('CourierCap', head, [0, .415, -.025]);
  cap.rotation.z = -.08;
  orb('CourierCapCrown', cap, [0, .025, 0], [.25, .11, .19], blue, true);
  orb('CourierCapVisor', cap, [0, -.02, .13], [.27, .023, .15], blue);
  block('CourierCapBadge', cap, [0, .033, .179], [.085, .052, .014], white, .012);
  const badgeArrow = new T.Shape();
  badgeArrow.moveTo(-.023, 0); badgeArrow.lineTo(0, .023); badgeArrow.lineTo(.023, 0);
  badgeArrow.lineTo(.009, 0); badgeArrow.lineTo(.009, -.018); badgeArrow.lineTo(-.009, -.018);badgeArrow.lineTo(-.009, 0);badgeArrow.closePath();
  mesh('CourierCapUploadBadge', new T.ShapeGeometry(badgeArrow), blue, cap, [0, .03, .189]);

  // Shoulder bag on her back and a small delivery strap at the side of her belly.
  block('CourierBackpack', body, [0, .19, -.26], [.31, .29, .15], blue, .045);
  for (const x of [-.19, .19]) {
    const shoulderStrap = block('CourierShoulderStrap'+x, body, [x, .22, .19], [.035, .25, .035], strap, .01);
    shoulderStrap.rotation.z = x < 0 ? -.18 : .18;
  }

  const parcel = group('VideoParcel', root, [-.49, .20, .23]);
  parcel.rotation.y = -.14;
  block('ParcelBox', parcel, [0, 0, 0], [.29, .28, .25], tan, .022);
  block('ParcelLid', parcel, [0, .15, 0], [.31, .035, .27], orange, .012);
  block('ParcelVerticalTape', parcel, [0, 0, .13], [.055, .28, .009], tape, .003);
  block('ParcelTopTape', parcel, [0, .171, 0], [.055, .009, .26], tape, .003);
  block('VideoLabel', parcel, [0, .012, .143], [.17, .12, .014], blue, .012);
  const play = new T.Shape();play.moveTo(-.028,-.034);play.lineTo(.033,0);play.lineTo(-.028,.034);play.closePath();
  mesh('VideoParcelPlay',new T.ShapeGeometry(play),white,parcel,[.005,.012,.153]);

  // A buoyant upload-cloud balloon: a literal lift into the cloud, tied to the parcel.
  const cloud=group('UploadCloud',root,[-.60,.86,-.02]);
  for(const [i,x,y,r] of [[0,-.12,0,.11],[1,0,.055,.14],[2,.14,.015,.105]]) {
    orb('CloudLobe'+i,cloud,[x,y,0],[r,r,.085],white);
  }
  block('CloudBase',cloud,[.01,-.035,0],[.34,.10,.15],white,.04);
  const arrow = new T.Shape(); arrow.moveTo(-.064,0);arrow.lineTo(0,.066);arrow.lineTo(.064,0);arrow.lineTo(.025,0);arrow.lineTo(.025,-.065);arrow.lineTo(-.025,-.065);arrow.lineTo(-.025,0);arrow.closePath();
  mesh('CloudUploadArrow',new T.ShapeGeometry(arrow),blue,cloud,[0,.008,.093]);
  const cord=new T.CatmullRomCurve3([new T.Vector3(-.6,.78,-.02),new T.Vector3(-.67,.56,.03),new T.Vector3(-.49,.37,.23)]);
  mesh('CloudParcelCord',new T.TubeGeometry(cord,24,.006,6,false),blueLight,root,[0,0,0]);
  // A tiny travel tag on the parcel adds a bright, readable detail.
  block('ParcelTag',parcel,[.10,.08,.142],[.048,.07,.012],orange,.008);
}
