import { BRIDGE_NIGHT_REVIEW_IDS } from './bridge-light-plans.js';

// Local projectors use the existing bridge meshes and share their depth pass.
// Porto and Guadiana references show the arches, pylons and stays lit
// independently of the deck traffic lights.
const washes = {
  'ponte-do-infante': {
    concrete: { span: [0, 141, 147], height: [41, 46, 69.8, 72.6],
      arch: [69.7, 25, 140, 6.6], radiance: [1.32, .91, .55] },
  },
  'ponte-maria-pia': {
    iron: { span: [0, 79, 83], height: [15, 20, 56.9, 59.4],
      arch: [56.8, 37.5, 80, 9.5], radiance: [3.15, 1.94, .94] },
  },
  'ponte-internacional-do-guadiana': {
    concrete: { span: [162, 2.45, 7.2], height: [1, 7, 92, 102],
      radiance: [1.13, 1.17, 1.29] },
    cable: { span: [0, 286, 302], height: [24.35, 29, 99, 101],
      radiance: [1.4, 1.48, 1.62] },
  },
};

function washFor(id, name) {
  return washes[id]?.[name?.split('.').at(-1)];
}

function smooth(lo, hi, value) {
  const t = Math.min(1, Math.max(0, (value-lo)/(hi-lo)));
  return t*t*(3-2*t);
}

/** CPU reference for the same local wash used by the material's emissive term. */
export function bridgeWashAt(id, name, [x, y], night) {
  const wash = washFor(id,name);
  if (!wash || !(night > 0)) return null;
  const [centre, inner, outer] = wash.span, [low, start, end, high] = wash.height;
  let amount = (1-smooth(inner,outer,Math.abs(Math.abs(x)-centre))) *
    smooth(low,start,y) * (1-smooth(end,high,y)) * Math.min(1,night);
  if (wash.arch) {
    const [tip,rise,half,width] = wash.arch;
    amount *= 1-smooth(width*.54,width,Math.abs(y-tip+rise*(x/half)**2));
  }
  return amount > 0 ? wash.radiance.map(channel=>channel*amount) : null;
}

const installed = new WeakSet();

export function lightBridgeSurfaces(root, id, night) {
  if (!BRIDGE_NIGHT_REVIEW_IDS.includes(id)) return;
  root.traverse?.(mesh=>{
    const { material } = mesh;
    if (!material?.name?.startsWith('landmark.') || installed.has(material)) return;
    installed.add(material);
    // The automatic monument footing term does not represent a bridge light.
    material.emissiveIntensity = 0;
    const wash = washFor(id,material?.name);
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey?.();
    material.customProgramCacheKey = () => previousKey + (wash ? '|bridge-wash:' + Boolean(wash.arch) : '|bridge-unlit');
    material.onBeforeCompile = shader=>{
      previous?.call(material,shader);
      if (!wash) return;
      shader.uniforms.uBridgeWashNight = night;
      shader.uniforms.uBridgeWashSpan = { value:wash.span };
      shader.uniforms.uBridgeWashHeight = { value:wash.height };
      shader.uniforms.uBridgeWashRadiance = { value:wash.radiance };
      if (wash.arch) shader.uniforms.uBridgeWashArch = { value:wash.arch };
      shader.vertexShader = 'varying vec2 vBridgeWashPoint;\n' +
        shader.vertexShader.replace('#include <project_vertex>', `
          #include <project_vertex>
          vec4 bridgeWashPoint = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            bridgeWashPoint = instanceMatrix * bridgeWashPoint;
          #endif
          vBridgeWashPoint = bridgeWashPoint.xy;
        `);
      shader.fragmentShader = `varying vec2 vBridgeWashPoint;
        uniform float uBridgeWashNight;
        uniform vec3 uBridgeWashSpan, uBridgeWashRadiance;
        uniform vec4 uBridgeWashHeight;
        ${wash.arch ? 'uniform vec4 uBridgeWashArch;' : ''}
      ` + shader.fragmentShader.replace('#include <lights_fragment_begin>', `
        #include <lights_fragment_begin>
        if (uBridgeWashNight > 0.0) {
          float station = abs(abs(vBridgeWashPoint.x) - uBridgeWashSpan.x);
          float height = vBridgeWashPoint.y;
          float bridgeWash = (1.0 - smoothstep(uBridgeWashSpan.y, uBridgeWashSpan.z, station))
            * smoothstep(uBridgeWashHeight.x, uBridgeWashHeight.y, height)
            * (1.0 - smoothstep(uBridgeWashHeight.z, uBridgeWashHeight.w, height));
          ${wash.arch ? `
            float archStation = vBridgeWashPoint.x / uBridgeWashArch.z;
            float archHeight = uBridgeWashArch.x - uBridgeWashArch.y * archStation * archStation;
            bridgeWash *= 1.0 - smoothstep(uBridgeWashArch.w * 0.54, uBridgeWashArch.w,
              abs(height - archHeight));` : ''}
          totalEmissiveRadiance += diffuseColor.rgb * uBridgeWashRadiance
            * bridgeWash * clamp(uBridgeWashNight, 0.0, 1.0);
        }
      `);
    };
    material.needsUpdate = true;
  });
}

