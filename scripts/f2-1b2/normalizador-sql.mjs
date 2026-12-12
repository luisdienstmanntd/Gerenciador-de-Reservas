// F2.1b.2a — normalizador SQL conservador (analisador léxico estrito do PostgreSQL 17).
// Módulo puro: sem rede, sem banco, sem sistema de arquivos. Princípio: só pode errar para o lado
// "diferente" ou "nao_comparavel", nunca para "idêntico". Não é um parser: produz fluxo de tokens.
import { createHash } from 'node:crypto';

export const VERSAO_NORMALIZADOR = 'f2-1b2a/2';

/**
 * Premissas léxicas (R01). Os valores abaixo são os PADRÕES compilados do PostgreSQL 17 (scan.l/guc), usados
 * como premissa de análise. NÃO são a configuração histórica do banco hospedado, que não foi coletada:
 * o padrão atual não comprova a configuração em que uma migration foi aplicada.
 * Uma comparação só é aceita quando o texto não contém construções cujo significado depende dessas
 * configurações (ver `sensibilidade`), ou quando o chamador atesta explicitamente `configuracaoVerificada`.
 */
export const PREMISSAS_LEXICAS = Object.freeze({
    standard_conforming_strings: 'on',
    backslash_quote: 'safe_encoding',
    client_encoding: 'UTF8',
    server_encoding: 'UTF8',
    situacao: 'premissa_nao_verificada_no_historico',
});

/** Texto cujo aparecimento em qualquer token (fora de comentários) indica mudança de modo léxico dentro do arquivo. */
const MENCAO_CONFIGURACAO = /standard_conforming_strings|backslash_quote|escape_string_warning|client_encoding|server_encoding/i;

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

// Continuação de literal (scan.l REL_17_STABLE: quotecontinue = whitespace_with_newline quote):
//   non_newline_space [ \t\f\v]; newline [\n\r]; comment = "--" até a quebra; special_whitespace = space+ | comment newline.
// Ou seja: (espaço horizontal | comentário de linha)*, ao menos uma quebra de linha, (espaço | comentário de linha com quebra)*, aspa.
// Comentário de bloco NÃO vale. Conferido contra o código-fonte oficial (ver docs e testes diferenciais).
const CONTINUACAO = /(?:[ \t\f\v]|--[^\n\r]*)*[\n\r](?:[ \t\n\r\f\v]|--[^\n\r]*[\n\r])*'/y;
// hexinteger 0[xX](_?hexdigit)+ ; octinteger 0[oO](_?octdigit)+ ; bininteger 0[bB](_?bindigit)+ (o sublinhado pode vir logo após o prefixo)
const NUMERO = /(?:0[xX](?:_?[0-9a-fA-F])+|0[oO](?:_?[0-7])+|0[bB](?:_?[01])+|(?:[0-9]+(?:_[0-9]+)*(?:\.(?!\.)(?:[0-9]+(?:_[0-9]+)*)?)?|\.[0-9]+(?:_[0-9]+)*)(?:[eE][+-]?[0-9]+(?:_[0-9]+)*)?)/y;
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

// Lê literal entre aspas simples a partir da aspa de abertura. Devolve segmentos, comentários de continuação e sensibilidade.
const HEX = /^[0-9A-Fa-f]+$/;
function lerLiteral(s, abertura, prefixoLen, escape, dobraAspas, tipo) {
    const segmentos = [];
    const comentarios = [];
    const sens = { standard_conforming_strings: 0, backslash_quote: 0, codificacao: 0 };
    if (tipo === 'literal_unicode') sens.standard_conforming_strings++; // U&'...' é erro com standard_conforming_strings=off
    let segInicio = abertura - prefixoLen;
    let j = abertura + 1;
    for (;;) {
        if (j >= s.length) throw new Malformado('LITERAL_NAO_TERMINADO', abertura);
        const c = s[j];
        if (escape && c === '\\') {
            if (j + 1 >= s.length) throw new Malformado('ESCAPE_PENDENTE', j);
            const n = s[j + 1];
            if (n === 'u' || n === 'U') {
                const digitos = n === 'u' ? 4 : 8;
                const hex = s.slice(j + 2, j + 2 + digitos);
                if (hex.length !== digitos || !HEX.test(hex)) throw new Malformado('ESCAPE_UNICODE_INVALIDO', j);
                const codigo = parseInt(hex, 16);
                if (codigo === 0 || codigo > 0x10ffff || (codigo >= 0xd800 && codigo <= 0xdfff)) throw new Malformado('ESCAPE_UNICODE_INVALIDO', j);
                sens.codificacao++;
                j += 2 + digitos; continue;
            }
            if (n >= '0' && n <= '7') sens.codificacao++;
            else if ((n === 'x' || n === 'X') && /[0-9A-Fa-f]/.test(s[j + 2] ?? '')) { if (n === 'x') sens.codificacao++; }
            else if (n === "'") sens.backslash_quote++;
            j += 2; continue;
        }
        if (!escape && c === '\\' && (tipo === 'literal' || tipo === 'literal_nacional' || tipo === 'literal_unicode')) {
            sens.standard_conforming_strings++; // com standard_conforming_strings=off a barra invertida escaparia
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
            return { fim: j, segmentos, comentarios, sens };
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

function tokenizar(s, inicio, sensTotal) {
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
            const r = lerLiteral(s, abertura, pref, escape, dobra, tipo);
            for (const k of Object.keys(r.sens)) sensTotal[k] += r.sens[k];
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
    for (const tk of tokens) {
        if (tk.t !== 'comentario' && MENCAO_CONFIGURACAO.test(tk.v)) throw new Malformado('MODO_LEXER_ALTERADO', 0);
    }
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
        const sensibilidade = { standard_conforming_strings: 0, backslash_quote: 0, codificacao: 0 };
        const tokens = tokenizar(texto, inicio, sensibilidade);
        posProcessar(texto, tokens);
        const l1 = tokens.map(t => (t.c ? { t: t.t, v: t.v, c: t.c } : { t: t.t, v: t.v }));
        const l2 = fluxoL2(tokens);
        return { ok: true, tokens: l1, l0: sha256(bytes), l1: hashFluxo(l1), l2: hashFluxo(l2), avisos, sensibilidade, premissas: PREMISSAS_LEXICAS };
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

/** Há construção cujo significado depende de configuração (R01)? */
export function sensivelAConfiguracao(n) {
    return Object.values(n.sensibilidade).some(v => v > 0);
}

/**
 * R01: sem atestado explícito (`opcoes.configuracaoVerificada === true`) de que as premissas léxicas valem para o texto,
 * qualquer comparação que envolva construção sensível à configuração é recusada (nunca conclui identidade nem diferença).
 */
function bloqueioConfiguracao(normalizados, opcoes) {
    if (opcoes.configuracaoVerificada === true) return null;
    if (!normalizados.some(sensivelAConfiguracao)) return null;
    return { status: 'nao_comparavel', motivo: 'CONFIGURACAO_DESCONHECIDA', motivos: ['CONFIGURACAO_DESCONHECIDA'] };
}

/** Compara dois textos. Status: identico_L0 | identico_L1 | identico_L2 | diferente | nao_comparavel. */
export function comparar(a, b, opcoes = {}) {
    const na = normalizar(a, opcoes), nb = normalizar(b, opcoes);
    if (!na.ok || !nb.ok) {
        return { status: 'nao_comparavel', motivos: [na.ok ? null : na.motivo, nb.ok ? null : nb.motivo], identicoL0: false };
    }
    if (na.l0 === nb.l0) return { status: 'identico_L0' };
    const bloqueio = bloqueioConfiguracao([na, nb], opcoes);
    if (bloqueio) return bloqueio;
    if (iguais(na.tokens, nb.tokens)) return { status: 'identico_L1' };
    if (iguais(fluxoL2(na.tokens), fluxoL2(nb.tokens))) return { status: 'identico_L2' };
    const d = dobrarLiterais(fluxoL2(na.tokens)), e = dobrarLiterais(fluxoL2(nb.tokens));
    return {
        status: 'diferente',
        primeiraDivergenciaL2: primeiraDivergencia(fluxoL2(na.tokens), fluxoL2(nb.tokens)),
        diagnostico: { identicoAposDobraDeLiterais: iguais(d, e) },
    };
}

/**
 * Divide um fluxo de tokens nas fronteiras `;` de NÍVEL SUPERIOR (R05).
 * Não é um parser SQL: apenas recusa o que não consegue afirmar ser de nível superior.
 * Retorna { ok:true, instrucoes } ou { ok:false, motivo }. Só o último segmento vazio é descartado.
 */
export function dividirInstrucoes(fluxo) {
    const out = [[]];
    let prof = 0;
    const sig = fluxo.filter(t => t.t !== 'comentario');
    for (let k = 0; k < sig.length - 1; k++) {
        if (sig[k].t === 'palavra' && sig[k].v.toLowerCase() === 'begin' && sig[k + 1].t === 'palavra' && sig[k + 1].v.toLowerCase() === 'atomic') {
            return { ok: false, motivo: 'ESTRUTURA_NAO_RECONHECIDA' };
        }
    }
    for (const t of fluxo) {
        if (t.t === 'pontuacao') {
            if (t.v === '(' || t.v === '[') prof++;
            else if (t.v === ')' || t.v === ']') { prof--; if (prof < 0) return { ok: false, motivo: 'DELIMITADORES_DESBALANCEADOS' }; }
            else if (t.v === ';') {
                if (prof > 0) return { ok: false, motivo: 'PONTO_E_VIRGULA_ANINHADO' };
                out.push([]);
                continue;
            }
        }
        out.at(-1).push(t);
    }
    if (prof !== 0) return { ok: false, motivo: 'DELIMITADORES_DESBALANCEADOS' };
    if (out.at(-1).length === 0) out.pop();
    // Comentário(s) depois do último `;` não são uma instrução: ficam anexados à instrução anterior (mesma regra nos dois lados).
    if (out.length > 1 && out.at(-1).length > 0 && out.at(-1).every(t => t.t === 'comentario')) { const resto = out.pop(); out.at(-1).push(...resto); }
    return { ok: true, instrucoes: out };
}

/**
 * Compara um arquivo com os elementos do histórico PRESERVANDO as fronteiras dos elementos (R05):
 * cada elemento é dividido isoladamente (uma instrução nunca atravessa dois elementos) e a sequência de instruções
 * do arquivo é comparada, na ordem, com a concatenação das instruções dos elementos; o número de instruções por
 * elemento é registrado em `elementosHistorico`. Elemento sem instrução, com instrução vazia (`;;`), com `;` aninhado
 * ou com estrutura não reconhecida → nao_comparavel (nunca presume fronteira).
 */
export function compararArquivoComInstrucoes(texto, instrucoes, opcoes = {}) {
    const nf = normalizar(texto, opcoes);
    if (!nf.ok) return { status: 'nao_comparavel', origem: 'arquivo', motivo: nf.motivo, offset: nf.offset };
    const ns = [];
    for (let k = 0; k < instrucoes.length; k++) {
        const r = normalizar(instrucoes[k], opcoes);
        if (!r.ok) return { status: 'nao_comparavel', origem: 'historico', indice: k, motivo: r.motivo, offset: r.offset };
        ns.push(r);
    }
    const bloqueio = bloqueioConfiguracao([nf, ...ns], opcoes);
    if (bloqueio) return { ...bloqueio, origem: 'configuracao' };
    const da = dividirInstrucoes(nf.tokens);
    if (!da.ok) return { status: 'nao_comparavel', origem: 'arquivo', motivo: da.motivo };
    const b1 = [], elementos = [];
    for (let k = 0; k < ns.length; k++) {
        const d = dividirInstrucoes(ns[k].tokens);
        if (!d.ok) return { status: 'nao_comparavel', origem: 'historico', indice: k, motivo: d.motivo };
        if (d.instrucoes.length === 0 || d.instrucoes.every(i => i.every(t => t.t === 'comentario'))) {
            return { status: 'nao_comparavel', origem: 'historico', indice: k, motivo: 'ELEMENTO_SEM_INSTRUCAO' };
        }
        if (d.instrucoes.some(i => i.length === 0)) {
            return { status: 'nao_comparavel', origem: 'historico', indice: k, motivo: 'ELEMENTO_COM_INSTRUCAO_VAZIA' };
        }
        // Cada elemento é dividido isoladamente: instruções nunca atravessam a fronteira de um elemento.
        elementos.push(d.instrucoes.length);
        b1.push(...d.instrucoes);
    }
    const a1 = da.instrucoes;
    const a2 = a1.map(fluxoL2);
    if (a2.length > 0 && a2.at(-1).length === 0) a2.pop(); // só comentário após o último `;`
    const b2 = b1.map(fluxoL2);
    const base = { instrucoesArquivo: a1.length, instrucoesHistorico: b1.length, elementosHistorico: elementos };
    if (a1.length === b1.length && iguais(a1, b1)) return { status: 'identico_L1', instrucoes: a1.length, elementosHistorico: elementos };
    if (iguais(a2, b2)) return { status: 'identico_L2', instrucoes: a2.length, elementosHistorico: elementos };
    if (a2.length !== b2.length) {
        return { status: 'diferente', motivo: 'estrutura_diferente', ...base, instrucoesArquivo: a2.length, hashL2Arquivo: hashFluxo(a2), hashL2Historico: hashFluxo(b2) };
    }
    const divergentes = a2.map((x, k) => (iguais(x, b2[k]) ? -1 : k)).filter(k => k >= 0);
    return { status: 'diferente', motivo: 'conteudo_diferente', ...base, instrucoesArquivo: a2.length, divergentes, hashL2Arquivo: hashFluxo(a2), hashL2Historico: hashFluxo(b2) };
}
