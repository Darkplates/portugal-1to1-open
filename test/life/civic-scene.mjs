import { mkdirSync, writeFileSync } from 'node:fs';
import { streetCapture } from './traffic-scene.mjs';
import { THREE } from './three.mjs';
import { Mesh } from '../../client/props/mesh.js';
import { matrix } from '../../client/decor/batches.js';
import { closeup } from '../../client/decor/closeup.js';
import { createModels } from '../../client/decor/models.js';
import { shopClock, shutterClosed } from '../../client/decor/trading.js';
import { localTimeToUtc, timeZoneFor } from '../../client/engine/solar.js';
import { walkerFurniture } from '../../client/life/walker-clearance.js';
import { encodePng } from '../../tools/qa/png.mjs';
import views from '../../tools/qa/cameras/polish-w358-r12.json' with { type: 'json' };

// Draw the fitted Decor matrices and close-up primitives into the same
// depth buffer as the v10 ground, buildings, Props and Life instancing.
function geometry(create) {
  const mesh = new Mesh();
  create(mesh);
  return mesh.toGeometry(THREE);
}

const positionAttribute = THREE.Float32BufferAttribute;
class Attribute extends positionAttribute {
  getX(i) { return this.array[i * 3]; }
  getY(i) { return this.array[i * 3 + 1]; }
  setY(i, y) { this.array[i * 3 + 1] = y; }
  setZ(i, z) { this.array[i * 3 + 2] = z; }
}

const primitiveModels = createModels({
  ...THREE,
  BoxGeometry: function () { return geometry(m => m.box(0, -.5, 0, 1, 1, 1, 0xffffff)); },
  CylinderGeometry: function () { return geometry(m => m.cylinder(0, -.5, 0, 1, .5, .5, 8, 0xffffff)); },
  ConeGeometry: function () { return geometry(m => m.cylinder(0, -.5, 0, 1, .5, .001, 8, 0xffffff)); },
  IcosahedronGeometry: function () { return geometry(m => m.cylinder(0, -.5, 0, 1, .44, .44, 5, 0xffffff)); },
  PlaneGeometry: function () {
    const form = new THREE.BufferGeometry(), points = [], indices = [];
    for (let j = 0; j < 2; j++) for (let i = 0; i < 5; i++) points.push(i / 4 - .5, j - .5, 0);
    for (let i = 0; i < 4; i++) indices.push(i, i + 1, i + 5, i + 1, i + 6, i + 5, i + 5, i + 1, i, i + 5, i + 6, i + 1);
    form.setAttribute('position', new Attribute(points, 3));
    form.setIndex(indices);
    return form;
  },
});

export function layerFor(view, furniture) {
  const matrixBuffer = new Float32Array(16);
  function layer({ origin, player }, draw, matrixPose, input) {
    const date = new Date(localTimeToUtc(view.date, view.time, timeZoneFor(player.zone)));
    const clock = shopClock(date, player.zone);
    const night = Number(view.time >= 20), share = (clock.day === 0 ? 28 : 8) + night * 31;
    for (const tile of input.tiles) {
      if (!tile.streetScene) continue;
      const decor = furniture ? furniture.decor(tile.key) : walkerFurniture(tile);
      if (!decor) continue;
      const o = origin.local(tile.originX, tile.originY, 0), hidden = new Set();
      const radius = (x, y) => Math.hypot(tile.originX + x - player.e, tile.originY + y - player.n);
      const fronts = new Map(decor.near?.filter(item => item.kind === 'front').map(item => [item.pointId, item]));
      for (const p of decor.near ?? []) {
        if (radius(p.anchor.x, p.anchor.y) > 40) continue;
        const { parts, hidden: slots, stock, panes } = closeup(p, decor.batches);
        const closed = p.kind === 'front' && shutterClosed(p, share, night, clock);
        for (const [b, i] of slots) hidden.add(`${b}/${i}`);
        for (const [i, spec] of parts.entries()) {
          if (closed && (stock.has(i) || panes.has(i))) continue;
          if (p.kind === 'terrace' && spec[0] === 'lamp' && shutterClosed(fronts.get(p.pointId) ?? {}, share, night, clock)) continue;
          matrix(matrixBuffer, 0, spec);
          draw({ pose: matrixPose(matrixBuffer, 0, o), geometry: primitiveModels[spec[0]], flat: spec[8] });
        }
      }
      for (const [b, { model, matrices, colors, season }] of (decor.batches ?? []).entries()) {
        if (season || !primitiveModels[model]) continue;
        for (let i = 0; i < matrices.length; i += 16) {
          if (hidden.has(`${b}/${i / 16}`) || radius(matrices[i + 12], -matrices[i + 14]) > 75) continue;
          const c = i / 16 * 3, flat = colors[c] * 65536 + colors[c + 1] * 256 + colors[c + 2];
          draw({ pose: matrixPose(matrices, i, o), geometry: primitiveModels[model], flat });
        }
      }
    }
  }
  layer.includeSeats = true;
  layer.range = 170;
  layer.tilesRange = 500;
  layer.threshold = 1;
  layer.night = view.time >= 20;
  const dogPalette = new Set([0x7d4e34, 0x4d3025, 0xaf7950, 0x963b33]);
  layer.inspectFrame = ({ labels, frame }, subjects) => {
    if (!view.name.startsWith('dog-')) return;
    for (let i = 0; i < labels.length; i++) {
      const subject = subjects[labels[i]];
      if (subject?.name.startsWith('civic-dog') && dogPalette.has(frame[i] & 0xffffff)) {
        subject.dogPixels = (subject.dogPixels ?? 0) + 1;
      }
    }
  };
  return layer;
}

export async function civicScene(view) {
  const { subjects, rgba } = await streetCapture(view, false, layerFor(view));
  return { hits: subjects.filter(s => s.name.startsWith('civic-')), rgba };
}

if (import.meta.main) {
  const names = process.argv.slice(2).filter(s => !s.startsWith('--'));
  for (const view of views) {
    if (names.length && !names.includes(view.name)) continue;
    const { hits, rgba } = await civicScene(view);
    console.log(view.name, hits.slice(0, 18).map(t => [t.name, t.d, t.pixels, t.dogPixels].filter(v => v !== undefined).join('/')).join(' '));
    if (process.argv.includes('--png')) {
      const dir = new URL('r12/', import.meta.url);
      mkdirSync(dir, { recursive: true });
      writeFileSync(new URL(view.name + '.png', dir), encodePng({ width: 1280, height: 720, rgba }));
    }
  }
}
