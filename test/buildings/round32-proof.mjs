import assert from 'node:assert/strict';
import { hasReplayControls } from './historical-control.mjs';
import { readFileSync, writeFileSync } from 'node:fs';
import { styleRuralBuildings } from '../../client/landscape/build.js';
import { buildBuildings } from '../../client/buildings/build.js';
import { build as buildDecor } from '../../client/decor/build.js';
import { terrainSampler } from '../../client/ground/terrain.js';
import { MAT, PT, STYLE } from '../../shared/enums.js';
import { unproject } from '../../shared/geo.js';
import { nativePanels } from './round27-weather.mjs';
import { round26Cameras, savedBuildings, surfaceScene } from './round26-scene.mjs';
import { firstWallHit } from './round31-worker.mjs';

const assets = new URL('./r32/',import.meta.url);
const ownerID = 482118313;
const round = value=>+value.toFixed(3);
const shopViews = round26Cameras.filter(c=>/augusta|catarina|coimbra|souto|setubal/.test(c.name));
const reviewOptions = (tiles,tile,e,n) => ({
  quality:'high',detail:2,streamedFacadeRelief:true,nearRoofTrim:false,detailCenter:[e-tile.originX,n-tile.originY],
  neighbours:tiles.filter(t=>t!==tile),
});

export function baixaPoses() {
  const {owner,tiles,e,n,pose} = surfaceScene(shopViews[0]);
  const planes = [];
  for (const tile of tiles) {
    const geometry = new Map();
    const index = (b,key,l,r)=>{
      if (key !== 'bld.facade') return;
      for (let i=l;i<r;i+=3) geometry.set(i,b.id);
    };
    const mesh=buildBuildings(tile,{quality:'high',detail:1,infillPlan:[],onGeometry:index})
      .find(m=>m.key==='bld.facade');
    if (!mesh) continue;
    const owners = new Map([...geometry].map(([i,id])=>[mesh.indices[i],id]));
    planes.push({mesh,tile,owners});
  }
  const first=(e,n,h,dir)=>{
    let nearest;
    for (const {mesh,tile,owners} of planes) {
      const {distance,vertex} = firstWallHit(mesh,[e-tile.originX,h,tile.originY-n],dir);
      if (vertex !== undefined && (!nearest || distance < nearest.distance))
        nearest = {distance,id:owners.get(vertex),mesh,tile,vertex};
    }
    return nearest;
  };
  // Hit a clean upper-wall swatch on the right of the architect's exact
  // view, before choosing a common surface target for the three ranges.
  const yaw=pose.yaw, pitch=pose.pitch, q=Math.tan(67*Math.PI/360);
  const forward=[-Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)];
  const right=[Math.cos(yaw),0,-Math.sin(yaw)];
  const up=[Math.sin(yaw)*Math.sin(pitch),Math.cos(pitch),Math.cos(yaw)*Math.sin(pitch)];
  const dir=forward.map((p,i)=>p+right[i]*.66*q*16/9+up[i]*.22*q);
  const target=first(e,n,pose.h,dir);
  assert.equal(target.id,ownerID,'right side of original Rua Augusta view');
  const {mesh,vertex,distance} = target;
  assert.equal(mesh.attrs.aStyle.array[vertex],STYLE.LISBOA_BAIXA_CHIADO);
  assert.equal(mesh.attrs.aFinish.array[vertex]&15,MAT.CONCRETE);
  const targetE=e+dir[0]*distance, targetN=n-dir[2]*distance;
  const targetH=pose.h+dir[1]*distance;
  const [nx,,nz]=mesh.normals.subarray(vertex*3,vertex*3+3);
  const output=[];
  for (const range of [10,20,40]) {
    for (const depth of [8.5,7.5,9.5,6.5]) {
      const along=Math.sqrt(range*range-depth*depth-4);
      let found=false;
      for (const side of [-1,1]) {
        const x=nx*depth+nz*along*side, z=nz*depth-nx*along*side, y=-2;
        const eyeE=targetE+x,eyeN=targetN-z,eyeH=targetH+y;
        const ray=[-x/range,-y/range,-z/range], hit=first(eyeE,eyeN,eyeH,ray);
        if (hit?.id!==ownerID || Math.abs(hit.distance-range)>.02) continue;
        const [lon,lat]=unproject(owner.zone,eyeE,eyeN);
        output.push({name:'baixa-'+range,owner:ownerID,range,lon,lat,h:eyeH,
          yaw:Math.atan2(-ray[0],-ray[2]),pitch:Math.asin(ray[1]),time:11,crop:[1248,692,64,56]});
        found=true;
        break;
      }
      if (found) break;
    }
  }
  assert.deepEqual(output.map(p=>p.range),[10,20,40]);
  return output;
}

export async function inspectShopCells(snapshot) {
  const before = await savedBuildings(snapshot);
  return shopViews.map(camera=>{
    const { owner,tiles,e,n }=surfaceScene(camera);
    const opts=reviewOptions(tiles,owner,e,n), shops=[];
    const tile=styleRuralBuildings(owner), dock=buildDecor(owner,{quality:'high'}).data;
    const base=before?.(tile,opts);
    const current=buildBuildings(tile,{...opts,onShopfront(b,wall,opening,depth) {
      const { a, b:end, length }=wall, offset=(opening.x0+opening.x1)/2;
      const x=a[0]+(end[0]-a[0])*offset/length,y=a[1]+(end[1]-a[1])*offset/length;
      shops.push({owner:b.id,x,y,height:wall.ground+opening.z1,depth,
        transom:Boolean(opening.transom), canopy:Boolean(opening.awning), board:Boolean(opening.board),
        title:opening.fascia?.title,point:opening.fascia?.id});
    }});
    const signatures = shops.filter(shop=>shop.title).map(shop=>{
      const source=owner.points.find(p=>p.id===shop.point);
      assert.equal(source.kind,PT.POI_SHOP);
      assert.equal(shop.title,source.name.trim());
      const labels=(dock?.labels ?? []).filter(l=>l.fascia && l.title===shop.title)
        .map(l=>({offset:round(Math.hypot(l.x-shop.x,l.y-shop.y)),
          deltaY:round(l.h-shop.height-.14),width:round(l.w)}))
        .filter(l=>l.offset<8);
      return {id:shop.point,name:shop.title,labels};
    });
    const sizes=meshes=>meshes && {triangles:meshes.reduce((n,m)=>n+m.indices.length/3,0),
      vertices:meshes.reduce((n,m)=>n+m.positions.length/3,0),draws:meshes.length};
    const reference=buildBuildings(tile,{...opts,detail:1,streamedFacadeRelief:false});
    return {name:camera.name,R31:sizes(base),R32:sizes(current),shops:shops.length,
      detail1:sizes(reference),
      depths:[...new Set(shops.map(s=>s.depth))].sort(),transoms:shops.filter(s=>s.transom).length,
      canopies:shops.filter(s=>s.canopy).length,fascias:shops.filter(s=>s.board).length,signatures};
  });
}

export function measureBaixa() {
  return [10,20,40].map(range=>{
    const {image,stride,width,height}=nativePanels(readFileSync(new URL('baixa-'+range+'-panels.png',assets)));
    // Keep the measured pane clear of the horizontal stringcourse and
    // the edge of the sash at 40 m. The published crop includes both.
    const sampleWidth=28, sampleHeight=21, count=sampleWidth*sampleHeight;
    assert.ok(width/2>=63 && height>=54);
    const sample=panel=>{
      let sum=0,squares=0;
      for (let y=33;y<33+sampleHeight;y++) for (let x=35;x<35+sampleWidth;x++) {
        const i=y*stride+1+3*(x+panel*width/2), value=.2126*image[i]+.7152*image[i+1]+.0722*image[i+2];
        sum+=value; squares+=value*value;
      }
      return {mean:round(sum/count),sigma:round(Math.sqrt(Math.max(0,squares/count-(sum/count)**2)))};
    };
    return {range, pixels:count,R31:sample(0),R32:sample(1)};
  });
}

export function measureSign() {
  const {image,stride,width}=nativePanels(readFileSync(new URL('setubal-bocage-shop-replay-panels.png',assets)));
  const rect=[352,156,95,25];
  const readable=panel=>{
    let light=0;
    for (let y=rect[1];y<rect[1]+rect[3];y++) for (let x=rect[0];x<rect[0]+rect[2];x++) {
      const i=y*stride+1+3*(x+panel*width/2);
      if (.2126*image[i]+.7152*image[i+1]+.0722*image[i+2]>=120) light++;
    }
    return light;
  };
  return {rect,minimumLuminance:120,R31:readable(0),R32:readable(1)};
}

function shopReplays() {
  const result=[];
  for (const camera of shopViews.filter(c=>/augusta|setubal/.test(c.name))) {
    const {owner,tiles,e,n}=surfaceScene(camera);
    const labelled = camera.name.includes('setubal');
    let replay;
    buildBuildings(styleRuralBuildings(owner),{...reviewOptions(tiles,owner,e,n),onShopfront(b,wall,opening) {
      if (replay || labelled && !opening.fascia || !labelled && !opening.awning) return;
      const {a,b:end,nx,nz,length}=wall;
      const width=(opening.x0+opening.x1)/2;
      const x=a[0]+(end[0]-a[0])*width/length, y=a[1]+(end[1]-a[1])*width/length;
      const target=wall.ground+(opening.z0+opening.z1)/2+.34;
      for (const d of [6.8,5.6,4.6]) {
        const px=x+d*nx-nz*.90, py=y-d*nz-nx*.90;
        const h=terrainSampler(owner)(px,py)+1.70;
        const [lon,lat]=unproject(owner.zone,owner.originX+px,owner.originY+py);
        const yaw=Math.atan2(px-x,y-py), pitch=Math.atan2(target-h,Math.hypot(x-px,y-py));
        if (Math.abs(pitch)>.34) continue;
        replay={name:camera.name+'-shop-replay',shop:opening.fascia?.title,owner:b.id,
          lon,lat,h,yaw,pitch,time:camera.time,crop:[880,390,800,724]};
        break;
      }
    }});
    assert.ok(replay,camera.name);
    result.push(replay);
  }
  return result;
}

if (import.meta.main) {
  const json=(file,value)=>writeFileSync(new URL(file,assets),JSON.stringify(value,null,2)+'\n');
  if (process.argv.includes('--poses')) {
    const dusk={...shopViews[0],name:'lisboa-rua-augusta-dusk',time:20.9};
    json('poses.json',[...shopViews,...baixaPoses(),dusk,...shopReplays()]);
  } else if (hasReplayControls('W340_ROUND31')) {
    json('shops.json',await inspectShopCells(process.env.W340_ROUND31));
    json('baixa.json',measureBaixa());
    json('sign.json',measureSign());
  }
}
