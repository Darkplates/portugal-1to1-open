import { makeMaterials } from '../materials.js';
import { acquireLandmarkTexture, mipmappedLandmarkTexture, stoneMipmaps } from '../stone-texture.js';
import { polychromeTiles } from './wave7-materials.js';
import { applyCoursedStone, coursedStoneFor } from './coursed-stone.js';

const TINTS = {
  turquoise: ['iron', 0x228893],
  rosePlaster: ['white', 0xe9b7a4],
  straw: ['white', 0xe7ce99],
  pink: ['white', 0xd6958c],
  navy: ['iron', 0x25445d],
  blue: ['glass', 0x476c9c],
  green: ['white', 0x3f7850],
  wood: ['lioz', 0xa07851],
  brick: ['tile', 0xa74635],
  ceramic: ['white', 0xe9e9de],
  powderBlue: ['white', 0x7caabd],
  blueSteel: ['iron', 0x345f79],
  oxidized: ['concrete', 0xac503a],
  silver: ['iron', 0xb6bac0],
  slateBlue: ['glass', 0x29455c],
  ochre: ['white', 0xddb075],
  sage: ['iron', 0x50705b],
};

// Use the original batches for the lime-render and dressed-stone treatments.
const facadeGrain = {
  infinity:['white','plaster'],
  'teatro-da-trindade':['pink','plaster'],
  'armazens-do-chiado':['straw','plaster'],
  'mesquita-central-de-lisboa':['ochre','lioz'],
  'palacio-das-necessidades': ['rosePlaster','plaster'],
  'mosteiro-de-odivelas': ['white','plaster'],
  'museu-nacional-de-historia-natural-e-da-ciencia': ['straw','plaster'],
  'palacio-do-grilo': ['straw','plaster'],
  'gare-maritima-da-rocha-do-conde-de-obidos': ['white','plaster'],
  'planetario-de-marinha': ['white','plaster'],
  'atrium-saldanha': ['white','lioz'],
};

const retainedTextures = new WeakMap();

/** Keep the regional maps warm between mounts while the Lisboa plugin is active. */
export function retainRegionalTextures(THREE) {
  const leases = new Map();
  retainedTextures.set(THREE, leases);
  return () => {
    retainedTextures.delete(THREE);
    for (const lease of leases.values()) lease.release();
    leases.clear();
  };
}

function ceramicTexture(THREE) {
  const size = 64;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas') :
    typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null;
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#bdbdb7';
  ctx.fillRect(0, 0, size, size);
  for (let j = 0; j < 8; j++) for (let i = -1; i < 8; i++) {
    const x = 4 + i * 8 + (j % 2) * 4, y = 4 + j * 8;
    for (const [tint, points] of [
      ['#f7f6f0', [[0, -4], [-4, 0], [0, 1]]],
      ['#dbddd5', [[0, -4], [4, 0], [0, 1]]],
      ['#b5b8b2', [[-4, 0], [0, 4], [4, 0], [0, 1]]],
    ]) {
      ctx.beginPath();
      ctx.fillStyle = tint;
      points.forEach(([px, py], index) => ctx[index ? 'lineTo' : 'moveTo'](x + px, y + py));
      ctx.closePath();
      ctx.fill();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'landmark.raised-ceramic';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

function attachRegionalTexture(THREE, material, key, size, paint) {
  const acquire = () => acquireLandmarkTexture(THREE, 'lisboa.' + key, size, 4, () => paint(THREE));
  const lease = acquire();
  material.map = lease?.texture ?? null;
  if (!lease) return;

  const retained = retainedTextures.get(THREE);
  if (retained && !retained.has(key)) retained.set(key, acquire());
  const dispose = material.dispose.bind(material);
  material.dispose = () => {
    lease.release();
    dispose();
  };
}

export function regionalMaterials(THREE, palette, uNight, id) {
  return Object.fromEntries(palette.map(key => {
    const [base, color] = TINTS[key] ?? [key === 'polychrome' ? 'white' : key];
    const material = makeMaterials(THREE, [base], uNight, { roof: color ? false : undefined, sharedMaps: true })[base];
    if (color) {
      material.name = 'landmark.' + key;
      material.color = new THREE.Color(color);
      material.emissive = new THREE.Color(color).lerp(new THREE.Color(0xffcf9a), 0.30);
    }
    if (id === 'palacio-de-mafra' && key === 'lioz') material.color = new THREE.Color(0xf4dca6);
    if (facadeGrain[id]?.[0] === key) {
      const kind=facadeGrain[id][1], name='facade-grain-'+kind;
      attachRegionalTexture(THREE,material,name,128,renderer=>
        mipmappedLandmarkTexture(renderer,'lisboa.'+name,stoneMipmaps(kind),4));
    }
    if (id === 'pavilhao-de-portugal' && key === 'azulejo') material.color = new THREE.Color(0x84a58a);
    if (key === 'ceramic') attachRegionalTexture(THREE, material, key, 64, ceramicTexture);
    if (key==='white' && ['convento-da-arrabida','convento-velho-da-arrabida',
      'museu-nacional-dos-coches','pavilhao-do-conhecimento','casino-estoril'].includes(id)) {
      attachRegionalTexture(THREE,material,'white-mineral-grain',128,renderer=>
        mipmappedLandmarkTexture(renderer,'lisboa.white-mineral-grain',stoneMipmaps('plaster'),4));
    }
    if (key==='white' && id==='fundacao-champalimaud') {
      material.color = new THREE.Color(0xf7eee1);
      attachRegionalTexture(THREE,material,'champalimaud-lioz',128,renderer=>
        mipmappedLandmarkTexture(renderer,'lisboa.champalimaud-lioz',stoneMipmaps('lioz'),8));
    }
    if (key === 'polychrome') {
      material.name = 'landmark.polychrome';
      attachRegionalTexture(THREE, material, key, 128, polychromeTiles);
      if (!material.map) material.color = new THREE.Color(0xb28964);
    }
    const masonry = coursedStoneFor(id, key);
    if (masonry) applyCoursedStone(THREE, material, masonry);
    return [key, material];
  }));
}
