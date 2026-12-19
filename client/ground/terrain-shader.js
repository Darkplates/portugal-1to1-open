import { TERRAIN_DETAIL_BANDS, TERRAIN_DETAIL_TRIPLANAR } from '../landscape/terrain-detail.js';

// These texture neighbourhoods keep their sample order and size, but use
// a uniform zero as the start so the D3D compiler can keep the loops rolled.
// The terrain is the only program that combines all of these shader chunks.
const loopStart = Object.freeze({ value: 0 });

const coastNeighbours = `vec4 base = coastRaw(tile, occupancy), result = base;
  if (tile.size == 0.0 || abs(base.x) < 0.001) return result;
  vec2 d = mix(tile.size - tile.p, -max(tile.p, vec2(0.00001)), lessThan(tile.p, vec2(tile.size * 0.5)));
  coastAcross(en, vec2(d.x, 0.0), base, result);
  coastAcross(en, vec2(0.0, d.y), base, result);
  coastAcross(en, d, base, result);`;
const coastGradient = 'vec2 gradient = vec2(coastAt(p + dx).x - coastAt(p - dx).x, coastAt(p + dy).x - coastAt(p - dy).x);';
const coastDirections = 'return (exposedFetch(en, heading) || exposedFetch(en, turn * heading) || exposedFetch(en, heading * turn)) ? normal : vec2(0.0);';
const coverTaps = `vec4 a = lsEdgePigment(lsCoverTexel(at, side), base, lsTile.w, broad, maquis);
    vec4 b = lsEdgePigment(lsCoverTexel(at + ivec2(1, 0), side), base, lsTile.w, broad, maquis);
    vec4 c = lsEdgePigment(lsCoverTexel(at + ivec2(0, 1), side), base, lsTile.w, broad, maquis);
    vec4 d = lsEdgePigment(lsCoverTexel(at + ivec2(1, 1), side), base, lsTile.w, broad, maquis);
    filtered = mix(mix(a, b, t.x), mix(c, d, t.x), t.y);`;
const graniteFinishes = `vec4 finish;
  if (alpine >= 0.999) {
    finish = lsAlpineGranite(p, lsGround.z, lsSlope, cover, alpineFootprint);
  } else if (inselberg >= 0.999) {
    finish = lsMonsantoGround(p, lsSlope, cover, footprint);
  } else {
    finish = groundGraniteGround(p, lsGround.z, lsSlope, cover, footprint);
    if (alpine > 0.0) finish = mix(finish, lsAlpineGranite(p, lsGround.z, lsSlope, cover, alpineFootprint), alpine);
    if (inselberg > 0.0) finish = mix(finish, lsMonsantoGround(p, lsSlope, cover, footprint), inselberg);
  }`;

// Landscape can strip indentation and intern scalar constants. Recover
// top-level branch boundaries by depth, keeping nested orchard cases inside
// their parent even when every closing brace starts in column zero.
function coverLayout(source) {
  const zero = /\b(lsZero|lsZ)=0\.0\b/.exec(source)?.[1];
  if (!zero) return source;
  const compact = graniteFinishes.replace(/^ +/gm, '').replaceAll('> 0.0', '> ' + zero);
  source = source.replace(compact, graniteFinishes);
  const start = source.indexOf('\nif (kind == C_QUARRY) {', source.indexOf('void lsShadeTerrain('));
  const end = source.indexOf('\nvec4 vineCanopy', start);
  if (start < 0 || end < 0) return source;
  let depth = 0;
  const lines = source.slice(start + 1, end).split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (depth === 0 || (depth === 1 && line.startsWith('}'))) {
      lines[i] = '  ' + line.replace('spacing > ' + zero + ')', 'spacing > 0.0)');
    }
    for (const c of line) depth += (c === '{') - (c === '}');
    if (depth < 0) return source;
  }
  if (depth !== 0) return source;
  return source.slice(0, start + 1) + lines.join('\n') + '\n  ' + source.slice(end + 1);
}

function switchCover(source) {
  const shade = source.indexOf('void lsShadeTerrain(');
  if (shade < 0) return source;
  const start = source.indexOf('  if (kind == C_QUARRY) {', shade);
  const end = source.indexOf('  vec4 vineCanopy', start);
  if (start < 0 || end < 0) return source;
  const terraced = /bool terraced = (.+);/.exec(source.slice(shade, start))?.[1];
  const classify = condition => {
    if (condition === 'terraced') {
      if (!terraced) return null;
      condition = terraced;
    }
    const kinds = condition.split(' || ').map(term => /^kind == (C_\w+)$/.exec(term)?.[1]);
    return kinds.every(Boolean) ? kinds : null;
  };
  const clauses = source.slice(start, end).split(/^  \} else if \((.+)\) \{\n/gm);
  const first = /^  if \((.+)\) \{\n/.exec(clauses[0]);
  if (!first || clauses.length < 5) return source;
  clauses.unshift(first[1], clauses.shift().slice(first[0].length));
  if (clauses.at(-4) !== 'spacing > 0.0' || clauses.at(-2) !== 'kind == C_BURN') return source;
  clauses[clauses.length - 1] = clauses.at(-1).replace(/  \}\s*$/, '');
  const cases = [];
  let fallback = '';
  let burn = '';
  for (let i = 0; i < clauses.length; i += 2) {
    const condition = clauses[i], body = clauses[i + 1];
    if (condition === 'spacing > 0.0') fallback = body;
    else if (condition === 'kind == C_BURN') burn = body;
    else {
      const kinds = classify(condition);
      if (!kinds) return source;
      cases.push(kinds.map(kind => `  case int(${kind}):`).join('\n') + ` {\n${body}    break;\n  }`);
    }
  }
  const result = `  switch (int(kind)) {\n${cases.join('\n')}\n  default: {
    if (spacing > 0.0) {
${fallback}    } else if (kind == C_BURN) {
${burn}    }
    break;
  }
  }\n`;
  return source.slice(0, start) + result + source.slice(end);
}

export function compactTerrainShader(shader) {
  // The plugins still supply the authoritative shader text. Each rewrite
  // matches the expected expression as a unit and leaves other code alone.
  shader.uniforms.uGroundLoopStart = loopStart;
  shader.fragmentShader = 'uniform int uGroundLoopStart;\n' + switchCover(coverLayout(shader.fragmentShader))
    // Keep the coast lookup and its nested branches at one call site per
    // stencil. The condition order still resolves ties to the same tile.
    .replace(coastNeighbours, `vec4 base = DEEP_COAST, result = base;
  vec2 d = mix(tile.size - tile.p, -max(tile.p, vec2(0.00001)), lessThan(tile.p, vec2(tile.size * 0.5)));
  for (int tap = uGroundLoopStart; tap < 4; ++tap) {
    CoastTile source = tile;
    float raster = occupancy;
    float distance = 0.0;
    if (tap != 0) {
      vec2 delta = tap == 1 ? vec2(d.x, 0.0) : tap == 2 ? vec2(0.0, d.y) : d;
      distance = length(delta);
      if (distance >= min(abs(base.x), EDGE_REACH)) continue;
      source = coastTile(en + delta + sign(delta) * 0.16);
      if (source.size == 0.0) continue;
      raster = coastOccupancy(source);
    }
    vec4 readout = coastRaw(source, raster);
    if (tap == 0) {
      base = readout;
      result = base;
      if (tile.size == 0.0 || abs(base.x) < 0.001) break;
    } else {
      float candidate = sign(base.x) == sign(readout.x) ? distance + abs(readout.x) : distance;
      if (candidate < abs(result.x)) result.xyz = vec3(sign(base.x) * candidate, base.x > 0.0 ? readout.yz : base.yz);
    }
  }`)
    .replace(coastGradient, `vec4 distances = vec4(0.0);
  for (int tap = uGroundLoopStart; tap < 4; ++tap) {
    vec2 offset = tap < 2 ? dx : dy;
    distances[tap] = coastAt(tap % 2 == 0 ? p + offset : p - offset).x;
  }
  vec2 gradient = distances.xz - distances.yw;`)
    .replace(coastDirections, `for (int ray = uGroundLoopStart; ray < 3; ++ray) {
    vec2 direction = ray == 0 ? heading : ray == 1 ? turn * heading : heading * turn;
    if (exposedFetch(en, direction)) return normal;
  }
  return vec2(0.0);`)
    .replace(coverTaps, `vec4 taps[4] = vec4[4](vec4(0.0), vec4(0.0), vec4(0.0), vec4(0.0));
    for (int tap = uGroundLoopStart; tap < 4; ++tap) {
      ivec2 cell = at + ivec2(tap % 2, tap / 2);
      taps[tap] = lsEdgePigment(lsCoverTexel(cell, side), base, lsTile.w, broad, maquis);
    }
    filtered = mix(mix(taps[0], taps[1], t.x), mix(taps[2], taps[3], t.x), t.y);`)
    .replace(graniteFinishes, `bool fullAlpine = alpine >= 0.999;
  bool fullInselberg = inselberg >= 0.999;
  vec4 finish = vec4(0.0);
  if (!fullAlpine && !fullInselberg) finish = groundGraniteGround(p, lsGround.z, lsSlope, cover, footprint);
  if (fullAlpine || (!fullInselberg && alpine > 0.0)) {
    vec4 upland = lsAlpineGranite(p, lsGround.z, lsSlope, cover, alpineFootprint);
    finish = fullAlpine ? upland : mix(finish, upland, alpine);
  }
  if (!fullAlpine && inselberg > 0.0) {
    vec4 tor = lsMonsantoGround(p, lsSlope, cover, footprint);
    finish = fullInselberg ? tor : mix(finish, tor, inselberg);
  }`)
    .replace(/\bfor \(int ([ijl]) = (-1|0); \1 (?:<=|<) (?:1|4|5|10);/g,
      (loop, index, start) => loop.replace(`int ${index} = ${start};`,
        `int ${index} = uGroundLoopStart${start === '-1' ? ' - 1' : ''};`));
  if (shader.fragmentShader.includes(TERRAIN_DETAIL_BANDS)) {
    // Keep one atlas call site and the three ordered projections per band.
    shader.fragmentShader = shader.fragmentShader
      .replace(TERRAIN_DETAIL_TRIPLANAR, '')
      .replace(TERRAIN_DETAIL_BANDS, `vec4 wide = vec4(0.0), fine = vec4(0.0);
  float fineFade = 1.0 - smoothstep(0.075, 0.22, footprint);
  bool useFine = lsQuality > 0.5 && fineFade > 0.0;
  for (int tap = uGroundLoopStart; tap < (useFine ? 6 : 3); ++tap) {
    int plane = tap % 3;
    float blend = plane == 0 ? axis.z : plane == 1 ? axis.x : axis.y;
    if (blend <= 0.0) continue;
    bool coarse = tap < 3;
    float scale = coarse ? wideScale : fineScale;
    vec3 basis = coarse ? wideSign : vec3(1.0);
    vec2 phase = coarse ? lsDetailPhase.zw : lsDetailPhase.xy;
    vec3 shift = coarse ? vec3(0.19, 0.57, 0.37) : vec3(0.0);
    vec3 p = (lsGround * scale + vec3(phase, 0.0)) * basis + shift;
    vec3 gx = dx * scale * basis, gy = dy * scale * basis;
    vec2 uv = plane == 0 ? p.xy : plane == 1 ? p.yz + vec2(0.31, 0.14) : p.zx + vec2(0.28, 0.37);
    vec4 field = blend * textureGrad(lsDetailMap, uv,
      plane == 0 ? gx.xy : plane == 1 ? gx.yz : gx.zx,
      plane == 0 ? gy.xy : plane == 1 ? gy.yz : gy.zx);
    if (coarse) wide += field;
    else fine += field;
  }
  wide -= 0.5;
  fine = useFine ? (fine - 0.5) * fineFade : vec4(0.0);`);
  }
  // Keep the composed shader's source footprint bounded as its modules
  // grow. Keep line breaks for directives and driver diagnostics.
  shader.fragmentShader = shader.fragmentShader
    .replace(/^[\t ]+/gm, '')
    .replace(/^[\t ]*\/\/[^\n]*\n/gm, '\n');
}
