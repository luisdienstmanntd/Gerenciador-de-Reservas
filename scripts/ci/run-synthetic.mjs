import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

export const scripts = ['teste-qualidade-bi.mjs', 'teste-pagamento-direto.mjs', 'teste-cortesia.mjs'];

export function runScripts(execute = spawnSync) {
    const results = scripts.map(script => {
        const result = execute(process.execPath, ['scripts/' + script], { stdio: 'inherit' });
        return { script, exitCode: result.status, signal: result.signal ?? null, error: result.error?.code ?? null };
    });
    return { exitCode: results.some(result => result.exitCode !== 0 || result.signal || result.error) ? 1 : 0, results };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const result = runScripts();
    console.log(JSON.stringify(result));
    process.exitCode = result.exitCode;
}
