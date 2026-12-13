// F2.1b.2b — replay das migrations locais em PostgreSQL 17 DESCARTÁVEL (harness F4.0, função compartilhada da X6),
// captura do catálogo nominal após replay completo e comparação nominal com a coleta hospedada da F2.1b.1.
// Somente leitura dos insumos privados; nada é consultado no Supabase hospedado; nenhum SQL histórico é executado;
// nenhuma migration é alterada. O resultado detalhado é PRIVADO: só pode ser gerado em diretório externo a qualquer
// repositório (--modo-privado e --saida obrigatórios) e publicado depois, por cópia controlada, no repositório privado.
//
// Uso: node scripts/f2-1b2/replay-catalogo.mjs --coleta <dir da coleta privada> --pareamento <dir da revisão 2a> \
//        --modo-privado --saida <dir externo> [--migracoes supabase/migrations] [--commit <sha>] [--base-atual <sha>]
// Saída: 0 replay completo, captura feita e limpeza comprovada · 21 replay incompleto (nada capturado) · 13 infraestrutura/limpeza.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, resolve, basename, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as H from '../pg-harness/harness.mjs';
import { executarReplayCompartilhado } from '../pg-harness/replay-compartilhado.mjs';
import { STUBS, temTransacaoPropria } from '../pg-harness/replay-historico.mjs';
import { jsonCanonico, validarDestinoExterno, existeEntrada, gravarSemSeguirLink } from './pareamento.mjs';
import { capturarCatalogo, CATEGORIAS } from './catalogo-captura.mjs';
import { compararCatalogos, resumirContagens, INFLUENCIA_STUB_CATEGORIA } from './catalogo-comparacao.mjs';

export const VERSAO_F2_1B2B = 'f2-1b2b/1';
export const SAIDAS = Object.freeze({ concluido: 0, replay_incompleto: 21, falha_de_infraestrutura: 13 });
const sha = t => createHash('sha256').update(t).digest('hex');
const resumirErro = m => String(m).split('\n')[0].replace(/\s+/g, ' ').slice(0, 160);

/** Confere TODOS os arquivos de um manifest.sha256 (`<hash>  <nome>`); falha em qualquer divergência, ausência ou caminho suspeito. */
export function verificarManifesto(dir) {
    const txt = readFileSync(join(dir, 'manifest.sha256'), 'utf8');
    const arquivos = {};
    for (const linha of txt.split('\n').filter(Boolean)) {
        const m = linha.match(/^([0-9a-f]{64}) {2}([^/\\\0]+)$/);
        if (!m || m[2] === '..' || m[2] === '.') throw new Error('manifesto invalido: linha malformada');
        const real = sha(readFileSync(join(dir, m[2])));
        if (real !== m[1]) throw new Error(`hash divergente em ${m[2]}`);
        arquivos[m[2]] = real;
    }
    if (Object.keys(arquivos).length === 0) throw new Error('manifesto vazio');
    const listados = new Set(Object.keys(arquivos));
    const nao_listados = readdirSync(dir).filter(f => f !== 'manifest.sha256' && !listados.has(f)).sort();
    return { arquivos, nao_listados };
}

/**
 * B01: só um arquivo LISTADO no manifesto e com hash conferido no momento da leitura participa da comparação.
 * Devolve o texto lido (o mesmo que foi conferido), nunca o arquivo relido sem conferência.
 */
export function lerListado(dir, manifesto, nome) {
    const esperado = manifesto.arquivos[nome];
    if (!esperado) throw new Error(`${nome} nao listado no manifesto`);
    const texto = readFileSync(join(dir, nome));
    if (sha(texto) !== esperado) throw new Error(`hash divergente em ${nome}`);
    return texto.toString('utf8');
}

export function lerCatalogoHospedado(dirColeta, manifesto) {
    const h = {};
    for (const cat of Object.keys(CATEGORIAS)) {
        const nome = `catalogo-${cat}.json`;
        if (!manifesto.arquivos[nome]) continue;
        h[cat] = JSON.parse(lerListado(dirColeta, manifesto, nome));
    }
    if (manifesto.arquivos['catalogo-postgresql.json']) h.postgresql = JSON.parse(lerListado(dirColeta, manifesto, 'catalogo-postgresql.json'));
    return h;
}

export function resumoPareamento2a(dirRev, manifesto) {
    const r = JSON.parse(lerListado(dirRev, manifesto, 'resultado.json'));
    return {
        sha256_resultado: manifesto.arquivos['resultado.json'],
        versao_normalizador: r.versao_normalizador ?? null,
        por_classificacao: r.resumo?.por_classificacao ?? {},
        inconclusivos: r.pares.filter(p => p.classificacao === 'inconclusivo').map(p => ({ versao: p.versao, nome: p.nome })),
        nota: 'registros preservados como estao; o replay nominal nao os resolve (nao ha equivalencia historica declarada)',
    };
}

const PADRAO_SHA = /^[0-9a-f]{7,64}$/i;
const CAMINHOS_RELEVANTES = ['scripts/f2-1b2', 'scripts/pg-harness', 'package.json', 'package-lock.json'];
const saidaGit = (cwd, args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

/** Git real. Qualquer falha (git ausente, fora de repositório) é tratada por quem chama como "indisponível". */
export const gitReal = cwd => ({
    head: () => saidaGit(cwd, ['rev-parse', '--verify', 'HEAD^{commit}']).trim(),
    resolver: rev => { try { return saidaGit(cwd, ['rev-parse', '--verify', '--quiet', `${rev}^{commit}`]).trim() || null; } catch { return null; } },
    alteracoes: caminhos => saidaGit(cwd, ['status', '--porcelain', '--untracked-files=all', '--', ...caminhos])
        .split('\n').filter(Boolean).map(l => l.slice(3).replace(/^"|"$/g, '')).sort(),
});

/**
 * B03: separa commit INFORMADO de commit VERIFICADO. "verificado" só quando o git resolve o informado para o HEAD
 * e não há alterações locais nos arquivos que determinam o resultado (código, harness, dependências, migrations).
 * Estados: verificado | informado_nao_verificado | nao_informado_nao_verificavel | com_alteracoes_locais.
 * Divergência comprovada, commit inexistente no repositório ou alterações locais com commit informado: erro.
 */
export function verificarProveniencia({ commit, cwd = process.cwd(), migracoes = 'supabase/migrations', git = gitReal(cwd) } = {}) {
    if (commit !== undefined && !PADRAO_SHA.test(commit)) throw new Error('commit invalido: informe o SHA hexadecimal');
    const informado = commit ?? null;
    let head, resolvido, alteracoes;
    try {
        head = git.head();
        resolvido = informado ? git.resolver(informado) : null;
        alteracoes = git.alteracoes([...CAMINHOS_RELEVANTES, migracoes]);
    } catch {
        return { estado: informado ? 'informado_nao_verificado' : 'nao_informado_nao_verificavel', informado, verificado: null, alteracoes_locais: null };
    }
    if (informado && resolvido !== head) throw new Error('commit informado diverge do codigo em uso (HEAD) ou nao existe no repositorio');
    if (informado && alteracoes.length) throw new Error(`commit informado nao reproduz o codigo: alteracoes locais em ${alteracoes.length} arquivo(s) relevante(s)`);
    return { estado: alteracoes.length ? 'com_alteracoes_locais' : informado ? 'verificado' : 'nao_informado_verificavel', informado, verificado: head, alteracoes_locais: alteracoes };
}

/** Monta resultado (determinístico) e execução (variável) a partir do estado do replay. Função pura. */
export function montarResultado({ progresso, hospedado, insumos, pareamento2a, commit, baseAtual }) {
    // `commit` é o objeto de verificarProveniencia; `baseAtual` é apenas informada.
    const migrations = (progresso.migrations ?? []).map(m => ({ arquivo: m.arquivo, sha256: m.sha256, transacao: m.transacao, resultado: m.resultado, codigo: m.codigo ?? null, causa: m.causa ?? null }));
    const completo = progresso.replayCompleto === true && progresso.captura?.status === 'concluida' && !!progresso.catalogo;
    const limpezaOk = progresso.limpeza?.ok === true && progresso.limpeza?.comprovada === true;
    const status = (!limpezaOk || progresso.erro) ? 'falha_de_infraestrutura' : completo ? 'concluido' : 'replay_incompleto';
    let categorias = null, resumo = null;
    if (completo) { categorias = compararCatalogos(progresso.catalogo, hospedado); resumo = resumirContagens(categorias); }
    const resultado = {
        privado: true, versao: VERSAO_F2_1B2B, status,
        teto_de_afirmacao: 'correspondencia nominal de atributos coletados nos dois catalogos; nenhuma equivalencia estrutural, funcional ou historica e declarada',
        proveniencia: {
            commit: commit ?? { estado: 'nao_informado_nao_verificavel', informado: null, verificado: null, alteracoes_locais: null }, base_atual_informada: baseAtual ?? null,
            imagem_postgresql: H.IMAGEM.imagem, servidor_replay: progresso.servidor ?? null,
            servidor_hospedado_coletado: hospedado?.postgresql ?? null,
            stubs: { sha256: sha(STUBS), descricao: ['roles anon/authenticated/service_role', 'schema auth com uid/role/jwt e tabela users', 'schema extensions (sem extensoes)', 'publicacao supabase_realtime'], influencia_por_categoria: INFLUENCIA_STUB_CATEGORIA },
            insumos,
        },
        pareamento_2a: pareamento2a,
        replay: { resultado: progresso.resultadoReplay ?? 'incompleto', migrations, captura: progresso.captura?.status ?? 'nao_executada', limpeza_comprovada: limpezaOk },
        resumo, categorias,
        catalogo_replay: completo ? progresso.catalogo : null,
        limitacoes: [
            'a coleta hospedada cobre so o schema public, sem definicoes, expressoes, corpos, papeis de policies, proprietarios nem EXECUTE (ver atributos_nao_coletados)',
            'catalogo hospedado e historico foram coletados sem snapshot comum; alteracao concorrente nao pode ser excluida',
            'ausencia na coleta nao e ausencia comprovada no banco hospedado; ausencia no replay nao prova que o objeto nao exista no banco',
            'stubs criam papeis, schemas e publicacao; diferencas associadas sao inconclusivas, nao divergencias comprovadas',
            'dados, backfills e sequencias nao fazem parte do catalogo',
            'a configuracao lexica/GUC historica do banco hospedado nao foi verificada',
        ],
    };
    const execucao = {
        execucao_id: progresso.execucaoId ?? null, node: process.version, servidor: progresso.servidor ?? null,
        ms_por_migration: (progresso.migrations ?? []).map(m => ({ arquivo: m.arquivo, ms: m.ms ?? null })),
        limpeza: progresso.limpeza ?? null, captura: progresso.captura ?? null,
        sha256_resultado: sha(jsonCanonico(resultado)),
    };
    return { resultado, execucao, status };
}

export function resumoPublicoB(resultado) {
    return { versao: resultado.versao, status: resultado.status, teto_de_afirmacao: resultado.teto_de_afirmacao, replay: resultado.replay.resultado, migrations: resultado.replay.migrations.length, limpeza_comprovada: resultado.replay.limpeza_comprovada, resumo: resultado.resumo?.total ?? null, por_categoria: resultado.resumo?.por_categoria ?? null };
}

const OPCOES = ['coleta', 'pareamento', 'saida', 'migracoes', 'commit', 'base-atual'];
export function lerArgs(argv) {
    const o = {};
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (!a.startsWith('--')) throw new Error('argumento invalido: ' + a);
        const k = a.slice(2);
        if (o[k] !== undefined) throw new Error('argumento repetido: ' + a);
        if (k === 'modo-privado') { o[k] = true; continue; }
        if (!OPCOES.includes(k)) throw new Error('argumento desconhecido: ' + a);
        if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Error('argumento sem valor: ' + a);
        o[k] = argv[++i];
    }
    return o;
}

/** R07/F2.1b.2b: modo privado explícito, insumos e saída obrigatórios, saída externa a qualquer repositório. */
export function validarEntrada(o, cwd = process.cwd()) {
    if (!o['modo-privado']) throw new Error('exige --modo-privado explicito: o resultado detalhado e privado');
    for (const k of ['coleta', 'pareamento', 'saida']) if (!o[k]) throw new Error(`exige --${k}`);
    validarDestinoExterno(o.saida, [cwd, o.migracoes ?? 'supabase/migrations']);
    const saida = resolve(o.saida);
    for (const k of ['coleta', 'pareamento']) {
        const ins = resolve(o[k]);
        if (saida === ins || saida.startsWith(ins + sep) || ins.startsWith(saida + sep)) throw new Error('saida nao pode coincidir com um insumo nem conter/estar dentro dele');
    }
}

export async function principal(argv = process.argv.slice(2), { executar = executarReplayCompartilhado, harness, git } = {}) {
    const o = lerArgs(argv);
    validarEntrada(o);
    const dirMig = o.migracoes ?? 'supabase/migrations';
    // Tudo abaixo é validado ANTES de iniciar o replay.
    const proveniencia = verificarProveniencia({ commit: o.commit, migracoes: dirMig, ...(git ? { git } : {}) });
    const mCol = verificarManifesto(o.coleta), mPar = verificarManifesto(o.pareamento);
    const hospedado = lerCatalogoHospedado(o.coleta, mCol);
    const pareamento2a = resumoPareamento2a(o.pareamento, mPar);
    const insumos = { coleta: { id: basename(resolve(o.coleta)), manifesto_sha256: sha(readFileSync(join(o.coleta, 'manifest.sha256'))), arquivos: mCol.arquivos, nao_listados: mCol.nao_listados }, pareamento_2a: { revisao: basename(resolve(o.pareamento)), manifesto_sha256: sha(readFileSync(join(o.pareamento, 'manifest.sha256'))), arquivos: mPar.arquivos, nao_listados: mPar.nao_listados } };
    const arquivos = readdirSync(dirMig).filter(f => f.endsWith('.sql')).sort();
    const progresso = {}; const migrations = [];
    const inicio = new Date();
    try {
        await executar({ arquivos, stubs: STUBS, lerSql: f => readFileSync(join(dirMig, f)), sha256: sha, detectarTransacaoPropria: temTransacaoPropria, resumirErro, migrations, progresso, onAntesDaLimpeza: capturarCatalogo, ...(harness ? { harness } : {}), registrar: () => {} });
    } catch (e) { progresso.limpeza ??= e?.limpeza; if (!(e?.name === 'CapturaRecusada')) progresso.erro = resumirErro(e?.message ?? e); }
    const { resultado, execucao, status } = montarResultado({ progresso, hospedado, insumos, pareamento2a, commit: proveniencia, baseAtual: o['base-atual'] });
    execucao.inicio_utc = inicio.toISOString(); execucao.fim_utc = new Date().toISOString();
    if (progresso.erro) { execucao.erro = progresso.erro; }
    for (const nome of ['resultado.json', 'execucao.json', 'resumo-publico.json']) {
        if (existeEntrada(join(o.saida, nome))) throw new Error('arquivo de saida ja existe (nao sobrescrever): ' + nome);
    }
    mkdirSync(o.saida, { recursive: true });
    gravarSemSeguirLink(join(o.saida, 'resultado.json'), jsonCanonico(resultado));
    gravarSemSeguirLink(join(o.saida, 'execucao.json'), jsonCanonico(execucao));
    gravarSemSeguirLink(join(o.saida, 'resumo-publico.json'), jsonCanonico(resumoPublicoB(resultado)));
    // Console: somente status, SHA e contagens (nunca nomes de objetos).
    console.log(JSON.stringify({ status, sha256_resultado: execucao.sha256_resultado, migrations: resultado.replay.migrations.length, aplicadas: resultado.replay.migrations.filter(m => m.resultado === 'aplicada').length, limpeza_comprovada: resultado.replay.limpeza_comprovada, resumo: resultado.resumo?.total ?? null }));
    return { resultado, execucao, status, codigoSaida: SAIDAS[status] };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
    principal().then(r => process.exit(r.codigoSaida), e => { console.error('ERRO: ' + String(e.message).slice(0, 300)); process.exit(2); });
}
