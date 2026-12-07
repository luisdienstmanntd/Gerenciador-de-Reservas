import assert from 'node:assert/strict';
import { writeFileSync, existsSync } from 'node:fs';
assert.equal(process.env.SUPABASE_URL, undefined);
assert.equal(process.env.SUPABASE_ACCESS_TOKEN, undefined);
assert.equal(process.env.GITHUB_TOKEN, undefined);
assert.equal(existsSync('/var/run/docker.sock'), false);
assert.throws(() => writeFileSync('/app/ci-write-probe', 'synthetic'));
await assert.rejects(fetch('https://example.com', { signal: AbortSignal.timeout(3000) }));
console.log('Isolation verified: readonly source, no host credentials/socket, external network denied.');
