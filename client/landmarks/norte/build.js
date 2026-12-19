import { ROAD, RF } from '../../../shared/enums.js';
import { ROAD_LIFT, SIDEWALK_WIDTH } from '../../ground/roads.js';
import { profiledBridgeRoad } from '../../ground/bridge-roads.js';
import { hasSidewalk, roadKind, roadWidth } from '../../ground/styles.js';
import { bridgeDeckHeight, bridgeForLine, bridgeStation } from '../bridge-decks.js';
import { bridgeLineParts } from '../bridge-line-profile.js';
import { surveyedCorridors } from './w286-corridors.js';
import { NORTE_BRIDGE_CONTACTS } from './bridge-contacts.js';
import { PLACEMENTS } from './placements.js';

const fittedDeckWidths = new Map(NORTE_BRIDGE_CONTACTS.flatMap(({ id, ways }) => {
  const [, near, , far] = PLACEMENTS[id].bounds;
  return ways.map(way => [way, far - near]);
}));

export function build(tile, opts = {}) {
  if ((opts.level ?? tile.level) !== 0) return {};
  const replacement = surveyedCorridors(tile);
  const decks = replacement?.decks ?? [];
  const originX = tile.originX ?? tile.x * tile.size;
  const originY = tile.originY ?? tile.y * tile.size;
  for (const line of tile.roads ?? []) {
    if (line.flags & RF.TUNNEL || !(line.z?.length >= 2) || line.pts?.length !== line.z.length * 2) continue;
    const kind = roadKind(line);
    if (kind !== 'road') continue;
    const deck = bridgeForLine(tile.zone, line.id);
    const profiled = profiledBridgeRoad(tile, line);
    if (!profiled && !deck) continue;
    if (!line.pts.every(Number.isFinite) || !line.z.every(Number.isFinite)) continue;
    const drive = line.cls < ROAD.PEDESTRIAN || line.cls === ROAD.LINK;
    const width = roadWidth(line, kind) + (hasSidewalk(line, 1) && hasSidewalk(line, -1) ? 2 * SIDEWALK_WIDTH : 0);
    // A fixed deck tagged on the source way still supplies its legacy
    // elevation when the station profile leaves the whole fragment unchanged.
    const fixedDeck = profiled?.road === line && (line.flags & RF.BRIDGE) &&
      Number.isFinite(deck?.height) && !deck.range;
    const parts = fixedDeck || !profiled ? bridgeLineParts(tile, line, deck) : profiled.ownershipParts;
    for (const { road, owner } of parts) {
      if (road.z.length < 2) continue;
      const { profile, axis, boarding: legacyBoarding } = deck ?? {};
      const boarding = legacyBoarding ?? (profile && [profile[0][0], profile.at(-1)[0]]);
      const z = Float32Array.from(road.z, (height, i) => profile && owner
        ? bridgeDeckHeight(profile, bridgeStation(axis, originX + road.pts[2 * i], originY + road.pts[2 * i + 1]))
        : height + ROAD_LIFT);
      const fittedWidth = tile.zone === 0 ? fittedDeckWidths.get(line.id) : undefined;
      decks.push({ pts: Float32Array.from(road.pts), z, width: Math.min(width, fittedWidth ?? width), drive,
        ...(boarding && { boarding, axis }) });
    }
  }
  return decks.length || replacement ? { data: { decks, ...(replacement && { corridors: replacement.corridors }) } } : {};
}
