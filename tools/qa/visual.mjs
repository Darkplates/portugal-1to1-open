export const VISUAL_TOLERANCE = Object.freeze({ pixelDelta: 12, mismatchRatio: 0.005, meanDelta: 3 });

export function compareImages(expected, actual, tolerance = VISUAL_TOLERANCE) {
  const { width, height } = expected;
  if (width !== actual.width || height !== actual.height) {
    throw new Error(`PNG size differs: expected ${width} × ${height}, received ${actual.width} × ${actual.height}`);
  }
  const output = Buffer.allocUnsafe(width * height * 4);
  let mismatchPixels = 0, sum = 0;
  const a = expected.rgba, b = actual.rgba;
  for (let i = 0; i < output.length; i += 4) {
    const alphaA = a[i + 3] / 255, alphaB = b[i + 3] / 255;
    const r = a[i] * alphaA - b[i] * alphaB;
    const g = a[i + 1] * alphaA - b[i + 1] * alphaB;
    const blue = a[i + 2] * alphaA - b[i + 2] * alphaB;
    // Measure luma and chroma separately so brightness changes have greater weight.
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * blue;
    const delta = Math.hypot(luma, (blue - luma) * 0.35, (r - luma) * 0.35);
    const changed = delta > tolerance.pixelDelta;
    mismatchPixels += Number(changed);
    sum += delta;
    const gray = Math.round((0.2126 * b[i] + 0.7152 * b[i + 1] + 0.0722 * b[i + 2]) * 0.45);
    output[i] = changed ? 255 : gray;
    output[i + 1] = changed ? 40 : gray;
    output[i + 2] = changed ? 85 : gray;
    output[i + 3] = 255;
  }
  const mismatchRatio = mismatchPixels / (width * height), meanDelta = sum / (width * height);
  const ok = mismatchRatio <= tolerance.mismatchRatio && meanDelta <= tolerance.meanDelta;
  return { ok, mismatchPixels, mismatchRatio, meanDelta, diff: { width, height, rgba: output } };
}

