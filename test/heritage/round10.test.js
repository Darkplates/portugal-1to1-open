import test from 'node:test';
import assert from 'node:assert/strict';
import { ROAD, STYLE } from '../../shared/enums.js';
import { Batch, shade } from '../../client/heritage/geometry.js';
import { paletteAt, roadIndex } from '../../client/heritage/site.js';
import { PRESETS } from '../../client/heritage/build.js';
import { cityWall } from '../../client/heritage/walls.js';
import { windmill, pillory } from '../../client/heritage/mills.js';

const palette = style => paletteAt({}, 0, 0, 2, style);
function capture() {
  const b = new Batch(), faces = [];
  b.face = (color, vertices) => faces.push({color, vertices});
  return {b, faces};
}

test('wall walk sits on a dark belt and a mapped crossing has a shaded open soffit', () => {
  const wall = {id:12,cls:ROAD.CITY_WALL,width:2,pts:[10,20,90,20],z:[0,0]};
  const roads = roadIndex([{cls:ROAD.RESIDENTIAL,width:4,pts:[50,10,50,30],z:[0,0]}]);
  const styles = [STYLE.MINHO_GRANITE, STYLE.BEIRA_SCHIST, STYLE.ALENTEJO_WHITE];
  assert.equal(new Set(styles.map(style => palette(style).wall)).size, 3);
  for (const style of styles) {
    const p = palette(style), {b,faces} = capture();
    assert.equal(cityWall(b, wall, {}, roads, p, PRESETS.high, 0, 12, 0), 1);
    assert.ok(faces.some(face => face.color === shade(p.wall,.59)));
    const soffits = faces.filter(({vertices:v}) => v.length === 4 &&
      v.every(([x,h]) => x >= 47 && x <= 53 && h >= 2 && h <= 4.1) &&
      Math.max(...v.map(q=>q[2])) - Math.min(...v.map(q=>q[2])) > 1.9);
    assert.ok(soffits.length >= 8);
    assert.ok(soffits.every(face => (face.color >> 16) < 100));
    assert.ok(faces.every(({vertices}) => !vertices.some(([x,h,z]) =>
      Math.abs(x-50) < 1.8 && Math.abs(z+20) < 1.1 && h < 2)));
  }
});

test('all mill variants keep the rotor clear of the cone and keep the whistle regional', () => {
  for (const style of [STYLE.OESTE_RIBATEJO,STYLE.ALENTEJO_WHITE,STYLE.ALGARVE,STYLE.AZORES]) {
    const p = palette(style);
    const generate = () => {
      const solid = new Batch(), sails = new Batch();
      windmill(solid,sails,{x:0,y:0,z:0,dir:0},null,p,PRESETS.ultra,0,17);
      return {solid,sails};
    };
    const {solid,sails} = generate();
    assert.deepEqual({solid,sails},generate());
    assert.ok(solid.triangles + sails.triangles <= 850);
    const tip = Math.max(...solid.positions.filter((_,i)=>i%3===1));
    assert.ok(tip > 6.7);
    const pivot = Math.abs(sails.rotors[2]);
    for (let i=0;i<solid.positions.length;i+=3) {
      if (solid.positions[i+1] > 4.35) assert.ok(Math.abs(solid.positions[i+2]) < pivot-.1);
    }
    const clay = sails.colors.some((r,i) => i%3===0 && r>100 && sails.colors[i+1]<30);
    assert.equal(clay, p.oeste || p.alentejo);
  }
});

test('pillory stonework and cross irons stay over the three-step base at Ultra', () => {
  for (const style of [STYLE.MINHO_GRANITE,STYLE.ALENTEJO_WHITE,STYLE.AZORES]) {
    const p = palette(style), {b,faces} = capture();
    pillory(b,0,0,0,p,PRESETS.ultra,3);
    const iron = faces.filter(face => face.color === 0x322c29);
    assert.ok(iron.length >= 4);
    const vertices = faces.flatMap(face => face.vertices);
    assert.ok(vertices.every(([x,,z]) => Math.max(Math.abs(x),Math.abs(z)) <= .74));
    assert.ok(faces.reduce((sum,f)=>sum+f.vertices.length-2,0) <= 320);
    const copy = capture();
    pillory(copy.b,0,0,0,p,PRESETS.ultra,3);
    assert.deepEqual(copy.faces,faces);
  }
});
