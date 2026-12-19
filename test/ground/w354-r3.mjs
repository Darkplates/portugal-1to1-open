// Use the shared native harness with Round 2 as the reference.
process.argv.push('--round-three');
await import('./w354-r2.mjs');
