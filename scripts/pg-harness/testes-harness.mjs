// Testes do PRÓPRIO harness (falhas de infraestrutura, catálogo, isolamento entre execuções, timeouts, limpeza).
// Uso: npm run test:pg:harness  (requer Docker; usa PostgreSQL descartável)
import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {chmodSync, mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import * as H from './harness.mjs';
import {ErroCatalogo, executarLista, validarCatalogo} from './executar.mjs';
import {classificar, temTransacaoPropria} from './replay-historico.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const NODE = process.execPath;
const saida = mkdtempSync(path.join(tmpdir(), 'pgh-saida-'));
const rodar = (script, args = [], env = {}) => spawnSync(NODE, [path.join(DIR, script), ...args], {encoding: 'utf8', timeout: 180000, env: {...process.env, OSTERIA_PG_SAIDA: saida, ...env}});
const relatorio = nome => JSON.parse(readFileSync(path.join(saida, nome), 'utf8'));
const pausa = ms => new Promise(r => setTimeout(r, ms));
const idsNoDocker = () => spawnSync('docker', ['ps', '-a', '--filter', 'label=osteria.f4=harness', '--format', '{{.Label "osteria.run"}}'], {encoding: 'utf8'}).stdout.split('\n').filter(Boolean);

// ---------- P2: comandos com limite de tempo ----------
test('comando(): expira, reporta falha de execução e status não zero', () => {
    const lento = H.comando('sleep', ['5'], {timeoutMs: 200});
    assert.equal(lento.expirou, true); assert.equal(lento.ok, false); assert.match(lento.erro, /tempo esgotado/);
    assert.equal(H.comando('binario-que-nao-existe-xyz', []).ok, false);
    assert.equal(H.comando('sh', ['-c', 'exit 3']).status, 3);
    assert.equal(H.comando('echo', ['oi']).ok, true);
});

test('daemon indisponível: falha de infraestrutura registrada, saída 2, sem sobras', () => {
    const r = rodar('executar.mjs', ['--so=H0-1-versao-e-isolamento'], {DOCKER_HOST: 'tcp://127.0.0.1:9'});
    assert.equal(r.status, 2, r.stderr);
    const rel = relatorio('relatorio.json');
    assert.equal(rel.status, 'falha_de_infraestrutura'); assert.match(rel.erro, /Docker indisponível/);
    const rp = rodar('replay-historico.mjs', [], {DOCKER_HOST: 'tcp://127.0.0.1:9'});
    assert.equal(rp.status, 13);
    assert.equal(relatorio('replay-historico.json').status, 'falha_de_infraestrutura');
});

test('comando Docker travado e saída inesperada: tempo esgotado / erro claro', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pgh-fake-'));
    const travado = path.join(dir, 'docker-travado'); writeFileSync(travado, '#!/bin/sh\nexec sleep 30\n'); chmodSync(travado, 0o755);
    const t0 = Date.now();
    const r = rodar('executar.mjs', ['--so=H0-1-versao-e-isolamento'], {OSTERIA_PG_DOCKER_BIN: travado, OSTERIA_PG_DOCKER_MS: '400'});
    assert.equal(r.status, 2, r.stderr); assert.ok(Date.now() - t0 < 20000, 'não pode esperar o comando travado');
    assert.match(relatorio('relatorio.json').erro, /tempo esgotado/);
    const lixo = path.join(dir, 'docker-lixo'); writeFileSync(lixo, '#!/bin/sh\necho lixo\n'); chmodSync(lixo, 0o755);
    const r2 = rodar('executar.mjs', ['--so=H0-1-versao-e-isolamento'], {OSTERIA_PG_DOCKER_BIN: lixo});
    assert.equal(r2.status, 2, r2.stderr);
    assert.match(relatorio('relatorio.json').erro, /Saída inesperada/);
});

test('limpeza não comprovada quando o Docker não responde (não afirma sucesso)', () => {
    const r = spawnSync(NODE, ['-e', `import('${path.join(DIR, 'harness.mjs')}').then(h => { const x = h.restantesPorExecucao({id: 'inexistente'}); const e = h.removerExecucao('inexistente'); console.log(JSON.stringify({c: x.comprovada, ok: e.ok})); })`],
        {encoding: 'utf8', env: {...process.env, DOCKER_HOST: 'tcp://127.0.0.1:9', OSTERIA_PG_DOCKER_MS: '1500'}});
    assert.deepEqual(JSON.parse(r.stdout.trim()), {c: false, ok: false});
});

// ---------- P3: catálogo e seleção ----------
test('catálogo: duplicados, divergência do esperado e seleção inválida são rejeitados', () => {
    const ok = id => ({id, titulo: id, executar: async () => {}});
    assert.throws(() => validarCatalogo([ok('a'), ok('a')]), ErroCatalogo);
    assert.throws(() => validarCatalogo([ok('a')], {esperado: ['a', 'b']}), /faltando: b/);
    assert.throws(() => validarCatalogo([ok('a'), ok('c')], {esperado: ['a']}), /extra: c/);
    assert.throws(() => validarCatalogo([ok('a')], {selecao: []}), /vazia/);
    assert.throws(() => validarCatalogo([ok('a')], {selecao: ['x']}), /inexistentes/);
    assert.throws(() => validarCatalogo([ok('a')], {selecao: ['a', 'a']}), /duplicados em --so/);
    assert.throws(() => validarCatalogo([{id: 'a'}]), /mal formado/);
    assert.deepEqual(validarCatalogo([ok('a'), ok('b')], {esperado: ['a', 'b']}), ['a', 'b']);
});

test('CLI: --so inválido, vazio ou duplicado sai com 3 sem iniciar o Docker', () => {
    const antes = idsNoDocker().length;
    for (const a of ['--so=nao-existe', '--so=', '--so', '--so=H0-1-versao-e-isolamento,H0-1-versao-e-isolamento']) {
        const r = rodar('executar.mjs', [a]);
        assert.equal(r.status, 3, `${a}: ${r.stdout}${r.stderr}`);
    }
    assert.equal(idsNoDocker().length, antes);
});

// ---------- P4: replay ----------
test('replay: classificação e detecção de transação própria', () => {
    const m = r => ({resultado: r});
    assert.equal(classificar([m('aplicada'), m('aplicada')]), 'aprovado_integral');
    assert.equal(classificar([m('aplicada'), m('falhou')]), 'parcial');
    assert.equal(classificar([m('falhou'), m('falhou')]), 'reprovado');
    assert.equal(classificar([]), 'reprovado');
    assert.equal(temTransacaoPropria('BEGIN;\nselect 1;\nCOMMIT;'), true);
    assert.equal(temTransacaoPropria('create function f() returns void as $$ begin\n perform 1; end; $$ language plpgsql;'), false);
    assert.equal(temTransacaoPropria('-- begin;\nselect 1;'), false);
});

// ---------- P5: isolamento após timeout, com banco real ----------
test('timeout de experimento: cancela, isola o próximo e interrompe quando não há garantia', async () => {
    const banco = await H.iniciarBanco();
    const obs = await H.conectar(banco, 'observador');
    try {
        const semNeg = {id: 'X-sem-negativo', titulo: 't', executar: async ctx => { await ctx.conectar('a'); }};
        const negFalso = {id: 'X-negativo-nao-detectado', titulo: 't', executar: async ctx => { ctx.negativo('defeito não detectado', false); }};
        let tardiaConectou = false;
        const preso = {id: 'X-preso-no-lock', titulo: 't', executar: async ctx => {
            const a = await ctx.conectar('A'), b = await ctx.conectar('B');
            await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-12-01']);
            await b.query('begin');
            setTimeout(() => { ctx.conectar('tardia').then(() => { tardiaConectou = true; }, () => {}); }, 1200); // operação atrasada
            await b.query(H.SQL_TRAVAR_DATA, ['2099-12-01']);      // fica esperando para sempre
        }};
        const seguinte = {id: 'X-seguinte', titulo: 't', executar: async ctx => {
            const c = await ctx.conectar('C'); await c.query('create table t (i int)'); await c.query('insert into t values (1)');
            ctx.negativo('ok', (await c.query('select count(*)::int n from t')).rows[0].n === 1);
        }};
        const res = await executarLista([semNeg, negFalso, preso, seguinte], {banco, observador: obs, testeMs: 900});
        const por = Object.fromEntries(res.map(r => [r.id, r]));
        assert.equal(por['X-sem-negativo'].resultado, 'reprovado'); assert.match(por['X-sem-negativo'].erro, /sem cenário negativo/);
        assert.equal(por['X-negativo-nao-detectado'].resultado, 'reprovado');
        assert.equal(por['X-preso-no-lock'].resultado, 'reprovado'); assert.equal(por['X-preso-no-lock'].tempoEsgotado, true);
        assert.equal(por['X-seguinte'].resultado, 'aprovado');
        await pausa(1500);
        assert.equal(tardiaConectou, false, 'operação atrasada do teste encerrado não pode abrir conexão');
        // sem garantia: promessa que nunca termina e que não depende do banco
        const eterno = {id: 'X-eterno', titulo: 't', executar: () => new Promise(() => {})};
        await assert.rejects(executarLista([eterno], {banco, observador: obs, testeMs: 300, gracaMs: 300}), e => e instanceof H.ExecucaoInterrompida);
        // conexão fora do controle do harness
        let intruso;
        const furtivo = {id: 'X-furtivo', titulo: 't', executar: async ctx => {
            intruso = new pg.Client(H.opcoesConexao(banco, 'intruso')); intruso.on('error', () => {}); await intruso.connect();
            ctx.negativo('n', true);
        }};
        await assert.rejects(executarLista([furtivo], {banco, observador: obs}), /fora do controle/);
        try { await intruso.end(); } catch {}
    } finally { try { await obs.end(); } catch {} H.encerrarBanco(banco); }
});

// ---------- P1: isolamento entre execuções e limpeza segura ----------
test('limpeza de uma execução não afeta outra (mesmo processo)', async () => {
    const a = await H.iniciarBanco(), b = await H.iniciarBanco();
    try {
        assert.notEqual(a.id, b.id);
        const ra = H.encerrarBanco(a);
        assert.equal(ra.ok, true); assert.equal(ra.comprovada, true);
        const cb = await H.conectar(b, 'vivo'); assert.equal((await cb.query('select 1 as n')).rows[0].n, 1); await cb.end();
        const o = H.limparRecursos({orfaos: true});                       // padrão: nada recente/ativo é removido
        assert.equal(o.removidas.length, 0); assert.ok(o.mantidas.some(m => m.id === b.id));
        const o2 = H.limparRecursos({orfaos: true, idadeMinMs: 0});       // mesmo com idade 0, dono vivo é preservado
        assert.equal(o2.removidas.length, 0); assert.ok(o2.mantidas.some(m => m.id === b.id && m.motivo === 'dono-ativo'));
        assert.equal(H.restantesPorExecucao(a).restantes, 0);
    } finally { H.encerrarBanco(); }
    assert.equal(H.restantesPorExecucao(b).restantes, 0);
});

test('limpar.mjs: exige modo explícito; órfão de processo morto é removido sem tocar execução ativa', async () => {
    assert.equal(rodar('limpar.mjs').status, 2);
    const filhos = [];
    const iniciar = () => new Promise((resolve, reject) => {
        const p = spawn(NODE, [path.join(DIR, '_filho-lento.mjs')], {env: process.env});
        let buf = ''; p.stdout.on('data', d => { buf += d; const m = buf.match(/ID=([0-9a-f]+)/); if (m) resolve({p, id: m[1], saida: () => buf}); });
        p.on('error', reject); p.on('exit', c => { if (!buf.includes('ID=')) reject(new Error('filho saiu cedo: ' + c)); });
    });
    const [f1, f2] = await Promise.all([iniciar(), iniciar()]); filhos.push(f1, f2);
    try {
        assert.ok(idsNoDocker().includes(f1.id) && idsNoDocker().includes(f2.id));
        // dono ativo: --orfaos com idade 0 não remove nenhuma das duas
        const r0 = rodar('limpar.mjs', ['--orfaos', '--idade-min=0']);
        assert.equal(r0.status, 0, r0.stderr); assert.equal(JSON.parse(r0.stdout).removidas.length, 0);
        // mata o processo 1 sem gancho: vira órfão e só ele é removido
        f1.p.kill('SIGKILL'); await new Promise(r => f1.p.on('exit', r));
        const r1 = rodar('limpar.mjs', ['--orfaos', '--idade-min=0']);
        assert.equal(r1.status, 0, r1.stderr);
        const j = JSON.parse(r1.stdout);
        assert.deepEqual(j.removidas.map(x => x.id), [f1.id]);
        assert.ok(idsNoDocker().includes(f2.id) && !idsNoDocker().includes(f1.id));
        // a execução 2 continua utilizável e encerra com limpeza comprovada
        const fim = new Promise(r => f2.p.on('exit', c => r(c)));
        f2.p.stdin.write('fim\n');
        assert.equal(await fim, 0); assert.match(f2.saida(), /LIMPEZA=ok/);
        assert.ok(!idsNoDocker().includes(f2.id));
    } finally { for (const f of filhos) try { f.p.kill('SIGKILL'); } catch {} H.limparRecursos({tudo: true}); }
});

test('replay interrompido por sinal registra status "interrompido" e remove o banco', async () => {
    const p = spawn(NODE, [path.join(DIR, 'replay-historico.mjs')], {env: {...process.env, OSTERIA_PG_SAIDA: saida}});
    const antes = new Set(idsNoDocker());
    const fim = new Promise(r => p.on('exit', (c, s) => r({c, s})));
    for (let i = 0; i < 200 && idsNoDocker().every(x => antes.has(x)); i++) await pausa(50);
    await pausa(300);
    p.kill('SIGTERM');
    const r = await fim;
    assert.ok(r.c === 130 || r.c === 12 || r.s === 'SIGTERM', JSON.stringify(r));
    assert.equal(relatorio('replay-historico.json').status, 'interrompido');
    assert.deepEqual(idsNoDocker().filter(x => !antes.has(x)), []);
});
