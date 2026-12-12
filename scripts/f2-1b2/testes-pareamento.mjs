// Testes do pareamento e do manifesto (F2.1b.2a). Somente dados sintéticos e os arquivos públicos de migrations.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { VERSAO_NORMALIZADOR } from './normalizador-sql.mjs';
import { jsonCanonico, manifestoLocal, pareamento, resumoPublico, principal } from './pareamento.mjs';

const MANIFESTO_VERSIONADO = 'docs/F2.1b.2a-manifesto-migrations.json';

function dirSintetico(arquivos) {
    const d = mkdtempSync(join(tmpdir(), 'f2-1b2a-'));
    for (const [n, c] of Object.entries(arquivos)) writeFileSync(join(d, n), c);
    return d;
}

test('jsonCanonico: chaves ordenadas, LF, newline final, estável', () => {
    const a = jsonCanonico({ b: 1, a: { d: [3, { y: 1, x: 2 }], c: null } });
    const b = jsonCanonico({ a: { c: null, d: [3, { x: 2, y: 1 }] }, b: 1 });
    assert.equal(a, b);
    assert.ok(a.endsWith('\n') && !a.includes('\r'));
    assert.ok(a.indexOf('"a"') < a.indexOf('"b"'));
});

test('pareamento sintético: níveis, nomes, versões e classes', () => {
    const d = dirSintetico({
        '20260101000000_a.sql': 'create table a(x int);\nupdate a set x = 1;\n',
        '20260101000001_b.sql': 'create table b(x int); -- c\n',
        '20260101000002_c.sql': 'create table c(x int);\n',
        '20260101000003_dup.sql': 'create table c(x int);\n',
    });
    try {
        const hist = { migrations: [
            { version: '20260101000000', name: 'a', statements: ['create table a(x int)', 'update a set x = 1'] },
            { version: '20269999000000', name: 'b', statements: ['create table b(x int)'] },
            { version: '20260101000002', name: 'c', statements: ['create table c(y int)'] },
            { version: '20260909000000', name: 'sem_par', statements: ['create table z(x int)'] },
        ] };
        const r = pareamento(d, hist);
        const p = Object.fromEntries(r.pares.map(x => [x.nome, x]));
        assert.equal(p.a.classificacao, 'identico_L1'); assert.equal(p.a.versao_igual, true);
        assert.equal(p.b.classificacao, 'identico_L2'); assert.equal(p.b.versao_igual, false); // versão diferente é sinalizada
        assert.equal(p.c.classificacao, 'diferente');
        assert.equal(p.sem_par.classificacao, 'sem_correspondencia_entre_comparaveis');
        assert.deepEqual(r.duplicados_locais_L0, [['20260101000002_c.sql', '20260101000003_dup.sql']]);
        assert.equal(r.resumo.arquivos_nao_comparaveis, 0);
        assert.ok(!JSON.stringify(r).includes('"equivalente"'));
        assert.match(r.teto_de_afirmacao, /efeito nao comprovado/);
    } finally { rmSync(d, { recursive: true, force: true }); }
});

test('resumo público contém só contagens e categorias, sem nomes, versões ou SQL', () => {
    const d = dirSintetico({ '20260101000000_segredo_nome.sql': 'create table tabela_privada(x int);' });
    try {
        const r = pareamento(d, { migrations: [{ version: '20260101000000', name: 'segredo_nome', statements: ['create table tabela_privada(x int)'] }] });
        const t = JSON.stringify(resumoPublico(r));
        assert.ok(!t.includes('segredo_nome') && !t.includes('tabela_privada') && !t.includes('20260101000000'));
        assert.equal(r.resumo.por_classificacao.identico_L1, 1);
    } finally { rmSync(d, { recursive: true, force: true }); }
});

test('determinismo: resultado.json idêntico em duas execuções; metadados variáveis só em execucao.json', () => {
    const d = dirSintetico({ '20260101000000_a.sql': 'select 1;\n' });
    const s1 = mkdtempSync(join(tmpdir(), 'f2-1b2a-s1-')), s2 = mkdtempSync(join(tmpdir(), 'f2-1b2a-s2-'));
    const log = console.log; console.log = () => {};
    try {
        principal(['--migracoes', d, '--saida', s1, '--commit', 'abc']);
        principal(['--migracoes', d, '--saida', s2, '--commit', 'abc']);
    } finally { console.log = log; }
    try {
        const r1 = readFileSync(join(s1, 'resultado.json'), 'utf8'), r2 = readFileSync(join(s2, 'resultado.json'), 'utf8');
        assert.equal(r1, r2);
        assert.ok(!/inicio_utc|fim_utc|"node"|duracao|pid/.test(r1), 'resultado determinístico não pode conter campos variáveis');
        const e = JSON.parse(readFileSync(join(s1, 'execucao.json'), 'utf8'));
        assert.ok(e.inicio_utc && e.fim_utc && e.node && e.sha256_resultado);
        assert.deepEqual(readdirSync(s1).sort(), ['execucao.json', 'resultado.json', 'resumo-publico.json']);
    } finally { for (const x of [d, s1, s2]) rmSync(x, { recursive: true, force: true }); }
});

test('argumentos inválidos, repetidos ou desconhecidos são recusados', () => {
    assert.throws(() => principal(['--migracoes', 'a', '--migracoes', 'b']));
    assert.throws(() => principal(['--x', 'a']));
    assert.throws(() => principal(['--migracoes']));
    assert.throws(() => principal(['migracoes', 'a']));
});

test('migrations reais: todas normalizam, L0 estável entre execuções, manifesto versionado preservado', () => {
    const a = manifestoLocal('supabase/migrations'), b = manifestoLocal('supabase/migrations');
    assert.deepEqual(a, b);
    assert.ok(a.length >= 20);
    for (const m of a) assert.equal(m.normalizacao, 'ok', m.arquivo);
    const versionado = JSON.parse(readFileSync(MANIFESTO_VERSIONADO, 'utf8'));
    const atual = new Map(a.map(m => [m.arquivo, m]));
    for (const antigo of versionado.arquivos_locais) {
        assert.ok(atual.has(antigo.arquivo), 'migration versionada removida ou renomeada: ' + antigo.arquivo);
        const novo = atual.get(antigo.arquivo);
        // L0/bytes/nome/versão são sempre imutáveis; L1/L2/avisos só se comparam sob a mesma versão do normalizador (R04).
        for (const k of ['arquivo', 'versao', 'nome', 'bytes', 'sha256_L0', 'bom', 'fim_de_linha']) assert.deepEqual(novo[k], antigo[k], `migration alterada após o manifesto (${k}): ` + antigo.arquivo);
        if (versionado.versao_normalizador === VERSAO_NORMALIZADOR) assert.deepEqual(novo, antigo, 'normalização divergente na mesma versão: ' + antigo.arquivo);
    }
});

test('cópia perturbada só por comentário e espaço: idêntica em L2, diferente em L0 e L1', async () => {
    const { comparar } = await import('./normalizador-sql.mjs');
    for (const f of readdirSync('supabase/migrations').filter(x => x.endsWith('.sql')).slice(0, 5)) {
        const t = readFileSync(join('supabase/migrations', f), 'utf8');
        assert.equal(comparar(t, t).status, 'identico_L0');
        assert.equal(comparar(t, t + '\n-- comentario sintetico\n').status, 'identico_L2', f);
        assert.equal(comparar(t, t + '\nselect 1;\n').status, 'diferente', f);
    }
});
