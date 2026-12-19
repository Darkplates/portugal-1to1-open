import { triangulateRings } from '../../ground/polygons.js';
import { quad, triangle } from './geometry.js';

function surface(g, material, rings, height, underside = false) {
  const { points, indices } = triangulateRings(rings.map(ring => ring.flat()));
  for (let i = 0; i < indices.length; i += 3) {
    const vertices = [indices[i], indices[i + 2], indices[i + 1]].map(index => {
      const [x, z] = points[index];
      return [x, height(x, z), z];
    });
    triangle(g, material, ...(underside ? vertices.reverse() : vertices));
  }
}

function wall(g, material, bottom, top) {
  for (let i = 0; i < bottom.length; i++) {
    const j = (i + 1) % bottom.length;
    quad(g, material, bottom[i], bottom[j], top[j], top[i]);
  }
}


export function leixoes(g, { parts: [terminal, ramp] }, { heightM }, tier=0) {
  const ring=terminal.rings[0];
  const angles=ring.map(([x,z])=>Math.atan2(z,x));
  const wave=angles.map(a=>Math.cos(2*a-.7));
  const peak=Math.max(...wave);
  const crest=wave.map(v=>heightM-5.8*(peak-v));
  const section=(scale,y)=>ring.map(([x,z],i)=>{
    const s=typeof scale==='function'?scale(angles[i],i):scale;
    return [x*s,y(i),z*s];
  });
  // Recess both ribbons of glazing behind the ceramic leading edges.
  // All sections share the survey's vertex order and stay within its rim.
  const floor=i=>4.1+1.3*Math.sin(angles[i]-.55);
  const lower=section(1,floor);
  const sill=section(.912,floor);
  const lobby=section(.912,i=>floor(i)+6.14);
  // Five mapped ramp vertices coincide with the terminal on the west.
  // Bring the ceramic wall out to the deck along the whole landing.
  const landing=i=>i>=2 && i<=6;
  const brow=section((a,i)=>landing(i)?1:.995,i=>floor(i)+6.14);
  const sweep=section((a,i)=>landing(i)?1:.956+.039*Math.sin(a),i=>crest[i]-14.53);
  const glass=section(.845,i=>crest[i]-14.53);
  const head=section(.845,i=>crest[i]-8.32);
  const rim=section(a=>.949+.04*Math.cos(a),i=>crest[i]-8.32);
  const lip=section(a=>.855+.111*Math.sin(a-.55),i=>crest[i]);
  wall(g,'concrete',section(.98,()=>-.3),lower);
  wall(g,'white',lower,sill);
  wall(g,'glass',sill,lobby);
  wall(g,'concrete',lobby,brow);
  wall(g,'white',brow,sweep);
  wall(g,'white',sweep,glass);
  wall(g,'glass',glass,head);
  wall(g,'concrete',head,rim);
  // Roll the upper ceramic ribbon out over the recessed glass. The
  // underside deepens towards the seaward end and fades into the landing.
  const roll=section(a=>.933+.044*Math.cos(a),i=>crest[i]-2.64);
  const rebate=section(a=>.866+.062*Math.cos(a),i=>crest[i]-2.64);
  const ledge=section(a=>.866+.062*Math.cos(a),i=>crest[i]-1.57);
  wall(g,'white',rim,roll);
  wall(g,'concrete',roll,rebate);
  wall(g,'glass',rebate,ledge);
  wall(g,'white',ledge,lip);

  // The roof folds down around an offset light well, leaving an
  // uninterrupted curved white edge against the sky.
  const aperture=section(a=>.38+.104*Math.cos(a+.46),i=>crest[i]-3.54);
  const well=section(.237,()=>22.68);
  const reveal=aperture.map(([x,y,z])=>[x,y-1.42,z]);
  const clerestory=well.map(([x,y,z])=>[x,y+.64,z]);
  // A continuous terrace behind a raised, twisting perimeter parapet.
  const coping=lip.map(([x,y,z])=>[x*.964,y,z*.964]);
  const terrace=coping.map(([x,y,z])=>[x,y-1.42,z]);
  wall(g,'white',lip,coping);
  wall(g,'white',coping,terrace);
  wall(g,'concrete',terrace,aperture);
  wall(g,'white',aperture,reveal);
  wall(g,'glass',reveal,clerestory);
  wall(g,'concrete',clerestory,well);
  for (let i=0;i<ring.length;i++) {
    const j=(i+1)%ring.length;
    triangle(g,'glass',well[i],well[j],[0,22.68,0]);
    if (tier===2) continue;
    for (const [bottom,top] of [[sill,lobby],[glass,head],[clerestory,reveal],[rebate,ledge]]) {
      const row=(points,t,s)=>points[i].map((v,k)=>
        (v+(points[j][k]-v)*t)*(k===1?1:s));
      const n=tier?1:Math.ceil(Math.hypot(bottom[i][0]-bottom[j][0],bottom[i][2]-bottom[j][2])/2.52);
      for (let k=0;k<n;k++) {
        const a=(k+.43)/n,b=(k+.57)/n;
        const offset=bottom===clerestory?.954:1.022;
        for (const t of [a,b]) quad(g,'white',row(bottom,t,1),row(bottom,t,offset),
          row(top,t,offset),row(top,t,1));
        quad(g,'white',row(bottom,a,offset),row(bottom,b,offset),row(top,b,offset),row(top,a,offset));
      }
    }
  }

  const rampHeight=(x,z)=>13.8-Math.min(1,Math.max(0,z/98))*10.7+Math.sin(x/28)*.25;
  const deck=ramp.rings[0].map(([x,z])=>[x,rampHeight(x,z),z]);
  const skirt=deck.map(([x,y,z])=>[x,y-1.3,z]);
  const parapet=deck.map(([x,y,z])=>[x,y+1.36,z]);
  wall(g,'concrete',skirt,deck);
  wall(g,'white',deck,parapet);
  wall(g,'white',[...deck].reverse(),[...parapet].reverse());
  surface(g,'concrete',ramp.rings,rampHeight);
  surface(g,'concrete',ramp.rings,(x,z)=>rampHeight(x,z)-1.3,true);
  // Place supports on the centre of the access arm, through the
  // underside of the deck. Keep the taper clear of the survey edges.
  for (const [x,z] of [[-36,15],[-25,32],[-9,44],[7,55],[17,68],[26,81],[38,91]]) {
    const foot=Array.from({length:tier?6:10},(_,i)=>{
      const a=-2*Math.PI*i/(tier?6:10);
      return [x+.59*Math.cos(a),z+.59*Math.sin(a)];
    });
    const row=h=>foot.map(([u,v])=>[u,h,v]);
    wall(g,'concrete',row(-.38),row(rampHeight(x,z)-.57));
  }
}

export { pedra as senhorDaPedra } from './w343-silhouettes.js';
