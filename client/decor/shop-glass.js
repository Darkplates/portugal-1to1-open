import { interiorShader } from './interior.js';
import { hash32 } from '../../shared/hash.js';

export function roomType({shop,display}) {
  if (shop==='pharmacy') return 1;
  if (shop==='pastry') return 2;
  if (shop==='grocery') return 3;
  if (display==='books') return 4;
  if (shop==='shop' && !display) return 5;
  if (['cafe','restaurant','tasca'].includes(shop)) return 6;
  return 0;
}

// Prefer the layout whose closest use is furthest away, with stable ties.
export function roomVariants(fronts) {
  const result=new Map(), groups=new Map();
  for (const front of [...fronts].sort((a,b)=>a.pointId-b.pointId)) {
    const type=roomType(front);
    if (!type) continue;
    const group=groups.get(type) ?? [];
    const a=front.anchor;
    const nearest=[576,576,576];
    for (const [b,v] of group) nearest[v]=Math.min(nearest[v],(a.x-b.x)**2+(a.y-b.y)**2);
    let variant=hash32(front.pointId,35310)%3;
    for (let i=0;i<3;i++) if (nearest[i]>nearest[variant]) variant=i;
    result.set(front.pointId,variant);
    group.push([a,variant]);
    groups.set(type,group);
  }
  return result;
}

// Only the three shop panes in the lamp batch carry a glass tag.
// Decode before Three uses vColor for either diffuse or emissive light.
export function patchLamp(material, night) {
  material.onBeforeCompile = shader => {
    shader.uniforms ??= {};
    shader.uniforms.uDecorNight = night;
    const varyings='varying vec3 vDecorPane;\nvarying vec4 vDecorRay;\n';
    shader.vertexShader = varyings + (shader.vertexShader ?? '').replace(
      '#include <color_vertex>', `
      #include <color_vertex>
      vDecorPane = vec3(uv, 0.0);
      vDecorRay = vec4(0.0);
      #ifdef USE_INSTANCING_COLOR
        float layoutId = floor(vColor.b * 0.5);
        vColor.b -= 2.0 * layoutId;
        if (layoutId > 2.5) {
          vDecorRay.w = -1.0;
        } else if (vColor.r > 1.5) {
          vDecorPane.z = floor(vColor.r * 0.5);
          vColor.r -= 2.0 * vDecorPane.z;
          float room = floor(vColor.g * 0.5);
          vColor.g -= 2.0 * room;
          if (room > 0.5 && normal.z > 0.9) {
            mat4 pane = modelViewMatrix * instanceMatrix;
            vec3 ray = (pane * vec4(position,1.0)).xyz;
            vDecorRay = vec4(dot(ray,normalize(pane[0].xyz)),dot(ray,normalize(pane[1].xyz)),
              -dot(ray,normalize(pane[2].xyz)),room + 8.0*layoutId);
          }
        }
      #endif
    `);
    shader.fragmentShader = varyings + 'uniform float uDecorNight;\n' + interiorShader + shader.fragmentShader
      .replace('#include <color_fragment>', `
        #include <color_fragment>
        float paneDay = step(0.5, vDecorPane.z) * (1.0 - smoothstep(0.08, 0.86, uDecorNight));
        vec2 paneUV = vDecorPane.xy;
        // A shaded upper recess and a cool lower bounce behind the stock.
        vec3 recess = mix(vec3(0.028,0.051,0.061), vec3(0.008,0.014,0.019), paneUV.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, recess, paneDay);
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.29, paneDay);
      `)
      .replace('#include <emissivemap_fragment>', `
        #include <emissivemap_fragment>
        #if defined( USE_COLOR ) || defined( USE_COLOR_ALPHA )
          totalEmissiveRadiance *= vColor.rgb;
        #endif
        if (vDecorRay.w < -0.5) {
          vec2 offset = paneUV - vec2(0.52,0.72);
          float spill = 0.22 + 0.78*max(0.0,1.0-dot(offset,offset)*3.1);
          totalEmissiveRadiance = vec3(0.057,0.039,0.022) * spill * uDecorNight;
        } else if (vDecorPane.z > 0.5) {
          vec3 viewDir = normalize(vViewPosition);
          float grazing = pow(1.0 - clamp(dot(normal, viewDir), 0.0, 1.0), 3.0);
          vec3 reflected = reflect(-viewDir, normal);
          float sky = smoothstep(-0.15, 0.35, reflected.y + (paneUV.y - 0.5) * 0.38);
          float streak = 1.0 - smoothstep(0.025, 0.12,
            abs(paneUV.x - 0.24 - 0.24 * paneUV.y + reflected.x * 0.22));
          vec3 sheen = vec3(0.56,0.76,0.91) * (0.008 + 0.044*sky + 0.075*grazing + 0.024*streak);
          // A little spill through the recessed door, with the brightest
          // part of the window under the concealed upper strip light.
          if (vDecorPane.z > 1.5) totalEmissiveRadiance = vec3(0.052,0.044,0.032) * uDecorNight;
          else totalEmissiveRadiance *= 0.62 + 0.38 * smoothstep(0.12,0.96,paneUV.y);
          totalEmissiveRadiance = mix(totalEmissiveRadiance, sheen, paneDay);
          float range = length(vDecorRay.xyz);
          if (vDecorRay.w > 0.5 && range < 40.0 && vDecorRay.z > 0.0) {
            float blend = (1.0-smoothstep(28.0,40.0,range))*(1.0-grazing);
            vec2 shift = clamp(vDecorRay.xy / max(vDecorRay.z,0.12),vec2(-1.5),vec2(1.5));
            vec3 room = decorRoom(paneUV,shift,vDecorRay.w,uDecorNight);
            totalEmissiveRadiance = mix(totalEmissiveRadiance,room + sheen*(0.24+0.65*paneDay),blend);
            diffuseColor.rgb *= 1.0-0.85*blend;
          }
        }
      `);
  };
  material.customProgramCacheKey = () => 'decor-lamp-v5';
}
