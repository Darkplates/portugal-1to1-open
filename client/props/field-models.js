import { localDate } from '../engine/solar.js';
import { fieldCanopies, FIELD_HULL_HEIGHT, TEA_MODEL } from './field-canopies.js';
import { FIELD_MODELS, MAX_WALL_WIDTH, MIN_PITTOSPORUM_HEIGHT } from './field-layout.js';

function strip(mesh, sections, palette, buried) {
  const rings = sections.map(([x, h, width]) => [
    [x, buried, -width], [x, h, -width * 0.62], [x, h * 0.94, width * 0.66], [x, buried, width],
  ]);
  mesh.quad(...rings[0].toReversed(), palette[0]);
  mesh.quad(...rings.at(-1), palette[0]);
  for (let i = 1; i < rings.length; i++) {
    const a = rings[i - 1], b = rings[i];
    for (let side = 0; side < 3; side++) {
      mesh.quad(a[side], a[side + 1], b[side + 1], b[side], palette[side]);
    }
  }
}

function fieldStrip(mesh, far) {
  if (far) {
    strip(mesh, [[-0.5, 1, 0.5], [0.5, 1, 0.5]], [0xd4d4d4, 0xffffff, 0xe2e2e2], -0.22);
    return;
  }
  const profile = [
    [-0.22, -0.5, [0, 0.02, -1]], [0.63, -0.48, [0, 0.53, -0.85]],
    [0.99, 0, [0, 1, 0]], [0.68, 0.47, [0, 0.58, 0.81]], [-0.22, 0.5, [0, 0.02, 1]],
  ];
  const ring = x => profile.map(([y, z, normal]) => ({
    position: [x, y, z], normal: normal.map(component => component / Math.hypot(...normal)),
  }));
  const left = ring(-0.5), right = ring(0.5);
  const ridge = { position: [-0.12, 1, -0.045], normal: [0, 1, 0] };
  for (let i = 1; i < profile.length - 1; i++) {
    mesh.tri(left[0].position, left[i + 1].position, left[i].position, 0xe7e7e7);
    mesh.tri(right[0].position, right[i].position, right[i + 1].position, 0xe7e7e7);
  }
  const face = (a, b, c) => mesh.smoothTriangle(a, b, c, 0xffffff);
  face(left[0], left[1], right[1]);
  face(left[0], right[1], right[0]);
  face(left[1], left[2], ridge);
  face(left[1], ridge, right[1]);
  face(ridge, right[2], right[1]);
  face(left[2], left[3], ridge);
  face(left[3], right[3], ridge);
  face(ridge, right[3], right[2]);
  face(left[3], left[4], right[4]);
  face(left[3], right[4], right[3]);
}

function camellia(mesh, far) {
  if (far) {
    strip(mesh, [[-0.5, 1, 0.5], [0.5, 1, 0.5]], [0x264221, 0x507631, 0x304f25], -0.24);
    return;
  }
  // Smooth shoulders catch the sky above a darker, undercut skirt.
  const profile = [[-0.25, -0.35, -1.78], [0.56, -0.5, -1.42], [0.91, -0.34, -0.55],
    [1, 0, 0], [0.91, 0.34, 0.55], [0.56, 0.5, 1.42], [-0.25, 0.35, 1.78]];
  const ring = x => profile.map(([y, z, angle]) => ({
    position: [x, y, z], normal: [0, Math.cos(angle), Math.sin(angle)],
  }));
  const a = ring(-0.5), b = ring(0.5);
  const tones = [0x223e20, 0x365c26, 0x496f2a, 0x496f2a, 0x365c26, 0x223e20];
  for (const [i, tone] of tones.entries()) {
    mesh.smoothTriangle(a[i], a[i + 1], b[i + 1], tone);
    mesh.smoothTriangle(a[i], b[i + 1], b[i], tone);
    if (i) {
      mesh.tri(a[0].position, a[i + 1].position, a[i].position, 0x284725);
      mesh.tri(b[0].position, b[i].position, b[i + 1].position, 0x284725);
    }
  }
}

function cryptomeria(mesh, far) {
  const green = [0x2d4431, 0x395138, 0x334a32];
  if (!far) mesh.cylinder(0, -0.03, 0, 0.47, 0.062, 0.027, 5, 0x544232);
  const profile = far ? [[0.10, 0.07], [0.25, 0.49], [1, 0]]
    : [[0.09, 0.05], [0.22, 0.49], [0.42, 0.35], [0.53, 0.40], [0.72, 0.23], [0.82, 0.23], [1, 0]];
  mesh.solid(0, 0, profile, far ? 5 : 6, green, 0.2);
}

export function hydrangeaBloom(date) {
  if (!(date instanceof Date) || !Number.isFinite(date.getTime())) return 0;
  const civil = localDate(date, 'Atlantic/Azores');
  const month = Number(civil.slice(5, 7)), day = Number(civil.slice(8, 10));
  if (month === 6) return 0.10 + 0.86 * (day - 1) / 30;
  if (month === 7 || month === 8) return 1;
  return 0;
}

export function hydrangeasInBloom(date) {
  return hydrangeaBloom(date) > 0;
}

function createFieldMaterial(THREE, settings) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 });
  let timestamp, flowering = 0;
  const bloom = { get value() {
    const next = Math.floor(settings?.date?.getTime() / 3_600_000);
    if (!Object.is(next, timestamp)) {
      timestamp = next;
      flowering = hydrangeaBloom(settings?.date);
    }
    return flowering;
  } };
  material.onBeforeCompile = shader => {
    shader.uniforms.uHydrangeaBloom = bloom;
    const varyings = /* glsl */ `
      varying vec3 vFieldPosition;
      varying vec2 vFieldFace;
      varying vec2 vFieldSize;
      varying vec2 vFieldCrown;
      varying vec3 vFieldRay;
      varying vec4 vFieldRow;
      varying vec3 vFieldAxis;
    `;
    shader.vertexShader = varyings + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      vFieldPosition = position;
      vFieldFace = position.xy;
      vFieldSize = vec2(0.6, 1.0);
      vFieldCrown = position.yz;
      vFieldRay = vec3(0.0, 0.0, 1.0);
      vFieldRow = vec4(0.0, 0.0, 1.0, 0.0);
      vFieldAxis = vec3(1.0, 0.0, 0.0);
      #ifdef USE_INSTANCING
        vFieldSize = vec2(length(instanceMatrix[2].xz), instanceMatrix[1].y);
        float span = length(instanceMatrix[0].xz);
        vFieldFace *= vec2(span, instanceMatrix[1].y);
        vFieldPosition = (instanceMatrix * vec4(position, 1.0)).xyz;
        if (vFieldSize.x > ${MAX_WALL_WIDTH.toFixed(2)}) {
          if (position.y > 0.0) {
            transformed.y = ${FIELD_HULL_HEIGHT.toFixed(2)};
            transformed.z = clamp(position.z * 1.7, -0.5, 0.5);
          }
          vec3 size = vec3(span, vFieldSize.y, vFieldSize.x);
          vFieldCrown = transformed.yz * size.yz;
          vec2 axis = instanceMatrix[0].xz / span;
          vec2 anchor = instanceMatrix[3].xz;
          vFieldRow = vec4(dot(anchor, axis), floor(dot(anchor, vec2(-axis.y, axis.x)) * 0.25 + 0.5), span, axis.x);
          vFieldAxis = vec3(axis.x, instanceMatrix[0].y / span, axis.y);
          vec3 localCamera = (inverse(modelMatrix * instanceMatrix) * vec4(cameraPosition, 1.0)).xyz;
          vFieldRay = (transformed - localCamera) * size;
        }
      #endif
    `);
    shader.fragmentShader = varyings + /* glsl */ `
      uniform float uHydrangeaBloom;
      float islandFieldHash(vec3 cell) {
        cell = fract(cell * 0.1031);
        cell += dot(cell, cell.yzx + 33.33);
        return fract((cell.x + cell.y) * cell.z);
      }
    ` + fieldCanopies + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      vec3 fieldNormal = vec3(0.0);
      float fieldSpecular = 0.0;
      vec2 face = vFieldFace * vec2(3.4, 4.65);
      float stoneDetail = 1.0 - smoothstep(0.20, 0.73, length(fwidth(face)));
      vec3 fol = vFieldPosition * vec3(2.4, 3.2, 2.4);
      float canopyDetail = 1.0 - smoothstep(0.25, 0.82, length(fwidth(fol)));
      float footprint = max(fwidth(vFieldFace.x), max(fwidth(vFieldCrown.x), fwidth(vFieldCrown.y)));
      if (vFieldSize.x <= ${MAX_WALL_WIDTH.toFixed(2)}) {
        float warp = islandFieldHash(floor(vFieldPosition * 1.6)) - 0.5;
        face += vec2(warp * 0.42, warp * 0.31);
        face.x += 0.46 * mod(floor(face.y), 2.0);
        vec2 seam = min(fract(face), 1.0 - fract(face));
        float rim = smoothstep(0.025, 0.125, min(seam.x, seam.y));
        float rock = islandFieldHash(vec3(floor(face), floor(vFieldPosition.z * 0.7)));
        diffuseColor.rgb *= vec3(0.068, 0.067, 0.064)
          * mix(1.0, mix(0.45, 0.81 + rock * 0.48, rim), stoneDetail);
      } else {
        bool hydrangea = vFieldSize.y < ${MIN_PITTOSPORUM_HEIGHT.toFixed(2)};
        float shrubDetail = 1.0 - smoothstep(0.43, 0.93, footprint);
        vec3 start = vec3(vFieldRow.x + vFieldFace.x, vFieldCrown);
        float distanceToEye = length(vFieldRay);
        vec3 ray = vFieldRay / max(distanceToEye, 0.001);
        float nearDetail = 1.0 - smoothstep(52.0, 72.0, distanceToEye);
        vec3 midGreen = vec3(0.10, 0.19, 0.059);
        vec3 green = hydrangea ? mix(midGreen, vec3(0.103, 0.225, 0.056), nearDetail) : vec3(0.041, 0.086, 0.026);
        vec3 distant = green * 0.88;
        if (hydrangea) distant = mix(midGreen * 0.88, vec3(0.24, 0.33, 0.53), uHydrangeaBloom * 0.11);
        FieldHit hit = FieldHit(vec3(0.0), fieldMiss, 0.0, 0.0);
        if (shrubDetail > 0.0) {
          float spacing = hydrangea ? 1.75 : 2.15;
          float first = floor(start.x / spacing);
          for (int neighbor = -1; neighbor <= 1; neighbor++) {
            fieldShrub(hit, start, ray, first + float(neighbor), hydrangea, nearDetail);
          }
        }
        if (hit.depth >= fieldMiss) {
          // Close the subpixel cracks progressively before the canopy
          // resolves to one distant strip, matching the coarse proxy.
          float y = vFieldCrown.x / vFieldSize.y;
          if (shrubDetail > 0.5 || y < 0.02 || y > (hydrangea ? 1.09 : 0.94)) discard;
          diffuseColor.rgb = distant;
        } else {
          vec3 point = start + ray * hit.depth;
          vec3 rowNormal = hit.normal;
          float top = max(0.0, rowNormal.y);
          float broadShade = mix(0.65, 1.0, smoothstep(0.0, 0.74, point.y / vFieldSize.y));
          float scale = hit.head > 0.5 ? 43.0 : 13.0;
          float grain = mix(0.5, islandFieldHash(floor(point * scale)),
            1.0 - smoothstep(0.25, 0.92, footprint * scale));
          float leafShade = mix(0.76, 1.10, grain);
          vec3 leaf = green * broadShade * (0.87 + 0.24 * top) * mix(0.77, 1.25, hit.tint)
            * mix(1.0, leafShade, canopyDetail * (0.37 + 0.63 * nearDetail));
          vec3 canopy = leaf;
          if (hydrangea) {
            vec3 farColor = farHydrangea(leaf, point, rowNormal, hit.tint, footprint);
            float roundness = 0.96 + 0.04 * max(0.0, dot(rowNormal, -ray));
            vec3 headColor = fieldFlowerColor(hit.tint) * roundness * (0.76 + 0.18 * top + 0.21 * grain);
            if (hit.head > 0.5 && footprint < 0.04) {
              // Four overlapping sepals per floret, in a staggered chart.
              vec2 uv = vec2(point.x, point.y + point.z * 0.72) * 32.0;
              uv.x += 0.5 * mod(floor(uv.y), 2.0);
              vec2 petal = abs(fract(uv) - 0.5);
              float relief = length(petal - vec2(0.21));
              float fade = 1.0 - smoothstep(0.006, 0.04, footprint);
              headColor *= mix(1.0, 1.18 - 0.5 * smoothstep(0.09, 0.33, relief), fade);
              rowNormal = normalize(rowNormal + vec3(fract(uv) - 0.5, 0.0) * (0.65 * fade));
            }
            canopy = mix(farColor, mix(leaf, headColor, hit.head), nearDetail);
          }
          diffuseColor.rgb = mix(distant, canopy, shrubDetail);
          // The row frame is sheared by the terrain grade. Apply the
          // inverse transpose before giving the normal to the PBR material.
          vec2 xz = vFieldAxis.xz * (rowNormal.x - vFieldAxis.y * rowNormal.y)
            + vec2(-vFieldAxis.z, vFieldAxis.x) * rowNormal.z;
          fieldNormal = normalize(mat3(viewMatrix) * vec3(xz.x, rowNormal.y, xz.y)) * shrubDetail;
          fieldSpecular = (hydrangea ? mix(0.20, 0.03, hit.head) : 0.37) * shrubDetail;
        }
      }
    `).replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      if (dot(fieldNormal, fieldNormal) > 0.0001) {
        normal = normalize(mix(normal, normalize(fieldNormal), length(fieldNormal)));
        roughnessFactor = max(0.18, roughnessFactor - fieldSpecular);
      }
    `);
  };
  material.customProgramCacheKey = () => 'island-field-canopies';
  return material;
}

export function registerIslandFieldModels(THREE, settings, register, defaultMaterial) {
  register(TEA_MODEL, camellia, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.43 }));
  register(FIELD_MODELS.STRIP, fieldStrip, createFieldMaterial(THREE, settings));
  register(FIELD_MODELS.WIND_BREAK, cryptomeria, defaultMaterial);
}
