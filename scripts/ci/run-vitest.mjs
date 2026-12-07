import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const relative = filename => path.relative(root, filename).split(path.sep).join('/');
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');

function functionalFiles(directory) {
    return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
        const filename = path.join(directory, entry.name);
        return entry.isDirectory() ? functionalFiles(filename)
            : filename.endsWith('.js') && !filename.endsWith('.test.js') ? [relative(filename)] : [];
    });
}

function publishCoverage(rawDirectory, directory) {
    const summary = JSON.parse(readFileSync(path.join(rawDirectory, 'coverage-summary.json'), 'utf8'));
    const normalized = { total: summary.total };
    for (const [filename, metrics] of Object.entries(summary)) {
        if (filename === 'total') continue;
        const name = relative(filename);
        if ((!name.startsWith('js/') && name !== 'sw.js') || name.endsWith('.test.js')) throw new Error('Unexpected coverage module');
        normalized[name] = metrics;
    }
    const expected = [...functionalFiles(path.join(root, 'js')), 'sw.js'].sort();
    const actual = Object.keys(normalized).filter(name => name !== 'total').sort();
    if (JSON.stringify(expected) !== JSON.stringify(actual)) throw new Error('Incomplete coverage denominator');
    mkdirSync(path.join(directory, 'coverage'), { recursive: true });
    writeFileSync(path.join(directory, 'coverage', 'coverage-summary.json'), JSON.stringify(normalized, null, 2));
    const metrics = ['lines', 'functions', 'branches', 'statements'];
    const rows = Object.entries(normalized).map(([name, data]) =>
        '<tr><th>' + escape(name) + '</th>' + metrics.map(metric =>
            '<td>' + escape(data[metric].covered) + '/' + escape(data[metric].total)
            + ' (' + escape(data[metric].pct) + '%)</td>').join('') + '</tr>');
    writeFileSync(path.join(directory, 'coverage', 'index.html'),
        '<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>Cobertura</title>'
        + '<h1>Cobertura dos módulos funcionais</h1><p>Métricas da execução, incluindo módulos sem execução. Sem código-fonte.</p>'
        + '<table border="1"><thead><tr><th>Módulo</th><th>Linhas</th><th>Funções</th><th>Branches</th><th>Statements</th></tr></thead>'
        + '<tbody>' + rows.join('') + '</tbody></table></html>');
}

export function runVitest({ directory, config, coverage = true }) {
    mkdirSync(directory, { recursive: true });
    const scratch = mkdtempSync(path.join(tmpdir(), 'quality-vitest-'));
    const raw = path.join(scratch, 'tests.json');
    const runtime = path.join(scratch, 'runtime.json');
    const rawCoverage = path.join(scratch, 'coverage');
    const args = [path.join(root, 'node_modules/vitest/vitest.mjs'), 'run',
        '--reporter=json', '--reporter=' + path.join(root, 'scripts/ci/runtime-reporter.mjs'),
        '--outputFile=' + raw];
    if (config) args.push('--config=' + config);
    if (coverage) args.push('--coverage.enabled', '--coverage.provider=v8',
        '--coverage.reportOnFailure', '--coverage.include=js/**/*.js', '--coverage.include=sw.js',
        '--coverage.exclude=**/*.test.js', '--coverage.reporter=json-summary',
        '--coverage.reportsDirectory=' + rawCoverage);
    const result = spawnSync(process.execPath, args, {
        cwd: root, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024, timeout: 600000,
        env: { ...process.env, CI_RUNTIME_REPORT: runtime },
    });
    const execution = { exitCode: result.status ?? 2, signal: result.signal,
        spawnError: result.error?.code ?? null, validationErrors: [],
        testedCommit: process.env.CI_TESTED_SHA || null };
    try {
        const report = JSON.parse(readFileSync(raw, 'utf8'));
        const lifecycle = JSON.parse(readFileSync(runtime, 'utf8'));
        const tests = report.testResults.flatMap(suite => suite.assertionResults.map(test => ({
            file: relative(suite.name), name: test.fullName, status: test.status,
            error: (test.failureMessages?.[0] || '').replace(/\u001b\[[0-9;]*m/g, '').split(String.fromCharCode(10))[0],
        })));
        writeFileSync(path.join(directory, 'vitest.json'), JSON.stringify({
            total: report.numTotalTests, passed: report.numPassedTests,
            failed: report.numFailedTests, pending: report.numPendingTests,
            runtime: lifecycle, tests,
        }, null, 2));
        if (coverage) publishCoverage(rawCoverage, directory);
        console.log(JSON.stringify({ total: report.numTotalTests, passed: report.numPassedTests, failed: report.numFailedTests }));
    } catch (error) {
        execution.validationErrors.push(error.message.replaceAll(root, '[source]'));
        writeFileSync(path.join(directory, 'report-error.txt'), 'Quality report unavailable: ' + error.name);
        console.error((result.stderr || '').slice(0, 4000));
    } finally {
        writeFileSync(path.join(directory, 'execution.json'), JSON.stringify(execution));
        rmSync(scratch, { recursive: true, force: true });
    }
    return execution.exitCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    process.exitCode = runVitest({ directory: process.argv[2] || '/results' });
}
