// Harness F4.0: PostgreSQL 17 descartável, efêmero e isolado, com ferramentas de teste concorrente.
// Só dados sintéticos; nenhuma credencial hospedada. Não define o esquema do aplicativo.
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pg from 'pg';

export const IMAGEM = JSON.parse(readFileSync(new URL('./imagem.json', import.meta.url), 'utf8'));
export const LIMITES = {conexaoMs: 10000, instrucaoMs: 10000, travaMs: 5000, ociosoEmTransacaoMs: 20000, testeMs: 30000, execucaoMs: 240000};

const docker = (args, opcoes = {}) => spawnSync('docker', args, {encoding: 'utf8', ...opcoes});
const pausa = ms => new Promise(r => setTimeout(r, ms));

// ---------- ciclo de vida do contêiner ----------
let ativo = null; // {id, contenedor, rede}
let ganchos = false;

export function limparPorRotulo(rotulo = 'osteria.f4=harness') {
    const cs = docker(['ps', '-aq', '--filter', `label=${rotulo}`]).stdout.split('\n').filter(Boolean);
    if (cs.length) docker(['rm', '-f', ...cs]);
    const ns = docker(['network', 'ls', '-q', '--filter', `label=${rotulo}`]).stdout.split('\n').filter(Boolean);
    if (ns.length) docker(['network', 'rm', ...ns]);
}

function limparExecucao() {
    if (!ativo) return;
    const {contenedor, rede} = ativo;
    docker(['rm', '-f', contenedor]);
    docker(['network', 'rm', rede]);
    ativo = null;
}

function instalarGanchos() {
    if (ganchos) return;
    ganchos = true;
    process.on('exit', limparExecucao);
    for (const sinal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sinal, () => { limparExecucao(); process.exit(130); });
    process.on('uncaughtException', e => { console.error(e); limparExecucao(); process.exit(1); });
    process.on('unhandledRejection', e => { console.error(e); limparExecucao(); process.exit(1); });
    // Limite global: derruba tudo se a execução passar do teto.
    setTimeout(() => { console.error('Tempo máximo da execução excedido'); limparExecucao(); process.exit(124); }, LIMITES.execucaoMs).unref();
}

export async function iniciarBanco() {
    instalarGanchos();
    const id = randomBytes(5).toString('hex');
    const contenedor = `osteria-pg-${id}`;
    const rede = `osteria-pgnet-${id}`;
    const senha = randomBytes(18).toString('hex');
    const rotulos = ['--label', 'osteria.f4=harness', '--label', `osteria.run=${id}`];
    let r = docker(['network', 'create', '--internal', ...rotulos, rede]);
    if (r.status !== 0) throw new Error('Falha ao criar a rede isolada: ' + r.stderr);
    ativo = {id, contenedor, rede};
    r = docker(['run', '-d', '--rm', '--name', contenedor, '--network', rede, ...rotulos,
        '--tmpfs', '/var/lib/postgresql/data', '--memory', '1g', '--cpus', '2', '--pids-limit', '256',
        '--cap-drop', 'ALL', '--cap-add', 'CHOWN', '--cap-add', 'SETUID', '--cap-add', 'SETGID', '--cap-add', 'DAC_OVERRIDE', '--cap-add', 'FOWNER',
        '--security-opt', 'no-new-privileges',
        '-e', `POSTGRES_PASSWORD=${senha}`, IMAGEM.imagem,
        '-c', 'fsync=off', '-c', 'synchronous_commit=off', '-c', 'full_page_writes=off',
        '-c', 'max_connections=60', '-c', 'deadlock_timeout=200ms', '-c', 'log_lock_waits=on']);
    if (r.status !== 0) throw new Error('Falha ao iniciar o PostgreSQL descartável: ' + r.stderr);
    const ip = docker(['inspect', '-f', `{{(index .NetworkSettings.Networks "${rede}").IPAddress}}`, contenedor]).stdout.trim();
    const banco = {id, contenedor, rede, ip, senha};
    // Espera por condição (conexão aceita), com prazo.
    const prazo = Date.now() + 60000;
    for (;;) {
        const c = new pg.Client(opcoesConexao(banco, 'prontidao'));
        try { await c.connect(); await c.query('select 1'); await c.end(); break; }
        catch (e) { try { await c.end(); } catch {} if (Date.now() > prazo) throw new Error('PostgreSQL não ficou pronto: ' + e.message); await pausa(250); }
    }
    return banco;
}

export function encerrarBanco() { limparExecucao(); }

export function inspecionarIsolamento(banco) {
    const rede = JSON.parse(docker(['network', 'inspect', banco.rede]).stdout)[0];
    const c = JSON.parse(docker(['inspect', banco.contenedor]).stdout)[0];
    return {
        redeInterna: rede.Internal === true,
        portasPublicadas: Object.keys(c.NetworkSettings.Ports || {}).filter(p => (c.NetworkSettings.Ports[p] || []).length).length,
        usuarioDocker: c.HostConfig.Privileged === false,
        capacidadesRemovidas: (c.HostConfig.CapDrop || []).includes('ALL'),
        semNovosPrivilegios: (c.HostConfig.SecurityOpt || []).includes('no-new-privileges')
    };
}

export function restantesPorExecucao(banco) {
    return docker(['ps', '-aq', '--filter', `label=osteria.run=${banco.id}`]).stdout.split('\n').filter(Boolean).length
        + docker(['network', 'ls', '-q', '--filter', `label=osteria.run=${banco.id}`]).stdout.split('\n').filter(Boolean).length;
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
