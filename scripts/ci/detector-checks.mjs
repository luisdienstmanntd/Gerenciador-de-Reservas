import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { compare, inspectFiles } from './detect-regressions.mjs';

const fixture = () => ({
    baseline: { schema: 1, expectedTotal: 2, tests: [{ file: 'a', name: 'pass' }, { file: 'a', name: 'fail' }],
        failures: [{ file: 'a', name: 'fail', errorContains: 'AssertionError' }] },
    report: { total: 2, passed: 1, failed: 1, pending: 0,
        runtime: { schema: 1, started: true, finalized: true, expectedModules: 1,
            completedModules: 1, unhandledErrors: 0, moduleErrors: 0, processTimeout: false, reason: 'failed' }, tests: [
        { file: 'a', name: 'pass', status: 'passed', error: '' },
        { file: 'a', name: 'fail', status: 'failed', error: 'AssertionError: synthetic' },
    ] },
    execution: { exitCode: 1, signal: null, spawnError: null, validationErrors: [] },
});
const run = f => compare(f.baseline, f.report, f.execution);
test('identical baseline is recognized while Vitest exit remains one', () => {
    const f = fixture(); assert.equal(run(f).ok, true); assert.equal(f.execution.exitCode, 1);
});
test('new failure cannot be accepted', () => {
    const f = fixture(); f.report.tests[0].status = 'failed'; f.report.failed = 2; f.report.passed = 0;
    assert.equal(run(f).added.length, 1); assert.equal(run(f).ok, false);
});
test('resolved failure requires review', () => {
    const f = fixture(); f.report.tests[1].status = 'passed'; f.report.failed = 0; f.report.passed = 2; f.execution.exitCode = 0;
    f.report.runtime.reason = 'passed';
    assert.equal(run(f).resolved.length, 1); assert.equal(run(f).ok, false);
});
test('identity swap at same failure count is detected', () => {
    const f = fixture(); f.report.tests[0].status = 'failed'; f.report.tests[1].status = 'passed';
    const r = run(f); assert.equal(r.added.length, 1); assert.equal(r.resolved.length, 1); assert.equal(r.ok, false);
});
test('removed test and count reduction', () => {
    const f = fixture(); f.report.tests.shift(); f.report.total--; f.report.passed--;
    assert.equal(run(f).removed.length, 1); assert.equal(run(f).ok, false);
});
test('ignored test', () => {
    const f = fixture(); f.report.tests[0].status = 'pending'; f.report.passed--; f.report.pending++;
    assert.equal(run(f).ignored.length, 1); assert.equal(run(f).ok, false);
});
test('incomplete report counts', () => {
    const f = fixture(); f.report.total++; assert.equal(run(f).ok, false);
});
test('invalid report fails closed', () => {
    const f = fixture(); assert.throws(() => compare(f.baseline, {}, f.execution));
});
test('execution failure', () => {
    const f = fixture(); f.execution.exitCode = 2; assert.equal(run(f).ok, false);
});
test('signal and spawn error fail closed', () => {
    const f = fixture(); f.execution.signal = 'SIGTERM'; f.execution.spawnError = 'ENOENT'; assert.equal(run(f).ok, false);
});
test('missing generated report fails closed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ci-missing-report-'));
    try {
        const f = fixture(), base = join(dir, 'baseline'), status = join(dir, 'status');
        writeFileSync(base, JSON.stringify(f.baseline));
        writeFileSync(status, JSON.stringify(f.execution));
        assert.throws(() => inspectFiles(base, join(dir, 'missing-report'), status));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('invalid generated JSON fails closed', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ci-detector-'));
    try {
        const f = fixture(), base = join(dir, 'baseline'), report = join(dir, 'report'), status = join(dir, 'status');
        writeFileSync(base, JSON.stringify(f.baseline)); writeFileSync(report, '{'); writeFileSync(status, JSON.stringify(f.execution));
        assert.throws(() => inspectFiles(base, report, status));
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('duplicate identities fail closed', () => {
    const f = fixture(); f.report.tests.push(f.report.tests[0]); assert.throws(() => run(f));
});
test('changed stable error requires review', () => {
    const f = fixture(); f.report.tests[1].error = 'TypeError'; assert.equal(run(f).ok, false);
});
test('passing new tests are allowed without dropping old tests', () => {
    const f = fixture(); f.report.tests.push({ file: 'new', name: 'new', status: 'passed' }); f.report.total++; f.report.passed++;
    assert.equal(run(f).ok, true);
});
test('explicit skipped test cannot be accepted', () => {
    const f = fixture(); f.report.tests[0].status = 'skipped'; f.report.passed--; f.report.pending++;
    assert.equal(run(f).ok, false);
});
test('contradictory execution exit fails closed', () => {
    const f = fixture(); f.execution.exitCode = 0; assert.equal(run(f).ok, false);
});
test('CLI report generation failure returns failure and structured diagnostic', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ci-cli-'));
    try {
        const f = fixture(), base = join(dir, 'baseline'), output = join(dir, 'diagnostic');
        writeFileSync(base, JSON.stringify(f.baseline));
        const child = spawnSync(process.execPath, ['scripts/ci/detect-regressions.mjs',
            base, join(dir, 'missing-report'), join(dir, 'missing-status'), output]);
        assert.equal(child.status, 1);
        assert.equal(JSON.parse(readFileSync(output, 'utf8')).ok, false);
    } finally { rmSync(dir, { recursive: true, force: true }); }
});
test('global error concurrent with identical known assertion failures is rejected', () => {
    const f = fixture(); f.report.runtime.unhandledErrors = 1;
    assert.equal(run(f).ok, false);
    assert.equal(run(f).known.length, 1);
});
test('initialization error outside assertions is rejected', () => {
    const f = fixture(); f.report.runtime.moduleErrors = 1; assert.equal(run(f).ok, false);
});
test('partial module completion is rejected with identical assertion counts', () => {
    const f = fixture(); f.report.runtime.expectedModules = 2; assert.equal(run(f).ok, false);
});
test('missing lifecycle is rejected', () => {
    const f = fixture(); delete f.report.runtime; assert.equal(run(f).ok, false);
});
test('interrupted lifecycle is rejected', () => {
    const f = fixture(); f.report.runtime.reason = 'interrupted'; assert.equal(run(f).ok, false);
});
test('late process timeout after assertions is rejected', () => {
    const f = fixture(); f.report.runtime.processTimeout = true; assert.equal(run(f).ok, false);
});
test('failed report or coverage generation is rejected', () => {
    const f = fixture(); f.execution.validationErrors = ['missing report']; assert.equal(run(f).ok, false);
});
test('lifecycle completion must be explicit', () => {
    const f = fixture(); f.report.runtime.finalized = false; assert.equal(run(f).ok, false);
});
import { runScripts, scripts } from './run-synthetic.mjs';
test('each synthetic failure is preserved even when later scripts pass', () => {
    for (let failed = 0; failed < scripts.length; failed++) {
        let index = 0;
        const result = runScripts(() => ({ status: index++ === failed ? 1 : 0 }));
        assert.equal(result.exitCode, 1);
        assert.equal(result.results[failed].exitCode, 1);
        assert.equal(index, scripts.length);
    }
});
test('synthetic process error cannot be masked by later success', () => {
    let index = 0;
    const result = runScripts(() => index++ === 0 ? { status: null, error: { code: 'ENOENT' } } : { status: 0 });
    assert.equal(result.exitCode, 1);
    assert.equal(result.results.length, scripts.length);
});
test('synthetic scripts pass only when every command passes', () => {
    assert.equal(runScripts(() => ({ status: 0 })).exitCode, 0);
});
