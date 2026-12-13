import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { verificarProveniencia } from './replay-catalogo.mjs';

// B03 com git REAL (repositórios temporários sintéticos). Exige o binário git: roda em `test:f2-1b2:diferencial`
// (runner com git). O gate `test:f2-1b2` roda em imagem sem git e cobre B03 com git falso e com git indisponível.
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function repoSintetico() {
    const dir = mkdtempSync(join(tmpdir(), 'f2-1b2b-git-'));
    git(dir, 'init', '-q'); mkdirSync(join(dir, 'scripts/f2-1b2'), { recursive: true }); mkdirSync(join(dir, 'supabase/migrations'), { recursive: true });
    writeFileSync(join(dir, 'scripts/f2-1b2/a.mjs'), 'x'); writeFileSync(join(dir, 'supabase/migrations/1.sql'), 'select 1;'); writeFileSync(join(dir, 'README.md'), 'a');
    git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'c1');
    return { dir, head: git(dir, 'rev-parse', 'HEAD') };
}

test('B03: commit informado igual ao HEAD limpo é VERIFICADO (git real)', () => {
    const r = repoSintetico();
    try {
        assert.deepEqual(verificarProveniencia({ commit: r.head, cwd: r.dir }), { estado: 'verificado', informado: r.head, verificado: r.head, alteracoes_locais: [] });
        assert.equal(verificarProveniencia({ commit: r.head.slice(0, 10), cwd: r.dir }).verificado, r.head, 'abreviação resolvida pelo git');
        assert.equal(verificarProveniencia({ commit: r.head, cwd: r.dir }).estado, 'verificado');
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('B03: divergência comprovada é recusada; commit inexistente também', () => {
    const r = repoSintetico();
    try {
        writeFileSync(join(r.dir, 'README.md'), 'b'); git(r.dir, 'commit', '-q', '-am', 'c2');
        assert.throws(() => verificarProveniencia({ commit: r.head, cwd: r.dir }), /diverg/);
        assert.throws(() => verificarProveniencia({ commit: 'f'.repeat(40), cwd: r.dir }), /diverg/);
        assert.throws(() => verificarProveniencia({ commit: 'nao-e-sha', cwd: r.dir }), /commit invalido/);
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('B03: alterações locais nos arquivos relevantes impedem declarar o commit; as irrelevantes não', () => {
    const r = repoSintetico();
    try {
        writeFileSync(join(r.dir, 'README.md'), 'irrelevante');
        assert.equal(verificarProveniencia({ commit: r.head, cwd: r.dir }).estado, 'verificado');
        writeFileSync(join(r.dir, 'scripts/f2-1b2/novo.mjs'), 'n');                        // não rastreado, relevante
        assert.throws(() => verificarProveniencia({ commit: r.head, cwd: r.dir }), /alteracoes locais/);
        const sem = verificarProveniencia({ cwd: r.dir });                                  // sem commit informado: registra, não declara
        assert.equal(sem.estado, 'com_alteracoes_locais'); assert.equal(sem.informado, null);
        assert.equal(sem.verificado, r.head); assert.deepEqual(sem.alteracoes_locais, ['scripts/f2-1b2/novo.mjs']);
        rmSync(join(r.dir, 'scripts/f2-1b2/novo.mjs'));
        mkdirSync(join(r.dir, 'scripts/f2-1b2/sub'), { recursive: true }); writeFileSync(join(r.dir, 'scripts/f2-1b2/sub/x.mjs'), 'x');   // diretório novo inteiro
        assert.deepEqual(verificarProveniencia({ cwd: r.dir }).alteracoes_locais, ['scripts/f2-1b2/sub/x.mjs'], 'lista arquivos, não só o diretório');
        rmSync(join(r.dir, 'scripts/f2-1b2/sub'), { recursive: true });
        writeFileSync(join(r.dir, 'supabase/migrations/1.sql'), 'select 2;');             // migration alterada
        assert.throws(() => verificarProveniencia({ commit: r.head, cwd: r.dir }), /alteracoes locais/);
        git(r.dir, 'checkout', '--', 'supabase/migrations/1.sql');
        assert.equal(verificarProveniencia({ commit: r.head, cwd: r.dir }).estado, 'verificado');
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

