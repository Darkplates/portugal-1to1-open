// Use the shared native harness with Round 5 as the reference.
process.argv.push('--round-six');
await import('./w354-r2.mjs');
