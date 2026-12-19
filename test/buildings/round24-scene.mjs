import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { basename, join } from 'node:path';

const root = new URL('../../', import.meta.url);
const directory = new URL('client/buildings/', root).href;
export const masterSha = '4add0f9ceb54baeaa1cd8ec89bcc0f16c36226ff';
export const round24Cameras = JSON.parse(readFileSync(new URL('tools/qa/cameras/polish-w340-r24.json', root)));

export function round24Sources(snapshot, baseline = 23, revision = masterSha) {
  const master = `?w340-pinned-${revision}`, previous = `?w340-baseline-${baseline}`;
  const queryFor = url => url?.endsWith(master) ? master : url?.endsWith(previous) ? previous : '';
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      const resolved = next(specifier, context);
      const query = queryFor(context.parentURL);
      if (query && resolved.url.startsWith(directory) && !queryFor(resolved.url))
        return { ...resolved, url: resolved.url + query };
      return resolved;
    },
    load(url, context, next) {
      const query = queryFor(url);
      if (!query || !url.startsWith(directory)) return next(url, context);
      const file = basename(new URL(url).pathname);
      const source = query === master
        ? execFileSync('git', ['show', `${revision}:client/buildings/${file}`], { cwd: root, encoding: 'utf8' })
        : typeof snapshot === 'function' ? snapshot(file) : readFileSync(join(snapshot, file), 'utf8');
      return { format: 'module', source, shortCircuit: true };
    },
  });
  const control = file => directory + file + previous;
  return {
    master: file => directory + file + master,
    previous: control,
    round23: control,
    deregister: () => hooks.deregister(),
  };
}

// Match the actual wall plane through geometry changes. Corner returns are
// counted separately when both have enough visible wall and opening pixels.
export function facadeIds(meshes, ranges, ids) {
  const facade = meshes.find(mesh => mesh.key === 'bld.facade');
  if (!facade) return;
  const indices = facade.indices;
  const values = new Uint16Array(facade.positions.length / 3);
  for (const { id, first, end } of ranges) {
    for (let i = first; i < end; i++) {
      const vertex = indices[i];
      if (values[vertex]) continue;
      const [x, y, z] = facade.normals.subarray(vertex * 3, vertex * 3 + 3);
      if (Math.abs(y) > .3) continue;
      const heading = (Math.round(Math.atan2(z, x) * 12 / Math.PI) + 24) % 24;
      const key = `${id}/${heading}`;
      let label = ids.get(key);
      if (!label) {
        label = ids.size + 1;
        assert.ok(label <= 65535, 'the two-channel audit owner ID is full');
        ids.set(key, label);
      }
      values[vertex] = label;
    }
  }
  facade.attrs.aAuditOwner = { itemSize: 1, array: values };
}

// This pass uses the exact casing and aperture coverage of the original
// shader. It records zones and wall IDs without changing the paired colour
// frames. Zone 1 is the skirting interval and zone 3 is the field reference.
export function instrumentFacade(shader) {
  const vertexMarker = 'void main() {';
  const originMarker = '  vec3 paint = vBldColor';
  const frameMarker = '  result.color = mix(mix(paint, surroundStone';
  const colourMarker = '  colour = vec4(toSRGB(clamp(diffuseColor.rgb * light, 0.0, 1.0)), surfaceID);';
  assert.ok(shader.vertexShader.includes(vertexMarker));
  assert.ok(shader.vertexShader.includes('attribute vec3 aLegacyPaint;'));
  for (const marker of [originMarker, frameMarker, colourMarker]) assert.ok(shader.fragmentShader.includes(marker), marker);
  const dressing = shader.fragmentShader.includes('bool rowMarbleCasing') ? `
  if (auditZone == 2.0 || (auditZone == 1.0 && abovePavement < rowDressingBaseHeight - .04)) {
    if (rowMarbleCasing) auditZone += 4.0;
    if (rowGraniteCasing) auditZone += 8.0;
  }` : '';
  // ANGLE's facade layout already uses all the attribute locations. Carry
  // the audit identity in the fourth component of the legacy paint input.
  shader.vertexShader = `flat varying float vAuditOwner;\n${shader.vertexShader}`
    .replace('attribute vec3 aLegacyPaint;', 'attribute vec4 aLegacyPaint;')
    .replace('vBldLegacyPaint = aLegacyPaint /', 'vBldLegacyPaint = aLegacyPaint.rgb /')
    .replace(vertexMarker, `${vertexMarker}\n  vAuditOwner = aLegacyPaint.a;`);
  shader.fragmentShader = `uniform float uCapturePaneMask;\nflat in float vAuditOwner;\nfloat auditZone = 0.0;\n${shader.fragmentShader}`
    .replace(originMarker, `  if (buildingEdge > .24 && abovePavement >= .075 && abovePavement <= 1.12) auditZone = 1.0;
  else if (buildingEdge > .25 && abovePavement > 1.19 && v < roofline-.64) auditZone = 3.0;
${originMarker}`)
    .replace(frameMarker, `  if (aperture > .20 || sill > .25 || shutter > .20) auditZone = 0.0;
  if (!arcade && !shop && casing - aperture > .59 && shutter < .16) auditZone = 2.0;${dressing}
${frameMarker}`)
    .replace(colourMarker, `${colourMarker}
  if (uCapturePaneMask > .5)
    colour = vec4(mod(vAuditOwner, 256.0), floor(vAuditOwner / 256.0), auditZone, 32.0) / 255.0;`);
}

// Byte RGB in the actual lit proof. Restrict results to strong historic
// pigment families and require a contrast against the same plane's field.
function pigment(r, g, b) {
  const high = Math.max(r, g, b), low = Math.min(r, g, b);
  const span = high - low;
  if (high < 52 || span < 23 || span < high * .27) return 0;
  if (b - r >= 12 && b >= g * 1.06) return 1;
  if (r - b >= 25 && g - b >= 14 && r - g <= (g - b) * 1.5 + 6) return 2;
  if (r - g >= 22 && r - b >= 16) return 3;
  if (g - r >= 12 && g - b >= -3) return 4;
  return 0;
}

function colourStats(colour, mask) {
  const planes = new Map();
  assert.equal(colour.length, mask.length);
  for (let i = 0; i < mask.length; i += 4) {
    const id = mask[i] + 256 * mask[i + 1];
    if (!id || mask[i + 3] !== 32 || colour[i + 3] !== 32) continue;
    let panel = planes.get(id);
    if (!panel) {
      panel = { pixels: 0, zones: Array.from({ length: 4 }, () => new Uint32Array(5)),
        marble: new Uint32Array(3), granite: new Uint32Array(3) };
      planes.set(id, panel);
    }
    panel.pixels++;
    const word = mask[i + 2], zone = word & 3;
    if (zone > 0) panel.zones[zone][pigment(colour[i], colour[i + 1], colour[i + 2])]++;
    if (word & 4) panel.marble[zone]++;
    if (word & 8) panel.granite[zone]++;
  }
  return planes;
}

const pigments = ['none','blue','ochre','red','green'];
const count = counts => counts.reduce((total, samples) => total + samples, 0);

function contrastZone(target, field, minimumShare) {
  const total = count(target), reference = count(field);
  let choice = 0;
  let contrast = 0;
  for (let p = 1; p < target.length; p++) {
    const share = target[p] / total;
    const separation = share - field[p] / reference;
    if (target[p] >= 22 && share >= minimumShare && separation > .18 && separation > contrast) {
      choice = p;
      contrast = separation;
    }
  }
  return pigments[choice];
}

export function auditVisibleFacades(variants, ids, measureDressing = false) {
  const planes = variants.map(({ colour, mask }) => colourStats(colour, mask));
  const byID = new Map([...ids].map(([key,id]) => [id, key]));
  const visible = [];
  for (const [id, first] of planes[0]) {
    const samples = [first, ...planes.slice(1).map(plane => plane.get(id))];
    if (samples.some(panel => !panel || panel.pixels < 1200 || count(panel.zones[1]) < 160 ||
        count(panel.zones[2]) < 55 || count(panel.zones[3]) < 250)) continue;
    visible.push({ panel: byID.get(id), variants: samples.map(({ pixels, zones, marble, granite }) => ({
      pixels, base: contrastZone(zones[1], zones[3], .25), frame: contrastZone(zones[2], zones[3], .38),
      ...(measureDressing && { marble: { base: marble[1], frame: marble[2] },
        granite: { base: granite[1], frame: granite[2] } }),
    })) });
  }
  visible.sort((a,b) => a.panel.localeCompare(b.panel,'en'));
  const byVariant = variants.map(({ tag }, i) => ({
    tag, base: visible.filter(v => v.variants[i].base !== 'none').length,
    frame: visible.filter(v => v.variants[i].frame !== 'none').length,
    both: visible.filter(v => v.variants[i].base !== 'none' && v.variants[i].frame !== 'none').length,
  }));
  return { denominator:visible.length, byVariant, visible };
}
