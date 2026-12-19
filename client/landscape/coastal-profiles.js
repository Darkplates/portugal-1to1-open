export const CLIFF_REACH = 20;

/** Read the survey's signed deltas in their original order and precision. */
export function visitCoastalProfiles(packed, visit) {
  if (!packed) return;
  const columns = packed.map(value => atob(value));
  const offsets = new Uint32Array(6);
  let x = 0, y = 0, crest = 0;
  function read(index) {
    const column = columns[index];
    let bits = 0, shift = 0, byte, i = offsets[index];
    do {
      byte = column.charCodeAt(i++);
      bits |= (byte & 127) << shift;
      shift += 7;
    } while (byte & 128);
    offsets[index] = i;
    return (bits >>> 1) ^ -(bits & 1);
  }
  for (let i = 0; i < columns[6].length; i++) {
    x += read(0);
    y += read(1);
    const dx = read(2), dy = read(3);
    crest += read(4);
    visit(x, y, dx, dy, crest, read(5), columns[6].charCodeAt(i));
  }
  if (offsets.some((offset, i) => offset !== columns[i].length)) throw new TypeError('Invalid coastal profile lengths');
}
