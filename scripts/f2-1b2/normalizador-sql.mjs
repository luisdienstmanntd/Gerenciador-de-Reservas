// F2.1b.2a — normalizador SQL conservador (analisador léxico estrito do PostgreSQL 17).
// Módulo puro: sem rede, sem banco, sem sistema de arquivos. Princípio: só pode errar para o lado
// "diferente" ou "nao_comparavel", nunca para "idêntico". Não é um parser: produz fluxo de tokens.
import { createHash } from 'node:crypto';

export const VERSAO_NORMALIZADOR = 'f2-1b2a/1';

// Separador entre segmentos de um literal continuado por quebra de linha. É um caractere de controle,
// rejeitado em qualquer entrada, portanto nunca ocorre no texto de origem.
const SEG = '\u0001';

const ID_INICIO = c => (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_' || c >= '\u0080';
const ID_CONT = c => ID_INICIO(c) || (c >= '0' && c <= '9') || c === '$';
const DIG = c => c >= '0' && c <= '9';
const ESPACO = c => c === ' ' || c === '\t' || c === '\n' || c === '\r' || c === '\f' || c === '\v';
const NL = c => c === '\n' || c === '\r';
const OP_CHARS = '~!@#^&|`?+-*/%<>=';
const OP_FORTE = '~!@#^&|`?%';
const PONTUACAO = ',()[].;:';

// Continuação de literal (scan.l, quotecontinue): espaço horizontal ou comentário de linha, ao menos uma
// quebra de linha, espaço/comentário de linha completo, e uma aspa simples. Comentário de bloco NÃO vale.
const CONTINUACAO = /(?:[ \t\f]|--[^\n\r]*)*[\n\r](?:[ \t\n\r\f\v]|--[^\n\r]*[\n\r])*'/y;
const NUMERO = /(?:0[xX][0-9a-fA-F]+(?:_[0-9a-fA-F]+)*|0[oO][0-7]+(?:_[0-7]+)*|0[bB][01]+(?:_[01]+)*|(?:[0-9]+(?:_[0-9]+)*(?:\.(?!\.)(?:[0-9]+(?:_[0-9]+)*)?)?|\.[0-9]+(?:_[0-9]+)*)(?:[eE][+-]?[0-9]+(?:_[0-9]+)*)?)/y;
const TAG_DOLAR = /\$(?:[A-Za-z_\u0080-￿][A-Za-z_0-9\u0080-￿]*)?\$/y;

class Malformado extends Error {
    constructor(motivo, offset) { super(motivo); this.motivo = motivo; this.offset = offset; }
}

function decodificar(entrada, opcoes) {
    let texto;
    if (typeof entrada === 'string') {
        if (!entrada.isWellFormed()) {
            return { erro: { motivo: 'UNICODE_INVALIDO', offset: entrada.toWellFormed().split('�').length > 1 ? entrada.search(/[\ud800-\udfff]/) : 0 } };
        }
        texto = entrada;
    } else {
        try { texto = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(entrada); }
        catch { return { erro: { motivo: 'UTF8_INVALIDO', offset: 0 } }; }
    }
    return { texto };
}

function verificarCaracteres(s, inicio) {
    for (let i = inicio; i < s.length; i++) {
        const k = s.charCodeAt(i);
        if (k === 0) throw new Malformado('NUL', i);
        if ((k < 0x20 && !(k >= 9 && k <= 13)) || k === 0x7f || (k >= 0x80 && k <= 0x9f)) throw new Malformado('CONTROLE', i);
        if (k === 0xfeff) throw new Malformado('BOM_FORA_DO_INICIO', i);
    }
}

function pularEspacoEComentario(s, i) {
    let j = i;
    for (;;) {
        if (j < s.length && ESPACO(s[j])) { j++; continue; }
        if (s.startsWith('--', j)) { while (j < s.length && !NL(s[j])) j++; continue; }
        if (s.startsWith('/*', j)) {
            let nivel = 1, k = j + 2;
            while (k < s.length && nivel > 0) {
                if (s.startsWith('/*', k)) { nivel++; k += 2; }
                else if (s.startsWith('*/', k)) { nivel--; k += 2; }
                else k++;
            }
            if (nivel > 0) return j;
            j = k; continue;
        }
        return j;
    }
}

// Lê literal entre aspas simples a partir da aspa de abertura. Devolve segmentos e comentários de continuação.
function lerLiteral(s, abertura, prefixoLen, escape, dobraAspas) {
    const segmentos = [];
    const comentarios = [];
    let segInicio = abertura - prefixoLen;
    let j = abertura + 1;
    for (;;) {
        if (j >= s.length) throw new Malformado('LITERAL_NAO_TERMINADO', abertura);
        const c = s[j];
        if (escape && c === '\\') {
            if (j + 1 >= s.length) throw new Malformado('ESCAPE_PENDENTE', j);
            j += 2; continue;
        }
        if (c === "'") {
            if (dobraAspas && s[j + 1] === "'") { j += 2; continue; }
            j++;
            segmentos.push(s.slice(segInicio, j));
            CONTINUACAO.lastIndex = j;
            const m = CONTINUACAO.exec(s);
            if (m) {
                const regiao = m[0];
                for (const cm of regiao.matchAll(/--[^\n\r]*/g)) comentarios.push(cm[0]);
                j += regiao.length; // posição logo após a aspa de abertura do próximo segmento
                segInicio = j - 1;
                continue;
            }
            const k = pularEspacoEComentario(s, j);
            if (s[k] === "'") throw new Malformado('LITERAIS_ADJACENTES_SEM_QUEBRA', k);
            return { fim: j, segmentos, comentarios };
        }
        j++;
    }
}

function lerOperador(s, i) {
    let j = i;
    while (j < s.length && OP_CHARS.includes(s[j])) {
        if (s.startsWith('--', j) || s.startsWith('/*', j)) break;
        j++;
    }
    let op = s.slice(i, j);
    if (op.length > 1) {
        let forte = false;
        for (const c of op) if (OP_FORTE.includes(c)) { forte = true; break; }
        if (!forte) while (op.length > 1 && (op.endsWith('+') || op.endsWith('-'))) op = op.slice(0, -1);
    }
    return op;
}

function tokenizar(s, inicio) {
    const tokens = [];
    const n = s.length;
    let i = inicio;
    while (i < n) {
        const c = s[i];
        if (ESPACO(c)) { i++; continue; }
        if (c === '-' && s[i + 1] === '-') {
            let j = i; while (j < n && !NL(s[j])) j++;
            tokens.push({ t: 'comentario', v: s.slice(i, j) }); i = j; continue;
        }
        if (c === '/' && s[i + 1] === '*') {
            let nivel = 1, k = i + 2;
            while (k < n && nivel > 0) {
                if (s.startsWith('/*', k)) { nivel++; k += 2; }
                else if (s.startsWith('*/', k)) { nivel--; k += 2; }
                else k++;
            }
            if (nivel > 0) throw new Malformado('COMENTARIO_NAO_TERMINADO', i);
            tokens.push({ t: 'comentario', v: s.slice(i, k) }); i = k; continue;
        }
        // literais com prefixo (somente no início de token)
        let tipo = null, pref = 0, escape = false, dobra = true;
        if (c === "'") { tipo = 'literal'; }
        else if ((c === 'e' || c === 'E') && s[i + 1] === "'") { tipo = 'literal_e'; pref = 1; escape = true; }
        else if ((c === 'b' || c === 'B') && s[i + 1] === "'") { tipo = 'literal_bits'; pref = 1; dobra = false; }
        else if ((c === 'x' || c === 'X') && s[i + 1] === "'") { tipo = 'literal_hex'; pref = 1; dobra = false; }
        else if ((c === 'n' || c === 'N') && s[i + 1] === "'") { tipo = 'literal_nacional'; pref = 1; }
        else if ((c === 'u' || c === 'U') && s[i + 1] === '&' && s[i + 2] === "'") { tipo = 'literal_unicode'; pref = 2; }
        if (tipo) {
            const abertura = i + pref;
            const r = lerLiteral(s, abertura, pref, escape, dobra);
            const tk = { t: tipo, v: r.segmentos.join(SEG) };
            if (r.comentarios.length) tk.c = r.comentarios;
            tokens.push(tk); i = r.fim; continue;
        }
        if (c === '"' || ((c === 'u' || c === 'U') && s[i + 1] === '&' && s[i + 2] === '"')) {
            const unicode = c !== '"';
            const abertura = unicode ? i + 2 : i;
            let j = abertura + 1;
            for (;;) {
                if (j >= n) throw new Malformado('IDENTIFICADOR_NAO_TERMINADO', abertura);
                if (s[j] === '"') { if (s[j + 1] === '"') { j += 2; continue; } break; }
                j++;
            }
            if (j === abertura + 1) throw new Malformado('IDENTIFICADOR_VAZIO', abertura);
            tokens.push({ t: unicode ? 'identificador_unicode' : 'identificador_aspas', v: s.slice(i, j + 1) });
            i = j + 1; continue;
        }
        if (c === '$') {
            if (DIG(s[i + 1] ?? '')) {
                let j = i + 1; while (j < n && DIG(s[j])) j++;
                if (j < n && ID_CONT(s[j])) throw new Malformado('PARAMETRO_COM_LIXO', i);
                tokens.push({ t: 'parametro', v: s.slice(i, j) }); i = j; continue;
            }
            TAG_DOLAR.lastIndex = i;
            const m = TAG_DOLAR.exec(s);
            if (!m) throw new Malformado('CARACTERE_DESCONHECIDO', i);
            const delim = m[0];
            const fim = s.indexOf(delim, i + delim.length);
            if (fim < 0) throw new Malformado('DOLLAR_QUOTE_NAO_TERMINADO', i);
            tokens.push({ t: 'dollar', v: s.slice(i, fim + delim.length) });
            i = fim + delim.length; continue;
        }
        if (DIG(c) || (c === '.' && DIG(s[i + 1] ?? ''))) {
            NUMERO.lastIndex = i;
            const m = NUMERO.exec(s);
            const j = i + m[0].length;
            if (j < n && ID_CONT(s[j])) throw new Malformado('NUMERO_COM_LIXO', i);
            tokens.push({ t: 'numero', v: m[0] }); i = j; continue;
        }
        if (ID_INICIO(c)) {
            let j = i + 1; while (j < n && ID_CONT(s[j])) j++;
            tokens.push({ t: 'palavra', v: s.slice(i, j) }); i = j; continue;
        }
        if (c === ':' && s[i + 1] === ':') { tokens.push({ t: 'pontuacao', v: '::' }); i += 2; continue; }
        if (c === ':' && s[i + 1] === '=') { tokens.push({ t: 'pontuacao', v: ':=' }); i += 2; continue; }
        if (c === '.' && s[i + 1] === '.') { tokens.push({ t: 'pontuacao', v: '..' }); i += 2; continue; }
        if (PONTUACAO.includes(c)) { tokens.push({ t: 'pontuacao', v: c }); i++; continue; }
        if (OP_CHARS.includes(c)) {
            const op = lerOperador(s, i);
            tokens.push({ t: 'operador', v: op }); i += op.length; continue;
        }
        throw new Malformado('CARACTERE_DESCONHECIDO', i);
    }
    return tokens;
}

function posProcessar(s, tokens) {
    if (/standard_conforming_strings/i.test(s)) throw new Malformado('MODO_LEXER_ALTERADO', s.search(/standard_conforming_strings/i));
    for (let k = 0; k < tokens.length; k++) {
        const tk = tokens[k];
        if (tk.t === 'palavra' && tk.v.toLowerCase() === 'uescape') {
            const prox = tokens.slice(k + 1).find(x => x.t !== 'comentario');
            const corpo = prox && prox.t === 'literal' && !prox.v.includes(SEG) ? prox.v.slice(1, -1) : null;
            if (corpo === null || [...corpo].length !== 1 || /[0-9a-fA-F+'"\s]/.test(corpo)) throw new Malformado('UESCAPE_INVALIDO', 0);
        }
    }
}

const sha256 = x => createHash('sha256').update(x).digest('hex');

export function hashBytes(entrada) {
    return sha256(typeof entrada === 'string' ? Buffer.from(entrada, 'utf8') : Buffer.from(entrada));
}

export function fluxoL2(tokens) {
    return tokens.filter(t => t.t !== 'comentario').map(t => ({ t: t.t, v: t.v }));
}

export function hashFluxo(fluxo) { return sha256(JSON.stringify(fluxo)); }

/**
 * Normaliza um texto SQL. `entrada`: string ou Uint8Array (UTF-8). Opções: { aceitarBom: boolean }.
 * Sucesso: { ok:true, tokens, l0, l1, l2, avisos }. Falha: { ok:false, motivo, offset } (sem copiar o trecho).
 */
export function normalizar(entrada, opcoes = {}) {
    const d = decodificar(entrada, opcoes);
    if (d.erro) return { ok: false, ...d.erro };
    const bytes = typeof entrada === 'string' ? Buffer.from(entrada, 'utf8') : Buffer.from(entrada);
    const texto = d.texto;
    try {
        let inicio = 0;
        const avisos = { bom: false, fimDeLinha: { lf: 0, crlf: 0, cr: 0 } };
        if (texto.charCodeAt(0) === 0xfeff) {
            if (!opcoes.aceitarBom) throw new Malformado('BOM_NAO_ACEITO', 0);
            inicio = 1; avisos.bom = true;
        }
        verificarCaracteres(texto, inicio);
        for (const m of texto.matchAll(/\r\n|\n|\r/g)) {
            if (m[0] === '\r\n') avisos.fimDeLinha.crlf++; else if (m[0] === '\n') avisos.fimDeLinha.lf++; else avisos.fimDeLinha.cr++;
        }
        const tokens = tokenizar(texto, inicio);
        posProcessar(texto, tokens);
        const l1 = tokens.map(t => (t.c ? { t: t.t, v: t.v, c: t.c } : { t: t.t, v: t.v }));
        const l2 = fluxoL2(tokens);
        return { ok: true, tokens: l1, l0: sha256(bytes), l1: hashFluxo(l1), l2: hashFluxo(l2), avisos };
    } catch (e) {
        if (e instanceof Malformado) return { ok: false, motivo: e.motivo, offset: e.offset };
        throw e;
    }
}

function iguais(a, b) {
    if (a.length !== b.length) return false;
    return JSON.stringify(a) === JSON.stringify(b);
}

function primeiraDivergencia(a, b) {
    const n = Math.min(a.length, b.length);
    for (let i = 0; i < n; i++) if (a[i].t !== b[i].t || a[i].v !== b[i].v) return i;
    return n;
}

/** Diagnóstico (nunca conta como L2): dobra de literais continuados por quebra de linha. */
export function dobrarLiterais(fluxo) {
    return fluxo.map(t => {
        if (!t.v.includes(SEG) || !t.t.startsWith('literal')) return t;
        const seg = t.v.split(SEG);
        return { t: t.t, v: seg[0].slice(0, -1) + seg.slice(1, -1).map(x => x.slice(1, -1)).join('') + seg.at(-1).slice(seg.length > 1 ? 1 : 0) };
    });
}

/** Compara dois textos. Status: identico_L0 | identico_L1 | identico_L2 | diferente | nao_comparavel. */
export function comparar(a, b, opcoes = {}) {
    const na = normalizar(a, opcoes), nb = normalizar(b, opcoes);
    if (!na.ok || !nb.ok) {
        return { status: 'nao_comparavel', motivos: [na.ok ? null : na.motivo, nb.ok ? null : nb.motivo], identicoL0: false };
    }
    if (na.l0 === nb.l0) return { status: 'identico_L0' };
    if (iguais(na.tokens, nb.tokens)) return { status: 'identico_L1' };
    if (iguais(fluxoL2(na.tokens), fluxoL2(nb.tokens))) return { status: 'identico_L2' };
    const d = dobrarLiterais(fluxoL2(na.tokens)), e = dobrarLiterais(fluxoL2(nb.tokens));
    return {
        status: 'diferente',
        primeiraDivergenciaL2: primeiraDivergencia(fluxoL2(na.tokens), fluxoL2(nb.tokens)),
        diagnostico: { identicoAposDobraDeLiterais: iguais(d, e) },
    };
}

/** Divide um fluxo de tokens nos `;` de nível superior. Descarta somente o último segmento se vazio. */
export function dividirInstrucoes(fluxo) {
    const out = [[]];
    for (const t of fluxo) {
        if (t.t === 'pontuacao' && t.v === ';') out.push([]);
        else out.at(-1).push(t);
    }
    if (out.at(-1).length === 0) out.pop();
    return out;
}

/** Compara um arquivo (texto) com uma lista de instruções do histórico, elemento a elemento após a divisão em `;`. */
export function compararArquivoComInstrucoes(texto, instrucoes, opcoes = {}) {
    const nf = normalizar(texto, opcoes);
    if (!nf.ok) return { status: 'nao_comparavel', origem: 'arquivo', motivo: nf.motivo, offset: nf.offset };
    const ns = [];
    for (let k = 0; k < instrucoes.length; k++) {
        const r = normalizar(instrucoes[k], opcoes);
        if (!r.ok) return { status: 'nao_comparavel', origem: 'historico', indice: k, motivo: r.motivo, offset: r.offset };
        ns.push(r);
    }
    const lado = (fluxoArq, fluxosHist) => {
        const a = dividirInstrucoes(fluxoArq);
        const b = fluxosHist.flatMap(f => dividirInstrucoes(f));
        return { a, b };
    };
    const l1 = lado(nf.tokens, ns.map(r => r.tokens));
    if (iguais(l1.a, l1.b)) return { status: 'identico_L1', instrucoes: l1.a.length };
    const l2 = lado(fluxoL2(nf.tokens), ns.map(r => fluxoL2(r.tokens)));
    if (iguais(l2.a, l2.b)) return { status: 'identico_L2', instrucoes: l2.a.length };
    return {
        status: 'diferente',
        motivo: l2.a.length !== l2.b.length ? 'estrutura_diferente' : 'conteudo_diferente',
        instrucoesArquivo: l2.a.length,
        instrucoesHistorico: l2.b.length,
        hashL2Arquivo: hashFluxo(l2.a),
        hashL2Historico: hashFluxo(l2.b),
    };
}
