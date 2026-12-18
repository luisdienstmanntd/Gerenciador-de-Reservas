// S2.3e — testes de banco das funções independentes de E-07 (EEP 10.1): F01–F03, F05–F10, F15–F18, F32, F33, F38–F40, F11a, F11c e núcleo F30.
// Reutiliza o harness F4.0 sem modificá-lo: PostgreSQL 17 descartável (rede interna, sem portas, dados sintéticos).
// NÃO comprova: F04, F11b, F12–F14, F19, F20–F29, F31, F34–F37, F41 (dependem de E-07 e de etapa posterior), AF-01..AF-12, P01/AF-08, RLS/privilégios
// finais (S2.4) nem o ambiente hospedado. Uso: npm run test:s2-3e   (rodar sempre a suíte inteira: os testes 01–03 aplicam as migrations novas)
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_28 = JSON.parse(readFileSync(new URL('docs/S2.3d-manifesto-cadeia.json', RAIZ), 'utf8'));
const MIGRADAS = MANIFESTO_28.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^2026121610\d{4}_s2_3e_.*\.sql$/.test(f)).sort();
const DEV_APLICADAS = process.env.S23E_APLICAR_ANTES === '1';   // somente para desenvolvimento; a CI nunca define
let banco, c, obs, snapAntes, HOJE, FUT, PASSADO, FUT2;

const U = {ger: '11111111-1111-1111-1111-000000000001', rec: '11111111-1111-1111-1111-000000000002', ost: '11111111-1111-1111-1111-000000000003',
    fin: '11111111-1111-1111-1111-000000000004', sem: '11111111-1111-1111-1111-000000000005', ina: '11111111-1111-1111-1111-000000000006'};
const HS = {h: '22222222-2222-2222-2222-000000000001', x: '22222222-2222-2222-2222-000000000002', rs: '22222222-2222-2222-2222-000000000003'};
const TIPO = {[HS.h]: 'hospede', [HS.x]: 'externo', [HS.rs]: 'roomservice'};

async function aplicar(f, c_ = c) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return c_.query(sql);
    await c_.query('begin'); try { await c_.query(sql); await c_.query('commit'); } catch (e) { await c_.query('rollback'); throw e; }
}
const q = async (sql, params = [], c_ = c) => (await c_.query(sql, params)).rows;
const um = async (sql, params = [], c_ = c) => (await q(sql, params, c_))[0];
// Executa fn em UMA transação; sempre desfaz (a menos que commit). uid/role simulam a requisição de API.
async function tx(fn, {uid = null, role = null, commit = false, c_ = c} = {}) {
    await c_.query('begin'); let out; let erro = null;
    try {
        if (uid) await c_.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        if (role) await c_.query(`set local role ${role}`);
        out = await fn(c_);
    } catch (e) { erro = e; }
    await c_.query(commit && !erro ? 'commit' : 'rollback');
    return {out, erro};
}
const lit = v => v === null || v === undefined ? 'null' : typeof v === 'boolean' || typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const ins = (tabela, o) => `insert into public.${tabela}(${Object.keys(o).join(',')}) values (${Object.values(o).map(lit).join(',')})`;
function res(o = {}) {
    const v = {id: randomUUID(), hospede_id: HS.h, data: FUT, horario: '20:00', original_base: '20:00', posicao: 0, paxs: 2, natureza: 'reserva', ...o};
    if (v.natureza === 'reserva') v.tipo_cliente ??= TIPO[v.hospede_id]; else { v.tipo_cliente ??= null; if (o.hospede_id === undefined) v.hospede_id = null; v.bloqueado ??= true; }
    if (v.horario === undefined) v.horario = v.original_base;
    return v;
}
const insRes = o => { const v = res(o); return ins('reservas', v); };
const log = (o = {}) => ins('reservas_log', {acao: 'CRIAR', usuario: 'sintetico', operacao_id: randomUUID(), entidade: 'reservas', ...o});
const cod = async (fn, opts) => (await tx(fn, opts)).erro?.code ?? null;
async function retrato(c_ = c) {
    const r = {};
    r.colunas = await q(`select table_name, column_name, data_type, udt_name, is_nullable, column_default from information_schema.columns where table_schema='public' order by 1,2`, [], c_);
    r.constraints = await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`, [], c_);
    r.indices = await q(`select tablename, indexname, indexdef from pg_indexes where schemaname='public' order by 1,2`, [], c_);
    r.politicas = await q(`select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`, [], c_);
    r.rls = await q(`select relname, relkind, relrowsecurity, relforcerowsecurity, relreplident, relacl::text from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v','S') order by 1`, [], c_);
    r.gatilhos = await q(`select tgrelid::regclass::text t, tgname, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) order by 1,2`, [], c_);
    r.funcoes = await q(`select proname, oidvectortypes(proargtypes) a, md5(prosrc) m, prosecdef, proconfig::text cfg, proacl::text acl from pg_proc where pronamespace='public'::regnamespace order by 1,2`, [], c_);
    r.vistas = await q(`select viewname, md5(definition) m from pg_views where schemaname='public' order by 1`, [], c_);
    r.publicacao = await q(`select pubname, tablename from pg_publication_tables order by 1,2`, [], c_);
    return r;
}
const chavesDe = a => a.map(x => Object.keys(x).sort());
const ler = (de, ate, filtro = null) => c.query(`select to_jsonb(public.ler_reservas($1::date, $2::date, $3)) r`, [de, ate, filtro]).then(r => r.rows[0].r);
const SP = '{"search_path=\\"\\""}';
const AUTH = ['anon', 'authenticated', 'service_role'];
const NOVAS_FUNCOES = ['dia_operacional()', 'perfil_atual()', 'controle_versao_atualizacao()', 'grade_bloco(date, time without time zone)', 'verificar_linhas_grade()', 'proteger_reserva_real()',
    'proibir_alteracao_log()', 'perfil_ve_notificacao(text, text)', 'ler_notificacoes()', 'marcar_notificacao_lida(uuid)', 'notificar_no_show()', 'emitir_sinal_realtime()',
    'ler_reservas(date, date, text)', 'consultar_execucoes(integer)', 'consultar_log(date, date, text, uuid, integer)',
    'f30_adquirir_travas(date[], text[], uuid[], boolean, text[])', 'f30_travar_reserva(uuid, bigint, date[], text[], text[], boolean)', 'rotina_abrir(date)', 'rotina_registrar_falha(uuid, uuid, text)'];
const FUNCOES_ALTERADAS = ['classificar_grade_reserva', 'limpar_bloqueios_reserva', 'notificar_nova_reserva', 'reservas_log_criado_em_servidor'];
const GATILHOS_NOVOS = [...['reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'perfis_funcionario'].map(t => `${t}.trg_g01_controle_atualizacao`),
    'reservas.trg_g06_verificar_linhas', 'reservas.trg_g07_proteger_exclusao', 'reservas.trg_g11_proteger_natureza', 'reservas.trg_g12_sinal_reservas',
    'reservas_log.trg_g08_log_imutavel', 'notificacoes.trg_g13_sinal_notificacoes'].sort();

before(async () => {
    banco = await H.iniciarBanco();
    assert.deepEqual(H.inspecionarIsolamento(banco), {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-3e', {instrucaoMs: 60000, travaMs: 10000});
    obs = await H.conectar(banco, 's2-3e-obs', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of MIGRADAS) await aplicar(f);
    for (const [k, id] of Object.entries(U)) await c.query(`insert into auth.users(id, email) values ($1, $2)`, [id, `${k}@sintetico.invalid`]);
    for (const [k, perfil, ativo] of [['ger', 'gerencia', true], ['rec', 'recepcao', true], ['ost', 'osteria', true], ['fin', 'financeiro', true], ['ina', 'recepcao', false]])
        await c.query(ins('perfis_funcionario', {user_id: U[k], perfil, nome_exibicao: `Usuário ${k}`, ativo}));
    await c.query(ins('hospedes', {id: HS.h, nome: 'Hóspede Sintético', apto: '101', codigo_reserva: 'ABC123', telefone: '+55 00 00000-0000', tipo: 'hospede'}));
    await c.query(ins('hospedes', {id: HS.x, nome: 'Externo Sintético', apto: null, codigo_reserva: null, telefone: '+55 00 00000-0001', tipo: 'externo'}));
    await c.query(ins('hospedes', {id: HS.rs, nome: 'Room Sintético', apto: '202', codigo_reserva: null, telefone: null, tipo: 'roomservice'}));
    const d = await um(`select (now() at time zone 'America/Sao_Paulo')::date h, ((now() at time zone 'America/Sao_Paulo')::date + 40) f, ((now() at time zone 'America/Sao_Paulo')::date + 41) f2,
                         ((now() at time zone 'America/Sao_Paulo')::date - 3) p`);
    const iso = x => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    [HOJE, FUT, FUT2, PASSADO] = [iso(d.h), iso(d.f), iso(d.f2), iso(d.p)];
    if (DEV_APLICADAS) for (const f of NOVAS) await aplicar(f);
    snapAntes = await retrato();
});
after(async () => {
    try { await c?.end(); } catch {} try { await obs?.end(); } catch {}
    const l = H.encerrarBanco(banco);
    assert.equal(l.comprovada, true, 'limpeza não comprovada'); assert.equal(l.restantes, 0);
});
const SO_SEQUENCIAL = {skip: DEV_APLICADAS};

test('00 integridade: 28 migrations integradas byte a byte; hashes congelados; migrations novas incrementais e não destrutivas; nada dependente de E-07', () => {
    assert.equal(MIGRADAS.length, 28);
    for (const m of MANIFESTO_28.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(sha(MANIFESTO_28.migrations.map(m => `${m.sha256}  ${m.arquivo}`).join('\n')), '436b3a73354c665c5a283666ca2993e623d89bebc3d16dbc93dcfc507e9a0a54');
    const m26 = JSON.parse(readFileSync(new URL('docs/S2.3c-manifesto-cadeia.json', RAIZ), 'utf8'));
    assert.equal(m26.hashConjuntoCadeia26, '8423a990aa165049cb35b9996920c4f0c8714d536a49bf52851b3cede9a883ae');
    assert.deepEqual(MANIFESTO_28.migrations.slice(0, 26).map(m => m.sha256), m26.migrations.map(m => m.sha256));
    const m25 = JSON.parse(readFileSync(new URL('docs/S2.3b-manifesto-cadeia.json', RAIZ), 'utf8')); assert.equal(m25.hashConjuntoCadeia25, '8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3');
    const m24 = JSON.parse(readFileSync(new URL('docs/S2.3a-manifesto-cadeia.json', RAIZ), 'utf8')); assert.equal(m24.hashConjuntoCadeia24, '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72');
    const S22 = JSON.parse(readFileSync(new URL('docs/S2.2-manifesto-migrations.json', RAIZ), 'utf8'));
    assert.equal(sha(S22.migrations.map(m => `${sha(readFileSync(new URL(m.arquivo, DIR)))}  ${m.arquivo}`).join('\n')), '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS, ['20261216100000_s2_3e_base_integridade_reservas.sql', '20261216100100_s2_3e_notificacoes.sql', '20261216100200_s2_3e_leitura_sinais_consultas.sql', '20261216100300_s2_3e_rotina_f11_nucleo_f30.sql']);
    assert.ok(NOVAS[0] > MIGRADAS.at(-1));
    let substituidas = [];
    for (const f of NOVAS) {
        const bruto = readFileSync(new URL(f, DIR), 'utf8').replace(/--.*$/gm, '');
        const sem = bruto.replace(/\$\$[\s\S]*?\$\$/g, '$$$$');
        assert.doesNotMatch(sem, /\bdrop\s+(index|table|column|trigger|function|constraint|policy|view|publication|role)\b|(?<!or\s)\btruncate\b|\bcascade\b|\balter\s+publication\b|\bcreate\s+publication\b|\bnot valid\b|\bconstraint trigger\b/i, f);
        assert.doesNotMatch(bruto, /registrar_auditoria|validar_correcao_retroativa|\bf31\b|rotina_fechar_no_shows|aplicar_bloqueios_semanais\s*\(|criar_reserva|editar_reserva|mover_reserva|cancelar_reserva|restaurar_reserva|recalcular_bloqueios|alterar_config|alterar_horario|atribuir_mesa|remover_linha|registrar_evento_sessao|salvar_hospede|registrar_observacao|resolver_notificacao|administrar_mesa|registrar_chegada|iniciar_atendimento|finalizar_atendimento/i, `${f}: função dependente de E-07/etapa posterior`);
        substituidas.push(...[...bruto.matchAll(/create or replace function public\.(\w+)/gi)].map(m => m[1]));
        assert.doesNotMatch(sem, /\bupdate\s+public\.\S+\s+set\b|\bdelete\s+from\b|\binsert\s+into\b/i, `${f}: sem backfill/escrita de dados fora de corpos de função`);
    }
    assert.deepEqual(substituidas.sort(), FUNCOES_ALTERADAS, 'só as 4 funções legadas têm o corpo evoluído (mesmo gatilho)');
    assert.equal((readFileSync(new URL(NOVAS[1], DIR), 'utf8').replace(/--.*$/gm, '').match(/\bdrop\s+default\b/gi) ?? []).length, 1, 'único DROP: o default de lido_por (conversão A09)');
});

test('01 fail-before: sem as migrations da S2.3e as funções e proteções NÃO existem e os defeitos são reproduzidos', SO_SEQUENCIAL, async () => {
    for (const f of NOVAS_FUNCOES) assert.equal((await um(`select to_regprocedure('public.${f.replace(/time without time zone/, 'time')}') r`)).r, null, f);
    assert.equal((await um(`select format_type(atttypid, atttypmod) t from pg_attribute where attrelid='public.notificacoes'::regclass and attname='lido_por'`)).t, 'text[]');
    // defeitos: posição fora das linhas, tipo_cliente forjado, exclusão de reserva real, log mutável, criado_em retroativo
    assert.equal(await cod(c => c.query(insRes({posicao: 9, horario: '20:00'}))), null, 'sem F15: posição 9 aceita');
    assert.equal(await cod(c => c.query(insRes({tipo_cliente: 'externo'}))), null, 'sem F02: tipo_cliente forjado aceito');
    const r = res(); assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`delete from public.reservas where id='${r.id}'`); }), null, 'sem F16: reserva real excluída');
    assert.equal(await cod(async c => { await c.query(log()); await c.query(`update public.reservas_log set usuario='outro'`); }), null, 'sem F17: log alterado');
    const e = await tx(async c => { await c.query(log({criado_em: '2000-01-01T00:00:00Z'})); return um(`select criado_em < now() - interval '1 year' retro from public.reservas_log`); });
    assert.equal(e.out.retro, true, 'sem F07 incondicional: superusuário data o log retroativamente');
    assert.equal((await tx(async c => { await c.query(ins('hospedes', {id: randomUUID(), nome: 'v', tipo: 'hospede'})); await c.query(`update public.hospedes set nome='w' where nome='v'`); return um(`select versao from public.hospedes where nome='w'`); })).out.versao, '1', 'sem F01 em hospedes: versao não incrementa');
    assert.equal((await um(`select has_function_privilege('authenticated','public.limpar_logs_antigos(int)','EXECUTE') v`)).v, true);
    assert.equal((await um(`select has_function_privilege('authenticated','public.marcar_notificacao_lida(uuid,text)','EXECUTE') v`)).v, true);
    assert.equal((await um(`select count(*)::int n from pg_roles where rolname='rotina_no_show'`)).n, 0);
});

test('02 pré-condições: estado inesperado faz cada migration FALHAR e nada é alterado', SO_SEQUENCIAL, async () => {
    const executar = async (f, prep) => {
        await c.query('begin'); let erro = null;
        try { for (const p of [].concat(prep ?? [])) await c.query(p); await c.query(readFileSync(new URL(f, DIR), 'utf8')); } catch (e) { erro = e; }
        await c.query('rollback'); return erro;
    };
    const [m1, m2, m3, m4] = NOVAS;
    let e = await executar(m1, `create function public.dia_operacional() returns date language sql as 'select current_date'`); assert.match(e?.message ?? '', /1\/4.*função da S2\.3e já existe/);
    e = await executar(m1, `drop function public.limpar_logs_antigos(int)`); assert.match(e?.message ?? '', /1\/4.*função legada ausente/);
    e = await executar(m1, `create trigger trg_g06_x before update on public.hospedes for each row execute function public.set_atualizado_em()`); assert.match(e?.message ?? '', /1\/4.*gatilho da S2\.3e já existe/);
    e = await executar(m2, null); assert.match(e?.message ?? '', /2\/4.*migration 1\/4 ausente/);
    const base = readFileSync(new URL(m1, DIR), 'utf8');
    e = await executar(m2, [base, ins('notificacoes', {texto: 'x'}).replace(`'x')`, `'x')`)]);
    assert.equal(e, null, 'com a migration 1 aplicada na mesma transação, a 2 é válida (desfeita)');
    e = await executar(m2, [base, `insert into public.notificacoes(texto, lido_por) values ('x', array['nome livre'])`]); assert.match(e?.message ?? '', /2\/4.*nome livre.*backfill/);
    e = await executar(m2, [base, `drop index public.notificacoes_reserva_unica`]); assert.match(e?.message ?? '', /2\/4.*legadas de notificacoes ausentes/);
    e = await executar(m3, null); assert.match(e?.message ?? '', /3\/4.*migrations anteriores ausentes/);
    e = await executar(m4, null); assert.match(e?.message ?? '', /4\/4.*migrations anteriores ausentes/);
    e = await executar(m4, [base, `create role rotina_no_show nologin`]); assert.match(e?.message ?? '', /4\/4.*papel rotina_no_show já existe/);
    assert.deepEqual(await retrato(), snapAntes, 'nenhuma alteração persistida');
});

test('03 rollback INDIVIDUAL de cada migration (protocolo do runner) e aplicação sequencial confirmada', SO_SEQUENCIAL, async () => {
    const aplicadas = [];
    for (const f of NOVAS) {
        const antes = await retrato();
        await c.query('begin'); let erro = null;
        try { await c.query(readFileSync(new URL(f, DIR), 'utf8')); await c.query('select 1/0'); } catch (e) { erro = e; }
        await c.query('rollback');
        assert.equal(erro?.code, '22012', f);
        assert.deepEqual(await retrato(), antes, `${f}: catálogo, ACL, políticas, índices, funções e gatilhos idênticos`);
        assert.equal((await um(`select count(*)::int n from pg_roles where rolname='rotina_no_show'`)).n, 0, 'o papel criado pela 4ª migration também é desfeito no rollback');
        for (const m of MANIFESTO_28.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256);
        await aplicar(f); aplicadas.push(f);
    }
    assert.equal((await um(`select count(*)::int n from pg_roles where rolname='rotina_no_show' and not rolcanlogin`)).n, 1);
    assert.equal((await um(`select format_type(atttypid, atttypmod) t from pg_attribute where attrelid='public.notificacoes'::regclass and attname='lido_por'`)).t, 'uuid[]');
});

test('04 F09/F10 dia_operacional e perfil_atual: identidade só de auth.uid() (nunca de claim), sem perfil/inativo = nulo', async () => {
    assert.equal((await um(`select public.dia_operacional()::text d`)).d, HOJE);
    assert.equal((await um(`select public.dia_operacional() = (now() at time zone 'America/Sao_Paulo')::date ok`)).ok, true);
    const f = await um(`select provolatile v, prosecdef d, proconfig::text cfg from pg_proc where proname='dia_operacional'`); assert.deepEqual([f.v, f.d], ['s', false]);
    const p = await um(`select provolatile v, prosecdef d, proconfig::text cfg from pg_proc where proname='perfil_atual'`); assert.deepEqual([p.v, p.d, p.cfg], ['s', true, SP]);
    for (const [k, esperado] of [['ger', 'gerencia'], ['rec', 'recepcao'], ['ost', 'osteria'], ['fin', 'financeiro'], ['ina', null], ['sem', null]])
        assert.equal((await tx(c => um(`select public.perfil_atual() p`), {uid: U[k], role: 'authenticated'})).out.p, esperado, k);
    assert.equal((await tx(c => um(`select public.perfil_atual() p`), {role: 'authenticated'})).out.p, null, 'sem identidade');
    // claim forjado não concede perfil: só perfis_funcionario no momento da chamada
    assert.equal((await tx(async c => { await c.query(`select set_config('request.jwt.claims', '{"role":"gerencia","perfil":"gerencia"}', true)`); return um(`select public.perfil_atual() p`); }, {uid: U.sem, role: 'authenticated'})).out.p, null);
    // mudança de perfil vale na chamada seguinte (sem token obsoleto)
    assert.equal((await tx(async c => { await c.query('reset role'); await c.query(`update public.perfis_funcionario set perfil='gerencia' where user_id='${U.rec}'`); await c.query('set local role authenticated'); return um(`select public.perfil_atual() p`); }, {uid: U.rec, role: 'authenticated'})).out.p, 'gerencia');
    assert.equal((await tx(async c => { await c.query('reset role'); await c.query(`update public.perfis_funcionario set ativo=false where user_id='${U.ger}'`); await c.query('set local role authenticated'); return um(`select public.perfil_atual() p`); }, {uid: U.ger, role: 'authenticated'})).out.p, null);
    assert.equal(await cod(c => c.query(`select public.perfil_atual()`), {role: 'anon'}), '42501', 'anon não executa');
    assert.equal(await cod(c => c.query(`select public.dia_operacional()`), {role: 'anon'}), '42501');
});

test('05 F01/G01: versao e atualizado_em nos seis alvos; valores do cliente ignorados; sem coluna = sem efeito', async () => {
    const alvos = [['reservas', `update public.reservas set obs='y' where id=$1`, 'versao', 'atualizado_em'], ['hospedes', `update public.hospedes set nome='N' where id=$1`, 'versao', null],
        ['config_dia', `update public.config_dia set bloqueios_semanais_aplicados=true where data=$1`, 'versao', 'atualizado_em'],
        ['config_sistema', `update public.config_sistema set capacidade=31 where id=$1`, 'versao', 'atualizado_em'], ['horarios_servico', `update public.horarios_servico set linhas_base=2 where horario=$1`, 'versao', 'atualizado_em'],
        ['perfis_funcionario', `update public.perfis_funcionario set nome_exibicao='Z' where user_id=$1`, null, 'atualizado_em']];
    const r = res(); const ids = {reservas: r.id, hospedes: randomUUID(), config_dia: FUT, config_sistema: 1, horarios_servico: '20:00', perfis_funcionario: U.rec};
    for (const [t, upd, colV, colA] of alvos) {
        const {out, erro} = await tx(async c => {
            if (t === 'reservas') await c.query(ins('reservas', r)); if (t === 'hospedes') await c.query(ins('hospedes', {id: ids.hospedes, nome: 'tmp', tipo: 'hospede'}));
            if (t === 'config_dia') await c.query(ins('config_dia', {data: FUT}));
            const sel = t === 'config_dia' ? 'data' : t === 'horarios_servico' ? 'horario' : t === 'perfis_funcionario' ? 'user_id' : t === 'config_sistema' ? 'id' : 'id';
            const a = await um(`select ${colV ? 'versao' : `'-' as versao`}, ${colA ? 'atualizado_em' : `null as atualizado_em`} from public.${t} where ${sel}=$1`, [ids[t]]);
            await c.query(`select pg_sleep(0.01)`); await c.query(upd, [ids[t]]); await c.query(upd, [ids[t]]);
            const d = await um(`select ${colV ? 'versao' : `'-' as versao`}, ${colA ? 'atualizado_em' : `null as atualizado_em`} from public.${t} where ${sel}=$1`, [ids[t]]);
            return {a, d};
        });
        assert.equal(erro, null, `${t}: ${erro?.message}`);
        if (colV) assert.equal(Number(out.d.versao), Number(out.a.versao) + 2, `${t}: +1 por UPDATE`);
        if (colA) assert.ok(out.d.atualizado_em >= out.a.atualizado_em, t);
    }
    // o cliente não escolhe a versão nem o instante
    const r2 = res(); const {out} = await tx(async c => { await c.query(ins('reservas', r2)); await c.query(`update public.reservas set versao=999, atualizado_em='2000-01-01' where id='${r2.id}'`); return um(`select versao, atualizado_em > now() - interval '1 minute' recente from public.reservas where id='${r2.id}'`); });
    assert.deepEqual([out.versao, out.recente], ['2', true]);
    // sem UPDATE a versão não muda
    assert.equal((await tx(async c => { await c.query(ins('reservas', r2)); return um(`select versao from public.reservas where id='${r2.id}'`); })).out.versao, '1');
});

test('06 F02/G02: tipo_cliente = snapshot do hóspede (só natureza reserva), room service fora da grade, sem reclassificação posterior (B07)', async () => {
    const lerR = async (c, id) => um(`select tipo_cliente, fora_grade_roomservice f, conflito_posicao_legado cl from public.reservas where id=$1`, [id]);
    let r = res({tipo_cliente: 'externo'});                                         // valor do cliente é ignorado
    assert.deepEqual((await tx(async c => { await c.query(ins('reservas', r)); return lerR(c, r.id); })).out, {tipo_cliente: 'hospede', f: false, cl: false});
    r = res({hospede_id: HS.rs, posicao: 7});                                       // room service: fora da grade (posição não limitada por F15, I01 não conflita)
    assert.deepEqual((await tx(async c => { await c.query(ins('reservas', r)); return lerR(c, r.id); })).out, {tipo_cliente: 'roomservice', f: true, cl: false});
    for (const nat of ['bloqueio_manual', 'bloqueio_automatico']) {
        const b = res({natureza: nat, tipo_cliente: 'externo', hospede_id: undefined});
        assert.deepEqual((await tx(async c => { await c.query(ins('reservas', {...b, tipo_cliente: 'externo'})); return lerR(c, b.id); })).out, {tipo_cliente: null, f: false, cl: false}, nat);
    }
    const l = res({natureza: 'linha_sem_cliente', bloqueado: false, somente_hospedes: false, hospede_id: undefined});
    assert.deepEqual((await tx(async c => { await c.query(ins('reservas', l)); return lerR(c, l.id); })).out, {tipo_cliente: null, f: false, cl: false});
    // B07: mudar hospedes.tipo depois NÃO reclassifica; só nova associação (hospede_id) recalcula
    r = res();
    const out = (await tx(async c => {
        await c.query(ins('reservas', r)); await c.query(`update public.hospedes set tipo='roomservice' where id='${HS.h}'`); await c.query(`update public.reservas set obs='x' where id='${r.id}'`);
        const a = await lerR(c, r.id);
        await c.query(`update public.reservas set hospede_id='${HS.rs}', posicao=posicao where id='${r.id}'`); const b = await lerR(c, r.id);
        await c.query(`update public.reservas set hospede_id='${HS.x}' where id='${r.id}'`); const d = await lerR(c, r.id);
        return {a, b, d};
    })).out;
    assert.deepEqual(out.a, {tipo_cliente: 'hospede', f: false, cl: false}); assert.deepEqual(out.b, {tipo_cliente: 'roomservice', f: true, cl: false}); assert.deepEqual(out.d, {tipo_cliente: 'externo', f: false, cl: false});
    // adulteração do snapshot sem mudar o hóspede: RS006
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set tipo_cliente='externo' where id='${r.id}'`); }), 'RS006');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set fora_grade_roomservice=true where id='${r.id}'`); }), 'RS006');
    // exceção histórica conflito_posicao_legado: nunca herdada por inserção (comportamento legado preservado)
    assert.equal((await tx(async c => { await c.query(ins('reservas', {...res(), conflito_posicao_legado: true})); return um(`select conflito_posicao_legado cl from public.reservas order by criado_em desc limit 1`); })).out.cl, false);
});

test('07 F15/G06: linhas por horário (ativo/inativo/avulso) + extras do dia; ocupação nova só; RS002/RS015; marcador de sessão irrelevante', async () => {
    const r2 = async (o, prep = []) => (await tx(async c => { for (const p of prep) await c.query(p); await c.query(insRes(o)); })).erro;
    assert.equal(await r2({posicao: 2}), null, '3 linhas base: posição 2 ok');
    let e = await r2({posicao: 3}); assert.equal(e?.code, 'RS002'); assert.match(e.message, /faltam 1 linha/);
    assert.equal(await r2({horario: '19:00', original_base: '19:00', posicao: 0}), null, 'horário não cadastrado: avulso, 1 linha');
    assert.equal((await r2({horario: '19:00', original_base: '19:00', posicao: 1}))?.code, 'RS002');
    // extras do dia somam
    const extras = ins('config_dia', {data: FUT, linhas_extras: '{"20:00": 2}'});
    assert.equal(await r2({posicao: 4}, [extras]), null); assert.equal((await r2({posicao: 5}, [extras]))?.code, 'RS002');
    assert.equal((await r2({posicao: 4, data: FUT2}, [extras]))?.code, 'RS002', 'extras valem só para o dia configurado');
    // horário cadastrado e INATIVO: 0 linhas para novas ocupações (RS015), nunca cai na regra de avulso
    const inat = `update public.horarios_servico set ativo=false where horario='21:00'`;
    assert.equal((await r2({horario: '21:00', original_base: '21:00'}, [inat]))?.code, 'RS015');
    assert.equal((await r2({horario: '21:00', original_base: '21:00', natureza: 'bloqueio_manual', hospede_id: undefined}, [inat]))?.code, 'RS015');
    // reserva já existente em horário depois desativado ou com linhas reduzidas permanece válida (B07) e pode ser editada
    const r = res({horario: '21:00', original_base: '21:00', posicao: 2});
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(inat); await c.query(`update public.reservas set obs='ok', paxs=4, hospede_id='${HS.x}' where id='${r.id}'`);
        await c.query(`update public.horarios_servico set ativo=true, linhas_base=1 where horario='21:00'`); await c.query(`update public.reservas set obs='ainda ok' where id='${r.id}'`); }), null);
    // mover para posição fora das linhas e restaurar em bloco inativo: ocupação nova
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set posicao=5 where id='${r.id}'`); }), 'RS002');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set cancelado_em=now() where id='${r.id}'`); await c.query(inat); await c.query(`update public.reservas set cancelado_em=null where id='${r.id}'`); }), 'RS015');
    // dispensados: cancelada, room service, linha sem cliente
    assert.equal(await r2({posicao: 9, cancelado_em: new Date().toISOString()}), null); assert.equal(await r2({posicao: 9, hospede_id: HS.rs}), null);
    assert.equal(await r2({posicao: 9, natureza: 'linha_sem_cliente', bloqueado: false, hospede_id: undefined}), null);
    // derivadas também ocupam posição dentro das linhas
    assert.equal((await r2({posicao: 0, natureza: 'bloqueio_derivado', hospede_id: undefined, bloqueio_origem_id: null}))?.code, '23514', 'CHECK da natureza continua valendo');
    // o marcador de sessão NÃO é barreira nem concede nada (6.3.1)
    assert.equal((await tx(async c => { await c.query(`select set_config('rs.travas_ok', 'on', true)`); await c.query(insRes({posicao: 3})); })).erro?.code, 'RS002');
    // sem privilégio de tabela em horarios_servico para authenticated: F15 (invoker) funciona via grade_bloco (definer)
    assert.equal(await cod(c => c.query(insRes({posicao: 1})), {uid: U.rec, role: 'authenticated'}), null);
    assert.equal(await cod(c => c.query(insRes({posicao: 3})), {uid: U.rec, role: 'authenticated'}), 'RS002');
    const fx = await um(`select prosecdef d, provolatile v from pg_proc where proname='verificar_linhas_grade'`); assert.deepEqual([fx.d, fx.v], [false, 'v']);
    // H03: grade_bloco (DEFINER) só devolve configuração a quem a matriz 8.3 permite (recepção, Osteria, gerência); contextos internos seguem
    const gb = (k, role = 'authenticated') => tx(c => um(`select linhas, inativo from public.grade_bloco('${FUT}'::date, '20:00'::time)`), {uid: U[k], role});
    for (const k of ['ger', 'rec', 'ost']) { const o = await gb(k); assert.equal(o.erro, null, `${k}: ${o.erro?.message}`); assert.deepEqual([o.out.linhas, o.out.inativo], [3, false], k); }
    for (const k of ['fin', 'sem', 'ina']) assert.equal((await gb(k)).erro?.code, '42501', `${k} não obtém configuração da grade`);
    assert.equal((await tx(c => um(`select linhas from public.grade_bloco('${FUT}'::date, '20:00'::time)`), {role: 'service_role'})).out.linhas, 3, 'servidor (service_role) e proprietário seguem funcionando');
    assert.equal(await cod(c => c.query(`select * from public.grade_bloco('${FUT}'::date, '20:00'::time)`), {role: 'anon'}), '42501', 'anon sem EXECUTE');
    assert.equal(await cod(c => c.query(`select set_config('request.jwt.claims', '{"role":"gerencia"}', true)`).then(() => c.query(`select * from public.grade_bloco('${FUT}'::date, '20:00'::time)`)), {uid: U.sem, role: 'authenticated'}), '42501', 'claim forjado não concede acesso');
    // adendo H06 (item 5): restritiva em todos os contextos de identidade × papel de conexão
    const gbq = `select * from public.grade_bloco('${FUT}'::date, '20:00'::time)`;
    const ctx = async (uid, role) => (await tx(async c => { await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']); if (role) await c.query(`set local role ${role}`); return c.query(gbq); })).erro?.code ?? null;
    assert.equal(await ctx(null, 'authenticated'), '42501', 'authenticated sem identidade');
    assert.equal(await ctx('00000000-0000-0000-0000-00000000dead', 'authenticated'), '42501', 'identidade inexistente');
    assert.equal(await ctx(U.fin, 'service_role'), '42501', 'service_role carregando identidade de financeiro');
    assert.equal(await ctx(U.ina, 'service_role'), '42501', 'service_role carregando identidade inativa');
    assert.equal(await ctx(U.ger, 'service_role'), null, 'service_role com identidade de gerência');
    assert.equal(await ctx(U.fin, null), '42501', 'proprietário (role none) carregando identidade de financeiro');
    assert.equal(await ctx(null, null), null, 'proprietário sem identidade (migrations/manutenção)');
    assert.equal(await ctx(U.rec, 'anon'), '42501', 'anon sem EXECUTE mesmo com identidade');
    assert.equal(await ctx(null, 'service_role'), null, 'service_role sem identidade (servidor)');
    const ef = await q(`select r, has_function_privilege(r, 'public.grade_bloco(date,time without time zone)', 'EXECUTE') x from unnest(array['anon','authenticated','service_role']) r order by 1`);
    assert.deepEqual(ef.map(x => [x.r, x.x]), [['anon', false], ['authenticated', true], ['service_role', true]], 'privilégios efetivos inalterados (sem ampliação)');
    assert.equal((await tx(c => c.query(insRes({posicao: 1})), {uid: U.rec, role: 'authenticated'})).erro, null, 'F15 legítima (recepção) continua funcionando');
    assert.equal((await tx(c => c.query(insRes({posicao: 1})), {uid: U.fin, role: 'authenticated'})).erro?.code, '42501', 'financeiro não escreve reserva nem lê a grade pelo gatilho');
});

test('08 F16/G07+G11: reserva real nunca é excluída nem muda de natureza/hóspede-nulo; bloqueio_origem_id imutável; bloqueios removíveis', async () => {
    const r = res(); const b = res({natureza: 'bloqueio_manual', posicao: 1, hospede_id: undefined});
    for (const papel of [null, 'authenticated']) {
        assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`delete from public.reservas where id='${r.id}'`); }, {role: papel, uid: papel ? U.rec : null}), 'RS006', `delete por ${papel ?? 'proprietário'}`);
        assert.equal(await cod(async c => { await c.query(ins('reservas', b)); await c.query(`delete from public.reservas where id='${b.id}'`); }, {role: papel, uid: papel ? U.rec : null}), null, 'bloqueio pode ser removido');
    }
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`delete from public.reservas where data=$1`.replace('$1', lit(FUT))); }), 'RS006', 'delete em lote');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set natureza='linha_sem_cliente', hospede_id=null, bloqueado=false, tipo_cliente=null where id='${r.id}'`); }), 'RS006', 'transformar reserva real em linha vazia');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set hospede_id=null where id='${r.id}'`); }), 'RS006');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set natureza='bloqueio_manual' where id='${r.id}'`); }), 'RS006');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set hospede_id='${HS.x}' where id='${r.id}'`); }), null, 'trocar de hóspede continua permitido (reclassificação por F21)');
    const d = res({natureza: 'bloqueio_derivado', posicao: 1, hospede_id: undefined, bloqueio_origem_id: r.id});
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(ins('reservas', d)); await c.query(`update public.reservas set bloqueio_origem_id=null where id='${d.id}'`); }), 'RS006');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(ins('reservas', d)); await c.query(`delete from public.reservas where id='${d.id}'`); }), null, 'derivada removível');
    assert.equal(await cod(async c => { await c.query(ins('reservas', r)); await c.query(ins('reservas', d)); await c.query(`delete from public.reservas where id='${r.id}'`); }), 'RS006', 'sem cascata sobre reserva real');
});

test('09 F03/G03: backstop remove só bloqueio_derivado da reserva alterada (cancelar, mover, reduzir pessoas); DEFINER; mantém a regra legada', async () => {
    const f = await um(`select prosecdef d, proconfig::text cfg from pg_proc where proname='limpar_bloqueios_reserva'`); assert.deepEqual([f.d, f.cfg], [true, SP]);
    const r = res({paxs: 6, posicao: 0}); const mk = i => res({natureza: 'bloqueio_derivado', posicao: i, hospede_id: undefined, bloqueio_origem_id: r.id});
    const seed = async c => { await c.query(ins('reservas', r)); for (const i of [1, 2]) await c.query(ins('reservas', mk(i))); await c.query(ins('reservas', res({natureza: 'bloqueio_manual', posicao: 2, original_base: '20:30', hospede_id: undefined}))); };
    const contar = async c => (await um(`select count(*) filter (where natureza='bloqueio_derivado')::int d, count(*) filter (where natureza='bloqueio_manual')::int m, count(*) filter (where natureza='reserva')::int r from public.reservas`));
    for (const [rotulo, sql, esperado] of [
        ['cancelar', `update public.reservas set cancelado_em=now() where id='${r.id}'`, {d: 0, m: 1, r: 1}],
        ['mover de data', `update public.reservas set data='${FUT2}' where id='${r.id}'`, {d: 0, m: 1, r: 1}],
        ['mover de bloco', `update public.reservas set original_base='21:00', horario='21:00' where id='${r.id}'`, {d: 0, m: 1, r: 1}],
        ['reduzir pessoas (6→4: 1 derivada)', `update public.reservas set paxs=4 where id='${r.id}'`, {d: 1, m: 1, r: 1}],
        ['reduzir pessoas (6→2: nenhuma)', `update public.reservas set paxs=2 where id='${r.id}'`, {d: 0, m: 1, r: 1}],
        ['aumentar pessoas: nada removido', `update public.reservas set paxs=8 where id='${r.id}'`, {d: 2, m: 1, r: 1}],
        ['editar observação: nada removido', `update public.reservas set obs='x' where id='${r.id}'`, {d: 2, m: 1, r: 1}]]) {
        const {out, erro} = await tx(async c => { await seed(c); await c.query(sql); return contar(c); }); assert.equal(erro, null, `${rotulo}: ${erro?.message}`); assert.deepEqual(out, esperado, rotulo);
    }
    // com papel de API sem privilégio de DELETE (S2.4) o backstop continuaria funcionando por ser DEFINER
    const {out, erro} = await tx(async c => { await seed(c); await c.query(`revoke delete on public.reservas from authenticated`); await c.query(`set local role authenticated`); await c.query(`select set_config('request.jwt.claim.sub','${U.rec}',true)`);
        await c.query(`update public.reservas set cancelado_em=now() where id='${r.id}'`); await c.query('reset role'); return contar(c); });
    assert.equal(erro, null, erro?.message); assert.deepEqual(out, {d: 0, m: 1, r: 1});
});

test('10 F07/F17/F08: criado_em sempre do servidor; log imutável (UPDATE/DELETE/TRUNCATE) para todos; limpar_logs_antigos sem EXECUTE', async () => {
    const e = await tx(async c => { await c.query(log({criado_em: '2000-01-01T00:00:00Z'})); return um(`select criado_em > now() - interval '1 minute' ok from public.reservas_log`); }); assert.equal(e.out.ok, true);
    assert.equal((await tx(async c => { await c.query(log({criado_em: '2000-01-01T00:00:00Z'})); return um(`select criado_em > now() - interval '1 minute' ok from public.reservas_log`); }, {uid: U.rec, role: 'authenticated'})).out.ok, true);
    for (const sql of [`update public.reservas_log set usuario='x'`, `delete from public.reservas_log`, `truncate public.reservas_log`, `update public.reservas_log set usuario='x' where false`, `delete from public.reservas_log where false`])
        assert.equal(await cod(async c => { await c.query(log()); await c.query(sql); }), 'RS006', sql);
    for (const sql of [`update public.reservas_log set usuario='x'`, `delete from public.reservas_log`, `truncate public.reservas_log`])
        assert.ok(['42501', 'RS006'].includes(await cod(async c => { await c.query(sql); }, {uid: U.ger, role: 'authenticated'})), `API: ${sql}`);
    assert.equal(await cod(c => c.query(`select public.limpar_logs_antigos(24)`)), 'RS006', 'a função existe e é executável pelo proprietário, mas apagar o log é bloqueado por F17 (retenção depende de E-09)');
    assert.equal(await cod(async c => { await c.query(log()); await c.query(`update public.reservas_log set criado_em='2000-01-01'`); }), 'RS006');
    for (const r of [...AUTH, 'public']) assert.equal((await um(`select has_function_privilege('${r}','public.limpar_logs_antigos(int)','EXECUTE') v`)).v, false, r);
    assert.equal(await cod(c => c.query(`select public.limpar_logs_antigos(24)`), {uid: U.ger, role: 'authenticated'}), '42501');
});

test('11 F38/G12/G13: sinais sem dado pessoal, chaves por data e de notificações, mesma transação, ambas as datas ao mover', async () => {
    const cols = (await q(`select column_name from information_schema.columns where table_name='sinais_realtime' and table_schema='public' order by 1`)).map(r => r.column_name);
    assert.deepEqual(cols, ['atualizado_em', 'chave'], 'nenhuma coluna de dado pessoal');
    const chaves = async c => (await q(`select chave from public.sinais_realtime order by 1`, [], c)).map(r => r.chave);
    const r = res({data: FUT});
    assert.deepEqual((await tx(async c => { await c.query(ins('reservas', r)); return chaves(c); })).out, [`reservas:${FUT}`]);
    assert.deepEqual((await tx(async c => { await c.query(ins('reservas', r)); await c.query(`delete from public.sinais_realtime`); await c.query(`update public.reservas set data='${FUT2}' where id='${r.id}'`); return chaves(c); })).out, [`reservas:${FUT}`, `reservas:${FUT2}`].sort());
    assert.deepEqual((await tx(async c => { await c.query(ins('reservas', res({natureza: 'bloqueio_manual', hospede_id: undefined}))); await c.query(`delete from public.sinais_realtime`); await c.query(`delete from public.reservas`); return chaves(c); })).out, [`reservas:${FUT}`]);
    assert.deepEqual((await tx(async c => { await c.query(ins('notificacoes', {texto: 'Nome Pessoal Sintético'})); const k = await chaves(c); const conteudo = await q(`select * from public.sinais_realtime`, [], c); return {k, conteudo}; })).out.k, ['notificacoes']);
    const {out} = await tx(async c => { await c.query(ins('notificacoes', {texto: 'Nome Pessoal Sintético'})); return q(`select * from public.sinais_realtime`, [], c); });
    assert.doesNotMatch(JSON.stringify(out), /Sintético|Hóspede|ABC123|101/);
    // atualizado_em avança no UPSERT; rollback não deixa sinal (mesma transação)
    assert.equal((await tx(async c => { await c.query(ins('notificacoes', {texto: 'x'})); await c.query(`update public.sinais_realtime set atualizado_em='2000-01-01'`); await c.query(ins('notificacoes', {texto: 'y'})); return um(`select atualizado_em > now() - interval '1 minute' ok from public.sinais_realtime`, [], c); })).out.ok, true);
    assert.equal((await um(`select count(*)::int n from public.sinais_realtime`)).n, 0);
    const f = await um(`select prosecdef d, proconfig::text cfg from pg_proc where proname='emitir_sinal_realtime'`); assert.deepEqual([f.d, f.cfg], [true, SP]);
    assert.deepEqual((await q(`select pubname, tablename from pg_publication_tables order by 1,2`)), snapAntes.publicacao, 'P01 não antecipada');
    assert.equal((await tx(c => c.query(ins('reservas', res())), {uid: U.rec, role: 'authenticated'})).erro, null, 'API insere reserva e o sinal (definer) é gravado sem privilégio em sinais_realtime');
    assert.equal(await cod(c => c.query(`select 1 from public.sinais_realtime`), {uid: U.rec, role: 'authenticated'}), '42501', 'T12 continua fechada (política de leitura é da S2.4)');
    // H02: chaves em ISO (reservas:AAAA-MM-DD) independentemente de DateStyle; nenhuma chave duplicada para a mesma data
    for (const estilo of ['ISO, YMD', 'SQL, DMY', 'SQL, MDY', 'German, DMY', 'Postgres, DMY']) {
        const o = await tx(async c => {
            await c.query(`set local datestyle = '${estilo}'`); await c.query(`delete from public.sinais_realtime`);
            const r = res({data: FUT}), b = res({data: FUT, natureza: 'bloqueio_manual', posicao: 1, hospede_id: undefined});
            await c.query(ins('reservas', r)); await c.query(ins('reservas', b));
            await c.query(`set local datestyle = 'German, DMY'`); await c.query(`update public.reservas set obs='x' where id='${r.id}'`);
            await c.query(`set local datestyle = 'SQL, MDY'`); await c.query(`update public.reservas set data='${FUT2}' where id='${r.id}'`);
            await c.query(`set local datestyle = 'Postgres, DMY'`); await c.query(`delete from public.reservas where id='${b.id}'`);
            return (await q(`select chave from public.sinais_realtime order by chave`)).map(x => x.chave);
        });
        assert.equal(o.erro, null, `${estilo}: ${o.erro?.message}`);
        assert.deepEqual(o.out, [`reservas:${FUT}`, `reservas:${FUT2}`], `${estilo}: só chaves ISO, sem duplicatas (inserção, alteração, movimentação e exclusão)`);
        assert.ok(o.out.every(k => /^reservas:\d{4}-\d{2}-\d{2}$/.test(k)));
    }
});

test('12 A09/F05/F33: lido_por uuid[]; identidade só de auth.uid(); idempotente; visibilidade por perfil; concorrência preserva leitores; assinatura legada sem EXECUTE', async () => {
    assert.equal((await um(`select format_type(atttypid, atttypmod) t from pg_attribute where attrelid='public.notificacoes'::regclass and attname='lido_por'`)).t, 'uuid[]');
    assert.equal((await um(`select pg_get_expr(d.adbin, d.adrelid) e from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum where d.adrelid='public.notificacoes'::regclass and a.attname='lido_por'`)).e, "'{}'::uuid[]");
    assert.equal((await um(`select attnotnull n from pg_attribute where attrelid='public.notificacoes'::regclass and attname='lido_por'`)).n, true);
    const n = {nova: randomUUID(), noshow: randomUUID(), pend: randomUUID()};
    const sem = [ins('notificacoes', {id: n.nova, texto: 'Nova reserva — 20:00 — A', tipo_evento: 'nova_reserva'}), ins('notificacoes', {id: n.noshow, texto: 'Cliente não compareceu — 01/01/2027 — 20:00 — B', tipo_evento: 'no_show'}),
        ins('notificacoes', {id: n.pend, texto: 'pendência', tipo_evento: 'chegada_sem_cronometro'})];
    const como = (k, fn) => tx(async c => { for (const s of sem) await c.query(s); return fn(c); }, {uid: U[k], role: 'authenticated'});
    const lerN = async (c) => (await um(`select to_jsonb(public.ler_notificacoes()) r`)).r;
    const esperado = {rec: ['nova_reserva', 'no_show'], ost: ['nova_reserva'], ger: ['nova_reserva', 'no_show', 'chegada_sem_cronometro'], fin: []};
    for (const [k, tipos] of Object.entries(esperado)) {
        const {out, erro} = await como(k, lerN); assert.equal(erro, null, `${k}: ${erro?.message}`);
        assert.deepEqual(out.map(x => x.tipo_evento).sort(), [...tipos].sort(), k);
        for (const x of out) assert.deepEqual(Object.keys(x).sort(), ['criado_em', 'id', 'lido', 'reserva_id', 'resolvido_em', 'resolvido_por', 'texto', 'tipo_evento'], 'sem lido_por de terceiros');
    }
    for (const k of ['sem', 'ina']) assert.equal((await como(k, lerN)).erro?.code, '42501', k);
    assert.equal((await tx(lerN, {role: 'authenticated'})).erro?.code, '42501', 'sem identidade');
    assert.equal(await cod(c => c.query(`select public.ler_notificacoes()`), {role: 'anon'}), '42501');
    // F05
    const marcar = (id) => um(`select public.marcar_notificacao_lida('${id}') r`).then(x => x.r);
    let o = await como('rec', async c => { const a = await marcar(n.nova); const b = await marcar(n.nova); const l = (await lerN(c)).find(x => x.id === n.nova).lido; const arr = await um(`select lido_por::text a from public.notificacoes where id='${n.nova}'`); return {a, b, l, arr: arr.a}; });
    assert.deepEqual([o.out.a, o.out.b, o.out.l, o.out.arr], [true, false, true, `{${U.rec}}`], 'idempotente; usuário aparece uma vez; identidade de auth.uid()');
    o = await como('ost', c => marcar(randomUUID())); assert.equal(o.out, false, 'inexistente: false');
    assert.equal((await como('ost', c => marcar(n.noshow))).erro?.code, '42501', 'osteria não vê no_show');
    assert.equal((await como('rec', c => marcar(n.pend))).erro?.code, '42501', 'recepção não vê pendência');
    assert.equal((await como('fin', c => marcar(n.nova))).erro?.code, '42501'); assert.equal((await como('sem', c => marcar(n.nova))).erro?.code, '42501'); assert.equal((await como('ina', c => marcar(n.nova))).erro?.code, '42501');
    assert.equal((await tx(c => marcar(n.nova), {role: 'authenticated'})).erro?.code, '42501', 'sem auth.uid()');
    assert.equal(await cod(c => c.query(`select public.marcar_notificacao_lida('${n.nova}')`), {role: 'anon'}), '42501');
    // assinatura legada: revogada para todos os papéis de API, estrutura mantida
    for (const r of [...AUTH, 'public']) assert.equal((await um(`select has_function_privilege('${r}','public.marcar_notificacao_lida(uuid,text)','EXECUTE') v`)).v, false, r);
    assert.equal((await um(`select count(*)::int n from pg_proc where proname='marcar_notificacao_lida'`)).n, 2);
    assert.ok(['42501'].includes(await cod(c => c.query(`select public.marcar_notificacao_lida('${n.nova}', 'Fulano')`), {uid: U.rec, role: 'authenticated'})), 'ninguém marca em nome de outro');
    assert.equal((await um(`select count(*)::int n from pg_proc where proname='marcar_notificacao_lida' and pronargs=1 and prosecdef`)).n, 1);
    // concorrência: dois usuários, mesma notificação; a segunda espera a primeira e AMBOS ficam registrados
    const c2 = await H.conectar(banco, 's2-3e-c2', {instrucaoMs: 60000, travaMs: 10000}); const idc = randomUUID();
    try {
        await c.query(ins('notificacoes', {id: idc, texto: 'concorrência', tipo_evento: 'nova_reserva'}));
        await c.query('begin'); await c.query(`select set_config('request.jwt.claim.sub','${U.rec}',true)`); assert.equal((await um(`select public.marcar_notificacao_lida('${idc}') r`)).r, true);
        await c2.query('begin'); await c2.query(`select set_config('request.jwt.claim.sub','${U.ost}',true)`);
        const p = H.liquidar(c2.query(`select public.marcar_notificacao_lida('${idc}') r`));
        await H.esperarBloqueio(obs, c2, p); await c.query('commit'); await p.p; assert.equal(p.ok, true, p.erro?.message); assert.equal(p.res.rows[0].r, true); await c2.query('commit');
        const l = (await um(`select lido_por from public.notificacoes where id='${idc}'`)).lido_por.sort(); assert.deepEqual(l, [U.rec, U.ost].sort(), 'leitores concorrentes preservados');
        // mesmo usuário em duas sessões: uma só entrada
        await c.query('begin'); await c.query(`select set_config('request.jwt.claim.sub','${U.ger}',true)`); await c.query(`select public.marcar_notificacao_lida('${idc}')`);
        await c2.query('begin'); await c2.query(`select set_config('request.jwt.claim.sub','${U.ger}',true)`);
        const p2 = H.liquidar(c2.query(`select public.marcar_notificacao_lida('${idc}') r`)); await H.esperarBloqueio(obs, c2, p2); await c.query('commit'); await p2.p; assert.equal(p2.res.rows[0].r, false); await c2.query('commit');
        assert.equal((await um(`select cardinality(lido_por)::int n from public.notificacoes where id='${idc}'`)).n, 3);
    } finally { try { await c.query('rollback'); } catch {} try { await c2.query('rollback'); } catch {} await c.query(`delete from public.notificacoes where id='${idc}'`); await c2.end(); }
});

test('13 F06/G04: nova_reserva só para reserva real do dia operacional, não cancelada, não room service; texto E-05; uma por reserva; legado coexiste', async () => {
    const f = await um(`select prosecdef d, proconfig::text cfg from pg_proc where proname='notificar_nova_reserva'`); assert.deepEqual([f.d, f.cfg], [true, SP]);
    assert.equal((await um(`select count(*)::int n from pg_trigger where tgname='trg_notificar_nova_reserva'`)).n, 1, 'gatilho legado G04 reaproveitado (um só)');
    const notif = async (c, id) => q(`select texto, tipo_evento, evento_reserva_id::text e, lido_por from public.notificacoes where reserva_id=$1`, [id], c);
    const r = res({data: HOJE, horario: '20:30', original_base: '20:30'});
    let o = (await tx(async c => { await c.query(ins('reservas', r)); return notif(c, r.id); })).out;
    assert.equal(o.length, 1); assert.equal(o[0].texto, 'Nova reserva — 20:30 — Hóspede Sintético'); assert.deepEqual([o[0].tipo_evento, o[0].e, o[0].lido_por], ['nova_reserva', r.id, []]);
    // idempotência: mudar de hóspede no mesmo dia não duplica (I04) nem altera o texto original
    o = (await tx(async c => { await c.query(ins('reservas', r)); await c.query(`update public.reservas set hospede_id='${HS.x}' where id='${r.id}'`); await c.query(`update public.reservas set hospede_id='${HS.h}' where id='${r.id}'`); return notif(c, r.id); })).out;
    assert.equal(o.length, 1); assert.equal(o[0].texto, 'Nova reserva — 20:30 — Hóspede Sintético');
    for (const [rotulo, extra] of [['room service', {hospede_id: HS.rs}], ['dia passado', {data: PASSADO}], ['dia futuro', {data: FUT}], ['cancelada', {cancelado_em: new Date().toISOString()}],
        ['bloqueio manual', {natureza: 'bloqueio_manual', hospede_id: undefined}], ['linha sem cliente', {natureza: 'linha_sem_cliente', bloqueado: false, hospede_id: undefined}]]) {
        const x = res({data: HOJE, horario: '21:00', original_base: '21:00', ...extra});
        assert.equal((await tx(async c => { await c.query(ins('reservas', x)); return um(`select count(*)::int n from public.notificacoes`); })).out.n, 0, rotulo);
    }
    // a falha de inserção NÃO é silenciada (alvo de conflito = I04): outra notificação da reserva (tipo diferente) + índice legado propaga 23505
    const e = await tx(async c => { const x = res({data: HOJE, horario: '22:00', original_base: '22:00'}); await c.query(ins('reservas', {...x, hospede_id: HS.x, tipo_cliente: 'externo', cancelado_em: new Date().toISOString()}));
        await c.query(ins('notificacoes', {texto: 'prévia', reserva_id: x.id, tipo_evento: 'no_show'})); await c.query(`update public.reservas set cancelado_em=null, hospede_id='${HS.h}' where id='${x.id}'`); });
    assert.equal(e.erro?.code, '23505'); assert.equal(e.erro?.constraint, 'notificacoes_reserva_unica', 'conflito do índice legado propaga (não é silenciado)');
});

test('14 F18 e o índice legado: função criada, G09 NÃO ativado; impedimento demonstrado em transação descartável e comportamento isolado correto', async () => {
    assert.equal((await um(`select count(*)::int n from pg_proc where proname='notificar_no_show' and prosecdef and proconfig=array['search_path=""']`)).n, 1);
    assert.equal((await um(`select count(*)::int n from pg_trigger where not tgisinternal and tgfoid='public.notificar_no_show'::regproc`)).n, 0, 'G09 não existe');
    assert.equal((await um(`select count(*)::int n from pg_indexes where indexname='notificacoes_reserva_unica'`)).n, 1, 'índice legado mantido (S2-D25)');
    const G09 = `create trigger trg_g09_teste after update of status_recepcao on public.reservas for each row execute function public.notificar_no_show()`;
    const mk = (o = {}) => res({data: HOJE, horario: '20:00', original_base: '20:00', pagamento: 'pendente', deposito_retido: false, ...o});
    const noshow = id => `update public.reservas set status_recepcao='no_show', no_show_em=now() where id='${id}'`;
    // (a) impedimento: reserva do dia já tem nova_reserva; no_show conflita com o índice legado -> erro PROPAGADO, sem silêncio e sem efeito na reserva
    let r = mk();
    const a = await tx(async c => {
        await c.query(G09); await c.query(ins('reservas', r)); await c.query('savepoint s'); let erro = null;
        try { await c.query(noshow(r.id)); } catch (e) { erro = e; }
        await c.query('rollback to savepoint s');
        return {erro: erro && {code: erro.code, constraint: erro.constraint}, estado: await um(`select status_recepcao s from public.reservas where id='${r.id}'`), n: (await q(`select tipo_evento from public.notificacoes order by 1`)).map(x => x.tipo_evento)};
    });
    assert.deepEqual(a.out.erro, {code: '23505', constraint: 'notificacoes_reserva_unica'}); assert.equal(a.out.estado.s, 'aguardando'); assert.deepEqual(a.out.n, ['nova_reserva']);
    // (b) isolado: removendo o índice legado e o gatilho legado SÓ dentro da transação descartável, F18 funciona integralmente
    const b = await tx(async c => {
        await c.query(`drop trigger trg_identificar_evento_notificacao on public.notificacoes`); await c.query(`drop index public.notificacoes_reserva_unica`); await c.query(G09);
        await c.query(ins('reservas', r)); await c.query(noshow(r.id)); const apos = await q(`select tipo_evento, texto from public.notificacoes order by tipo_evento`);
        await c.query(`update public.reservas set status_recepcao='aguardando', no_show_em=null where id='${r.id}'`); await c.query(noshow(r.id));
        const idem = (await um(`select count(*)::int n from public.notificacoes where tipo_evento='no_show'`)).n;
        const fin = await um(`select pagamento, deposito_retido from public.reservas where id='${r.id}'`);
        return {apos, idem, fin};
    });
    assert.equal(b.erro, null, b.erro?.message);
    assert.deepEqual(b.out.apos.map(x => x.tipo_evento), ['no_show', 'nova_reserva'], 'criação preservada com o no_show (I04 por tipo)');
    assert.equal(b.out.apos.find(x => x.tipo_evento === 'no_show').texto, `Cliente não compareceu — ${HOJE.slice(8, 10)}/${HOJE.slice(5, 7)}/${HOJE.slice(0, 4)} — 20:00 — Hóspede Sintético`);
    assert.equal(b.out.idem, 1, 'uma no_show por reserva, mesmo após reversão e novo no_show'); assert.deepEqual(b.out.fin, {pagamento: 'pendente', deposito_retido: false}, 'nunca toca colunas financeiras');
    // (c) sem notificação prévia (reserva de dia passado) F18 funciona mesmo com o índice legado
    r = mk({data: PASSADO});
    const cc = await tx(async c => { await c.query(G09); await c.query(ins('reservas', r)); await c.query(noshow(r.id)); return q(`select tipo_evento from public.notificacoes`); }); assert.equal(cc.erro, null); assert.deepEqual(cc.out.map(x => x.tipo_evento), ['no_show']);
    // (d) room service/sem nome: sem efeito colateral
    r = mk({hospede_id: HS.rs, data: PASSADO});
    assert.equal((await tx(async c => { await c.query(G09); await c.query(ins('reservas', r)); await c.query(`update public.reservas set status_recepcao='chegou' where id='${r.id}'`); return um(`select count(*)::int n from public.notificacoes`); })).out.n, 0);
});

test('15 F32: colunas e linhas por perfil (matriz 8.3), janelas, conflito_mesa, pendência de chegada, filtro e erros', async () => {
    const hoje = res({data: HOJE, posicao: 0, mesa_identificador: '1', obs: 'obs recepção', avulsa: 'av', menu_degustacao: true, pagamento: 'pago', deposito_retido: true});
    const dup = res({data: HOJE, posicao: 1, mesa_identificador: '1', hospede_id: HS.x});
    const roomHoje = res({data: HOJE, hospede_id: HS.rs, posicao: 6, mesa_identificador: 'ROOM'});
    const curso = res({data: PASSADO, posicao: 0, status_recepcao: 'chegou', inicio_mesa: new Date(Date.now() - 600000).toISOString(), mesa_identificador: '2'});
    const fim = res({data: PASSADO, posicao: 1, status_recepcao: 'chegou', inicio_mesa: new Date(Date.now() - 1200000).toISOString(), fim_mesa: new Date(Date.now() - 600000).toISOString()});
    const aguard = res({data: PASSADO, posicao: 2});
    const pend = res({data: PASSADO, original_base: '21:00', horario: '21:00', posicao: 0, status_recepcao: 'chegou'});
    const pendRes = res({data: PASSADO, original_base: '21:00', horario: '21:00', posicao: 1, status_recepcao: 'chegou'});
    const futuro = res({data: FUT, posicao: 0});
    const bloq = res({data: HOJE, natureza: 'bloqueio_manual', posicao: 2, original_base: '21:30', horario: '21:30', hospede_id: undefined});
    const fx = async c => { for (const x of [hoje, dup, roomHoje, curso, fim, aguard, pend, pendRes, futuro, bloq]) await c.query(ins('reservas', x));
        await c.query(`insert into public.notificacoes(texto, reserva_id, tipo_evento, resolvido_em, resolvido_por_id, resolvido_por) values ('r', '${pendRes.id}', 'chegada_sem_cronometro', now(), '${U.ger}', 'Usuário ger')`); };
    const chamar = async (k, de = PASSADO, ate = FUT, filtro = null) => (await tx(async c => { const sub = (await um(`select current_setting('request.jwt.claim.sub', true) s`, [], c)).s; await c.query('reset role'); await c.query(`select set_config('request.jwt.claim.sub', '', true)`); await fx(c); await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]); await c.query('set local role authenticated'); return ler(de, ate, filtro); }, {uid: U[k], role: 'authenticated'}));
    const idsDe = a => new Set(a.map(x => x.id));
    const K_FIN = ['cancelado_em', 'chd', 'data', 'hospede', 'horario', 'id', 'pagamento', 'paxs', 'status_recepcao'].sort();
    const K_OST = ['chd', 'conflito_mesa', 'data', 'fim_mesa', 'hospede', 'horario', 'id', 'inicio_mesa', 'mesa_identificador', 'obs', 'obs_atendimento', 'original_base', 'paxs', 'posicao', 'status_recepcao', 'versao'].sort();
    const K_REC = ['atualizado_em', 'avulsa', 'bloqueado', 'bloqueio_origem_id', 'cancelado_em', 'chd', 'confiavel_para_tempo', 'conflito_mesa', 'criado_em', 'data', 'deposito_retido', 'fim_mesa', 'fora_grade_roomservice', 'hospede', 'hospede_id', 'horario',
        'id', 'inicio_mesa', 'menu_degustacao', 'mesa_identificador', 'natureza', 'no_show_em', 'obs', 'obs_atendimento', 'original_base', 'origem_dados', 'pagamento', 'paxs', 'posicao', 'somente_hospedes', 'status_recepcao', 'tipo_cliente', 'versao'].sort();
    // gerência
    let o = await chamar('ger'); assert.equal(o.erro, null, o.erro?.message);
    assert.equal(o.out.length, 10, 'todas as linhas da janela'); assert.deepEqual(chavesDe(o.out)[0], [...K_REC, 'pendencia_chegada_sem_cronometro'].sort());
    const porId = Object.fromEntries(o.out.map(x => [x.id, x]));
    assert.equal(porId[pend.id].pendencia_chegada_sem_cronometro, true); assert.equal(porId[pendRes.id].pendencia_chegada_sem_cronometro, false, 'resolvida por F13: sai da pendência');
    assert.equal(porId[hoje.id].pendencia_chegada_sem_cronometro, false); assert.equal(porId[curso.id].pendencia_chegada_sem_cronometro, false); assert.equal(porId[roomHoje.id].pendencia_chegada_sem_cronometro, false);
    assert.deepEqual([porId[hoje.id].conflito_mesa, porId[dup.id].conflito_mesa, porId[roomHoje.id].conflito_mesa, porId[curso.id].conflito_mesa], [true, true, false, false]);
    assert.deepEqual(porId[hoje.id].hospede, {id: HS.h, nome: 'Hóspede Sintético', apto: '101', telefone: '+55 00 00000-0000', codigo_reserva: 'ABC123', tipo: 'hospede'});
    assert.deepEqual(o.out.map(x => x.data), [...o.out.map(x => x.data)].sort(), 'ordenado por data');
    o = await chamar('ger', PASSADO, FUT, 'pendencias_chegada'); assert.deepEqual(o.out.map(x => x.id), [pend.id], 'só a pendência (sem duplicação)');
    // recepção: tudo, sem a sinalização da gerência
    o = await chamar('rec'); assert.equal(o.out.length, 10); assert.deepEqual(chavesDe(o.out)[0], K_REC); assert.equal(porId[hoje.id].pagamento, 'pago');
    assert.equal((await chamar('rec', PASSADO, FUT, 'pendencias_chegada')).erro?.code, '42501', 'filtro só da gerência');
    // financeiro: só reservas reais, sem obs/telefone
    o = await chamar('fin'); assert.equal(o.erro, null, o.erro?.message); assert.equal(o.out.length, 9, 'bloqueio fora'); assert.deepEqual(chavesDe(o.out)[0], K_FIN); assert.ok(!idsDe(o.out).has(bloq.id));
    assert.deepEqual(Object.keys(o.out[0].hospede).sort(), ['apto', 'codigo_reserva', 'id', 'nome', 'tipo']); assert.doesNotMatch(JSON.stringify(o.out), /telefone|obs recepção|deposito/);
    // osteria: hoje+ e em curso; sem dados financeiros
    o = await chamar('ost'); assert.deepEqual(idsDe(o.out), new Set([hoje.id, dup.id, roomHoje.id, futuro.id, curso.id]), 'reservas reais não canceladas, hoje+ e atendimento em curso (sem bloqueios); histórico concluído/aguardando/pendência: não');
    assert.deepEqual(chavesDe(o.out)[0], K_OST); assert.deepEqual(Object.keys(o.out[0].hospede).sort(), ['apto', 'nome', 'tipo']); assert.doesNotMatch(JSON.stringify(o.out), /pagamento|deposito|avulsa|menu_degustacao|telefone|codigo_reserva/);
    assert.equal(o.out.find(x => x.id === hoje.id).obs, 'obs recepção');
    // adendo H06: versao disponível (controle de concorrência de F14a–c) e filtro de linhas da Osteria
    assert.equal(o.out.find(x => x.id === hoje.id).versao, 1); assert.ok(o.out.every(x => typeof x.versao === 'number' || typeof x.versao === 'string'));
    {
        const canc = res({data: HOJE, posicao: 3, horario: '20:00', cancelado_em: new Date().toISOString()});
        const semCli = res({data: HOJE, natureza: 'linha_sem_cliente', posicao: 4, bloqueado: false, hospede_id: undefined});
        const cursoCanc = res({data: PASSADO, posicao: 5, status_recepcao: 'chegou', inicio_mesa: new Date(Date.now() - 600000).toISOString(), cancelado_em: new Date().toISOString()});
        const x = await tx(async c => { const sub = (await um(`select current_setting('request.jwt.claim.sub', true) s`, [], c)).s; await c.query('reset role'); await c.query(`select set_config('request.jwt.claim.sub', '', true)`); await fx(c);
            for (const r of [canc, semCli, cursoCanc]) await c.query(ins('reservas', r)); await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]); await c.query('set local role authenticated'); return ler(PASSADO, FUT, null); }, {uid: U.ost, role: 'authenticated'});
        assert.equal(x.erro, null, x.erro?.message); const ids = idsDe(x.out);
        for (const r of [canc, semCli, cursoCanc, bloq]) assert.ok(!ids.has(r.id), `Osteria não vê ${r.natureza}/${r.cancelado_em ? 'cancelada' : 'ativa'}`);
        assert.deepEqual(ids, new Set([hoje.id, dup.id, roomHoje.id, futuro.id, curso.id]), 'somente reservas reais não canceladas na janela, incluindo atendimento em curso');
        const g = await tx(async c => { const sub = (await um(`select current_setting('request.jwt.claim.sub', true) s`, [], c)).s; await c.query('reset role'); await c.query(`select set_config('request.jwt.claim.sub', '', true)`); await fx(c); await c.query(ins('reservas', canc));
            await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [sub]); await c.query('set local role authenticated'); return ler(PASSADO, FUT, null); }, {uid: U.rec, role: 'authenticated'});
        assert.ok(idsDe(g.out).has(canc.id) && idsDe(g.out).has(bloq.id), 'recepção continua vendo canceladas e bloqueios (filtro só da Osteria)');
    }
    // janela do pedido restringe
    o = await chamar('ger', HOJE, HOJE); assert.equal(o.out.length, 4);
    // erros e identidades sem acesso
    for (const k of ['sem', 'ina']) assert.equal((await chamar(k)).erro?.code, '42501', k);
    assert.equal((await tx(() => ler(PASSADO, FUT), {role: 'authenticated'})).erro?.code, '42501'); assert.equal((await tx(() => ler(PASSADO, FUT), {role: 'anon'})).erro?.code, '42501');
    for (const [de, ate, fl] of [[FUT, PASSADO, null], [null, FUT, null], [PASSADO, null, null], [PASSADO, FUT, 'todos']]) assert.equal((await tx(() => ler(de, ate, fl), {uid: U.ger, role: 'authenticated'})).erro?.code, '22023');
    // acesso direto continua o legado (fechamento é S2.4), mas a função não aceita nome de coluna do chamador
    assert.equal((await um(`select pronargs n from pg_proc where proname='ler_reservas'`)).n, 3);
    assert.equal((await um(`select count(*)::int n from pg_proc where proname='ler_reservas' and provolatile='v' and prosecdef and proconfig=array['search_path=""']`)).n, 1);
});

test('16 F39/F40: só gerência; F39 nunca devolve o token; limites e intervalos; F40 reaproveita V05 e não audita a leitura', async () => {
    const ex = [randomUUID(), randomUUID()];
    const sem = async c => { await c.query('reset role'); for (const [i, id] of ex.entries()) await c.query(ins('execucoes_rotina', {id, rotina: 'fechar_no_shows', referencia: HOJE, tentativa: i + 1, status: i ? 'concluida' : 'falha', posse_ate: new Date(Date.now() + 60000).toISOString(), detalhe: 'sem dado pessoal'})); ; await c.query('set local role authenticated'); };
    let o = await tx(async c => { await sem(c); return (await um(`select to_jsonb(array(select to_jsonb(x) from public.consultar_execucoes(50) x)) r`)).r; }, {uid: U.ger, role: 'authenticated'});
    assert.equal(o.erro, null, o.erro?.message); assert.equal(o.out.length, 2); assert.ok(!JSON.stringify(o.out).includes('token')); assert.deepEqual(Object.keys(o.out[0]).sort(),
        ['anterior_id', 'concluido_em', 'detalhe', 'id', 'iniciado_em', 'posse_ate', 'quantidade', 'quantidade_pendencias', 'referencia', 'rotina', 'status', 'tentativa']);
    assert.equal((await tx(async c => { await sem(c); return (await um(`select count(*)::int n from public.consultar_execucoes(1)`)).n; }, {uid: U.ger, role: 'authenticated'})).out, 1);
    for (const k of ['rec', 'ost', 'fin', 'sem', 'ina']) assert.equal((await tx(c => c.query(`select * from public.consultar_execucoes()`), {uid: U[k], role: 'authenticated'})).erro?.code, '42501', k);
    for (const l of [0, 201, null]) assert.equal((await tx(c => c.query(`select * from public.consultar_execucoes($1)`, [l]), {uid: U.ger, role: 'authenticated'})).erro?.code, '22023', String(l));
    assert.equal(await cod(c => c.query(`select * from public.consultar_execucoes()`), {role: 'anon'}), '42501');
    assert.equal((await um(`select has_table_privilege('authenticated','public.execucoes_rotina','SELECT') v`)).v, false, 'tabela continua fechada');
    // F40
    const r = randomUUID();
    const prep = async c => { await c.query(log({reserva_id: r, acao: 'CRIAR', dados_depois: JSON.stringify({data: HOJE, horario: '20:00', nomes: 'Nome Sintético', apto: '101'})}));
        await c.query(log({acao: 'CONFIG'})); await c.query(log({reserva_id: r, acao: 'EDITAR', dados_depois: JSON.stringify({data: HOJE, nomes: 'Nome Sintético'})})); };
    const f40 = (c, ...a) => um(`select to_jsonb(array(select to_jsonb(x) from public.consultar_log($1::date,$2::date,$3,$4::uuid,$5) x)) r`, a).then(x => x.r);
    o = await tx(async c => { await prep(c); const antes = (await um(`select count(*)::int n from public.reservas_log`)).n; const todos = await f40(c, HOJE, HOJE, null, null, 200); const acao = await f40(c, HOJE, HOJE, 'EDITAR', null, 200);
        const res_ = await f40(c, HOJE, HOJE, null, r, 200); const lim = await f40(c, HOJE, HOJE, null, null, 1); const fora = await f40(c, PASSADO, PASSADO, null, null, 200); const depois = (await um(`select count(*)::int n from public.reservas_log`)).n; return {antes, todos, acao, res_, lim, fora, depois}; }, {uid: U.ger, role: 'authenticated'});
    assert.equal(o.erro, null, o.erro?.message); assert.deepEqual([o.out.todos.length, o.out.acao.length, o.out.res_.length, o.out.lim.length, o.out.fora.length], [3, 1, 2, 1, 0]);
    assert.deepEqual(Object.keys(o.out.todos[0]).sort(), ['acao', 'apto', 'campos_alterados', 'chd', 'codigo_reserva', 'criado_em', 'data_alteracao', 'data_reserva', 'hora_alteracao', 'horario', 'id', 'mesa', 'nomes', 'obs', 'paxs', 'reserva_id', 'tipo', 'usuario', 'usuario_id']);
    assert.equal(o.out.antes, o.out.depois, 'a consulta não grava CONSULTA_LOG (decisão do proprietário pendente)');
    for (const k of ['rec', 'ost', 'fin', 'sem', 'ina']) assert.equal((await tx(c => f40(c, HOJE, HOJE, null, null, 10), {uid: U[k], role: 'authenticated'})).erro?.code, '42501', k);
    for (const a of [[HOJE, new Date(Date.parse(HOJE) + 100 * 864e5).toISOString().slice(0, 10), null, null, 10], [FUT, HOJE, null, null, 10], [HOJE, HOJE, 'INVENTADA', null, 10], [HOJE, HOJE, null, null, 0], [HOJE, HOJE, null, null, 501], [null, HOJE, null, null, 10]])
        assert.equal((await tx(c => f40(c, ...a), {uid: U.ger, role: 'authenticated'})).erro?.code, '22023', JSON.stringify(a));
    assert.equal((await tx(c => f40(c, PASSADO, HOJE, 'CORRECAO', null, 500), {uid: U.ger, role: 'authenticated'})).erro, null, 'ação CORRECAO válida; intervalo curto aceito');
    assert.equal((await tx(c => f40(c, HOJE, new Date(new Date(HOJE).getTime() + 93 * 86400000).toISOString().slice(0, 10), null, null, 10), {uid: U.ger, role: 'authenticated'})).erro, null, '93 dias aceitos');
    assert.equal(await cod(c => c.query(`select * from public.consultar_log(current_date, current_date)`), {role: 'anon'}), '42501');
});

test('17 F30: travas na ordem determinística, exclusão mútua, compartilhada×exclusiva, RS009, RS013 (origem alterada), RS001, interna sem API', async () => {
    const c2 = await H.conectar(banco, 's2-3e-c2', {instrucaoMs: 60000, travaMs: 10000});
    const D1 = '2031-05-10', D2 = '2031-05-11';
    const trav = (cli, d, extra = '') => cli.query(`select public.f30_adquirir_travas(array[${d.map(x => `'${x}'::date`).join(',')}]${extra})`);
    try {
        // exclusão mútua por dia
        await c.query('begin'); await trav(c, [D1]);
        await c2.query('begin'); let p = H.liquidar(trav(c2, [D1])); assert.equal(await H.esperarBloqueio(obs, c2, p), 'advisory'); await c.query('commit'); await p.p; assert.equal(p.ok, true, p.erro?.message); await c2.query('commit');
        // H01: identidade da trava independe do DateStyle da sessão: a mesma data disputa a mesma trava; datas diferentes seguem independentes
        for (const [ea, eb] of [['SQL, DMY', 'German, DMY'], ['ISO, YMD', 'Postgres, MDY']]) {
            await c.query(`set datestyle = '${ea}'`); await c2.query(`set datestyle = '${eb}'`);
            await c.query('begin'); await trav(c, [D1]);
            await c2.query('begin'); await trav(c2, [D2]);   // data diferente: não espera
            p = H.liquidar(trav(c2, [D1])); assert.equal(await H.esperarBloqueio(obs, c2, p), 'advisory', `${ea} × ${eb}: a mesma data disputa a mesma trava`);
            await c.query('commit'); await p.p; assert.equal(p.ok, true, p.erro?.message); await c2.query('commit');
        }
        await c.query(`reset datestyle`); await c2.query(`reset datestyle`);
        assert.doesNotMatch((await um(`select prosrc from pg_proc where proname='f30_adquirir_travas'`)).prosrc, /d::text/, 'sem conversão de data dependente da sessão');
        // dias diferentes e global compartilhada: sem bloqueio
        await c.query('begin'); await trav(c, [D1]); await c2.query('begin'); await trav(c2, [D2]); await c.query('commit'); await c2.query('commit');
        // global EXCLUSIVA espera as compartilhadas e vice-versa
        await c.query('begin'); await trav(c, [D1]); await c2.query('begin'); p = H.liquidar(c2.query(`select public.f30_adquirir_travas('{}', '{}', '{}', true)`)); assert.equal(await H.esperarBloqueio(obs, c2, p), 'advisory'); await c.query('commit'); await p.p; assert.equal(p.ok, true);
        const p3 = H.liquidar(c.query(`select public.f30_adquirir_travas(array['${D1}'::date])`)); assert.equal(await H.esperarBloqueio(obs, c, p3), 'advisory'); await c2.query('commit'); await p3.p; await c.query('commit');
        // ordem determinística: ordens de pedido opostas não geram deadlock (rodadas repetidas)
        for (let i = 0; i < 8; i++) {
            await c.query('begin'); await c2.query('begin');
            const a = H.liquidar(c.query(`select public.f30_adquirir_travas(array['${D2}','${D1}']::date[], array['2','1'])`)); const b = H.liquidar(c2.query(`select public.f30_adquirir_travas(array['${D1}','${D2}']::date[], array['1','2'])`));
            await Promise.all([a.p, b.p].map(x => Promise.race([x, new Promise(r => setTimeout(r, 400))]))); // um deles conclui; o outro espera
            const esp = [a, b].find(x => !x.fim); if (esp) { const quem = esp === a ? c : c2; const outro = esp === a ? c2 : c; await outro.query('commit'); await esp.p; assert.equal(esp.ok, true, esp.erro?.message); await quem.query('commit'); } else { await c.query('commit'); await c2.query('commit'); }
            assert.ok(a.ok && b.ok, `rodada ${i}: ${a.erro?.message ?? ''}${b.erro?.message ?? ''}`);
        }
        // RS009: nenhum nível acima de READ COMMITTED
        for (const nivel of ['repeatable read', 'serializable']) {
            await c.query(`begin isolation level ${nivel}`); let e = null; try { await trav(c, [D1]); } catch (x) { e = x; } await c.query('rollback'); assert.equal(e?.code, 'RS009', nivel);
        }
        let e = null; await c.query(`begin isolation level repeatable read`); try { await c.query(`select * from public.rotina_abrir('${HOJE}')`); } catch (x) { e = x; } await c.query('rollback'); assert.equal(e?.code, 'RS009', 'F11a também');
        // leitura posterior à trava vê o confirmado (READ COMMITTED, funções VOLATILE)
        const R = res({data: D1, posicao: 0}); await c.query(ins('reservas', R));
        await c.query('begin'); await trav(c, [D1]); await c2.query('begin'); p = H.liquidar(c2.query(`select public.f30_adquirir_travas(array['${D1}'::date])`)); await H.esperarBloqueio(obs, c2, p);
        await c.query(`update public.reservas set obs='confirmado' where id='${R.id}'`); await c.query('commit'); await p.p; assert.equal((await um(`select obs from public.reservas where id='${R.id}'`, [], c2)).obs, 'confirmado'); await c2.query('commit');
        // F30 travar_reserva: sucesso devolve a linha travada (FOR UPDATE); RS001 por versão; reserva inexistente
        await c.query('begin'); const ok = await um(`select (public.f30_travar_reserva('${R.id}', 2)).versao::text v`); assert.equal(ok.v, '2');
        await c2.query('begin'); e = null; try { await c2.query(`select 1 from public.reservas where id='${R.id}' for update nowait`); } catch (x) { e = x; } await c2.query('rollback'); assert.equal(e?.code, '55P03', 'linha travada');
        await c.query('rollback');
        assert.equal(await cod(c => c.query(`select public.f30_travar_reserva('${R.id}', 99)`)), 'RS001'); assert.equal(await cod(c => c.query(`select public.f30_travar_reserva('${randomUUID()}', 1)`)), 'P0002');
        // RS013: a reserva muda de data ENQUANTO a função espera a trava do dia de origem
        await c2.query('begin'); await trav(c2, [D1]); await c2.query(`update public.reservas set data='${D2}' where id='${R.id}'`);
        const pr = H.liquidar(c.query(`select public.f30_travar_reserva('${R.id}', 2)`)); await H.esperarBloqueio(obs, c, pr); await c2.query('commit'); await pr.p;
        assert.equal(pr.ok, false); assert.equal(pr.erro?.code, 'RS013', pr.erro?.message);
        // reiniciando a chamada inteira, termina com resultado consistente
        assert.equal((await um(`select (public.f30_travar_reserva('${R.id}', 3)).data::text d`)).d, D2);
        // mesas em ordem e config
        await c.query('begin'); await c.query(`select public.f30_adquirir_travas(array['${D1}'::date], array['2','1'], '{}', false, array['config_dia','horarios_servico','config_sistema','mesas'])`); await c.query('commit');
        assert.equal(await cod(c => c.query(`select public.f30_adquirir_travas('{}', '{}', '{}', false, array['inexistente'])`)), '22023');
        await c.query(`delete from public.sinais_realtime`); await c.query(`set session_replication_role = replica`); await c.query(`delete from public.reservas where id='${R.id}'`); await c.query(`set session_replication_role = origin`);
    } finally { for (const x of [c, c2]) { try { await x.query('rollback'); } catch {} } try { await c.query(`set session_replication_role = origin`); } catch {} await c2.end(); }
    // interna: nenhum papel de API executa; nenhum marcador de sessão é consultado
    for (const f of ['f30_adquirir_travas(date[],text[],uuid[],boolean,text[])', 'f30_travar_reserva(uuid,bigint,date[],text[],text[],boolean)', 'emitir_sinal_realtime()'])
        for (const r of [...AUTH, 'public']) assert.equal((await um(`select has_function_privilege('${r}','public.${f}','EXECUTE') v`)).v, false, `${f} ${r}`);
    assert.equal(await cod(c => c.query(`select public.f30_adquirir_travas()`), {uid: U.ger, role: 'authenticated'}), '42501');
    const fontes = (await q(`select prosrc from pg_proc where pronamespace='public'::regnamespace and proname like 'f30%'`)).map(r => r.prosrc).join('\n'); assert.doesNotMatch(fontes, /travas_ok|current_setting\('rs\./);
    assert.deepEqual((await q(`select provolatile v, prosecdef d from pg_proc where proname like 'f30%'`)).map(r => `${r.v}${r.d}`), ['vtrue', 'vtrue']);
    assert.equal((await um(`select count(*)::int n from pg_proc where proname like 'f30%' and prolang = (select oid from pg_language where lanname='plpgsql')`)).n, 2, 'PL/pgSQL, nunca LANGUAGE sql');
});

test('18 F11a/F11c: abertura e posse, recuperação, ocupada, nada a fazer (sem retorno antecipado quando há elegíveis), falha persistida, token, papel mínimo', async () => {
    const role = 'rotina_no_show';
    const abrir = async (c, d = HOJE) => { const r = await um(`select * from public.rotina_abrir($1::date)`, [d], c); return r; };
    const exec = c => q(`select * from public.execucoes_rotina order by iniciado_em, tentativa`, [], c);
    // 1. vazio: abre; segunda chamada: ocupada
    let {out, erro} = await tx(async c => { const a = await abrir(c); const b = await abrir(c); return {a, b, e: await exec(c)}; }, {role});
    assert.equal(erro?.code, '42501', 'rotina_no_show NÃO lê tabelas (a leitura de verificação abaixo é do proprietário)');
    ({out, erro} = await tx(async c => { await c.query(`set local role ${role}`); const a = await abrir(c); const b = await abrir(c); await c.query('reset role'); return {a, b, e: await exec(c)}; }));
    assert.equal(erro, null, erro?.message); assert.equal(out.a.resultado, 'aberta'); assert.match(out.a.token, /^[0-9a-f-]{36}$/); assert.deepEqual([out.b.resultado, out.b.execucao_id, out.b.token], ['ocupada', null, null]);
    assert.equal(out.e.length, 1); assert.deepEqual([out.e[0].status, out.e[0].tentativa, out.e[0].anterior_id, out.e[0].referencia.toISOString().slice(0, 10) === HOJE, out.e[0].rotina], ['em_andamento', 1, null, true, 'fechar_no_shows']);
    assert.equal(out.e[0].token, out.a.token); assert.equal(out.e[0].id, out.a.execucao_id);
    assert.equal(Math.round((out.e[0].posse_ate - out.e[0].iniciado_em) / 60000), 10, 'posse de 10 minutos');
    // 2. posse vencida: abandona e sucede (tentativa+1, anterior_id); só uma ativa
    ({out, erro} = await tx(async c => { const a = await abrir(c); await c.query(`update public.execucoes_rotina set posse_ate = now() - interval '1 second'`); const b = await abrir(c); return {a, b, e: await exec(c)}; }));
    assert.equal(erro, null, erro?.message); assert.equal(out.b.resultado, 'aberta'); assert.deepEqual(out.e.map(x => [x.status, x.tentativa]), [['abandonada', 1], ['em_andamento', 2]]); assert.equal(out.e[1].anterior_id, out.e[0].id); assert.notEqual(out.a.token, out.b.token);
    // 3. nada a fazer: zero elegíveis/pendências e já existe concluída da referência; nada é registrado
    const concl = c => c.query(ins('execucoes_rotina', {rotina: 'fechar_no_shows', referencia: HOJE, status: 'concluida', posse_ate: new Date().toISOString(), quantidade: 0, quantidade_pendencias: 0, concluido_em: new Date().toISOString()}));
    ({out, erro} = await tx(async c => { await concl(c); const a = await abrir(c); return {a, n: (await exec(c)).length}; })); assert.deepEqual([out.a.resultado, out.n], ['nada_a_fazer', 1]);
    ({out} = await tx(async c => { await concl(c); return abrir(c, PASSADO); })); assert.equal(out.resultado, 'aberta', 'concluída de OUTRA referência não conta');
    // 4. elegíveis e pendências: SEMPRE abre (sem retorno antecipado)
    const base = {data: PASSADO, original_base: '20:00', horario: '20:00'};
    const casos = [['elegível (aguardando, data anterior)', [res({...base})], 'aberta'], ['hoje não é elegível', [res({data: HOJE})], 'nada_a_fazer'], ['cancelada', [res({...base, cancelado_em: new Date().toISOString()})], 'nada_a_fazer'],
        ['bloqueio', [res({...base, natureza: 'bloqueio_manual', hospede_id: undefined})], 'nada_a_fazer'], ['chegou (sem cronômetro) = pendência não sinalizada', [res({...base, status_recepcao: 'chegou'})], 'aberta'],
        ['atendimento iniciado', [res({...base, status_recepcao: 'chegou', inicio_mesa: new Date().toISOString()})], 'nada_a_fazer'], ['room service', [res({...base, hospede_id: HS.rs})], 'nada_a_fazer'],
        ['mesa ROOM', [res({...base, mesa_identificador: 'ROOM'})], 'nada_a_fazer'], ['já no_show', [res({...base, status_recepcao: 'no_show', no_show_em: new Date().toISOString()})], 'nada_a_fazer']];
    for (const [rotulo, rs, esperado] of casos) {
        ({out, erro} = await tx(async c => { await concl(c); for (const x of rs) { if (x.mesa_identificador === 'ROOM') await c.query(`insert into public.mesas(identificador, tipo) values ('ROOM','room_service') on conflict do nothing`); await c.query(ins('reservas', x)); } return abrir(c); }));
        assert.equal(erro, null, `${rotulo}: ${erro?.message}`); assert.equal(out.resultado, esperado, rotulo);
    }
    ({out} = await tx(async c => { await concl(c); const x = res({...base, status_recepcao: 'chegou'}); await c.query(ins('reservas', x)); await c.query(`insert into public.notificacoes(texto, reserva_id, tipo_evento) values ('p','${x.id}','chegada_sem_cronometro')`); return abrir(c); }));
    assert.equal(out.resultado, 'nada_a_fazer', 'pendência já sinalizada não reabre a rotina');
    // H04: a elegibilidade é data < dia_operacional(); a referência (anterior) só identifica a execução
    ({out, erro} = await tx(async c => { await concl(c); await c.query(ins('execucoes_rotina', {rotina: 'fechar_no_shows', referencia: PASSADO, status: 'concluida', posse_ate: new Date().toISOString(), quantidade: 0, quantidade_pendencias: 0, concluido_em: new Date().toISOString()}));
        await c.query(ins('reservas', res({...base}))); const a = await abrir(c, PASSADO); const e = (await exec(c)).filter(x => x.status === 'em_andamento'); return {a, e}; }));
    assert.equal(erro, null, erro?.message); assert.equal(out.a.resultado, 'aberta', 'elegível não é ignorado com referência anterior mesmo havendo concluída dessa referência');
    assert.equal(out.e[0].referencia.toISOString().slice(0, 10), PASSADO, 'a referência continua sendo a identificação da execução');
    ({out} = await tx(async c => { await c.query(`delete from public.reservas`); await concl(c); const x = res({...base, status_recepcao: 'chegou'}); await c.query(ins('reservas', x)); return abrir(c, PASSADO); }));
    assert.equal(out.resultado, 'aberta', 'pendência de dia anterior à data operacional também abre, qualquer que seja a referência');
    // 5. F11a não altera reservas, notificações nem log
    ({out} = await tx(async c => { const rb = res(base); await c.query(ins('reservas', rb)); const a = await um(`select count(*)::int n from public.notificacoes`); await abrir(c); return {a, r: await um(`select status_recepcao s, versao::text v from public.reservas where id='${rb.id}'`), n: (await um(`select count(*)::int n from public.notificacoes`)).n, l: (await um(`select count(*)::int n from public.reservas_log`)).n}; }));
    assert.deepEqual([out.r.s, out.r.v, out.n, out.l], ['aguardando', '1', out.a.n, 0]);
    // 6. referência inválida
    for (const d of [null, FUT]) assert.equal((await tx(c => abrir(c, d))).erro?.code, '22023', String(d));
    // 7. F11c
    const falha = async (c, id, tk, det) => (await um(`select public.rotina_registrar_falha($1::uuid,$2::uuid,$3) r`, [id, tk, det], c)).r;
    ({out, erro} = await tx(async c => { const a = await abrir(c); const longo = 'x'.repeat(900); const r1 = await falha(c, a.execucao_id, a.token, longo); const e = (await exec(c))[0]; const r2 = await falha(c, a.execucao_id, a.token, 'TIMEOUT'); return {r1, r2, e, e2: (await exec(c))[0], a}; }));
    assert.equal(erro, null, erro?.message); assert.deepEqual([out.r1, out.r2, out.e.status, out.e.detalhe, out.e2.detalhe, out.e.concluido_em !== null], [true, true, 'falha', 'ERRO_NAO_CLASSIFICADO', 'ERRO_NAO_CLASSIFICADO', true], 'registra, não persiste texto livre e é idempotente');
    // H05: só códigos técnicos controlados; nenhum texto bruto, dado pessoal ou token é persistido
    for (const [entrada, esperado] of [['TIMEOUT', 'TIMEOUT'], ['DEADLOCK', 'DEADLOCK'], ['SQLSTATE:40001', 'SQLSTATE:40001'], ['SQLSTATE:RS012', 'SQLSTATE:RS012'], [null, 'ERRO_NAO_INFORMADO'],
        ['erro ao processar maria@exemplo.com cpf 123.456.789-00', 'ERRO_NAO_CLASSIFICADO'], ['Bearer eyJhbGciOiJIUzI1NiJ9.abc.def', 'ERRO_NAO_CLASSIFICADO'], ['SQLSTATE:40001 Maria da Silva', 'ERRO_NAO_CLASSIFICADO'],
        ['timeout', 'ERRO_NAO_CLASSIFICADO'], ['MARIA', 'ERRO_NAO_CLASSIFICADO'], ['', 'ERRO_NAO_CLASSIFICADO']]) {
        const o = await tx(async c => { const a = await abrir(c); const ok = await falha(c, a.execucao_id, a.token, entrada); const e = (await exec(c))[0]; return {ok, e, a}; });
        assert.equal(o.erro, null, `${entrada}: ${o.erro?.message}`); assert.equal(o.out.ok, true); assert.equal(o.out.e.detalhe, esperado, String(entrada)); assert.equal(o.out.e.status, 'falha');
        assert.ok(!JSON.stringify(o.out.e).includes('@') && !o.out.e.detalhe.includes(o.out.a.token), 'sem dado pessoal nem token');
    }
    const tokenComoDetalhe = await tx(async c => { const a = await abrir(c); await falha(c, a.execucao_id, a.token, a.token); return (await exec(c))[0].detalhe; });
    assert.equal(tokenComoDetalhe.out, 'ERRO_NAO_CLASSIFICADO', 'o token de posse nunca é gravado em detalhe');
    for (const [rotulo, prep] of [['token errado', a => [a.execucao_id, randomUUID()]], ['execução inexistente', a => [randomUUID(), a.token]], ['token de outra execução', a => [a.execucao_id, randomUUID()]]])
        assert.equal((await tx(async c => { const a = await abrir(c); const [i, t] = prep(a); await falha(c, i, t, 'x'); })).erro?.code, 'RS012', rotulo);
    ({out, erro} = await tx(async c => { const a = await abrir(c); await c.query(`update public.execucoes_rotina set posse_ate = now() - interval '1 second'`); const b = await abrir(c); let e = null; try { await c.query('savepoint s'); await falha(c, a.execucao_id, a.token, 'tardia'); } catch (x) { e = x.code; await c.query('rollback to savepoint s'); } return {e, e0: (await exec(c))[0].status, e1: (await exec(c))[1].status, b}; }));
    assert.deepEqual([out.e, out.e0, out.e1], ['RS012', 'abandonada', 'em_andamento'], 'token antigo nunca finaliza a execução de outra');
    ({out, erro} = await tx(async c => { const a = await abrir(c); await c.query(`update public.execucoes_rotina set status='concluida', quantidade=0, quantidade_pendencias=0, concluido_em=now()`); let e = null; try { await c.query('savepoint s'); await falha(c, a.execucao_id, a.token, 'x'); } catch (x) { e = x.code; await c.query('rollback to savepoint s'); } return {e, s: (await exec(c))[0].status}; }));
    assert.equal(erro, null, erro?.message); assert.deepEqual([out.e, out.s], ['RS012', 'concluida']);
    // 8. execução ativa travada por quem a processa (F11b futura): F11a pula e devolve ocupada, mesmo com a posse vencida
    const c2 = await H.conectar(banco, 's2-3e-c2', {instrucaoMs: 60000, travaMs: 10000}); const eid = randomUUID();
    try {
        await c.query(ins('execucoes_rotina', {id: eid, rotina: 'fechar_no_shows', referencia: HOJE, status: 'em_andamento', posse_ate: new Date(Date.now() - 60000).toISOString()}));
        await c2.query('begin'); await c2.query(`select 1 from public.execucoes_rotina where id='${eid}' for update`);
        const r = await um(`select * from public.rotina_abrir('${HOJE}')`); assert.equal(r.resultado, 'ocupada'); assert.equal((await um(`select status from public.execucoes_rotina where id='${eid}'`)).status, 'em_andamento'); await c2.query('rollback');
        const r2 = await um(`select * from public.rotina_abrir('${HOJE}')`); assert.equal(r2.resultado, 'aberta', 'sem a trava, a vencida é abandonada e substituída'); assert.equal((await um(`select status from public.execucoes_rotina where id='${eid}'`)).status, 'abandonada');
        await c.query(`delete from public.execucoes_rotina`);
        // 9. duas aberturas simultâneas: uma abre, a outra sai sem trabalho (AC-REC-12)
        await c.query('begin'); const a1 = await um(`select * from public.rotina_abrir('${HOJE}')`); await c2.query('begin'); const pp = H.liquidar(c2.query(`select * from public.rotina_abrir('${HOJE}')`));
        assert.equal(await H.esperarBloqueio(obs, c2, pp), 'advisory'); await c.query('commit'); await pp.p; await c2.query('commit');
        assert.deepEqual([a1.resultado, pp.res.rows[0].resultado], ['aberta', 'ocupada']); assert.equal((await um(`select count(*)::int n from public.execucoes_rotina where status='em_andamento'`)).n, 1);
        assert.equal((await um(`select count(*)::int n from public.execucoes_rotina`)).n, 1);
        // H04: a posse é avaliada com o instante real APÓS a espera pela trava (não com o início da transação)
        await c.query(`delete from public.execucoes_rotina`); const velha = randomUUID();
        await c.query('begin'); await c.query(`select pg_advisory_xact_lock(hashtextextended('rs:rotina:fechar_no_shows', 0))`);
        await c.query(ins('execucoes_rotina', {id: velha, rotina: 'fechar_no_shows', referencia: HOJE, status: 'em_andamento'}).replace(') values (', ', posse_ate) values (').replace(/\)$/, ", clock_timestamp() + interval '2 seconds')"));
        await c2.query('begin'); await c2.query('select 1'); const pq = H.liquidar(c2.query(`select * from public.rotina_abrir('${HOJE}')`));
        assert.equal(await H.esperarBloqueio(obs, c2, pq), 'advisory'); await new Promise(r => setTimeout(r, 3500)); await c.query('commit'); await pq.p; await c2.query('commit');
        assert.equal(pq.ok, true, pq.erro?.message); assert.equal(pq.res.rows[0].resultado, 'aberta', 'a posse venceu durante a espera: a execução antiga é substituída');
        assert.equal((await um(`select status from public.execucoes_rotina where id='${velha}'`)).status, 'abandonada');
    } finally { try { await c.query('rollback'); } catch {} try { await c2.query('rollback'); } catch {} await c.query(`delete from public.execucoes_rotina`); await c2.end(); }
    // 10. papel mínimo (B01): só EXECUTE em F11a/F11c, USAGE no esquema; nenhum privilégio de tabela; sem F11b
    const exec_ = (await q(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace='public'::regnamespace and exists (select 1 from aclexplode(p.proacl) a where a.grantee = 'rotina_no_show'::regrole) order by 1`)).map(x => x.f);   // concessões explícitas (as funções legadas ainda herdam PUBLIC até a S2.4)
    assert.deepEqual(exec_, ['rotina_abrir(date)', 'rotina_registrar_falha(uuid,uuid,text)']);
    assert.equal((await q(`select count(*)::int n from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S') and (has_table_privilege('rotina_no_show', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') or (c.relkind='S' and has_sequence_privilege('rotina_no_show', c.oid, 'USAGE,SELECT,UPDATE')))`))[0].n, 0);
    const rl = await um(`select rolcanlogin, rolsuper, rolcreatedb, rolcreaterole, rolbypassrls, rolinherit from pg_roles where rolname='rotina_no_show'`); assert.deepEqual(rl, {rolcanlogin: false, rolsuper: false, rolcreatedb: false, rolcreaterole: false, rolbypassrls: false, rolinherit: true});
    assert.equal((await um(`select count(*)::int n from pg_auth_members where member=(select oid from pg_roles where rolname='rotina_no_show') or roleid=(select oid from pg_roles where rolname='rotina_no_show')`)).n, 0);
    assert.equal((await um(`select count(*)::int n from pg_proc where proname in ('rotina_fechar_no_shows')`)).n, 0, 'F11b não implementada');
    for (const r of ['authenticated', 'anon', 'service_role', 'public']) assert.equal((await um(`select has_function_privilege('${r}','public.rotina_abrir(date)','EXECUTE') a, has_function_privilege('${r}','public.rotina_registrar_falha(uuid,uuid,text)','EXECUTE') b`)).a, false, r);
    assert.equal(await cod(c => c.query(`select * from public.rotina_abrir(current_date)`), {uid: U.ger, role: 'authenticated'}), '42501');
    assert.equal(await cod(c => c.query(`select * from public.reservas`), {role}), '42501');
    assert.equal(await cod(c => c.query(`select public.perfil_atual()`), {role}), '42501', 'nem as demais funções de apoio');
});

test('19 segurança das funções: search_path vazio, DEFINER/INVOKER conforme a EEP, EXECUTE só nos papéis previstos, nada para PUBLIC/anon, funções proibidas ausentes', async () => {
    const DEFINER = ['perfil_atual', 'grade_bloco', 'limpar_bloqueios_reserva', 'ler_notificacoes', 'marcar_notificacao_lida', 'notificar_nova_reserva', 'notificar_no_show', 'emitir_sinal_realtime', 'ler_reservas',
        'consultar_execucoes', 'consultar_log', 'f30_adquirir_travas', 'f30_travar_reserva', 'rotina_abrir', 'rotina_registrar_falha'];
    const INVOKER = ['dia_operacional', 'controle_versao_atualizacao', 'classificar_grade_reserva', 'verificar_linhas_grade', 'proteger_reserva_real', 'proibir_alteracao_log', 'reservas_log_criado_em_servidor', 'perfil_ve_notificacao'];
    const dados = await q(`select proname, prosecdef, proconfig::text cfg, oid::regprocedure::text sig from pg_proc where pronamespace='public'::regnamespace`);
    for (const n of [...DEFINER, ...INVOKER]) { const fs = dados.filter(d => d.proname === n && !/marcar_notificacao_lida\(uuid,\s*text\)/.test(d.sig)); assert.ok(fs.length >= 1, n);
        for (const f of fs) { assert.equal(f.prosecdef, DEFINER.includes(n), `${n} ${f.sig}`); assert.equal(f.cfg, SP, `${n} search_path`); } }
    const API = {authenticated: ['dia_operacional()', 'perfil_atual()', 'grade_bloco(date,time without time zone)', 'ler_notificacoes()', 'marcar_notificacao_lida(uuid)', 'ler_reservas(date,date,text)', 'consultar_execucoes(integer)', 'consultar_log(date,date,text,uuid,integer)'].sort(),
        service_role: ['dia_operacional()', 'grade_bloco(date,time without time zone)'].sort()};
    for (const f of ['authenticated', 'service_role']) {
        const e = (await q(`select p.oid::regprocedure::text s from pg_proc p where p.pronamespace='public'::regnamespace and p.proname = any($1) and has_function_privilege($2, p.oid, 'EXECUTE')`, [[...DEFINER, ...INVOKER, 'limpar_logs_antigos'], f])).map(x => x.s).sort();
        const esperado = f === 'authenticated' ? API.authenticated : API.service_role;
        for (const s of e) assert.ok(esperado.includes(s) || /^(limpar_bloqueios_reserva|classificar_grade_reserva|reservas_log_criado_em_servidor|notificar_nova_reserva)\(\)$/.test(s) === false, `${f}: ${s}`);
        assert.deepEqual(e, esperado, f);
    }
    for (const r of ['anon', 'public']) assert.equal((await q(`select p.oid::regprocedure::text s from pg_proc p where p.pronamespace='public'::regnamespace and p.proname = any($1) and has_function_privilege($2, p.oid, 'EXECUTE')`, [[...DEFINER, ...INVOKER, 'limpar_logs_antigos'], r === 'public' ? 'public' : 'anon'])).length, 0, r);
    const aberta = (await q(`select p.oid::regprocedure::text s from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where p.pronamespace='public'::regnamespace and a.grantee=0 and p.proname = any($1)`, [[...DEFINER, ...INVOKER]]));
    assert.deepEqual(aberta, [], 'nenhuma função da S2.3e com EXECUTE a PUBLIC');
    // proibidas nesta etapa
    for (const n of ['aplicar_bloqueios_semanais_f04', 'rotina_fechar_no_shows', 'corrigir_reserva', 'resolver_notificacao', 'registrar_chegada', 'iniciar_atendimento', 'finalizar_atendimento', 'cancelar_atendimento', 'criar_reserva', 'editar_reserva', 'mover_reserva', 'cancelar_reserva', 'restaurar_reserva',
        'recalcular_bloqueios_derivados', 'alterar_config_dia', 'alterar_horario_servico', 'alterar_config_sistema', 'atribuir_mesa_fisica', 'remover_linha_sem_cliente', 'registrar_evento_sessao', 'salvar_hospede', 'registrar_observacao_atendimento', 'administrar_mesa', 'registrar_auditoria', 'validar_vinculo_auditoria'])
        assert.equal((await um(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname=$1`, [n])).n, 0, n);
    assert.equal((await um(`select count(*)::int n from pg_trigger where not tgisinternal and tmgdeferrable`.replace('tmgdeferrable', 'tgdeferrable'))).n, 0, 'nenhum constraint trigger diferido (F19/E-07)');
    assert.equal((await um(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname='aplicar_bloqueios_semanais' and not prosecdef`)).n, 1, 'F04 legada intocada (invoker)');
});

test('20 regressão: só mudam as funções, gatilhos e a coluna lido_por; tabelas, índices, CHECKs, políticas, ACL de tabela, RLS, vistas e publicação preservados', async () => {
    const depois = await retrato();
    for (const k of ['constraints', 'indices', 'politicas', 'rls', 'vistas', 'publicacao']) assert.deepEqual(depois[k], snapAntes[k], k);
    if (DEV_APLICADAS) return;   // modo dev: o retrato inicial já inclui as migrations novas
    const chave = x => `${x.table_name}.${x.column_name}`; const A = Object.fromEntries(snapAntes.colunas.map(x => [chave(x), x])); const B = Object.fromEntries(depois.colunas.map(x => [chave(x), x]));
    assert.deepEqual(Object.keys(B), Object.keys(A)); const mudaram = Object.keys(A).filter(k => JSON.stringify(A[k]) !== JSON.stringify(B[k])); assert.deepEqual(mudaram, ['notificacoes.lido_por']);
    assert.deepEqual([A['notificacoes.lido_por'].udt_name, B['notificacoes.lido_por'].udt_name], ['_text', '_uuid']);
    const g = a => a.map(x => `${x.t}.${x.tgname}`); const novos = g(depois.gatilhos).filter(x => !g(snapAntes.gatilhos).includes(x)).sort(); assert.deepEqual(novos, GATILHOS_NOVOS);
    assert.deepEqual(g(snapAntes.gatilhos).filter(x => !g(depois.gatilhos).includes(x)), [], 'nenhum gatilho removido');
    const f = a => a.map(x => `${x.proname}(${x.a})`); const fn = f(depois.funcoes).filter(x => !f(snapAntes.funcoes).includes(x)).sort(); assert.deepEqual(fn, NOVAS_FUNCOES.map(x => x.replace(/^(\w+)\(/, '$1(')).sort());
    assert.deepEqual(f(snapAntes.funcoes).filter(x => !f(depois.funcoes).includes(x)), [], 'nenhuma função removida');
    const md = Object.fromEntries(snapAntes.funcoes.map(x => [`${x.proname}(${x.a})`, x.m])); const alteradas = depois.funcoes.filter(x => md[`${x.proname}(${x.a})`] && md[`${x.proname}(${x.a})`] !== x.m).map(x => x.proname).sort(); assert.deepEqual(alteradas, FUNCOES_ALTERADAS);
    // legado preservado
    assert.equal((await um(`select count(*)::int n from pg_indexes where indexname in ('notificacoes_reserva_unica','reservas_posicao_ativa_unica')`)).n, 2);
    assert.equal((await um(`select count(*)::int n from pg_trigger where tgname in ('trg_identificar_evento_notificacao','trg_classificar_grade_reserva','trg_limpar_bloqueios_reserva','trg_notificar_nova_reserva','trg_reservas_atualizado_em','trg_reservas_log_criado_em')`)).n, 6);
    assert.equal((await um(`select count(*)::int n from pg_attribute where attrelid='public.notificacoes'::regclass and attname='evento_reserva_id' and not attisdropped`)).n, 1);
    assert.equal((await um(`select count(*)::int n from pg_attribute where attrelid='public.reservas'::regclass and attname='conflito_posicao_legado' and not attisdropped`)).n, 1);
    // heartbeat e privilégios de tabela da S2.3d preservados (nada antecipa a S2.4)
    assert.equal((await um(`select has_table_privilege('anon','public.heartbeat','SELECT') v`)).v, false);
    assert.equal((await um(`select has_table_privilege('authenticated','public.reservas','DELETE') v`)).v, true, 'privilégios de tabela legados mantidos (S2.4)');
    assert.equal((await um(`select count(*)::int n from public.reservas`)).n + (await um(`select count(*)::int n from public.notificacoes`)).n + (await um(`select count(*)::int n from public.reservas_log`)).n + (await um(`select count(*)::int n from public.sinais_realtime`)).n + (await um(`select count(*)::int n from public.execucoes_rotina`)).n, 0, 'testes não deixam dados');
});

test('21 reconstrução independente: 32 migrations em um 2º banco produzem catálogo idêntico', async () => {
    const final1 = await retrato(); const b2 = await H.iniciarBanco(); let c2;
    try {
        c2 = await H.conectar(b2, 's2-3e-2', {instrucaoMs: 60000, travaMs: 10000});
        await c2.query(STUBS); await c2.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
        for (const f of [...MIGRADAS, ...NOVAS]) await aplicar(f, c2);
        assert.deepEqual(await retrato(c2), final1);
        assert.equal((await um(`select count(*)::int n from pg_roles where rolname='rotina_no_show'`, [], c2)).n, 1);
        const todas = readdirSync(DIR).filter(f => f.endsWith('.sql') && f <= NOVAS.at(-1)).sort(); assert.equal(todas.length, 32); assert.deepEqual(todas, [...MIGRADAS, ...NOVAS]);   // S2.4: migrations posteriores (incrementais) não entram na cadeia de 32
    } finally { try { await c2?.end(); } catch {} assert.equal(H.encerrarBanco(b2).comprovada, true); }
});
