import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

export const identity = test => JSON.stringify([test.file, test.name]);

export function compare(baseline, report, execution) {
    const errors = [];
    const known = [], added = [], resolved = [], removed = [], ignored = [], changedErrors = [];
    if (!baseline || baseline.schema !== 1 || !Array.isArray(baseline.tests)
        || !Array.isArray(baseline.failures) || !baseline.tests.length
        || baseline.expectedTotal !== baseline.tests.length
        || baseline.tests.some(test => typeof test.file !== 'string' || !test.file
            || typeof test.name !== 'string' || !test.name)) {
        throw new Error('Invalid baseline');
    }
    const original = new Set(baseline.tests.map(identity));
    const failed = new Map(baseline.failures.map(test => [identity(test), test]));
    if (original.size !== baseline.tests.length || failed.size !== baseline.failures.length
        || [...failed.keys()].some(key => !original.has(key))) throw new Error('Invalid baseline identities');
    if (!report || !Array.isArray(report.tests) || !Number.isInteger(report.total)
        || !Number.isInteger(report.failed) || !Number.isInteger(report.passed)
        || !Number.isInteger(report.pending)) throw new Error('Invalid report');
    if (!execution || ![0, 1].includes(execution.exitCode) || execution.signal || execution.spawnError) {
        errors.push('Execution failed or status missing');
    }
    if (!Array.isArray(execution?.validationErrors) || execution.validationErrors.length) {
        errors.push('Execution report generation failed or diagnostics missing');
    }
    const runtime = report.runtime;
    if (!runtime || runtime.schema !== 1 || runtime.started !== true || runtime.finalized !== true
        || !['passed', 'failed'].includes(runtime.reason) || runtime.processTimeout !== false
        || !Number.isInteger(runtime.expectedModules) || runtime.expectedModules <= 0
        || runtime.completedModules !== runtime.expectedModules
        || runtime.unhandledErrors !== 0 || runtime.moduleErrors !== 0) {
        errors.push('Global, asynchronous, collection, interrupted or incomplete execution');
    }
    const current = new Map();
    for (const test of report.tests) {
        if (typeof test.file !== 'string' || !test.file || typeof test.name !== 'string' || !test.name
            || !['passed', 'failed', 'pending', 'skipped', 'todo', 'disabled'].includes(test.status)) {
            throw new Error('Invalid test entry');
        }
        const key = identity(test);
        if (current.has(key)) throw new Error('Duplicate test identity');
        current.set(key, test);
        if (test.status === 'failed') {
            if (failed.has(key)) {
                known.push(test);
                const expected = failed.get(key).errorContains;
                if (expected && (typeof test.error !== 'string' || !test.error.includes(expected))) changedErrors.push(test);
            } else added.push(test);
        } else if (test.status !== 'passed') ignored.push(test);
    }
    for (const [key, test] of current) {
        if (failed.has(key) && test.status === 'passed') resolved.push(test);
    }
    for (const key of original) if (!current.has(key)) removed.push(JSON.parse(key));
    const counts = [...current.values()].reduce((counts, test) => {
        counts[test.status === 'passed' ? 'passed' : test.status === 'failed' ? 'failed' : 'pending']++;
        return counts;
    }, { passed: 0, failed: 0, pending: 0 });
    if (report.total !== current.size || report.passed !== counts.passed
        || report.failed !== counts.failed || report.pending !== counts.pending) errors.push('Incomplete or inconsistent report');
    if (report.total < baseline.tests.length) errors.push('Unexpected test count reduction');
    if (execution?.exitCode !== (counts.failed ? 1 : 0)) errors.push('Exit status contradicts test results');
    if (runtime?.reason !== (counts.failed ? 'failed' : 'passed')) errors.push('Lifecycle contradicts assertions');
    if (added.length) errors.push('New failures');
    if (resolved.length) errors.push('Resolved failures require reviewed baseline reconciliation');
    if (removed.length) errors.push('Tests removed');
    if (ignored.length) errors.push('Tests ignored');
    if (changedErrors.length) errors.push('Known failure changed error');
    return { ok: errors.length === 0, errors, known, added, resolved, removed, ignored, changedErrors, counts };
}

export function inspectFiles(baselinePath, reportPath, executionPath) {
    const rawBaseline = readFileSync(baselinePath, 'utf8');
    const baseline = JSON.parse(rawBaseline.replace(/^\uFEFF/, ''));
    const report = JSON.parse(readFileSync(reportPath, 'utf8'));
    const execution = JSON.parse(readFileSync(executionPath, 'utf8'));
    return { ...compare(baseline, report, execution), provenance: {
        baselineSourceCommit: baseline.sourceCommit ?? null,
        baselineSha256: createHash('sha256').update(rawBaseline).digest('hex'),
        testedCommit: execution.testedCommit ?? null,
    } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    try {
        const result = inspectFiles(...process.argv.slice(2, 5));
        const json = JSON.stringify(result, null, 2);
        if (process.argv[5]) writeFileSync(process.argv[5], json);
        console.log(json);
        process.exitCode = result.ok ? 0 : 1;
    } catch (error) {
        const result = { ok: false, errors: ['Validation unavailable: ' + error.message] };
        if (process.argv[5]) writeFileSync(process.argv[5], JSON.stringify(result, null, 2));
        console.error(result);
        process.exitCode = 1;
    }
}
