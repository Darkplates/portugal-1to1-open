export const SOLAR_KEY = 'gnd.solar';
export const SOLAR_ROW = Object.freeze({ landPitch: 5.2, landWidth: 2.45, floatPitch: 2.95, floatWidth: 1.65 });

export function isFloatingSolar(tags) {
  return tags?.floating === 'yes' || tags?.location === 'floating';
}

/** Admit source-tagged surface installations. Roof panels use the building pipeline. */
export function isSolarArea(tags) {
  if (!tags || tags.area === 'no' || tags.building && tags.building !== 'no' ||
      tags.location && !['surface', 'ground', 'floating'].includes(tags.location) ||
      tags.disused === 'yes' || tags.abandoned === 'yes' || tags.landuse === 'construction') return false;
  return (tags.power === 'plant' && tags['plant:source'] === 'solar') ||
    (tags.power === 'generator' && tags['generator:source'] === 'solar' && tags['generator:method'] !== 'thermal') ||
    (Boolean(tags.landuse) && (tags.solar === 'yes' || tags.solar === 'photovoltaic' ||
      tags['plant:source'] === 'solar' || tags['generator:source'] === 'solar'));
}
