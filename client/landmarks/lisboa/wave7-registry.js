// Kept data-only so the baker and the worker share the same exact OSM IDs.
export function wave7Entry({ parts, osmIds, footprint, cells, research = 'wave7-research.md', ...record }) {
  return Object.freeze({
    ...record, kind: parts.length > 1 || parts[0].type !== 'b' ? 'set' : 'building',
    mode: osmIds.length ? 'replace' : 'structure',
    osmIds: Object.freeze(osmIds),
    lineIds: Object.freeze(parts.filter(part => part.type === 'l').map(part => part.id)),
    sourceIds: Object.freeze(parts.map(part => Object.freeze([part.type, part.id]))),
    footprint: Object.freeze(footprint),
    cells: Object.freeze(cells),
    match: Object.freeze({ names: Object.freeze([record.name]) }),
    notes: `Surveyed procedural exterior. See ${research}.`,
  });
}
