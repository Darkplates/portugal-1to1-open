import { mkdirSync, writeFileSync } from 'node:fs';
import { W286_PLANS } from '../../client/landmarks/norte/w286-plans.js';
import { aroucaDeckPoint } from '../../client/landmarks/norte/w286-structures.js';
import { decodePng, encodePng } from '../../tools/qa/png.mjs';
import { draw } from '../landmarks/elevations.mjs';
import { modelParts } from './w286-cameras.mjs';

const folder = new URL('./evidence/w286/', import.meta.url);
mkdirSync(folder, { recursive: true });

function scaledElevation(parts, view, box, scale) {
  const projection = point => view(point).map(value => value * scale);
  const frame = Object.fromEntries(Object.entries(box).map(([field, value]) => [field, value * scale]));
  return draw(parts, [], projection, frame, { shaded: true });
}

function downsample(png, factor) {
  const source = decodePng(png);
  const width = Math.ceil(source.width / factor), height = Math.ceil(source.height / factor);
  const rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const color = [0, 0, 0, 0];
    let count = 0;
    for (let j = y * factor; j < Math.min(source.height, (y + 1) * factor); j++) {
      for (let i = x * factor; i < Math.min(source.width, (x + 1) * factor); i++) {
        const from = (j * source.width + i) * 4;
        for (let channel = 0; channel < 4; channel++) color[channel] += source.rgba[from + channel];
        count++;
      }
    }
    rgba.set(color.map(v => Math.round(v / count)), 4 * (y * width + x));
  }
  return encodePng({ width, height, rgba });
}

for (const [id, site] of Object.entries(W286_PLANS)) {
  const parts = modelParts(id, 0);
  const rings = site.body?.rings ?? site.station?.rings ?? [];
  const lines = site.tracks ?? (site.ends ? [site.ends.map(([x, , z]) => [x, z])] : []);
  const plan = ([x, y, z]) => [x, -z, y];
  const elevation = ([x, y, z]) => [x, y, -z];
  for (const [name, drawing, outlines, layout] of [
    ['plan', plan, rings.map(ring => ring.map(([x, z]) => [x, -z])),
      lines.map(line => line.map(([x, z]) => [x, -z]))],
    ['elevation', elevation, [], site.railbed ? [site.railbed.map(([x, ground]) => [x, ground])] : []],
  ]) {
    const projected = parts.flatMap(part => part.points.map(drawing));
    const x = projected.map(p => p[0]), y = projected.map(p => p[1]);
    const box = {
      minX: Math.floor(Math.min(...x) - 6), minY: Math.floor(Math.min(...y) - 5),
      maxX: Math.ceil(Math.max(...x) + 6), maxY: Math.ceil(Math.max(...y) + 5),
    };
    const image = id === 'ponte-516-arouca' && name === 'elevation'
      ? downsample(scaledElevation(parts, drawing, box, 2), 2)
      : draw(parts, outlines, drawing, box, { lines: layout, shaded: true });
    writeFileSync(new URL(id + '-' + name + '.png', folder), image);
  }
  if (id === 'ponte-516-arouca') {
    const [x, y] = aroucaDeckPoint(site, .5);
    const frame = { minX: x - 30, maxX: x + 30, minY: Math.floor(y) - 2, maxY: Math.ceil(y) + 6 };
    const png = downsample(scaledElevation(parts, elevation, frame, 10), 2);
    writeFileSync(new URL(id + '-midspan-60m.png', folder), png);
  }
}
