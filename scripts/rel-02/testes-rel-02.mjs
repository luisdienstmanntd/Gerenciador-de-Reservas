// REL-02 — contexto histórico da reserva, cadastro principal (estrutura), F02, G06, F32 e retorno explícito da F36.
// PostgreSQL 17 descartável (harness F4.0), dados sintéticos, sem acesso a ambiente hospedado. Sequencial.
// Aplica a cadeia de 41 (manifesto FF1), prova o comportamento ANTERIOR, aplica a migration da REL-02 e testa o comportamento.
// Fail-before reproduzível: REL02_SEM_MIGRATION=1 npm run test:rel-02 executa os mesmos cenários sobre a base de 41 (falhas esperadas).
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
const MANIFESTO_41 = JSON.parse(ler('docs/FF1-manifesto-cadeia.json'));
const BASE = MANIFESTO_41.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261229\d{6}_rel02_.*\.sql$/.test(f)).sort();
const SEM_MIGRATION = process.env.REL02_SEM_MIGRATION === '1';

const U = {ger: '11111111-1111-1111-1111-000000000001', rec: '11111111-1111-1111-1111-000000000002', ost: '11111111-1111-1111-1111-000000000003',
    fin: '11111111-1111-1111-1111-000000000004', sem: '11111111-1111-1111-1111-000000000005', ina: '11111111-1111-1111-1111-000000000006'};
const PERFIS = {ger: 'gerencia', rec: 'recepcao', ost: 'osteria', fin: 'financeiro'};
const CAMPOS_F36 = ['apto', 'codigo_reserva', 'id', 'nome', 'telefone', 'tipo', 'versao'];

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
    f36: (id, d, v = null) => [`select public.salvar_hospede($1,$2::jsonb,$3) r`, [id, d === null ? null : JSON.stringify(d), v]],
    f32: (de, ate = de) => [`select public.ler_reservas($1,$2) r`, [de, ate]],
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

before(async () => {
    banco = await H.iniciarBanco();
    c = await H.conectar(banco, 'rel02', {instrucaoMs: 60000, travaMs: 10000});
    c2 = await H.conectar(banco, 'rel02-b', {instrucaoMs: 60000, travaMs: 10000});
    obs = await H.conectar(banco, 'rel02-obs', {instrucaoMs: 60000, travaMs: 10000});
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

// ---- auxiliares da REL-02 ----------------------------------------------------------------------------------------------
let slot = 0;
// inserção interna auditada de reserva real; cada chamada usa um horário/posição livre
async function inserir({hospedeId, data = FUT, extra = {}, bloco = '20:00', posicao = null} = {}) {
    const id = randomUUID();
    const cols = {id, hospede_id: hospedeId, data, horario: bloco, original_base: bloco, posicao: posicao ?? slot++, paxs: 2, natureza: 'reserva', ...extra};
    await semear(op => {
        const k = Object.keys({...cols, ultima_operacao_id: op});
        return [[`insert into public.reservas(${k.join(',')}) values (${k.map((_, i) => `$${i + 1}`).join(',')})`, Object.values({...cols, ultima_operacao_id: op})]];
    }, data < HOJE ? 'CORRECAO' : 'CRIAR', data < HOJE ? 'fixture sintética de data passada' : null);
    return id;
}
const linha = async id => um(`select * from public.reservas where id = $1`, [id]);
// cada dia novo tem linhas extras para os cenários não disputarem posição
let dia = 50;
async function novoDia() {
    const d = (await um(`select to_char($1::date + $2::int, 'YYYY-MM-DD') d`, [HOJE, dia++])).d;
    await semear(op => [[`insert into public.config_dia(data, linhas_extras, ultima_operacao_id) values ($1, '{"20:00": 20}'::jsonb, $2)`, [d, op]]], 'CONFIG');
    slot = 0;
    return d;
}
const lerF32 = async (quem, data) => (await ok(quem, CHAMADAS.f32(data)));
const doId = (lista, id) => lista.find(e => e.id === id);
async function salvar(quem, id, dados, v) { return ok(quem, CHAMADAS.f36(id, dados, v)); }
const vh = async id => Number((await um(`select versao from public.hospedes where id = $1`, [id])).versao);
const persistido = async id => um(`select * from public.hospedes where id = $1`, [id]);
const novo = async (dados = {}) => (await salvar('rec', null, {nome: 'Cliente Sintético', tipo: 'hospede', ...dados})).id;
const semSqlComentado = f => readFileSync(new URL(f, DIR), 'utf8').replace(/--.*$/gm, '');
// metadados das funções alteradas, para provar que a migration não mexeu em segurança
const METADADOS = `select p.proname, p.prosecdef, p.provolatile, p.proconfig, p.proacl::text acl, pg_get_userbyid(p.proowner) dono, pg_get_function_identity_arguments(p.oid) args, pg_get_function_result(p.oid) ret
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('classificar_grade_reserva','ler_reservas','salvar_hospede') order by 1`;
const CONCESSOES = `select table_name, grantee, privilege_type from information_schema.role_table_grants where table_schema = 'public' and table_name in ('reservas','hospedes') and grantee in ('anon','authenticated','service_role') order by 1,2,3`;
// troca provisória do F02 (revertida): deriva a grade da categoria, para exercitar SÓ a ligação do G06 com tipo_cliente
const F02_PROVISORIO = `create or replace function public.classificar_grade_reserva() returns trigger language plpgsql set search_path = '' as $$
begin new.fora_grade_roomservice := coalesce(new.tipo_cliente = 'roomservice', false); new.conflito_posicao_legado := false; return new; end $$`;

let antesMeta, antesGrants, antesChaves, antesDados;
const chavesPorPerfil = async (data, id) => {
    const r = {};
    for (const p of ['ger', 'rec', 'ost', 'fin']) { const e = doId(await lerF32(p, data), id); r[p] = {topo: Object.keys(e).sort(), hospede: Object.keys(e.hospede).sort()}; }
    return r;
};
let diaBase, reservaBase;

test('N00 integridade: 41 migrations íntegras, documentos congelados, uma migration nova e manifesto da REL-02 coerente', () => {
    assert.equal(BASE.length, 41);
    for (const m of MANIFESTO_41.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(hashCadeia(MANIFESTO_41.migrations), 'd158713e4ac42049e491d1447b0078e07911120025ce1bb4089932a76a2e5776');
    assert.equal(sha(ler('docs/S2.1-EEP.md')), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(ler('docs/S2.1-rastreabilidade.md')), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.equal(sha(ler('docs/S2.5-matriz-e2.json')), '44bdfba78ad99d4603c3f5ffc1c7f4a0e723b3d890a22a686f311de969ceb172');
    assert.equal(NOVAS.length, 1);
    assert.ok(NOVAS[0] > BASE.at(-1));
    const M = JSON.parse(ler('docs/REL-02-manifesto-cadeia.json'));
    assert.deepEqual(M.migrations.map(m => m.arquivo), [...BASE, ...NOVAS]);
    for (const m of M.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(hashCadeia(M.migrations), M.hashConjuntoCadeia42);
    const exatamenteACadeia = presentes => assert.deepEqual([...presentes].sort(), JSON.parse(ler('docs/C1-MOD-manifesto-cadeia.json')).migrations.map(m => m.arquivo));
    exatamenteACadeia(readdirSync(DIR));
    for (const intruso of ['20261230000000_outra_fatia.sql', '20261229100050_sem_marcador.sql', '20261229100000_REL02_maiusculo.SQL', 'rascunho.txt'])
        assert.throws(() => exatamenteACadeia([...readdirSync(DIR), intruso]), {code: 'ERR_ASSERTION'}, intruso);
    assert.doesNotMatch(semSqlComentado(NOVAS[0]), /\bdrop\b|\bcascade\b|\bnot valid\b|\bcreate\s+(role|user)\b|\balter\s+(role|user)\b|\bgrant\b|notificacoes_reserva_unica|to_jsonb\(v_res\)/i);
});

test('N01 fail-before na base de 41: sem colunas, F02 sobrescreve o tipo informado, G06 ignora tipo_cliente, F36 devolve a linha inteira', async () => {
    assert.equal((await um(`select count(*)::int n from information_schema.columns where table_schema='public' and column_name in ('apto_reserva','codigo_hospedagem','principal_id')`)).n, 0);
    diaBase = await novoDia();
    const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Base', tipo: 'externo', apto: '900', codigo_reserva: 'CB', telefone: '000'}));
    assert.deepEqual(Object.keys(h).sort(), ['anonimizado_em', 'apto', 'codigo_reserva', 'criado_em', 'id', 'nome', 'telefone', 'tipo', 'ultima_operacao_id', 'versao'], 'linha inteira');
    reservaBase = await inserir({hospedeId: h.id, data: diaBase, extra: {tipo_cliente: 'hospede'}});
    assert.equal((await linha(reservaBase)).tipo_cliente, 'externo', 'o tipo informado é sobrescrito');
    assert.equal(doId(await lerF32('ger', diaBase), reservaBase).hospede.apto, '900', 'F32 lê o apto do cadastro');
    const rs = await inserir({hospedeId: await novo({tipo: 'roomservice'}), data: diaBase, posicao: 45});
    await c.query('begin');
    try {
        await c.query(F02_PROVISORIO);
        const r = await c.query(`update public.reservas set tipo_cliente = 'hospede' where id = $1`, [rs]);
        assert.equal(r.rowCount, 1, 'G06 não dispara quando só tipo_cliente está na lista de colunas');
    } finally { await c.query('rollback'); }
    antesMeta = await q(METADADOS); antesGrants = await q(CONCESSOES);
    antesChaves = await chavesPorPerfil(diaBase, reservaBase);
    antesDados = await retrato();
});

test('N02 rollback integral da migration e aplicação sobre a base com dados sem alterar nenhuma linha', {skip: SEM_MIGRATION}, async () => {
    const funcoes = () => q(`select p.proname, md5(p.prosrc) m from pg_proc p where p.proname in ('classificar_grade_reserva','ler_reservas','salvar_hospede') order by 1`);
    const antesF = await funcoes();
    await c.query('begin');
    try { await c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); } finally { await c.query('rollback'); }
    assert.deepEqual(await funcoes(), antesF);
    assert.equal((await um(`select count(*)::int n from information_schema.columns where table_schema='public' and column_name in ('apto_reserva','codigo_hospedagem','principal_id')`)).n, 0);
    for (const f of NOVAS) await aplicar(f);
    const semNovas = d => ({...d, hospedes: d.hospedes.map(({principal_id, ...r}) => r), reservas: d.reservas.map(({apto_reserva, codigo_hospedagem, ...r}) => r)});
    const depois = await retrato();
    assert.deepEqual(semNovas(depois), antesDados);
    assert.ok(depois.hospedes.every(h => h.principal_id === null) && depois.reservas.every(r => r.apto_reserva === null && r.codigo_hospedagem === null), 'sem backfill');
    assert.deepEqual(await q(METADADOS), antesMeta, 'DEFINER/INVOKER, search_path, dono, assinatura e ACL preservados');
    assert.deepEqual(await q(CONCESSOES), antesGrants);
    // reexecução recusada pela pré-condição
    await assert.rejects(c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')), /REL-02/);
});

test('REL-AC-01 contexto preservado por reserva (cenários A e B)', async () => {
    const d1 = await novoDia();
    const h = await novo({apto: '101', codigo_reserva: 'H1'});
    const r1 = await inserir({hospedeId: h, data: d1, extra: {apto_reserva: '101', codigo_hospedagem: 'H1'}});
    const d2 = await novoDia();
    const r2 = await inserir({hospedeId: h, data: d2, extra: {apto_reserva: '303', codigo_hospedagem: 'H2'}});
    const antes = [await linha(r1), await linha(r2)];
    await salvar('rec', h, {apto: '202', codigo_reserva: 'H9', tipo: 'externo'}, await vh(h));
    assert.deepEqual([await linha(r1), await linha(r2)], antes, 'nenhuma reserva foi tocada');
    assert.deepEqual([antes[0].apto_reserva, antes[0].codigo_hospedagem, antes[0].tipo_cliente], ['101', 'H1', 'hospede']);
    const d3 = await novoDia();
    const r3 = await inserir({hospedeId: h, data: d3});
    assert.deepEqual([(await linha(r3)).tipo_cliente, (await linha(r3)).apto_reserva], ['externo', null], 'nova usa a categoria atual e não copia o apto');
    for (const [d, r, apto, codigo] of [[d1, r1, '101', 'H1'], [d2, r2, '303', 'H2']]) {
        const e = doId(await lerF32('ger', d), r);
        assert.deepEqual([e.tipo_cliente, e.hospede.apto, e.hospede.codigo_reserva], ['hospede', apto, codigo]);
    }
    const ultima = await q(`select distinct acao from public.reservas_log where operacao_id = (select ultima_operacao_id from public.hospedes where id = $1)`, [h]);
    assert.deepEqual(ultima, [{acao: 'HOSPEDE'}]);
    for (const p of ['ost', 'fin', 'sem', 'ina']) await falha(p, CHAMADAS.f36(h, {apto: '1'}, await vh(h)), '42501');
});

test('REL-AC-11 contexto só em reserva real; vazio ou só espaços recusado (cenário D)', async () => {
    const d = await novoDia();
    const bloqueio = randomUUID(), vazia = randomUUID();
    await semear(op => [[`insert into public.reservas(id,data,horario,original_base,posicao,paxs,natureza,bloqueado,ultima_operacao_id) values ($1,$2,'20:00','20:00',0,0,'bloqueio_manual',true,$3)`, [bloqueio, d, op]],
        [`insert into public.reservas(id,data,horario,original_base,posicao,paxs,natureza,ultima_operacao_id) values ($1,$2,'20:00','20:00',1,0,'linha_sem_cliente',$3)`, [vazia, d, op]]]);
    const antes = await retrato();
    const tentar = (id, col, v) => assert.rejects(semear(op => [[`update public.reservas set ${col} = $2, ultima_operacao_id = $3 where id = $1`, [id, v, op]]], 'EDITAR'), {code: '23514'}, `${col}=${JSON.stringify(v)}`);
    for (const id of [bloqueio, vazia]) for (const col of ['apto_reserva', 'codigo_hospedagem']) await tentar(id, col, '10');
    assert.deepEqual(await retrato(), antes, 'nada gravado, sem log');
    const h = await novo();
    const r = await inserir({hospedeId: h, data: d, posicao: 5});
    for (const col of ['apto_reserva', 'codigo_hospedagem']) for (const v of ['', ' ', '   ', '\t', ' \n ']) await tentar(r, col, v);
    assert.deepEqual([(await linha(r)).apto_reserva, (await linha(r)).codigo_hospedagem], [null, null]);
});

test('REL-AC-12 F32 usa o contexto da reserva, sem recorrer ao cadastro; formato e perfis preservados (cenário C)', async () => {
    const d = await novoDia();
    const h = await novo({apto: '555', codigo_reserva: 'CAD', telefone: '999'});
    const r = await inserir({hospedeId: h, data: d});
    for (const p of ['ger', 'rec', 'ost', 'fin']) assert.equal(doId(await lerF32(p, d), r).hospede.apto, null, p);
    for (const p of ['ger', 'rec', 'fin']) assert.equal(doId(await lerF32(p, d), r).hospede.codigo_reserva, null, p);
    await semear(op => [[`update public.reservas set apto_reserva = '12', codigo_hospedagem = 'HR', ultima_operacao_id = $2 where id = $1`, [r, op]]], 'EDITAR');
    for (const p of ['ger', 'rec', 'ost', 'fin']) assert.equal(doId(await lerF32(p, d), r).hospede.apto, '12', p);
    for (const p of ['sem', 'ina']) await falha(p, CHAMADAS.f32(d), '42501');
    assert.deepEqual(await chavesPorPerfil(diaBase, reservaBase), antesChaves, 'mesmas chaves por perfil');
    const texto = JSON.stringify([await lerF32('ger', d), await lerF32('fin', d), await lerF32('ost', d)]);
    assert.doesNotMatch(texto, /principal_id|ultima_operacao_id|apto_reserva|codigo_hospedagem|visitas|classificacao/);
    const ost = doId(await lerF32('ost', d), r);
    assert.deepEqual(Object.keys(ost.hospede).sort(), ['apto', 'nome', 'tipo']);
    assert.doesNotMatch(JSON.stringify(ost), /999|HR|pagamento|deposito/);
});

test('REL-AC-13 F02: tipo informado prevalece; NULL ou omitido usa o cadastro; inválido recusado; RS006 e recaptura preservados', async () => {
    const d = await novoDia();
    const h = await novo({tipo: 'externo'});
    const t = async extra => { const r = await inserir({hospedeId: h, data: d, extra}); const l = await linha(r); return [r, l.tipo_cliente, l.fora_grade_roomservice]; };
    for (const tipo of ['hospede', 'externo', 'passante', 'cortesia']) assert.deepEqual((await t({tipo_cliente: tipo})).slice(1), [tipo, false], tipo);
    assert.deepEqual((await t({tipo_cliente: 'roomservice'})).slice(1), ['roomservice', true]);
    assert.deepEqual((await t({})).slice(1), ['externo', false], 'omitido');
    assert.deepEqual((await t({tipo_cliente: null})).slice(1), ['externo', false], 'NULL explícito equivale a omitido no gatilho BEFORE');
    assert.deepEqual((await t({fora_grade_roomservice: true, tipo_cliente: 'hospede'})).slice(1), ['hospede', false], 'a derivada continua do servidor');
    const antes = await retrato();
    for (const v of ['', 'vip', 'HOSPEDE']) await assert.rejects(t({tipo_cliente: v}), {code: '23514'}, JSON.stringify(v));
    assert.deepEqual(await retrato(), antes);
    const [r] = await t({tipo_cliente: 'hospede'});
    await assert.rejects(c.query(`update public.reservas set tipo_cliente = 'passante' where id = $1`, [r]), {code: 'RS006'});
    const h2 = await novo({tipo: 'cortesia'});
    await semear(op => [[`update public.reservas set hospede_id = $2, tipo_cliente = 'passante', ultima_operacao_id = $3 where id = $1`, [r, h2, op]]], 'EDITAR');
    assert.equal((await linha(r)).tipo_cliente, 'cortesia', 'troca de titular continua recapturando');
    const b = randomUUID();
    await semear(op => [[`insert into public.reservas(id,data,horario,original_base,posicao,paxs,natureza,bloqueado,tipo_cliente,ultima_operacao_id) values ($1,$2,'21:30','21:30',0,0,'bloqueio_manual',true,'hospede',$3)`, [b, d, op]]]);
    assert.equal((await linha(b)).tipo_cliente, null, 'linha sem cliente nunca recebe categoria');
    for (const p of ['ger', 'rec', 'ost', 'fin']) assert.equal((await como(p, `update public.reservas set tipo_cliente = 'hospede' where id = $1`, [r])).cod, '42501', p);
});

test('REL-AC-38 invariantes estruturais de principal_id (cenário E) e nenhum acesso novo', async () => {
    assert.equal((await um(`select count(*)::int n from public.hospedes where principal_id is not null`)).n, 0);
    const a = await novo(), b = await novo();
    const gravar = (id, v) => semear(op => [[`update public.hospedes set principal_id = $2, ultima_operacao_id = $3 where id = $1`, [id, v, op]]], 'HOSPEDE');
    const antes = await retrato();
    await assert.rejects(gravar(a, a), {code: '23514'});
    await assert.rejects(gravar(a, randomUUID()), {code: '23503'});
    const nid = randomUUID();
    await assert.rejects(semear(op => [[`insert into public.hospedes(id,nome,tipo,principal_id,ultima_operacao_id) values ($1,'S','hospede',$1,$2)`, [nid, op]]], 'HOSPEDE'), {code: '23514'});
    assert.deepEqual(await retrato(), antes);
    for (const d of [{principal_id: b}, {principal_id: null}, {nome: 'x', principal_id: null}]) await falha('ger', CHAMADAS.f36(a, d, 1), '22023');
    await falha('ger', CHAMADAS.f36(null, {nome: 'x', tipo: 'hospede', principal_id: null}), '22023');
    assert.deepEqual(await retrato(), antes);
    const fk = await um(`select confdeltype, confupdtype, convalidated from pg_constraint where conname = 'hospedes_principal_id_fkey'`);
    assert.deepEqual(fk, {confdeltype: 'r', confupdtype: 'a', convalidated: true}, 'sem cascata');
    // fixture (sem função de agrupamento nesta etapa): a referência protege contra exclusão do principal
    await gravar(a, b);
    await assert.rejects(c.query(`delete from public.hospedes where id = $1`, [b]), {code: '23503'});
    await gravar(a, null);
    for (const p of ['ger', 'rec', 'ost', 'fin']) for (const sql of [`select principal_id from public.hospedes`, `select apto_reserva, codigo_hospedagem from public.reservas`, `update public.hospedes set principal_id = null`])
        assert.equal((await como(p, sql)).cod, '42501', `${p}: ${sql}`);
    for (const papel of ['anon', 'authenticated', 'service_role']) for (const [t, col] of [['hospedes', 'principal_id'], ['reservas', 'apto_reserva'], ['reservas', 'codigo_hospedagem']])
        assert.equal((await um(`select has_column_privilege($1,$2,$3,'SELECT') or has_column_privilege($1,$2,$3,'UPDATE') or has_column_privilege($1,$2,$3,'INSERT') v`, [papel, `public.${t}`, col])).v, false, `${papel} ${t}.${col}`);
    assert.equal((await um(`select count(*)::int n from pg_proc p where pronamespace in ('public'::regnamespace, 'aud_interno'::regnamespace) and prosrc ~ 'principal_id'`)).n, 0, 'nenhuma função lê ou grava principal_id');
});

test('REL-AC-58 F36 devolve exatamente sete campos na criação e na edição; rejeições preservadas (cenários F e G)', async () => {
    const h = await ok('rec', CHAMADAS.f36(null, {nome: 'Sete Campos', tipo: 'hospede'}));
    assert.deepEqual(Object.keys(h).sort(), CAMPOS_F36);
    assert.deepEqual([h.apto, h.codigo_reserva, h.telefone, h.versao], [null, null, null, 1], 'nulos preservados');
    const e = await ok('ger', CHAMADAS.f36(h.id, {apto: '1', codigo_reserva: 'K', telefone: '5'}, 1));
    assert.deepEqual(Object.keys(e).sort(), CAMPOS_F36);
    const p = await persistido(h.id);
    for (const k of CAMPOS_F36) assert.equal(String(e[k]), String(p[k]), k);
    assert.equal(p.anonimizado_em, null);
    const log = await um(`select dados_depois from public.reservas_log where operacao_id = $1 and entidade = 'hospedes'`, [p.ultima_operacao_id]);
    assert.ok('ultima_operacao_id' in log.dados_depois && 'principal_id' in log.dados_depois, 'a auditoria continua com a linha inteira');
    const antes = await retrato();
    for (const d of [{principal_id: null}, {ultima_operacao_id: randomUUID()}, {anonimizado_em: null}, {criado_em: null}, {versao: '1'}, {id: h.id}]) await falha('rec', CHAMADAS.f36(h.id, d, 2), '22023');
    for (const q_ of ['ost', 'fin', 'sem', 'ina']) await falha(q_, CHAMADAS.f36(h.id, {nome: 'x'}, 2), '42501');
    assert.equal((await como(null, ...CHAMADAS.f36(h.id, {nome: 'x'}, 2), {papel: 'anon'})).cod, '42501');
    await falha('rec', CHAMADAS.f36(h.id, {nome: 'x'}, 1), 'RS001');
    assert.deepEqual(await retrato(), antes);
    await semear(op => [[`update public.hospedes set anonimizado_em = now(), ultima_operacao_id = $2 where id = $1`, [h.id, op]]], 'HOSPEDE');
    for (const quem of ['rec', 'ger']) await falha(quem, CHAMADAS.f36(h.id, {nome: 'x'}, 3), 'RS006');
    // RS016 preservada (D7)
    const g = await novo();
    await inserir({hospedeId: g, data: await novoDia()});
    await falha('rec', CHAMADAS.f36(g, {tipo: 'roomservice'}, 1), 'RS016');
});

test('G06 (cenário H): categoria isolada não contorna grade nem capacidade', async () => {
    const d = await novoDia();
    const rs = await inserir({hospedeId: await novo({tipo: 'roomservice'}), data: d, posicao: 45});
    const antes = await linha(rs);
    // caminho real de hoje: o F02 recusa a alteração isolada (controle positivo, já válido antes)
    await assert.rejects(c.query(`update public.reservas set tipo_cliente = 'hospede' where id = $1`, [rs]), {code: 'RS006'});
    // segunda barreira, exigida pela REL-02: se a categoria passar a ser alterável, o G06 reavalia a ocupação
    await c.query('begin');
    try {
        await c.query(F02_PROVISORIO);
        await assert.rejects(c.query(`update public.reservas set tipo_cliente = 'hospede' where id = $1`, [rs]), {code: 'RS002'});
    } finally { await c.query('rollback'); }
    assert.deepEqual(await linha(rs), antes);
    const def = (await um(`select pg_get_triggerdef(oid) d from pg_trigger where tgname = 'trg_g06_verificar_linhas'`)).d;
    assert.match(def, /BEFORE INSERT OR UPDATE OF data, original_base, posicao, cancelado_em, natureza, bloqueado, somente_hospedes, hospede_id, fora_grade_roomservice, tipo_cliente ON public\.reservas FOR EACH ROW EXECUTE FUNCTION (public\.)?verificar_linhas_grade\(\)/);
    // demais regras de grade continuam: posição além das linhas é recusada para quem ocupa a grade
    await assert.rejects(inserir({hospedeId: await novo(), data: d, posicao: 45}), {code: 'RS002'});
    // cancelada com categoria alterada não reocupa
    const h = await novo();
    const r = await inserir({hospedeId: h, data: d, posicao: 2});
    await cancelar(r);
    await c.query('begin');
    try { await c.query(F02_PROVISORIO); assert.equal((await c.query(`update public.reservas set tipo_cliente = 'externo' where id = $1`, [r])).rowCount, 1); } finally { await c.query('rollback'); }
});

// segunda conexão segura a operação sem confirmar; a primeira espera; ao encerrar a segunda, a primeira reavalia
async function disputa(segurar, concorrente, fim = 'commit') {
    await c2.query('begin');
    await segurar();
    const pendente = concorrente().then(valor => ({valor}), falhou => ({falhou}));
    let esperou = false;
    for (let i = 0; i < 200 && !esperou; i++) {
        esperou = (await um(`select count(*)::int n from pg_stat_activity where pid = $1 and wait_event_type = 'Lock'`, [c.pid], obs)).n > 0;
        if (!esperou) await new Promise(r => setTimeout(r, 25));
    }
    await c2.query(fim);
    const r = await pendente;
    if (r.falhou) throw r.falhou;
    assert.equal(esperou, true, 'a primeira conexão deveria ter esperado a trava');
    return r.valor;
}
const editarEmC2 = (id, dados, v) => async () => {
    await c2.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
    await c2.query('set local role authenticated');
    await c2.query(...CHAMADAS.f36(id, dados, v));
};

test('CONC (cenário I): duas edições da mesma versão; confirmação e rollback; sem sobrescrita', async () => {
    const h = await novo({apto: '1'});
    const r = await disputa(editarEmC2(h, {apto: '2'}, 1), () => chamar('rec', CHAMADAS.f36(h, {apto: '3'}, 1)));
    assert.equal(r.cod, 'RS001');
    assert.deepEqual([(await persistido(h)).apto, await vh(h)], ['2', 2]);
    const logs = await nLog();
    const r2 = await disputa(editarEmC2(h, {apto: '9'}, 2), () => chamar('rec', CHAMADAS.f36(h, {telefone: '7'}, 2)), 'rollback');
    assert.equal(r2.erro, null);
    const p = await persistido(h);
    assert.deepEqual([p.apto, p.telefone], ['2', '7']);
    assert.equal(Number(p.versao), 3);
    assert.equal(await nLog(), logs + 2, 'só a operação confirmada deixou log');
});

test('CONC (cenário I): reserva nova com contexto durante a troca de categoria do cadastro mantém o que foi informado', async () => {
    const d = await novoDia();
    const h = await novo({apto: '1'});
    const id = randomUUID();
    await disputa(editarEmC2(h, {tipo: 'externo', apto: '2'}, 1), () => semear(op => [[`insert into public.reservas(id,hospede_id,data,horario,original_base,posicao,paxs,natureza,tipo_cliente,apto_reserva,ultima_operacao_id)
        values ($1,$2,$3,'20:00','20:00',0,2,'reserva','hospede','1',$4)`, [id, h, d, op]]]));
    const l = await linha(id);
    assert.deepEqual([l.tipo_cliente, l.apto_reserva], ['hospede', '1']);
    assert.deepEqual([(await persistido(h)).tipo, (await persistido(h)).apto], ['externo', '2']);
});

test('AUD colunas novas entram no log; sem registro ou com falha na auditoria nada persiste; G10 cobre o contexto de data passada', async () => {
    const d = await novoDia();
    const h = await novo();
    const r = await inserir({hospedeId: h, data: d, extra: {apto_reserva: '7', codigo_hospedagem: 'C7'}});
    await semear(op => [[`update public.reservas set apto_reserva = '8', ultima_operacao_id = $2 where id = $1`, [r, op]]], 'EDITAR');
    const e = await um(`select l.dados_antes, l.dados_depois, l.estado_hash from public.reservas_log l join public.reservas x on x.ultima_operacao_id = l.operacao_id where x.id = $1 and l.entidade = 'reservas'`, [r]);
    assert.deepEqual([e.dados_antes.apto_reserva, e.dados_depois.apto_reserva, e.dados_depois.codigo_hospedagem], ['7', '8', 'C7']);
    assert.ok(e.estado_hash);
    const outro = await novo();
    const antes = await retrato();
    await assert.rejects(c.query(`update public.reservas set apto_reserva = '9', ultima_operacao_id = $2 where id = $1`, [r, randomUUID()]), {code: 'RS011'});
    await assert.rejects(c.query(`update public.hospedes set principal_id = $2, ultima_operacao_id = $3 where id = $1`, [h, outro, randomUUID()]), {code: 'RS011'});
    const antes2 = await retrato();
    await c.query(`create function public.zz_teste_falha() returns trigger language plpgsql as $$ begin raise exception 'falha induzida' using errcode = 'ZZ999'; end $$`);
    await c.query(`create trigger zz_teste_falha before insert on public.reservas_log for each row execute function public.zz_teste_falha()`);
    try {
        await falha('rec', CHAMADAS.f36(h, {apto: '3'}, await vh(h)), 'ZZ999');
        await assert.rejects(inserir({hospedeId: h, data: d, extra: {apto_reserva: '4'}}), {code: 'ZZ999'});
    } finally { await c.query(`drop trigger zz_teste_falha on public.reservas_log; drop function public.zz_teste_falha()`); }
    assert.deepEqual(await retrato(), antes2);
    assert.deepEqual(antes2.reservas, antes.reservas);
    const passada = await inserir({hospedeId: h, data: ONTEM, posicao: 0});
    const retratoPassada = await linha(passada);
    await assert.rejects(semear(op => [[`update public.reservas set apto_reserva = '1', ultima_operacao_id = $2 where id = $1`, [passada, op]]], 'EDITAR'), {code: 'RS005'});
    assert.deepEqual(await linha(passada), retratoPassada);
    await semear(op => [[`update public.reservas set apto_reserva = '1', ultima_operacao_id = $2 where id = $1`, [passada, op]]], 'CORRECAO', 'ajuste sintético');
    assert.equal((await linha(passada)).apto_reserva, '1');
    await assert.rejects(c.query(`update public.reservas_log set acao = 'CRIAR'`), {code: 'RS006'});
});

test('E2 evolução: cada item declarado em docs/REL-02-evolucao-e2.json existe; matriz histórica intacta', async () => {
    const E = JSON.parse(ler('docs/REL-02-evolucao-e2.json'));
    assert.equal(sha(ler('docs/S2.5-matriz-e2.json')), E.baseSha256Matriz);
    for (const i of E.itens) assert.equal((await um(i.consulta)).v, true, i.id);
});
