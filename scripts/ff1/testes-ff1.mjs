// FF1 — primeira fatia funcional pós-E-07: F35, F36, F41, F26, F27, F28 e a CHECK de room service.
// PostgreSQL 17 descartável (harness F4.0), dados sintéticos, sem acesso a ambiente hospedado. Sequencial.
// Aplica a cadeia de 37 (manifesto S2.4b), prova o comportamento ANTERIOR (fail-before), aplica as migrations da FF1 e testa o comportamento.
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const ler = f => readFileSync(new URL(f, RAIZ));
const sha = b => createHash('sha256').update(b).digest('hex');
const hashCadeia = ms => sha(ms.map(m => `${m.sha256}  ${m.arquivo}`).join('\n'));
const MANIFESTO_37 = JSON.parse(ler('docs/S2.4b-manifesto-cadeia.json'));
const BASE = MANIFESTO_37.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261226\d{6}_ff1_.*\.sql$/.test(f)).sort();

const U = {ger: '11111111-1111-1111-1111-000000000001', rec: '11111111-1111-1111-1111-000000000002', ost: '11111111-1111-1111-1111-000000000003',
    fin: '11111111-1111-1111-1111-000000000004', sem: '11111111-1111-1111-1111-000000000005', ina: '11111111-1111-1111-1111-000000000006'};
const PERFIS = {ger: 'gerencia', rec: 'recepcao', ost: 'osteria', fin: 'financeiro'};

let banco, c, c2, obs, HOJE, ONTEM, FUT, FUT2;
const q = async (sql, p = [], x = c) => (await x.query(sql, p)).rows;
const um = async (sql, p = [], x = c) => (await q(sql, p, x))[0];

async function aplicar(f, x = c) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return x.query(sql);
    await x.query('begin'); try { await x.query(sql); await x.query('commit'); } catch (e) { await x.query('rollback'); throw e; }
}
// Uma transação com identidade e papel de API; commit real por padrão (a verificação diferida roda no commit, ainda sob o papel).
async function como(quem, sql, params = [], {x = c, commit = true, papel = 'authenticated'} = {}) {
    let r = null, erro = null;
    await x.query('begin');
    try {
        if (quem) await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quem]]);
        if (papel) await x.query(`set local role ${papel}`);
        r = (await x.query(sql, params)).rows;
        await x.query(commit ? 'commit' : 'rollback');
    } catch (e) { erro = e; await x.query('rollback'); }
    return {r, erro, cod: erro?.code ?? null};
}
const CHAMADAS = {
    f35: a => [`select public.registrar_evento_sessao($1)`, [a]],
    f36: (id, d, v = null) => [`select public.salvar_hospede($1,$2::jsonb,$3) r`, [id, d === null ? null : JSON.stringify(d), v]],
    f41: (acao, id, v = null) => [`select public.administrar_mesa($1,$2,$3) r`, [acao, id, v]],
    f26: (d, j, v = null) => [`select public.alterar_config_dia($1,$2::jsonb,$3) r`, [d, j === null ? null : JSON.stringify(j), v]],
    f27: (h, l, a, v = null) => [`select public.alterar_horario_servico($1,$2,$3,$4) r`, [h, l, a, v]],
    f28: (j, v) => [`select public.alterar_config_sistema($1::jsonb,$2) r`, [j === null ? null : JSON.stringify(j), v]],
};
const chamar = (quem, [sql, params], o) => como(quem, sql, params, o);
const ok = async (quem, ch, o) => { const r = await chamar(quem, ch, o); assert.equal(r.erro, null, `${r.cod} ${r.erro?.message}`); return r.r[0].r; };
const falha = async (quem, ch, codigo, o) => { const r = await chamar(quem, ch, o); assert.equal(r.cod, codigo, `esperado ${codigo}, veio ${r.cod} ${r.erro?.message ?? '(sucesso)'}`); return r.erro; };

// Fixtures COM auditoria real (F31): gatilhos, F02 e F19 permanecem ligados.
async function semear(comandos, acao = 'CRIAR', motivo = null) {
    const op = randomUUID();
    await c.query('begin');
    try {
        await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
        for (const [sql, p] of comandos(op)) await c.query(sql, p);
        await c.query(`select aud_interno.registrar_auditoria($1,$2,$3)`, [op, acao, motivo]);
        await c.query('commit');
    } catch (e) { await c.query('rollback'); throw e; }
}
async function hospede(tipo = 'hospede') {
    const id = randomUUID();
    await semear(op => [[`insert into public.hospedes(id,nome,tipo,ultima_operacao_id) values ($1,'Sintético',$2,$3)`, [id, tipo, op]]], 'HOSPEDE');
    return id;
}
async function reserva({data = FUT, bloco = '20:00', posicao = 0, paxs = 2, mesa = null, hospedeId = null, tipo = 'hospede', inicio = null, fim = null} = {}) {
    const id = randomUUID(), h = hospedeId ?? await hospede(tipo);
    await semear(op => [[`insert into public.reservas(id,hospede_id,data,horario,original_base,posicao,paxs,natureza,mesa_identificador,status_recepcao,inicio_mesa,fim_mesa,ultima_operacao_id)
        values ($1,$2,$3,$4,$4,$5,$6,'reserva',$7,$8,$9,$10,$11)`, [id, h, data, bloco, posicao, paxs, mesa, inicio ? 'chegou' : 'aguardando', inicio, fim, op]]],
    data < HOJE ? 'CORRECAO' : 'CRIAR', data < HOJE ? 'fixture sintética de data passada' : null);
    return {id, hospedeId: h};
}
// remove do cálculo de ocupação uma reserva de fixture (cancelamento auditado)
const cancelar = id => semear(op => [[`update public.reservas set cancelado_em = now(), ultima_operacao_id = $2 where id = $1`, [id, op]]], 'CANCELAR');

const versao = async (tabela, chave, valor) => Number((await um(`select versao from public.${tabela} where ${chave}::text = $1`, [String(valor)]))?.versao ?? NaN);
const nLog = async () => (await um(`select count(*)::int n from public.reservas_log`)).n;
const RETRATO = `select jsonb_build_object(
  'hospedes', (select coalesce(jsonb_agg(t order by t.id), '[]') from public.hospedes t),
  'reservas', (select coalesce(jsonb_agg(t order by t.id), '[]') from public.reservas t),
  'config_dia', (select coalesce(jsonb_agg(t order by t.data), '[]') from public.config_dia t),
  'config_sistema', (select jsonb_agg(t) from public.config_sistema t),
  'horarios', (select jsonb_agg(t order by t.horario) from public.horarios_servico t),
  'mesas', (select jsonb_agg(t order by t.identificador) from public.mesas t),
  'log', (select count(*) from public.reservas_log)) r`;
const retrato = async () => (await um(RETRATO)).r;
// operação confirmada: cabeçalho + uma linha por entidade, autoria do servidor e dados_depois igual à linha
async function conferirAuditoria(quem, acao, entidade, entidadeId, linha) {
    const L = await q(`select * from public.reservas_log where operacao_id = (select operacao_id from public.reservas_log where entidade=$1 and entidade_id=$2 order by criado_em desc, transacao desc limit 1) order by entidade`, [entidade, String(entidadeId)]);
    assert.equal(L.length, 2, `${acao}: cabeçalho + 1 entidade`);
    for (const l of L) assert.deepEqual([l.acao, l.usuario_id, l.perfil, l.origem, l.usuario], [acao, U[quem], PERFIS[quem], 'usuario', `Usuário ${quem}`]);
    const e = L.find(l => l.entidade === entidade);
    assert.equal(e.dados_depois.versao, linha.versao);
    assert.equal(e.dados_depois.ultima_operacao_id, e.operacao_id);
    return e;
}
const conflito = async (reservaId, data = FUT) => (await como('ger', `select (e->>'conflito_mesa')::boolean c from unnest(public.ler_reservas($1,$1)) e where e->>'id' = $2`, [data, reservaId])).r[0].c;
// segunda conexão segura a operação sem confirmar; a primeira espera a trava; ao confirmar, a primeira reavalia
async function corrida(quemA, chamadaA, quemB, chamadaB) {
    await c2.query('begin');
    await c2.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U[quemB]]);
    await c2.query('set local role authenticated');
    await c2.query(...chamadaB);
    const pendente = chamar(quemA, chamadaA);
    let esperou = false;
    for (let i = 0; i < 200 && !esperou; i++) {
        esperou = (await um(`select count(*)::int n from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'`, [c.pid], obs)).n > 0;
        if (!esperou) await new Promise(r => setTimeout(r, 25));
    }
    await c2.query('commit');
    const r = await pendente;
    assert.equal(esperou, true, 'a primeira conexão deveria ter esperado a trava');
    return r;
}

before(async () => {
    banco = await H.iniciarBanco();
    c = await H.conectar(banco, 'ff1', {instrucaoMs: 60000, travaMs: 10000});
    c2 = await H.conectar(banco, 'ff1-b', {instrucaoMs: 60000, travaMs: 10000});
    obs = await H.conectar(banco, 'ff1-obs', {instrucaoMs: 60000, travaMs: 10000});   // fora de transação: vê pg_stat_activity atual
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of BASE) await aplicar(f);
    for (const [k, id] of Object.entries(U)) await c.query(`insert into auth.users(id, email) values ($1,$2)`, [id, `${k}@sintetico.invalid`]);
    for (const [k, perfil, ativo] of [...Object.entries(PERFIS).map(([k, p]) => [k, p, true]), ['ina', 'recepcao', false]])
        await c.query(`insert into public.perfis_funcionario(user_id, perfil, nome_exibicao, ativo) values ($1,$2,$3,$4)`, [U[k], perfil, `Usuário ${k}`, ativo]);
    ({HOJE, ONTEM, FUT, FUT2} = (await um(`select to_char(d,'YYYY-MM-DD') "HOJE", to_char(d-1,'YYYY-MM-DD') "ONTEM", to_char(d+40,'YYYY-MM-DD') "FUT", to_char(d+41,'YYYY-MM-DD') "FUT2"
        from (select (now() at time zone 'America/Sao_Paulo')::date d) x`)));
});
after(async () => {
    for (const x of [c, c2, obs]) { try { await x?.end(); } catch {} }
    if (banco) { const l = H.encerrarBanco(banco); assert.equal(l.comprovada, true); assert.equal(l.restantes, 0); }
});

test('N00 integridade: 37 migrations íntegras, EEP e rastreabilidade congeladas, só 4 migrations novas e manifesto da FF1 coerente', () => {
    assert.equal(BASE.length, 37);
    for (const m of MANIFESTO_37.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(hashCadeia(MANIFESTO_37.migrations), '6b20200014a2c231905cd5ac66e302eb6ddf2b1b443f34dc2e684a7fe449f799');
    assert.equal(sha(ler('docs/S2.1-EEP.md')), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(ler('docs/S2.1-rastreabilidade.md')), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.equal(NOVAS.length, 4);
    assert.ok(NOVAS[0] > BASE.at(-1));
    const M = JSON.parse(ler('docs/FF1-manifesto-cadeia.json'));
    assert.deepEqual(M.migrations.map(m => m.arquivo), [...BASE, ...NOVAS]);
    for (const m of M.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(hashCadeia(M.migrations), M.hashConjuntoCadeia41);
    // FF1-03 (cumulativo, S2-D23): nada no diretório fora da cadeia, qualquer que seja o nome; a próxima fatia ajusta este limite
    // limite ajustado pela REL-02: a cadeia da FF1 é prefixo do manifesto mais recente, e o diretório contém exatamente este
    const ATUAL = JSON.parse(ler('docs/REL-02-manifesto-cadeia.json'));
    assert.deepEqual(ATUAL.migrations.slice(0, M.migrations.length), M.migrations);
    for (const m of ATUAL.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    const exatamenteACadeia = presentes => assert.deepEqual([...presentes].sort(), ATUAL.migrations.map(m => m.arquivo));
    exatamenteACadeia(readdirSync(DIR));
    for (const intruso of ['20261227000000_outra_fatia.sql', '20261226100050_sem_marcador.sql', '20261226100400_FF1_maiusculo.SQL', 'rascunho.txt'])
        assert.throws(() => exatamenteACadeia([...readdirSync(DIR), intruso]), {code: 'ERR_ASSERTION'}, intruso);
    for (const f of NOVAS) {
        const sql = readFileSync(new URL(f, DIR), 'utf8').replace(/--.*$/gm, '');
        assert.doesNotMatch(sql, /\bdrop\b|\bcascade\b|\bnot valid\b|\bcreate\s+(role|user)\b|\balter\s+(role|user)\b|notificacoes_reserva_unica|bi_leitura|pg_cron|insert\s+into\s+public\.reservas_log/i, f);
    }
});

test('N01 fail-before: sem as migrations da FF1 não há as funções, a CHECK, a G01 em mesas nem o sinal de mesa desativada', async () => {
    for (const s of ['registrar_evento_sessao(text)', 'salvar_hospede(uuid,jsonb,bigint)', 'administrar_mesa(text,text,bigint)', 'alterar_config_dia(date,jsonb,bigint)', 'alterar_horario_servico(time,integer,boolean,bigint)', 'alterar_config_sistema(jsonb,bigint)'])
        assert.equal((await um(`select to_regprocedure($1) p`, [`public.${s}`])).p, null, s);
    assert.equal((await um(`select count(*)::int n from pg_constraint where conname = 'reservas_fora_grade_roomservice_check'`)).n, 0);
    const r = await reserva({mesa: '18'});
    // o gatilho F02 já recusa a alteração direta; sem a CHECK, contorná-lo deixa a linha incoerente
    await assert.rejects(c.query(`update public.reservas set fora_grade_roomservice = true where id = $1`, [r.id]), {code: 'RS006'});
    await c.query('begin');
    await c.query(`alter table public.reservas disable trigger trg_classificar_grade_reserva`);
    const u = await c.query(`update public.reservas set fora_grade_roomservice = true where id = $1`, [r.id]);
    assert.equal(u.rowCount, 1, 'fail-before: incoerência aceita');
    await c.query('rollback');
    await c.query('begin');
    await c.query(`update public.mesas set ativa = false where identificador = '18'`);
    assert.equal(Number((await um(`select versao from public.mesas where identificador='18'`)).versao), 1, 'fail-before: versao não incrementa');
    await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
    const e = await um(`select (x->>'conflito_mesa')::boolean c from unnest(public.ler_reservas($1,$1)) x where x->>'id' = $2`, [FUT, r.id]);
    assert.equal(e.c, false, 'fail-before: mesa desativada não sinalizada');
    await c.query('rollback');
    await cancelar(r.id);
});

test('N02 CHECK recusa base incompatível sem corrigir nada; rollback das 4 migrations é integral', async () => {
    const r = await reserva({bloco: '23:00'});
    const antes = await retrato();
    await c.query('begin');
    await c.query(`alter table public.reservas disable trigger user`);
    await c.query(`update public.reservas set fora_grade_roomservice = true where id = $1`, [r.id]);
    await assert.rejects(c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')), /incompatível com tipo_cliente/);
    await c.query('rollback');
    await c.query('begin');
    try { for (const f of NOVAS) await c.query(readFileSync(new URL(f, DIR), 'utf8')); } finally { await c.query('rollback'); }
    assert.deepEqual(await retrato(), antes);
    assert.equal((await um(`select to_regprocedure('public.salvar_hospede(uuid,jsonb,bigint)') p`)).p, null);
    await cancelar(r.id);
});

test('N03 aplicação: as 4 migrations aplicam sobre a base com dados, sem alterar nenhuma linha', async () => {
    const antes = await retrato();
    for (const f of NOVAS) await aplicar(f);
    assert.deepEqual(await retrato(), antes);
    assert.equal((await um(`select convalidated v from pg_constraint where conname = 'reservas_fora_grade_roomservice_check'`)).v, true);
});

test('RS01 CHECK de room service: tipos, bloqueios, linha vazia, troca de hóspede, contorno do gatilho e histórico', async () => {
    const rs = await reserva({tipo: 'roomservice', bloco: '22:00'}), comum = await reserva({bloco: '22:00', posicao: 1}), ext = await reserva({tipo: 'externo', bloco: '22:00', posicao: 2});
    const flags = async id => um(`select fora_grade_roomservice f, tipo_cliente t from public.reservas where id=$1`, [id]);
    assert.deepEqual(await flags(rs.id), {f: true, t: 'roomservice'});
    assert.deepEqual(await flags(comum.id), {f: false, t: 'hospede'});
    assert.deepEqual(await flags(ext.id), {f: false, t: 'externo'});
    const blq = randomUUID(), vazia = randomUUID();
    await semear(op => [[`insert into public.reservas(id,data,horario,original_base,posicao,natureza,bloqueado,ultima_operacao_id) values ($1,$2,'22:30','22:30',0,'bloqueio_manual',true,$3)`, [blq, FUT, op]],
        [`insert into public.reservas(id,data,horario,original_base,posicao,natureza,ultima_operacao_id) values ($1,$2,'22:30','22:30',1,'linha_sem_cliente',$3)`, [vazia, FUT, op]]]);
    for (const id of [blq, vazia]) assert.deepEqual(await flags(id), {f: false, t: null});
    // alteração de hospede_id reclassifica pelo gatilho e continua coerente
    const novo = await hospede('roomservice');
    await semear(op => [[`update public.reservas set hospede_id=$2, ultima_operacao_id=$3 where id=$1`, [ext.id, novo, op]]], 'EDITAR');
    assert.deepEqual(await flags(ext.id), {f: true, t: 'roomservice'});
    await c.query('begin');
    await c.query(`alter table public.reservas disable trigger trg_classificar_grade_reserva`);
    for (const [id, v] of [[comum.id, true], [rs.id, false], [blq, true]]) {
        await c.query('savepoint s');
        await assert.rejects(c.query(`update public.reservas set fora_grade_roomservice=$2 where id=$1`, [id, v]), {code: '23514'});
        await c.query('rollback to savepoint s');
    }
    await c.query('rollback');
    for (const id of [rs.id, comum.id, ext.id, blq, vazia]) await cancelar(id);
});

test('PERM matriz efetiva: perfis, inativo, sem perfil, sem identidade, anon, service_role; sem escrita direta nem aud_interno', async () => {
    const h = await hospede();
    const casos = {
        registrar_evento_sessao: [CHAMADAS.f35('LOGIN'), ['ger', 'rec', 'ost', 'fin']],
        salvar_hospede: [CHAMADAS.f36(null, {nome: 'P', tipo: 'externo'}), ['ger', 'rec']],
        administrar_mesa: [CHAMADAS.f41('criar', '900'), ['ger']],
        alterar_config_dia: [CHAMADAS.f26(FUT2, {'20:00': 1}), ['ger', 'rec']],
        alterar_horario_servico: [CHAMADAS.f27('19:00', 2, true), ['ger']],
        alterar_config_sistema: [CHAMADAS.f28({capacidade: 31}, await versao('config_sistema', 'id', 1)), ['ger']],
    };
    for (const [nome, [ch, pode]] of Object.entries(casos)) {
        for (const quem of ['ger', 'rec', 'ost', 'fin', 'sem', 'ina', null]) {
            const r = await chamar(quem, ch, {commit: false});
            // 'sem' tem usuário sem perfil: a linha de perfis_funcionario não existe
            assert.equal(r.cod, pode.includes(quem) ? null : '42501', `${nome} por ${quem}: ${r.erro?.message ?? 'sucesso'}`);
        }
        for (const papel of ['anon', 'service_role']) assert.equal((await chamar('ger', ch, {commit: false, papel})).cod, '42501', `${nome} por ${papel}`);
    }
    const privs = await q(`select p.proname f, p.prosecdef d, p.proconfig cfg,
        exists(select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0) publico,
        has_function_privilege('anon', p.oid, 'EXECUTE') anon, has_function_privilege('authenticated', p.oid, 'EXECUTE') auth,
        has_function_privilege('service_role', p.oid, 'EXECUTE') servico, has_function_privilege('rotina_no_show', p.oid, 'EXECUTE') rotina
        from pg_proc p where p.pronamespace='public'::regnamespace and p.proname = any($1)`, [[...Object.keys(casos), 'posicoes_ocupadas', 'bloqueios_semanais_validos']]);
    assert.equal(privs.length, 8);
    for (const p of privs) {
        assert.deepEqual(p.cfg, ['search_path=""'], p.f);
        assert.deepEqual([p.publico, p.anon, p.auth, p.servico, p.rotina], [false, false, p.f in casos, false, false], p.f);
        assert.equal(p.d, p.f !== 'bloqueios_semanais_validos', p.f);
    }
    for (const papel of ['anon', 'authenticated', 'service_role']) {
        assert.equal((await um(`select has_schema_privilege($1,'aud_interno','USAGE') v`, [papel])).v, false);
        for (const t of ['hospedes', 'mesas', 'config_dia', 'config_sistema', 'horarios_servico', 'reservas', 'reservas_log'])
            for (const p of ['INSERT', 'UPDATE', 'DELETE']) assert.equal((await um(`select has_table_privilege($1,$2,$3) v`, [papel, `public.${t}`, p])).v, false, `${papel} ${p} ${t}`);
    }
    // FF1-D2: o financeiro não lê mesas nem configurações
    for (const t of ['mesas', 'config_dia', 'config_sistema', 'horarios_servico']) {
        const r = await como('fin', `select count(*)::int n from public.${t}`, [], {commit: false});
        assert.equal(r.erro ? 0 : r.r[0].n, 0, t);
    }
    assert.ok(h);
});

test('F35 sessão: LOGIN/LOGOUT de todo perfil ativo, autor do servidor, sem alteração de negócio; ação inválida; AC-LOG-08', async () => {
    const antes = await retrato();
    for (const quem of ['ger', 'rec', 'ost', 'fin']) for (const acao of ['LOGIN', 'LOGOUT']) {
        const r = await chamar(quem, CHAMADAS.f35(acao)); assert.equal(r.erro, null, r.erro?.message);
        const l = await um(`select * from public.reservas_log where acao=$1 and usuario_id=$2`, [acao, U[quem]]);
        assert.deepEqual([l.origem, l.perfil, l.usuario, l.entidade, l.reserva_id, l.dados_antes, l.dados_depois.contagem], ['sessao_cliente', PERFIS[quem], `Usuário ${quem}`, 'operacao', null, null, 0]);
    }
    const depois = await retrato();
    assert.equal(depois.log, antes.log + 8);
    assert.deepEqual({...depois, log: 0}, {...antes, log: 0});
    for (const a of ['login', 'CRIAR', '', ' ', null]) await falha('rec', CHAMADAS.f35(a), '22023');
    assert.equal(await nLog(), depois.log);
});

test('F36 hóspede: criação, alteração parcial, validações, versão, B07/RS016, preservação do tipo capturado e auditoria HOSPEDE', async () => {
    const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Ana Sintética', tipo: 'hospede', apto: '101'}));
    // H12 (REL-02): anonimizado_em deixa de ser devolvido; a situação é conferida no estado persistido
    assert.deepEqual([h.nome, h.apto, h.tipo, h.versao, h.telefone], ['Ana Sintética', '101', 'hospede', 1, null]);
    assert.equal((await um(`select anonimizado_em from public.hospedes where id = $1`, [h.id])).anonimizado_em, null);
    await conferirAuditoria('rec', 'HOSPEDE', 'hospedes', h.id, h);
    const h2 = await ok('ger', CHAMADAS.f36(h.id, {telefone: '000', apto: null}, 1));
    assert.deepEqual([h2.id, h2.nome, h2.apto, h2.telefone, h2.versao], [h.id, 'Ana Sintética', null, '000', 2]);
    const e = await conferirAuditoria('ger', 'HOSPEDE', 'hospedes', h.id, h2);
    assert.deepEqual([e.dados_antes.apto, e.dados_antes.versao, e.dados_depois.telefone], ['101', 1, '000']);
    const antes = await retrato();
    for (const d of [null, {}, [], 'x', {nome: ''}, {nome: '  \t'}, {nome: 1}, {nome: null}, {tipo: 'vip'}, {tipo: null}, {anonimizado_em: '2030-01-01'}, {versao: '9'},
        {id: randomUUID()}, {ultima_operacao_id: randomUUID()}, {criado_em: '2000-01-01'}, {usuario_id: U.ger}]) await falha('rec', CHAMADAS.f36(h.id, d, 2), '22023');
    await falha('rec', CHAMADAS.f36(null, {tipo: 'hospede'}), '22023');
    await falha('rec', CHAMADAS.f36(null, {nome: 'X'}), '22023');
    await falha('rec', CHAMADAS.f36(null, {nome: 'X', tipo: 'hospede'}, 1), '22023');
    await falha('rec', CHAMADAS.f36(randomUUID(), {nome: 'X'}, 1), '22023');
    for (const v of [1, 3, null]) await falha('rec', CHAMADAS.f36(h.id, {nome: 'X'}, v), 'RS001');
    assert.deepEqual(await retrato(), antes, 'nenhuma recusa deixa efeito');

    // sem reservas: todas as transições, inclusive de/para room service
    let v = 2;
    for (const tipo of ['roomservice', 'externo', 'cortesia', 'passante', 'hospede']) v = (await ok('rec', CHAMADAS.f36(h.id, {tipo}, v))).versao;
    // com reserva vinculada (inclusive cancelada): de/para room service é recusado; as demais mudam sem reclassificar
    const r = await reserva({hospedeId: h.id, bloco: '21:00'});
    await falha('rec', CHAMADAS.f36(h.id, {tipo: 'roomservice'}, v), 'RS016');
    v = (await ok('rec', CHAMADAS.f36(h.id, {tipo: 'externo'}, v))).versao;
    assert.deepEqual(await um(`select tipo_cliente, fora_grade_roomservice f, versao::int v from public.reservas where id=$1`, [r.id]), {tipo_cliente: 'hospede', f: false, v: 1}, 'snapshot preservado');
    await cancelar(r.id);
    await falha('ger', CHAMADAS.f36(h.id, {tipo: 'roomservice'}, v), 'RS016');
    const room = await reserva({tipo: 'roomservice', bloco: '21:00', posicao: 1});
    const vr = await versao('hospedes', 'id', room.hospedeId);
    await falha('ger', CHAMADAS.f36(room.hospedeId, {tipo: 'hospede'}, vr), 'RS016');
    await ok('ger', CHAMADAS.f36(room.hospedeId, {nome: 'Outro nome', tipo: 'roomservice'}, vr));
    await cancelar(room.id);
});

test('F36 concorrência: duas edições da mesma versão; reserva nova em andamento bloqueia a troca para room service', async () => {
    const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Conc', tipo: 'hospede'}));
    const r = await corrida('rec', CHAMADAS.f36(h.id, {nome: 'A'}, 1), 'ger', CHAMADAS.f36(h.id, {nome: 'B'}, 1));
    assert.equal(r.cod, 'RS001');
    assert.equal((await um(`select nome from public.hospedes where id=$1`, [h.id])).nome, 'B');
    // reserva ainda não confirmada em outra conexão (inserção direta de teste, com a auditoria na mesma transação)
    const op = randomUUID(), rid = randomUUID();
    await c2.query('begin');
    await c2.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
    await c2.query(`insert into public.reservas(id,hospede_id,data,horario,original_base,posicao,paxs,natureza,ultima_operacao_id) values ($1,$2,$3,'23:00','23:00',1,2,'reserva',$4)`, [rid, h.id, FUT, op]);
    await c2.query(`select aud_interno.registrar_auditoria($1,'CRIAR')`, [op]);
    const pendente = chamar('rec', CHAMADAS.f36(h.id, {tipo: 'roomservice'}, 2));
    for (let i = 0; i < 200; i++) {
        if ((await um(`select count(*)::int n from pg_stat_activity where pid=$1 and wait_event_type='Lock'`, [c.pid], obs)).n) break;
        await new Promise(x => setTimeout(x, 25));
    }
    await c2.query('commit');
    assert.equal((await pendente).cod, 'RS016');
    await cancelar(rid);
});

test('F41 mesas: criar, duplicado, mesa especial, desativar/ativar, ocupação efetiva, conflito_mesa em reserva futura, sem desatribuir', async () => {
    const m = await ok('ger', CHAMADAS.f41('criar', '19'));
    assert.deepEqual([m.identificador, m.tipo, m.ativa, m.versao], ['19', 'numerada', true, 1]);
    await conferirAuditoria('ger', 'MESA', 'mesas', '19', m);
    const antes = await retrato();
    for (const [a, i, v] of [['criar', '19', null], ['criar', 'ROOM', null], ['criar', '0', null], ['criar', '019', null], ['criar', ' 20', null], ['criar', 'A1', null], ['criar', '20', 1],
        ['renomear', '19', 1], [null, '19', 1], ['ativar', null, 1], ['ativar', '19', 1], ['desativar', 'ROOM', 1], ['ativar', 'ROOM', 1], ['desativar', '999', 1]])
        await falha('ger', CHAMADAS.f41(a, i, v), '22023');
    for (const v of [null, 2]) await falha('ger', CHAMADAS.f41('desativar', '19', v), 'RS001');
    assert.deepEqual(await retrato(), antes);

    const agora = new Date().toISOString();
    const emCurso = await reserva({data: HOJE, bloco: '20:30', mesa: '19', inicio: agora});
    await falha('ger', CHAMADAS.f41('desativar', '19', 1), 'RS007');
    await semear(op => [[`update public.reservas set fim_mesa = now(), ultima_operacao_id=$2 where id=$1`, [emCurso.id, op]]], 'ATENDIMENTO');
    const futura = await reserva({bloco: '20:30', mesa: '19'}), passada = await reserva({data: ONTEM, bloco: '20:30', mesa: '19'});
    assert.equal(await conflito(futura.id), false);
    const reservasAntes = (await retrato()).reservas;
    const d = await ok('ger', CHAMADAS.f41('desativar', '19', 1));
    assert.deepEqual([d.ativa, d.versao], [false, 2]);
    await conferirAuditoria('ger', 'MESA', 'mesas', '19', d);
    assert.deepEqual((await retrato()).reservas, reservasAntes, 'nada desatribuído nem alterado');
    assert.equal(await conflito(futura.id), true);
    assert.equal(await conflito(passada.id, ONTEM), false, 'histórico não sinalizado');
    assert.equal(await conflito(emCurso.id, HOJE), false, 'atendimento encerrado não sinalizado');
    for (const quem of ['rec', 'ost']) assert.equal((await como(quem, `select (e->>'conflito_mesa')::boolean c from unnest(public.ler_reservas($1,$1)) e where e->>'id'=$2`, [FUT, futura.id])).r[0].c, true, quem);
    await falha('ger', CHAMADAS.f41('desativar', '19', 2), '22023');
    const a = await ok('ger', CHAMADAS.f41('ativar', '19', 2));
    assert.equal(a.versao, 3);
    assert.equal(await conflito(futura.id), false);
    // o conflito legado (mesa repetida na data) continua valendo
    const outra = await reserva({bloco: '20:30', posicao: 1, mesa: '19'});
    assert.equal(await conflito(futura.id), true);
    for (const x of [futura, passada, outra]) if (x !== passada) await cancelar(x.id);
});

test('F41 concorrência: criação duplicada e versão disputada', async () => {
    assert.equal((await corrida('ger', CHAMADAS.f41('criar', '20'), 'ger', CHAMADAS.f41('criar', '20'))).cod, '22023');
    assert.equal((await corrida('ger', CHAMADAS.f41('desativar', '20', 1), 'ger', CHAMADAS.f41('desativar', '20', 1))).cod, 'RS001');
});

test('F26 linhas extras: aumento, redução, posição ocupada e derivada, limite, JSON, data, versão, AC-LIN-02..04', async () => {
    const c1 = await ok('rec', CHAMADAS.f26(FUT2, {'20:00': 2, '19:15': 1}));
    assert.deepEqual([c1.linhas_extras, c1.versao], [{'20:00': 2, '19:15': 1}, 1]);
    await conferirAuditoria('rec', 'CONFIG', 'config_dia', FUT2, c1);
    const antes = await retrato();
    for (const j of [null, [], 'x', {'25:00': 1}, {'20:00': -1}, {'20:00': 1.5}, {'20:00': '1'}, {'20:00': 51}, {'2000': 1}]) await falha('rec', CHAMADAS.f26(FUT2, j, 1), '22023');
    await falha('rec', CHAMADAS.f26(null, {}, 1), '22023');
    await falha('rec', CHAMADAS.f26(FUT2, {'20:00': 13}, 1), 'RS017');
    for (const v of [null, 2]) await falha('rec', CHAMADAS.f26(FUT2, {}, v), 'RS001');
    await falha('rec', CHAMADAS.f26(FUT, {}, 7), 'RS001');
    await falha('ger', CHAMADAS.f26(ONTEM, {'20:00': 1}), 'RS005');
    assert.deepEqual(await retrato(), antes);
    await ok('rec', CHAMADAS.f26(HOJE, {'20:00': 1}));

    // posição 3 = primeira linha extra de um bloco com 3 linhas base
    const r = await reserva({data: FUT2, posicao: 3});
    await falha('rec', CHAMADAS.f26(FUT2, {'19:15': 1}, 1), 'RS003');
    await ok('rec', CHAMADAS.f26(FUT2, {'20:00': 1, '19:15': 1}, 1));
    await cancelar(r.id);
    // necessidade de derivadas: 6 pessoas na posição 2 ocupam 2..4
    const g = await reserva({data: FUT2, posicao: 2, paxs: 2});
    await semear(op => [[`update public.reservas set paxs = 6, ultima_operacao_id=$2 where id=$1`, [g.id, op]]], 'EDITAR');
    await ok('rec', CHAMADAS.f26(FUT2, {'20:00': 2}, 2));
    await falha('rec', CHAMADAS.f26(FUT2, {'20:00': 1}, 3), 'RS003');
    // horário avulso: 1 linha + extras
    const av = await reserva({data: FUT2, bloco: '20:00', posicao: 0});
    await cancelar(av.id); await cancelar(g.id);
    await ok('rec', CHAMADAS.f26(FUT2, {'19:15': 1}, 3));
    const a = await reserva({data: FUT2, bloco: '19:15', posicao: 1});
    await falha('rec', CHAMADAS.f26(FUT2, {}, 4), 'RS003');
    await cancelar(a.id);
    const fim = await ok('rec', CHAMADAS.f26(FUT2, {}, 4));
    assert.deepEqual([fim.linhas_extras, fim.versao], [{}, 5]);
});

test('F26 concorrência: mesma versão e primeira criação disputada', async () => {
    const d = (await um(`select to_char($1::date + 5,'YYYY-MM-DD') d`, [FUT])).d;
    assert.equal((await corrida('rec', CHAMADAS.f26(d, {'20:00': 1}), 'ger', CHAMADAS.f26(d, {'20:00': 2}))).cod, 'RS001');
    assert.equal((await corrida('rec', CHAMADAS.f26(d, {}, 1), 'ger', CHAMADAS.f26(d, {'20:00': 3}, 1))).cod, 'RS001');
    assert.deepEqual((await um(`select linhas_extras l from public.config_dia where data=$1`, [d])).l, {'20:00': 3});
});

test('F27 horário de serviço: criar, limites, desativar com reservas, reativar, redução ocupada, histórico, versão', async () => {
    const n = await ok('ger', CHAMADAS.f27('18:00', 2, true));
    assert.deepEqual([n.horario, n.linhas_base, n.ativo, n.versao], ['18:00:00', 2, true, 1]);
    await conferirAuditoria('ger', 'CONFIG', 'horarios_servico', '18:00:00', n);
    const antes = await retrato();
    for (const [h, l, a] of [['18:00', 0, true], ['18:00', 4, true], ['18:00', null, true], ['18:00', 2, null], [null, 2, true], ['18:00:30', 2, true], ['24:00', 2, true]]) await falha('ger', CHAMADAS.f27(h, l, a, 1), '22023');
    for (const v of [null, 2]) await falha('ger', CHAMADAS.f27('18:00', 2, true, v), 'RS001');
    await falha('ger', CHAMADAS.f27('17:00', 2, true, 1), 'RS001');
    assert.deepEqual(await retrato(), antes);

    const r = await reserva({bloco: '18:00', posicao: 1}), passada = await reserva({data: ONTEM, bloco: '18:00', posicao: 1});
    await falha('ger', CHAMADAS.f27('18:00', 1, true, 1), 'RS003');
    await falha('ger', CHAMADAS.f27('18:00', 1, false, 1), 'RS003');
    const reservasAntes = (await retrato()).reservas;
    const off = await ok('ger', CHAMADAS.f27('18:00', 2, false, 1));
    assert.deepEqual([off.ativo, off.versao], [false, 2]);
    assert.deepEqual((await retrato()).reservas, reservasAntes, 'desativar preserva reservas');
    await assert.rejects(reserva({bloco: '18:00'}), {code: 'RS015'});
    await ok('ger', CHAMADAS.f27('18:00', 2, true, 2));
    // extras do dia cobrem a redução
    await ok('rec', CHAMADAS.f26(FUT, {'18:00': 1}));
    await ok('ger', CHAMADAS.f27('18:00', 1, true, 3));
    await ok('ger', CHAMADAS.f27('18:00', 2, true, 4));
    await cancelar(r.id);
    // reserva de data passada não impede a redução e não é alterada
    const p = await um(`select * from public.reservas where id=$1`, [passada.id]);
    await ok('ger', CHAMADAS.f27('18:00', 1, true, 5));
    assert.deepEqual(await um(`select * from public.reservas where id=$1`, [passada.id]), p);
    assert.deepEqual((await q(`select to_char(horario,'HH24:MI') h, linhas_base l, ativo a from public.horarios_servico where horario >= '20:00' order by 1`)).map(x => [x.l, x.a]), Array(7).fill([3, true]), 'horários reais intactos');
});

test('F27/F28 concorrência: trava global exclusiva', async () => {
    const v = await versao('horarios_servico', 'horario', '18:00:00');
    assert.equal((await corrida('ger', CHAMADAS.f27('18:00', 3, true, v), 'ger', CHAMADAS.f27('18:00', 2, true, v))).cod, 'RS001');
    const s = await versao('config_sistema', 'id', 1);
    assert.equal((await corrida('ger', CHAMADAS.f28({capacidade: 41}, s), 'ger', CHAMADAS.f28({capacidade: 42}, s))).cod, 'RS001');
    // F27 (exclusiva) espera F26 (compartilhada) e só então reavalia a ocupação
    const d = (await um(`select to_char($1::date + 9,'YYYY-MM-DD') d`, [FUT])).d;
    const r = await corrida('ger', CHAMADAS.f28({limite_tecnico_linhas_extras: 2}, s + 1), 'rec', CHAMADAS.f26(d, {'20:00': 5}));
    assert.equal(r.cod, 'RS003', 'F28 enxerga os extras confirmados depois da espera');
});

test('F28 configuração: lista fechada, tipos, bloqueios semanais, limite em uso, versão, sem efeito sobre reservas nem F04', async () => {
    const r = await reserva({bloco: '21:30'});
    let v = await versao('config_sistema', 'id', 1);
    const reservasAntes = (await retrato()).reservas;
    const novo = await ok('ger', CHAMADAS.f28({capacidade: 36, mesas: 20, bloqueio_automatico: false, limite_tecnico_linhas_extras: 12, bloqueios_semanais: {'1': {'20:00': 2}}}, v));
    assert.deepEqual([novo.id, novo.capacidade, novo.mesas, novo.bloqueio_automatico, novo.bloqueios_semanais], [1, 36, 20, false, {'1': {'20:00': 2}}]);
    await conferirAuditoria('ger', 'CONFIG', 'config_sistema', 1, novo);
    v = novo.versao;
    assert.equal((await ok('ger', CHAMADAS.f28({bloqueios_semanais: {}}, v))).capacidade, 36, 'alteração parcial');
    v += 1;
    assert.deepEqual((await retrato()).reservas, reservasAntes, 'sem efeito sobre reservas (nenhum bloqueio aplicado)');
    const antes = await retrato();
    for (const j of [null, {}, [], 'x', {id: 2}, {versao: 9}, {ultima_operacao_id: randomUUID()}, {atualizado_em: 'x'}, {outro: 1}, {capacidade: 0}, {capacidade: -1}, {capacidade: 1.5},
        {capacidade: '30'}, {capacidade: null}, {mesas: 0}, {bloqueio_automatico: 'sim'}, {limite_tecnico_linhas_extras: 0}, {limite_tecnico_linhas_extras: 51},
        {bloqueios_semanais: []}, {bloqueios_semanais: {'7': {}}}, {bloqueios_semanais: {'1': []}}, {bloqueios_semanais: {'1': {'8h': 1}}}, {bloqueios_semanais: {'1': {'20:00': 4}}},
        {bloqueios_semanais: {'1': {'20:00': '1'}}}, {bloqueios_semanais: null}, {capacidade: 33, outro: 1}]) await falha('ger', CHAMADAS.f28(j, v), '22023');
    for (const x of [null, v - 1, v + 1]) await falha('ger', CHAMADAS.f28({capacidade: 31}, x), 'RS001');
    assert.deepEqual(await retrato(), antes);
    // em uso hoje em diante: o maior extra autorizado (5, do teste de concorrência)
    await falha('ger', CHAMADAS.f28({limite_tecnico_linhas_extras: 4}, v), 'RS003');
    await ok('ger', CHAMADAS.f28({limite_tecnico_linhas_extras: 5}, v));
    await cancelar(r.id);
});

test('ATOM falha induzida na auditoria desfaz o negócio nas seis funções; erro não é ocultado', async () => {
    const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Atom', tipo: 'hospede'}));
    const s = await versao('config_sistema', 'id', 1);
    const antes = await retrato();
    await c.query(`create function public.zz_teste_falha() returns trigger language plpgsql as $$ begin raise exception 'falha induzida' using errcode = 'ZZ999'; end $$`);
    await c.query(`create trigger zz_teste_falha before insert on public.reservas_log for each row execute function public.zz_teste_falha()`);
    try {
        for (const [quem, ch] of [['ost', CHAMADAS.f35('LOGIN')], ['rec', CHAMADAS.f36(null, {nome: 'N', tipo: 'hospede'})], ['rec', CHAMADAS.f36(h.id, {nome: 'N'}, 1)],
            ['ger', CHAMADAS.f41('criar', '30')], ['ger', CHAMADAS.f26(FUT, {'22:00': 1}, await versao('config_dia', 'data', FUT))], ['ger', CHAMADAS.f27('17:00', 1, true)],
            ['ger', CHAMADAS.f28({capacidade: 50}, s)]]) await falha(quem, ch, 'ZZ999');
    } finally {
        await c.query(`drop trigger zz_teste_falha on public.reservas_log; drop function public.zz_teste_falha()`);
    }
    assert.deepEqual(await retrato(), antes);
});

test('AUD F19 continua exigindo log: alteração direta sem registro é recusada no commit; log é imutável', async () => {
    await assert.rejects(c.query(`update public.mesas set ativa = false, ultima_operacao_id = $1 where identificador = '1'`, [randomUUID()]), {code: 'RS011'});
    await assert.rejects(c.query(`update public.config_sistema set capacidade = 99, ultima_operacao_id = $1`, [randomUUID()]), {code: 'RS011'});
    await assert.rejects(c.query(`update public.reservas_log set acao = 'CRIAR'`), {code: 'RS006'});
});

test('E2 evolução: cada item declarado em docs/FF1-evolucao-e2.json existe no catálogo após a FF1; matriz histórica intacta', async () => {
    const E = JSON.parse(ler('docs/FF1-evolucao-e2.json'));
    assert.equal(sha(ler('docs/S2.5-matriz-e2.json')), E.baseSha256Matriz);
    const matriz = new Map(JSON.parse(ler('docs/S2.5-matriz-e2.json')).itens.map(i => [i.id, i]));
    for (const i of [...E.itens, ...E.decisoes]) assert.equal(matriz.get(i.id).veredito, i.antes.veredito, i.id);
    for (const i of E.itens) {
        const r = i.id.startsWith('FUN:') ? await um(`select to_regprocedure($1) is not null v`, [i.objeto])
            : await um(`select convalidated v from pg_constraint where conname = $1`, [i.objeto]);
        assert.equal(r.v, true, i.id);
    }
    assert.equal((await um(`select count(*)::int n from pg_trigger where tgrelid='public.mesas'::regclass and tgname='trg_g01_controle_atualizacao'`)).n, 1);
});

test('F36 anonimizado (REL-D5/Q1): nenhuma edição por recepção ou gerência; nada muda; cadastro normal e novo seguem livres', async () => {
    const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Para anonimizar', tipo: 'hospede', apto: '7', codigo_reserva: 'C7', telefone: '111'}));
    const r = await reserva({hospedeId: h.id, bloco: '21:30', posicao: 1});
    // anonimização SIMULADA (fixture auditada); a E-09 não é implementada
    await semear(op => [[`update public.hospedes set nome='Anonimizado', apto=null, codigo_reserva=null, telefone=null, anonimizado_em=now(), ultima_operacao_id=$2 where id=$1`, [h.id, op]]], 'HOSPEDE');
    const v = await versao('hospedes', 'id', h.id);
    const antes = await retrato();
    const tentativas = [{nome: 'Volta'}, {telefone: '222'}, {apto: '8'}, {codigo_reserva: 'C8'}, {tipo: 'externo'}, {tipo: 'roomservice'}, {telefone: null}, {nome: 'Anonimizado'},
        {nome: 'N', apto: '9', telefone: '3', codigo_reserva: 'Z', tipo: 'cortesia'}];
    for (const quem of ['rec', 'ger']) {
        for (const d of tentativas) await falha(quem, CHAMADAS.f36(h.id, d, v), 'RS006');
        await falha(quem, CHAMADAS.f36(h.id, {nome: 'N'}, v - 1), 'RS006');
        for (const x of [null, '2020-01-01']) await falha(quem, CHAMADAS.f36(h.id, {anonimizado_em: x}, v), '22023');
    }
    assert.deepEqual(await retrato(), antes, 'sem alteração, sem mudança de versão, sem log');
    assert.equal(await versao('hospedes', 'id', h.id), v);
    assert.equal((await um(`select hospede_id from public.reservas where id=$1`, [r.id])).hospede_id, h.id);
    const novo = await ok('rec', CHAMADAS.f36(null, {nome: 'Para anonimizar', tipo: 'hospede'}));
    assert.notEqual(novo.id, h.id);
    assert.equal((await ok('ger', CHAMADAS.f36(novo.id, {apto: '12'}, 1))).apto, '12');
    await cancelar(r.id);
});

test('F36 anonimizado: anonimização confirmada enquanto a edição espera a trava (parcial e mudança de tipo)', async () => {
    for (const [quem, dados] of [['rec', {telefone: '999'}], ['ger', {tipo: 'externo'}]]) {
        const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Corrida', tipo: 'hospede'}));
        const op = randomUUID();
        await c2.query('begin');
        await c2.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
        await c2.query(`update public.hospedes set nome='Anonimizado', anonimizado_em=now(), ultima_operacao_id=$2 where id=$1`, [h.id, op]);
        await c2.query(`select aud_interno.registrar_auditoria($1,'HOSPEDE')`, [op]);
        const pendente = chamar(quem, CHAMADAS.f36(h.id, dados, 1));
        let esperou = false;
        for (let i = 0; i < 200 && !esperou; i++) {
            esperou = (await um(`select count(*)::int n from pg_stat_activity where pid=$1 and wait_event_type='Lock'`, [c.pid], obs)).n > 0;
            if (!esperou) await new Promise(x => setTimeout(x, 25));
        }
        const nAntes = (await um(`select count(*)::int n from public.reservas_log`, [], obs)).n;
        await c2.query('commit');
        const r = await pendente;
        assert.equal(esperou, true);
        assert.equal(r.cod, 'RS006', `${r.cod} ${r.erro?.message ?? 'sucesso'}`);
        assert.deepEqual(await um(`select nome, versao::int v, telefone, tipo from public.hospedes where id=$1`, [h.id]), {nome: 'Anonimizado', v: 2, telefone: null, tipo: 'hospede'});
        assert.equal(await nLog(), nAntes + 2, 'só o log da anonimização simulada');
    }
});

// ---------------------------------------------------------------- FF1-02: capacidade e dia operacional
const limite = async n => ok('ger', CHAMADAS.f28({limite_tecnico_linhas_extras: n}, await versao('config_sistema', 'id', 1)));
const tentarLimite = async (n, cod) => falha('ger', CHAMADAS.f28({limite_tecnico_linhas_extras: n}, await versao('config_sistema', 'id', 1)), cod);
const linhas = async n => ok('ger', CHAMADAS.f27('16:00', n, true, await versao('horarios_servico', 'horario', '16:00:00')));
const tentarLinhas = async (n, cod) => falha('ger', CHAMADAS.f27('16:00', n, true, await versao('horarios_servico', 'horario', '16:00:00')), cod);
async function prepararCapacidade() {
    for (const {d, versao: v} of await q(`select to_char(data,'YYYY-MM-DD') d, versao::int from public.config_dia where data >= $1 and linhas_extras <> '{}'`, [HOJE])) await ok('ger', CHAMADAS.f26(d, {}, v));
}
const extrasDeOntem = j => semear(op => [[`insert into public.config_dia(data, linhas_extras, ultima_operacao_id) values ($1,$2::jsonb,$3)
    on conflict (data) do update set linhas_extras = excluded.linhas_extras, ultima_operacao_id = excluded.ultima_operacao_id`, [ONTEM, JSON.stringify(j), op]]], 'CORRECAO', 'fixture sintética de data passada');
const encerrar = id => semear(op => [[`update public.reservas set fim_mesa = now(), ultima_operacao_id=$2 where id=$1`, [id, op]]], 'CORRECAO', 'fixture sintética');

test('FF1-02 capacidade: atendimento em curso de ontem vale em F27 e F28; histórico encerrado não; hoje e futuro valem', async () => {
    await prepararCapacidade();
    await limite(12);
    await ok('ger', CHAMADAS.f27('16:00', 3, true));
    await extrasDeOntem({'16:00': 5});
    // posição 4 = 5 linhas: usa 2 das 5 extras configuradas ontem
    const aberto = await reserva({data: ONTEM, bloco: '16:00', posicao: 4, inicio: new Date(Date.now() - 3600e3).toISOString()});
    await tentarLimite(1, 'RS003');
    await limite(2);                       // o necessário (2) cabe; extras configuradas e não ocupadas não impedem
    await limite(12);
    await extrasDeOntem({'16:00': 2});
    await tentarLinhas(2, 'RS003');        // 2 base + 2 extras < 5 posições
    await encerrar(aberto.id);             // encerrado: passa a ser histórico
    await limite(1);
    await linhas(1);
    await linhas(3);
    await limite(12);
    for (const data of [HOJE, FUT]) {
        const r = await reserva({data, bloco: '16:00', posicao: 2});
        await tentarLinhas(2, 'RS003');
        await cancelar(r.id);
        await linhas(2);
        await linhas(3);
    }
});

test('FF1-02 virada do dia: transação iniciada antes da meia-noite não considera o que já virou histórico', async () => {
    await prepararCapacidade();
    await limite(12);
    await ok('ger', CHAMADAS.f27('15:00', 3, true));
    await extrasDeOntem({'15:00': 2});
    const r = await reserva({data: ONTEM, bloco: '15:00', posicao: 4});          // não iniciada ontem: já é histórico
    const em15 = async n => ok('ger', CHAMADAS.f27('15:00', n, true, await versao('horarios_servico', 'horario', '15:00:00')));
    const original = (await um(`select pg_get_functiondef('public.dia_operacional()'::regprocedure) d`)).d;
    // simula now() da transação ainda no dia anterior, com o relógio real já no dia seguinte (espera pelas travas)
    await c.query(`create or replace function public.dia_operacional() returns date language sql stable security invoker set search_path = '' as $$ select (now() at time zone 'America/Sao_Paulo')::date - 1 $$`);
    try {
        await em15(1);
        await limite(1);
        await em15(3);
        await limite(12);
    } finally { await c.query(original); }
    assert.equal((await um(`select to_char(public.dia_operacional(),'YYYY-MM-DD') d`)).d, HOJE);
    assert.ok(r.id);
});
