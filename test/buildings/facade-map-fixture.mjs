import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { FACADE_MAP_ANISOTROPY } from '../../client/buildings/facade-maps.js';

export function writeFacadeMaps(directory, uniforms, filter = FACADE_MAP_ANISOTROPY) {
  const packed=uniforms.uBldMaterialMap?.value;
  if (packed) {
    const data=packed.image.data ?? packed.image;
    const width=packed.image.width ?? packed.width;
    const layers=data.length/(width*width*4);
    writeFileSync(join(directory,'facade-packed.txt'),`${width} ${layers} ${filter}`);
    writeFileSync(join(directory,'facade-packed.bin'),data);
  }
  const albedo=uniforms.uBldMaterialAlbedo?.value;
  const response=uniforms.uBldMaterialResponse?.value;
  if (!albedo || !response) return;
  const data = albedo.image.data ?? albedo.image;
  const width = albedo.image.width ?? albedo.width;
  const layers = data.length/(width*width*4);
  writeFileSync(join(directory,'facade-maps.txt'),`${width} ${layers} ${FACADE_MAP_ANISOTROPY}`);
  writeFileSync(join(directory,'facade-albedo.bin'),data);
  writeFileSync(join(directory,'facade-response.bin'),response.image.data ?? response.image);
}
