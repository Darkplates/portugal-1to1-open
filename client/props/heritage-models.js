import { mulberry32 } from '../../shared/hash.js';

const GRANITE = [0x918b7e, 0x726b60, 0xa39b8b];
const LIMESTONE = [0xc6b493, 0xa18d71, 0xd5c4a4];
const WHITEWASH = [0xe5ddd0, 0xada08a, 0xf0e8d8];
const CLAY = 0x9c533c;
const BRONZE = 0x535348;
const WATER = 0x526d69;

function cruzeiro(mesh, far, [stone, shade, trim], thirdStep) {
  mesh.box(0, -.18, 0, 2.14, .40, 2.14, shade);
  mesh.box(0, .22, 0, 1.67, .22, 1.67, stone);
  const plinth = thirdStep ? .66 : .44;
  if (thirdStep) mesh.box(0, .44, 0, 1.20, .22, 1.20, stone);
  mesh.box(0, plinth, 0, .81, .38, .81, stone);
  const base = plinth + .38;
  if (!far) mesh.box(0, base - .07, 0, .94, .08, .94, trim);
  mesh.cylinder(0, base, 0, 2.48, .24, .165, far ? 5 : 10, stone);
  const top = base + 2.48;
  mesh.solid(0, 0, [[top, .16], [top + .10, .24], [top + .24, .29]],
    far ? 4 : 8, [stone, shade], Math.PI / 4);
  mesh.box(0, top + .24, 0, .61, .13, .52, trim);
  mesh.box(0, top + .37, 0, .24, 1.30, .24, stone);
  for (const x of [-.40, .40]) mesh.box(x, top + 1.09, 0, .56, .22, .24, stone);
  if (!far) {
    mesh.box(0, top + 1.61, 0, .28, .09, .27, trim);
    for (const x of [-.67, .67]) mesh.box(x, top + 1.07, 0, .08, .26, .27, trim);
    mesh.box(0, plinth + .08, -.409, .45, .19, .022, shade);
  }
}

function alminha(mesh, far, [stone, shade, trim]) {
  mesh.box(0, -.15, 0, .88, .32, .62, shade);
  mesh.box(0, .17, .01, .66, .64, .48, stone);
  mesh.box(0, .78, .12, .68, .68, .30, stone);
  for (const x of [-.28, .28]) mesh.box(x, .80, -.08, .14, .65, .25, trim);
  mesh.box(0, .76, -.1, .77, .09, .36, trim);
  mesh.box(0, 1.38, -.08, .73, .10, .27, trim);

  const front = -.37, back = .33, peak = 1.75, eave = 1.47;
  const a = [-.45, eave, front], b = [0, peak, front], c = [.45, eave, front];
  const d = [-.45, eave, back], e = [0, peak, back], f = [.45, eave, back];
  mesh.tri(a, b, c, stone);
  mesh.tri(d, f, e, stone);
  mesh.quad(a, d, e, b, CLAY);
  mesh.quad(b, e, f, c, CLAY);
  if (!far) mesh.beam([0, peak, front], [0, peak, back], .031, .031, 5, CLAY);

  const z = -.044;
  mesh.quad([-.211, .85, z], [-.211, 1.365, z], [.211, 1.365, z], [.211, .85, z], 0x403b47);
  const flames = far ? 5 : 9;
  for (let i = 0; i < flames; i++) {
    const x = -.19 + i * .38 / (flames - 1);
    const tip = .99 + (i % 3) * .045;
    mesh.tri([x - .02, .86, z - .002], [x + .016, tip, z - .002],
      [x + .02, .86, z - .002], i % 2 ? 0xb34536 : 0xcf832e);
  }
  for (const x of [-.115, 0, .115]) {
    const head = x === 0 ? 1.20 : 1.15;
    const skin = 0xe6bb83, panel = z - .006;
    mesh.tri([x - .048, .97, panel], [x, head - .038, panel], [x + .048, .97, panel], skin);
    mesh.quad([x - .024, head - .027, panel], [x - .024, head + .027, panel],
      [x + .024, head + .027, panel], [x + .024, head - .027, panel], skin);
    if (!far) for (const side of [-1, 1]) {
      mesh.beam([x + side * .023, head - .078, panel], [x + side * .060, head + .006, panel],
        .010, .008, 3, skin);
    }
  }
}

// The backplate is at z=0. The whole trough projects into the square in -Z.
function wallFountain(mesh, far, [stone, shade, trim]) {
  mesh.box(0, -.20, -.48, 3.04, .35, 1.08, shade);
  mesh.box(0, .15, -.08, 2.74, 1.82, .28, stone);
  mesh.box(0, .25, -.945, 3.00, .40, .15, stone);
  for (const x of [-1.425, 1.425]) mesh.box(x, .25, -.51, .15, .40, 1.02, stone);
  const z = -.226;
  mesh.quad([-1.35, .50, -.866], [-1.35, .50, z], [1.35, .50, z], [1.35, .50, -.866], WATER);
  mesh.box(0, 1.89, -.09, 2.96, .14, .34, trim);
  mesh.tri([-1.37, 2.03, z], [0, 2.62, z], [1.37, 2.03, z], stone);
  mesh.tri([-1.37, 2.03, .06], [1.37, 2.03, .06], [0, 2.62, .06], stone);
  mesh.quad([-1.37, 2.03, z], [-1.37, 2.03, .06], [0, 2.62, .06], [0, 2.62, z], trim);
  mesh.quad([0, 2.62, z], [0, 2.62, .06], [1.37, 2.03, .06], [1.37, 2.03, z], trim);
  for (const x of [-.65, .65]) {
    mesh.beam([x, 1.02, -.22], [x, .99, -.46], .039, .030, far ? 3 : 7, BRONZE, true);
    if (!far) {
      mesh.box(x, .87, -.22, .28, .28, .045, shade);
      mesh.beam([x, .979, -.458], [x, .501, -.48], .014, .009, 4, WATER);
    }
  }
  if (!far) for (const x of [-1.23, 1.23]) mesh.box(x, .65, -.19, .19, 1.25, .16, trim);
}

function nest(mesh, far) {
  const wood = [0x534232, 0x73604b, 0x8e765a, 0x61503f];
  const sides = far ? 8 : 13;
  mesh.solid(0, 0, [[-.13, 0], [-.095, .25], [.07, .59, .54], [.22, .715, .67],
    [.23, .53, .49], [.09, .29], [.09, 0]], sides, wood);
  const random = mulberry32(0x74776967);
  for (let i = 0; i < (far ? 5 : 18); i++) {
    const angle = random() * Math.PI * 2;
    const start = .60 + random() * .15;
    const offset = .50 + random() * .46;
    const a = [Math.cos(angle) * start, .09 + random() * .16, Math.sin(angle) * start];
    const b = [Math.cos(angle + offset) * .73, .15 + random() * .11, Math.sin(angle + offset) * .71];
    mesh.beam(a, b, .021, .010, 3, wood[i % wood.length]);
  }
}

// Feet meet the hollow of the nest; the silhouette retains a bent neck at far LOD.
function stork(mesh, far) {
  const white = 0xf2eee3, black = 0x28272a, red = 0xab3d30;
  const sides = far ? 4 : 7;
  mesh.crown(0, .59, .08, .154, .30, .28, sides, [white]);
  for (const x of [-.103, .103]) {
    mesh.crown(x, .551, .178, .072, .124, .205, sides, [black]);
    mesh.beam([x * .60, .12, -.014], [x * .67, .52, .03], .015, .020, 3, red);
    if (!far) mesh.beam([x * .60, .12, -.014], [x * .70, .12, -.093], .012, .007, 3, red);
  }
  const neck = [[0, .63, -.073], [0, .80, -.155], [0, 1.03, -.128], [0, 1.13, -.19]];
  mesh.beam(neck[0], neck[1], .092, .066, sides, white);
  mesh.beam(neck[1], neck[2], .064, .043, sides, white);
  mesh.beam(neck[2], neck[3], .048, .060, sides, white);
  mesh.crown(0, 1.13, -.211, .065, .13, .101, sides, [white]);
  mesh.beam([0, 1.119, -.287], [0, 1.08, -.482], .034, .003, sides, red);
  if (!far) for (const side of [-1, 1]) {
    mesh.crown(side * .056, 1.152, -.258, .011, .022, .017, 4, [black]);
  }
}

export const HERITAGE_MODELS = {
  cross: (mesh, far) => cruzeiro(mesh, far, GRANITE, true),
  'cross-limestone': (mesh, far) => cruzeiro(mesh, far, LIMESTONE, false),
  'cross-whitewash': (mesh, far) => cruzeiro(mesh, far, WHITEWASH, false),
  alminha: (mesh, far) => alminha(mesh, far, GRANITE),
  'alminha-whitewash': (mesh, far) => alminha(mesh, far, WHITEWASH),
  'fountain-wall': (mesh, far) => wallFountain(mesh, far, GRANITE),
  'fountain-wall-limestone': (mesh, far) => wallFountain(mesh, far, LIMESTONE),
  'stork-nest': nest,
  stork,
};

// Each bird shares this material and the normal prop shader program. Three
// checks material.visible for colour and shadow submission, including static
// batches whose geometries are swapped by the engine's prop LOD controller.
export function storkMaterial(material, settings, season) {
  const calendar = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', month: 'numeric' });
  let minute = NaN, breeding = true, enabled = true;
  Object.defineProperty(material, 'visible', {
    enumerable: true,
    get() {
      if (!enabled) return false;
      const time = settings?.date?.getTime();
      if (!Number.isFinite(time)) return !season || season.value >= 31 / 365 && season.value < 243 / 365;
      const next = Math.floor(time / 60_000);
      if (next !== minute) {
        minute = next;
        const month = Number(calendar.format(time));
        breeding = month >= 2 && month <= 8;
      }
      return breeding;
    },
    set(value) { enabled = value; },
  });
  return material;
}
