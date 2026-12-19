// Use the shared native harness with Round 3 as the reference.
process.argv.push('--round-four');
await import('./w354-r2.mjs');
