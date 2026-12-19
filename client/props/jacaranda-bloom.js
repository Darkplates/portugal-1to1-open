import { localDate } from '../engine/solar.js';

function smooth(start, end, value) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}

export function jacarandaBloom(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return 0;
  const civil = localDate(date, 'Europe/Lisbon');
  const month = Number(civil.slice(5, 7)), day = Number(civil.slice(8, 10));
  if (month < 5 || month > 7) return 0;
  const fromMay = day + (month === 5 ? 0 : month === 6 ? 31 : 61);
  return smooth(14, 33, fromMay) * (1 - smooth(39, 67, fromMay));
}

export function jacarandaCrownPatch(base, settings, season) {
  let minute, flowering;
  const bloom = { get value() {
    const next = Math.floor(settings?.date?.getTime() / 60000);
    if (Number.isFinite(next)) {
      if (next !== minute) {
        minute = next;
        flowering = jacarandaBloom(settings.date);
      }
      return flowering;
    }
    const fromMay = (season?.value ?? 0) * 365 - 119;
    return smooth(14, 33, fromMay) * (1 - smooth(39, 67, fromMay));
  } };
  return (shader, colour) => {
    base(shader, colour);
    if (!colour) return;
    shader.uniforms.uJacarandaBloom = bloom;
    shader.vertexShader = 'uniform float uJacarandaBloom;\n' +
      shader.vertexShader.replace('#include <project_vertex>', `
        #include <project_vertex>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          // Start from the green mesh colour. This also takes precedence
          // when the legacy Events material has acted on <color_vertex>.
          float cluster = fract(dot(aTreeSeasonPart.xyz, vec3(0.61, 0.27, 0.43)));
          vec3 lilac = mix(vec3(0.31, 0.27, 0.52), vec3(0.49, 0.435, 0.68), cluster);
          float petals = smoothstep(0.08 + 0.26 * cluster, 0.86, uJacarandaBloom);
          petals *= step(0.001, aCrownLight) * (0.66 + 0.24 * cluster);
          vColor.rgb = mix(color.rgb, lilac, petals);
          #ifdef USE_INSTANCING_COLOR
            vColor.rgb *= instanceColor;
          #endif
        #endif
      `);
  };
}
