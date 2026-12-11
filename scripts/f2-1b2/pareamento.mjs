// F2.1b.2a — manifesto L0 das migrations locais e pareamento textual com o histórico.
// Somente leitura de arquivos locais; sem rede, sem banco. O histórico (privado) é opcional e só entra por --historico.
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { normalizar, hashBytes, compararArquivoComInstrucoes, VERSAO_NORMALIZADOR } from './normalizador-sql.mjs';

/** JSON canônico: chaves ordenadas, UTF-8, LF, recuo de 2 espaços, newline final. */
export function jsonCanonico(valor) {
    const ordenar = v => Array.isArray(v) ? v.map(ordenar)
        : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;
    return JSON.stringify(ordenar(valor), null, 2) + '\n';
}

export const sha256Texto = t => createHash('sha256').update(t).digest('hex');

function nomeDe(arquivo) { return arquivo.replace(/^\d+_/, '').replace(/\.sql$/, ''); }
function versaoDe(arquivo) { return arquivo.match(/^(\d+)_/)?.[1] ?? null; }

export function manifestoLocal(dir) {
    const arquivos = readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
    return arquivos.map(arquivo => {
        const bytes = readFileSync(join(dir, arquivo));
        const n = normalizar(bytes);
        const base = { arquivo, versao: versaoDe(arquivo), nome: nomeDe(arquivo), bytes: bytes.length, sha256_L0: hashBytes(bytes) };
        return n.ok
            ? { ...base, normalizacao: 'ok', sha256_L1: n.l1, sha256_L2: n.l2, fim_de_linha: n.avisos.fimDeLinha, bom: n.avisos.bom }
            : { ...base, normalizacao: 'nao_comparavel', motivo: n.motivo, offset: n.offset };
    });
}

export function pareamento(dir, historico) {
    const manifesto = manifestoLocal(dir);
    const textos = new Map(manifesto.map(m => [m.arquivo, readFileSync(join(dir, m.arquivo))]));
    const duplicadosL0 = [], duplicadosL2 = [];
    for (let i = 0; i < manifesto.length; i++) for (let j = i + 1; j < manifesto.length; j++) {
        if (manifesto[i].sha256_L0 === manifesto[j].sha256_L0) duplicadosL0.push([manifesto[i].arquivo, manifesto[j].arquivo]);
        else if (manifesto[i].sha256_L2 && manifesto[i].sha256_L2 === manifesto[j].sha256_L2) duplicadosL2.push([manifesto[i].arquivo, manifesto[j].arquivo]);
    }
    const pares = (historico?.migrations ?? []).map(h => {
        const instrucoes = h.statements ?? [];
        const candidatos = manifesto.map(m => {
            const r = compararArquivoComInstrucoes(textos.get(m.arquivo), instrucoes);
            return { arquivo: m.arquivo, mesmoNome: m.nome === h.name, mesmaVersao: m.versao === h.version, ...r };
        }).filter(c => c.mesmoNome || c.mesmaVersao || c.status.startsWith('identico'));
        const identicos = candidatos.filter(c => c.status.startsWith('identico')).sort((a, b) => a.status.localeCompare(b.status) || a.arquivo.localeCompare(b.arquivo));
        const melhor = identicos[0];
        return {
            versao: h.version, nome: h.name, instrucoes: instrucoes.length,
            classificacao: melhor ? melhor.status : candidatos.some(c => c.status === 'nao_comparavel') ? 'nao_comparavel' : candidatos.length ? 'diferente' : 'sem_arquivo_local',
            versao_igual: melhor ? melhor.mesmaVersao : null,
            candidatos: candidatos.sort((a, b) => a.arquivo.localeCompare(b.arquivo)),
        };
    }).sort((a, b) => a.versao.localeCompare(b.versao));
    const contagem = {};
    for (const p of pares) contagem[p.classificacao] = (contagem[p.classificacao] ?? 0) + 1;
    return {
        versao_normalizador: VERSAO_NORMALIZADOR,
        teto_de_afirmacao: 'identidade de conteudo executavel (L2); efeito nao comprovado; nenhum par e classificado como equivalente',
        arquivos_locais: manifesto,
        duplicados_locais_L0: duplicadosL0,
        duplicados_locais_L2_sem_L0: duplicadosL2,
        pares,
        resumo: {
            arquivos_locais: manifesto.length,
            arquivos_nao_comparaveis: manifesto.filter(m => m.normalizacao !== 'ok').length,
            entradas_historico: pares.length,
            por_classificacao: contagem,
        },
    };
}

export function resumoPublico(r) {
    return { versao_normalizador: r.versao_normalizador, teto_de_afirmacao: r.teto_de_afirmacao, resumo: r.resumo };
}

function args(argv) {
    const o = {};
    for (let i = 0; i < argv.length; i += 2) {
        if (!argv[i].startsWith('--') || argv[i + 1] === undefined || o[argv[i].slice(2)] !== undefined) throw new Error('argumentos invalidos ou repetidos: ' + argv[i]);
        o[argv[i].slice(2)] = argv[i + 1];
    }
    for (const k of Object.keys(o)) if (!['migracoes', 'historico', 'saida', 'commit'].includes(k)) throw new Error('argumento desconhecido: ' + k);
    return o;
}

export function principal(argv = process.argv.slice(2)) {
    const o = args(argv);
    const inicio = new Date();
    const dir = o.migracoes ?? 'supabase/migrations';
    const historico = o.historico ? JSON.parse(readFileSync(o.historico, 'utf8')) : null;
    const resultado = { commit_base: o.commit ?? null, ...pareamento(dir, historico) };
    const textoResultado = jsonCanonico(resultado);
    const execucao = {
        inicio_utc: inicio.toISOString(), fim_utc: new Date().toISOString(),
        node: process.version, sha256_resultado: sha256Texto(textoResultado),
        com_historico: Boolean(historico),
    };
    if (o.saida) {
        mkdirSync(o.saida, { recursive: true });
        writeFileSync(join(o.saida, 'resultado.json'), textoResultado);
        writeFileSync(join(o.saida, 'execucao.json'), jsonCanonico(execucao));
        writeFileSync(join(o.saida, 'resumo-publico.json'), jsonCanonico(resumoPublico(resultado)));
    }
    console.log(JSON.stringify({ sha256_resultado: execucao.sha256_resultado, resumo: resultado.resumo }));
    return { resultado, execucao };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) principal();
