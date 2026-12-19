import { COASTAL_MODELS } from './coastal-furniture.js';
import { RAIL_MODELS } from './rail-furniture.js';
import { EQUIPMENT } from './equipment.js';
import { WAYS } from './wayfinding.js';
import { SERVICES } from './street-services.js';
import { PT, TREE } from '../../shared/enums.js';
import { NAMEPLATES } from './nameplates.js';
import { CAR_BODIES } from './vehicle-fleet.js';

export const TREE_MODELS = Object.freeze({
  [TREE.BROADLEAF]: 'broadleaf',
  [TREE.CONIFER]: 'conifer',
  [TREE.STONE_PINE]: 'stone-pine',
  [TREE.MARITIME_PINE]: 'maritime-pine',
  [TREE.EUCALYPTUS]: 'eucalyptus',
  [TREE.CORK_OAK]: 'cork-oak',
  [TREE.HOLM_OAK]: 'holm-oak',
  [TREE.OLIVE]: 'olive',
  [TREE.PALM]: 'palm',
  [TREE.PLANE]: 'plane',
  [TREE.JACARANDA]: 'jacaranda',
  [TREE.ORANGE]: 'orange',
  [TREE.CYPRESS]: 'cypress',
  [TREE.CHESTNUT]: 'chestnut',
  [TREE.OAK]: 'oak',
  [TREE.POPLAR]: 'poplar',
  [TREE.LAUREL]: 'laurel',
});

export const POINT_MODELS = Object.freeze({
  [PT.BENCH]: 'bench',
  [PT.BUS_STOP]: 'bus-shelter',
  [PT.TRAM_STOP]: 'tram-stop',
  [PT.FOUNTAIN]: 'fountain',
  [PT.KIOSK]: 'kiosk',
  [PT.STATUE]: 'statue',
  [PT.MEMORIAL]: 'statue',
  [PT.TRAFFIC_SIGNALS]: 'traffic-signals',
  [PT.BOLLARD]: 'bollard',
  [PT.POST_BOX]: 'post-box',
  [PT.WASTE_BASKET]: 'waste-basket',
  [PT.PHARMACY]: 'pharmacy-cross',
  [PT.FUEL]: 'fuel',
  [PT.LIGHTHOUSE]: 'lighthouse',
  [PT.WINDMILL]: 'windmill',
  [PT.CROSS]: 'cross',
  [PT.VIEWPOINT]: 'viewpoint',
});

export const LAMP_MODELS = Object.freeze(['lamp-ornate', 'lamp-modern', 'lamp-wall', 'lamp-porto','lamp-colonnade','lamp-mast']);
export const STREET_MODELS = Object.freeze(['public-clock','stone-spout','bollard-stone', 'parking-meter', 'bike-rack', 'ecoponto',
  'plate-aliados', 'plate-pio', 'plate-ferreiros', 'no-entry',
  'bench-garden', 'lisbon-post', 'drinking-fountain', 'tree-grate', 'tree-planter', 'bus-stcp', 'bus-regional', 'crossing-signals', 'lisbon-kiosk', ...Object.keys(COASTAL_MODELS), ...Object.keys(RAIL_MODELS), ...Object.keys(EQUIPMENT), ...Object.keys(WAYS), ...Object.keys(SERVICES), ...Object.keys(NAMEPLATES)]);
export const CAR_MODELS = Object.freeze(Object.keys(CAR_BODIES));

export function linearChannel(srgb) {
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function linearRGB(hex) {
  return [linearChannel((hex >> 16) / 255), linearChannel((hex >> 8 & 255) / 255),
    linearChannel((hex & 255) / 255)];
}
