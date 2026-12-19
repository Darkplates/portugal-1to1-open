import assert from 'node:assert/strict';
import test from 'node:test';
import { updateSprayLight } from '../../client/ocean/spray-light.js';

function light({ ambient, fog, sun, intensity, deck }) {
  const vector = ([x, y, z]) => ({ value: { x, y, z, set(x, y, z) { Object.assign(this, { x, y, z }); } } });
  const rgb = ([r, g, b]) => ({ value: { r, g, b } });
  const color = ({ value: { x, y, z } }) => [x, y, z];
  const uniforms = {
    uSkyAmbient: vector(ambient), uFogColor: rgb(fog), uSunColor: rgb(sun), uSunIntensity: { value: intensity },
    oSprayFill: vector([0, 0, 0]), oSprayBeam: vector([0, 0, 0]), oSprayDeckLift: { value: 0 },
  };
  updateSprayLight(uniforms, deck);
  return { fill: color(uniforms.oSprayFill), beam: color(uniforms.oSprayBeam), deckLift: uniforms.oSprayDeckLift.value };
}

test('storm spray is neutral and below a closed deck with a zero solar beam', () => {
  const inputs = { ambient: [0.0759, 0.1104, 0.1587], fog: [0.191, 0.225, 0.266],
    sun: [1, 0.66, 0.32], intensity: 0, deck: 1 };
  const { fill, beam, deckLift } = light(inputs);
  assert.deepEqual(beam, [0, 0, 0]);
  assert.ok(fill[0] > 0 && fill[0] === fill[1] && fill[1] === fill[2]);
  const fogLuma = 0.2126 * inputs.fog[0] + 0.7152 * inputs.fog[1] + 0.0722 * inputs.fog[2];
  assert.ok(fill[0] < 0.40 * fogLuma && deckLift > fill[0]);
  const twilight = light({ ...inputs, ambient: [0, 0, 0] });
  assert.deepEqual(twilight, { fill: [0, 0, 0], beam: [0, 0, 0], deckLift: 0 });
});

test('sunlit spray follows the live beam and cools after sunset', () => {
  const inputs = { ambient: [0.33, 0.48, 0.69], fog: [0.51, 0.60, 0.71],
    sun: [1, 0.87, 0.74], intensity: 3.2, deck: 0 };
  const noon = light(inputs);
  const dusk = light({ ...inputs, ambient: [0.096, 0.183, 0.246], sun: [1, 0.49, 0.16], intensity: 0.7 });
  const postSunset = light({ ...inputs, ambient: [0.04, 0.06, 0.09], intensity: 0 });
  assert.ok(noon.beam[0] > dusk.beam[0] && dusk.beam[0] > dusk.beam[2]);
  assert.ok(dusk.fill[2] > dusk.fill[0] && dusk.fill[2] < noon.fill[2]);
  assert.deepEqual(postSunset.beam, [0, 0, 0]);
  assert.equal(noon.deckLift, 0);
  assert.ok(postSunset.fill[2] > postSunset.fill[0] && postSunset.fill[2] < dusk.fill[2]);
});

