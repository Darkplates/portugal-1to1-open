import { ZONE } from '../../shared/enums.js';
import { SEASON_WINDOWS } from '../landscape/biomes.js';

// Offsets for leaf-out, in years. Zero identifies an evergreen model.
export const TREE_LEAF_OUT = Object.freeze({
  broadleaf: 0.010, conifer: 0, 'stone-pine': 0, 'maritime-pine': 0,
  eucalyptus: 0, 'cork-oak': 0, 'holm-oak': 0, olive: 0, palm: 0,
  plane: 0.006, celtis: 0.014, linden: 0.008, jacaranda: 0.028, orange: 0, 'orange-laden': 0, lemon: 0,
  fig: 0.009, ramada: 0.012, cypress: 0, chestnut: 0.018, oak: 0.014,
  poplar: 0.005, laurel: 0,
});

const clamp = x => Math.max(0, Math.min(1, x));
function smooth(a, b, x) {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

const [bud, full, fall, bare] = SEASON_WINDOWS.leaves;
const [colour, peak, hold, fade] = SEASON_WINDOWS.autumn;

export function treeSeason(season, { leafOut = 0.010, e = 0, n = 0, h = 0, variation = 0.5,
  zone = ZONE.MAINLAND } = {}) {
  if (!leafOut || zone !== ZONE.MAINLAND) return { leaves: 1, autumn: 0 };
  const t = Number.isFinite(season) ? season - Math.floor(season) : 0.5;
  const upland = clamp((h - 150) / 850);
  const northeast = smooth(-30000, 105000, e) * smooth(80000, 225000, n);
  const early = upland * 0.020 + northeast * 0.009;
  const jitter = (variation - 0.5) * 0.018;
  const spring = t - Math.min(0.070, leafOut + upland * 0.049 + northeast * 0.018 + jitter);
  const late = t + early - jitter;
  return {
    leaves: smooth(bud, full, spring) * (1 - smooth(fall, bare, late)),
    autumn: smooth(colour, peak, late) * (1 - smooth(hold, fade, late)),
  };
}

export function treeSeasonUniforms({ player, origin } = {}) {
  return {
    uTreeMainland: { get value() { return Number((player?.zone ?? ZONE.MAINLAND) === ZONE.MAINLAND); } },
    uTreeOrigin: { value: { get x() { return origin?.e ?? 0; }, get y() { return origin?.n ?? 0; } } },
  };
}

export const TREE_SEASON_GLSL = /* glsl */ `
uniform float uTreeMainland;
uniform vec2 uTreeOrigin;

#ifdef USE_INSTANCING
  #define TREE_INSTANCE_ROOT instanceMatrix[3].xyz
#else
  #define TREE_INSTANCE_ROOT vec3(0.0)
#endif

vec3 treeSeasonSite(mat4 treeModel, vec3 root) {
  vec3 p = treeModel[3].xyz + mat3(treeModel) * root;
  return vec3(p.x + uTreeOrigin.x, p.y, uTreeOrigin.y - p.z);
}

vec2 treeSeasonState(float t, float leafOut, vec3 site, float variation) {
  float upland = clamp((site.y - 150.0) / 850.0, 0.0, 1.0);
  float northeast = smoothstep(-30000.0, 105000.0, site.x) * smoothstep(80000.0, 225000.0, site.z);
  float jitter = (variation - 0.5) * 0.018;
  float spring = t - min(0.070, leafOut + upland * 0.049 + northeast * 0.018 + jitter);
  float late = t + upland * 0.020 + northeast * 0.009 - jitter;
  return vec2(
    smoothstep(${bud}, ${full}, spring) * (1.0 - smoothstep(${fall.toFixed(2)}, ${bare}, late)),
    smoothstep(${colour.toFixed(2)}, ${peak}, late) * (1.0 - smoothstep(${hold}, ${fade}, late))
  );
}
`;
