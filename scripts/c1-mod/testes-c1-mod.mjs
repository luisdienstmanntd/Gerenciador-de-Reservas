// C1 (MOD) — categoria do cliente e modalidade do atendimento (docs/C1-MOD-plano.md §6).
// PostgreSQL 17 descartável (harness F4.0), dados sintéticos, sem acesso a ambiente hospedado. Sequencial.
// Um banco-modelo com a cadeia de 42 é clonado por cenário; a migration da C1 é aplicada nos clones "novos".
// Fail-before reproduzível: C1_MOD_SEM_MIGRATION=1 npm run test:c1-mod (falhas esperadas).
import test, {before, after, afterEach} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';
import pg from 'pg';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const ler = f => readFileSync(new URL(f, RAIZ));
const sha = b => createHash('sha256').update(b).digest('hex');
const hashCadeia = ms => sha(ms.map(m => `${m.sha256}  ${m.arquivo}`).join('\n'));
const MANIFESTO_42 = JSON.parse(ler('docs/REL-02-manifesto-cadeia.json'));
const BASE = MANIFESTO_42.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20270101\d{6}_c1_mod_.*\.sql$/.test(f)).sort();
const SEM_MIGRATION = process.env.C1_MOD_SEM_MIGRATION === '1';
const SQL_MIG = () => SEM_MIGRATION ? 'select 1;' : readFileSync(new URL(NOVAS[0], DIR), 'utf8');

const U = {ger: '11111111-1111-1111-1111-000000000001', rec: '11111111-1111-1111-1111-000000000002', ost: '11111111-1111-1111-1111-000000000003',
    fin: '11111111-1111-1111-1111-000000000004', sem: '11111111-1111-1111-1111-000000000005', ina: '11111111-1111-1111-1111-000000000006'};
const PERFIS = {ger: 'gerencia', rec: 'recepcao', ost: 'osteria', fin: 'financeiro'};
const CATEGORIAS = ['hospede', 'externo', 'passante', 'cortesia'];
const uid = n => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;

let banco, adm, HOJE, ONTEM, FUT, FUT2, MESA;
let nBanco = 0, nId = 1000;
const novoId = () => uid(nId++);
const abertos = [];
const descartaveis = new Set(); // clones de um único teste: o contêiner tem 1 GB em memória e 60 conexões

async function conexao(db, nome = db) {
    const x = new pg.Client({...H.opcoesConexao(banco, nome, {instrucaoMs: 60000, travaMs: 10000}), database: db});
    x.on('error', () => {});
    await x.connect();
    x.pid = (await x.query('select pg_backend_pid() pid')).rows[0].pid;
    x.nome = nome;
    x.banco = db;
    abertos.push(x);
    return x;
}
const q = async (x, sql, p = []) => (await x.query(sql, p)).rows;
const um = async (x, sql, p = []) => (await q(x, sql, p))[0];

async function aplicarArquivo(x, f) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return x.query(sql);
    await x.query('begin'); try { await x.query(sql); await x.query('commit'); } catch (e) { await x.query('rollback'); throw e; }
}
const migrar = async x => { if (!SEM_MIGRATION) for (const f of NOVAS) await aplicarArquivo(x, f); };

// clone do banco-modelo (cadeia de 42 + perfis); `novo` aplica a migration da C1
async function clonar({novo = false} = {}) {
    const db = `c1_${++nBanco}`;
    await adm.query(`create database ${db} template modelo42`);
    const x = await conexao(db);
    x.db = db;
    descartaveis.add(db);
    if (novo) await migrar(x);
    return x;
}

// ---------- identidade e fixtures auditadas ----------
async function como(x, quem, sql, params = [], {papel = 'authenticated'} = {}) {
    let r = null, erro = null;
    await x.query('begin');
    try {
        if (quem) await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quem]]);
        if (papel) await x.query(`set local role ${papel}`);
        r = (await x.query(sql, params)).rows;
        await x.query('commit');
    } catch (e) { erro = e; await x.query('rollback'); }
    return {r, erro, cod: erro?.code ?? null};
}
const ok = async (x, quem, sql, p, o) => { const r = await como(x, quem, sql, p, o); assert.equal(r.erro, null, `${r.cod} ${r.erro?.message}`); return r.r[0]?.r; };
const falha = async (x, quem, sql, p, codigo, o) => { const r = await como(x, quem, sql, p, o); assert.equal(r.cod, codigo, `esperado ${codigo}, veio ${r.cod} ${r.erro?.message ?? '(sucesso)'}: ${sql}`); };
const F32 = `select public.ler_reservas($1,$2) r`;
const F36 = `select public.salvar_hospede($1,$2::jsonb,$3) r`;

async function semear(x, comandos, acao = 'CRIAR', motivo = null) {
    const op = novoId();
    await x.query('begin');
    try {
        await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
        for (const [sql, p] of comandos(op)) await x.query(sql, p);
        await x.query(`select aud_interno.registrar_auditoria($1,$2,$3)`, [op, acao, motivo]);
        await x.query('commit');
    } catch (e) { await x.query('rollback'); throw e; }
}
async function hospede(x, tipo = 'hospede', id = novoId(), nome = 'Sintético') {
    await semear(x, op => [[`insert into public.hospedes(id,nome,tipo,ultima_operacao_id) values ($1,$2,$3,$4)`, [id, nome, tipo, op]]], 'HOSPEDE');
    return id;
}
const acaoDe = data => data < HOJE ? ['CORRECAO', 'fixture sintética de data passada'] : ['CRIAR', null];
async function linhaNova(x, cols) {
    await semear(x, op => {
        const todas = {...cols, ultima_operacao_id: op};
        const k = Object.keys(todas);
        return [[`insert into public.reservas(${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')})`, Object.values(todas)]];
    }, ...acaoDe(cols.data));
    return cols.id;
}
let slot = 0;
const base = (o = {}) => ({id: novoId(), data: FUT, horario: '20:00', original_base: '20:00', posicao: slot++, paxs: 2, natureza: 'reserva', ...o});
// reserva real no banco novo: cria o cadastro quando não informado
async function reserva(x, o = {}) {
    const {categoria = 'hospede', modalidade = 'salao', ...resto} = o;
    const hospede_id = resto.hospede_id ?? await hospede(x, categoria);
    const cols = base({...resto, hospede_id});
    if (modalidade !== undefined && modalidade !== null) cols.modalidade = modalidade;
    return linhaNova(x, cols);
}
async function dia(x, data, extras = 20) {
    await semear(x, op => [[`insert into public.config_dia(data, linhas_extras, ultima_operacao_id) values ($1, $2::jsonb, $3)`, [data, JSON.stringify({'20:00': extras}), op]]], ...(data < HOJE ? acaoDe(data) : ['CONFIG']));
    return data;
}
const diaN = async n => (await um(adm, `select to_char($1::date + $2::int, 'YYYY-MM-DD') d`, [HOJE, n])).d;
const linha = (x, id) => um(x, `select * from public.reservas where id = $1`, [id]);
const nLog = async x => (await um(x, `select count(*)::int n from public.reservas_log`)).n;
const editar = (x, id, atribuicoes, valores = [], acao = 'EDITAR', motivo = null) =>
    semear(x, op => [[`update public.reservas set ${atribuicoes}, ultima_operacao_id = $${valores.length + 2} where id = $1`, [id, ...valores, op]]], acao, motivo);
const cancelar = (x, id) => editar(x, id, 'cancelado_em = now()', [], 'CANCELAR');

const DADOS = `select jsonb_build_object(
  'hospedes', (select coalesce(jsonb_agg(t order by t.id), '[]') from public.hospedes t),
  'reservas', (select coalesce(jsonb_agg(t order by t.id), '[]') from public.reservas t),
  'log', (select count(*) from public.reservas_log),
  'notificacoes', (select count(*) from public.notificacoes)) r`;
const dados = async x => (await um(x, DADOS)).r;

const CATALOGO = {
    funcoes: `select n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' k, md5(p.prosrc) corpo,
        jsonb_build_array(p.prosecdef, p.provolatile, p.proconfig, p.proacl::text, pg_get_userbyid(p.proowner), pg_get_function_result(p.oid))::text meta
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','aud_interno') order by 1`,
    gatilhos: `select tgrelid::regclass::text || '.' || tgname k, pg_get_triggerdef(oid) || tgenabled::text corpo from pg_trigger where not tgisinternal order by 1`,
    restricoes: `select conrelid::regclass::text || '.' || conname k, pg_get_constraintdef(oid) || convalidated::text corpo from pg_constraint
        where connamespace = 'public'::regnamespace order by 1`,
    indices: `select indexname k, indexdef corpo from pg_indexes where schemaname in ('public','aud_interno') order by 1`,
    colunas: `select table_name || '.' || column_name k, concat_ws('|', data_type, is_nullable, column_default, ordinal_position::text) corpo
        from information_schema.columns where table_schema = 'public' order by 1`,
    relacoes: `select relname k, concat_ws('|', relkind::text, relacl::text, reloptions::text, pg_get_userbyid(relowner), relrowsecurity::text) corpo,
        case when relkind = 'v' then md5(pg_get_viewdef(oid)) end definicao from pg_class where relnamespace = 'public'::regnamespace and relkind in ('r','v') order by 1`,
    politicas: `select tablename || '.' || policyname k, concat_ws('|', cmd, roles::text, qual, with_check) corpo from pg_policies order by 1`,
};
async function catalogo(x) {
    const r = {};
    for (const [nome, sql] of Object.entries(CATALOGO)) r[nome] = Object.fromEntries((await q(x, sql)).map(({k, ...v}) => [k, v]));
    return r;
}
const mudaram = (a, b) => [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(k => JSON.stringify(a[k]) !== JSON.stringify(b[k])).sort();

before(async () => {
    banco = await H.iniciarBanco();
    adm = await conexao('postgres', 'c1-adm');
    await adm.query('create database modelo42');
    const m = await conexao('modelo42');
    await m.query(STUBS);
    await m.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of BASE) await aplicarArquivo(m, f);
    for (const [k, id] of Object.entries(U)) await m.query(`insert into auth.users(id, email) values ($1,$2)`, [id, `${k}@sintetico.invalid`]);
    for (const [k, perfil, ativo] of [...Object.entries(PERFIS).map(([k, p]) => [k, p, true]), ['ina', 'recepcao', false]])
        await m.query(`insert into public.perfis_funcionario(user_id, perfil, nome_exibicao, ativo) values ($1,$2,$3,$4)`, [U[k], perfil, `Usuário ${k}`, ativo]);
    ({HOJE, ONTEM, FUT, FUT2, MESA} = await um(m, `select to_char(d,'YYYY-MM-DD') "HOJE", to_char(d-1,'YYYY-MM-DD') "ONTEM", to_char(d+40,'YYYY-MM-DD') "FUT",
        to_char(d+41,'YYYY-MM-DD') "FUT2", (select identificador from public.mesas where tipo = 'numerada' and ativa order by identificador limit 1) "MESA"
        from (select (now() at time zone 'America/Sao_Paulo')::date d) x`));
    await m.end();
});
async function descartarClones() {
    for (const db of descartaveis) {
        for (let i = abertos.length - 1; i >= 0; i--) if (abertos[i].banco === db) { try { await abertos[i].end(); } catch {} abertos.splice(i, 1); }
        await adm.query(`drop database ${db} with (force)`);
    }
    descartaveis.clear();
}
const manter = x => { descartaveis.delete(x.db); return x; }; // banco compartilhado entre testes
afterEach(descartarClones);
after(async () => {
    for (const x of abertos) { try { await x.end(); } catch {} }
    if (banco) { const l = H.encerrarBanco(banco); assert.equal(l.comprovada, true); assert.equal(l.restantes, 0); }
});

// ---------- integridade e fail-before ----------
test('N00 integridade: 42 migrations íntegras, documentos congelados, uma migration nova e manifesto da C1 coerente', () => {
    assert.equal(BASE.length, 42);
    for (const m of MANIFESTO_42.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(hashCadeia(MANIFESTO_42.migrations), 'f240beef54d26e47b56e00761d835cb9ee9cf1e4fb2012d11cb75496ffd959bf');
    assert.equal(sha(ler('docs/S2.1-EEP.md')), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(ler('docs/S2.1-rastreabilidade.md')), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.equal(sha(ler('docs/S2.5-matriz-e2.json')), '44bdfba78ad99d4603c3f5ffc1c7f4a0e723b3d890a22a686f311de969ceb172');
    assert.equal(NOVAS.length, 1);
    assert.ok(NOVAS[0] > BASE.at(-1));
    const M = JSON.parse(ler('docs/C1-MOD-manifesto-cadeia.json'));
    assert.deepEqual(M.migrations.slice(0, 42), MANIFESTO_42.migrations);
    assert.deepEqual(M.migrations.map(m => m.arquivo), [...BASE, ...NOVAS]);
    for (const m of M.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(hashCadeia(M.migrations), M.hashConjuntoCadeia43);
    const exatamenteACadeia = presentes => assert.deepEqual([...presentes].sort(), M.migrations.map(m => m.arquivo));
    exatamenteACadeia(readdirSync(DIR));
    for (const intruso of ['20270102000000_outra_fatia.sql', '20270101100050_sem_marcador.sql', 'rascunho.txt'])
        assert.throws(() => exatamenteACadeia([...readdirSync(DIR), intruso]), {code: 'ERR_ASSERTION'}, intruso);
    const sql = readFileSync(new URL(NOVAS[0], DIR), 'utf8').replace(/--.*$/gm, '');
    assert.doesNotMatch(sql, /\bdrop\s+(table|column|function|view|trigger|index|type|schema)\b|\bcascade\b|\bnot valid\b|\bgrant\b|\brevoke\b|\bcreate\s+(role|user)\b|\balter\s+(role|user)\b|\bdelete\s+from\b|\btruncate\s+table\b|\bdefault\s+'/i);
    assert.doesNotMatch(sql, /^update\s+public\./mi, 'nenhum preenchimento (fora do corpo das funções)');
});

test('N01 fail-before na base de 42: room service é um tipo de cliente e não existe modalidade', async () => {
    const x = await clonar();
    assert.equal((await um(x, `select count(*)::int n from information_schema.columns where table_schema='public' and column_name='modalidade'`)).n, 0);
    const h = await ok(x, 'rec', F36, [null, JSON.stringify({nome: 'Antes', tipo: 'roomservice'}), null]);
    const r = await linhaNova(x, base({hospede_id: h.id}));
    assert.deepEqual([(await linha(x, r)).tipo_cliente, (await linha(x, r)).fora_grade_roomservice], ['roomservice', true]);
});

test('N02 aplicação sobre base sem reservas: só o previsto muda no catálogo e nenhum dado é alterado', {skip: SEM_MIGRATION}, async () => {
    const x = await clonar();
    await hospede(x, 'externo');
    await dia(x, FUT);
    await linhaNova(x, {id: novoId(), data: FUT, horario: '20:00', original_base: '20:00', posicao: 0, paxs: 0, natureza: 'bloqueio_manual', bloqueado: true});
    await linhaNova(x, {id: novoId(), data: FUT, horario: '20:00', original_base: '20:00', posicao: 1, paxs: 0, natureza: 'linha_sem_cliente'});
    const antesC = await catalogo(x), antesD = await dados(x);
    await migrar(x);
    const depoisC = await catalogo(x), depoisD = await dados(x);
    assert.deepEqual({...depoisD, reservas: depoisD.reservas.map(({modalidade, ...r}) => r)}, antesD);
    assert.ok(depoisD.reservas.every(r => r.modalidade === null), 'sem preenchimento');
    assert.deepEqual(mudaram(antesC.funcoes, depoisC.funcoes), ['public.classificar_grade_reserva()', 'public.ler_reservas(p_de date, p_ate date, p_filtro text)',
        'public.notificar_nova_reserva()', 'public.rotina_abrir(p_referencia date)', 'public.salvar_hospede(p_id uuid, p_dados jsonb, p_versao_esperada bigint)']);
    for (const k of mudaram(antesC.funcoes, depoisC.funcoes)) assert.equal(depoisC.funcoes[k].meta, antesC.funcoes[k].meta, `DEFINER, volatilidade, search_path, ACL, dono e retorno: ${k}`);
    assert.deepEqual(mudaram(antesC.gatilhos, depoisC.gatilhos), ['reservas.trg_g06_verificar_linhas'], 'G07, G11 e os demais gatilhos intactos');
    assert.deepEqual(mudaram(antesC.restricoes, depoisC.restricoes), ['hospedes.hospedes_tipo_check', 'reservas.reservas_fora_grade_roomservice_check',
        'reservas.reservas_modalidade_dominio_check', 'reservas.reservas_modalidade_natureza_check', 'reservas.reservas_tipo_cliente_dominio_check']);
    assert.deepEqual(mudaram(antesC.indices, depoisC.indices), []);
    assert.deepEqual(mudaram(antesC.colunas, depoisC.colunas), ['reservas.modalidade']);
    assert.equal(depoisC.colunas['reservas.modalidade'].corpo.split('|').slice(0, 2).join('|'), 'text|YES');
    assert.equal((await um(x, `select column_default d from information_schema.columns where table_name='reservas' and column_name='modalidade'`)).d, null, 'sem padrão');
    assert.deepEqual(mudaram(antesC.relacoes, depoisC.relacoes), ['vw_reservas_por_dia']);
    assert.equal(depoisC.relacoes.vw_reservas_por_dia.corpo, antesC.relacoes.vw_reservas_por_dia.corpo, 'dono, ACL e opções da V02');
    assert.deepEqual(mudaram(antesC.politicas, depoisC.politicas), []);
    await assert.rejects(migrar(x), /C1: coluna modalidade já existe/);
});

// ---------- D1: abortos, concorrência e atomicidade ----------
const CASOS_D1 = {
    'reserva real futura': async x => { await linhaNova(x, base({hospede_id: await hospede(x)})); },
    'reserva real passada': async x => { await linhaNova(x, base({data: ONTEM, posicao: 0, hospede_id: await hospede(x)})); },
    'reserva real cancelada': async x => { await cancelar(x, await linhaNova(x, base({hospede_id: await hospede(x)}))); },
    'cadastro room service sem reserva': async x => { await hospede(x, 'roomservice'); },
    'reserva room service': async x => { await linhaNova(x, base({hospede_id: await hospede(x, 'roomservice')})); },
};
for (const [nome, semente] of Object.entries(CASOS_D1)) {
    test(`D1 aborta sem alterar dados nem catálogo: ${nome}`, async () => {
        const x = await clonar();
        slot = 0;
        await semente(x);
        const antesC = await catalogo(x), antesD = await dados(x);
        await assert.rejects(migrar(x), /C1: pré-condição: \d+ reserva\(s\), \d+ cadastro\(s\) room service/);
        assert.deepEqual(await catalogo(x), antesC);
        assert.deepEqual(await dados(x), antesD);
    });
}

test('D1 concorrência: a migration espera a escrita em curso e a trava global, reconfirma e aborta', async () => {
    assert.equal(NOVAS.length, 1);
    const x = await clonar(), w = await conexao(x.db, 'escritor'), obs = await conexao(x.db, 'obs');
    const antesC = await catalogo(x);
    await w.query('begin');
    await w.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
    const op = novoId();
    await w.query(`insert into public.hospedes(id,nome,tipo,ultima_operacao_id) values ($1,'Concorrente','roomservice',$2)`, [novoId(), op]);
    await w.query(`select aud_interno.registrar_auditoria($1,'HOSPEDE',null)`, [op]);
    const m = H.liquidar(migrar(x));
    await H.esperarBloqueio(obs, x, m);
    await w.query('commit');
    await m.p;
    assert.equal(m.ok, false);
    assert.match(m.erro.message, /1 cadastro\(s\) room service/);
    assert.deepEqual(await catalogo(x), antesC);
    // trava consultiva global em modo compartilhado (como a das funções de negócio)
    const y = await clonar(), s = await conexao(y.db, 'negocio'), obs2 = await conexao(y.db, 'obs2');
    await s.query('begin');
    await s.query(`select pg_advisory_xact_lock_shared(hashtextextended('rs:global', 0))`);
    const m2 = H.liquidar(migrar(y));
    assert.equal(await H.esperarBloqueio(obs2, y, m2), 'advisory');
    await s.query('commit');
    await m2.p;
    assert.equal(m2.ok, true, m2.erro?.message);
});

test('D1 concorrência: inserção durante a migration espera e segue as regras novas', async () => {
    const x = await clonar(), w = await conexao(x.db, 'escritor2'), obs = await conexao(x.db, 'obs3');
    const h = await hospede(x);
    slot = 0;
    await x.query('begin');
    await x.query(SQL_MIG());
    const ins = H.liquidar(linhaNova(w, base({hospede_id: h})));
    assert.equal(await H.esperarBloqueio(obs, w, ins), 'relation');
    await x.query('commit');
    await ins.p;
    assert.equal(ins.ok, false);
    assert.equal(ins.erro.code, '23514', 'sem modalidade, é recusada depois da migration');
    assert.equal((await um(x, `select count(*)::int n from public.reservas`)).n, 0);
});

test('D1 trava não obtida no prazo, isolamento errado e falha no fim: nada muda', async () => {
    const x = await clonar(), leitor = await conexao(x.db, 'leitor');
    const antesC = await catalogo(x), antesD = await dados(x);
    await leitor.query('begin');
    await leitor.query('lock table public.reservas in access share mode');
    await assert.rejects(migrar(x), {code: '55P03'});
    await leitor.query('commit');
    await x.query('begin isolation level repeatable read');
    try { await assert.rejects(x.query(SQL_MIG()), {code: 'RS009'}); } finally { await x.query('rollback'); }
    await x.query('begin');
    try { await assert.rejects(x.query(SQL_MIG() + '\nselect 1/0;'), {code: '22012'}); } finally { await x.query('rollback'); }
    assert.deepEqual(await catalogo(x), antesC);
    assert.deepEqual(await dados(x), antesD);
});

// ---------- atomicidade do arquivo (bloco DO único) ----------
const psql = (db, opcoes, sql) => spawnSync('docker', ['exec', '-i', banco.contenedor, 'psql', '-X', '-U', 'postgres', '-d', db, '-q', ...opcoes, '-f', '-'], {input: sql, encoding: 'utf8', timeout: 120000});
const resultadoPsql = r => ({aplicou: r.status === 0 && !/ERROR:/.test(r.stderr), erro: r.stderr});
const EXECUTORES = {
    'harness (begin; arquivo; commit)': async x => { try { await migrar(x); return {aplicou: true, erro: ''}; } catch (e) { return {aplicou: false, erro: e.message}; } },
    'uma consulta simples, sem transação': async x => { try { await x.query(SQL_MIG()); return {aplicou: true, erro: ''}; } catch (e) { return {aplicou: false, erro: e.message}; } },
    'psql -1 e ON_ERROR_STOP': async x => resultadoPsql(psql(x.db, ['-1', '-v', 'ON_ERROR_STOP=1'], SQL_MIG())),
    'psql ON_ERROR_STOP, sem -1': async x => resultadoPsql(psql(x.db, ['-v', 'ON_ERROR_STOP=1'], SQL_MIG())),
    'psql -1, sem ON_ERROR_STOP': async x => resultadoPsql(psql(x.db, ['-1'], SQL_MIG())),
    'psql sem -1 e sem ON_ERROR_STOP': async x => resultadoPsql(psql(x.db, [], SQL_MIG())),
};
async function baseParaAtomicidade(x) {
    slot = 0;
    await hospede(x, 'externo');
    await dia(x, FUT);
    await linhaNova(x, {id: novoId(), data: FUT, horario: '20:00', original_base: '20:00', posicao: 9, paxs: 0, natureza: 'linha_sem_cliente'});
}
const semModalidade = d => ({...d, reservas: d.reservas.map(({modalidade, ...r}) => r)});
let referencia; // catálogo de um banco migrado com sucesso
const catalogoMigrado = async () => referencia ??= await catalogo(await clonar({novo: true}));
const intocado = async (x, antesC, antesD, msg) => { assert.deepEqual(await catalogo(x), antesC, `catálogo: ${msg}`); assert.deepEqual(await dados(x), antesD, `dados: ${msg}`); };

test('Forma: o arquivo é um único bloco DO, sem controle de transação nem tratamento de exceção no nível do bloco', () => {
    const sql = readFileSync(new URL(NOVAS[0], DIR), 'utf8');
    const codigo = sql.replace(/--.*$/gm, '').trim();
    assert.equal(temTransacaoPropria(sql), false);
    assert.ok(codigo.startsWith('do $c1_mod$') && codigo.endsWith('$c1_mod$;'));
    assert.equal(codigo.split('$c1_mod$').length, 3);
    assert.doesNotMatch(codigo, /\b(commit|rollback|savepoint|start\s+transaction|begin\s*;|begin\s+(isolation|transaction|work))\b/i);
    assert.doesNotMatch(sql.slice(0, sql.indexOf('-- F02')), /\bexception\s+when\b/i, 'travas e pré-condições não capturam erro');
});

const BASES = {
    'base limpa': {semente: async () => {}, aplica: true},
    'reserva real existente': {semente: async x => { await linhaNova(x, base({hospede_id: await hospede(x)})); }, aplica: false},
    'room service existente': {semente: async x => { await hospede(x, 'roomservice'); }, aplica: false},
};
for (const [nomeBase, {semente, aplica}] of Object.entries(BASES)) {
    for (const [nomeExecutor, executar] of Object.entries(EXECUTORES)) {
        test(`Atomicidade: ${nomeBase} × ${nomeExecutor}`, async () => {
            const x = await clonar();
            await baseParaAtomicidade(x);
            await semente(x);
            const antesC = await catalogo(x), antesD = await dados(x);
            const r = await executar(x);
            if (aplica) {
                assert.equal(r.aplicou, true, r.erro);
                assert.deepEqual(await catalogo(x), await catalogoMigrado());
                assert.notDeepEqual(await catalogo(x), antesC);
                assert.deepEqual(semModalidade(await dados(x)), antesD);
            } else {
                assert.match(r.erro, /C1: pré-condição/);
                await intocado(x, antesC, antesD, nomeExecutor);
            }
        });
    }
}

test('Falha injetada em cada etapa do catálogo e antes do fim do bloco: nada muda, com e sem transação', async () => {
    const sql = readFileSync(new URL(NOVAS[0], DIR), 'utf8');
    const pontos = [...sql.matchAll(/^(alter table|create or replace (function|trigger|view)) .*$|^end\n\$c1_mod\$;/gm)].map(m => m.index);
    assert.equal(pontos.length, 10, 'duas tabelas, cinco funções, um gatilho, uma vista e o fim do bloco');
    const x = await clonar();
    await baseParaAtomicidade(x);
    const antesC = await catalogo(x), antesD = await dados(x);
    for (const [i, p] of pontos.entries()) {
        const comFalha = `${sql.slice(0, p)}raise exception 'falha injetada ${i}';\n${sql.slice(p)}`;
        const marca = new RegExp(`falha injetada ${i}`);
        await assert.rejects(x.query(comFalha), marca);
        await intocado(x, antesC, antesD, `ponto ${i}, consulta simples`);
        assert.match(psql(x.db, [], comFalha).stderr, marca);
        await intocado(x, antesC, antesD, `ponto ${i}, psql sem parada no erro`);
    }
});

test('Falha real do catálogo no meio da migration (restrição já existente com o nome novo): nada muda', async () => {
    const x = await clonar();
    await baseParaAtomicidade(x);
    await x.query('alter table public.reservas add constraint reservas_modalidade_dominio_check check (true)');
    const antesC = await catalogo(x), antesD = await dados(x);
    await assert.rejects(x.query(SQL_MIG()), {code: '42710'});
    await intocado(x, antesC, antesD, 'objeto duplicado');
});

test('Transação externa: a migration não a encerra; rollback externo desfaz tudo', async () => {
    const x = await clonar(), obs = await conexao(x.db, 'obs-externa');
    await baseParaAtomicidade(x);
    const antesC = await catalogo(x), antesD = await dados(x);
    // sucesso seguido de falha posterior do executor
    await x.query('begin');
    const txid = (await um(x, 'select pg_current_xact_id()::text t')).t;
    await x.query('create table public.marca_externa(i int)');
    await x.query(SQL_MIG());
    assert.equal((await um(x, 'select pg_current_xact_id()::text t')).t, txid, 'mesma transação depois do bloco');
    assert.equal((await um(obs, `select to_regclass('public.marca_externa') r`)).r, null, 'nada confirmado antes do commit externo');
    assert.equal((await um(obs, `select count(*)::int n from information_schema.columns where table_name='reservas' and column_name='modalidade'`)).n, 0);
    await assert.rejects(x.query('select 1/0'), {code: '22012'});
    await x.query('rollback');
    assert.equal((await um(x, `select to_regclass('public.marca_externa') r`)).r, null);
    await intocado(x, antesC, antesD, 'rollback externo');
    // falha dentro da migration: a transação externa fica abortada e o COMMIT vira ROLLBACK
    await hospede(x, 'roomservice');
    const antesC2 = await catalogo(x), antesD2 = await dados(x);
    await x.query('begin');
    await x.query('create table public.marca_externa(i int)');
    await assert.rejects(x.query(SQL_MIG()), /C1: pré-condição/);
    await assert.rejects(x.query('select 1'), {code: '25P02'});
    assert.equal((await x.query('commit')).command, 'ROLLBACK');
    assert.equal((await um(x, `select to_regclass('public.marca_externa') r`)).r, null);
    await intocado(x, antesC2, antesD2, 'falha dentro de transação externa');
});

test('Concorrência com o arquivo executado sozinho: espera a escrita em curso, reconfirma e aborta', async () => {
    const x = await clonar(), w = await conexao(x.db, 'escritor-solo'), obs = await conexao(x.db, 'obs-solo');
    const antesC = await catalogo(x);
    await w.query('begin');
    await w.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
    const op = novoId();
    await w.query(`insert into public.hospedes(id,nome,tipo,ultima_operacao_id) values ($1,'Concorrente','roomservice',$2)`, [novoId(), op]);
    await w.query(`select aud_interno.registrar_auditoria($1,'HOSPEDE',null)`, [op]);
    const m = H.liquidar(x.query(SQL_MIG()));
    await H.esperarBloqueio(obs, x, m);
    await w.query('commit');
    await m.p;
    assert.equal(m.ok, false);
    assert.match(m.erro.message, /1 cadastro\(s\) room service/);
    assert.deepEqual(await catalogo(x), antesC);
});

// ---------- comportamento novo ----------
let n; // banco novo compartilhado pelos cenários de comportamento
const novoBanco = async () => n ??= manter(await clonar({novo: true}));
let diaSeq = 50;
async function novoDia(x) { slot = 0; return dia(x, await diaN(diaSeq++)); }

test('REL-AC-41 F36 recusa roomservice com 22023; nada muda e nada é auditado', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const h = await ok(x, 'rec', F36, [null, JSON.stringify({nome: 'Com reserva', tipo: 'hospede'}), null]);
    await reserva(x, {data: d, hospede_id: h.id});
    const antes = await dados(x);
    for (const quem of ['rec', 'ger']) {
        await falha(x, quem, F36, [h.id, JSON.stringify({tipo: 'roomservice'}), h.versao], '22023');
        await falha(x, quem, F36, [null, JSON.stringify({nome: 'Novo', tipo: 'roomservice'}), null], '22023');
    }
    assert.deepEqual(await dados(x), antes);
});

test('REL-AC-51 quatro categorias nas duas modalidades; só room service fica fora da grade e da capacidade', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    for (const categoria of CATEGORIAS) for (const modalidade of ['salao', 'room_service']) {
        const l = await linha(x, await reserva(x, {data: d, categoria, modalidade}));
        assert.deepEqual([l.tipo_cliente, l.modalidade, l.fora_grade_roomservice], [categoria, modalidade, modalidade === 'room_service']);
    }
    const salao = await reserva(x, {data: d, posicao: 18});
    await assert.rejects(reserva(x, {data: d, posicao: 18}), {code: '23505'}, 'I01 no salão');
    await reserva(x, {data: d, posicao: 18, modalidade: 'room_service'});
    await reserva(x, {data: d, posicao: 18, modalidade: 'room_service'});
    assert.ok(await linha(x, salao));
    await assert.rejects(reserva(x, {data: d, posicao: 99}), {code: 'RS002'}, 'G06 no salão');
    await reserva(x, {data: d, posicao: 99, modalidade: 'room_service'});
    await assert.rejects(reserva(x, {data: d, tipo_cliente: 'roomservice'}), {code: '23514'});
    await assert.rejects(hospede(x, 'roomservice'), {code: '23514'});
});

test('REL-AC-52 (parcial) nao_informado não é aceito e nenhuma categoria é presumida', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    await assert.rejects(hospede(x, 'nao_informado'), {code: '23514'});
    await assert.rejects(reserva(x, {data: d, tipo_cliente: 'nao_informado', origem_dados: 'importacao'}), {code: '23514'});
    await falha(x, 'ger', F36, [null, JSON.stringify({nome: 'x', tipo: 'nao_informado'}), null], '22023');
});

test('REL-AC-53 categoria, modalidade e derivada de reserva existente não são reescritas', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const s = await reserva(x, {data: d}), rs = await reserva(x, {data: d, modalidade: 'room_service'}), c = await reserva(x, {data: d});
    await cancelar(x, c);
    const outro = await hospede(x, 'cortesia');
    const antes = await dados(x);
    for (const id of [s, rs, c]) {
        const atual = (await linha(x, id)).modalidade, troca = atual === 'salao' ? 'room_service' : 'salao';
        for (const [atrib, val] of [['modalidade = $2', [troca]], ['modalidade = null', []], ['modalidade = $2, hospede_id = $3', [troca, outro]],
            ['tipo_cliente = $2', ['passante']], ['fora_grade_roomservice = not fora_grade_roomservice', []]])
            await assert.rejects(editar(x, id, atrib, val), {code: 'RS006'}, `${atrib} em ${atual}`);
        for (const quem of ['ger', 'rec', 'ost', 'fin']) await falha(x, quem, `update public.reservas set modalidade = 'salao' where id = $1`, [id], '42501');
    }
    assert.deepEqual(await dados(x), antes, 'sem efeito e sem registro');
    await editar(x, rs, 'hospede_id = $2', [outro]);
    assert.deepEqual([(await linha(x, rs)).tipo_cliente, (await linha(x, rs)).modalidade, (await linha(x, rs)).fora_grade_roomservice],
        ['cortesia', 'room_service', true], 'troca de titular recaptura a categoria e mantém a modalidade');
});

test('Categoria na troca de titular: recaptura do novo cadastro, valor arbitrário descartado, modalidade preservada e auditada', async () => {
    const x = await clonar({novo: true});
    const d = await dia(x, await diaN(70));
    slot = 0;
    const a = await hospede(x, 'hospede'), b = await hospede(x, 'externo'), c = await hospede(x, 'passante');
    const salao = await reserva(x, {data: d, hospede_id: a}), rs = await reserva(x, {data: d, hospede_id: a, modalidade: 'room_service'});
    const estado = async id => { const l = await linha(x, id); return [l.hospede_id, l.tipo_cliente, l.modalidade, l.fora_grade_roomservice]; };
    for (const [id, modalidade, fora] of [[salao, 'salao', false], [rs, 'room_service', true]]) {
        await editar(x, id, 'hospede_id = $2', [b]);
        assert.deepEqual(await estado(id), [b, 'externo', modalidade, fora], 'recaptura legítima');
        await editar(x, id, 'hospede_id = $2, tipo_cliente = $3', [c, 'cortesia']);
        assert.deepEqual(await estado(id), [c, 'passante', modalidade, fora], 'categoria arbitrária descartada');
        await editar(x, id, 'hospede_id = $2, tipo_cliente = null', [a]);
        assert.deepEqual(await estado(id), [a, 'hospede', modalidade, fora], 'anulação descartada');
        const antes = await dados(x);
        await assert.rejects(editar(x, id, 'hospede_id = $2, modalidade = $3', [b, modalidade === 'salao' ? 'room_service' : 'salao']), {code: 'RS006'});
        await assert.rejects(editar(x, id, 'tipo_cliente = null'), {code: 'RS006'});
        assert.deepEqual(await dados(x), antes);
    }
    const log = await q(x, `select l.acao, l.usuario_id, l.dados_antes ->> 'tipo_cliente' a, l.dados_depois ->> 'tipo_cliente' d, l.dados_antes ->> 'hospede_id' ha,
        l.dados_depois ->> 'hospede_id' hd, l.dados_depois ->> 'modalidade' m from public.reservas_log l where l.reserva_id = $1 and l.acao = 'EDITAR' order by l.criado_em`, [salao]);
    assert.deepEqual(log.map(e => [e.a, e.d, e.ha, e.hd, e.m]),
        [['hospede', 'externo', a, b, 'salao'], ['externo', 'passante', b, c, 'salao'], ['passante', 'hospede', c, a, 'salao']]);
    assert.ok(log.every(e => e.usuario_id === U.ger), 'autor registrado');
});

test('Categoria na troca de titular: V02 acompanha a recaptura no salão; cadastro editado sozinho não altera o histórico', async () => {
    const x = await clonar({novo: true});
    const data = await diaN(71);
    const d = await dia(x, data);
    slot = 0;
    const a = await hospede(x, 'hospede'), b = await hospede(x, 'externo');
    const salao = await reserva(x, {data: d, hospede_id: a}), rs = await reserva(x, {data: d, hospede_id: a, modalidade: 'room_service'});
    const indicadores = async () => { const v = (await q(x, V02, [[data]]))[0].r; return [v.total_reservas, v.qtd_hospede, v.qtd_externo, v.qtd_passante, v.qtd_cortesia, v.qtd_roomservice]; };
    assert.deepEqual(await indicadores(), [2, 1, 0, 0, 0, 1]);
    await editar(x, salao, 'hospede_id = $2, tipo_cliente = $3', [b, 'cortesia']);
    assert.deepEqual(await indicadores(), [2, 0, 1, 0, 0, 1], 'conta a categoria recapturada, não a informada');
    await editar(x, rs, 'hospede_id = $2', [b]);
    assert.deepEqual(await indicadores(), [2, 0, 1, 0, 0, 1], 'room service continua só em qtd_roomservice');
    const antes = await indicadores();
    for (const [h, tipo] of [[b, 'passante'], [a, 'cortesia']])
        await semear(x, op => [[`update public.hospedes set tipo = $2, ultima_operacao_id = $3 where id = $1`, [h, tipo, op]]], 'HOSPEDE');
    assert.deepEqual(await indicadores(), antes);
    assert.equal((await linha(x, salao)).tipo_cliente, 'externo');
});

test('D6 modalidade ausente ou inválida é recusada; fora de reserva real, qualquer valor é recusado', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const h = await hospede(x);
    const antes = await nLog(x);
    await assert.rejects(reserva(x, {data: d, hospede_id: h, modalidade: null}), {code: '23514'});
    await assert.rejects(linhaNova(x, base({data: d, hospede_id: h, modalidade: null})), {code: '23514'}, 'nulo explícito');
    for (const modalidade of ['', ' ', 'SALAO', 'delivery', 'roomservice'])
        await assert.rejects(reserva(x, {data: d, hospede_id: h, modalidade}), {code: '23514'}, JSON.stringify(modalidade));
    for (const [natureza, extra] of [['bloqueio_manual', {bloqueado: true}], ['linha_sem_cliente', {}]])
        await assert.rejects(linhaNova(x, {...base({data: d, natureza, paxs: 0, ...extra}), modalidade: 'salao'}), {code: '23514'}, natureza);
    assert.equal(await nLog(x), antes);
});

test('Conversão: linha sem cliente vira reserva somente com modalidade', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const h = await hospede(x, 'externo');
    const vazia = await linhaNova(x, base({data: d, natureza: 'linha_sem_cliente', paxs: 0}));
    await assert.rejects(editar(x, vazia, `natureza = 'reserva', hospede_id = $2, paxs = 2`, [h]), {code: '23514'});
    await editar(x, vazia, `natureza = 'reserva', hospede_id = $2, paxs = 2, modalidade = 'room_service'`, [h]);
    const l = await linha(x, vazia);
    assert.deepEqual([l.natureza, l.tipo_cliente, l.modalidade, l.fora_grade_roomservice], ['reserva', 'externo', 'room_service', true]);
});

test('G07/G11 reserva real nunca é excluída nem volta a linha sem cliente, ativa ou cancelada, nas duas modalidades', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const alvos = [];
    for (const modalidade of ['salao', 'room_service']) {
        alvos.push(await reserva(x, {data: d, modalidade}));
        const c = await reserva(x, {data: d, modalidade});
        await cancelar(x, c);
        alvos.push(c);
    }
    const bloqueio = await linhaNova(x, base({data: d, natureza: 'bloqueio_manual', paxs: 0, bloqueado: true}));
    const antes = await dados(x);
    for (const id of alvos) {
        await assert.rejects(x.query(`delete from public.reservas where id = $1`, [id]), {code: 'RS006'}, 'proprietário do banco');
        for (const [atrib, val] of [[`natureza = 'linha_sem_cliente'`, []], [`natureza = 'linha_sem_cliente', hospede_id = null, modalidade = null`, []],
            [`natureza = 'linha_sem_cliente', hospede_id = null`, []], ['hospede_id = null', []], ['bloqueio_origem_id = $2', [bloqueio]]])
            await assert.rejects(editar(x, id, atrib, val), {code: 'RS006'}, atrib);
        for (const quem of ['ger', 'rec']) await falha(x, quem, `delete from public.reservas where id = $1`, [id], '42501');
    }
    assert.deepEqual(await dados(x), antes);
});

test('Cancelamento lógico preserva linha, categoria, modalidade, auditoria e libera a posição', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const r = await reserva(x, {data: d, categoria: 'passante', posicao: 3});
    const antes = await nLog(x);
    await cancelar(x, r);
    const l = await linha(x, r);
    assert.deepEqual([l.natureza, l.tipo_cliente, l.modalidade, l.cancelado_em !== null], ['reserva', 'passante', 'salao', true]);
    assert.ok(await nLog(x) > antes);
    const logs = await q(x, `select acao, dados_depois ->> 'modalidade' m from public.reservas_log where reserva_id = $1 order by criado_em`, [r]);
    assert.deepEqual(logs.map(e => e.m), ['salao', 'salao'], 'a auditoria registra a modalidade');
    await reserva(x, {data: d, posicao: 3});
});

test('Mesa: room service não disputa I09 e a mesma posição de salão é disputada entre duas conexões', async () => {
    const x = await novoBanco(), d = await novoDia(x);
    const ocupar = modalidade => reserva(x, {data: d, modalidade, mesa_identificador: MESA, status_recepcao: 'chegou', inicio_mesa: new Date().toISOString()});
    await ocupar('salao');
    await assert.rejects(ocupar('salao'), {code: '23505'});
    await ocupar('room_service');
    const y = await conexao(x.db, 'disputa'), obs = await conexao(x.db, 'obs-disputa');
    const h1 = await hospede(x), h2 = await hospede(x);
    await x.query('begin');
    await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
    const op = novoId();
    await x.query(`insert into public.reservas(id,hospede_id,data,horario,original_base,posicao,paxs,natureza,modalidade,ultima_operacao_id) values ($1,$2,$3,'20:00','20:00',15,2,'reserva','salao',$4)`, [novoId(), h1, d, op]);
    await x.query(`select aud_interno.registrar_auditoria($1,'CRIAR',null)`, [op]);
    const outra = H.liquidar(linhaNova(y, base({data: d, hospede_id: h2, posicao: 15, modalidade: 'salao'})));
    await H.esperarBloqueio(obs, y, outra);
    await x.query('commit');
    await outra.p;
    assert.equal(outra.erro?.code, '23505');
});

test('F26 e F27: a redução de grade ignora room service e respeita o salão', async () => {
    const x = await clonar({novo: true});
    const F26 = `select public.alterar_config_dia($1,$2::jsonb,$3) r`, F27 = `select public.alterar_horario_servico($1,$2,$3,$4) r`;
    const d = await dia(x, await diaN(60), 3);
    slot = 0;
    const base20 = (await um(x, `select linhas_base n, versao v from public.horarios_servico where horario = '20:00'`));
    await reserva(x, {data: d, posicao: base20.n + 2, modalidade: 'room_service'});
    const v = Number((await um(x, `select versao from public.config_dia where data = $1`, [d])).versao);
    await ok(x, 'rec', F26, [d, JSON.stringify({}), v]);
    await ok(x, 'rec', F26, [d, JSON.stringify({'20:00': 3}), v + 1]);
    const noSalao = await reserva(x, {data: d, posicao: base20.n + 2});
    await falha(x, 'rec', F26, [d, JSON.stringify({}), v + 2], 'RS003');
    await cancelar(x, noSalao);
    const d2 = await dia(x, await diaN(61), 0);
    assert.ok(base20.n > 1);
    await reserva(x, {data: d2, posicao: base20.n - 1, modalidade: 'room_service'});
    await ok(x, 'ger', F27, ['20:00', base20.n - 1, true, Number(base20.v)]);
    const noUltimo = await reserva(x, {data: d2, posicao: base20.n - 2});
    const atual = await um(x, `select versao v from public.horarios_servico where horario = '20:00'`);
    if (base20.n > 2) await falha(x, 'ger', F27, ['20:00', base20.n - 2, true, Number(atual.v)], 'RS003');
    assert.ok(noUltimo);
});

test('F06 não avisa room service; F11a e a pendência de chegada usam a modalidade', async () => {
    const x = await clonar({novo: true});
    const avisos = async id => (await um(x, `select count(*)::int n from public.notificacoes where reserva_id = $1 and tipo_evento = 'nova_reserva'`, [id])).n;
    await dia(x, HOJE);
    await dia(x, ONTEM);
    slot = 0;
    assert.equal(await avisos(await reserva(x, {data: HOJE})), 1);
    assert.equal(await avisos(await reserva(x, {data: HOJE, modalidade: 'room_service'})), 0);
    assert.equal(await avisos(await reserva(x, {data: HOJE, categoria: 'cortesia'})), 1);
    await x.query(`insert into public.execucoes_rotina(rotina, referencia, status, posse_ate, concluido_em) values ('fechar_no_shows', $1, 'concluida', now(), now())`, [HOJE]);
    const abrir = async () => (await um(x, `select resultado from public.rotina_abrir($1)`, [HOJE])).resultado;
    const rs = await reserva(x, {data: ONTEM, modalidade: 'room_service'});
    const rsChegou = await reserva(x, {data: ONTEM, modalidade: 'room_service', status_recepcao: 'chegou'});
    assert.equal(await abrir(), 'nada_a_fazer');
    const chegou = await reserva(x, {data: ONTEM, status_recepcao: 'chegou'});
    const lista = await ok(x, 'ger', `select public.ler_reservas($1,$2,'pendencias_chegada') r`, [ONTEM, ONTEM]);
    assert.deepEqual(lista.map(e => e.id), [chegou]);
    assert.ok(![rs, rsChegou].includes(lista[0].id));
    assert.equal(await abrir(), 'aberta');
});

// ---------- D3 e D4: mesmas fixtures nas cadeias de 42 e 43 ----------
const CENARIO = [
    // [n, dia, categoria, modalidade, paxs, cancelada]
    [1, 'FUT', 'hospede', 'salao', 2, false], [2, 'FUT', 'externo', 'salao', 3, false], [3, 'FUT', 'passante', 'salao', 4, false],
    [4, 'FUT', 'cortesia', 'salao', 5, false], [5, 'FUT', 'hospede', 'room_service', 1, false], [6, 'FUT', 'cortesia', 'room_service', 6, false],
    [7, 'FUT', 'externo', 'salao', 2, true], [8, 'FUT2', 'hospede', 'salao', 2, true], [9, 'ONTEM', 'externo', 'salao', 2, false],
];
const datas = () => ({FUT, FUT2, ONTEM});
async function cenario(x, antigo) {
    for (const d of [FUT, FUT2, ONTEM]) await dia(x, d);
    for (const [i, quando, categoria, modalidade, paxs, cancelada] of CENARIO) {
        const h = await hospede(x, antigo && modalidade === 'room_service' ? 'roomservice' : categoria, uid(i), `Cliente ${i}`);
        const cols = {id: uid(100 + i), data: datas()[quando], horario: '20:00', original_base: '20:00', posicao: i, paxs, natureza: 'reserva', hospede_id: h};
        if (!antigo) cols.modalidade = modalidade;
        await linhaNova(x, cols);
        if (cancelada) await cancelar(x, cols.id);
    }
    await linhaNova(x, {id: uid(200), data: FUT, horario: '20:00', original_base: '20:00', posicao: 12, paxs: 0, natureza: 'bloqueio_manual', bloqueado: true});
    await linhaNova(x, {id: uid(201), data: FUT, horario: '20:00', original_base: '20:00', posicao: 13, paxs: 0, natureza: 'linha_sem_cliente'});
}
let par;
const pares = () => par ??= (async () => {
    const antes = manter(await clonar()), depois = manter(await clonar({novo: true}));
    await cenario(antes, true);
    await cenario(depois, false);
    return {antes, depois};
})();
const V02 = `select to_jsonb(v) r from public.vw_reservas_por_dia v where data = any($1::date[]) order by data`;
const v02 = async x => (await q(x, V02, [[ONTEM, FUT, FUT2]])).map(l => l.r);

test('D3 F32: mesmas linhas e chaves por perfil, acrescidas somente de modalidade', async () => {
    const {antes, depois} = await pares();
    const modalidadeDe = Object.fromEntries(CENARIO.map(([i, , , m]) => [uid(100 + i), m]));
    for (const quem of ['ger', 'rec', 'ost', 'fin']) {
        const a = await ok(antes, quem, F32, [ONTEM, FUT2]), b = await ok(depois, quem, F32, [ONTEM, FUT2]);
        assert.deepEqual(b.map(e => e.id), a.map(e => e.id), `${quem}: mesmas linhas e ordem`);
        for (const [i, e] of b.entries()) {
            assert.deepEqual(Object.keys(e).sort(), [...Object.keys(a[i]), 'modalidade'].sort(), `${quem}: chaves`);
            assert.deepEqual(Object.keys(e.hospede).sort(), Object.keys(a[i].hospede).sort(), `${quem}: chaves do cliente`);
            assert.equal(e.modalidade, modalidadeDe[e.id] ?? null, `${quem}: ${e.id}`);
        }
    }
    const ids = async quem => (await ok(depois, quem, F32, [ONTEM, FUT2])).map(e => e.id);
    const ost = await ids('ost'), fin = await ids('fin'), rec = await ids('rec');
    for (const id of [uid(107), uid(108), uid(109), uid(200), uid(201)]) assert.ok(!ost.includes(id), `Osteria não vê ${id}`);
    for (const id of [uid(200), uid(201)]) assert.ok(!fin.includes(id) && rec.includes(id));
});

test('D3 negativos: nenhum acesso novo à leitura nem à coluna', async () => {
    const {depois} = await pares();
    for (const quem of ['sem', 'ina']) await falha(depois, quem, F32, [FUT, FUT], '42501');
    await falha(depois, null, F32, [FUT, FUT], '42501', {papel: 'anon'});
    await falha(depois, null, F32, [FUT, FUT], '42501', {papel: 'service_role'});
    for (const quem of ['ger', 'rec', 'ost', 'fin', 'sem']) await falha(depois, quem, 'select modalidade from public.reservas', [], '42501');
    for (const papel of ['anon', 'service_role']) await falha(depois, null, 'select modalidade from public.reservas', [], '42501', {papel});
    for (const papel of ['anon', 'authenticated', 'service_role']) {
        const v = (await um(depois, `select has_column_privilege($1,'public.reservas','modalidade','SELECT') or has_column_privilege($1,'public.reservas','modalidade','INSERT')
            or has_column_privilege($1,'public.reservas','modalidade','UPDATE') v`, [papel])).v;
        assert.equal(v, false, papel);
    }
});

test('D4 V02 idêntica para fixtures equivalentes; colunas e tipos preservados; tipos somam o total', async () => {
    const {antes, depois} = await pares();
    const colunas = x => q(x, `select column_name, data_type, ordinal_position from information_schema.columns where table_name = 'vw_reservas_por_dia' order by ordinal_position`);
    assert.deepEqual(await colunas(depois), await colunas(antes));
    assert.deepEqual((await colunas(depois)).map(c => c.column_name), ['data', 'ano', 'mes', 'dia_semana_num', 'dia_semana_nome', 'total_reservas', 'total_pax',
        'qtd_hospede', 'qtd_externo', 'qtd_passante', 'qtd_roomservice', 'total_bloqueios', 'total_cancelamentos', 'qtd_cortesia', 'pax_cortesia']);
    const linhas = await v02(depois);
    assert.deepEqual(linhas, await v02(antes));
    const f = Object.fromEntries(linhas.map(l => [l.data, l]));
    const col = (l, ks) => ks.map(k => l[k]);
    const KS = ['total_reservas', 'total_pax', 'qtd_hospede', 'qtd_externo', 'qtd_passante', 'qtd_roomservice', 'qtd_cortesia', 'pax_cortesia', 'total_cancelamentos', 'total_bloqueios'];
    assert.deepEqual(col(f[FUT], KS), [6, 21, 1, 1, 1, 2, 1, 5, 1, 1], 'cortesia em room service conta só em qtd_roomservice');
    assert.deepEqual(col(f[FUT2], KS), [0, null, 0, 0, 0, 0, 0, 0, 1, 0], 'dia só com cancelamento');
    for (const l of linhas) assert.equal(l.qtd_hospede + l.qtd_externo + l.qtd_passante + l.qtd_roomservice + l.qtd_cortesia, l.total_reservas, l.data);
    for (const papel of ['anon', 'authenticated', 'service_role', 'bi_leitura']) {
        if (!(await um(depois, 'select 1 ok from pg_roles where rolname = $1', [papel]))) continue;
        assert.equal((await um(depois, `select has_table_privilege($1,'public.vw_reservas_por_dia','SELECT') v`, [papel])).v, false, papel);
    }
});

test('D4 mudança posterior no cadastro não altera nenhum indicador da V02', async () => {
    const {depois} = await pares();
    const antes = await v02(depois);
    const h = await um(depois, 'select versao from public.hospedes where id = $1', [uid(1)]);
    await ok(depois, 'rec', F36, [uid(1), JSON.stringify({tipo: 'externo'}), Number(h.versao)]);
    assert.deepEqual(await v02(depois), antes);
});

test('D2 o ramo RS016 permanece na F36; E2 da C1 declarada e matriz histórica intacta', async () => {
    const x = await novoBanco();
    assert.match((await um(x, `select prosrc from pg_proc where proname = 'salvar_hospede'`)).prosrc, /errcode = 'RS016'/);
    const E = JSON.parse(ler('docs/C1-MOD-evolucao-e2.json'));
    assert.equal(sha(ler('docs/S2.5-matriz-e2.json')), E.baseSha256Matriz);
    for (const i of E.itens) assert.equal((await um(x, i.consulta)).v, true, i.id);
});
