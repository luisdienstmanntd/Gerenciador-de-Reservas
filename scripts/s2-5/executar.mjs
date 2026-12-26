// S2.5 — reconstrói, captura, compara, classifica e grava as evidências em docs/. Uso: npm run s2-5:evidencias
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {reconstruir, encerrar, verificarIntegridade, sha} from './reconstruir.mjs';
import {capturar} from './catalogo.mjs';
import {referencia, comparar} from './comparar.mjs';
import {classificar, ITENS_AMBIENTE, CLASSES, GRUPOS} from './classificacao.mjs';
import {EQUIVALENCIAS} from './equivalencias.mjs';
import {funcoesDasMigrations} from './contratos.mjs';

const RAIZ = new URL('../../', import.meta.url);

// V02/V03 não têm lista de colunas na EEP: o contrato é o da base de 20 migrations.
export async function colunasBase(arquivos) {
    const b = await reconstruir(arquivos.slice(0, 20), 's2-5-base');
    try {
        return (await b.c.query(`select c.relname tabela, a.attname nome, pg_catalog.format_type(a.atttypid, a.atttypmod) tipo
            from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid = a.attrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname in ('vw_reservas_por_dia','vw_reservas_por_dia_semana') and a.attnum > 0 order by 1, a.attnum`)).rows;
    } finally { await encerrar(b); }
}

let fontes;
const FONTES = () => fontes ??= funcoesDasMigrations(verificarIntegridade().arquivos);

// Captura + comparação dentro de uma transação sempre desfeita. `antes` aplica mutações (testes) nessa transação.
export async function comparacao(c, baseline, antes = []) {
    await c.query('begin');
    try {
        for (const sql of antes) await c.query(sql);
        const cat = await capturar(c);
        const ref = await referencia(c);
        return {cat, ref, itens: comparar(cat, ref, baseline, EQUIVALENCIAS, FONTES())};
    } finally { await c.query('rollback'); }
}

export async function comparacaoClassificada(c, baseline, antes = []) {
    return classificar((await comparacao(c, baseline, antes)).itens);
}

// Provas das duas equivalências textuais que a classificação marca como A.
export async function provas(c) {
    const um = async sql => (await c.query(sql)).rows[0].v;
    const lista = `array['pago','pendente','direto']`;
    const perfis = `array['recepcao','osteria','financeiro','gerencia']`;
    const dominio = (await um(`select pg_get_constraintdef(oid) v from pg_constraint where conname = 'perfis_funcionario_perfil_check'`));
    return [
        {id: 'P1', texto: 'CHECK de pagamento: comutatividade do OR', ok: await um(`select bool_and((p is null or p = any(${lista})) is not distinct from (p = any(${lista}) or p is null)) v
            from unnest(array[null,'pago','pendente','direto','outro','']) p`)},
        {id: 'P2', texto: 'sinais_realtime: os quatro perfis são o domínio inteiro', ok:
            dominio === `CHECK ((perfil = ANY (ARRAY['recepcao'::text, 'osteria'::text, 'financeiro'::text, 'gerencia'::text])))`
            && await um(`select bool_and(coalesce(p = any(${perfis}), false) = (p is not null)) v from unnest(${perfis} || array[null]::text[]) p`)}
    ];
}

export function totais(itens) {
    const contar = chave => itens.reduce((m, i) => (m[i[chave]] = (m[i[chave]] ?? 0) + 1, m), {});
    return {total: itens.length, veredito: contar('veredito'), classe: contar('classe'), criticidade: contar('criticidade'), grupo: contar('grupo'), categoria: contar('categoria')};
}

export async function executar() {
    const integridade = verificarIntegridade();
    if (!integridade.ok) throw new Error(`integridade reprovada: ${JSON.stringify(integridade)}`);
    const baseline = await colunasBase(integridade.arquivos);
    const r = await reconstruir(integridade.arquivos);
    try {
        const {cat, itens} = await comparacao(r.c, baseline);
        const p = await provas(r.c);
        const matriz = [...classificar(itens), ...ITENS_AMBIENTE];
        return {integridade, cat, matriz, provas: p, totais: totais(matriz), versao: r.versao, aplicadas: r.aplicadas, isolamento: r.isolamento};
    } finally { await encerrar(r); }
}

const cel = v => String(typeof v === 'string' ? v : JSON.stringify(v) ?? '—').replaceAll('|', '\\|').replaceAll('\n', ' ');

export function relatorioDivergencias(x) {
    const nao = x.matriz.filter(i => i.classe !== 'A');
    const L = ['# S2.5 — Inventário das divergências (gerado)', '',
        'Gerado por `npm run s2-5:evidencias`; não editar. Matriz completa (com esperado, observado e evidência de cada item): [`S2.5-matriz-e2.json`](S2.5-matriz-e2.json).', '',
        `Itens comparados: **${x.totais.total}**. Não classificados como A: **${nao.length}**.`, '', '## Totais', '',
        '| Classe | Itens | Crítica | Alta | Média | Baixa | Nenhuma |', '|---|---|---|---|---|---|---|'];
    for (const [k, nome] of Object.entries(CLASSES)) {
        const l = x.matriz.filter(i => i.classe === k);
        L.push(`| ${k}. ${nome} | ${l.length} | ${['critica', 'alta', 'media', 'baixa', 'nenhuma'].map(c => l.filter(i => i.criticidade === c).length).join(' | ')} |`);
    }
    for (const [g, nome] of Object.entries(GRUPOS)) {
        const l = nao.filter(i => i.grupo === g);
        L.push('', `## ${g === 'nenhum' ? 'Sem grupo (defeitos e equivalências)' : nome} (${l.length})`, '');
        if (!l.length) { L.push('Nenhum.'); continue; }
        L.push('| Item | Classe | Criticidade | EEP | Situação | Impacto | Dependências | Ação | Aceite |', '|---|---|---|---|---|---|---|---|---|');
        for (const i of l) L.push(`| \`${cel(i.id)}\` | ${i.classe} | ${i.criticidade} | ${cel(i.secao)} | ${i.veredito} | ${cel(i.impacto)} | ${cel(i.dependencias)} | ${cel(i.acao)} | ${cel(i.aceite)} |`);
    }
    return L.join('\n') + '\n';
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
    const x = await executar();
    const grava = (arquivo, texto) => writeFileSync(new URL(arquivo, RAIZ), texto);
    // Catálogo observado (elemento B): o corpo das funções vira hash (o fonte já está nas migrations).
    const cat = {...x.cat, funcoes: x.cat.funcoes.map(({corpo, ...f}) => ({...f, corpo_sha256: sha(corpo)}))};
    const porLinha = o => '{\n' + Object.entries(o).map(([k, v]) => `"${k}": ` + (Array.isArray(v) ? `[\n${v.map(e => JSON.stringify(e)).join(',\n')}\n]` : JSON.stringify(v))).join(',\n') + '\n}\n';
    grava('docs/S2.5-catalogo-observado.json', porLinha(cat));
    const {arquivos, posteriores, ...integridade} = x.integridade;
    grava('docs/S2.5-matriz-e2.json', porLinha({versaoPostgres: x.versao, integridade, comTransacaoPropria: x.aplicadas.filter(a => a.transacaoPropria).map(a => a.arquivo),
        provas: x.provas, totais: x.totais, itens: x.matriz}));
    grava('docs/S2.5-divergencias.md', relatorioDivergencias(x));
    console.log(JSON.stringify({integridade: x.integridade.ok, versao: x.versao, isolamento: x.isolamento, provas: x.provas, totais: x.totais}, null, 1));
    if (x.matriz.some(i => i.classe === 'SEM_CLASSIFICACAO') || x.provas.some(p => !p.ok)) process.exitCode = 1;
}
