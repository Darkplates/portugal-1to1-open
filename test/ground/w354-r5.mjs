// Use the shared native harness with Round 4 as the reference.
process.argv.push('--round-five');
await import('./w354-r2.mjs');
