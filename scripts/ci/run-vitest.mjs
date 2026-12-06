import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const directory = process.argv[2] || '/results';
mkdirSync(directory, { recursive: true });
const raw = '/tmp/vitest-report.json';
const result = spawnSync(process.execPath, [
    'node_modules/vitest/vitest.mjs', 'run', '--reporter=json', '--outputFile=' + raw,
], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 });
// Retain the actual Vitest status, including signal/spawn failures.
const exitCode = result.status ?? 2;
writeFileSync(path.join(directory, 'execution.json'), JSON.stringify({
    exitCode, signal: result.signal, spawnError: result.error?.code ?? null,
}));
try {
    const report = JSON.parse(readFileSync(raw, 'utf8'));
    // Only synthetic test identifiers, status and first error line are published.
    const tests = report.testResults.flatMap(suite => suite.assertionResults.map(test => ({
        file: path.relative(process.cwd(), suite.name).split(path.sep).join('/'),
        name: test.fullName,
        status: test.status,
        error: (test.failureMessages?.[0] || '').replace(/\u001b\[[0-9;]*m/g, '').split('\n')[0],
    })));
    writeFileSync(path.join(directory, 'vitest.json'), JSON.stringify({
        total: report.numTotalTests, passed: report.numPassedTests,
        failed: report.numFailedTests, pending: report.numPendingTests,
        tests,
    }, null, 2));
    console.log(JSON.stringify({ total: report.numTotalTests, passed: report.numPassedTests, failed: report.numFailedTests }));
} catch (error) {
    writeFileSync(path.join(directory, 'report-error.txt'), 'Vitest report missing or invalid: ' + error.name);
    // Startup diagnostics come from the isolated process without host credentials.
    console.error((result.stderr || '').slice(0, 4000));
}
process.exitCode = exitCode;
