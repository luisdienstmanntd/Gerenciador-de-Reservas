// Executa os experimentos F4.0 num único PostgreSQL descartável e grava o relatório de evidências.
// Uso: node scripts/pg-harness/executar.mjs [--so=<id>[,<id>]]
import assert from 'node:assert/strict';
import {mkdirSync, readdirSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import os from 'node:os';
import * as H from './harness.mjs';

export const VERSAO_HARNESS = '1.0.0';
const SAIDA = new URL('./saida/', import.meta.url);

export function criarContexto(banco, observador, exp, schema, estado) {
    const conexoes = [];
    const ctx = {
        banco, observador, schema, assert, H, id: exp.id,
        eventos: estado.eventos, negativos: estado.negativos,
        ev(texto, dados) { estado.eventos.push({seq: estado.eventos.length + 1, texto, ...(dados === undefined ? {} : {dados})}); },
        negativo(descricao, detectado) { estado.negativos.push({descricao, detectado: !!detectado}); assert.ok(detectado, `Cenário negativo NÃO detectado: ${descricao}`); },
        async conectar(nome, extras) {
            const c = await H.conectar(banco, `${exp.id}:${nome}`, extras);
            await c.query(`set search_path to ${schema}, public`);
            conexoes.push(c);
            return c;
        },
        async encerrar() {
            // Encerra backends do teste (inclusive os presos), depois fecha os clientes.
            await observador.query(`select pg_terminate_backend(pid) from pg_stat_activity where application_name like $1 and pid <> pg_backend_pid()`, [exp.id + ':%']);
            for (const c of conexoes) { try { await c.end(); } catch {} }
        }
    };
    return ctx;
}

export async function executarLista(lista, {banco, observador}) {
    const resultados = [];
    for (const exp of lista) {
        const schema = 'exp_' + exp.id.replace(/[^a-z0-9]/gi, '_').toLowerCase();
        const estado = {eventos: [], negativos: []};
        const inicio = Date.now();
        let resultado = 'aprovado', erro;
        await observador.query(`drop schema if exists ${schema} cascade; create schema ${schema}`);
        const ctx = criarContexto(banco, observador, exp, schema, estado);
        try { await H.comTimeout(exp.executar(ctx), H.LIMITES.testeMs, exp.id); }
        catch (e) { resultado = 'reprovado'; erro = String(e && e.message || e).split('\n').slice(0, 8).join(' | ').slice(0, 600); }
        finally { await ctx.encerrar(); try { await observador.query(`drop schema if exists ${schema} cascade`); } catch {} }
        const linha = {id: exp.id, titulo: exp.titulo, requisito: exp.requisito, resultado, duracaoMs: Date.now() - inicio, ...(erro ? {erro} : {}), eventos: estado.eventos, negativos: estado.negativos};
        resultados.push(linha);
        console.log(`${resultado === 'aprovado' ? 'OK  ' : 'FALHA'} ${exp.id} — ${exp.titulo}${erro ? '\n      ' + erro : ''} (${linha.duracaoMs} ms, negativos: ${estado.negativos.filter(n => n.detectado).length}/${estado.negativos.length})`);
    }
    return resultados;
}

export function metadados(banco, versao) {
    const git = spawnSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).stdout.trim();
    return {
        harness: VERSAO_HARNESS, commit: process.env.GITHUB_SHA || git || null,
        imagem: H.IMAGEM.imagem, servidor: versao, node: process.version, so: `${os.platform()} ${os.arch()}`,
        limites: H.LIMITES, inicio: new Date().toISOString()
    };
}

async function principal() {
    const filtro = (process.argv.find(a => a.startsWith('--so=')) || '').slice(5).split(',').filter(Boolean);
    const arquivos = readdirSync(new URL('./experimentos/', import.meta.url)).filter(f => f.endsWith('.mjs') && !f.startsWith('_')).sort();
    let lista = [];
    for (const a of arquivos) lista = lista.concat((await import(`./experimentos/${a}`)).experimentos);
    if (filtro.length) lista = lista.filter(e => filtro.includes(e.id));
    const banco = await H.iniciarBanco();
    let observador;
    let relatorio;
    try {
        observador = await H.conectar(banco, 'observador');
        await observador.query('create extension if not exists btree_gist');
        const versao = (await observador.query(`select version() as v, current_setting('server_version_num')::int as n`)).rows[0];
        const meta = metadados(banco, versao.v);
        const resultados = await executarLista(lista, {banco, observador});
        const isolamento = H.inspecionarIsolamento(banco);
        relatorio = {...meta, fim: new Date().toISOString(), isolamento, resultados};
        relatorio.versaoNumero = versao.n;
    } finally {
        try { await observador.end(); } catch {}
        H.encerrarBanco();
    }
    relatorio.limpeza = {restantes: H.restantesPorExecucao(banco)};
    const aprovados = relatorio.resultados.filter(r => r.resultado === 'aprovado').length;
    relatorio.resumo = {total: relatorio.resultados.length, aprovados, reprovados: relatorio.resultados.length - aprovados, limpezaOk: relatorio.limpeza.restantes === 0};
    mkdirSync(SAIDA, {recursive: true});
    writeFileSync(new URL('relatorio.json', SAIDA), JSON.stringify(relatorio, null, 2));
    console.log(`\n${aprovados}/${relatorio.resultados.length} experimentos aprovados; limpeza: ${relatorio.resumo.limpezaOk ? 'ok' : 'FALHOU'}; servidor: ${relatorio.servidor.split(' on ')[0]}`);
    process.exit(relatorio.resumo.reprovados === 0 && relatorio.resumo.limpezaOk ? 0 : 1);
}

if (import.meta.url === new URL(process.argv[1], 'file://').href || process.argv[1]?.endsWith('executar.mjs')) principal().catch(e => { console.error(e); H.encerrarBanco(); process.exit(1); });
