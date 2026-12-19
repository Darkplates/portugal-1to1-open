export function hasReplayControls(...names) {
  const missing = names.filter(name => !process.env[name]);
  if (missing.length === 0) return true;
  console.log(`Historical replay skipped (missing ${missing.join(', ')}).`);
  return false;
}
