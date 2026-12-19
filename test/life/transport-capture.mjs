import { departureSkin, roadSkin } from '../../client/life/transport-variants.js';

export const targets = {
  'alfa-norte':['alfaCab',2,'Alfa-Norte'],
  'intercidades-norte':['intercityCab',2,'Alfa-Norte'],
  'metro-gaia':['metroPortoCab',1.8,'Porto-D'],
  'metro-matosinhos':['metroPortoCab',1.8,'Porto-A'],
  'douro-rabelo':['rabelo',2,'Douro-Rabelo'],
  'douro-cruise':['riverCruise',2,'Douro-Rabelo'],
  'regional-douro':['dieselCab',2,'CP-Douro'],
  'cascais-yacht':['marinaYacht',1.2],
  'cascais-cruiser':['marinaCruiser',1.5],
  'cascais-tender':['marinaTender',.6],
  'motorway-coach':['expressBus',1.7],
  'regional-bus':['regionalBus',1.7],
};
// Mesh key, height of the line-of-sight probe and (where applicable) service.
export const subjects = {
  'conceicao-28e': ['tram', 1.9, '28E'],
  'porto-tram-1': ['portoTram', 1.9, 'Porto-Tram-1'],
  'lisbon-bus-stop': ['bus', 1.75],
  'sodre-train': ['emuLisbonCab', 1.9, 'CP-Cascais'],
  'cacilhas-ferry': ['ferry', 3, 'Cacilhas'],
  'aveiro-moliceiro': ['moliceiro', .8, 'Aveiro-Moliceiro'],
  'nazare-boats': ['xavega', 1],
  'belem-cycle-lane': ['motorbike', .9],
  'belem-15e': ['articulatedCab', 1.7, '15E'],
  'porto-stcp': ['busStcp', 1.75],
};

// Project the submitted triangles, not the broad phase culling sphere.
// World +Z is south, camera and instance rotations are YXZ.
export function cameraProjector(camera, matrix) {
  const { position: eye, yaw, pitch } = camera.matrixWorldInverse;
  const [x,y,z] = matrix, [turn,grade,scale,height=scale,roll=0] = matrix.transform;
  const c = Math.cos(turn), s = Math.sin(turn), a = Math.cos(grade), b = Math.sin(grade);
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  return (vertices, i) => {
    const m=matrix.basis, X=vertices[i], Y=vertices[i+1], Z=vertices[i+2];
    const dx=m?m[0]*X+m[4]*Y+m[8]*Z:Math.cos(roll)*X*scale-Math.sin(roll)*Y*height;
    const dy=m?m[1]*X+m[5]*Y+m[9]*Z:Math.sin(roll)*X*scale+Math.cos(roll)*Y*height;
    const dz=m?m[2]*X+m[6]*Y+m[10]*Z:Z*(matrix.transform[5]??height);
    const east = x-eye.x + c*dx + s*(b*dy+a*dz);
    const north = eye.z-z + s*dx - c*(b*dy+a*dz);
    const up = y-eye.y + a*dy-b*dz;
    const forward = north*cy-east*sy, depth = forward*cp+up*sp;
    return [east*cy+north*sy,up*cp-forward*sp,depth];
  };
}

function bounds(camera, matrix, vertices, prow = false) {
  const { slopeX, slopeY, near, far } = camera.projectionMatrix;
  const project = cameraProjector(camera,matrix);
  let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
  for (let i=0; i<vertices.length; i+=3) {
    if (prow && vertices[i+2] > -3.6) continue;
    const [horizontal, vertical, depth] = project(vertices,i);
    if (!(depth >= near && depth <= far)) return null;
    const u = horizontal/(depth*slopeX), v = vertical/(depth*slopeY);
    left = Math.min(left,u); right = Math.max(right,u);
    bottom = Math.min(bottom,v); top = Math.max(top,v);
  }
  return { edge: Math.max(-left,right,-bottom,top), width: (right-left)*640, height: (top-bottom)*360 };
}

export function inspectSubject(life, clear, subject) {
  const [model, height, route] = subject;
  const { models, ctx } = life;
  const batch = models.batches.get(model);
  const candidates = [];
  for (let i=0; i<(batch?.used ?? 0); i++) {
    const matrix = batch.mesh.positions[i];
    const [e,n,h] = ctx.origin.absolute(...matrix);
    if (route && !life.transit.some(p => departureSkin(p) === model && p.route === route &&
        Math.hypot(p.at.e-e,p.at.n-n)<.01)) continue;
    const box = bounds(ctx.camera, matrix, batch.mesh.geometry.attributes.position.array);
    const bow = model==='moliceiro' ? bounds(ctx.camera,matrix,batch.mesh.geometry.attributes.position.array,true) : null;
    const bus = /^(bus|regionalBus|expressBus|compactTuk|tukTuk)/.test(model) && life.simulation.vehicles.find(car =>
      roadSkin(car)===model && Math.hypot(car.at.e-e,car.at.n-n)<2);
    const aim = model==='moliceiro' ? {e:e-5.8*Math.sin(matrix.transform[0]), n:n+5.8*Math.cos(matrix.transform[0]), h} : {e,n,h};
    const blockers = [];
    if (bow || bus || Object.values(targets).includes(subject)) {
      // Check the foreground corridor for submitted walker centres.
      const de=aim.e-ctx.player.e, dn=aim.n-ctx.player.n;
      for (const [name,walk] of models.batches) {
        if (!/^walker(Near|Mid|Far)$/.test(name)) continue;
        for (let j=0;j<walk.used;j++) {
          const [we,wn,wh]=ctx.origin.absolute(...walk.mesh.positions[j]);
          const u=((we-ctx.player.e)*de+(wn-ctx.player.n)*dn)/(de*de+dn*dn);
          if (u<=0 || u>=1) continue;
          const ray=ctx.player.h+u*(h+height-ctx.player.h);
          if (wh<=ray && wh+2.2>=ray &&
            Math.hypot(we-ctx.player.e-u*de,wn-ctx.player.n-u*dn)<(bow ? 1.8 : 1.3)) blockers.push(j);
        }
      }
    }
    const color = batch.mesh.instanceColor.array.slice(i*3,i*3+3);
    candidates.push({ ...box, index:i, color, bow, seed:bus?.seed, speed:bus?.speed,
      blockers:blockers.length, clear: clear(aim,height),
      metres: Math.round(Math.hypot(e-ctx.player.e,n-ctx.player.n)) });
  }
  return candidates.sort((a,b)=>a.metres-b.metres);
}

export function captureFrame(life, sample) {
  const { models } = life, update = models.temp.updateMatrix;
  // The headless Three adapter normally records translations only.
  models.temp.updateMatrix = function () {
    update.call(this);
    this.matrix.transform = [this.rotation.y,this.rotation.x,this.scale.x,this.scale.y,this.rotation.z,this.scale.z];
  };
  try { sample(0); } finally { models.temp.updateMatrix = update; }
}

