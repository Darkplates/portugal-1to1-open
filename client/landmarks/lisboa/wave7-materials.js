// An original tiled facade pattern. Each framed panel has a different palette.
export function polychromeTiles(THREE) {
  const size = 128;
  const canvas = typeof document !== 'undefined' ? document.createElement('canvas')
    : typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(size, size) : null;
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#ede0b6';
  ctx.fillRect(0, 0, size, size);
  const skies = ['#9fc0d1', '#c5c6a9', '#acc6cf', '#91b5cd'];
  const hills = ['#697853', '#60745d', '#98734f', '#7b8b68'];
  const robes = ['#915e4d', '#294e73', '#a67f3a', '#8c4a4b'];
  for (let row = 0; row < 2; row++) for (let col = 0; col < 3; col++) {
    const x = 4 + col * 41, y = 5 + row * 60, i = (row * 3 + col) % 4;
    ctx.fillStyle = '#355c77';
    ctx.fillRect(x, y, 37, 55);
    ctx.fillStyle = '#c49a46';
    ctx.fillRect(x + 2, y + 2, 33, 51);
    ctx.fillStyle = skies[i];
    ctx.fillRect(x + 4, y + 4, 29, 47);
    ctx.fillStyle = hills[i];
    ctx.fillRect(x + 4, y + 35, 29, 16);
    for (const [dx, dy, scale] of [[11, 24, 1], [21, 19, 1.15], [28, 29, 0.67]]) {
      ctx.fillStyle = robes[(i + dx) % 4];
      ctx.beginPath();
      ctx.moveTo(x + dx - 4 * scale, y + dy + 17 * scale);
      ctx.lineTo(x + dx - 2 * scale, y + dy + 4 * scale);
      ctx.lineTo(x + dx + 2 * scale, y + dy + 4 * scale);
      ctx.lineTo(x + dx + 4 * scale, y + dy + 17 * scale);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#dbb58d';
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, 3 * scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#f6efdb42';
  for (let i = 0; i < size; i += 8) {
    ctx.fillRect(i, 0, 0.8, size);
    ctx.fillRect(0, i, size, 0.8);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.name = 'landmark.polychrome-tiles';
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
