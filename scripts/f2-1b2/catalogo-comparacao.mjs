// F2.1b.2b — comparação nominal (puramente em memória) entre o catálogo reconstruído e a coleta hospedada.
// Não declara equivalência: "presente nos dois" é correspondência NOMINAL de atributos coletados.
// Ausência na coleta NÃO é ausência comprovada no banco hospedado (e vice-versa para o replay, que é parcial por construção).
import { CATEGORIAS, ATRIBUTOS_NAO_COLETADOS } from './catalogo-captura.mjs';

/** Influência dos stubs por categoria inteira (os stubs criam papéis, schemas, publicação e não instalam extensões). */
export const INFLUENCIA_STUB_CATEGORIA = Object.freeze({
    grants: 'papeis_stub_sem_privilegios_padrao',       // anon/authenticated são stubs e não há default privileges do Supabase
    extensoes: 'schema_extensions_stub_sem_extensoes',  // o schema extensions é stub e nenhuma extensão é instalada pelos stubs
    realtime: 'publicacao_stub',                        // a publicação supabase_realtime é criada pelo stub
});

const ordenar = v => Array.isArray(v) ? v.map(ordenar)
    : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, ordenar(v[k])])) : v;
const canon = v => JSON.stringify(ordenar(v));
const chaveDe = (cat, item) => canon(CATEGORIAS[cat].chave.map(k => item[k] ?? null));
const rotuloDe = (cat, item) => Object.fromEntries(CATEGORIAS[cat].chave.map(k => [k, item[k] ?? null]));

/**
 * Agrupa por identidade. Uma identidade com mais de um item é AMBÍGUA: nenhum dos itens é escolhido
 * (nem o primeiro) e a identidade não entra no mapa de comparáveis. `duplicadas` lista as ocorrências excedentes.
 */
function indexar(cat, itens) {
    const grupos = new Map(), duplicadas = [];
    for (const it of itens) {
        const k = chaveDe(cat, it);
        if (grupos.has(k)) { duplicadas.push(rotuloDe(cat, it)); grupos.get(k).push(it); } else grupos.set(k, [it]);
    }
    const mapa = new Map(), ambiguas = new Map();
    for (const [k, g] of grupos) (g.length === 1 ? mapa.set(k, g[0]) : ambiguas.set(k, g));
    return { mapa, ambiguas, duplicadas };
}

/** Conjuntos de chaves de objetos do replay que dependem de stubs, por categoria. */
function dependenciasStub(replay) {
    const d = replay?.dependencias_stub ?? {};
    const out = {};
    for (const cat of ['constraints', 'funcoes', 'politicas', 'views', 'colunas']) {
        out[cat] = new Set((d[cat] ?? []).map(i => chaveDe(cat, i)));
    }
    return out;
}

/**
 * Compara `replay` e `hospedado` (objetos {categoria: lista}). `hospedado[cat] === undefined` = categoria não coletada.
 * Cada diferença traz `flags` (influência de stub) e `conclusao`: 'conclusiva' | 'inconclusiva'.
 * Itens do replay marcados como dependentes de stub e itens de categorias inteiramente influenciadas são inconclusivos.
 */
export function compararCatalogos(replay, hospedado) {
    const dep = dependenciasStub(replay);
    const categorias = {};
    for (const cat of Object.keys(CATEGORIAS)) {
        const lr = replay?.[cat], lh = hospedado?.[cat];
        const base = { atributos_comparados: CATEGORIAS[cat].atributos, atributos_nao_coletados: ATRIBUTOS_NAO_COLETADOS[cat] };
        if (!Array.isArray(lh) || !Array.isArray(lr)) {
            categorias[cat] = { ...base, status: 'nao_coletada_ou_nao_capturada', lado_ausente: [!Array.isArray(lr) ? 'replay' : null, !Array.isArray(lh) ? 'hospedado' : null].filter(Boolean), contagens: null };
            continue;
        }
        const r = indexar(cat, lr), h = indexar(cat, lh);
        const flagCat = INFLUENCIA_STUB_CATEGORIA[cat] ?? null;
        const flagsDe = (k, lado) => {
            const f = [];
            if (flagCat) f.push(flagCat);
            if (lado === 'replay' && dep[cat]?.has(k)) f.push('referencia_objeto_stub');
            return f;
        };
        const concl = f => (f.length ? 'inconclusiva' : 'conclusiva');
        const nos_dois = [], so_replay = [], so_hospedado = [], divergentes = [];
        // Identidade duplicada em qualquer lado: inconclusiva, fora das correspondências e das diferenças.
        const identidades_ambiguas = [...new Set([...r.ambiguas.keys(), ...h.ambiguas.keys()])].sort().map(k => {
            const gr = r.ambiguas.get(k) ?? [], gh = h.ambiguas.get(k) ?? [];
            const exemplo = (gr[0] ?? gh[0]);
            const ocorrencias = { replay: gr.length || (r.mapa.has(k) ? 1 : 0), hospedado: gh.length || (h.mapa.has(k) ? 1 : 0) };
            return {
                chave: rotuloDe(cat, exemplo), lado: gr.length && gh.length ? 'ambos' : gr.length ? 'replay' : 'hospedado',
                ocorrencias, flags: ['identidade_duplicada'], conclusao: 'inconclusiva',
                nota: 'identidade duplicada: nenhum item foi escolhido para comparacao; nao conta como correspondencia nem como diferenca',
            };
        });
        const ambigua = k => r.ambiguas.has(k) || h.ambiguas.has(k);
        for (const k of [...r.mapa.keys()].sort()) {
            if (ambigua(k)) continue;
            const ir = r.mapa.get(k);
            if (h.mapa.has(k)) {
                const ih = h.mapa.get(k);
                const difs = CATEGORIAS[cat].atributos.filter(a => canon(ir[a] ?? null) !== canon(ih[a] ?? null));
                const f = flagsDe(k, 'replay');
                if (difs.length === 0) nos_dois.push({ chave: rotuloDe(cat, ir), flags: f });
                else divergentes.push({ chave: rotuloDe(cat, ir), atributos: difs.map(a => ({ atributo: a, replay: ir[a] ?? null, hospedado: ih[a] ?? null })), flags: f, conclusao: concl(f) });
            } else {
                const f = flagsDe(k, 'replay');
                so_replay.push({ chave: rotuloDe(cat, ir), flags: f, conclusao: concl(f), nota: 'nao consta na coleta hospedada (a coleta pode ser incompleta); nao e ausencia comprovada no banco' });
            }
        }
        for (const k of [...h.mapa.keys()].sort()) {
            if (r.mapa.has(k) || ambigua(k)) continue;
            const f = flagsDe(k, 'hospedado');
            so_hospedado.push({ chave: rotuloDe(cat, h.mapa.get(k)), flags: f, conclusao: concl(f), nota: 'nao reconstruido pelo replay local (pode vir de fora das migrations, de stubs ausentes ou de historico nao local)' });
        }
        const influenciados = [...nos_dois, ...so_replay, ...so_hospedado, ...divergentes].filter(x => x.flags.length).length;
        const inconclusivas = [...so_replay, ...so_hospedado, ...divergentes, ...identidades_ambiguas].filter(x => x.conclusao === 'inconclusiva').length;
        // Itens de cada lado cuja identidade é ambígua em QUALQUER lado (mantém os invariantes de contagem).
        const itensAmbiguos = lista => lista.filter(it => ambigua(chaveDe(cat, it))).length;
        categorias[cat] = {
            ...base, status: 'comparada',
            contagens: {
                replay: lr.length, hospedado: lh.length,
                nos_dois_atributos_iguais: nos_dois.length, atributos_divergentes: divergentes.length,
                so_replay: so_replay.length, so_hospedado: so_hospedado.length,
                influenciados_por_stub: influenciados, comparacoes_inconclusivas: inconclusivas,
                chaves_duplicadas_replay: r.duplicadas.length, chaves_duplicadas_hospedado: h.duplicadas.length,
                // Invariantes: replay = nos_dois + divergentes + so_replay + itens_ambiguos_replay (idem hospedado).
                identidades_ambiguas: identidades_ambiguas.length,
                itens_ambiguos_replay: itensAmbiguos(lr), itens_ambiguos_hospedado: itensAmbiguos(lh),
            },
            nos_dois, atributos_divergentes: divergentes, so_replay, so_hospedado, identidades_ambiguas,
            chaves_duplicadas: { replay: r.duplicadas, hospedado: h.duplicadas },
        };
    }
    return categorias;
}

/** Soma as contagens por classe (sem nomes). */
export function resumirContagens(categorias) {
    const total = { categorias_comparadas: 0, categorias_nao_comparadas: 0, replay: 0, hospedado: 0, nos_dois_atributos_iguais: 0, atributos_divergentes: 0, so_replay: 0, so_hospedado: 0, influenciados_por_stub: 0, comparacoes_inconclusivas: 0, identidades_ambiguas: 0, itens_ambiguos_replay: 0, itens_ambiguos_hospedado: 0 };
    const por_categoria = {};
    for (const [cat, v] of Object.entries(categorias)) {
        if (v.status !== 'comparada') { total.categorias_nao_comparadas++; por_categoria[cat] = { status: v.status }; continue; }
        total.categorias_comparadas++;
        for (const k of Object.keys(total)) if (k in v.contagens) total[k] += v.contagens[k];
        por_categoria[cat] = { status: 'comparada', ...Object.fromEntries(Object.entries(v.contagens).filter(([k]) => !k.startsWith('chaves_duplicadas'))) };
    }
    return { total, por_categoria };
}
