import assert from 'node:assert/strict';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { SETTINGS_KEY } from '../../client/engine/settings.js';
import { createGameServer } from '../../server/server.mjs';
import { mulberry32 } from '../../shared/hash.js';
import { findBrowser, startBrowser } from '../../tools/qa/browser.mjs';

export function pavingHeightSample(y, hits) {
  // Match the clipping input: road and sidewalk ribbons can cover a plaza
  // face, but their nonzero paving-edge distances disqualify them as sources.
  const source = hits.find(({ object, face }) => {
    const edges = object.geometry.attributes.aPavingEdges;
    return !edges || [face.a, face.b, face.c].every(i => !edges.getX(i) && !edges.getY(i));
  });
  if (!source) return;
  const rawOffset = y - hits[0].point.y;
  return { source, rawOffset, covered: hits[0] !== source && rawOffset < 0 };
}

export function collectPavementPixels(width, height, nearby, cast) {
  const square = [], surrounding = [];
  for (let y = Math.floor(height * 0.5); y < height; y += 12) {
    for (let x = 6; x < width; x += 12) {
      const { patch, tile } = cast(x, y, true);
      if (patch && tile && Math.abs(patch.distance - tile.distance) < 1) square.push(4 * (y * width + x));
    }
  }
  // At the eye pose the adjacent pavement projects to a shallow strip near
  // the middle of the frame. Include both sides of the midline and sample
  // that band more densely, with the ground ray selecting the actual calçada.
  for (let y = Math.floor(height * 0.45); y < Math.ceil(height * 0.55); y += 2) {
    for (let x = 1; x < width; x += 2) {
      const { patch, tile } = cast(x, y, false);
      if (!patch && tile && nearby.containsPoint(tile.point)) surrounding.push(4 * (y * width + x));
    }
  }
  return { square, surrounding };
}

async function measureInPage(shot, pavingHeightSample, collectPavementPixels) {
  const THREE = await import('three');
  const game = window.__game;
  const { h, mode, yaw, pitch } = shot;
  if (!await game.teleport(shot.lat, shot.lon, { exact: true, mode, h })) throw new Error('Tomar teleport was rejected');
  game.setTime(10.5);
  Object.assign(game.player, { h, mode, yaw, pitch });
  const deadline = performance.now() + shot.wait * 1000;
  let tiles;
  do {
    game.step(1, 0);
    if (game.world.streamReady && game.stats().pending === 0) {
      tiles = [...game.world.adapter.visibleTiles()].filter(tile => tile.level === 0 && !tile.sea);
      if (tiles.length) break;
    }
    await new Promise(resolve => setTimeout(resolve, 30));
  } while (performance.now() < deadline);
  if (!tiles?.length) throw new Error('Tomar L0 tiles did not finish streaming');

  const paving = tiles.map(tile => tile.node.getObjectByName('Tomar paving')).find(Boolean);
  if (!paving?.visible) throw new Error('The streamed Tomar paving is missing or hidden');
  const { position, normal, uv, aPavingPool } = paving.geometry.attributes;
  if (!position.count || [normal, uv, aPavingPool].some(attribute => attribute?.count !== position.count)) {
    throw new Error(`Tomar vertex attributes are incomplete: ${position.count} positions, ${normal?.count} normals, ${uv?.count} UVs, ${aPavingPool?.count} pool weights`);
  }
  if (!paving.material.userData.streetSurface || !aPavingPool.array.some(weight => weight > 0)) {
    throw new Error('The streamed Tomar paving is missing street-pool lighting');
  }
  const box = new THREE.Box3().setFromObject(paving, true);
  const nearby = box.clone().expandByScalar(12);
  const ground = tiles.flatMap(tile => tile.node.children.filter(mesh =>
    mesh.userData.meshKey === 'gnd.calcada' && mesh.visible && new THREE.Box3().setFromObject(mesh).intersectsBox(nearby)));
  if (!ground.length) throw new Error('The plaza has no mounted ground calçada');

  const vertical = new THREE.Raycaster(new THREE.Vector3(), new THREE.Vector3(0, -1, 0));
  const vertices = Array.from({ length: 3 }, () => new THREE.Vector3());
  const point = new THREE.Vector3(), up = new THREE.Vector3();
  const verticalHits = point => {
    vertical.ray.origin.set(point.x, box.max.y + 1, point.z);
    return vertical.intersectObjects(ground, false);
  };
  const offsets = [];
  let top = -Infinity, groundUnderTop;
  let minUnfilteredOffset = Infinity, coveredHeightSamples = 0;
  for (let i = 0; i < position.count; i += 3) {
    for (let j = 0; j < 3; j++) vertices[j].fromBufferAttribute(position, i + j).applyMatrix4(paving.matrixWorld);
    point.copy(vertices[0]).add(vertices[1]).add(vertices[2]).multiplyScalar(1 / 3);
    const highest = vertices.reduce((a, b) => a.y > b.y ? a : b);
    if (highest.y > top) {
      // Move just inside the face so rounding at a shared edge cannot miss the ground ray.
      up.copy(highest).lerp(point, 0.0001);
      groundUnderTop = pavingHeightSample(up.y, verticalHits(up))?.source.point.y;
      top = highest.y;
    }
    if (i % 21 !== 0) continue;
    const sample = pavingHeightSample(point.y, verticalHits(point));
    if (!sample) throw new Error(`No source calçada under Tomar paving face ${i / 3}`);
    minUnfilteredOffset = Math.min(minUnfilteredOffset, sample.rawOffset);
    if (sample.covered) coveredHeightSamples++;
    else offsets.push(sample.rawOffset);
    if (!(normal.getY(i) > 0)) throw new Error(`Tomar paving face ${i / 3} has no upward normal`);
  }

  const canvas = document.querySelector('#viewport > canvas');
  const gl = canvas?.getContext('webgl2');
  if (!gl || gl.isContextLost()) throw new Error('A working WebGL2 game canvas is required');
  const { width, height } = canvas;
  const readback = document.createElement('canvas');
  Object.assign(readback, { width, height });
  const bitmap = readback.getContext('2d', { willReadFrequently: true });

  const view = new THREE.Raycaster(undefined, undefined, 0, 55);
  const ndc = new THREE.Vector2();
  const { square, surrounding } = collectPavementPixels(width, height, nearby, (x, y, wantSquare) => {
    ndc.set(2 * (x + 0.5) / width - 1, 1 - 2 * (y + 0.5) / height);
    view.setFromCamera(ndc, game.camera);
    const patch = view.intersectObject(paving, false)[0];
    const tile = Boolean(patch) === wantSquare ? view.intersectObjects(ground, false)[0] : undefined;
    return { patch, tile };
  });

  const luma = (rgba, pixels) => pixels.reduce((sum, i) =>
    sum + 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2], 0) / pixels.length;
  const lighting = [];
  for (const hour of [10.5, 23]) {
    game.setTime(hour);
    // Let weather and exposure converge before reading the final composite.
    game.step(9, 1);
    for (let frame = 0; frame < 16; frame++) game.step(1, 0.25);
    Object.assign(game.player, { h, mode, yaw, pitch });
    game.step(1, 0);
    bitmap.drawImage(canvas, 0, 0);
    const { data } = bitmap.getImageData(0, 0, width, height);
    lighting.push({ hour, square: luma(data, square), surrounding: luma(data, surrounding) });
  }
  if (gl.isContextLost()) throw new Error('The game lost its WebGL context during readback');
  return {
    top, groundUnderTop, minOffset: Math.min(...offsets), maxOffset: Math.max(...offsets), heightSamples: offsets.length,
    minUnfilteredOffset, coveredHeightSamples,
    squarePixels: square.length, surroundingPixels: surrounding.length, lighting,
  };
}

async function check(browser, base) {
  const cameras = JSON.parse(await readFile(new URL('../../tools/qa/cameras/wave29-W179.json', import.meta.url), 'utf8'));
  const shot = cameras.find(camera => camera.name === 'tomar-eye');
  const preferences = { day: shot.date, hour: 12, timeScale: 0, weather: shot.weather, quality: 'high', renderScale: 1, fov: 67, muted: true };
  const { targetId } = await browser.client.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await browser.client.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params = {}, timeout) => browser.client.send(method, params, { sessionId, timeout });
  await send('Page.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `
    if (location.origin === ${JSON.stringify(base.origin)} && window.top === window) {
      localStorage.setItem(${JSON.stringify(SETTINGS_KEY)}, ${JSON.stringify(JSON.stringify(preferences))});
      Math.random = (${mulberry32.toString()})(0x50543131);
    }
  ` });
  const navigation = await send('Page.navigate', { url: new URL('/?manual=1', base).href });
  if (navigation.errorText) throw new Error(navigation.errorText);
  const deadline = performance.now() + 60_000;
  for (;;) {
    const { result } = await send('Runtime.evaluate', { expression: `({
      ready: typeof window.__game?.teleport === 'function',
      failed: document.getElementById('boot-state')?.textContent?.startsWith('The world could not start'),
    })`, returnByValue: true });
    if (result?.value?.ready) break;
    if (result?.value?.failed) throw new Error('The game failed to start');
    if (performance.now() >= deadline) throw new Error('The game did not start within 60 seconds');
    await delay(100);
  }
  const { result, exceptionDetails } = await send('Runtime.evaluate', {
    expression: `(${measureInPage})(${JSON.stringify(shot)}, ${pavingHeightSample}, ${collectPavementPixels})`,
    awaitPromise: true, returnByValue: true,
  }, 180_000);
  if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
  const metrics = result.value;
  console.log(JSON.stringify(metrics, null, 2));
  assert.ok(metrics.heightSamples >= 100, 'Too few streamed paving height samples');
  assert.ok(Math.abs(metrics.top - metrics.groundUnderTop) <= 0.05, 'World-space paving top differs from the calçada by more than 5 cm');
  assert.ok(metrics.minOffset >= -0.05 && metrics.maxOffset <= 0.05, 'Paving is more than 5 cm from the calçada within the square');
  assert.ok(metrics.squarePixels >= 100 && metrics.surroundingPixels >= 300, 'Too few projected pavement pixels');
  for (const { hour, square, surrounding } of metrics.lighting) {
    assert.ok(surrounding >= 8, `The ${hour}h calçada reference is too dark to measure`);
    assert.ok(square >= 0.45 * surrounding && square <= 1.65 * surrounding,
      `Tomar paving luma at ${hour}h is ${square.toFixed(1)} against surrounding calçada ${surrounding.toFixed(1)}`);
  }
}

if (import.meta.main && !process.env.NODE_TEST_CONTEXT) {
  const [tileDirectory = 'data/tiles-v8', executable] = process.argv.slice(2);
  let browser, game;
  try {
    browser = await startBrowser(await findBrowser(executable));
    game = await createGameServer({ tiles: [tileDirectory] });
    game.server.listen(0, '127.0.0.1');
    await once(game.server, 'listening');
    await check(browser, new URL(`http://127.0.0.1:${game.server.address().port}`));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  } finally {
    try { await browser?.close(); }
    finally { await game?.close(); }
  }
}
