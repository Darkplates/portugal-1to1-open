import { TILE_SIZE } from '../../shared/enums.js';
import { abortable } from '../../shared/regional-data.js';
import { urbanCentres } from '../buildings/urban-centres.js';
import { urbanCentresForTile } from '../buildings/urban-infill.js';
import { tileKey } from './lod.js';

const SIZE = TILE_SIZE[0];
const GRID = 4;
const HALO = 348;
const READ_TIMEOUT_MS = 3_000;
let neighbourhoods;

export function isUrbanInfillTile(tile) {
  return tile?.level === 0 && Boolean(urbanCentresForTile(tile));
}

function footprintOwners([zone, e, n]) {
  const left = Math.floor((e - HALO) / GRID) * GRID;
  const bottom = Math.floor((n - HALO) / GRID) * GRID;
  const span = 2 * HALO + GRID;
  const requests = [];
  // Baked buildings belong to the tile containing their bbox centre, so
  // also read the ring of owners outside the planner's working square.
  for (let x = Math.floor(left / SIZE) - 1; x <= Math.ceil((left + span) / SIZE); x++) {
    for (let y = Math.floor(bottom / SIZE) - 1; y <= Math.ceil((bottom + span) / SIZE); y++) {
      requests.push({ zone, level: 0, x, y, key: tileKey(zone, 0, x, y) });
    }
  }
  return requests;
}

function indexNeighbourhoods() {
  const windows = new Map(urbanCentres.map(centre => [centre, footprintOwners(centre)]));
  const connected = new Map(urbanCentres.map(centre => [centre, new Set()]));
  // The planner considers the centres indexed by any tile in its input.
  // Give both sides the same window when one centre's reads reach another.
  for (const [centre, requests] of windows) {
    for (const request of requests) {
      for (const other of urbanCentresForTile(request) ?? []) {
        connected.get(centre).add(other);
        connected.get(other).add(centre);
      }
    }
  }
  const result = new Map();
  for (const centre of urbanCentres) {
    if (result.has(centre)) continue;
    const component = new Set([centre]);
    const unique = new Map();
    for (const member of component) {
      for (const other of connected.get(member)) component.add(other);
      for (const request of windows.get(member)) unique.set(request.key, request);
    }
    const requests = [...unique.values()].sort((a, b) => a.x - b.x || a.y - b.y);
    const neighbourhood = { key: centre.join('/'), requests };
    for (const member of component) result.set(member, neighbourhood);
  }
  return result;
}

export function urbanNeighbourhood(tile) {
  if (tile?.level !== 0) return undefined;
  const centre = urbanCentresForTile(tile)?.[0];
  if (!centre) return undefined;
  neighbourhoods ??= indexNeighbourhoods();
  return neighbourhoods.get(centre);
}

export function urbanNeighbourhoodRequests(tile) {
  return urbanNeighbourhood(tile)?.requests;
}

// Keep raw tiles in the caller's read scope. A cold teleport seeds the
// scope with its regular decoded tiles, which have their original roads and
// footprints. Render payloads alone cannot supply that planner input.
export function prepareUrbanBuildingInput(tile, request, read, signal) {
  if (request.mock || request.neighbours !== undefined) return undefined;
  const requests = urbanNeighbourhoodRequests(tile);
  if (!requests) return undefined;
  signal?.throwIfAborted();
  const owner = tileKey(tile.zone, 0, tile.x, tile.y);
  const deadline = AbortSignal.timeout(READ_TIMEOUT_MS);
  const waiting = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const neighbours = Promise.all(requests.filter(address => address.key !== owner).map(async address => {
    try {
      waiting.throwIfAborted();
      return await abortable(Promise.resolve(read(address, waiting)), waiting);
    } catch {
      signal?.throwIfAborted();
      return null;
    }
  })).then(tiles => tiles.filter(Boolean));
  const footprints = request.landmarkFootprints ??
    (tile.zone === 0 && request.landmarkIds?.length
      ? import('./urban-landmarks.js').then(module =>
        module.urbanLandmarkFootprints(tile, requests, request.landmarkIds)).catch(() => undefined)
      : undefined);
  return abortable(Promise.all([neighbours, footprints]), signal).then(([neighbours, landmarkFootprints]) => {
    signal?.throwIfAborted();
    return { ...request, neighbours, landmarkFootprints };
  });
}
