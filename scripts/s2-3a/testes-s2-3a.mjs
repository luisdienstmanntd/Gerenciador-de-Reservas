// S2.3a — testes de banco das estruturas T01 (hospedes), T02 (mesas), T09 (perfis_funcionario) e T11 (horarios_servico).
// Reutiliza o harness F4.0 SEM modificá-lo: PostgreSQL 17 descartável (rede interna, sem portas, dados sintéticos).
// Escopo: estrutura e regressão. NÃO comprova segurança definitiva do Supabase hospedado, E2/E3 nem os AC que dependem de
// funções futuras (AC-VER-01..03, AC-LOG-07/10..15 e outros permanecem NÃO verificados).
// Uso: npm run test:s2-3a
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_S22 = JSON.parse(readFileSync(new URL('docs/S2.2-manifesto-migrations.json', RAIZ), 'utf8'));
const HISTORICAS = MANIFESTO_S22.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261214\d+_s2_3a_.*\.sql$/.test(f)).sort();
const API = ['anon', 'authenticated', 'service_role'];
const PRIVS = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'];

let banco, c, snapAntes, snapAposFalhas, defaultAclAntes;

async function aplicar(f, {envolver = true} = {}) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (!envolver || temTransacaoPropria(sql)) return c.query(sql);
    await c.query('begin'); try { await c.query(sql); await c.query('commit'); } catch (e) { await c.query('rollback'); throw e; }
}
// Executa em transação própria e SEMPRE desfaz; devolve o erro (ou null).
async function tentar(sql, params = [], papel = null) {
    await c.query('begin');
    let erro = null;
    try { if (papel) await c.query(`set local role ${papel}`); await c.query(sql, params); } catch (e) { erro = e; }
    await c.query('rollback');
    return erro;
}
const q = async (sql, params = []) => (await c.query(sql, params)).rows;

// Retrato estrutural do catálogo (sem dados pessoais): colunas, constraints, índices, políticas, RLS, ACL, gatilhos e funções.
async function retrato() {
    const r = {};
    r.colunas = await q(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' order by 1,2`);
    r.constraints = await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`);
    r.indices = await q(`select tablename, indexname, indexdef from pg_indexes where schemaname='public' order by 1,2`);
    r.politicas = await q(`select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`);
    r.rls = await q(`select relname, relkind, relrowsecurity, relforcerowsecurity, relacl::text from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v','S') order by 1`);
    r.gatilhos = await q(`select tgrelid::regclass::text t, tgname from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) order by 1,2`);
    r.funcoes = await q(`select proname, pg_get_function_identity_arguments(oid) a from pg_proc where pronamespace='public'::regnamespace order by 1,2`);
    r.mesas = await q(`select identificador, tipo from public.mesas order by 1`);
    return r;
}
const semAlvos = (ret, alvos) => ({
    colunas: ret.colunas.filter(x => !alvos.includes(x.table_name)),
    constraints: ret.constraints.filter(x => !alvos.includes(x.t)),
    indices: ret.indices.filter(x => !alvos.includes(x.tablename)),
    politicas: ret.politicas.filter(x => !alvos.includes(x.tablename)),
    rls: ret.rls.filter(x => !alvos.includes(x.relname)),
    gatilhos: ret.gatilhos.filter(x => !alvos.includes(x.t)), funcoes: ret.funcoes
});

before(async () => {
    banco = await H.iniciarBanco();
    const iso = H.inspecionarIsolamento(banco);
    assert.deepEqual(iso, {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-3a', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    // Simula os privilégios padrão da plataforma: sem o fechamento explícito das migrations, as tabelas novas nasceriam abertas.
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of HISTORICAS) await aplicar(f);
    defaultAclAntes = await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`);
    // Dados sintéticos válidos preexistentes (os cinco tipos de cliente).
    await c.query(`insert into public.hospedes (id, nome, tipo, apto) values
      ('11111111-1111-1111-1111-000000000001','SINTETICO HOSPEDE','hospede','101'),
      ('11111111-1111-1111-1111-000000000002','SINTETICO EXTERNO','externo',null),
      ('11111111-1111-1111-1111-000000000003','SINTETICO PASSANTE','passante',null),
      ('11111111-1111-1111-1111-000000000004','SINTETICO CORTESIA','cortesia',null),
      ('11111111-1111-1111-1111-000000000005','SINTETICO ROOMSERVICE','roomservice','202')`);
    snapAntes = await retrato();
});
after(async () => {
    try { await c?.end(); } catch {}
    const l = H.encerrarBanco(banco);
    assert.equal(l.comprovada, true, 'limpeza não comprovada'); assert.equal(l.restantes, 0);
});

test('00 integridade: 20 migrations históricas, hashes congelados e conjunto S2.2', () => {
    const conj = sha(MANIFESTO_S22.migrations.map(m => `${sha(readFileSync(new URL(m.arquivo, DIR)))}  ${m.arquivo}`).join('\n'));
    assert.equal(HISTORICAS.length, 20);
    assert.equal(conj, '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721');
    for (const m of MANIFESTO_S22.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS.length, 4);
});

test('01 fail-before: antes das migrations da S2.3a as estruturas novas NÃO existem', async () => {
    const cols = (await q(`select table_name||'.'||column_name n from information_schema.columns where table_schema='public' and ((table_name='hospedes' and column_name in ('versao','anonimizado_em','ultima_operacao_id')) or (table_name='mesas' and column_name in ('ativa','versao','ultima_operacao_id')))`));
    assert.equal(cols.length, 0);
    assert.equal((await q(`select to_regclass('public.perfis_funcionario') t, to_regclass('public.horarios_servico') h`))[0].t, null);
    assert.equal((await q(`select to_regclass('public.horarios_servico') h`))[0].h, null);
    assert.equal(snapAntes.mesas.length, 19);
    // nome em branco ainda é aceito pela estrutura histórica (a regra do EEP é nova)
    assert.equal(await tentar(`insert into public.hospedes(nome,tipo) values ('   ','externo')`), null);
});

test('02 rollback: falha induzida após as 4 migrations desfaz tudo (estado idêntico ao anterior)', async () => {
    await c.query('begin');
    let erro = null;
    try {
        for (const f of NOVAS) await c.query(readFileSync(new URL(f, DIR), 'utf8'));
        await c.query('select 1/0');
    } catch (e) { erro = e; }
    await c.query('rollback');
    assert.equal(erro?.code, '22012');
    assert.deepEqual(await retrato(), snapAntes);
    assert.equal((await q(`select count(*)::int n from public.hospedes`))[0].n, 5);
});

test('03 pré-condições: dado ou estrutura inesperados fazem a migration FALHAR e desfazer tudo (sem correção silenciosa)', async () => {
    const executar = async (prep, arquivo) => {
        await c.query('begin'); let erro = null;
        try { await c.query(prep); await c.query(readFileSync(new URL(arquivo, DIR), 'utf8')); } catch (e) { erro = e; }
        await c.query('rollback'); return erro;
    };
    const t01 = NOVAS.find(f => f.includes('t01')), t02 = NOVAS.find(f => f.includes('t02')), t09 = NOVAS.find(f => f.includes('t09'));
    let e = await executar(`insert into public.hospedes(nome,tipo) values ('   ','externo')`, t01);
    assert.match(e?.message ?? '', /S2\.3a T01.*nome vazio/);
    e = await executar(`delete from public.mesas where identificador='ROOM'`, t02);
    assert.match(e?.message ?? '', /S2\.3a T02/);
    e = await executar(`alter table public.mesas add column ativa boolean`, t02);
    assert.match(e?.message ?? '', /S2\.3a T02.*já possui/);
    e = await executar(`alter table public.hospedes add column versao bigint`, t01);
    assert.match(e?.message ?? '', /S2\.3a T01.*já possui/);
    e = await executar(`drop table auth.users cascade`, t09);
    assert.match(e?.message ?? '', /S2\.3a T09/);
    assert.deepEqual(await retrato(), snapAntes);
    snapAposFalhas = await retrato();
});

test('04 aplicação real das 4 migrations incrementais (transação externa do runner)', async () => {
    for (const f of NOVAS) await aplicar(f);
    assert.equal((await q(`select count(*)::int n from public.hospedes`))[0].n, 5);
});

test('05 regressão: estruturas históricas preservadas; nenhuma função, gatilho, política ou privilégio criado/alterado nas tabelas legadas', async () => {
    const depois = await retrato();
    const alvos = ['hospedes', 'mesas', 'perfis_funcionario', 'horarios_servico'];
    assert.deepEqual(semAlvos(depois, alvos), semAlvos(snapAntes, alvos));
    assert.deepEqual(depois.gatilhos, snapAntes.gatilhos);          // sem G01 nem auditoria simulada
    assert.deepEqual(depois.funcoes, snapAntes.funcoes);            // sem funções (F01/F10/F15/F19/F27/F31/F36/F41...)
    for (const t of ['hospedes', 'mesas']) {                        // colunas e constraints históricas intactas (superconjunto)
        for (const col of snapAntes.colunas.filter(x => x.table_name === t)) assert.ok(depois.colunas.some(x => JSON.stringify(x) === JSON.stringify(col)), `${t}.${col.column_name}`);
        for (const k of snapAntes.constraints.filter(x => x.t === t)) assert.ok(depois.constraints.some(x => JSON.stringify(x) === JSON.stringify(k)), k.conname);
        assert.deepEqual(depois.politicas.filter(x => x.tablename === t), snapAntes.politicas.filter(x => x.tablename === t)); // exceções legadas (X) NÃO encerradas
        assert.deepEqual(depois.rls.find(x => x.relname === t), snapAntes.rls.find(x => x.relname === t));
    }
    assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
});

test('06 T01 hospedes: colunas, nome não vazio, tipos de cliente e preservação dos dados sintéticos', async () => {
    const col = async n => (await q(`select data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='hospedes' and column_name=$1`, [n]))[0];
    assert.deepEqual(await col('versao'), {data_type: 'bigint', is_nullable: 'NO', column_default: '1'});
    assert.deepEqual(await col('anonimizado_em'), {data_type: 'timestamp with time zone', is_nullable: 'YES', column_default: null});
    assert.deepEqual(await col('ultima_operacao_id'), {data_type: 'uuid', is_nullable: 'YES', column_default: null});
    const linhas = await q(`select id, nome, tipo, versao::int v, anonimizado_em, ultima_operacao_id from public.hospedes order by id`);
    assert.equal(linhas.length, 5);
    assert.deepEqual(linhas.map(l => l.tipo), ['hospede', 'externo', 'passante', 'cortesia', 'roomservice']);
    for (const l of linhas) { assert.equal(l.v, 1); assert.equal(l.anonimizado_em, null); assert.equal(l.ultima_operacao_id, null); }
    assert.equal(await tentar(`insert into public.hospedes(nome,tipo) values ('SINTETICO VALIDO','externo')`), null);
    for (const t of ['hospede', 'externo', 'passante', 'cortesia', 'roomservice']) assert.equal(await tentar(`insert into public.hospedes(nome,tipo) values ('X',$1)`, [t]), null, t);
    for (const nome of ['', '   ']) assert.equal((await tentar(`insert into public.hospedes(nome,tipo) values ($1,'externo')`, [nome]))?.code, '23514');
    assert.equal((await tentar(`insert into public.hospedes(nome,tipo) values (null,'externo')`))?.code, '23502');
    assert.equal((await tentar(`insert into public.hospedes(nome,tipo) values ('X','invalido')`))?.code, '23514');
    assert.equal((await q(`select count(*)::int n from public.hospedes`))[0].n, 5);
});

test('07 T02 mesas: 18 mesas físicas + ROOM virtual preservadas; novas colunas e padrões', async () => {
    const depois = await q(`select identificador, tipo, ativa, versao::int v, ultima_operacao_id from public.mesas order by identificador`);
    assert.deepEqual(depois.map(m => [m.identificador, m.tipo]), snapAntes.mesas.map(m => [m.identificador, m.tipo]));
    assert.equal(depois.length, 19);
    assert.equal(depois.filter(m => m.tipo === 'numerada').length, 18);
    const room = depois.find(m => m.identificador === 'ROOM'); assert.equal(room.tipo, 'room_service');
    for (const m of depois) { assert.equal(m.ativa, true); assert.equal(m.v, 1); assert.equal(m.ultima_operacao_id, null); }
    const col = async n => (await q(`select data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='mesas' and column_name=$1`, [n]))[0];
    assert.deepEqual(await col('ativa'), {data_type: 'boolean', is_nullable: 'NO', column_default: 'true'});
    assert.deepEqual(await col('versao'), {data_type: 'bigint', is_nullable: 'NO', column_default: '1'});
    assert.deepEqual(await col('ultima_operacao_id'), {data_type: 'uuid', is_nullable: 'YES', column_default: null});
    assert.equal(await tentar(`insert into public.mesas(identificador) values ('SINTETICA')`), null);      // ativa/versão por padrão
    assert.equal((await tentar(`insert into public.mesas(identificador,tipo) values ('Z','virtual')`))?.code, '23514'); // regra histórica de tipo mantida
});

const fechada = async (tabela) => {
    const rel = (await q(`select relrowsecurity, relacl::text acl from pg_class where oid=$1::regclass`, [`public.${tabela}`]))[0];
    assert.equal(rel.relrowsecurity, true, 'RLS');
    assert.equal((await q(`select count(*)::int n from pg_policies where schemaname='public' and tablename=$1`, [tabela]))[0].n, 0, 'sem política');
    for (const papel of [...API, 'public']) for (const p of PRIVS) {
        if (papel === 'public') continue;
        assert.equal((await q(`select has_table_privilege($1,$2::regclass,$3) b`, [papel, `public.${tabela}`, p]))[0].b, false, `${papel} ${p}`);
    }
    assert.equal((await q(`select count(*)::int n from aclexplode(coalesce((select relacl from pg_class where oid=$1::regclass), acldefault('r',(select relowner from pg_class where oid=$1::regclass)))) a where a.grantee<>(select relowner from pg_class where oid=$1::regclass)`, [`public.${tabela}`]))[0].n, 0, 'sem concessão a PUBLIC/papéis');
    assert.equal((await q(`select count(*)::int n from information_schema.column_privileges where table_schema='public' and table_name=$1 and grantee in ('anon','authenticated','service_role','PUBLIC')`, [tabela]))[0].n, 0, 'sem privilégio de coluna');
    for (const papel of ['anon', 'authenticated']) {
        assert.equal((await tentar(`select * from public.${tabela}`, [], papel))?.code, '42501', `${papel} select`);
        assert.equal((await tentar(`delete from public.${tabela}`, [], papel))?.code, '42501', `${papel} delete`);
        assert.equal((await tentar(`update public.${tabela} set ativo = false`, [], papel))?.code, '42501', `${papel} update`);
    }
};

test('08 T09 perfis_funcionario: estrutura, restrições e FK', async () => {
    assert.deepEqual(await q(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='perfis_funcionario' order by ordinal_position`), [
        {column_name: 'user_id', data_type: 'uuid', is_nullable: 'NO', column_default: null},
        {column_name: 'perfil', data_type: 'text', is_nullable: 'NO', column_default: null},
        {column_name: 'nome_exibicao', data_type: 'text', is_nullable: 'NO', column_default: null},
        {column_name: 'ativo', data_type: 'boolean', is_nullable: 'NO', column_default: 'true'},
        {column_name: 'criado_em', data_type: 'timestamp with time zone', is_nullable: 'NO', column_default: 'now()'},
        {column_name: 'atualizado_em', data_type: 'timestamp with time zone', is_nullable: 'NO', column_default: 'now()'}]);
    const pk = await q(`select a.attname from pg_index i join pg_attribute a on a.attrelid=i.indrelid and a.attnum=any(i.indkey) where i.indrelid='public.perfis_funcionario'::regclass and i.indisprimary`);
    assert.deepEqual(pk, [{attname: 'user_id'}]);
    const fk = await q(`select confrelid::regclass::text r, confdeltype from pg_constraint where conrelid='public.perfis_funcionario'::regclass and contype='f'`);
    assert.deepEqual(fk, [{r: 'auth.users', confdeltype: 'r'}]);
    assert.equal((await q(`select count(*)::int n from public.perfis_funcionario`))[0].n, 0, 'nenhum funcionário real/sintético persistido');
    // comportamento (cada passo em transação desfeita; usuário sintético em auth.users)
    const U = '22222222-2222-2222-2222-000000000001', V = '22222222-2222-2222-2222-000000000002';
    const prep = `insert into auth.users(id,email) values ('${U}','sintetico1@example.invalid'),('${V}','sintetico2@example.invalid');`;
    for (const p of ['recepcao', 'osteria', 'financeiro', 'gerencia']) assert.equal(await tentar(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','${p}','Sintético')`), null, p);
    assert.equal((await tentar(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','dono','Sintético')`))?.code, '23514');
    assert.equal((await tentar(`insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','recepcao','Sintético')`))?.code, '23503', 'usuário inexistente');
    assert.equal((await tentar(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','recepcao','A'),('${U}','osteria','B')`))?.code, '23505', 'duplicado');
    for (const nome of ["''", "'   '"]) assert.equal((await tentar(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','recepcao',${nome})`))?.code, '23514');
    assert.equal((await tentar(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','recepcao',null)`))?.code, '23502');
    assert.equal((await tentar(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','recepcao','S'); delete from auth.users where id='${U}'`))?.code, '23503', 'exclusão de usuário vinculado');
    const ativo = await c.query(`begin`).then(async () => { try { await c.query(`${prep} insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','recepcao','S')`); return (await q(`select ativo from public.perfis_funcionario`))[0].ativo; } finally { await c.query('rollback'); } });
    assert.equal(ativo, true);
});

test('09 T09 fechada: RLS, sem política, sem privilégio direto/PUBLIC, sem autoelevação', async () => {
    await fechada('perfis_funcionario');
    const U = '22222222-2222-2222-2222-000000000003';
    for (const papel of ['anon', 'authenticated']) {   // autoelevação: nem o dono do JWT sintético consegue inserir ou alterar o próprio perfil
        assert.equal((await tentar(`insert into public.perfis_funcionario(user_id,perfil,nome_exibicao) values ('${U}','gerencia','Eu')`, [], papel))?.code, '42501', papel);
    }
    assert.equal((await q(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname ilike '%perfil%'`))[0].n, 0, 'sem F10 nesta fatia');
});

test('10 T11 horarios_servico: semente exata, restrições e fechamento', async () => {
    const linhas = await q(`select to_char(horario,'HH24:MI') h, linhas_base, ativo, versao::int v, ultima_operacao_id from public.horarios_servico order by horario`);
    assert.deepEqual(linhas.map(l => l.h), ['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00']);
    for (const l of linhas) { assert.equal(l.linhas_base, 3); assert.equal(l.ativo, true); assert.equal(l.v, 1); assert.equal(l.ultima_operacao_id, null); }
    assert.equal((await tentar(`insert into public.horarios_servico(horario,linhas_base) values ('20:00',3)`))?.code, '23505');
    for (const v of [0, -1, 4]) assert.equal((await tentar(`insert into public.horarios_servico(horario,linhas_base) values ('19:00',$1)`, [v]))?.code, '23514', String(v));
    assert.equal((await tentar(`insert into public.horarios_servico(horario,linhas_base) values ('19:00',null)`))?.code, '23502');
    assert.equal(await tentar(`insert into public.horarios_servico(horario,linhas_base) values ('19:00',1),('19:30',2)`), null);
    assert.equal((await q(`select count(*)::int n from public.horarios_servico`))[0].n, 7, 'nenhuma linha extra persistida');
    assert.equal((await q(`select count(*)::int n from public.config_dia`))[0].n, 0, 'nenhuma linha extra de config_dia');
    assert.equal((await q(`select count(*)::int n from pg_attribute where attrelid='public.horarios_servico'::regclass and attnum>0 and attname in ('mesa','mesas','capacidade','limite_pessoas')`))[0].n, 0);
    for (const papel of ['anon', 'authenticated']) {
        assert.equal((await tentar(`insert into public.horarios_servico(horario,linhas_base) values ('19:00',1)`, [], papel))?.code, '42501', papel + ' insert');
        assert.equal((await tentar(`update public.horarios_servico set ativo=false`, [], papel))?.code, '42501', papel + ' update');
    }
    await fechada('horarios_servico');   // leitura direta por authenticated POSTERGADA (estado intermediário, não divergência definitiva)
});

test('11 reconstrução limpa da cadeia: a base reconstruída reproduz o retrato final (2ª execução independente em outro banco)', async () => {
    const final1 = await retrato();
    const b2 = await H.iniciarBanco();
    let c2;
    try {
        c2 = await H.conectar(b2, 's2-3a-2', {instrucaoMs: 60000, travaMs: 10000});
        await c2.query(STUBS); await c2.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
        for (const f of [...HISTORICAS, ...NOVAS]) {
            const sql = readFileSync(new URL(f, DIR), 'utf8');
            if (temTransacaoPropria(sql)) await c2.query(sql); else { await c2.query('begin'); await c2.query(sql); await c2.query('commit'); }
        }
        const salvo = c; c = c2;
        try { const final2 = await retrato(); assert.deepEqual(final2, final1); } finally { c = salvo; }
    } finally { try { await c2?.end(); } catch {} assert.equal(H.encerrarBanco(b2).comprovada, true); }
});
