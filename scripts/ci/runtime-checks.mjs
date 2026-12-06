import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { runVitest } from './run-vitest.mjs';
import { compare } from './detect-regressions.mjs';

const dir = mkdtempSync(path.join(tmpdir(), 'vitest-runtime-fixture-'));
const config = path.join(dir, 'vitest.config.mjs');
const source = path.join(dir, 'fixture.test.js');
let baseline;
function execute(mode) {
    writeFileSync(config, mode === 'config' ? 'throw new Error("synthetic configuration");'
        : 'export default ' + JSON.stringify({ root: dir, test: { include: ['fixture.test.js'], maxWorkers: 1 } }));
    let asyncBody = 'await new Promise(resolve => setTimeout(resolve, 30));';
    if (mode === 'async') asyncBody = 'setTimeout(() => { throw new Error("synthetic asynchronous"); }, 0);' + asyncBody;
    if (mode === 'rejection') asyncBody = 'Promise.reject(new Error("synthetic unhandled rejection"));' + asyncBody;
    if (mode === 'partial') asyncBody = 'process.exit(1);';
    writeFileSync(source, 'import { test, expect } from "vitest";'
        + (mode === 'init' ? 'throw new Error("synthetic file initialization");' : '')
        + 'for(let i=0;i<35;i++) test("known "+i, () => expect(1).toBe(2));'
        + 'test("async scenario", async () => {' + asyncBody + '});');
    const directory = path.join(dir, 'result-' + mode);
    mkdirSync(directory);
    const exit = runVitest({ directory, config, coverage: false });
    const execution = JSON.parse(readFileSync(path.join(directory, 'execution.json'), 'utf8'));
    const filename = path.join(directory, 'vitest.json');
    return { exit, execution, report: existsSync(filename) ? JSON.parse(readFileSync(filename, 'utf8')) : null };
}
before(() => {
    symlinkSync(path.resolve('node_modules'), path.join(dir, 'node_modules'), 'junction');
    const control = execute('control');
    assert.equal(control.exit, 1);
    assert.equal(control.report.failed, 35);
    baseline = { schema: 1, expectedTotal: 36,
        tests: control.report.tests.map(({ file, name }) => ({ file, name })),
        failures: control.report.tests.filter(test => test.status === 'failed') };
    assert.equal(compare(baseline, control.report, control.execution).ok, true);
});
after(() => rmSync(dir, { recursive: true, force: true }));
test('real unhandled async exception with the same 35 failed assertions', () => {
    const result = execute('async');
    assert.equal(result.report.failed, 35);
    assert.equal(result.report.passed, 1);
    assert.ok(result.report.runtime.unhandledErrors > 0);
    assert.equal(compare(baseline, result.report, result.execution).ok, false);
});
test('real unhandled rejection with the same known failures', () => {
    const result = execute('rejection');
    assert.equal(result.report.failed, 35);
    assert.ok(result.report.runtime.unhandledErrors > 0);
    assert.equal(compare(baseline, result.report, result.execution).ok, false);
});
test('real file initialization failure is rejected', () => {
    const result = execute('init');
    assert.equal(compare(baseline, result.report, result.execution).ok, false);
    assert.ok(result.report.runtime.moduleErrors > 0);
});
test('real configuration failure cannot validate against known failures', () => {
    const result = execute('config');
    assert.equal(result.exit, 1);
    assert.ok(result.execution.validationErrors.length > 0);
    assert.equal(result.report, null);
    assert.throws(() => compare(baseline, result.report, result.execution));
});
test('real early worker exit cannot validate partial execution', () => {
    const result = execute('partial');
    assert.equal(result.exit, 1);
    assert.ok(result.report === null || !compare(baseline, result.report, result.execution).ok);
});
