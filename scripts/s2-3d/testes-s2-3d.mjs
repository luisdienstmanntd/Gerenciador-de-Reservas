// S2.3d — testes de banco das estruturas T04–T08, T10, T12 e T13 (auditoria, configurações, notificações, heartbeat, rotinas, sinais, idempotência).
// Reutiliza o harness F4.0 sem modificá-lo: PostgreSQL 17 descartável (rede interna, sem portas, dados sintéticos).
// Escopo: ESTRUTURA. NÃO comprova F19/F31/G08 (E-07), G01, G13, F11/F38/F39, política de leitura (perfil_atual), Realtime/P01, nem segurança
// definitiva (X-01..X-11 abertas; stubs não representam o Auth hospedado). Uso: npm run test:s2-3d
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_26 = JSON.parse(readFileSync(new URL('docs/S2.3c-manifesto-cadeia.json', RAIZ), 'utf8'));
const MIGRADAS = MANIFESTO_26.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261215140\d00_s2_3d_.*\.sql$/.test(f)).sort();
const API = ['anon', 'authenticated', 'service_role'];
const PRIVS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];
const NOVAS_TABELAS = ['execucoes_rotina', 'sinais_realtime', 'chaves_idempotencia'];
let banco, c, snapAntes, defaultAclAntes;

async function aplicar(f, c_ = c) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return c_.query(sql);
    await c_.query('begin'); try { await c_.query(sql); await c_.query('commit'); } catch (e) { await c_.query('rollback'); throw e; }
}
const q = async (sql, params = [], c_ = c) => (await c_.query(sql, params)).rows;
async function tentar(sql, prep = null, papel = null) {   // executa e SEMPRE desfaz; devolve o erro (ou null)
    await c.query('begin'); let erro = null;
    try { if (prep) await c.query(prep); if (papel) await c.query(`set local role ${papel}`); await c.query(sql); } catch (e) { erro = e; }
    await c.query('rollback'); return erro;
}
async function retrato() {
    const r = {};
    r.colunas = await q(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' order by 1,2`);
    r.constraints = await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`);
    r.indices = await q(`select tablename, indexname, indexdef from pg_indexes where schemaname='public' order by 1,2`);
    r.politicas = await q(`select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`);
    r.rls = await q(`select relname, relkind, relrowsecurity, relforcerowsecurity, relreplident, relacl::text from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v','S') order by 1`);
    r.gatilhos = await q(`select tgrelid::regclass::text t, tgname, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) order by 1,2`);
    r.funcoes = await q(`select proname, pg_get_function_identity_arguments(oid) a, md5(prosrc) m from pg_proc where pronamespace='public'::regnamespace order by 1,2`);
    r.vistas = await q(`select viewname, md5(definition) m from pg_views where schemaname='public' order by 1`);
    r.publicacao = await q(`select pubname, tablename from pg_publication_tables order by 1,2`);
    return r;
}
const OP = '44444444-4444-4444-4444-000000000001';
const log = (o = {}) => { const v = {acao: 'CRIAR', usuario: 'sintetico', operacao_id: OP, entidade: 'reservas', ...o}; const k = Object.keys(v);
    return `insert into public.reservas_log(${k.join(',')}) values (${k.map(x => v[x] === null ? 'null' : `'${String(v[x]).replace(/'/g, "''")}'`).join(',')})`; };
const ntf = (o = {}) => { const v = {texto: 'sintetico', ...o}; const k = Object.keys(v);
    return `insert into public.notificacoes(${k.join(',')}) values (${k.map(x => v[x] === null ? 'null' : `'${v[x]}'`).join(',')})`; };
const R1 = '55555555-5555-5555-5555-000000000001', U1 = '22222222-2222-2222-2222-000000000001';
const rej = async (sql, restr, prep = null) => { const e = await tentar(sql, prep); assert.equal(e?.code, '23514', sql.slice(0, 120)); if (restr) assert.equal(e.constraint, restr, sql.slice(0, 120)); };

before(async () => {
    banco = await H.iniciarBanco();
    assert.deepEqual(H.inspecionarIsolamento(banco), {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-3d', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of MIGRADAS) await aplicar(f);
    defaultAclAntes = await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`);
    snapAntes = await retrato();
});
after(async () => {
    try { await c?.end(); } catch {}
    const l = H.encerrarBanco(banco);
    assert.equal(l.comprovada, true, 'limpeza não comprovada'); assert.equal(l.restantes, 0);
});

test('00 integridade: 26 migrations integradas byte a byte, manifestos e congelados; migrations novas não destrutivas', () => {
    assert.equal(MIGRADAS.length, 26);
    for (const m of MANIFESTO_26.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(sha(MANIFESTO_26.migrations.map(m => `${m.sha256}  ${m.arquivo}`).join('\n')), '8423a990aa165049cb35b9996920c4f0c8714d536a49bf52851b3cede9a883ae');
    const m25 = JSON.parse(readFileSync(new URL('docs/S2.3b-manifesto-cadeia.json', RAIZ), 'utf8'));
    assert.equal(m25.hashConjuntoCadeia25, '8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3');
    const m24 = JSON.parse(readFileSync(new URL('docs/S2.3a-manifesto-cadeia.json', RAIZ), 'utf8'));
    assert.equal(m24.hashConjuntoCadeia24, '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72');
    assert.deepEqual(MANIFESTO_26.migrations.slice(0, 25).map(m => m.sha256), m25.migrations.map(m => m.sha256));
    const S22 = JSON.parse(readFileSync(new URL('docs/S2.2-manifesto-migrations.json', RAIZ), 'utf8'));
    assert.equal(sha(S22.migrations.map(m => `${sha(readFileSync(new URL(m.arquivo, DIR)))}  ${m.arquivo}`).join('\n')), '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS, ['20261215140000_s2_3d_t04_t08_tabelas_existentes.sql', '20261215140100_s2_3d_t10_t12_t13_tabelas_novas.sql']);
    assert.ok(NOVAS[0] > MIGRADAS.at(-1));
    for (const f of NOVAS) {
        const sql = readFileSync(new URL(f, DIR), 'utf8').replace(/--.*$/gm, '');
        assert.doesNotMatch(sql, /\bdrop\s+(index|table|column|trigger|function)\b|\bcascade\b|\bdelete\s+from\b|\bupdate\s+\S+\s+set\b|\btruncate\b|\bnot valid\b|\bcreate (or replace )?(trigger|constraint trigger)\b/i);
        assert.doesNotMatch(sql, /registrar_auditoria|validar_correcao_retroativa|proteger_log|perfil_atual|emitir_sinal|supabase_realtime/i, 'nada dependente de E-07/P01');
    }
    const t = readFileSync(new URL(NOVAS[0], DIR), 'utf8').replace(/--.*$/gm, '');
    assert.equal((t.match(/drop constraint/gi) ?? []).length, 1, 'única substituição de constraint: reservas_log_acao_check (domínio ampliado)');
    assert.equal((t.match(/drop policy/gi) ?? []).length, 3, 'só as 3 políticas de heartbeat');
});

test('01 fail-before: antes das migrations as estruturas novas NÃO existem e o heartbeat está aberto', async () => {
    assert.equal((await q(`select count(*)::int n from information_schema.columns where table_schema='public' and column_name in ('operacao_id','tipo_evento','limite_tecnico_linhas_extras','posse_ate')`))[0].n, 0);
    for (const t of NOVAS_TABELAS) assert.equal((await q(`select to_regclass('public.${t}') r`))[0].r, null);
    assert.equal((await q(`select count(*)::int n from pg_policies where tablename='heartbeat'`))[0].n, 3);
    assert.equal((await q(`select has_table_privilege('anon','public.heartbeat','INSERT') v`))[0].v, true);
    assert.equal((await q(`select to_regprocedure('public.linhas_extras_validas(jsonb)') r`))[0].r, null);
    assert.equal(await tentar(`update public.config_sistema set capacidade = 0, mesas = 0`), null, 'sem as CHECKs de T06 valores inválidos eram aceitos');
});

test('02 pré-condições: estado inesperado faz cada migration FALHAR e nada é alterado', async () => {
    const executar = async (f, prep) => {
        await c.query('begin'); let erro = null;
        try { if (prep) await c.query(prep); await c.query(readFileSync(new URL(f, DIR), 'utf8')); } catch (e) { erro = e; }
        await c.query('rollback'); return erro;
    };
    const [m1, m2] = NOVAS;
    let e = await executar(m1, `insert into public.reservas_log(acao,usuario) values ('CRIAR','x')`); assert.match(e?.message ?? '', /S2\.3d T04.*vazia.*1 registro/);
    e = await executar(m1, `insert into public.config_dia(data) values ('2027-01-10')`); assert.match(e?.message ?? '', /S2\.3d T05.*vazia/);
    e = await executar(m1, ntf()); assert.match(e?.message ?? '', /S2\.3d T07.*vazia/);
    e = await executar(m1, `insert into public.config_sistema(id,capacidade,mesas) values (1,1,1) on conflict (id) do update set capacidade=0`); assert.match(e?.message ?? '', /T06.*linha única/);
    e = await executar(m1, `delete from public.config_sistema`); assert.match(e?.message ?? '', /T06.*linha única/);
    for (const col of ['reservas_log add column motivo text', 'config_dia add column versao bigint', 'config_sistema add column versao bigint', 'notificacoes add column tipo_evento text']) {
        e = await executar(m1, `alter table public.${col}`); assert.match(e?.message ?? '', /coluna da S2\.3d já existe/, col);
    }
    e = await executar(m1, `alter table public.notificacoes add constraint notificacoes_resolucao_check check (true)`); assert.match(e?.message ?? '', /restrição da S2\.3d já existe/);
    e = await executar(m1, `create index notificacoes_i06_pendentes on public.notificacoes (criado_em)`); assert.match(e?.message ?? '', /função ou índice da S2\.3d já existe/);
    e = await executar(m1, `drop index public.notificacoes_reserva_unica`); assert.match(e?.message ?? '', /legadas de notificacoes ausentes/);
    e = await executar(m1, `drop table public.heartbeat`); assert.match(e?.message ?? '', /tabela legada ausente/);
    e = await executar(m2, `create table public.sinais_realtime(chave text)`); assert.match(e?.message ?? '', /T10\/T12\/T13: tabela já existe/);
    assert.equal(await executar(m1, null), null, 'estado original válido: aceita (desfeita em seguida)');
    assert.deepEqual(await retrato(), snapAntes, 'nenhuma alteração persistida');
});

test('03 rollback INDIVIDUAL de cada migration (protocolo do runner) e aplicação sequencial confirmada', async () => {
    const objetos = async () => (await q(`select relname from pg_class where relnamespace='public'::regnamespace and relkind in ('r','S') order by 1`)).map(r => r.relname);
    const LEG = `select id, capacidade, mesas, bloqueio_automatico, bloqueios_semanais from public.config_sistema`; const cfg = await q(LEG); const tabs = await objetos();
    for (const f of NOVAS) {
        const antes = await retrato();
        await c.query('begin'); let erro = null;
        try { await c.query(readFileSync(new URL(f, DIR), 'utf8')); await c.query('select 1/0'); } catch (e) { erro = e; }
        await c.query('rollback');
        assert.equal(erro?.code, '22012', f);
        assert.deepEqual(await retrato(), antes, `${f}: catálogo, ACL, políticas, índices e funções idênticos`);
        assert.deepEqual(await objetos(), tabs); assert.deepEqual(await q(LEG), cfg);
        assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
        for (const m of MANIFESTO_26.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256);
        await aplicar(f);
    }
    assert.equal((await q(`select count(*)::int n from pg_constraint where conname in ('reservas_log_origem_check','notificacoes_resolucao_check')`))[0].n, 2);
    for (const t of NOVAS_TABELAS) assert.notEqual((await q(`select to_regclass('public.${t}') r`))[0].r, null);
});

test('04 T04 reservas_log: colunas, domínios, A07 (motivo da CORREÇÃO) e padrões; sem F31/G08/FK', async () => {
    const cols = Object.fromEntries((await q(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='reservas_log'`)).map(r => [r.column_name, r]));
    for (const [n, tipo, nulo] of [['perfil', 'text', 'YES'], ['origem', 'text', 'NO'], ['execucao_id', 'uuid', 'YES'], ['transacao', 'bigint', 'NO'], ['operacao_id', 'uuid', 'NO'], ['entidade', 'text', 'NO'], ['entidade_id', 'text', 'YES'], ['estado_hash', 'text', 'YES'], ['motivo', 'text', 'YES']])
        assert.deepEqual([cols[n].data_type, cols[n].is_nullable], [tipo, nulo], n);
    assert.equal(cols.origem.column_default, "'usuario'::text"); assert.equal(cols.transacao.column_default, 'txid_current()'); assert.equal(cols.operacao_id.column_default, null);
    for (const a of ['CRIAR', 'EDITAR', 'MOVER', 'EXCLUIR', 'DESBLOQUEAR', 'CANCELAR', 'RESTAURAR', 'RECRIAR', 'OBSERVAR', 'NOSHOW', 'CONFIG', 'LOGIN', 'LOGOUT', 'STATUS_RECEPCAO', 'ATENDIMENTO', 'MESA', 'HOSPEDE', 'NOTIFICACAO'])
        assert.equal(await tentar(log({acao: a})), null, a);                                      // lista legada preservada + ampliada
    assert.equal(await tentar(log({acao: 'CORRECAO', motivo: 'ajuste legítimo'})), null);
    await rej(log({acao: 'INVENTADA'}), 'reservas_log_acao_check');
    for (const m of [null, '', '   ', '\t\n']) await rej(log({acao: 'CORRECAO', motivo: m}), 'reservas_log_motivo_correcao_check');
    assert.equal(await tentar(log({acao: 'EDITAR', motivo: null})), null, 'motivo só é obrigatório em CORRECAO');
    await rej(log({acao: 'EDITAR', motivo: 'x'.repeat(1001)}), 'reservas_log_motivo_tamanho_check');
    assert.equal(await tentar(log({motivo: 'x'.repeat(1000)})), null);
    await rej(log({origem: 'outra'}), 'reservas_log_origem_check');
    for (const o of ['usuario', 'rotina', 'sistema', 'sessao_cliente']) assert.equal(await tentar(log({origem: o})), null, o);
    await rej(log({entidade: 'outra'}), 'reservas_log_entidade_check');
    for (const e of ['reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'mesas', 'notificacoes', 'operacao']) assert.equal(await tentar(log({entidade: e})), null, e);
    assert.equal((await tentar(`insert into public.reservas_log(acao,usuario,entidade) values ('CRIAR','x','reservas')`))?.code, '23502', 'operacao_id obrigatório');
    assert.equal((await tentar(`insert into public.reservas_log(acao,usuario,operacao_id) values ('CRIAR','x','${OP}')`))?.code, '23502', 'entidade obrigatória');
    await c.query('begin'); await c.query(log({reserva_id: R1})); const l = (await q(`select origem, usuario_id, transacao = txid_current() t, criado_em <= now() ok from public.reservas_log`))[0]; await c.query('rollback');
    assert.deepEqual([l.origem, l.usuario_id, l.t, l.ok], ['usuario', null, true, true]);            // auth.uid() nulo sem contexto; transação ligada; horário do servidor (gatilho legado)
    assert.equal((await q(`select count(*)::int n from pg_constraint where conrelid='public.reservas_log'::regclass and contype='f'`))[0].n, 0, 'sem FK (o log sobrevive à reserva)');
    const depois = await retrato();
    assert.deepEqual(depois.gatilhos.filter(g => g.t === 'reservas_log').map(g => g.tgname), ['trg_reservas_log_criado_em']);
    assert.equal(depois.funcoes.filter(f => /auditoria|proteger_log|correcao_retroativa/.test(f.proname)).length, 0, 'sem F31/F17/F19');
});

test('05 T05/T06: linhas_extras_validas, versão, vínculo, limite técnico e CHECKs; semente legada preservada', async () => {
    const v = async j => (await q(`select public.linhas_extras_validas($1::jsonb) r`, [j]))[0].r;
    for (const ok of ['{}', '{"20:00": 0}', '{"20:30": 2, "23:00": 50}', '{"00:00": 1, "19:59": 3}']) assert.equal(await v(ok), true, ok);
    for (const ruim of ['[]', '"x"', 'null', '{"2000": 1}', '{"25:00": 1}', '{"20:60": 1}', '{"20:00": -1}', '{"20:00": 51}', '{"20:00": 1.5}', '{"20:00": "2"}', '{"20:00": true}', '{"20:00": null}', '{"8:00": 1}', '{"20:00": 1e2}']) assert.equal(await v(ruim), false, ruim);
    assert.equal((await q(`select public.linhas_extras_validas(null) r`))[0].r, false);
    const p = (await q(`select provolatile, prosecdef, proconfig from pg_proc where proname='linhas_extras_validas'`))[0];
    assert.deepEqual([p.provolatile, p.prosecdef, p.proconfig], ['i', false, ['search_path=""']]);
    assert.equal(await tentar(`insert into public.config_dia(data) values ('2027-01-10')`), null);
    await c.query('begin'); await c.query(`insert into public.config_dia(data) values ('2027-01-10')`);
    const d = (await q(`select linhas_extras, bloqueios_semanais_aplicados b, versao::int v, ultima_operacao_id u, atualizado_em is not null a from public.config_dia`))[0]; await c.query('rollback');
    assert.deepEqual([d.linhas_extras, d.b, d.v, d.u, d.a], [{}, false, 1, null, true]);
    await rej(`insert into public.config_dia(data, linhas_extras) values ('2027-01-10','{"20:00": 51}')`, 'config_dia_linhas_extras_check');
    await rej(`insert into public.config_dia(data, linhas_extras) values ('2027-01-10','[1]')`, 'config_dia_linhas_extras_check');
    assert.equal(await tentar(`insert into public.config_dia(data, linhas_extras) values ('2027-01-10','{"20:00": 4}')`), null);
    assert.equal((await q(`select relreplident r from pg_class where relname='config_dia'`))[0].r, 'f', 'REPLICA IDENTITY FULL preservada');
    // T06
    const cs = (await q(`select id, capacidade, mesas, bloqueio_automatico, limite_tecnico_linhas_extras l, versao::int v, ultima_operacao_id u from public.config_sistema`))[0];
    assert.deepEqual([cs.id, cs.capacidade, cs.mesas, cs.bloqueio_automatico, cs.l, cs.v, cs.u], [1, 30, 18, true, 12, 1, null], 'linha legada preservada com os novos padrões');
    assert.equal((await q(`select bloqueios_semanais ? '4' k from public.config_sistema`))[0].k, true);
    await rej(`update public.config_sistema set capacidade = 0`, 'config_sistema_capacidade_check');
    await rej(`update public.config_sistema set mesas = 0`, 'config_sistema_mesas_check');
    await rej(`update public.config_sistema set limite_tecnico_linhas_extras = 0`, 'config_sistema_limite_tecnico_check');
    await rej(`update public.config_sistema set limite_tecnico_linhas_extras = 51`, 'config_sistema_limite_tecnico_check');
    for (const n of [1, 12, 50]) assert.equal(await tentar(`update public.config_sistema set limite_tecnico_linhas_extras = ${n}`), null);
    assert.equal((await tentar(`insert into public.config_sistema(id) values (2)`))?.code, '23514', 'id = 1 (legado)');
});

test('06 T07 notificacoes: tipo_evento, resolução, I04/I05/I06; legado (evento_reserva_id, índice e gatilho) e lido_por text[] preservados', async () => {
    await c.query('begin'); await c.query(ntf());
    const n = (await q(`select tipo_evento, resolvido_em, resolvido_por_id, resolvido_por, ultima_operacao_id, pg_typeof(lido_por)::text t from public.notificacoes`))[0]; await c.query('rollback');
    assert.deepEqual(n, {tipo_evento: 'nova_reserva', resolvido_em: null, resolvido_por_id: null, resolvido_por: null, ultima_operacao_id: null, t: 'text[]'});
    await rej(ntf({tipo_evento: 'outro'}), 'notificacoes_tipo_evento_check');
    for (const t of ['nova_reserva', 'no_show', 'chegada_sem_cronometro']) assert.equal(await tentar(ntf({tipo_evento: t, reserva_id: R1})), null, t);
    await rej(ntf({resolvido_em: '2027-01-11T01:00:00Z'}), 'notificacoes_resolucao_check');
    await rej(ntf({resolvido_por_id: U1}), 'notificacoes_resolucao_check');
    assert.equal(await tentar(ntf({resolvido_em: '2027-01-11T01:00:00Z', resolvido_por_id: U1, resolvido_por: 'sintetico'})), null);
    // I04: (reserva_id, tipo_evento) único quando reserva_id não é nulo; a criação é preservada quando há no-show
    const dup = async (a, b, semLegado = false) => { await c.query('begin'); if (semLegado) await c.query('drop index public.notificacoes_reserva_unica'); await c.query(ntf(a)); await c.query('savepoint s'); const e = await c.query(ntf(b)).catch(x => x); await c.query('rollback'); return e; };
    let e = await dup({reserva_id: R1, tipo_evento: 'no_show'}, {reserva_id: R1, tipo_evento: 'no_show'});
    assert.equal(e.code, '23505'); assert.equal(e.constraint, 'notificacoes_reserva_unica', 'com os dois índices, o legado (criado antes) dispara primeiro');
    e = await dup({reserva_id: R1, tipo_evento: 'no_show'}, {reserva_id: R1, tipo_evento: 'no_show'}, true);   // I04 isolado: legado removido só nesta transação desfeita
    assert.equal(e.code, '23505'); assert.equal(e.constraint, 'notificacoes_i04_reserva_tipo');
    assert.ok(!((await dup({reserva_id: R1, tipo_evento: 'nova_reserva'}, {reserva_id: R1, tipo_evento: 'no_show'}, true)) instanceof Error), 'I04 sozinho: tipos distintos coexistem (a notificação de criação é preservada)');
    // INCOMPATIBILIDADE TEMPORÁRIA (S2-D25): enquanto o índice legado por evento_reserva_id existir, o gatilho legado dá à no_show a mesma chave da criação e
    // a segunda notificação da mesma reserva é rejeitada pelo LEGADO; a coexistência só se completa com a remoção condicionada (fatia autorizada, com F18/F06 substitutos).
    e = await dup({reserva_id: R1, tipo_evento: 'nova_reserva'}, {reserva_id: R1, tipo_evento: 'no_show'});
    assert.equal(e.code, '23505'); assert.equal(e.constraint, 'notificacoes_reserva_unica');
    assert.ok(!((await dup({tipo_evento: 'no_show'}, {tipo_evento: 'no_show'})) instanceof Error), 'sem reserva_id não há unicidade');
    // coexistência com o legado: o gatilho legado continua preenchendo evento_reserva_id e o índice legado continua único
    await c.query('begin'); await c.query(ntf({reserva_id: R1})); const ev = (await q(`select evento_reserva_id e from public.notificacoes`))[0].e; await c.query('rollback');
    assert.equal(ev, R1);
    const idx = Object.fromEntries((await q(`select indexname, indexdef d from pg_indexes where tablename='notificacoes'`)).map(r => [r.indexname, r.d]));
    assert.equal(idx.notificacoes_i04_reserva_tipo, 'CREATE UNIQUE INDEX notificacoes_i04_reserva_tipo ON public.notificacoes USING btree (reserva_id, tipo_evento) WHERE (reserva_id IS NOT NULL)');
    assert.equal(idx.notificacoes_i06_pendentes, 'CREATE INDEX notificacoes_i06_pendentes ON public.notificacoes USING btree (tipo_evento, criado_em DESC) WHERE (resolvido_em IS NULL)');
    assert.equal(idx.idx_notificacoes_reserva, 'CREATE INDEX idx_notificacoes_reserva ON public.notificacoes USING btree (reserva_id)', 'I05 já satisfeito pelo índice legado');
    assert.ok(idx.notificacoes_reserva_unica);
    assert.equal((await q(`select count(*)::int n from pg_trigger where tgname='trg_identificar_evento_notificacao'`))[0].n, 1);
    assert.equal((await q(`select count(*)::int n from pg_proc where proname in ('marcar_notificacao_lida','notificar_nova_reserva','identificar_evento_notificacao')`))[0].n, 3);
});

test('07 T08 heartbeat: sem política e sem privilégio para anon/authenticated/PUBLIC (tabela e sequência); RLS ligada', async () => {
    assert.equal((await q(`select relrowsecurity r from pg_class where relname='heartbeat'`))[0].r, true);
    assert.equal((await q(`select count(*)::int n from pg_policies where tablename='heartbeat'`))[0].n, 0);
    for (const papel of ['anon', 'authenticated', 'public']) {
        for (const priv of PRIVS) assert.equal((await q(`select has_table_privilege('${papel}','public.heartbeat','${priv}') v`))[0].v, false, `${papel} ${priv}`);
        for (const priv of ['USAGE', 'SELECT', 'UPDATE']) assert.equal((await q(`select has_sequence_privilege('${papel}','public.heartbeat_id_seq','${priv}') v`))[0].v, false, `${papel} seq ${priv}`);
        assert.equal((await q(`select has_column_privilege('${papel}','public.heartbeat','checado_em','SELECT') v`))[0].v, false);
    }
    for (const papel of ['anon', 'authenticated']) {
        for (const sql of [`select * from public.heartbeat`, `insert into public.heartbeat default values`, `delete from public.heartbeat`, `update public.heartbeat set checado_em = now()`, `truncate public.heartbeat`])
            assert.equal((await tentar(sql, null, papel))?.code, '42501', `${papel}: ${sql}`);
    }
    assert.equal(await tentar(`insert into public.heartbeat default values`), null, 'proprietário continua podendo (workflow legado não reativado)');
    assert.equal((await q(`select count(*)::int n from public.heartbeat`))[0].n, 0);
});

test('08 T10/T12/T13: estrutura, restrições, índices e tabelas FECHADAS (privilégios efetivos e tentativas reais)', async () => {
    const cols = async t => Object.fromEntries((await q(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name=$1`, [t])).map(r => [r.column_name, r]));
    const t10 = await cols('execucoes_rotina');
    for (const [n, tipo, nulo] of [['id', 'uuid', 'NO'], ['rotina', 'text', 'NO'], ['referencia', 'date', 'NO'], ['tentativa', 'integer', 'NO'], ['status', 'text', 'NO'], ['token', 'uuid', 'NO'], ['anterior_id', 'uuid', 'YES'], ['iniciado_em', 'timestamp with time zone', 'NO'], ['posse_ate', 'timestamp with time zone', 'NO'], ['concluido_em', 'timestamp with time zone', 'YES'], ['quantidade', 'integer', 'YES'], ['quantidade_pendencias', 'integer', 'YES'], ['detalhe', 'text', 'YES']])
        assert.deepEqual([t10[n].data_type, t10[n].is_nullable], [tipo, nulo], n);
    assert.equal(t10.tentativa.column_default, '1'); assert.match(t10.token.column_default, /gen_random_uuid/);
    const er = (o = {}) => { const v = {rotina: 'fechar_no_shows', referencia: '2027-01-10', status: 'concluida', posse_ate: '2027-01-10T04:00:00Z', ...o}; const k = Object.keys(v); return `insert into public.execucoes_rotina(${k.join(',')}) values (${k.map(x => `'${v[x]}'`).join(',')})`; };
    assert.equal(await tentar(er()), null);
    await rej(er({rotina: 'outra'}), 'execucoes_rotina_rotina_check'); await rej(er({status: 'outra'}), 'execucoes_rotina_status_check');
    assert.equal((await tentar(`insert into public.execucoes_rotina(rotina,referencia,status) values ('fechar_no_shows','2027-01-10','concluida')`))?.code, '23502', 'posse_ate obrigatório');
    // I07: no máximo uma execução em andamento por rotina; histórico (várias concluídas/abandonadas) é livre
    await c.query('begin'); await c.query(er({status: 'em_andamento'})); await c.query(er({status: 'concluida'})); await c.query(er({status: 'abandonada'}));
    await c.query('savepoint s'); const e = await c.query(er({status: 'em_andamento', referencia: '2027-01-11'})).catch(x => x); await c.query('rollback');
    assert.equal(e.code, '23505'); assert.equal(e.constraint, 'execucoes_rotina_i07_ativa');
    assert.equal((await q(`select indexdef d from pg_indexes where indexname='execucoes_rotina_i11_referencia'`))[0].d, 'CREATE INDEX execucoes_rotina_i11_referencia ON public.execucoes_rotina USING btree (rotina, referencia, iniciado_em DESC)');
    assert.equal((await q(`select indexdef d from pg_indexes where indexname='execucoes_rotina_i07_ativa'`))[0].d, "CREATE UNIQUE INDEX execucoes_rotina_i07_ativa ON public.execucoes_rotina USING btree (rotina) WHERE (status = 'em_andamento'::text)");
    // T12 / T13
    assert.deepEqual(Object.keys(await cols('sinais_realtime')).sort(), ['atualizado_em', 'chave']);
    assert.equal((await q(`select pg_get_constraintdef(oid) d from pg_constraint where conrelid='public.sinais_realtime'::regclass and contype='p'`))[0].d, 'PRIMARY KEY (chave)');
    assert.equal((await q(`select relreplident r from pg_class where relname='sinais_realtime'`))[0].r, 'd');
    assert.equal((await q(`select count(*)::int n from pg_publication_tables where tablename in ('sinais_realtime','execucoes_rotina','chaves_idempotencia')`))[0].n, 0, 'fora de supabase_realtime (P01)');
    assert.equal((await q(`select pg_get_constraintdef(oid) d from pg_constraint where conrelid='public.chaves_idempotencia'::regclass and contype='p'`))[0].d, 'PRIMARY KEY (escopo, usuario_id, chave)');
    const ci = (o = {}) => { const v = {escopo: 'criar_reserva', usuario_id: U1, chave: '66666666-6666-6666-6666-000000000001', conteudo_hash: 'h', operacao_id: OP, reserva_id: R1, resultado: '{"reserva_id":"x"}', ...o}; const k = Object.keys(v); return `insert into public.chaves_idempotencia(${k.join(',')}) values (${k.map(x => `'${v[x]}'`).join(',')})`; };
    assert.equal(await tentar(ci()), null);
    await rej(ci({escopo: 'pagamento'}), 'chaves_idempotencia_escopo_check');
    await c.query('begin'); await c.query(ci()); await c.query('savepoint s');
    const d = await c.query(ci()).catch(x => x); await c.query('rollback to savepoint s');
    const outro = await c.query(ci({usuario_id: '22222222-2222-2222-2222-000000000009'})).catch(x => x); await c.query('rollback');
    assert.equal(d.code, '23505'); assert.equal(d.constraint, 'chaves_idempotencia_pkey'); assert.ok(!(outro instanceof Error), 'a chave é por autor');
    for (const col of ['conteudo_hash', 'operacao_id', 'reserva_id', 'resultado']) assert.equal((await tentar(`insert into public.chaves_idempotencia(escopo,usuario_id,chave${['conteudo_hash','operacao_id','reserva_id','resultado'].filter(x => x !== col).map(x => ',' + x).join('')}) select 'criar_reserva','${U1}','66666666-6666-6666-6666-000000000009'${[['conteudo_hash',"'h'"],['operacao_id',`'${OP}'`],['reserva_id',`'${R1}'`],['resultado',"'{}'::jsonb"]].filter(([x]) => x !== col).map(([, v]) => ',' + v).join('')}`))?.code, '23502', col);
    assert.equal((await q(`select count(*)::int n from pg_constraint where conrelid in ('public.chaves_idempotencia'::regclass,'public.execucoes_rotina'::regclass,'public.sinais_realtime'::regclass) and contype='f'`))[0].n, 0, 'sem FKs não especificadas');
    // fechadas
    for (const t of NOVAS_TABELAS) {
        assert.equal((await q(`select relrowsecurity r from pg_class where relname=$1`, [t]))[0].r, true, t);
        assert.equal((await q(`select count(*)::int n from pg_policies where tablename=$1`, [t]))[0].n, 0, t);
        for (const papel of [...API, 'public']) {
            for (const priv of PRIVS) assert.equal((await q(`select has_table_privilege('${papel}','public.${t}','${priv}') v`))[0].v, false, `${t} ${papel} ${priv}`);
            for (const col of (await q(`select attname from pg_attribute where attrelid='public.${t}'::regclass and attnum>0`)).map(r => r.attname))
                for (const priv of ['SELECT', 'INSERT', 'UPDATE']) assert.equal((await q(`select has_column_privilege('${papel}','public.${t}','${col}','${priv}') v`))[0].v, false, `${t}.${col} ${papel} ${priv}`);
        }
        for (const papel of API) for (const sql of [`select * from public.${t}`, `delete from public.${t}`, `truncate public.${t}`])
            assert.equal((await tentar(sql, null, papel))?.code, '42501', `${t} ${papel}: ${sql}`);
    }
});

test('09 regressão: só o escopo autorizado mudou; legado, gatilhos, vistas, publicação P01 e privilégios das demais tabelas intactos', async () => {
    const depois = await retrato();
    // colunas legadas preservadas (superconjunto)
    for (const col of snapAntes.colunas) assert.ok(depois.colunas.some(x => JSON.stringify(x) === JSON.stringify(col)), `${col.table_name}.${col.column_name}`);
    // constraints legadas preservadas, exceto reservas_log_acao_check (domínio ampliado)
    for (const k of snapAntes.constraints.filter(x => x.conname !== 'reservas_log_acao_check')) assert.ok(depois.constraints.some(x => JSON.stringify(x) === JSON.stringify(k)), k.conname);
    const antigas = (snapAntes.constraints.find(x => x.conname === 'reservas_log_acao_check').d.match(/'([A-Z_]+)'/g) ?? []);
    const novas = depois.constraints.find(x => x.conname === 'reservas_log_acao_check').d;
    for (const a of antigas) assert.ok(novas.includes(a), `ação legada ${a} preservada`);
    assert.deepEqual(depois.indices.filter(i => !/^(notificacoes_i0[46]|execucoes_rotina_|sinais_realtime_|chaves_idempotencia_)/.test(i.indexname)), snapAntes.indices);
    assert.deepEqual(depois.gatilhos, snapAntes.gatilhos);
    assert.deepEqual(depois.vistas, snapAntes.vistas);
    assert.deepEqual(depois.publicacao, snapAntes.publicacao, 'P01 não alterada');
    assert.deepEqual(depois.funcoes.filter(f => f.proname !== 'linhas_extras_validas'), snapAntes.funcoes, 'única função nova: a auxiliar de T05');
    assert.deepEqual(depois.politicas, snapAntes.politicas.filter(p => p.tablename !== 'heartbeat'), 'só as 3 políticas de heartbeat foram removidas');
    const sem = r => r.filter(x => !['heartbeat', ...NOVAS_TABELAS, 'heartbeat_id_seq'].includes(x.relname));
    assert.deepEqual(sem(depois.rls), sem(snapAntes.rls), 'ACL/RLS das demais tabelas inalterados (permissões amplas legadas seguem: X-01..X-11 abertas)');
    assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
    assert.equal((await q(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname ~* '(registrar_auditoria|validar_correcao|proteger_log|perfil_atual|emitir_sinal|rotina_|consultar_|ler_notificacoes|resolver_notificacao)'`))[0].n, 0, 'nenhuma função dependente de E-07 ou das fatias seguintes');
    assert.equal((await q(`select has_table_privilege('authenticated','public.reservas_log','INSERT') v`))[0].v, true, 'privilégios legados do log inalterados (S2.4)');
});

test('10 reconstrução limpa: a cadeia de 28 migrations reproduz o retrato final em um segundo banco independente', async () => {
    const final1 = await retrato();
    const b2 = await H.iniciarBanco(); let c2;
    try {
        c2 = await H.conectar(b2, 's2-3d-2', {instrucaoMs: 60000, travaMs: 10000});
        await c2.query(STUBS); await c2.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
        for (const f of [...MIGRADAS, ...NOVAS]) await aplicar(f, c2);
        const salvo = c; c = c2;
        try { assert.deepEqual(await retrato(), final1); } finally { c = salvo; }
    } finally { try { await c2?.end(); } catch {} assert.equal(H.encerrarBanco(b2).comprovada, true); }
});
