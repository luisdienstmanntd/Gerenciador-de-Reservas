// Executa os experimentos F4.0 num único PostgreSQL descartável e grava o relatório de evidências.
// Uso: node scripts/pg-harness/executar.mjs [--so=<id>[,<id>]]
// Códigos de saída: 0 aprovado · 1 experimento reprovado ou limpeza não comprovada · 2 falha de infraestrutura
//                   3 uso/catálogo inválido (antes de iniciar o Docker)
//                   4 execução interrompida: isolamento não garantido, sinal (SIGINT/SIGTERM/SIGHUP), tempo máximo ou exceção não tratada
import assert from 'node:assert/strict';
import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {pathToFileURL, fileURLToPath} from 'node:url';
import os from 'node:os';
import * as H from './harness.mjs';

export const VERSAO_HARNESS = '1.1.0';
export const saidaDir = () => process.env.OSTERIA_PG_SAIDA ? pathToFileURL(process.env.OSTERIA_PG_SAIDA.replace(/\/?$/, '/')) : new URL('./saida/', import.meta.url);
const pausa = ms => new Promise(r => setTimeout(r, ms));
export class ErroCatalogo extends Error { constructor(m) { super(m); this.name = 'ErroCatalogo'; } }

// Valida o catálogo: ids únicos, estrutura mínima; na execução completa, exatamente o catálogo esperado.
export function validarCatalogo(lista, {esperado = null, selecao = null} = {}) {
    const ids = lista.map(e => e?.id);
    const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
    if (dup.length) throw new ErroCatalogo('Identificadores duplicados no catálogo: ' + [...new Set(dup)].join(', '));
    for (const e of lista) if (!e || typeof e.id !== 'string' || typeof e.executar !== 'function' || !e.titulo) throw new ErroCatalogo('Experimento mal formado: ' + JSON.stringify(e?.id ?? e));
    if (selecao) {
        if (!selecao.length) throw new ErroCatalogo('Seleção --so vazia');
        const d = selecao.filter((id, i) => selecao.indexOf(id) !== i);
        if (d.length) throw new ErroCatalogo('Identificadores duplicados em --so: ' + [...new Set(d)].join(', '));
        const falta = selecao.filter(id => !ids.includes(id));
        if (falta.length) throw new ErroCatalogo('Identificadores inexistentes em --so: ' + falta.join(', '));
    } else if (esperado) {
        const faltando = esperado.filter(id => !ids.includes(id)), extra = ids.filter(id => !esperado.includes(id));
        if (faltando.length || extra.length) throw new ErroCatalogo(`Catálogo diverge de catalogo-esperado.json (faltando: ${faltando.join(', ') || '-'}; extra: ${extra.join(', ') || '-'})`);
    }
    return ids;
}

export function criarContexto(banco, observador, exp, schema, estado) {
    const conexoes = [];
    return {
        banco, observador, schema, assert, H, id: exp.id,
        eventos: estado.eventos, negativos: estado.negativos,
        ev(texto, dados) { estado.eventos.push({seq: estado.eventos.length + 1, texto, ...(dados === undefined ? {} : {dados})}); },
        negativo(descricao, detectado) { estado.negativos.push({descricao, detectado: !!detectado}); assert.ok(detectado, `Cenário negativo NÃO detectado: ${descricao}`); },
        async conectar(nome, extras) {
            if (estado.cancelado) throw new Error('Experimento cancelado: novas conexões não são permitidas');
            const c = await H.conectar(banco, `${exp.id}:${nome}`, extras);
            if (estado.cancelado) { try { await c.end(); } catch {} throw new Error('Experimento cancelado'); }
            await c.query(`set search_path to ${schema}, public`);
            conexoes.push(c);
            return c;
        },
        // Termina backends do teste (inclusive os presos) e fecha os clientes. Idempotente.
        cancelar() { estado.cancelado = true; },
        async encerrar() {
            await observador.query(`select pg_terminate_backend(pid) from pg_stat_activity where application_name like $1 and pid <> pg_backend_pid()`, [exp.id + ':%']);
            for (const c of conexoes) { try { await c.end(); } catch {} }
        }
    };
}

// Garante que nenhuma conexão fora do controle do harness sobrou (operação atrasada poderia contaminar o próximo teste).
async function conexoesNaoRastreadas(observador) {
    const fim = Date.now() + 3000;
    for (;;) {
        const r = await observador.query(`select application_name from pg_stat_activity where datname = current_database()
            and backend_type = 'client backend' and pid <> pg_backend_pid() and application_name <> 'observador'`);
        if (r.rows.length === 0) return [];
        if (Date.now() > fim) return r.rows.map(x => x.application_name);
        await pausa(20);
    }
}

export async function executarLista(lista, {banco, observador, testeMs = H.LIMITES.testeMs, gracaMs = 3000}) {
    const resultados = [];
    for (const exp of lista) {
        const schema = 'exp_' + exp.id.replace(/[^a-z0-9]/gi, '_').toLowerCase();
        const estado = {eventos: [], negativos: [], cancelado: false};
        const inicio = Date.now();
        let resultado = 'aprovado', erro, expirou = false;
        await observador.query(`drop schema if exists ${schema} cascade; create schema ${schema}`);
        const ctx = criarContexto(banco, observador, exp, schema, estado);
        const liq = H.liquidar((async () => exp.executar(ctx))());
        let temporizador; const SENT = Symbol('tempo');
        const limite = new Promise(res => { temporizador = setTimeout(() => res(SENT), testeMs); });
        const venceu = await Promise.race([liq.p, limite]);
        clearTimeout(temporizador);
        if (venceu === SENT) { expirou = true; resultado = 'reprovado'; erro = `Tempo esgotado (${testeMs} ms): ${exp.id}`; }
        else if (!liq.ok) { resultado = 'reprovado'; erro = String(liq.erro?.message ?? liq.erro).split('\n').slice(0, 8).join(' | ').slice(0, 600); }
        // Promise.race não cancela a operação: cancelar de fato (novas conexões negadas, backends terminados) e exigir que o experimento termine.
        ctx.cancelar();
        try { await ctx.encerrar(); } catch {}
        if (!liq.fim) await Promise.race([liq.p, pausa(gracaMs)]);
        const parcial = () => resultados.concat([{id: exp.id, resultado: 'interrompido'}]);
        if (!liq.fim) { const e = new H.ExecucaoInterrompida(`O experimento ${exp.id} não terminou após o cancelamento; banco descartado`); e.resultados = parcial(); throw e; }
        const intrusos = await conexoesNaoRastreadas(observador);
        if (intrusos.length) { const e = new H.ExecucaoInterrompida(`Conexão fora do controle do harness após ${exp.id} (${intrusos.join(', ')}); banco descartado`); e.resultados = parcial(); throw e; }
        try { await observador.query(`drop schema if exists ${schema} cascade`); } catch {}
        if (resultado === 'aprovado' && estado.negativos.length === 0) { resultado = 'reprovado'; erro = 'Experimento sem cenário negativo detectado (obrigatório)'; }
        const linha = {id: exp.id, titulo: exp.titulo, requisito: exp.requisito, resultado, duracaoMs: Date.now() - inicio, ...(expirou ? {tempoEsgotado: true} : {}), ...(erro ? {erro} : {}), eventos: estado.eventos, negativos: estado.negativos};
        resultados.push(linha);
        console.log(`${resultado === 'aprovado' ? 'OK  ' : 'FALHA'} ${exp.id} — ${exp.titulo}${erro ? '\n      ' + erro : ''} (${linha.duracaoMs} ms, negativos: ${estado.negativos.filter(n => n.detectado).length}/${estado.negativos.length})`);
    }
    return resultados;
}

export function metadados(versao) {
    const git = spawnSync('git', ['rev-parse', 'HEAD'], {encoding: 'utf8'}).stdout.trim();
    return {
        harness: VERSAO_HARNESS, commit: process.env.GITHUB_SHA || git || null,
        imagem: H.IMAGEM.imagem, servidor: versao, node: process.version, so: `${os.platform()} ${os.arch()}`,
        plataformaHomologada: H.PLATAFORMA_HOMOLOGADA, limites: H.LIMITES, inicio: new Date().toISOString()
    };
}

export function gravarRelatorio(nome, obj) {
    mkdirSync(saidaDir(), {recursive: true});
    writeFileSync(new URL(nome, saidaDir()), JSON.stringify(obj, null, 2));
}

export async function carregarCatalogo() {
    const arquivos = readdirSync(new URL('./experimentos/', import.meta.url)).filter(f => f.endsWith('.mjs') && !f.startsWith('_')).sort();
    let lista = [];
    for (const a of arquivos) lista = lista.concat((await import(`./experimentos/${a}`)).experimentos ?? []);
    return lista;
}

async function principal() {
    const argSo = process.argv.find(a => a.startsWith('--so'));
    let selecao = null;
    if (argSo !== undefined) {
        if (!argSo.startsWith('--so=')) { console.error('Uso: --so=<id>[,<id>]'); process.exit(3); }
        selecao = argSo.slice(5).split(',').map(s => s.trim());
        if (selecao.length === 1 && selecao[0] === '') selecao = [];
    }
    let lista;
    try {
        lista = await carregarCatalogo();
        validarCatalogo(lista, {esperado: JSON.parse(readFileSync(new URL('./catalogo-esperado.json', import.meta.url), 'utf8')), selecao});
    } catch (e) { console.error('Catálogo inválido: ' + e.message); process.exit(3); }
    if (selecao) lista = lista.filter(e => selecao.includes(e.id));

    const base = {tipo: 'experimentos', ...metadados(null), selecao: selecao ?? 'completa', catalogoCompleto: !selecao};
    let banco, observador, saida = 1;
    // Sinal, tempo máximo ou exceção não tratada: registra a interrupção e usa o código do contrato (4).
    H.ganchosInterrupcao.push(motivo => { try { gravarRelatorio('relatorio.json', {...base, status: 'interrompida', motivo, fim: new Date().toISOString()}); } catch {} return 4; });
    try {
        banco = await H.iniciarBanco();
        observador = await H.conectar(banco, 'observador');
        await observador.query('create extension if not exists btree_gist');
        const v = (await observador.query(`select version() as v, current_setting('server_version_num')::int as n`)).rows[0];
        if (!(v.n >= 170000 && v.n < 180000)) throw new H.ErroInfraestrutura('Servidor não é PostgreSQL 17: ' + v.v);
        base.servidor = v.v; base.versaoNumero = v.n;
        const resultados = await executarLista(lista, {banco, observador});
        const isolamento = H.inspecionarIsolamento(banco);
        try { await observador.end(); } catch {}
        const limpeza = H.encerrarBanco(banco);
        const aprovados = resultados.filter(r => r.resultado === 'aprovado').length;
        const resumo = {total: resultados.length, aprovados, reprovados: resultados.length - aprovados, limpezaComprovada: limpeza.ok};
        gravarRelatorio('relatorio.json', {...base, status: resumo.reprovados === 0 && limpeza.ok ? 'aprovado' : 'reprovado', fim: new Date().toISOString(), isolamento, resultados, limpeza, resumo});
        console.log(`\n${aprovados}/${resultados.length} experimentos aprovados; limpeza ${limpeza.ok ? 'comprovada' : 'NÃO comprovada (' + limpeza.erros.join('; ') + ')'}; servidor: ${base.servidor.split(' on ')[0]}`);
        saida = resumo.reprovados === 0 && limpeza.ok ? 0 : 1;
    } catch (e) {
        try { await observador?.end(); } catch {}
        // Nunca presumir limpeza: sem `banco`, vale o resultado anexado ao erro por iniciarBanco().
        const limpeza = banco ? H.encerrarBanco(banco) : (e.limpeza ?? {ok: false, comprovada: false, restantes: null, erros: ['sem evidência de limpeza']});
        const interrompida = e instanceof H.ExecucaoInterrompida;
        gravarRelatorio('relatorio.json', {...base, status: interrompida ? 'interrompida' : 'falha_de_infraestrutura', erro: String(e.message).slice(0, 500), ...(e.execucaoId ? {execucaoId: e.execucaoId} : {}), ...(e.resultados ? {resultados: e.resultados} : {}), fim: new Date().toISOString(), limpeza});
        if (!limpeza.ok) console.error(`LIMPEZA NÃO COMPROVADA${e.execucaoId ? ` — execute: node scripts/pg-harness/limpar.mjs --execucao=${e.execucaoId}` : ''}`);
        console.error((interrompida ? 'EXECUÇÃO INTERROMPIDA: ' : 'FALHA DE INFRAESTRUTURA: ') + e.message);
        saida = interrompida ? 4 : 2;
    }
    process.exit(saida);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) principal();
