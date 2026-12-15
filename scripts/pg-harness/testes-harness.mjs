// Testes do PRÓPRIO harness (falhas de infraestrutura, catálogo, isolamento entre execuções, timeouts, limpeza).
// Uso: npm run test:pg:harness  (requer Docker; usa PostgreSQL descartável)
import test, {after} from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {spawn, spawnSync} from 'node:child_process';
import {chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {hostname as os_hostname, tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import * as H from './harness.mjs';
import {ErroCatalogo, executarLista, validarCatalogo} from './executar.mjs';
import {classificar, decidirSaida, SAIDAS, statusFinal, STUBS, temTransacaoPropria} from './replay-historico.mjs';
import {executarReplayCompartilhado, LIMITES_REPLAY} from './replay-compartilhado.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const NODE = process.execPath;
const saida = mkdtempSync(path.join(tmpdir(), 'pgh-saida-'));
const rodar = (script, args = [], env = {}) => spawnSync(NODE, [path.join(DIR, script), ...args], {encoding: 'utf8', timeout: 180000, env: {...process.env, OSTERIA_PG_SAIDA: saida, ...env}});
const relatorio = nome => JSON.parse(readFileSync(path.join(saida, nome), 'utf8'));
const pausa = ms => new Promise(r => setTimeout(r, ms));
// H04: nenhum volume Docker novo pode sobrar ao fim do autoteste (cobre execução normal, falha na criação, falha durante a execução,
// sinal, timeout, falha de limpeza e reconstruções independentes). Volumes preexistentes são só observados, nunca removidos.
const volumesDocker = () => new Set(spawnSync('docker', ['volume', 'ls', '-q'], {encoding: 'utf8'}).stdout.split('\n').filter(Boolean));
const volumesInicio = volumesDocker();
after(() => {
    const novos = [...volumesDocker()].filter(v => !volumesInicio.has(v));
    assert.deepEqual(novos, [], 'o autoteste deixou volume(s) Docker novo(s)');
});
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
    // aprovação integral × com ressalvas; o modo estrito as distingue pelo código de saída
    assert.equal(statusFinal([m('aplicada')], []), 'aprovado_integral');
    assert.equal(statusFinal([m('aplicada')], ['x.sql']), 'aprovado_com_ressalvas');
    assert.equal(statusFinal([m('aplicada'), m('falhou')], ['x.sql']), 'parcial');
    assert.equal(decidirSaida('aprovado_integral', true), 0);
    assert.equal(decidirSaida('aprovado_com_ressalvas', false), 0);
    assert.equal(decidirSaida('aprovado_com_ressalvas', true), SAIDAS.ressalva_estrita);
    assert.equal(decidirSaida('interrompido', false), 12);
    assert.equal(temTransacaoPropria('BEGIN;\nselect 1;\nCOMMIT;'), true);
    assert.equal(temTransacaoPropria('create function f() returns void as $$ begin\n perform 1; end; $$ language plpgsql;'), false);
    assert.equal(temTransacaoPropria('-- begin;\nselect 1;'), false);
});


// ---------- H01 (S2-D22): integridade das 20 migrations históricas SEPARADA da cadeia incremental completa ----------
// Referência congelada: docs/S2.2-manifesto-migrations.json (nunca regenerado a partir dos arquivos atuais).
const RAIZ = path.resolve(DIR, '../..');
const MIGRACOES = path.join(RAIZ, 'supabase/migrations');
const MANIFESTO_S22 = JSON.parse(readFileSync(path.join(RAIZ, 'docs/S2.2-manifesto-migrations.json'), 'utf8'));
const RESSALVAS_AUTORIZADAS = ['20261021005822_corrigir_integridade_reservas_notificacoes.sql'];   // única ressalva transacional ratificada
const sha256hex = b => createHash('sha256').update(b).digest('hex');
const hashConjunto = lista => sha256hex(lista.map(x => `${x.sha256}  ${x.arquivo}`).join('\n'));
const inventario = dir => readdirSync(dir).filter(n => n.endsWith('.sql')).sort().map(arquivo => {
    const b = readFileSync(path.join(dir, arquivo)); return {arquivo, bytes: b.length, sha256: sha256hex(b)};
});
// Funções puras: devolvem a lista de problemas (vazia = íntegro).
function verificarHistorico(manifesto, atual) {
    const hist = manifesto.migrations, problemas = [];
    for (const h of hist) {
        const x = atual.find(a => a.arquivo === h.arquivo);
        if (!x) { problemas.push(`histórica removida ou renomeada: ${h.arquivo}`); continue; }
        if (x.sha256 !== h.sha256) problemas.push(`histórica modificada (SHA-256): ${h.arquivo}`);
        if (x.bytes !== h.bytes) problemas.push(`histórica modificada (tamanho): ${h.arquivo}`);
    }
    const prefixo = atual.slice(0, hist.length).map(a => a.arquivo);
    if (JSON.stringify(prefixo) !== JSON.stringify(hist.map(h => h.arquivo))) problemas.push('as históricas não são o prefixo, na ordem original, da cadeia');
    if (hashConjunto(atual.slice(0, hist.length)) !== manifesto.sha256Conjunto) problemas.push('hash do conjunto histórico divergente');
    return problemas;
}
function verificarCadeia({relatorio, atual, autorizadas = RESSALVAS_AUTORIZADAS}) {
    const problemas = [], ms = relatorio.migrations;
    if (ms.length !== atual.length) problemas.push(`quantidade: replay ${ms.length} ≠ inventário ${atual.length}`);
    if (JSON.stringify(ms.map(m => m.arquivo)) !== JSON.stringify(atual.map(a => a.arquivo))) problemas.push('nomes/ordem do replay diferem do inventário');
    for (const m of ms) {
        const a = atual.find(x => x.arquivo === m.arquivo);
        if (a && a.sha256 !== m.sha256) problemas.push(`SHA-256 divergente: ${m.arquivo}`);
        if (m.resultado !== 'aplicada') problemas.push(`não aplicada: ${m.arquivo}`);
    }
    if (relatorio.sha256Conjunto !== hashConjunto(atual)) problemas.push('hash do conjunto completo divergente');
    const proprias = ms.filter(m => m.transacao === 'propria_no_arquivo').map(m => m.arquivo);
    for (const f of proprias) if (!autorizadas.includes(f)) problemas.push(`ressalva transacional NOVA não autorizada: ${f}`);
    if (JSON.stringify(relatorio.ressalvasDeAtomicidade ?? []) !== JSON.stringify(proprias)) problemas.push('ressalvasDeAtomicidade inconsistente com as migrations');
    if (!['aprovado_integral', 'aprovado_com_ressalvas'].includes(relatorio.status)) problemas.push(`status inesperado: ${relatorio.status}`);
    return problemas;
}
const relatorioSintetico = atual => ({status: 'aprovado_com_ressalvas', sha256Conjunto: hashConjunto(atual),
    ressalvasDeAtomicidade: RESSALVAS_AUTORIZADAS.filter(f => atual.some(a => a.arquivo === f)),
    migrations: atual.map(a => ({arquivo: a.arquivo, sha256: a.sha256, resultado: 'aplicada',
        transacao: RESSALVAS_AUTORIZADAS.includes(a.arquivo) ? 'propria_no_arquivo' : 'envolvida_pelo_replay'}))});
const copiaTemporaria = () => {   // cópia descartável: os arquivos rastreados nunca são alterados nos testes negativos
    const d = mkdtempSync(path.join(tmpdir(), 'pgh-cadeia-')); mkdirSync(d, {recursive: true});
    for (const f of readdirSync(MIGRACOES).filter(n => n.endsWith('.sql'))) copyFileSync(path.join(MIGRACOES, f), path.join(d, f));
    return d;
};

test('H01: manifesto S2.2 e árvore atual — as 20 históricas íntegras e prefixo da cadeia', () => {
    assert.equal(MANIFESTO_S22.migrations.length, 20);
    assert.deepEqual(verificarHistorico(MANIFESTO_S22, inventario(MIGRACOES)), []);
});

test('H01 negativos (cópia descartável): histórica removida, modificada, renomeada ou fora de ordem é detectada', () => {
    let d = copiaTemporaria();
    try {
        const primeira = MANIFESTO_S22.migrations[3].arquivo;
        rmSync(path.join(d, primeira));
        assert.match(verificarHistorico(MANIFESTO_S22, inventario(d)).join(' | '), /removida ou renomeada/);
    } finally { rmSync(d, {recursive: true, force: true}); }
    d = copiaTemporaria();
    try {
        const alvo = path.join(d, MANIFESTO_S22.migrations[5].arquivo);
        writeFileSync(alvo, readFileSync(alvo, 'utf8') + '\n-- alterada\n');
        const pr = verificarHistorico(MANIFESTO_S22, inventario(d)).join(' | ');
        assert.match(pr, /modificada \(SHA-256\)/); assert.match(pr, /modificada \(tamanho\)/); assert.match(pr, /conjunto histórico divergente/);
    } finally { rmSync(d, {recursive: true, force: true}); }
    d = copiaTemporaria();
    try {
        const nome = MANIFESTO_S22.migrations[7].arquivo;
        renameSync(path.join(d, nome), path.join(d, nome.replace('_', '_x')));
        assert.match(verificarHistorico(MANIFESTO_S22, inventario(d)).join(' | '), /removida ou renomeada/);
    } finally { rmSync(d, {recursive: true, force: true}); }
    const atual = inventario(MIGRACOES), trocada = [...atual];
    [trocada[2], trocada[3]] = [trocada[3], trocada[2]];
    assert.match(verificarHistorico(MANIFESTO_S22, trocada).join(' | '), /prefixo, na ordem original/);
    assert.deepEqual(verificarHistorico(MANIFESTO_S22, atual), []);   // os arquivos reais continuam intactos
});

test('H01 cadeia: resultado válido com migrations adicionais NÃO falha por passar de 20; negativos do replay são detectados', () => {
    const real = inventario(MIGRACOES);
    assert.deepEqual(verificarCadeia({relatorio: relatorioSintetico(real), atual: real}), []);
    const extra = [...real, ...[1, 2, 3, 4, 5, 6].map(i => ({arquivo: `29990101${String(i).padStart(6, '0')}_sintetica_${i}.sql`, bytes: 10 + i, sha256: sha256hex('sintetica' + i)}))];
    assert.equal(extra.length, real.length + 6);
    assert.deepEqual(verificarCadeia({relatorio: relatorioSintetico(extra), atual: extra}), []);
    const clone = x => JSON.parse(JSON.stringify(x));
    const casos = {
        'migration incremental omitida': [r => { r.migrations.pop(); }, /quantidade/],
        'ordem diferente': [r => { [r.migrations[0], r.migrations[1]] = [r.migrations[1], r.migrations[0]]; }, /nomes\/ordem/],
        'hash divergente': [r => { r.migrations[4].sha256 = '0'.repeat(64); }, /SHA-256 divergente/],
        'falha de execução': [r => { r.migrations[10].resultado = 'falhou'; }, /não aplicada/],
        'nova ressalva inesperada': [r => { r.migrations[r.migrations.length - 1].transacao = 'propria_no_arquivo'; }, /ressalva transacional NOVA/],
        'conjunto divergente': [r => { r.sha256Conjunto = 'f'.repeat(64); }, /conjunto completo divergente/],
        'status reprovado': [r => { r.status = 'parcial'; }, /status inesperado/]
    };
    for (const [nome, [mut, re]] of Object.entries(casos)) {
        const r = clone(relatorioSintetico(real)); mut(r);
        assert.match(verificarCadeia({relatorio: r, atual: real}).join(' | '), re, nome);
    }
});


test('replay de referência: ordem, hashes, ressalva, modos informativo/estrito e limpeza', () => {
    const rodarReplay = estrito => {
        const destino = mkdtempSync(path.join(tmpdir(), 'pgh-replay-ref-'));
        const args = [path.join(DIR, 'replay-historico.mjs'), ...(estrito ? ['--estrito'] : [])];
        const r = spawnSync(NODE, args, {encoding: 'utf8', timeout: 180000,
            env: {...process.env, OSTERIA_PG_SAIDA: destino}});
        const rel = JSON.parse(readFileSync(path.join(destino, 'replay-historico.json'), 'utf8'));
        return {r, rel};
    };
    const informativo = rodarReplay(false), estrito = rodarReplay(true);
    assert.equal(informativo.r.status, 0, informativo.r.stderr);
    assert.equal(estrito.r.status, 14, estrito.r.stderr);
    const a = informativo.rel, b = estrito.rel;
    assert.equal(a.status, 'aprovado_com_ressalvas');
    assert.equal(b.status, a.status);
    assert.equal(a.limpeza.ok, true); assert.equal(a.limpeza.comprovada, true);
    assert.equal(b.limpeza.ok, true); assert.equal(b.limpeza.comprovada, true);
    const atual = inventario(MIGRACOES);                      // H01: inventário REAL da cadeia (sem número fixo)
    assert.deepEqual(verificarHistorico(MANIFESTO_S22, atual), []);
    assert.deepEqual(verificarCadeia({relatorio: a, atual}), []);
    assert.deepEqual(verificarCadeia({relatorio: b, atual}), []);
    assert.equal(a.migrations.length, atual.length);
    const arquivos = atual.map(x => x.arquivo);
    assert.deepEqual(a.migrations.map(m => m.arquivo), arquivos);
    const hashes = arquivos.map(arquivo => createHash('sha256').update(
        readFileSync(path.resolve(DIR, '../../supabase/migrations', arquivo))).digest('hex'));
    assert.deepEqual(a.migrations.map(m => m.sha256), hashes);
    assert.deepEqual(b.migrations.map(m => m.sha256), hashes);
    const proprias = a.migrations.filter(m => m.transacao === 'propria_no_arquivo');
    assert.deepEqual(proprias.map(m => m.arquivo), ['20261021005822_corrigir_integridade_reservas_notificacoes.sql']);
    assert.equal(proprias[0].resultado, 'aplicada');
    assert.deepEqual(a.ressalvasDeAtomicidade, [proprias[0].arquivo]);
    assert.ok(a.migrations.every(m => m.resultado === 'aplicada'));
    assert.equal(a.sha256Conjunto, b.sha256Conjunto);
    const campos = m => ({arquivo: m.arquivo, sha256: m.sha256, transacao: m.transacao,
        resultado: m.resultado, ...(m.codigo === undefined ? {} : {codigo: m.codigo}),
        ...(m.causa === undefined ? {} : {causa: m.causa}), ...(m.ressalva === undefined ? {} : {ressalva: m.ressalva})});
    assert.deepEqual(a.migrations.map(campos), b.migrations.map(campos));
    assert.equal(a.stubs.sha256, b.stubs.sha256);
});


test('replay compartilhado: transações, hashes, ordem, captura antes de fechar e limpeza', async () => {
    const chamadas = [];
    let fechada = false;
    const c = {
        async query(sql) {
            chamadas.push(['query', sql]);
            if (sql === 'select version() as v') return {rows: [{v: 'PostgreSQL sintético'}]};
            if (sql.startsWith('select count(*)::int n')) return {rows: [{n: 2}]};
            return {rows: []};
        },
        async end() { fechada = true; chamadas.push(['end']); }
    };
    const harness = {
        async iniciarBanco() { chamadas.push(['iniciar']); return {id: 'sintetico'}; },
        async conectar(banco, nome, opcoes) {
            assert.equal(nome, 'replay'); assert.deepEqual(opcoes, LIMITES_REPLAY);
            chamadas.push(['conectar', banco.id]); return c;
        },
        encerrarBanco(banco) { chamadas.push(['limpar', banco.id]); return {ok: true, comprovada: true, restantes: 0, erros: []}; }
    };
    const arquivos = ['001.sql', '002.sql'];
    const sqls = {'001.sql': 'select 1;', '002.sql': 'begin; select 2; commit;'};
    const hash = bytes => createHash('sha256').update(bytes).digest('hex');
    const migrations = [];
    const resultado = await executarReplayCompartilhado({
        arquivos, stubs: 'stubs sintéticos', lerSql: f => Buffer.from(sqls[f]), sha256: hash,
        detectarTransacaoPropria: sql => sql.includes('begin;'),
        resumirErro: m => String(m).split('\n')[0].slice(0, 160), migrations, harness,
        async onAntesDaLimpeza(conn, estado) {
            assert.equal(conn, c); assert.equal(fechada, false);
            assert.equal(estado.migrations, migrations);
            assert.equal(estado.tabelasPublicasAoFinal, 2);
            chamadas.push(['captura']);
        }
    });
    const queries = chamadas.filter(x => x[0] === 'query').map(x => x[1]);
    assert.deepEqual(queries, ['select version() as v', 'stubs sintéticos', 'begin', 'select 1;', 'commit',
        'begin; select 2; commit;', 'select count(*)::int n from information_schema.tables where table_schema = \'public\'']);
    assert.equal(migrations.length, 2);
    assert.deepEqual(migrations.map(m => m.arquivo), arquivos);
    assert.deepEqual(migrations.map(m => m.sha256), arquivos.map(f => hash(Buffer.from(sqls[f]))));
    assert.deepEqual(migrations.map(m => m.transacao), ['envolvida_pelo_replay', 'propria_no_arquivo']);
    assert.ok(migrations.every(m => m.resultado === 'aplicada'));
    assert.deepEqual(chamadas.slice(-3).map(x => x[0]), ['captura', 'end', 'limpar']);
    assert.equal(resultado.servidor, 'PostgreSQL sintético');
    assert.equal(resultado.replayCompleto, true);
    assert.equal(resultado.resultadoReplay, 'completo');
    assert.equal(resultado.captura.status, 'concluida');
    assert.equal(resultado.limpeza.ok, true);
    assert.equal(resultado.limpeza.tentada, true);
    assert.equal(resultado.limpeza.comprovada, true);
});

test('replay compartilhado: falha de migration faz rollback e segue com a próxima', async () => {
    const chamadas = [];
    const c = {
        async query(sql) {
            chamadas.push(sql);
            if (sql === 'select version() as v') return {rows: [{v: 'PostgreSQL sintético'}]};
            if (sql.startsWith('select count(*)::int n')) return {rows: [{n: 0}]};
            if (sql.includes('FALHA SINTÉTICA')) throw Object.assign(new Error('erro sintético\nlinha 2'), {code: '42P01'});
            return {rows: []};
        },
        async end() { chamadas.push('end'); }
    };
    const limpeza = {ok: true, comprovada: true, restantes: 0, erros: []};
    const harness = {iniciarBanco: async () => ({id: 'falha-sintetica'}),
        conectar: async () => c, encerrarBanco: () => {chamadas.push('limpar'); return limpeza;}};
    const migrations = [];
    let capturaExecutada = false;
    const r = await executarReplayCompartilhado({arquivos: ['falha.sql', 'depois.sql'], stubs: 'stubs',
        lerSql: f => f === 'falha.sql' ? 'BEGIN; FALHA SINTÉTICA; COMMIT;' : 'select 3;', sha256: x => createHash('sha256').update(x).digest('hex'),
        detectarTransacaoPropria: sql => /^\s*begin;/i.test(sql), resumirErro: m => String(m).split('\n')[0].slice(0, 160),
        migrations, harness, registrar: () => {}, onAntesDaLimpeza: async () => {capturaExecutada = true;}});
    assert.equal(migrations[0].resultado, 'falhou');
    assert.equal(migrations[0].codigo, '42P01');
    assert.equal(migrations[0].causa, 'erro sintético');
    assert.equal(migrations[0].ressalva, 'atomicidade por arquivo não garantida pelo replay; efeitos parciais possíveis, estado posterior incerto');
    assert.equal(migrations[1].resultado, 'aplicada');
    assert.ok(chamadas.includes('rollback'));
    assert.deepEqual(chamadas.slice(-2), ['end', 'limpar']);
    assert.equal(capturaExecutada, false);
    assert.equal(r.replayCompleto, false);
    assert.equal(r.resultadoReplay, 'incompleto');
    assert.deepEqual(r.captura, {status: 'nao_executada', motivo: 'replay_incompleto'});
    assert.equal(r.limpeza.tentada, true);
    assert.equal(r.limpeza.comprovada, true);
});

test('replay compartilhado: falha do gancho preserva diagnóstico diante de limpeza sem comprovação ou falha', async t => {
    for (const caso of [
        {nome: 'ausência de comprovação', retorno: {ok: false, comprovada: false, restantes: null, erros: ['daemon não confirmou ausência']}},
        {nome: 'rotina de limpeza lança', erro: new Error('docker indisponível')}
    ]) {
        await t.test(caso.nome, async () => {
            const chamadas = [];
            const c = {
                async query(sql) {
                    if (sql === 'select version() as v') return {rows: [{v: 'PostgreSQL sintético'}]};
                    if (sql.startsWith('select count(*)::int n')) return {rows: [{n: 1}]};
                    return {rows: []};
                },
                async end() {chamadas.push('end');}
            };
            const harness = {
                iniciarBanco: async () => ({id: 'captura-sintetica'}),
                conectar: async () => c,
                encerrarBanco: () => {
                    chamadas.push('limpar');
                    if (caso.erro) throw caso.erro;
                    return caso.retorno;
                }
            };
            await assert.rejects(executarReplayCompartilhado({
                arquivos: ['ok.sql'], stubs: 'stubs',
                lerSql: () => 'select 1;', sha256: x => createHash('sha256').update(x).digest('hex'),
                detectarTransacaoPropria: () => false, resumirErro: String,
                migrations: [], harness, registrar: () => {},
                async onAntesDaLimpeza() {throw new Error('captura falhou');}
            }), e => {
                assert.equal(e.message, 'captura falhou');
                assert.equal(e.limpeza.tentada, true);
                assert.equal(e.limpeza.comprovada, false);
                assert.equal(e.estadoReplay.replayCompleto, true);
                assert.equal(e.estadoReplay.captura.status, 'falhou');
                assert.equal(e.execucaoId, 'captura-sintetica');
                if (caso.erro) assert.match(e.limpeza.erros.join(' '), /docker indisponível/);
                else assert.deepEqual(e.limpeza.erros, ['daemon não confirmou ausência']);
                return true;
            });
            assert.deepEqual(chamadas, ['end', 'limpar']);
        });
    }
});

test('replay compartilhado em PostgreSQL descartável: gancho consulta catálogo antes do fechamento', async () => {
    const nome = `x6_catalogo_${process.pid}_${Date.now()}`;
    let conexaoFechada = false, capturaExecutada = false;
    const harness = {
        ...H,
        async conectar(...args) {
            const c = await H.conectar(...args), end = c.end.bind(c);
            c.end = async (...endArgs) => {conexaoFechada = true; return end(...endArgs);};
            return c;
        }
    };
    const resultado = await executarReplayCompartilhado({
        arquivos: ['sintetica.sql'], stubs: STUBS,
        lerSql: () => `create table public."${nome}" (id integer primary key);`,
        sha256: x => createHash('sha256').update(x).digest('hex'),
        detectarTransacaoPropria: temTransacaoPropria, resumirErro: m => String(m).split('\\n')[0],
        migrations: [], harness, registrar: () => {},
        async onAntesDaLimpeza(c, estado) {
            assert.equal(conexaoFechada, false);
            assert.equal(estado.replayCompleto, true);
            const r = await c.query('select table_name from information_schema.tables where table_schema = $1 and table_name = $2', ['public', nome]);
            assert.deepEqual(r.rows.map(x => x.table_name), [nome]);
            capturaExecutada = true;
        }
    });
    assert.equal(capturaExecutada, true);
    assert.equal(conexaoFechada, true);
    assert.equal(resultado.captura.status, 'concluida');
    assert.equal(resultado.limpeza.tentada, true);
    assert.equal(resultado.limpeza.comprovada, true);
    assert.equal(resultado.limpeza.restantes, 0);
    assert.deepEqual(H.restantesPorExecucao({id: resultado.execucaoId}), {comprovada: true, restantes: 0});
});

test('replay compartilhado em PostgreSQL descartável: falha do gancho ainda encerra e limpa', async () => {
    const nome = `x6_catalogo_falha_${process.pid}_${Date.now()}`;
    let conexaoFechada = false;
    const harness = {
        ...H,
        async conectar(...args) {
            const c = await H.conectar(...args), end = c.end.bind(c);
            c.end = async (...endArgs) => {conexaoFechada = true; return end(...endArgs);};
            return c;
        }
    };
    await assert.rejects(executarReplayCompartilhado({
        arquivos: ['sintetica.sql'], stubs: STUBS,
        lerSql: () => `create table public."${nome}" (id integer primary key);`,
        sha256: x => createHash('sha256').update(x).digest('hex'),
        detectarTransacaoPropria: temTransacaoPropria, resumirErro: m => String(m).split('\\n')[0],
        migrations: [], harness, registrar: () => {},
        async onAntesDaLimpeza(c, estado) {
            assert.equal(conexaoFechada, false);
            assert.equal(estado.replayCompleto, true);
            const r = await c.query('select table_name from information_schema.tables where table_schema = $1 and table_name = $2', ['public', nome]);
            assert.deepEqual(r.rows.map(x => x.table_name), [nome]);
            throw new Error('falha sintética do gancho');
        }
    }), e => {
        assert.equal(e.message, 'falha sintética do gancho');
        assert.equal(e.estadoReplay.captura.status, 'falhou');
        assert.equal(e.limpeza.tentada, true);
        assert.equal(e.limpeza.comprovada, true);
        assert.equal(e.limpeza.restantes, 0);
        assert.equal(e.execucaoId, e.estadoReplay.execucaoId);
        return true;
    });
    assert.equal(conexaoFechada, true);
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
    } finally { for (const f of filhos) { try { f.p.kill('SIGKILL'); } catch {} H.removerExecucao(f.id); } }
});

test('replay interrompido por sinal registra status "interrompido" e remove o banco', async () => {
    const p = spawn(NODE, [path.join(DIR, 'replay-historico.mjs')], {env: {...process.env, OSTERIA_PG_SAIDA: saida}});
    const antes = new Set(idsNoDocker());
    const fim = new Promise(r => p.on('exit', (c, s) => r({c, s})));
    for (let i = 0; i < 200 && idsNoDocker().every(x => antes.has(x)); i++) await pausa(50);
    await pausa(300);
    p.kill('SIGTERM');
    const r = await fim;
    assert.equal(r.c, 12, JSON.stringify(r));                      // contrato: interrompido = 12
    assert.equal(relatorio('replay-historico.json').status, 'interrompido');
    assert.deepEqual(idsNoDocker().filter(x => !antes.has(x)), []);
});

// ---------- P4.1: contrato de saída em sinais e tempo máximo ----------
const aparecerContenedor = async (antes) => { for (let i = 0; i < 300 && idsNoDocker().every(x => antes.has(x)); i++) await pausa(50); await pausa(300); };

test('experimentos interrompidos por sinal: relatório "interrompida", saída 4, banco removido', async () => {
    const antes = new Set(idsNoDocker());
    const p = spawn(NODE, [path.join(DIR, 'executar.mjs')], {env: {...process.env, OSTERIA_PG_SAIDA: saida}});
    const fim = new Promise(r => p.on('exit', (c, s) => r({c, s})));
    await aparecerContenedor(antes);
    p.kill('SIGTERM');
    const r = await fim;
    assert.equal(r.c, 4, JSON.stringify(r));
    assert.equal(relatorio('relatorio.json').status, 'interrompida');
    assert.deepEqual(idsNoDocker().filter(x => !antes.has(x)), []);
});

test('tempo máximo da execução: replay sai com 12 e experimentos com 4, ambos registrando e removendo o banco', () => {
    const antes = new Set(idsNoDocker());
    const rp = rodar('replay-historico.mjs', [], {OSTERIA_PG_EXECUCAO_MS: '100'});
    assert.equal(rp.status, 12, rp.stdout + rp.stderr);
    assert.equal(relatorio('replay-historico.json').status, 'interrompido');
    assert.equal(relatorio('replay-historico.json').motivo, 'tempo-maximo');
    const re = rodar('executar.mjs', [], {OSTERIA_PG_EXECUCAO_MS: '100'});
    assert.equal(re.status, 4, re.stdout + re.stderr);
    assert.equal(relatorio('relatorio.json').status, 'interrompida');
    assert.deepEqual(idsNoDocker().filter(x => !antes.has(x)), []);
});

// ---------- P2.1: falha de inicialização seguida de indisponibilidade do Docker ----------
test('falha na inicialização + Docker indisponível: limpeza NÃO é dada como comprovada e a evidência fica no relatório', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pgh-fake-'));
    const real = spawnSync('which', ['docker'], {encoding: 'utf8'}).stdout.trim();
    const flag = path.join(dir, 'morreu');
    const fake = path.join(dir, 'docker-instavel');
    // Após o `docker run` o "daemon" passa a falhar em tudo (inspect do IP, rm, ps, network rm).
    writeFileSync(fake, `#!/bin/sh
if [ -f "${flag}" ]; then echo "Cannot connect to the Docker daemon" >&2; exit 1; fi
if [ "$1" = run ]; then "${real}" "$@"; rc=$?; touch "${flag}"; exit $rc; fi
exec "${real}" "$@"
`); chmodSync(fake, 0o755);
    const antes = new Set(idsNoDocker());
    const r = rodar('executar.mjs', ['--so=H0-1-versao-e-isolamento'], {OSTERIA_PG_DOCKER_BIN: fake});
    assert.equal(r.status, 2, r.stdout + r.stderr);
    const rel = relatorio('relatorio.json');
    assert.equal(rel.status, 'falha_de_infraestrutura');
    assert.equal(rel.limpeza.ok, false); assert.equal(rel.limpeza.comprovada, false);
    assert.match(rel.execucaoId, /^[0-9a-f]{10}$/);
    assert.match(r.stderr, /LIMPEZA NÃO COMPROVADA — execute: node scripts\/pg-harness\/limpar.mjs --execucao=/);
    const rp = rodar('replay-historico.mjs', [], {OSTERIA_PG_DOCKER_BIN: fake});
    assert.equal(rp.status, 13);
    const sobrou = idsNoDocker().filter(x => !antes.has(x));
    assert.ok(sobrou.length >= 1, 'o recurso realmente ficou (por isso a limpeza não podia ser dada como comprovada)');
    for (const id of sobrou) assert.deepEqual(H.limparRecursos({execucao: id}).falhas, []);   // limpeza explícita com o Docker de volta
    assert.deepEqual(idsNoDocker().filter(x => !antes.has(x)), []);
});

// ---------- H04: volume anônimo da imagem ----------
test('H04: contêiner com o VOLUME da imagem não deixa volume anônimo após removerExecucao; volume preexistente é preservado', () => {
    const hex = () => 'hvol' + Math.random().toString(16).slice(2, 8);
    const id = hex(), idPuro = hex(), controle = `osteria-h04-controle-${hex()}`;
    const lab = i => ['--label', 'osteria.f4=harness', '--label', `osteria.run=${i}`];
    const anonimo = nome => JSON.parse(spawnSync('docker', ['inspect', '--format', '{{json .Mounts}}', nome], {encoding: 'utf8'}).stdout)
        .filter(m => m.Type === 'volume').map(m => m.Name);
    const existe = v => spawnSync('docker', ['volume', 'inspect', v], {encoding: 'utf8'}).status === 0;
    let vPuro = [];
    try {
        assert.equal(H.comando('docker', ['volume', 'create', '--label', 'osteria.teste=h04-controle', controle]).ok, true);
        // Causa demonstrada: `docker rm -f` sem `-v` deixa o volume anônimo (comportamento anterior do harness).
        assert.equal(H.comando('docker', ['run', '-d', '--rm', '--name', `osteria-pg-${idPuro}`, ...lab(idPuro), '--entrypoint', 'sleep', H.IMAGEM.imagem, '300'], {timeoutMs: 60000}).ok, true);
        vPuro = anonimo(`osteria-pg-${idPuro}`); assert.equal(vPuro.length, 1);
        assert.equal(H.comando('docker', ['rm', '-f', `osteria-pg-${idPuro}`]).ok, true);
        assert.equal(existe(vPuro[0]), true, 'sem -v o volume permanece (causa do vazamento)');
        // Correção: removerExecucao remove o volume anônimo do PRÓPRIO contêiner e comprova.
        assert.equal(H.comando('docker', ['run', '-d', '--rm', '--name', `osteria-pg-${id}`, ...lab(id), '--entrypoint', 'sleep', H.IMAGEM.imagem, '300'], {timeoutMs: 60000}).ok, true);
        const v = anonimo(`osteria-pg-${id}`); assert.equal(v.length, 1);
        const r = H.removerExecucao(id);
        assert.deepEqual({ok: r.ok, comprovada: r.comprovada, restantes: r.restantes, erros: r.erros}, {ok: true, comprovada: true, restantes: 0, erros: []});
        assert.equal(existe(v[0]), false);
        assert.equal(existe(vPuro[0]), true, 'o volume de OUTRO contêiner não é tocado');
        assert.equal(existe(controle), true, 'volume preexistente preservado');
    } finally {
        H.removerExecucao(id); H.removerExecucao(idPuro);
        for (const v of vPuro) spawnSync('docker', ['volume', 'rm', v]);          // criado por este teste (nome exato)
        spawnSync('docker', ['volume', 'rm', controle]);
    }
});

// ---------- P1.1: órfãos só com morte comprovada ----------
test('decidirOrfao: preserva quando a propriedade não é verificável', () => {
    const base = {pid: 4242, host: 'h1', pidns: 'pid:[1]', criado: 1000};
    const o = {agora: 10 * 60000, idadeMinMs: 60000, hostLocal: 'h1', pidnsLocal: 'pid:[1]', existe: () => false};
    assert.deepEqual(H.decidirOrfao(base, o), {remover: true, motivo: 'orfa-comprovada'});
    assert.equal(H.decidirOrfao({...base, host: 'outro'}, o).motivo, 'host-diferente');
    assert.equal(H.decidirOrfao({...base, pidns: 'pid:[2]'}, o).motivo, 'namespace-pid-diferente-ou-desconhecido');
    assert.equal(H.decidirOrfao(base, {...o, pidnsLocal: 'desconhecido'}).motivo, 'namespace-pid-diferente-ou-desconhecido');
    for (const campo of ['pid', 'host', 'pidns', 'criado']) assert.equal(H.decidirOrfao({...base, [campo]: null}, o).motivo, 'metadados-incompletos');
    assert.equal(H.decidirOrfao(null, o).motivo, 'metadados-incompletos');
    assert.equal(H.decidirOrfao({...base, criado: 10 * 60000 - 1000}, o).motivo, 'recente');
    assert.equal(H.decidirOrfao(base, {...o, existe: () => true}).motivo, 'dono-ativo');
    assert.equal(H.decidirOrfao(base, {...o, existe: () => null}).motivo, 'morte-nao-comprovada');
});

test('limparRecursos --orfaos com recursos reais (redes sem contêiner e contêiner): só a morte comprovada é removida', () => {
    const morto = spawnSync('true', []).pid;                       // processo que já terminou
    const hex = () => 'teste' + Math.random().toString(16).slice(2, 7);
    const mk = (id, rotulos, comContenedor = false) => {
        const lab = Object.entries({'osteria.f4': 'harness', 'osteria.run': id, ...rotulos}).flatMap(([k, v]) => ['--label', `${k}=${v}`]);
        if (comContenedor) assert.equal(H.comando('docker', ['run', '-d', '--rm', '--name', `osteria-pg-${id}`, ...lab, '--entrypoint', 'sleep', H.IMAGEM.imagem, '300'], {timeoutMs: 60000}).ok, true);
        else assert.equal(H.comando('docker', ['network', 'create', '--internal', ...lab, `osteria-pgnet-${id}`], {timeoutMs: 30000}).ok, true);
    };
    const ok = {'osteria.host': os_hostname(), 'osteria.pidns': H.pidNamespace(), 'osteria.criado': String(Date.now() - 3600000)};
    const casos = {
        hostDiferente: [{...ok, 'osteria.pid': String(morto), 'osteria.host': 'outro-host'}, 'host-diferente'],
        pidInvalido: [{...ok, 'osteria.pid': 'abc'}, 'metadados-incompletos'],
        semMetadados: [{}, 'metadados-incompletos'],
        pidnsDiferente: [{...ok, 'osteria.pid': String(morto), 'osteria.pidns': 'pid:[999999]'}, 'namespace-pid-diferente-ou-desconhecido'],
        donoVivo: [{...ok, 'osteria.pid': String(process.pid)}, 'dono-ativo'],
        orfaComprovada: [{...ok, 'osteria.pid': String(morto)}, 'orfa-comprovada']
    };
    const ids = {};
    try {
        for (const [nome, [rot]] of Object.entries(casos)) { ids[nome] = hex(); mk(ids[nome], rot); }
        ids.contenedorHostDiferente = hex(); mk(ids.contenedorHostDiferente, {...ok, 'osteria.pid': String(morto), 'osteria.host': 'outro-host'}, true);
        const r = H.limparRecursos({orfaos: true, idadeMinMs: 60000});
        const motivo = id => r.mantidas.find(m => m.id === id)?.motivo;
        for (const [nome, [, esperado]] of Object.entries(casos)) {
            if (nome === 'orfaComprovada') assert.ok(r.removidas.some(x => x.id === ids[nome]), 'órfã comprovada deve ser removida');
            else assert.equal(motivo(ids[nome]), esperado, nome);
        }
        assert.equal(motivo(ids.contenedorHostDiferente), 'host-diferente');
        assert.equal(r.removidas.filter(x => Object.values(ids).includes(x.id)).length, 1);
        assert.deepEqual(r.falhas, []);
    } finally { for (const id of Object.values(ids)) H.removerExecucao(id); }
    assert.deepEqual(idsNoDocker().filter(x => Object.values(ids).includes(x)), []);
});

// ---------- Revisão independente: --idade-min e proteção do --tudo-do-harness ----------
import {interpretarArgs, IDADE_PADRAO_MIN} from './limpar-args.mjs';

test('limpar-args: padrão de --idade-min é 30 minutos e valores malformados são recusados (nunca viram zero)', () => {
    assert.equal(IDADE_PADRAO_MIN, 30);
    assert.equal(interpretarArgs(['--orfaos']).idadeMin, 30);
    assert.equal(interpretarArgs(['--orfaos', '--idade-min=45']).idadeMin, 45);
    assert.equal(interpretarArgs(['--orfaos', '--idade-min=0']).idadeMin, 0);               // zero só se pedido explicitamente
    for (const ruim of ['--idade-min=', '--idade-min', '--idade-min=abc', '--idade-min=-1', '--idade-min=NaN', '--idade-min=1e3', '--idade-min= 5', '--idade-min=5=6'])
        assert.throws(() => interpretarArgs(['--orfaos', ruim]), /idade-min/, ruim);
    assert.throws(() => interpretarArgs(['--orfaos', '--idade-min', '5']), /desconhecido|idade-min/);
    assert.throws(() => interpretarArgs(['--orfaos', '--foo']), /desconhecido/);
    assert.throws(() => interpretarArgs(['--orfaos=1']), /não aceita valor/);
    assert.throws(() => interpretarArgs(['--execucao=']), /execucao/);
    assert.throws(() => H.limparRecursos({orfaos: true, idadeMinMs: NaN}), /idadeMinMs/);
    assert.throws(() => H.limparRecursos({orfaos: true, idadeMinMs: -1}), /idadeMinMs/);
});

test('limpar.mjs --orfaos SEM --idade-min usa 30 min: órfã de 10 min é preservada, de 31 min é removida; --idade-min= vazio é recusado', () => {
    const morto = spawnSync('true', []).pid;
    const hex = () => 'idade' + Math.random().toString(16).slice(2, 7);
    const ids = {recente: hex(), antiga: hex()};
    const mk = (id, minutos) => {
        const rot = {'osteria.f4': 'harness', 'osteria.run': id, 'osteria.pid': String(morto), 'osteria.host': os_hostname(), 'osteria.pidns': H.pidNamespace(), 'osteria.criado': String(Date.now() - minutos * 60000)};
        const lab = Object.entries(rot).flatMap(([k, v]) => ['--label', `${k}=${v}`]);
        assert.equal(H.comando('docker', ['network', 'create', '--internal', ...lab, `osteria-pgnet-${id}`], {timeoutMs: 30000}).ok, true);
    };
    try {
        mk(ids.recente, 10); mk(ids.antiga, 31);
        const vazio = rodar('limpar.mjs', ['--orfaos', '--idade-min=']);
        assert.equal(vazio.status, 2, vazio.stdout + vazio.stderr);
        const rede = id => H.restantesPorExecucao({id}).restantes;
        assert.equal(rede(ids.recente), 1); assert.equal(rede(ids.antiga), 1);            // a recusa não removeu nada
        const r = rodar('limpar.mjs', ['--orfaos']);
        assert.equal(r.status, 0, r.stderr);
        const j = JSON.parse(r.stdout);
        assert.equal(j.idadeMinMin, 30);
        assert.equal(j.mantidas.find(m => m.id === ids.recente)?.motivo, 'recente');
        assert.ok(j.removidas.some(x => x.id === ids.antiga));
        assert.equal(rede(ids.recente), 1); assert.equal(rede(ids.antiga), 0);
    } finally { for (const id of Object.values(ids)) H.removerExecucao(id); }
});

test('--tudo-do-harness: negado fora de runner GitHub-hosted (sem tocar em nada); permitido no runner hospedado', () => {
    const base = {GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', GITHUB_RUN_ID: '123456', GITHUB_REPOSITORY: 'dono/repo'};
    assert.deepEqual(H.verificarExclusividade(base), {ok: true, motivo: 'runner-github-hosted'});
    assert.equal(H.verificarExclusividade({}).ok, false);
    assert.equal(H.verificarExclusividade({...base, GITHUB_ACTIONS: 'false'}).motivo, 'fora-do-github-actions');
    assert.equal(H.verificarExclusividade({...base, RUNNER_ENVIRONMENT: 'self-hosted'}).motivo, 'runner-nao-github-hosted');
    assert.equal(H.verificarExclusividade({...base, RUNNER_ENVIRONMENT: undefined}).ok, false);
    assert.equal(H.verificarExclusividade({...base, GITHUB_RUN_ID: ''}).motivo, 'identificacao-da-execucao-ausente');
    assert.equal(H.verificarExclusividade({...base, GITHUB_REPOSITORY: ''}).ok, false);

    // Docker simulado com estado: registra cada chamada; só `rm -f` do contêiner "remove".
    const dir = mkdtempSync(path.join(tmpdir(), 'pgh-tudo-'));
    const log = path.join(dir, 'chamadas'), flag = path.join(dir, 'removido');
    const fake = path.join(dir, 'docker-simulado');
    writeFileSync(fake, `#!/bin/sh
echo "$*" >> "${log}"
case "$1 $2" in
  "ps -aq") [ -f "${flag}" ] || echo c1; exit 0;;
  "network ls") exit 0;;
  "inspect --format") echo '{"osteria.f4":"harness","osteria.run":"fake000001"}'; exit 0;;
  "rm -f") touch "${flag}"; exit 0;;
  "network rm") echo "network not found" >&2; exit 1;;
esac
exit 0
`); chmodSync(fake, 0o755);
    const semGithub = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GITHUB_|RUNNER_|CI$)/.test(k)));
    const rodarTudo = env => spawnSync(NODE, [path.join(DIR, 'limpar.mjs'), '--tudo-do-harness'], {encoding: 'utf8', timeout: 60000, env: {...env, OSTERIA_PG_DOCKER_BIN: fake}});
    const chamadas = () => { try { return readFileSync(log, 'utf8'); } catch { return ''; } };
    // negados: máquina local, self-hosted, variáveis incompletas — nenhuma chamada ao Docker
    for (const env of [semGithub, {...semGithub, ...base, RUNNER_ENVIRONMENT: 'self-hosted'}, {...semGithub, GITHUB_ACTIONS: 'true'}, {...semGithub, ...base, GITHUB_RUN_ID: 'abc'}]) {
        const r = rodarTudo(env);
        assert.equal(r.status, 2, r.stdout + r.stderr);
        assert.match(r.stderr, /exclusividade do ambiente não comprovada/);
        assert.equal(chamadas(), '', 'negado não pode consultar nem remover nada');
    }
    assert.throws(() => H.limparRecursos({tudo: true, env: {}}), /negado/);
    // permitido: runner GitHub-hosted
    const ok = rodarTudo({...semGithub, ...base});
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout).removidas.map(x => x.id), ['fake000001']);
    assert.match(chamadas(), /rm -f osteria-pg-fake000001/);
});

// ---------- Terceira revisão: modos exclusivos, argumentos repetidos, recusa antes do Docker ----------
test('limpar-args: modos mutuamente exclusivos, argumentos repetidos recusados e --idade-min só com --orfaos', () => {
    for (const par of [['--execucao=abc123', '--orfaos'], ['--orfaos', '--tudo-do-harness'], ['--execucao=abc123', '--tudo-do-harness'], ['--execucao=abc123', '--orfaos', '--tudo-do-harness']])
        assert.throws(() => interpretarArgs(par), /mutuamente exclusivos/, par.join(' '));
    for (const rep of [['--orfaos', '--orfaos'], ['--tudo-do-harness', '--tudo-do-harness'], ['--execucao=abc123', '--execucao=def456'], ['--execucao=abc123', '--execucao=abc123'], ['--orfaos', '--idade-min=5', '--idade-min=6']])
        assert.throws(() => interpretarArgs(rep), /repetido/, rep.join(' '));
    assert.throws(() => interpretarArgs(['--tudo-do-harness', '--idade-min=5']), /só vale junto com --orfaos/);
    assert.throws(() => interpretarArgs(['--execucao=abc123', '--idade-min=5']), /só vale junto com --orfaos/);
    assert.throws(() => interpretarArgs(['--idade-min=5']), /só vale junto com --orfaos/);
    assert.equal(interpretarArgs(['--execucao=abc123']).execucao, 'abc123');
    assert.equal(interpretarArgs(['--orfaos', '--idade-min=5']).idadeMin, 5);
    assert.equal(interpretarArgs(['--tudo-do-harness']).tudo, true);
});

test('limpar.mjs: combinações e repetições inválidas saem com 2 ANTES de qualquer chamada ao Docker', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pgh-args-'));
    const log = path.join(dir, 'chamadas'), fake = path.join(dir, 'docker-registrador');
    writeFileSync(fake, `#!/bin/sh\necho "$*" >> "${log}"\nexit 0\n`); chmodSync(fake, 0o755);
    const hosted = {GITHUB_ACTIONS: 'true', RUNNER_ENVIRONMENT: 'github-hosted', GITHUB_RUN_ID: '1', GITHUB_REPOSITORY: 'dono/repo'};
    const casos = [['--execucao=abc123', '--orfaos'], ['--orfaos', '--tudo-do-harness'], ['--execucao=abc123', '--tudo-do-harness'],
        ['--orfaos', '--orfaos'], ['--tudo-do-harness', '--tudo-do-harness'], ['--execucao=abc123', '--execucao=def456'],
        ['--orfaos', '--idade-min=1', '--idade-min=2'], ['--tudo-do-harness', '--idade-min=5'], ['--execucao=abc123', '--idade-min=5'], ['--idade-min=5']];
    for (const args of casos) {
        // inclusive com exclusividade comprovada: a recusa vem do interpretador, não da proteção do ambiente
        const r = spawnSync(NODE, [path.join(DIR, 'limpar.mjs'), ...args], {encoding: 'utf8', timeout: 30000, env: {...process.env, ...hosted, OSTERIA_PG_DOCKER_BIN: fake}});
        assert.equal(r.status, 2, args.join(' ') + '\n' + r.stdout + r.stderr);
        assert.equal(r.stdout, '', args.join(' '));
    }
    assert.equal(existsSync(log), false, 'nenhuma chamada ao Docker pode ocorrer para entradas inválidas');
    // sanidade: uma entrada válida chega ao Docker (o registrador prova que a verificação não é vacuosa)
    const ok = spawnSync(NODE, [path.join(DIR, 'limpar.mjs'), '--orfaos'], {encoding: 'utf8', timeout: 30000, env: {...process.env, OSTERIA_PG_DOCKER_BIN: fake}});
    assert.equal(ok.status, 0, ok.stdout + ok.stderr);
    assert.equal(existsSync(log), true);
});
