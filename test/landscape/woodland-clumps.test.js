import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createWoodlandModels } from '../../client/landscape/models.js';
import { WOODLAND_LOD } from '../../client/landscape/plugin.js';
import { THREE } from './scatter-scene.mjs';

const STYLES = ['pine', 'eucalyptus', 'cork', 'holm', 'mixed', 'stripped'];

function crownKeys(settings) {
  const models = createWoodlandModels({ THREE, settings }, { value: WOODLAND_LOD.high.overlap });
  try {
    return STYLES.map(key => {
      const { material } = models.get(key);
      return material.customProgramCacheKey?.call(material) ?? '';
    });
  } finally { models.dispose(); }
}

test('woodland crowns take the leaf-clump shading behind the shared switch', () => {
  const settings = { quality: 'high' };
  for (const key of crownKeys(settings)) assert.match(key, /:crown-clumps/);
  globalThis.PORTUGAL_LEAFY_CROWNS = 0;
  try {
    for (const key of crownKeys(settings)) assert.doesNotMatch(key, /crown-clumps/);
  } finally { delete globalThis.PORTUGAL_LEAFY_CROWNS; }
});
