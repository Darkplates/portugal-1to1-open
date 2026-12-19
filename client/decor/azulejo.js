import { STYLE } from '../../shared/enums.js';
import { hash32 } from '../../shared/hash.js';

const families = [
  ['padrao', true, 0.54, [
    ['saffron-compass', 'Saffron compass flowers joined by four indigo leaves'],
    ['ivy-knot', 'Jade ivy knots in a repeating indigo lattice'],
    ['sun-and-palm', 'Eight ochre palms around an ivory sunburst'],
    ['quarter-flower', 'Quarter flowers meet across four diagonal joints'],
    ['indigo-trellis', 'Indigo diamonds enclose small paired blossoms'],
    ['marigold-scroll', 'Marigold centres alternate with cobalt scrolls'],
  ]],
  ['figura-avulsa', true, 0.14, [
    ['swallow', 'A single blue swallow with small corner flecks'],
    ['carnation', 'An upright flower with a bent stalk and two leaves'],
    ['sailing-boat', 'A small sailing boat above three strokes of water'],
    ['hare', 'A crouching hare with long ears and a grass stroke'],
    ['orchard-basket', 'A woven basket holding a cluster of fruit'],
    ['hill-tower', 'A small crenellated tower over broken ground'],
  ]],
  ['industrial', true, 0.28, [
    ['lamego-honey-rosette', 'Honey yellow and dark blue rosettes with broad stencil cuts'],
    ['lamego-leaf-link', 'Blue-green curling leaves meet over the tile seams'],
    ['lamego-star-mesh', 'A polychrome stencil star set into a thin lozenge mesh'],
    ['sacavem-shell', 'An ivory and blue radiating shell with shaded ridges'],
    ['sacavem-lozenge', 'Alternating raised lozenges with an ochre bead'],
    ['sacavem-braided-leaf', 'Braided green leaves above cream press-relief shading'],
  ]],
  ['art-nouveau', true, 0.64, [
    ['iris-frieze', 'Lilac iris heads rise above a flowing green band'],
    ['water-lily-frieze', 'Water lilies and teal whiplash stems between narrow rules'],
    ['poppy-frieze', 'Paprika poppies lean over olive-coloured stems'],
    ['violet-frieze', 'Violet heads alternate along a shallow curved vine'],
    ['ginkgo-frieze', 'Mustard fans hang from an asymmetric blue-green vine'],
    ['swallow-frieze', 'Indigo birds interrupt a pale blue running stem'],
  ]],
  ['blue-white-panel', false, 2.4, [
    ['river-crossing', 'A stone bridge above a winding river inside a painted surround'],
    ['garden-loggia', 'A loggia and clipped trees in a blue garden vignette'],
    ['sailing-estuary', 'Boats under an open sky and a low shoreline'],
    ['hilltop-village', 'Pitched roofs on a terraced hill with cypress trees'],
    ['coastal-fort', 'A fort above painted bands of coastal water'],
    ['pastoral-vase', 'A flowering vase in a framed garden composition'],
  ]],
  ['porto-blue', true, 0.28, [
    ['ribeira-rosette', 'Dark cobalt rosettes repeated on a cool porcelain ground'],
    ['granite-border', 'Deep-blue linked lozenges and white negative-space petals'],
    ['douroway-star', 'Eight-point cobalt stars with a pale stencil halo'],
    ['midnight-quatrefoil', 'White quatrefoils on a rich blue glazed field'],
    ['blue-fan', 'Small blue quarter fans tessellate at the tile corners'],
    ['river-trellis', 'Interlocked blue curves enclose white ceramic beads'],
  ]],
];

export const PATTERNS = Object.freeze(families.flatMap(([family, repeat, metres, entries]) =>
  entries.map(([id, description], variant) => Object.freeze({ id, description, family, repeat, metres, variant }))));

const porcelain = '#f0eee3';
const cobalt = '#1e437e';
const inkBlue = '#173160';
const paleBlue = '#839fbe';
const saffron = '#d1a137';
const jade = '#527b66';
const palettes = [
  [porcelain, cobalt, saffron], [porcelain, '#274859', jade], ['#faf1d8', '#385a93', '#af692b'],
  ['#eadbbb', '#234775', '#b98925'], ['#f1ebe2', '#1d3f72', '#86a3bd'], ['#e7ddc6', '#244165', '#aa6542'],
];

function line(ctx, color, width, path) {
  ctx.beginPath();
  path(ctx);
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
}

function shape(ctx, color, path) {
  ctx.beginPath();
  path(ctx);
  ctx.fillStyle = color;
  ctx.fill();
}

function oval(ctx, x, y, rx, ry, color, angle = 0) {
  shape(ctx, color, p => p.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2));
}

function diamond(ctx, x, y, rx, ry, color) {
  shape(ctx, color, p => {
    p.moveTo(x, y - ry); p.lineTo(x + rx, y); p.lineTo(x, y + ry); p.lineTo(x - rx, y);
    p.closePath();
  });
}

function petals(ctx, x, y, count, radius, width, length, color, phase = 0) {
  for (let i = 0; i < count; i++) {
    const angle = phase + i * Math.PI * 2 / count;
    oval(ctx, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius, length, width, color, angle);
  }
}

function corners(ctx, draw) {
  for (const [x, y] of [[0, 0], [100, 0], [100, 100], [0, 100]]) draw(x, y);
}

function lattice(ctx, variant, dark, accent, porto = false) {
  const rays = [8, 4, 8, 4, 8, 6][variant];
  if (variant === 1 || variant === 4) {
    diamond(ctx, 50, 50, 45, 45, dark);
    diamond(ctx, 50, 50, 39, 39, porto ? cobalt : porcelain);
  } else {
    line(ctx, dark, 2.3, p => p.arc(50, 50, 36 + variant % 3 * 3, 0, 2 * Math.PI));
  }
  petals(ctx, 50, 50, rays, 18, 5 + variant % 3, 13, dark, variant % 2 * Math.PI / 4);
  petals(ctx, 50, 50, rays, 24, 2.1, 7, accent, variant % 2 * Math.PI / 4);
  diamond(ctx, 50, 50, 9, 9, accent);
  oval(ctx, 50, 50, 3.2, 3.2, porto ? paleBlue : porcelain);
  corners(ctx, (x, y) => {
    oval(ctx, x, y, 16 + variant % 3 * 4, 16 + variant % 3 * 4, dark);
    petals(ctx, x, y, 8, 15, 2, 8, accent);
    oval(ctx, x, y, 8, 8, accent);
  });
  if (variant % 2 === 0) for (const [x, y] of [[50, 4], [4, 50], [96, 50], [50, 96]]) {
    diamond(ctx, x, y, 6, 6, accent);
  }
}

function swallow(ctx, x, y, scale, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  shape(ctx, color, p => {
    p.moveTo(-26, -8); p.quadraticCurveTo(-9, -9, 0, 0); p.quadraticCurveTo(13, -22, 30, -15);
    p.quadraticCurveTo(19, -10, 11, 6); p.lineTo(24, 13); p.lineTo(12, 12); p.lineTo(12, 18);
    p.quadraticCurveTo(3, 12, -3, 7); p.quadraticCurveTo(-14, 2, -26, -8);
  });
  ctx.restore();
}

function figure(ctx, variant, x = 50, y = 52, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  line(ctx, paleBlue, 1.3, p => { p.moveTo(-24, 24); p.quadraticCurveTo(0, 29, 24, 22); });
  switch (variant) {
    case 0:
      swallow(ctx, 0, -6, 1, cobalt);
      break;
    case 1:
      line(ctx, cobalt, 2, p => { p.moveTo(-4, 23); p.bezierCurveTo(8, 4, -11, -9, 5, -21); });
      oval(ctx, -8, 8, 10, 3, cobalt, .48); oval(ctx, 7, 3, 9, 3, cobalt, -.48);
      petals(ctx, 6, -20, 7, 6, 3, 7, cobalt);
      break;
    case 2:
      shape(ctx, cobalt, p => { p.moveTo(-26, 13); p.lineTo(27, 8); p.lineTo(16, 20); p.lineTo(-15, 20); });
      shape(ctx, paleBlue, p => { p.moveTo(-3, -27); p.lineTo(-21, 8); p.lineTo(-3, 8); });
      shape(ctx, cobalt, p => { p.moveTo(0, -30); p.quadraticCurveTo(15, -12, 19, 5); p.lineTo(0, 7); });
      break;
    case 3:
      oval(ctx, -5, 10, 18, 10, cobalt, -.18); oval(ctx, 13, 1, 8, 6, cobalt);
      oval(ctx, 9, -9, 2.5, 12, cobalt, -.35); oval(ctx, 15, -10, 2.1, 10, cobalt, -.08);
      oval(ctx, -23, 8, 5, 4, paleBlue); oval(ctx, 16, 0, 1.2, 1.2, porcelain);
      break;
    case 4:
      shape(ctx, cobalt, p => { p.moveTo(-23, 4); p.lineTo(23, 4); p.quadraticCurveTo(19, 27, -16, 22); });
      line(ctx, cobalt, 2, p => { p.moveTo(-18, 5); p.quadraticCurveTo(-2, -32, 18, 5); });
      for (let i = -2; i <= 2; i++) oval(ctx, i * 7, -4 - (2 - Math.abs(i)) * 4, 5, 5, i % 2 ? cobalt : paleBlue);
      break;
    case 5:
      ctx.fillStyle = cobalt; ctx.fillRect(-14, -12, 28, 33);
      for (let i = -14; i < 14; i += 10) ctx.fillRect(i, -20, 7, 10);
      ctx.fillStyle = porcelain; ctx.fillRect(-3, 8, 6, 12); ctx.fillRect(-1, -8, 3, 7);
      break;
  }
  ctx.restore();
}

function stamped(ctx, variant, dark, accent) {
  if (variant < 3) {
    lattice(ctx, variant * 2, dark, accent);
    for (const y of [26, 74]) for (const x of [26, 74]) {
      oval(ctx, x, y, 7, 2.6, accent, (x === y ? 1 : -1) * Math.PI / 4);
    }
    return;
  }
  diamond(ctx, 50, 53, 38, 42, '#b8af98');
  diamond(ctx, 50, 49, 39, 42, '#faf1dd');
  diamond(ctx, 50, 51, 34, 36, dark);
  for (let i = 0; i < 7; i++) {
    const angle = (i - 3) * .32;
    oval(ctx, 50 + Math.sin(angle) * 23, 58 - Math.cos(angle) * 17, 3.4, 15, accent, angle + (variant - 4) * .55);
  }
  corners(ctx, (x, y) => oval(ctx, x, y, 16, 16, accent));
  oval(ctx, 50, 64, 5, 5, porcelain);
}

function friezeBloom(ctx, x, y, variant, color, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);
  switch (variant) {
    case 0:
      oval(ctx, -5, -2, 4, 8, color, -.62);
      oval(ctx, 4, -2, 4, 8, color, .62);
      oval(ctx, 0, -6, 3.4, 6, color);
      oval(ctx, 0, 3, 5, 2.4, '#a78daa');
      break;
    case 1:
      for (let i = -2; i <= 2; i++) oval(ctx, i * 3, -Math.cos(i * .6) * 4, 2.7, 7, color, i * .38);
      break;
    case 2:
      petals(ctx, 0, -1, 4, 4, 5.2, 6.7, color, Math.PI / 4);
      break;
    case 3:
      petals(ctx, 0, 0, 5, 3.8, 3.4, 5.3, color);
      break;
    case 4:
      shape(ctx, color, p => {
        p.moveTo(0, 5); p.quadraticCurveTo(-15, 0, -12, -9); p.quadraticCurveTo(-6, -13, -1, -8);
        p.quadraticCurveTo(6, -13, 12, -9); p.quadraticCurveTo(14, -3, 0, 5);
      });
      for (const u of [-8, -4, 0, 4, 8]) line(ctx, '#9a7535', .55, p => { p.moveTo(0, 4); p.lineTo(u, -8); });
      break;
  }
  if (variant !== 4) oval(ctx, 0, 0, 2, 2, variant === 2 ? inkBlue : saffron);
  ctx.restore();
}

function frieze(ctx, variant) {
  const flower = ['#765d8c', '#aac5c0', '#b75c43', '#6a5890', '#c4a044', cobalt][variant];
  line(ctx, '#315a57', 2, p => {
    p.moveTo(0, 28); p.lineTo(100, 28); p.moveTo(0, 74); p.lineTo(100, 74);
    p.moveTo(0, 54); p.bezierCurveTo(26, 28, 47, 76, 62, 57); p.bezierCurveTo(76, 42, 87, 67, 100, 54);
  });
  line(ctx, jade, 2, p => {
    p.moveTo(7, 50); p.bezierCurveTo(20, 57, 28, 44, 31, 39);
    p.moveTo(61, 58); p.bezierCurveTo(71, 74, 81, 52, 82, 45);
  });
  oval(ctx, 15, 53, 8, 3, jade, .35); oval(ctx, 64, 58, 8, 3, jade, -.3);
  if (variant === 5) { swallow(ctx, 32, 39, .36, flower); swallow(ctx, 82, 47, .27, flower); }
  else {
    friezeBloom(ctx, 31, 43, variant, flower, 1);
    friezeBloom(ctx, 82, 46, variant, flower, .68);
  }
}

function panel(ctx, variant) {
  ctx.strokeStyle = inkBlue;
  ctx.lineWidth = 2.3;
  ctx.strokeRect(4, 4, 92, 92);
  ctx.strokeStyle = cobalt;
  ctx.lineWidth = .9;
  ctx.strokeRect(9, 9, 82, 82);
  shape(ctx, '#d0dbe1', p => {
    p.moveTo(11, 69); p.quadraticCurveTo(29, 37, 59, 62); p.quadraticCurveTo(73, 46, 89, 58);
    p.lineTo(89, 88); p.lineTo(11, 88);
  });
  for (let i = 0; i < 5; i++) {
    const y = 67 + i * 4;
    line(ctx, paleBlue, .8, p => { p.moveTo(13, y); p.bezierCurveTo(37, y - 6, 59, y + 6, 87, y); });
  }
  if (variant === 0 || variant === 1) {
    ctx.fillStyle = cobalt;
    ctx.fillRect(23, 46, 54, 6);
    for (let i = 0; i < 3; i++) {
      const x = 28 + i * 17;
      ctx.fillRect(x - 4, 50, 3.8, variant === 0 ? 13 : 20);
      line(ctx, cobalt, 3, p => { p.moveTo(x, 58); p.quadraticCurveTo(x + 6, 46, x + 12, 58); });
    }
  } else if (variant === 2) {
    figure(ctx, 2, 43, 55, .74); figure(ctx, 2, 73, 61, .4);
  } else if (variant === 3) {
    for (const [x, y] of [[31, 50], [43, 44], [57, 48], [67, 55]]) {
      ctx.fillStyle = '#91abc3'; ctx.fillRect(x - 4, y, 10, 10);
      shape(ctx, cobalt, p => { p.moveTo(x - 6, y); p.lineTo(x + 1, y - 7); p.lineTo(x + 8, y); });
      ctx.fillStyle = inkBlue; ctx.fillRect(x, y + 3, 2, 4);
    }
    for (const x of [24, 72, 76]) oval(ctx, x, 55 + x % 4, 2.9, 9.5, cobalt);
  } else if (variant === 4) {
    ctx.fillStyle = paleBlue; ctx.fillRect(25, 52, 48, 14);
    for (const x of [24, 41, 58, 71]) {
      ctx.fillStyle = cobalt; ctx.fillRect(x, 45, 5, 18);
      ctx.fillStyle = porcelain; ctx.fillRect(x + 2, 51, 1.4, 4);
    }
    line(ctx, inkBlue, 1.4, p => { p.moveTo(60, 45); p.lineTo(60, 30); });
    shape(ctx, cobalt, p => { p.moveTo(60, 30); p.lineTo(72, 34); p.lineTo(60, 38); });
  } else {
    figure(ctx, 1, 50, 58, 1.15);
    oval(ctx, 50, 72, 12, 8, cobalt);
  }
  for (const [x, y] of [[17, 17], [83, 17], [17, 83], [83, 83]]) petals(ctx, x, y, 4, 3, 1.5, 3, cobalt);
  ctx.fillStyle = '#17316026';
  for (const at of [25, 50, 75]) { ctx.fillRect(at, 2, .5, 96); ctx.fillRect(2, at, 96, .5); }
}

export function paintPattern(ctx, pattern, x, y, size) {
  const { family, variant } = pattern;
  const [ground, dark, accent] = palettes[variant];
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 100, size / 100);
  ctx.beginPath();
  ctx.rect(0, 0, 100, 100);
  ctx.clip();
  ctx.lineCap = 'round';
  ctx.fillStyle = family === 'porto-blue' ? (variant === 3 ? inkBlue : '#e5e9e7') : ground;
  ctx.fillRect(0, 0, 100, 100);
  switch (family) {
    case 'padrao': lattice(ctx, variant, dark, accent); break;
    case 'figura-avulsa':
      figure(ctx, variant);
      corners(ctx, (cx, cy) => petals(ctx, cx, cy, 8, 7, 1.8, 3.5, cobalt));
      break;
    case 'industrial': stamped(ctx, variant, dark, accent); break;
    case 'art-nouveau': frieze(ctx, variant); break;
    case 'blue-white-panel': panel(ctx, variant); break;
    case 'porto-blue': lattice(ctx, variant, variant === 3 ? porcelain : cobalt, paleBlue, true); break;
  }
  // The grout and lighter opposing lip give the glazing depth without a normal map.
  ctx.strokeStyle = '#322d2942'; ctx.lineWidth = 1.25; ctx.strokeRect(.7, .7, 98.6, 98.6);
  ctx.strokeStyle = '#ffffff52'; ctx.lineWidth = .66; ctx.strokeRect(1.7, 1.7, 96.6, 96.6);
  ctx.restore();
}

export function makeCanvas(width, height) {
  const canvas = typeof OffscreenCanvas === 'function'
    ? new OffscreenCanvas(width, height) : document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function atlasTexture(THREE, canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

export function createAzulejoLibrary(THREE, canvasFactory = makeCanvas) {
  const columns = 6;
  const size = 128;
  const stride = 132;
  const side = columns * stride;
  const canvas = canvasFactory(side, side);
  const ctx = canvas.getContext('2d');
  const patterns = PATTERNS.map((pattern, i) => {
    const x = i % columns * stride + 2;
    const y = Math.floor(i / columns) * stride + 2;
    paintPattern(ctx, pattern, x, y, size);
    const uv = [(x + .5) / side, 1 - (y + size - .5) / side, (x + size - .5) / side, 1 - (y + .5) / side];
    return Object.freeze({ ...pattern, uv: Object.freeze(uv) });
  });
  const byId = new Map(patterns.map(pattern => [pattern.id, pattern]));
  const texture = atlasTexture(THREE, canvas);
  return {
    texture,
    patterns: Object.freeze(patterns),
    get: id => byId.get(id),
    pick(style, seed) {
      const first = style === STYLE.PORTO_HISTORIC ? 30 : style === STYLE.AVEIRO_NOUVEAU ? 18
        : style === STYLE.LISBOA_ALFAMA_MOURARIA ? 0 : style === STYLE.LISBOA_BAIRRO_ALTO ? 12 : 6;
      return patterns[first + hash32(seed) % 6];
    },
    dispose: () => texture.dispose(),
  };
}
