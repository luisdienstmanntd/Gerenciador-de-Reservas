// Harness F4.0: PostgreSQL 17 descartável, efêmero e isolado, com ferramentas de teste concorrente.
// Só dados sintéticos; nenhuma credencial hospedada. Não define o esquema do aplicativo.
// Plataformas homologadas: ver README (Linux e GitHub Actions ubuntu-24.04). Não expõe portas.
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync, readlinkSync} from 'node:fs';
import os from 'node:os';
import pg from 'pg';

export const IMAGEM = JSON.parse(readFileSync(new URL('./imagem.json', import.meta.url), 'utf8'));
export const LIMITES = {conexaoMs: 10000, instrucaoMs: 10000, travaMs: 5000, ociosoEmTransacaoMs: 20000, testeMs: 30000, execucaoMs: 240000};
// Limite por tipo de operação Docker. OSTERIA_PG_DOCKER_MS (somente para testar o próprio harness) substitui todos.
export const DOCKER_MS = {versao: 15000, listar: 20000, inspecionar: 20000, criar: 30000, executar: 90000, remover: 30000, baixar: 600000};
const dockerMs = tipo => Number(process.env.OSTERIA_PG_DOCKER_MS) > 0 ? Number(process.env.OSTERIA_PG_DOCKER_MS) : DOCKER_MS[tipo];
const pausa = ms => new Promise(r => setTimeout(r, ms));

export class ErroInfraestrutura extends Error { constructor(m, detalhe) { super(m); this.name = 'ErroInfraestrutura'; this.detalhe = detalhe; } }
export class ExecucaoInterrompida extends Error { constructor(m) { super(m); this.name = 'ExecucaoInterrompida'; } }

// ---------- comandos externos com limite de tempo ----------
export function comando(bin, args, {timeoutMs = 30000, env} = {}) {
    const r = spawnSync(bin, args, {encoding: 'utf8', timeout: timeoutMs, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024, env: env ?? process.env});
    const expirou = r.error?.code === 'ETIMEDOUT';
    return {
        ok: r.status === 0 && !r.error, status: r.status, sinal: r.signal ?? null, expirou,
        stdout: r.stdout ?? '', stderr: (r.stderr ?? '').slice(0, 2000),
        erro: r.error ? (expirou ? `tempo esgotado (${timeoutMs} ms)` : String(r.error.message)) : null
    };
}
const docker = (args, tipo) => comando(process.env.OSTERIA_PG_DOCKER_BIN || 'docker', args, {timeoutMs: dockerMs(tipo)});
const descreve = r => r.erro || (r.stderr.trim().split('\n')[0]) || `status ${r.status}`;

export const PLATAFORMA_HOMOLOGADA = os.platform() === 'linux';
export function verificarAmbiente() {
    if (!PLATAFORMA_HOMOLOGADA && process.env.OSTERIA_PG_PLATAFORMA_NAO_HOMOLOGADA !== '1')
        throw new ErroInfraestrutura(`Plataforma ${os.platform()} não homologada: o harness conecta pelo IP interno do contêiner (Linux/GitHub Actions). Veja o README.`);
    const v = docker(['version', '--format', '{{.Server.Version}}'], 'versao');
    if (!v.ok) throw new ErroInfraestrutura('Docker indisponível: ' + descreve(v), {operacao: 'docker version'});
    return v.stdout.trim();
}

export function garantirImagem() {
    if (docker(['image', 'inspect', IMAGEM.imagem], 'inspecionar').ok) return 'presente';
    const p = docker(['pull', IMAGEM.imagem], 'baixar');
    if (!p.ok) throw new ErroInfraestrutura('Falha ao baixar a imagem: ' + descreve(p), {operacao: 'docker pull'});
    if (!docker(['image', 'inspect', IMAGEM.imagem], 'inspecionar').ok) throw new ErroInfraestrutura('Imagem não confirmada após o download');
    return 'baixada';
}

// ---------- ciclo de vida: identificação individual por execução ----------
const ativos = new Map();            // id -> {contenedor, rede}  (somente desta execução/processo)
export const ganchosInterrupcao = [];
let ganchos = false;

// Identifica o namespace de PID deste processo; sem isso, a morte de um dono nunca pode ser comprovada.
export const pidNamespace = () => { try { return readlinkSync('/proc/self/ns/pid'); } catch { return 'desconhecido'; } };

const nomes = id => ({contenedor: `osteria-pg-${id}`, rede: `osteria-pgnet-${id}`});

// Remove SOMENTE os recursos do `id` informado. Retorna se a remoção foi comprovada.
export function removerExecucao(id) {
    const {contenedor, rede} = nomes(id);
    const erros = [];
    // H04: a imagem do PostgreSQL declara VOLUME; contêiner iniciado sem `--tmpfs` sobre esse caminho cria um volume anônimo, e
    // `docker rm -f` não o remove. Só os volumes ANÔNIMOS (nome com 64 hex) montados NESTE contêiner são removidos, por nome exato.
    const ins = docker(['inspect', '--format', '{{range .Mounts}}{{if eq .Type "volume"}}{{.Name}} {{end}}{{end}}', contenedor], 'inspecionar');
    const volumes = ins.ok ? ins.stdout.trim().split(/\s+/).filter(v => /^[0-9a-f]{64}$/.test(v)) : [];
    const c = docker(['rm', '-f', contenedor], 'remover');
    if (!c.ok && !/No such container/i.test(c.stderr)) erros.push('contêiner: ' + descreve(c));
    for (const v of volumes) {
        const rv = docker(['volume', 'rm', v], 'remover');
        if (!rv.ok && !/No such volume/i.test(rv.stderr)) erros.push(`volume anônimo ${v.slice(0, 12)}: ${descreve(rv)}`);
        const e = docker(['volume', 'inspect', v], 'inspecionar');
        if (e.ok) erros.push(`volume anônimo do contêiner não removido: ${v.slice(0, 12)}`);
        else if (!/No such volume/i.test(e.stderr)) erros.push(`volume anônimo ${v.slice(0, 12)}: remoção não comprovada`);
    }
    const n = docker(['network', 'rm', rede], 'remover');
    if (!n.ok && !/not found|No such network/i.test(n.stderr)) erros.push('rede: ' + descreve(n));
    const r = restantesPorExecucao({id});
    return {ok: erros.length === 0 && r.comprovada && r.restantes === 0, comprovada: r.comprovada, restantes: r.restantes, erros};
}

// Conta recursos do id. `comprovada:false` se não foi possível consultar o Docker (não afirma limpeza).
export function restantesPorExecucao(banco) {
    const a = docker(['ps', '-aq', '--filter', `label=osteria.run=${banco.id}`], 'listar');
    const b = docker(['network', 'ls', '-q', '--filter', `label=osteria.run=${banco.id}`], 'listar');
    if (!a.ok || !b.ok) return {comprovada: false, restantes: null, erro: descreve(a.ok ? b : a)};
    const n = s => s.stdout.split('\n').filter(Boolean).length;
    return {comprovada: true, restantes: n(a) + n(b)};
}

function limparTodosDesteProcesso() {
    for (const id of [...ativos.keys()]) { removerExecucao(id); ativos.delete(id); }
}

function instalarGanchos() {
    if (ganchos) return;
    ganchos = true;
    // Cada gancho pode devolver o código de saída do seu contrato (ex.: replay → 12, experimentos → 4).
    const interromper = (codigo, motivo) => {
        let saida = codigo;
        for (const g of ganchosInterrupcao) { try { const r = g(motivo); if (Number.isInteger(r)) saida = r; } catch {} }
        limparTodosDesteProcesso(); process.exit(saida);
    };
    process.on('exit', limparTodosDesteProcesso);
    for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sinal, () => interromper(130, sinal));
    process.on('uncaughtException', e => { console.error(e); interromper(1, 'excecao'); });
    process.on('unhandledRejection', e => { console.error(e); interromper(1, 'rejeicao'); });
    setTimeout(() => { console.error('Tempo máximo da execução excedido'); interromper(124, 'tempo-maximo'); }, Number(process.env.OSTERIA_PG_EXECUCAO_MS) > 0 ? Number(process.env.OSTERIA_PG_EXECUCAO_MS) : LIMITES.execucaoMs).unref();
}

export async function iniciarBanco() {
    instalarGanchos();
    try { verificarAmbiente(); garantirImagem(); }
    catch (e) { e.limpeza = {ok: true, comprovada: true, restantes: 0, nenhumRecursoCriado: true}; throw e; }
    const id = randomBytes(5).toString('hex');
    const {contenedor, rede} = nomes(id);
    const senha = randomBytes(18).toString('hex');
    const rotulos = ['--label', 'osteria.f4=harness', '--label', `osteria.run=${id}`, '--label', `osteria.pid=${process.pid}`,
        '--label', `osteria.host=${os.hostname()}`, '--label', `osteria.pidns=${pidNamespace()}`, '--label', `osteria.criado=${Date.now()}`];
    ativos.set(id, {contenedor, rede});
    try {
        let r = docker(['network', 'create', '--internal', ...rotulos, rede], 'criar');
        if (!r.ok) throw new ErroInfraestrutura('Falha ao criar a rede isolada: ' + descreve(r), {operacao: 'docker network create'});
        r = docker(['run', '-d', '--rm', '--name', contenedor, '--network', rede, ...rotulos,
            '--tmpfs', '/var/lib/postgresql/data', '--memory', '1g', '--cpus', '2', '--pids-limit', '256',
            '--cap-drop', 'ALL', '--cap-add', 'CHOWN', '--cap-add', 'SETUID', '--cap-add', 'SETGID', '--cap-add', 'DAC_OVERRIDE', '--cap-add', 'FOWNER',
            '--security-opt', 'no-new-privileges',
            '-e', `POSTGRES_PASSWORD=${senha}`, IMAGEM.imagem,
            '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off',
            '-c', 'max_connections=60', '-c', 'deadlock_timeout=200ms', '-c', 'log_lock_waits=on'], 'executar');
        if (!r.ok) throw new ErroInfraestrutura('Falha ao iniciar o PostgreSQL descartável: ' + descreve(r), {operacao: 'docker run'});
        const ipr = docker(['inspect', '-f', `{{(index .NetworkSettings.Networks "${rede}").IPAddress}}`, contenedor], 'inspecionar');
        const ip = ipr.stdout.trim();
        if (!ipr.ok || !/^\d+\.\d+\.\d+\.\d+$/.test(ip)) throw new ErroInfraestrutura('Saída inesperada ao obter o IP do contêiner: ' + (ipr.stdout.trim().slice(0, 80) || descreve(ipr)), {operacao: 'docker inspect'});
        const banco = {id, contenedor, rede, ip, senha};
        const prazo = Date.now() + 60000;
        for (;;) {                         // espera por condição (conexão aceita), com prazo
            const c = new pg.Client(opcoesConexao(banco, 'prontidao'));
            c.on('error', () => {});
            try { await c.connect(); await c.query('select 1'); await c.end(); break; }
            catch (e) { try { await c.end(); } catch {} if (Date.now() > prazo) throw new ErroInfraestrutura('PostgreSQL não ficou pronto: ' + e.message); await pausa(250); }
        }
        return banco;
    } catch (e) {
        // A evidência da tentativa de limpeza acompanha o erro: o chamador não pode presumir limpeza.
        e.execucaoId = id;
        e.limpeza = removerExecucao(id);
        ativos.delete(id);
        throw e;
    }
}

// Encerra e comprova a remoção. Sem argumento: todas as execuções deste processo.
export function encerrarBanco(banco) {
    const ids = banco ? [banco.id] : [...ativos.keys()];
    const res = ids.map(id => { const r = removerExecucao(id); ativos.delete(id); return r; });
    return {ok: res.every(r => r.ok), comprovada: res.every(r => r.comprovada), restantes: res.reduce((s, r) => s + (r.restantes ?? 0), 0), erros: res.flatMap(r => r.erros)};
}

// Limpeza explícita e segura de recursos que sobraram (ex.: kill -9). Nunca toca execução ativa ou não verificável:
//  - execução específica: por id;
//  - órfãos: só quando TODOS os metadados de propriedade existem e a morte do dono é COMPROVADA neste host e neste
//    namespace de PID (ESRCH). Host diferente, namespace diferente/desconhecido, PID inválido, metadados ausentes
//    ou impossibilidade de provar a morte => preservar;
//  - tudo: só em ambiente comprovadamente exclusivo (a VM da CI).
function metadadosDe(rotulos) {
    return {pid: /^\d+$/.test(rotulos?.['osteria.pid'] ?? '') ? Number(rotulos['osteria.pid']) : null,
        host: rotulos?.['osteria.host'] || null, pidns: rotulos?.['osteria.pidns'] || null,
        criado: /^\d+$/.test(rotulos?.['osteria.criado'] ?? '') ? Number(rotulos['osteria.criado']) : null};
}
const rotulosJson = r => { try { return JSON.parse(r.stdout.trim()) ?? {}; } catch { return null; } };

export function decidirOrfao(m, {agora = Date.now(), idadeMinMs, hostLocal = os.hostname(), pidnsLocal = pidNamespace(), existe = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'ESRCH' ? false : null; } }} = {}) {
    if (!m || m.pid === null || m.host === null || m.pidns === null || m.criado === null) return {remover: false, motivo: 'metadados-incompletos'};
    if (m.host !== hostLocal) return {remover: false, motivo: 'host-diferente'};
    if (m.pidns !== pidnsLocal || pidnsLocal === 'desconhecido') return {remover: false, motivo: 'namespace-pid-diferente-ou-desconhecido'};
    if (agora - m.criado < idadeMinMs) return {remover: false, motivo: 'recente'};
    const vivo = existe(m.pid);
    if (vivo === true) return {remover: false, motivo: 'dono-ativo'};
    if (vivo === null) return {remover: false, motivo: 'morte-nao-comprovada'};
    return {remover: true, motivo: 'orfa-comprovada'};
}

// Exclusividade comprovada = job em runner GitHub-hosted (VM efêmera e exclusiva do job). Qualquer outro
// ambiente (máquina local, self-hosted, Docker compartilhado) é tratado como compartilhado e NEGADO.
export function verificarExclusividade(env = process.env) {
    if (env.GITHUB_ACTIONS !== 'true') return {ok: false, motivo: 'fora-do-github-actions'};
    if (env.RUNNER_ENVIRONMENT !== 'github-hosted') return {ok: false, motivo: 'runner-nao-github-hosted'};
    if (!/^\d+$/.test(env.GITHUB_RUN_ID ?? '') || !env.GITHUB_REPOSITORY) return {ok: false, motivo: 'identificacao-da-execucao-ausente'};
    return {ok: true, motivo: 'runner-github-hosted'};
}

export function limparRecursos({execucao = null, orfaos = false, idadeMinMs = 30 * 60000, tudo = false, env = process.env} = {}) {
    if (!Number.isFinite(idadeMinMs) || idadeMinMs < 0) throw new Error('idadeMinMs inválido: deve ser um número finito >= 0');
    if (tudo) {
        const x = verificarExclusividade(env);
        if (!x.ok) throw new Error(`--tudo-do-harness negado: exclusividade do ambiente não comprovada (${x.motivo}). Use --execucao=<id> ou --orfaos.`);
    }
    const cs = docker(['ps', '-aq', '--filter', 'label=osteria.f4=harness'], 'listar');
    const ns = docker(['network', 'ls', '-q', '--filter', 'label=osteria.f4=harness'], 'listar');
    if (!cs.ok || !ns.ok) throw new ErroInfraestrutura('Não foi possível listar recursos do harness: ' + descreve(cs.ok ? ns : cs));
    const porRun = new Map();   // run -> {rotulos de contêiner e/ou de rede}
    const marca = (rotulos, tipo, ref) => {
        const run = rotulos?.['osteria.run'];
        if (!run) { porRun.set('?' + ref, {run: null, ref, [tipo]: rotulos ?? {}}); return; }
        const e = porRun.get(run) ?? {run}; e[tipo] = rotulos; porRun.set(run, e);
    };
    for (const id of cs.stdout.split('\n').filter(Boolean)) marca(rotulosJson(docker(['inspect', '--format', '{{json .Config.Labels}}', id], 'inspecionar')), 'contenedor', id);
    for (const id of ns.stdout.split('\n').filter(Boolean)) marca(rotulosJson(docker(['network', 'inspect', '--format', '{{json .Labels}}', id], 'inspecionar')), 'rede', id);
    const out = {removidas: [], mantidas: [], falhas: []};
    for (const [chave, e] of porRun) {
        if (!e.run) { out.mantidas.push({id: chave, motivo: 'sem-identificacao-de-execucao'}); continue; }
        let d;
        if (execucao) d = {remover: e.run === execucao, motivo: 'execucao-especifica'};
        else if (tudo) d = {remover: true, motivo: 'tudo-do-harness'};
        else if (orfaos) {
            // contêiner e rede devem concordar; se um existir sozinho, usa os rótulos dele; se divergirem, preserva
            const a = e.contenedor ? metadadosDe(e.contenedor) : null, b = e.rede ? metadadosDe(e.rede) : null;
            if (a && b && JSON.stringify(a) !== JSON.stringify(b)) d = {remover: false, motivo: 'metadados-divergentes'};
            else d = decidirOrfao(a ?? b, {idadeMinMs});
        } else d = {remover: false, motivo: 'nao-selecionada'};
        if (!d.remover) { out.mantidas.push({id: e.run, motivo: d.motivo}); continue; }
        const r = removerExecucao(e.run);
        (r.ok ? out.removidas : out.falhas).push({id: e.run, motivo: d.motivo, ...(r.ok ? {} : {erros: r.erros, comprovada: r.comprovada})});
    }
    return out;
}

export function inspecionarIsolamento(banco) {
    const rede = JSON.parse(docker(['network', 'inspect', banco.rede], 'inspecionar').stdout)[0];
    const c = JSON.parse(docker(['inspect', banco.contenedor], 'inspecionar').stdout)[0];
    return {
        redeInterna: rede.Internal === true,
        portasPublicadas: Object.keys(c.NetworkSettings.Ports || {}).filter(p => (c.NetworkSettings.Ports[p] || []).length).length,
        usuarioDocker: c.HostConfig.Privileged === false,
        capacidadesRemovidas: (c.HostConfig.CapDrop || []).includes('ALL'),
        semNovosPrivilegios: (c.HostConfig.SecurityOpt || []).includes('no-new-privileges')
    };
}

// ---------- conexões ----------
export function opcoesConexao(banco, nome, extras = {}) {
    const lim = {...LIMITES, ...extras};
    return {
        host: banco.ip, port: 5432, user: 'postgres', password: banco.senha, database: 'postgres',
        application_name: nome.slice(0, 60),
        connectionTimeoutMillis: lim.conexaoMs,
        query_timeout: lim.instrucaoMs + 2000,
        options: `-c lock_timeout=${lim.travaMs} -c statement_timeout=${lim.instrucaoMs} -c idle_in_transaction_session_timeout=${lim.ociosoEmTransacaoMs}`
    };
}

// Conexão com utilitários de sincronização por condição.
export async function conectar(banco, nome, extras = {}) {
    const c = new pg.Client(opcoesConexao(banco, nome, extras));
    c.on('error', () => {}); // erro assíncrono (ex.: backend terminado na limpeza) não derruba o processo
    await c.connect();
    c.pid = (await c.query('select pg_backend_pid() as pid')).rows[0].pid;
    c.nome = nome;
    return c;
}

// Resolve {ok}|{erro} sem lançar; não deixa a promessa sem tratamento.
export function liquidar(promessa) {
    const estado = {fim: false};
    estado.p = promessa.then(r => { estado.fim = true; estado.ok = true; estado.res = r; return estado; },
        e => { estado.fim = true; estado.ok = false; estado.erro = e; return estado; });
    return estado;
}

// Barreira por condição: espera o backend `pid` bloquear em lock (ou concluir a consulta).
// Nunca usa tempo como sincronização; o prazo só evita travar para sempre.
export async function estadoDe(observador, cliente, liquidada, prazoMs = 5000) {
    const fim = Date.now() + prazoMs;
    for (;;) {
        if (liquidada.fim) return 'concluida';
        const r = await observador.query(
            `select wait_event_type, wait_event from pg_stat_activity where pid = $1 and state = 'active'`, [cliente.pid]);
        if (liquidada.fim) return 'concluida';
        if (r.rows[0] && r.rows[0].wait_event_type === 'Lock') return 'esperando';
        if (Date.now() > fim) throw new Error(`Barreira expirou: ${cliente.nome} nem concluiu nem esperou lock`);
        await pausa(5);
    }
}

export async function esperarBloqueio(observador, cliente, liquidada, prazoMs = 5000) {
    const e = await estadoDe(observador, cliente, liquidada, prazoMs);
    if (e !== 'esperando') throw new Error(`${cliente.nome} deveria esperar por lock, mas ${e}`);
    const r = await observador.query('select wait_event from pg_stat_activity where pid = $1', [cliente.pid]);
    return r.rows[0]?.wait_event ?? null;
}

// Espera uma condição SQL (booleana) ficar verdadeira, com prazo. Para fatos de relógio, não para sincronizar sessões.
export async function esperarCondicao(observador, sql, params = [], prazoMs = 5000) {
    const fim = Date.now() + prazoMs;
    for (;;) {
        if ((await observador.query(sql, params)).rows[0].ok === true) return;
        if (Date.now() > fim) throw new Error('Condição não ocorreu no prazo: ' + sql);
        await pausa(5);
    }
}

export function comTimeout(promessa, ms, descricao) {
    let t;
    const limite = new Promise((_, rej) => { t = setTimeout(() => rej(new Error(`Tempo esgotado (${ms} ms): ${descricao}`)), ms); });
    return Promise.race([promessa, limite]).finally(() => clearTimeout(t));
}

// Lock transacional por data (protocolo T3): par (namespace, dia) sem colisão entre datas.
export const SQL_TRAVAR_DATA = `select pg_advisory_xact_lock(1, ($1::date - date '2000-01-01')::int)`;
export async function travarDatas(cliente, datas) {
    for (const d of [...new Set(datas)].sort()) await cliente.query(SQL_TRAVAR_DATA, [d]);
}
