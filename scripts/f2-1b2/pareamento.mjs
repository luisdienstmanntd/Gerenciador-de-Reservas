// F2.1b.2a — manifesto L0 das migrations locais e pareamento textual com o histórico.
// Somente leitura de arquivos locais; sem rede, sem banco. O histórico (privado) é opcional e só entra por --historico.
import { readFileSync, readdirSync, mkdirSync, realpathSync, existsSync, lstatSync, openSync, writeSync, closeSync, constants } from 'node:fs';
import { join, resolve, sep, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { normalizar, hashBytes, compararArquivoComInstrucoes, sensivelAConfiguracao, VERSAO_NORMALIZADOR, PREMISSAS_LEXICAS } from './normalizador-sql.mjs';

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
            ? { ...base, normalizacao: 'ok', sha256_L1: n.l1, sha256_L2: n.l2, fim_de_linha: n.avisos.fimDeLinha, bom: n.avisos.bom, sensivel_a_configuracao: sensivelAConfiguracao(n), sensibilidade: n.sensibilidade }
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
        const todos = manifesto.map(m => {
            const r = compararArquivoComInstrucoes(textos.get(m.arquivo), instrucoes);
            return { arquivo: m.arquivo, mesmoNome: m.nome === h.name, mesmaVersao: m.versao === h.version, ...r };
        });
        const identicos = todos.filter(c => c.status.startsWith('identico')).sort((a, b) => a.status.localeCompare(b.status) || a.arquivo.localeCompare(b.arquivo));
        // Inconclusão causada pelo histórico vale para todos os arquivos: registrada UMA vez.
        const doHistorico = todos.find(c => c.origem === 'historico');
        const historicoInconclusivo = doHistorico ? { indice: doHistorico.indice ?? null, motivo: doHistorico.motivo ?? null } : null;
        const inconclusivos = todos.filter(c => c.status === 'nao_comparavel' && c.origem !== 'historico')
            .map(c => ({ arquivo: c.arquivo, origem: c.origem ?? null, motivo: c.motivo ?? null }));
        const porNomeOuVersao = todos.filter(c => c.status === 'diferente' && (c.mesmoNome || c.mesmaVersao));
        const melhor = identicos[0];
        // R06: "sem correspondência" só vale quando histórico e TODOS os arquivos locais foram comparáveis.
        const classificacao = melhor ? melhor.status
            : (historicoInconclusivo || inconclusivos.length) ? 'inconclusivo'
            : porNomeOuVersao.length ? 'diferente' : 'sem_correspondencia_entre_comparaveis';
        return {
            versao: h.version, nome: h.name, instrucoes: instrucoes.length,
            classificacao,
            ambiguo: identicos.length > 1,
            versao_igual: melhor ? melhor.mesmaVersao : null,
            identicos: identicos.map(c => ({ arquivo: c.arquivo, status: c.status, mesmaVersao: c.mesmaVersao, mesmoNome: c.mesmoNome })),
            historico_inconclusivo: historicoInconclusivo,
            inconclusivos,
            candidatos: [...identicos, ...porNomeOuVersao, ...todos.filter(c => c.status === 'nao_comparavel' && c.origem !== 'historico')]
                .filter((c, i, v) => v.indexOf(c) === i).sort((a, b) => a.arquivo.localeCompare(b.arquivo)),
        };
    }).sort((a, b) => a.versao.localeCompare(b.versao));
    const contagem = {};
    for (const p of pares) contagem[p.classificacao] = (contagem[p.classificacao] ?? 0) + 1;
    return {
        versao_normalizador: VERSAO_NORMALIZADOR,
        premissas_lexicas: PREMISSAS_LEXICAS,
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
            ambiguos: pares.filter(p => p.ambiguo).length,
        },
    };
}

export function resumoPublico(r) {
    return { versao_normalizador: r.versao_normalizador, teto_de_afirmacao: r.teto_de_afirmacao, resumo: r.resumo };
}

const OPCOES_VALOR = ['migracoes', 'historico', 'saida', 'commit', 'base-atual', 'coleta-id', 'coleta-commit', 'coleta-em'];
const OPCOES_FLAG = ['modo-privado'];

function args(argv) {
    const o = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) throw new Error('argumento invalido: ' + a);
        const k = a.slice(2);
        if (o[k] !== undefined) throw new Error('argumento repetido: ' + a);
        if (OPCOES_FLAG.includes(k)) { o[k] = true; continue; }
        if (!OPCOES_VALOR.includes(k)) throw new Error('argumento desconhecido: ' + a);
        if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Error('argumento sem valor: ' + a);
        o[k] = argv[++i];
    }
    return o;
}

/** Raiz do projeto deste módulo (funciona sem `git`, p.ex. em contêiner sem .git). */
const RAIZ_DO_PROJETO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');

/** Raiz do repositório git que contém `caminho` (ou null). */
function raizGit(caminho) {
    try { return execFileSync('git', ['-C', caminho, 'rev-parse', '--show-toplevel'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}

/** realpath do caminho, resolvendo o ancestral existente mais próximo (a saída pode ainda não existir). */
function realpathAncestral(caminho) {
    let atual = resolve(caminho);
    const resto = [];
    while (!existsSync(atual)) { resto.unshift(atual.slice(dirname(atual).length + 1)); const pai = dirname(atual); if (pai === atual) break; atual = pai; }
    return join(realpathSync(atual), ...resto);
}

const ARQUIVOS_SAIDA = ['resultado.json', 'execucao.json', 'resumo-publico.json'];

/** O caminho existe como entrada do sistema de arquivos (inclusive symlink pendente)? */
export function existeEntrada(caminho) { try { lstatSync(caminho); return true; } catch { return false; } }

/**
 * R07: o resultado detalhado com histórico é PRIVADO e só pode ser gerado em diretório EXTERNO a qualquer repositório
 * git (a publicação no repositório privado é uma etapa posterior e controlada, por cópia). Exige --modo-privado e --saida e recusa:
 *  - destino cujo realpath (ou o do ancestral existente mais próximo, resolvendo symlinks) esteja no projeto deste módulo
 *    ou em qualquer diretório que tenha `.git` (diretório, arquivo de worktree/submódulo ou symlink) entre o destino e a raiz —
 *    verificado por marcador, portanto também sem o executável `git`;
 *  - o mesmo, segundo `git rev-parse` quando o executável existe (cwd, migrations e o ancestral do destino);
 *  - destino ou arquivo de saída pré-existente que seja symlink (inclusive pendente).
 */
export function validarModoPrivado(o, cwd = process.cwd()) {
    if (!o.historico) return;
    if (!o['modo-privado']) throw new Error('--historico exige --modo-privado explicito: o resultado detalhado e privado');
    if (!o.saida) throw new Error('--historico exige --saida (o resultado detalhado nao e impresso)');
    validarDestinoExterno(o.saida, [cwd, o.migracoes ?? 'supabase/migrations']);
}

export function validarDestinoExterno(saidaInformada, referencias = []) {
    const bruto = resolve(saidaInformada);
    if (existeEntrada(bruto) && lstatSync(bruto).isSymbolicLink()) throw new Error('saida privada recusada: o destino e um symlink');
    if (existsSync(bruto)) for (const nome of ARQUIVOS_SAIDA) {
        const f = join(bruto, nome);
        if (existeEntrada(f) && lstatSync(f).isSymbolicLink()) throw new Error('saida privada recusada: arquivo de saida pre-existente e symlink');
    }
    const saida = realpathAncestral(bruto);
    const recusa = motivo => { throw new Error('saida privada recusada: ' + motivo); };
    const dentro = (x, raiz) => x === raiz || x.startsWith(raiz + sep);
    if (dentro(saida, realpathSync(RAIZ_DO_PROJETO))) recusa('esta dentro do projeto deste modulo');
    // marcador `.git` em qualquer ancestral do destino resolvido (funciona sem o executável git)
    for (let atual = saida; ; atual = dirname(atual)) {
        if (existeEntrada(join(atual, '.git'))) recusa('esta dentro de um repositorio git');
        if (dirname(atual) === atual) break;
    }
    // reforço via git, quando disponível: repositório do ancestral existente do destino e das referências
    let existente = saida; while (!existsSync(existente) && dirname(existente) !== existente) existente = dirname(existente);
    for (const r of [existente, ...referencias]) {
        const raiz = raizGit(r);
        if (raiz && dentro(saida, realpathSync(raiz))) recusa('esta dentro de um repositorio git');
    }
}

function arvoreGit(dir) {
    try { return execFileSync('git', ['rev-parse', `HEAD:${dir}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return null; }
}

export function gravarSemSeguirLink(caminho, texto) {
    const fd = openSync(caminho, constants.O_WRONLY | constants.O_CREAT | constants.O_TRUNC | constants.O_NOFOLLOW, 0o600);
    try { writeSync(fd, texto); } finally { closeSync(fd); }
}

export function principal(argv = process.argv.slice(2)) {
    const o = args(argv);
    validarModoPrivado(o);
    const inicio = new Date();
    const dir = o.migracoes ?? 'supabase/migrations';
    const historico = o.historico ? JSON.parse(readFileSync(o.historico, 'utf8')) : null;
    // R04: referências históricas NÃO são reescritas; cada commit tem seu papel.
    const proveniencia = {
        coleta: { id: o['coleta-id'] ?? null, commit_original: o['coleta-commit'] ?? null, coletado_em: o['coleta-em'] ?? null },
        commit_manifesto: o.commit ?? null,
        arvore_migrations_git: arvoreGit(dir),
        base_atual_pr: o['base-atual'] ?? null,
        versao_normalizador: VERSAO_NORMALIZADOR,
    };
    const resultado = { privado: Boolean(historico), proveniencia, ...pareamento(dir, historico) };
    const textoResultado = jsonCanonico(resultado);
    const execucao = {
        inicio_utc: inicio.toISOString(), fim_utc: new Date().toISOString(),
        node: process.version, sha256_resultado: sha256Texto(textoResultado),
        com_historico: Boolean(historico), modo_privado: Boolean(o['modo-privado']),
    };
    if (o.saida) {
        for (const nome of ARQUIVOS_SAIDA) { // nunca seguir symlink em arquivo de saída (também sem histórico)
            if (existeEntrada(join(o.saida, nome)) && lstatSync(join(o.saida, nome)).isSymbolicLink()) throw new Error('arquivo de saida e um symlink: ' + nome);
        }
        mkdirSync(o.saida, { recursive: true });
        gravarSemSeguirLink(join(o.saida, 'resultado.json'), textoResultado);
        gravarSemSeguirLink(join(o.saida, 'execucao.json'), jsonCanonico(execucao));
        gravarSemSeguirLink(join(o.saida, 'resumo-publico.json'), jsonCanonico(resumoPublico(resultado)));
    }
    // Console: apenas SHA e contagens (nunca nomes, versões ou conteúdo).
    console.log(JSON.stringify({ sha256_resultado: execucao.sha256_resultado, resumo: resultado.resumo }));
    return { resultado, execucao };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) principal();
