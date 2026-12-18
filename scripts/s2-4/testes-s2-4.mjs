// S2.4 — segurança do banco: privilégios efetivos, RLS, privilégios padrão, segurança de funções, P01/T12 (Realtime), prova técnica E-07 (protótipo
// descartável de F19/F31), viabilidade E-16 (pg_locks) e inspeção estática E-15.
// Reutiliza o harness F4.0 sem modificá-lo (PostgreSQL 17 descartável, rede interna, sem portas, dados sintéticos).
// NÃO comprova: entrega real do Realtime nem RLS no serviço hospedado (E-14), provisionamento de chaves/papéis (E-15 hospedado), papel BI (E-01),
// retenção (E-09), F04/F11b/F12–F14/F19/F20–F29/F31/F34–F37/F41 definitivas, AF-01..AF-12, ambiente hospedado.
// O protótipo de E-07 (scripts/s2-4/prototipo-e07.sql) roda SOMENTE no banco B, nunca na cadeia oficial. Uso: npm run test:s2-4 (suíte inteira).
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, readdirSync, writeFileSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';
import {inspecionar} from './inspecao-e15.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_32 = JSON.parse(readFileSync(new URL('docs/S2.3e-manifesto-cadeia.json', RAIZ), 'utf8'));
const MIGRADAS = MANIFESTO_32.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261216\d{6}_s2_4_.*\.sql$/.test(f)).sort();
const PROTOTIPO = readFileSync(new URL('scripts/s2-4/prototipo-e07.sql', RAIZ), 'utf8');
const DEV_APLICADAS = process.env.S24_APLICAR_ANTES === '1';   // somente desenvolvimento; a CI nunca define
const EXPORTAR = process.env.S24_EXPORTAR;                       // caminho opcional para exportar a matriz (apoio ao relatório; a CI não define)
let banco, c, obs, banco2, cB, obsB, snapAntes, privAntes, HOJE, FUT, PASSADO;

const U = {ger: '11111111-1111-1111-1111-000000000001', rec: '11111111-1111-1111-1111-000000000002', ost: '11111111-1111-1111-1111-000000000003',
    fin: '11111111-1111-1111-1111-000000000004', sem: '11111111-1111-1111-1111-000000000005', ina: '11111111-1111-1111-1111-000000000006',
    ghost: '11111111-1111-1111-1111-0000000000ff'};
const PERFIL = {ger: 'gerencia', rec: 'recepcao', ost: 'osteria', fin: 'financeiro'};
const API = ['anon', 'authenticated', 'service_role'];

const q = async (sql, params = [], c_ = c) => (await c_.query(sql, params)).rows;
const um = async (sql, params = [], c_ = c) => (await q(sql, params, c_))[0];
const lit = v => v === null || v === undefined ? 'null' : typeof v === 'boolean' || typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`;
const ins = (tabela, o) => `insert into public.${tabela}(${Object.keys(o).join(',')}) values (${Object.values(o).map(lit).join(',')})`;
async function aplicar(f, c_ = c) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return c_.query(sql);
    await c_.query('begin'); try { await c_.query(sql); await c_.query('commit'); } catch (e) { await c_.query('rollback'); throw e; }
}
// Executa fn em UMA transação com identidade/papel de API simulados; desfaz sempre, exceto commit explícito. Erros de commit diferido são capturados.
async function tx(fn, {uid = null, role = null, commit = false, c_ = c} = {}) {
    await c_.query('begin'); let out; let erro = null; let txid = null;
    try {
        if (uid) await c_.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid]);
        if (role) await c_.query(`set local role ${role}`);
        txid = (await um(`select txid_current() t`, [], c_)).t;
        out = await fn(c_, txid);
        if (role) await c_.query('reset role');
    } catch (e) { erro = e; }
    if (!erro && commit) { try { await c_.query('commit'); } catch (e) { erro = e; try { await c_.query('rollback'); } catch {} } } else { try { await c_.query('rollback'); } catch {} }
    return {out, erro, txid};
}
const cod = async (fn, opts) => (await tx(fn, opts)).erro?.code ?? null;

async function retrato(c_ = c) {
    const r = {};
    r.colunas = await q(`select table_name, column_name, data_type, udt_name, is_nullable, column_default from information_schema.columns where table_schema='public' order by 1,2`, [], c_);
    r.constraints = await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`, [], c_);
    r.indices = await q(`select tablename, indexname, indexdef from pg_indexes where schemaname='public' order by 1,2`, [], c_);
    r.politicas = await q(`select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`, [], c_);
    r.rls = await q(`select relname, relkind, relrowsecurity, relforcerowsecurity, relreplident, relacl::text from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v','S') order by 1`, [], c_);
    r.gatilhos = await q(`select tgrelid::regclass::text t, tgname, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) order by 1,2`, [], c_);
    r.funcoes = await q(`select p.oid::regprocedure::text f, md5(prosrc) m, prosecdef, proconfig::text cfg, proacl::text acl from pg_proc p where pronamespace='public'::regnamespace order by 1`, [], c_);
    r.vistas = await q(`select viewname, md5(definition) m from pg_views where schemaname='public' order by 1`, [], c_);
    r.publicacao = await q(`select pubname, tablename from pg_publication_tables order by 1,2`, [], c_);
    r.defaultacl = await q(`select pg_get_userbyid(defaclrole) r, defaclnamespace::regnamespace::text n, defaclobjtype t, defaclacl::text a from pg_default_acl order by 1,2,3`, [], c_);
    r.schemaacl = await q(`select nspacl::text a from pg_namespace where nspname='public'`, [], c_);
    return r;
}
const PRIVS_TAB = ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'];
async function matrizPrivilegios(c_ = c) {
    const rels = await q(`select c.relname, c.relkind from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S') order by 1`, [], c_);
    const funcs = await q(`select p.oid::regprocedure::text f from pg_proc p where p.pronamespace='public'::regnamespace order by 1`, [], c_);
    const m = {relacoes: {}, funcoes: {}, esquema: {}};
    for (const role of [...API, 'rotina_no_show']) {
        m.esquema[role] = {usage: (await um(`select has_schema_privilege($1,'public','USAGE') v`, [role], c_)).v, create: (await um(`select has_schema_privilege($1,'public','CREATE') v`, [role], c_)).v};
        for (const r of rels) {
            const alvo = `public.${r.relname}`;
            const ps = r.relkind === 'S' ? ['usage', 'select', 'update'] : PRIVS_TAB;
            const fn = r.relkind === 'S' ? 'has_sequence_privilege' : 'has_table_privilege';
            const lista = []; for (const p of ps) if ((await um(`select ${fn}($1,$2,$3) v`, [role, alvo, p], c_)).v) lista.push(p);
            if (r.relkind !== 'S' && (await um(`select has_any_column_privilege($1,$2,'select,insert,update,references') v`, [role, alvo], c_)).v && !lista.length) lista.push('coluna');
            (m.relacoes[r.relname] ??= {tipo: r.relkind, papeis: {}}).papeis[role] = lista;
        }
        for (const f of funcs) if ((await um(`select has_function_privilege($1,$2,'EXECUTE') v`, [role, f.f], c_)).v) (m.funcoes[f.f] ??= []).push(role);
    }
    return m;
}

before(async () => {
    banco = await H.iniciarBanco();
    assert.deepEqual(H.inspecionarIsolamento(banco), {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-4', {instrucaoMs: 60000, travaMs: 10000});
    obs = await H.conectar(banco, 's2-4-obs', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of MIGRADAS) await aplicar(f);
    for (const [k, id] of Object.entries(U)) if (k !== 'ghost') await c.query(`insert into auth.users(id, email) values ($1, $2)`, [id, `${k}@sintetico.invalid`]);
    for (const [k, perfil, ativo] of [['ger', 'gerencia', true], ['rec', 'recepcao', true], ['ost', 'osteria', true], ['fin', 'financeiro', true], ['ina', 'recepcao', false]])
        await c.query(ins('perfis_funcionario', {user_id: U[k], perfil, nome_exibicao: `Usuário ${k}`, ativo}));
    const d = await um(`select (now() at time zone 'America/Sao_Paulo')::date h, ((now() at time zone 'America/Sao_Paulo')::date + 40) f, ((now() at time zone 'America/Sao_Paulo')::date - 3) p`);
    const iso = x => new Date(x.getTime() - x.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
    [HOJE, FUT, PASSADO] = [iso(d.h), iso(d.f), iso(d.p)];
    if (DEV_APLICADAS) for (const f of NOVAS) await aplicar(f);
    snapAntes = await retrato();
    privAntes = await matrizPrivilegios();
});
after(async () => {
    for (const x of [c, obs, cB, obsB]) { try { await x?.end(); } catch {} }
    for (const b of [banco, banco2]) { if (!b) continue; const l = H.encerrarBanco(b); assert.equal(l.comprovada, true, 'limpeza não comprovada'); assert.equal(l.restantes, 0); }
});
const SO_SEQUENCIAL = {skip: DEV_APLICADAS};

// ============================================== 00 integridade ==============================================
test('00 integridade: 32 migrations integradas byte a byte; EEP/rastreabilidade congeladas; migrations novas incrementais; manifesto S2.4 coerente', () => {
    assert.equal(MIGRADAS.length, 32);
    for (const m of MANIFESTO_32.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    const hash = ms => sha(ms.map(m => `${m.sha256}  ${m.arquivo}`).join('\n'));
    assert.equal(hash(MANIFESTO_32.migrations), 'b26930a2c52a458920b72fd2fc3354621b89dee36d75ada6ac5d5021218f543f');
    for (const [n, h] of [[20, '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721'], [24, '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72'],
        [25, '8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3'], [26, '8423a990aa165049cb35b9996920c4f0c8714d536a49bf52851b3cede9a883ae'],
        [28, '436b3a73354c665c5a283666ca2993e623d89bebc3d16dbc93dcfc507e9a0a54']]) {
        const sel = n === 20 ? MANIFESTO_32.migrations.filter(m => m.origem.startsWith('historica')) : MANIFESTO_32.migrations.slice(0, n);
        if (n !== 20) assert.equal(hash(sel), h, `cadeia ${n}`); else assert.ok(sel.length === 20, 'histórico 20');
    }
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS, ['20261216110000_s2_4_privilegios_rls_funcoes.sql', '20261216110100_s2_4_realtime_p01.sql']);
    assert.ok(NOVAS[0] > MIGRADAS.at(-1));
    for (const f of NOVAS) {
        const bruto = readFileSync(new URL(f, DIR), 'utf8').replace(/--.*$/gm, '');
        const sem = bruto.replace(/\$\$[\s\S]*?\$\$/g, '$$$$');
        // só são permitidos: drop policy (substituição das políticas legadas, em bloco DO) e alter publication … drop table (P01)
        const comPoliticas = bruto.replace(/drop policy %I on public\.%I/g, '').replace(/alter publication supabase_realtime drop table public\.%I/g, '').replace(/'[^']*'/g, "''");
        assert.doesNotMatch(comPoliticas, /\bdrop\s+(index|table|column|trigger|function|constraint|policy|view|publication|role|schema|sequence)\b|\btruncate\b|\bcascade\b|\bnot valid\b|\bcreate\s+(role|user)\b|\bconstraint trigger\b/i, f);
        assert.doesNotMatch(bruto, /registrar_auditoria|validar_correcao_retroativa|\bf31\b|\bf19\b|e07_proto|bi_leitura\s+to|to\s+bi_leitura|notificacoes_reserva_unica|\bpassword\b|\bsecret\b/i, `${f}: nada de E-07/credencial/G09/BI`);
        assert.doesNotMatch(sem, /\bupdate\s+public\.\S+\s+set\b|\bdelete\s+from\b|\binsert\s+into\b/i, `${f}: sem escrita de dados`);
        assert.doesNotMatch(bruto, /\bcreate\s+(or\s+replace\s+)?(function|table|view|trigger|index)\b/i, `${f}: sem novos objetos nem substituição de função`);
    }
    // manifesto S2.4 (arquivo de documentação) coerente com o diretório
    const m = JSON.parse(readFileSync(new URL('docs/S2.4-manifesto-cadeia.json', RAIZ), 'utf8'));
    assert.deepEqual(m.migrations.map(x => x.arquivo), [...MIGRADAS, ...NOVAS]);
    for (const x of m.migrations) assert.equal(sha(readFileSync(new URL(x.arquivo, DIR))), x.sha256, x.arquivo);
    assert.equal(hash(m.migrations), m.hashConjuntoCadeia34);
    assert.equal(m.hashConjuntoCadeia32, 'b26930a2c52a458920b72fd2fc3354621b89dee36d75ada6ac5d5021218f543f');
    assert.deepEqual(m.migrations.slice(0, 32).map(x => x.sha256), MANIFESTO_32.migrations.map(x => x.sha256));
    for (const [k, v] of Object.entries({hashConjuntoHistorico20: '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721', hashConjuntoCadeia24: '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72',
        hashConjuntoCadeia25: '8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3', hashConjuntoCadeia26: '8423a990aa165049cb35b9996920c4f0c8714d536a49bf52851b3cede9a883ae',
        hashConjuntoCadeia28: '436b3a73354c665c5a283666ca2993e623d89bebc3d16dbc93dcfc507e9a0a54'})) assert.equal(m[k], v, k);
});

// ============================================== 01 fail-before ==============================================
test('01 fail-before: sem as migrations da S2.4 as falhas de segurança existem (privilégios abertos, políticas permissivas, Realtime, defaults, EXECUTE)', SO_SEQUENCIAL, async () => {
    for (const t of ['reservas', 'hospedes', 'reservas_log', 'notificacoes', 'config_dia', 'config_sistema', 'mesas']) {
        assert.equal((await um(`select has_table_privilege('anon', $1, 'select') v`, [`public.${t}`])).v, true, `anon lê ${t} antes`);
        assert.equal((await um(`select has_table_privilege('authenticated', $1, 'select') v`, [`public.${t}`])).v, true, t);
    }
    assert.equal((await um(`select has_table_privilege('authenticated', 'public.reservas', 'delete') v`)).v, true);
    assert.equal((await um(`select has_table_privilege('service_role', 'public.reservas', 'truncate') v`)).v, true);
    assert.equal((await um(`select has_schema_privilege('anon', 'public', 'usage') v`)).v, true);
    assert.ok((await q(`select 1 from pg_policies where schemaname='public' and policyname like 'Autenticados podem%'`)).length >= 8);
    assert.deepEqual((await q(`select tablename from pg_publication_tables where pubname='supabase_realtime' order by 1`)).map(r => r.tablename), ['config_dia', 'config_sistema', 'notificacoes', 'reservas']);
    for (const f of ['linhas_extras_validas(jsonb)', 'aplicar_bloqueios_semanais(date)']) assert.equal((await um(`select has_function_privilege('anon', $1, 'execute') v`, [`public.${f}`])).v, f === 'linhas_extras_validas(jsonb)', f);
    assert.equal((await um(`select has_function_privilege('authenticated', 'public.grade_bloco(date, time)', 'execute') v`)).v, true);
    // privilégio padrão futuro: tabela nova nasce aberta para API
    const r = await tx(async x => { await x.query(`create table public.zz_descartavel(id int)`); return (await um(`select has_table_privilege('anon','public.zz_descartavel','select') v`, [], x)).v; });
    assert.equal(r.out, true, 'AC-SEC-04 falha antes: objeto novo nasce acessível a anon');
    assert.equal((await um(`select has_table_privilege('anon','public.reservas','select') v`)).v, true);
    assert.equal(await um(`select 1 x from pg_roles where rolname='bi_leitura'`), undefined);
});

// ============================================== 02 pré-condições / 03 rollback ==============================================
test('02 pré-condições: cada migration recusa estado inesperado e nada permanece', SO_SEQUENCIAL, async () => {
    for (const [prep, esperado] of [[`alter table public.heartbeat rename to heartbeat_x`, /tabela heartbeat ausente/],
                                    [`alter function public.perfil_atual() rename to perfil_atual_x`, /cadeia S2\.3e incompleta/]]) {
        const r = await tx(async x => { await x.query(prep); await x.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); });
        assert.match(String(r.erro?.message), esperado);
    }
    const r2 = await tx(async x => { await x.query(`drop publication supabase_realtime`); await x.query(readFileSync(new URL(NOVAS[1], DIR), 'utf8')); });
    assert.match(String(r2.erro?.message), /publicação supabase_realtime ausente/);
    assert.deepEqual(await retrato(), snapAntes, 'catálogo intacto após recusas');
});
test('03 rollback individual: cada migration desfeita integralmente (catálogo e privilégios idênticos); falha injetada desfaz tudo', SO_SEQUENCIAL, async () => {
    for (const f of NOVAS) {
        const r = await tx(async x => { await x.query(readFileSync(new URL(f, DIR), 'utf8')); });
        assert.equal(r.erro, null, f);
        assert.deepEqual(await retrato(), snapAntes, `${f}: rollback`);
        const r2 = await tx(async x => { await x.query(readFileSync(new URL(f, DIR), 'utf8')); await x.query(`select 1/0`); });
        assert.equal(r2.erro?.code, '22012');
        assert.deepEqual(await retrato(), snapAntes, `${f}: falha injetada`);
    }
});

// ============================================== 04 aplicação sequencial ==============================================
test('04 aplicação sequencial das 2 migrations novas sobre as 32; repetição inofensiva', SO_SEQUENCIAL, async () => {
    for (const f of NOVAS) await aplicar(f);
    // repetir não quebra nem altera o estado (idempotência prática)
    const antes = await retrato();
    for (const f of NOVAS) await aplicar(f);
    assert.deepEqual(await retrato(), antes);
    assert.equal((await q(`select 1 from pg_policies where schemaname='public' and policyname like 'Autenticados podem%'`)).length, 0);
});

// ============================================== 05 matriz de privilégios efetivos ==============================================
const FECHADAS = ['reservas', 'hospedes', 'reservas_log', 'notificacoes', 'heartbeat', 'perfis_funcionario', 'execucoes_rotina', 'chaves_idempotencia',
    'vw_log_auditoria', 'vw_reservas_detalhado', 'vw_reservas_por_dia', 'vw_reservas_por_dia_semana', 'vw_reservas_tempo_real', 'heartbeat_id_seq'];
const LEITURA = ['mesas', 'config_dia', 'config_sistema', 'horarios_servico'];   // Servidor API: S (matriz 8.3)
const LEITURA_PERFIS = ['sinais_realtime'];                                    // T12: só perfis autenticados; Servidor API "—" (H06)
const EXEC_ESPERADO = {
    'consultar_execucoes(integer)': ['authenticated'], 'consultar_log(date,date,text,uuid,integer)': ['authenticated'], 'dia_operacional()': ['authenticated', 'service_role'],
    'ler_notificacoes()': ['authenticated'], 'ler_reservas(date,date,text)': ['authenticated'], 'marcar_notificacao_lida(uuid)': ['authenticated'],
    'perfil_atual()': ['authenticated'], 'rotina_abrir(date)': ['rotina_no_show'], 'rotina_registrar_falha(uuid,uuid,text)': ['rotina_no_show']};
test('05 matriz de privilégios efetivos (AC-SEC-01/02/03/06/07): relações, colunas, sequências, esquema, herança, funções — antes e depois', SO_SEQUENCIAL, async () => {
    const dep = await matrizPrivilegios();
    if (EXPORTAR) writeFileSync(EXPORTAR, JSON.stringify({antes: privAntes, depois: dep}, null, 1));
    for (const [nome, r] of Object.entries(dep.relacoes)) {
        for (const role of [...API, 'rotina_no_show']) {
            const esperado = (LEITURA.includes(nome) && ['authenticated', 'service_role'].includes(role)) || (LEITURA_PERFIS.includes(nome) && role === 'authenticated') ? ['select'] : [];
            assert.deepEqual(r.papeis[role], esperado, `${nome} → ${role}`);
        }
    }
    assert.ok(FECHADAS.every(n => dep.relacoes[n]) && LEITURA.every(n => dep.relacoes[n]) && dep.relacoes.sinais_realtime.papeis.service_role.length === 0, 'H06: service_role sem concessão em sinais_realtime');
    assert.deepEqual(dep.esquema, {anon: {usage: false, create: false}, authenticated: {usage: true, create: false}, service_role: {usage: true, create: false}, rotina_no_show: {usage: true, create: false}});
    assert.deepEqual(dep.funcoes, EXEC_ESPERADO, 'EXECUTE efetivo (inclui PUBLIC por herança)');
    // antes: contraste (a matriz legada era ampla)
    assert.ok(privAntes.relacoes.reservas.papeis.anon.length >= 4 && privAntes.relacoes.reservas.papeis.authenticated.includes('delete'));
    // privilégios por coluna inexistentes; ninguém herda de outro papel de API; relacl sem PUBLIC e sem grantee fora do conjunto esperado
    assert.equal((await um(`select count(*)::int n from pg_attribute where attrelid in (select oid from pg_class where relnamespace='public'::regnamespace) and attacl is not null`)).n, 0);
    assert.equal((await um(`select count(*)::int n from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = any($1)`, [[...API, 'rotina_no_show']])).n, 0, 'sem herança de papéis');
    const g = await q(`select distinct case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end g from pg_class c, aclexplode(c.relacl) a where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S') and a.grantee <> c.relowner`);
    assert.deepEqual(g.map(x => x.g).sort(), ['authenticated', 'service_role']);
    const gf = await q(`select distinct case a.grantee when 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end g from pg_proc p, aclexplode(p.proacl) a where p.pronamespace='public'::regnamespace and a.grantee <> p.proowner`);
    assert.deepEqual(gf.map(x => x.g).sort(), ['authenticated', 'rotina_no_show', 'service_role']);
    assert.equal(await um(`select 1 x from pg_roles where rolname = 'bi_leitura'`), undefined, 'E-01 pendente: papel BI não existe e nada foi concedido');
    // AC-SEC-06/07: BI e vistas legadas inacessíveis; V05 sem leitura direta
    for (const v of ['vw_log_auditoria', 'vw_reservas_detalhado', 'vw_reservas_por_dia', 'vw_reservas_por_dia_semana', 'vw_reservas_tempo_real']) {
        for (const role of API) assert.equal((await um(`select has_table_privilege($1, $2, 'select') s`, [role, `public.${v}`])).s, false, `${v} ${role}`);
        assert.ok((await um(`select to_regclass($1) r`, [`public.${v}`])).r, 'vista legada preservada (não removida)');
    }
    assert.ok((await um(`select 1 x from pg_indexes where indexname = 'notificacoes_reserva_unica'`)), 'índice legado preservado (G09 desativado)');
});

test('05b comportamento real por papel: acesso direto a tabelas/vistas/sequências negado (42501); leitura de configuração só pelos perfis autorizados', SO_SEQUENCIAL, async () => {
    // fixtures reais (privilegiadas) para que "0 linhas" não seja só tabela vazia
    await c.query(ins('hospedes', {id: '22222222-2222-2222-2222-00000000000a', nome: 'Hóspede Sintético', apto: '101', codigo_reserva: 'ABC123', telefone: '+55 00', tipo: 'hospede'}));
    await c.query(ins('config_dia', {data: FUT, linhas_extras: '{}'}));
    for (const t of ['reservas', 'hospedes', 'reservas_log', 'notificacoes', 'heartbeat', 'perfis_funcionario', 'execucoes_rotina', 'chaves_idempotencia', 'vw_reservas_detalhado', 'vw_log_auditoria']) {
        for (const [role, uid] of [['anon', null], ['authenticated', U.ger], ['authenticated', U.rec], ['authenticated', null], ['service_role', null]]) {
            assert.equal(await cod(x => x.query(`select * from public.${t} limit 1`), {role, uid}), '42501', `${t} ${role}/${uid}`);
        }
    }
    for (const [role, uid] of [['authenticated', U.ger], ['service_role', null], ['anon', null]]) {
        for (const sql of [`insert into public.mesas(identificador) values ('ZZ')`, `update public.mesas set ativa = false`, `delete from public.mesas`, `truncate public.mesas`,
            `update public.config_sistema set capacidade = 1`, `delete from public.config_dia`, `insert into public.sinais_realtime(chave) values ('x')`, `update public.sinais_realtime set chave='y'`,
            `delete from public.horarios_servico`, `select nextval('public.heartbeat_id_seq')`])
            assert.equal(await cod(x => x.query(sql), {role, uid}), '42501', `${role}: ${sql}`);
    }
    assert.equal(await cod(x => x.query(`select 1 from public.mesas limit 1`), {role: 'anon'}), '42501');
    assert.equal(await cod(x => x.query(`select 1 from public.sinais_realtime limit 1`), {role: 'service_role'}), '42501', 'H06: service_role não lê sinais_realtime');
    const contar = async (t, role, uid) => (await tx(x => um(`select count(*)::int n from public.${t}`, [], x), {role, uid})).out?.n ?? 'erro';
    const total = Object.fromEntries(await Promise.all(['mesas', 'config_dia', 'config_sistema', 'horarios_servico'].map(async t => [t, (await um(`select count(*)::int n from public.${t}`)).n])));
    assert.ok(total.mesas > 0 && total.config_sistema > 0 && total.horarios_servico > 0 && total.config_dia > 0);
    for (const t of Object.keys(total)) {
        for (const k of ['ger', 'rec', 'ost']) assert.equal(await contar(t, 'authenticated', U[k]), total[t], `${t} ${k}`);
        for (const [rotulo, uid] of [['fin', U.fin], ['sem', U.sem], ['ina', U.ina], ['ghost', U.ghost], ['sem identidade', null]]) assert.equal(await contar(t, 'authenticated', uid), 0, `${t} ${rotulo}`);
        assert.equal(await contar(t, 'service_role', null), total[t], `${t} service_role`);
    }
});

// ============================================== 06 RLS ==============================================
test('06 RLS (AC-RLS-01): ligada e explícita em toda tabela; políticas exatas; ausência de política nega mesmo com privilégio concedido', SO_SEQUENCIAL, async () => {
    const t = await q(`select relname, relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1`);
    assert.ok(t.length >= 13); for (const r of t) assert.equal(r.relrowsecurity, true, r.relname);
    const pol = (await q(`select tablename, policyname, cmd, roles::text r, qual from pg_policies where schemaname='public' order by 1,2`)).map(p => `${p.tablename}|${p.policyname}|${p.cmd}|${p.r}`);
    const sel = ['{authenticated}', '{service_role}'];
    assert.deepEqual(pol, [
        'config_dia|leitura_perfis_operacionais|SELECT|{authenticated}', 'config_dia|leitura_servico|SELECT|{service_role}',
        'config_sistema|leitura_perfis_operacionais|SELECT|{authenticated}', 'config_sistema|leitura_servico|SELECT|{service_role}',
        'horarios_servico|leitura_perfis_operacionais|SELECT|{authenticated}', 'horarios_servico|leitura_servico|SELECT|{service_role}',
        'mesas|leitura_perfis_operacionais|SELECT|{authenticated}', 'mesas|leitura_servico|SELECT|{service_role}',
        'sinais_realtime|leitura_perfis_ativos|SELECT|{authenticated}']);
    assert.ok(sel.length === 2 && !pol.some(p => /Autenticados|PUBLIC|\{public\}|\{anon\}/.test(p)));
    // backstop: mesmo que alguém reconceda privilégio, a ausência de política mantém o fechamento (rollback ao final)
    for (const tab of ['reservas', 'hospedes', 'reservas_log', 'notificacoes', 'perfis_funcionario', 'execucoes_rotina', 'chaves_idempotencia', 'heartbeat']) {
        const r = await tx(async x => {
            await x.query(`grant select, insert, update, delete on public.${tab} to authenticated, anon`);
            const n = (await um(`select count(*)::int n from public.${tab}`, [], x)).n;   // dono vê as linhas, se existirem
            await x.query(`set local role authenticated`); await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
            const visivel = (await um(`select count(*)::int n from public.${tab}`, [], x)).n;
            let escrita = null; try { await x.query(`delete from public.${tab}`); } catch (e) { escrita = e.code; }
            return {n, visivel, escrita};
        });
        assert.equal(r.out.visivel, 0, `${tab}: RLS nega por padrão`);
    }
    // FORCE não é aplicado (as funções DEFINER do proprietário precisam operar): declarado
    assert.equal((await um(`select count(*)::int n from pg_class where relnamespace='public'::regnamespace and relkind='r' and relforcerowsecurity`)).n, 0);
});

// ============================================== 07 privilégios padrão ==============================================
test('07 privilégios padrão (AC-SEC-04): objetos descartáveis novos nascem sem permissão para PUBLIC/anon/authenticated/service_role', SO_SEQUENCIAL, async () => {
    const r = await tx(async x => {
        await x.query(`create table public.zz_tab(id serial primary key, v int)`);
        await x.query(`create view public.zz_vista as select 1 a`);
        await x.query(`create sequence public.zz_seq`);
        await x.query(`create function public.zz_f() returns int language sql as 'select 1'`);
        await x.query(`create function public.zz_g() returns int language sql security definer set search_path = '' as 'select 1'`);
        const out = {};
        for (const role of API) {
            out[role] = {
                tab: (await um(`select has_table_privilege($1,'public.zz_tab','select,insert,update,delete,truncate,references,trigger') v`, [role], x)).v,
                vista: (await um(`select has_table_privilege($1,'public.zz_vista','select') v`, [role], x)).v,
                seq: (await um(`select has_sequence_privilege($1,'public.zz_seq','usage,select,update') v`, [role], x)).v,
                serial: (await um(`select has_sequence_privilege($1,'public.zz_tab_id_seq','usage,select,update') v`, [role], x)).v,
                f: (await um(`select has_function_privilege($1,'public.zz_f()','execute') v`, [role], x)).v,
                g: (await um(`select has_function_privilege($1,'public.zz_g()','execute') v`, [role], x)).v};
        }
        out.publicFuncao = (await um(`select (select proacl is null from pg_proc where oid='public.zz_f()'::regprocedure) nulo`, [], x)).nulo;
        out.publicTabela = (await um(`select exists (select 1 from pg_class c, aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where c.oid='public.zz_tab'::regclass and a.grantee = 0) v`, [], x)).v;
        return out;
    });
    assert.equal(r.erro, null);
    for (const role of API) assert.deepEqual(r.out[role], {tab: false, vista: false, seq: false, serial: false, f: false, g: false}, role);
    assert.equal(r.out.publicFuncao, false, 'função nova não herda EXECUTE implícito de PUBLIC');
    assert.equal(r.out.publicTabela, false);
    assert.equal(await um(`select to_regclass('public.zz_tab') r`).then(x => x.r), null, 'objetos descartáveis não persistem');
    // contraste com o legado: o privilégio padrão anterior (s/ migration) é neutralizado
    const d = await q(`select defaclobjtype t, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl where pg_get_userbyid(defaclrole)=current_user`);
    assert.ok(!d.some(x => /anon|authenticated|service_role/.test(x.a ?? '')), JSON.stringify(d));
});

// ============================================== 08 segurança de funções ==============================================
test('08 segurança de funções (AC-SEC-05): inventário, DEFINER/INVOKER, search_path vazio, EXECUTE efetivo; internas sem EXECUTE de API; sem F19/F31/F11b', SO_SEQUENCIAL, async () => {
    const f = await q(`select p.oid::regprocedure::text f, p.prosecdef d, pg_get_userbyid(p.proowner) o, p.proconfig::text cfg, p.prokind k from pg_proc p where p.pronamespace='public'::regnamespace order by 1`);
    assert.ok(f.length >= 28);
    for (const x of f) {
        assert.equal(x.o, 'postgres', x.f); assert.equal(x.k, 'f', x.f);
        assert.equal(x.cfg, '{"search_path=\\"\\""}', `${x.f}: search_path vazio (DEFINER e INVOKER)`);
    }
    const definer = f.filter(x => x.d).map(x => x.f);
    assert.ok(definer.length >= 14);
    for (const interna of ['public.f30_adquirir_travas(date[],text[],uuid[],boolean,text[])', 'public.f30_travar_reserva(uuid,bigint,date[],text[],text[],boolean)', 'public.limpar_logs_antigos(integer)',
        'public.emitir_sinal_realtime()', 'public.notificar_no_show()', 'public.notificar_nova_reserva()', 'public.grade_bloco(date,time without time zone)', 'public.marcar_notificacao_lida(uuid,text)',
        'public.aplicar_bloqueios_semanais(date)', 'public.linhas_extras_validas(jsonb)', 'public.set_atualizado_em()', 'public.identificar_evento_notificacao()'])
        for (const role of [...API, 'rotina_no_show']) assert.equal((await um(`select has_function_privilege($1,$2,'execute') v`, [role, interna])).v, false, `${interna} → ${role}`);
    assert.deepEqual(f.map(x => x.f).filter(n => /registrar_auditoria|validar_correcao_retroativa|rotina_fechar|f31|f19/.test(n)), [], 'F11b/F19/F31 não implementadas na cadeia');
    assert.equal((await q(`select 1 from pg_trigger where tgconstraint <> 0 and not tgisinternal and tgdeferrable`)).length, 0, 'nenhum constraint trigger diferido na cadeia oficial');
    // limpar_logs_antigos (E-09) indisponível; log imutável (G08) preservado para o proprietário também
    const imut = await tx(async x => { await x.query(ins('reservas_log', {acao: 'CRIAR', usuario: 's', operacao_id: randomUUID(), entidade: 'reservas'})); await x.query(`update public.reservas_log set usuario = 'x'`); });
    assert.ok(imut.erro, 'G08 impede UPDATE do próprio proprietário');
    // execução real negada aos papéis de API em funções internas
    for (const [role, uid] of [['authenticated', U.ger], ['service_role', null], ['anon', null]])
        for (const sql of [`select public.limpar_logs_antigos(1)`, `select public.f30_adquirir_travas()`, `select public.rotina_abrir(current_date)`, `select public.grade_bloco(current_date, '20:00')`])
            assert.equal(await cod(x => x.query(sql), {role, uid}), '42501', `${role}: ${sql}`);
});

// ============================================== 09 isolamento por perfil / F32 / grade_bloco ==============================================
test('09 isolamento por perfil (AC-SEC-08/09, AC-PROF-01): funções de API por perfil; F32/H06 e grade_bloco (reteste de autorização)', SO_SEQUENCIAL, async () => {
    const res = (o = {}) => { const v = {id: randomUUID(), hospede_id: '22222222-2222-2222-2222-00000000000a', data: FUT, horario: '20:00', original_base: '20:00', posicao: 0, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede', ...o}; return v; };
    const a = res(), canc = res({posicao: 1, cancelado_em: new Date().toISOString()});
    await c.query(ins('reservas', a)); await c.query(ins('reservas', canc));
    await c.query(ins('reservas', {id: randomUUID(), data: FUT, horario: '20:00', original_base: '20:00', posicao: 2, paxs: 0, natureza: 'bloqueio_manual', bloqueado: true, tipo_cliente: null}));
    const ler = (role, uid) => tx(x => x.query(`select to_jsonb(public.ler_reservas($1::date,$2::date,null)) j`, [FUT, FUT]).then(r => r.rows[0].j), {role, uid});
    const comoRec = (await ler('authenticated', U.rec)).out, comoOst = (await ler('authenticated', U.ger)).out;
    assert.ok(comoRec.length >= 2 && comoOst.length >= 2);
    const ost = (await ler('authenticated', U.ost)); assert.equal(ost.erro, null);
    assert.ok(ost.out.every(r => 'versao' in r && r.cancelado_em == null), 'H06: Osteria só reservas reais não canceladas, com versao');
    assert.equal(ost.out.length, 1, 'H06: só a reserva real não cancelada na janela (sem cancelada, sem bloqueio)'); assert.ok(comoRec.length >= 3, 'recepção continua vendo canceladas e bloqueios');
    const fin = await ler('authenticated', U.fin); assert.equal(fin.erro, null); assert.ok(fin.out.every(r => !('telefone' in r) && !('nome' in r) && !('apto' in r)), 'financeiro sem dados pessoais');
    for (const [k, role, uid] of [['sem', 'authenticated', U.sem], ['ina', 'authenticated', U.ina], ['ghost', 'authenticated', U.ghost], ['anon', 'anon', null], ['semid', 'authenticated', null]])
        assert.equal((await ler(role, uid)).erro?.code, '42501', `ler_reservas ${k}`);
    // consultas gerenciais
    assert.equal((await tx(x => x.query(`select * from public.consultar_log(current_date - 5, current_date, null, null, 10)`), {role: 'authenticated', uid: U.ger})).erro, null);
    for (const k of ['rec', 'ost', 'fin', 'sem', 'ina']) assert.equal(await cod(x => x.query(`select * from public.consultar_log(current_date - 5, current_date, null, null, 10)`), {role: 'authenticated', uid: U[k]}), '42501', `consultar_log ${k}`);
    for (const k of ['rec', 'ost', 'fin', 'ger']) assert.equal((await tx(x => x.query(`select * from public.ler_notificacoes()`), {role: 'authenticated', uid: U[k]})).erro, null, `ler_notificacoes ${k}`);
    for (const [role, uid] of [['anon', null], ['authenticated', null], ['authenticated', U.sem], ['authenticated', U.ina]]) assert.equal(await cod(x => x.query(`select * from public.ler_notificacoes()`), {role, uid}), '42501');
    // perfil_atual: identidade sem perfil/inativo → nulo; anon sem EXECUTE
    for (const [k, esperado] of [['ger', 'gerencia'], ['rec', 'recepcao'], ['ost', 'osteria'], ['fin', 'financeiro'], ['sem', null], ['ina', null], ['ghost', null]])
        assert.equal((await tx(x => um(`select public.perfil_atual() p`, [], x), {role: 'authenticated', uid: U[k]})).out.p, esperado, k);
    assert.equal(await cod(x => x.query(`select public.perfil_atual()`), {role: 'anon'}), '42501');
    // grade_bloco: nenhum papel de API executa (EXECUTE revogado); variável de sessão isolada não autoriza
    for (const [role, uid] of [['authenticated', U.ger], ['authenticated', U.rec], ['authenticated', U.ost], ['authenticated', U.fin], ['authenticated', U.sem], ['authenticated', U.ina], ['authenticated', U.ghost],
        ['authenticated', null], ['service_role', null], ['service_role', U.ger], ['anon', null], ['anon', U.ger]])
        assert.equal(await cod(x => x.query(`select * from public.grade_bloco($1::date, '20:00')`, [FUT]), {role, uid}), '42501', `grade_bloco ${role}/${uid}`);
    // guarda interna H03 mantida (defesa em profundidade) para contexto do proprietário com identidade (caminhos DEFINER):
    for (const [k, ok] of [['ger', true], ['rec', true], ['ost', true], ['fin', false], ['sem', false], ['ina', false], ['ghost', false]])
        assert.equal((await tx(x => x.query(`select * from public.grade_bloco($1::date, '20:00')`, [FUT]), {uid: U[k]})).erro?.code ?? null, ok ? null : '42501', `H03 ${k}`);
    assert.equal((await tx(x => x.query(`select * from public.grade_bloco($1::date, '20:00')`, [FUT]))).erro, null, 'contexto interno sem identidade');
    // F15 (G06) pelo caminho do proprietário: financeiro recebe 42501 (guarda via grade_bloco); gerência não é negada por autorização
    assert.equal((await tx(x => x.query(ins('reservas', res({posicao: 5, id: randomUUID()}))), {uid: U.fin})).erro?.code, '42501');
    assert.notEqual((await tx(x => x.query(ins('reservas', res({posicao: 5, id: randomUUID()}))), {uid: U.ger})).erro?.code, '42501');
});

// ============================================== 10 comparação de catálogo antes/depois ==============================================
test('10 regressão de catálogo: só mudam ACLs, políticas, publicação, privilégios padrão e o search_path de set_atualizado_em; preservação fora do escopo', SO_SEQUENCIAL, async () => {
    const dep = await retrato();
    for (const k of ['colunas', 'constraints', 'indices', 'gatilhos', 'vistas']) assert.deepEqual(dep[k], snapAntes[k], k);
    assert.deepEqual(dep.rls.map(({relacl, ...r}) => r), snapAntes.rls.map(({relacl, ...r}) => r), 'RLS/replica identity inalteradas (FORCE não aplicado)');
    assert.deepEqual(dep.funcoes.map(f => [f.f, f.m, f.prosecdef]), snapAntes.funcoes.map(f => [f.f, f.m, f.prosecdef]), 'corpos e DEFINER/INVOKER das funções inalterados');
    const mudouCfg = dep.funcoes.filter((f, i) => f.cfg !== snapAntes.funcoes[i].cfg).map(f => f.f);
    assert.deepEqual(mudouCfg, ['set_atualizado_em()']);
    assert.notDeepEqual(dep.funcoes.map(f => f.acl), snapAntes.funcoes.map(f => f.acl));
    assert.deepEqual(dep.publicacao.map(p => p.tablename), ['config_dia', 'config_sistema', 'sinais_realtime']);
    // tabelas reais com REPLICA IDENTITY FULL fora da publicação: não revertido nesta etapa (documentado)
    const ri = Object.fromEntries(dep.rls.map(r => [r.relname, r.relreplident]));
    assert.deepEqual([ri.config_dia, ri.config_sistema, ri.sinais_realtime, ri.reservas, ri.notificacoes], ['f', 'f', 'd', 'f', 'f']);
    // chaves: nenhuma tabela, coluna, vista, índice ou overload legado removido (inclui notificacoes_reserva_unica)
    assert.ok(dep.indices.some(i => i.indexname === 'notificacoes_reserva_unica'));
    assert.equal(dep.funcoes.length, snapAntes.funcoes.length);
});

// ============================================== 11 P01 / T12 / Realtime ==============================================
test('11 P01/T12 (AC-RT-01..03): publicação exata, REPLICA IDENTITY, chaves canônicas, leitura só por perfis ativos, escrita só interna, sem dado pessoal', SO_SEQUENCIAL, async () => {
    assert.deepEqual((await q(`select schemaname, tablename from pg_publication_tables where pubname='supabase_realtime' order by 2`)).map(r => `${r.schemaname}.${r.tablename}`), ['public.config_dia', 'public.config_sistema', 'public.sinais_realtime']);
    const ri = await q(`select relname, relreplident from pg_class where relname in ('config_dia','config_sistema','sinais_realtime') and relnamespace='public'::regnamespace order by 1`);
    assert.deepEqual(ri.map(r => `${r.relname}:${r.relreplident}`), ['config_dia:f', 'config_sistema:f', 'sinais_realtime:d']);
    assert.equal((await q(`select 1 from pg_publication_tables where pubname='supabase_realtime' and tablename in ('reservas','notificacoes','hospedes','reservas_log')`)).length, 0, 'AC-RT-01: sem dado pessoal na publicação');
    assert.ok(await um(`select 1 x from pg_class where relname in ('reservas') and relnamespace='public'::regnamespace`), 'tabelas preservadas');
    assert.deepEqual((await q(`select column_name from information_schema.columns where table_name='sinais_realtime' order by 1`)).map(r => r.column_name), ['atualizado_em', 'chave'], 'AC-RT-02: T12 sem conteúdo pessoal');
    // emissão interna (G12) com chave canônica reservas:YYYY-MM-DD; clientes não escrevem
    const dia = '2031-05-17';
    await c.query(`delete from public.sinais_realtime where chave like 'reservas:%'`);
    await c.query(ins('reservas', {id: randomUUID(), hospede_id: '22222222-2222-2222-2222-00000000000a', data: dia, horario: '20:00', original_base: '20:00', posicao: 0, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede'}));
    const chaves = (await q(`select chave from public.sinais_realtime where chave like 'reservas:%'`)).map(r => r.chave);
    assert.ok(chaves.includes(`reservas:${dia}`), JSON.stringify(chaves)); assert.ok(chaves.every(k => /^reservas:\d{4}-\d{2}-\d{2}$/.test(k)));
    // leitura: 4 perfis ativos autorizados; negada a sem perfil, inativo, ghost, sem identidade, anon
    const total = (await um(`select count(*)::int n from public.sinais_realtime`)).n; assert.ok(total >= 1);
    for (const k of ['ger', 'rec', 'ost', 'fin']) assert.equal((await tx(x => um(`select count(*)::int n from public.sinais_realtime`, [], x), {role: 'authenticated', uid: U[k]})).out.n, total, k);
    for (const [k, uid] of [['sem', U.sem], ['ina', U.ina], ['ghost', U.ghost], ['semid', null]]) assert.equal((await tx(x => um(`select count(*)::int n from public.sinais_realtime`, [], x), {role: 'authenticated', uid})).out.n, 0, k);
    assert.equal(await cod(x => x.query(`select 1 from public.sinais_realtime`), {role: 'anon'}), '42501');
    // escrita por clientes negada; a emissão interna continua (DEFINER do proprietário)
    for (const [role, uid] of [['authenticated', U.ger], ['service_role', null]]) for (const sql of [`insert into public.sinais_realtime(chave) values ('reservas:2031-01-01')`, `update public.sinais_realtime set chave = chave`, `delete from public.sinais_realtime`])
        assert.equal(await cod(x => x.query(sql), {role, uid}), '42501', `${role} ${sql}`);
    assert.equal((await q(`select policyname from pg_policies where tablename='sinais_realtime'`)).length, 1, 'H06: só a política dos perfis ativos');
    for (const sql of [`select 1 from public.sinais_realtime`, `select count(*) from public.sinais_realtime`]) assert.equal(await cod(x => x.query(sql), {role: 'service_role'}), '42501', 'H06: service_role sem SELECT em T12');
    assert.equal((await um(`select has_table_privilege('service_role','public.sinais_realtime','select') v`)).v, false);
    // limites da validação local: sem wal_level logical não há decodificação/entrega; RLS no Realtime e entrega real = E-14 (hospedado)
    assert.notEqual((await um(`show wal_level`)).wal_level, 'logical');
});

// ============================================== 12 E-16 pg_locks ==============================================
test('12 E-16 (AC-CON-11): verificação por pg_locks do próprio processo — viabilidade, limites e uso apenas complementar (RS010)', SO_SEQUENCIAL, async () => {
    const SQL_OK = `create function pg_temp.travas_dia_ok(p_dias date[]) returns boolean language sql stable as $f$
        select coalesce(bool_and(exists (select 1 from pg_locks l where l.pid = pg_backend_pid() and l.locktype = 'advisory' and l.granted and l.mode = 'ExclusiveLock'
            and l.objsubid = 1 and l.classid = ((k.k >> 32) & 4294967295)::oid and l.objid = (k.k & 4294967295)::oid and l.database = (select oid from pg_database where datname = current_database()))), false)
        from unnest(p_dias) d, lateral (select hashtextextended('rs:dia:' || to_char(d, 'YYYY-MM-DD'), 0) k) k $f$`;
    const d1 = '2031-06-01', d2 = '2031-06-02';
    // (1) travas adquiridas pelo núcleo oficial (F30) são reconhecidas; (2) ausência detectada; (3) travas de OUTRO processo não valem; (4) modo errado; (5) outro dia
    const r = await tx(async x => {
        await x.query(SQL_OK);
        const sem = (await um(`select pg_temp.travas_dia_ok(array[$1::date]) v`, [d1], x)).v;
        await x.query(`select public.f30_adquirir_travas(array[$1::date, $2::date])`, [d1, d2]);
        const com = (await um(`select pg_temp.travas_dia_ok(array[$1::date, $2::date]) v`, [d1, d2], x)).v;
        const outro = (await um(`select pg_temp.travas_dia_ok(array['2031-06-03'::date]) v`, [], x)).v;
        const global = (await um(`select count(*)::int n from pg_locks where pid = pg_backend_pid() and locktype = 'advisory' and mode = 'ShareLock'`, [], x)).n;
        return {sem, com, outro, global};
    });
    assert.equal(r.erro, null); assert.deepEqual(r.out, {sem: false, com: true, outro: false, global: 1});
    // (3) outro processo detém a trava, este não: não vale (filtro por pid)
    await obs.query('begin'); await obs.query(`select pg_advisory_xact_lock(hashtextextended('rs:dia:2031-06-04', 0))`);
    const alheio = await tx(async x => { await x.query(SQL_OK); return (await um(`select pg_temp.travas_dia_ok(array['2031-06-04'::date]) v`, [], x)).v; });
    await obs.query('rollback');
    assert.equal(alheio.out, false, 'trava de outro processo não conta');
    // (4) trava aguardada (não concedida) não conta: filtrada por granted
    await obs.query('begin'); await obs.query(`select pg_advisory_xact_lock(hashtextextended('rs:dia:2031-06-05', 0))`);
    const emEspera = H.liquidar((async () => { await c.query('begin'); try { await c.query(`select set_config('lock_timeout','8000ms', true)`); await c.query(SQL_OK); await c.query(`select pg_advisory_xact_lock(hashtextextended('rs:dia:2031-06-05', 0))`); } catch (e) { return e.code; } finally { try { await c.query('rollback'); } catch {} } })());
    const estado = await H.esperarBloqueio(obs, c, emEspera);
    assert.equal(estado, 'advisory', 'o processo aguarda a trava (pg_locks.granted = false)');
    await obs.query('rollback'); await emEspera.p;
    // (5) limites: nível sessão × transação indistinguíveis; colisão de hash possível (chave de 64 bits em classid/objid); sem garantia de ordem de aquisição
    const lim = await tx(async x => { await x.query(SQL_OK); await x.query(`select pg_advisory_lock(hashtextextended('rs:dia:2031-06-06', 0))`); const v = (await um(`select pg_temp.travas_dia_ok(array['2031-06-06'::date]) v`, [], x)).v; await x.query(`select pg_advisory_unlock_all()`); return v; });
    assert.equal(lim.out, true, 'trava de SESSÃO é indistinguível de trava de transação em pg_locks (falso positivo possível) → só complementar');
    // F30 oficial NÃO usa nem define pg_locks nem marcador rs.travas_ok (decisão: nenhuma função oficial instalada sem consumidor)
    const corpo = (await um(`select prosrc from pg_proc where oid = 'public.f30_adquirir_travas(date[],text[],uuid[],boolean,text[])'::regprocedure`)).prosrc;
    assert.doesNotMatch(corpo, /pg_locks|travas_ok/);
    assert.equal((await q(`select 1 from pg_proc where pronamespace='public'::regnamespace and prosrc ~ 'pg_locks|rs\\.travas_ok'`)).length, 0);
});

// ============================================== 13 E-15 inspeção estática ==============================================
test('13 E-15: inspeção estática do conteúdo versionado — nenhuma chave de serviço no frontend, bundles ou configs (provisionamento hospedado não comprovado)', () => {
    const r = inspecionar();
    assert.ok(r.arquivosLidos > 100 && r.frontendLidos > 20, 'inspeção leu o repositório');
    assert.deepEqual(r.jwtComRoleServico, []); assert.deepEqual(r.segredoNovo, []);
    assert.equal(r.mencoes.frontend.length, 0, 'frontend não menciona service_role');
    assert.deepEqual(r.jwtOutros.filter(x => x.frontend && x.role !== 'anon'), [], 'único JWT permitido no frontend seria a chave anon/publicável');
});

// ============================================== 14 cadeia oficial sem E-07 ==============================================
test('14 a cadeia oficial NÃO contém F19/F31 nem o protótipo E-07 e não audita por si (alterações não geram log)', SO_SEQUENCIAL, async () => {
    assert.equal((await um(`select to_regnamespace('e07_proto') n`)).n, null);
    assert.equal((await q(`select 1 from pg_trigger t where not tgisinternal and tgdeferrable`)).length, 0);
    assert.equal((await q(`select 1 from pg_proc where proname in ('registrar_auditoria','validar_correcao_retroativa')`)).length, 0);
    const antes = (await um(`select count(*)::int n from public.reservas_log`)).n;
    await c.query(`update public.hospedes set nome = nome || ' ' where id = '22222222-2222-2222-2222-00000000000a'`);
    assert.equal((await um(`select count(*)::int n from public.reservas_log`)).n, antes, 'nada audita automaticamente sem F31');
    const sql = readdirSync(DIR).filter(f => f.endsWith('.sql')).map(f => readFileSync(new URL(f, DIR), 'utf8')).join('\n');
    assert.doesNotMatch(sql, /e07_proto|zz_e07/);
});

// ============================================== E-07: banco B com protótipo ==============================================
const O = () => randomUUID();
const hosp = (op, o = {}) => { const id = o.id ?? O(); return {id, sql: ins('hospedes', {id, nome: 'Sintético', apto: '101', codigo_reserva: 'X1', telefone: null, tipo: 'hospede', ultima_operacao_id: op, ...o})}; };
const reserva = (op, hospede_id, o = {}) => { const id = o.id ?? O(); return {id, sql: ins('reservas', {id, hospede_id, data: FUT, horario: '20:00', original_base: '20:00', posicao: 0, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede', ultima_operacao_id: op, ...o})}; };
const F31 = (x, op, acao = 'CRIAR', motivo = null, origem = 'usuario', exec = null, excl = []) => x.query(`select e07_proto.f31_registrar($1,$2,$3,$4,$5,$6::jsonb)`, [op, acao, motivo, origem, exec, JSON.stringify(excl)]);
const logs = async (op, c_ = obsB) => q(`select * from public.reservas_log where operacao_id = $1 order by entidade, entidade_id`, [op], c_);
const hashDe = j => sha(JSON.stringify(j));   // não usado: o hash canônico é do jsonb do PostgreSQL (conferido via SQL)
const op1 = async (fn, o = {}) => tx(fn, {uid: U.ger, commit: true, c_: cB, ...o});
const existe = async (tabela, id, chave = 'id') => (await um(`select count(*)::int n from public.${tabela} where ${chave}::text = $1`, [String(id)], obsB)).n;
const SEMEAR = async () => { const op = O(); const h = hosp(op); const r = await op1(async x => { await x.query(h.sql); await F31(x, op, 'CRIAR', null, 'sistema', null); }, {uid: null}); assert.equal(r.erro, null, String(r.erro?.message)); return {id: h.id, op}; };

test('E0 E-07 preparação: banco B isolado com a cadeia (32 + S2.4) e o protótipo descartável', SO_SEQUENCIAL, async () => {
    banco2 = await H.iniciarBanco();
    cB = await H.conectar(banco2, 's2-4-e07', {instrucaoMs: 60000, travaMs: 10000}); obsB = await H.conectar(banco2, 's2-4-e07-obs', {instrucaoMs: 60000, travaMs: 10000});
    await cB.query(STUBS); await cB.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of [...MIGRADAS, ...NOVAS]) await aplicar(f, cB);
    for (const [k, id] of Object.entries(U)) if (k !== 'ghost') await cB.query(`insert into auth.users(id, email) values ($1, $2)`, [id, `${k}@sintetico.invalid`]);
    for (const [k, perfil, ativo] of [['ger', 'gerencia', true], ['rec', 'recepcao', true], ['ost', 'osteria', true], ['fin', 'financeiro', true], ['ina', 'recepcao', false]])
        await cB.query(ins('perfis_funcionario', {user_id: U[k], perfil, nome_exibicao: `Usuário ${k}`, ativo}));
    await cB.query(PROTOTIPO);
    assert.ok((await um(`select to_regnamespace('e07_proto') n`, [], cB)).n);
    // F31/F19 só do proprietário: nenhum papel de API executa ou enxerga o esquema do protótipo
    for (const role of [...API, 'rotina_no_show']) assert.equal((await um(`select has_schema_privilege($1,'e07_proto','usage') v`, [role], cB)).v, false);
});

test('E1 AC-LOG-07/11/15 caminho legítimo: atomicidade, identidade, operação, hash, autor, transação; verificado em segunda conexão após o commit real', SO_SEQUENCIAL, async () => {
    const op = O(); const h = hosp(op); const r = reserva(op, h.id);
    const t = await op1(async (x, txid) => { await x.query(h.sql); await x.query(r.sql); const n = (await F31(x, op, 'CRIAR')).rows[0].f31_registrar; assert.ok(n >= 2); });
    assert.equal(t.erro, null, String(t.erro?.message));
    assert.equal(await existe('hospedes', h.id), 1); assert.equal(await existe('reservas', r.id), 1);
    const L = await logs(op); const ent = L.filter(l => l.entidade !== 'operacao'), cab = L.filter(l => l.entidade === 'operacao');
    assert.equal(cab.length, 1); assert.deepEqual(ent.map(l => l.entidade).sort(), ['hospedes', 'reservas']);
    for (const l of L) { assert.equal(l.transacao, t.txid, 'AC-LOG-15: transacao = txid_current()'); assert.equal(l.operacao_id, op); assert.equal(l.usuario_id, U.ger); assert.equal(l.perfil, 'gerencia'); assert.equal(l.origem, 'usuario'); }
    for (const l of ent) {
        const estado = (await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.${l.entidade} t where t.id::text = $1`, [l.entidade_id], obsB));
        assert.equal(l.estado_hash, estado.h, 'AC-LOG-11: hash do estado final'); assert.equal(l.dados_antes, null); assert.deepEqual(l.dados_depois, estado.j);
    }
    assert.equal(cab[0].dados_depois.contagem, ent.length);   // AC-LOG-12: cabeçalho = conjunto efetivo
    assert.deepEqual(cab[0].dados_depois.entidades.map(e => `${e.entidade}:${e.entidade_id}`).sort(), ent.map(l => `${l.entidade}:${l.entidade_id}`).sort());
    assert.deepEqual(cab[0].dados_depois.derivadas, [], 'reserva futura não gera notificação derivada'); assert.equal(cab[0].dados_depois.contagem_derivadas, 0);
    // atualização subsequente: dados_antes = estado no início da operação
    const antes = (await um(`select to_jsonb(t) j from public.hospedes t where id = $1`, [h.id], obsB)).j; const op2 = O();
    const t2 = await op1(async x => { await x.query(`update public.hospedes set nome = 'Alterado', ultima_operacao_id = $1 where id = $2`, [op2, h.id]); await F31(x, op2, 'HOSPEDE'); });
    assert.equal(t2.erro, null); const l2 = (await logs(op2)).find(l => l.entidade === 'hospedes'); assert.deepEqual(l2.dados_antes, antes); assert.equal(l2.acao, 'HOSPEDE');
});

test('E2 AC-LOG-10 alteração sem log rejeitada (insert/update/delete/truncate) com rollback verificado por segunda conexão', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR(); const op = O();
    let t = await op1(async x => { await x.query(`update public.hospedes set nome = 'SemLog', ultima_operacao_id = $1 where id = $2`, [op, base.id]); });
    assert.equal(t.erro?.code, 'RS011'); assert.notEqual((await um(`select nome from public.hospedes where id=$1`, [base.id], obsB)).nome, 'SemLog');
    const h = hosp(op); t = await op1(async x => { await x.query(h.sql); }); assert.equal(t.erro?.code, 'RS011'); assert.equal(await existe('hospedes', h.id), 0);
    t = await op1(async x => { await x.query(`delete from public.hospedes where id = $1`, [base.id]); }); assert.equal(t.erro?.code, 'RS011'); assert.equal(await existe('hospedes', base.id), 1);
    t = await op1(async x => { await x.query(`truncate public.reservas`); }); assert.equal(t.erro?.code, 'RS011');
    // alteração sem nova operação (ultima_operacao_id inalterado) mesmo com log
    t = await op1(async x => { await x.query(`update public.hospedes set nome = 'MesmaOp' where id = $1`, [base.id]); await F31(x, base.op, 'HOSPEDE'); });
    assert.ok(t.erro?.code === 'RS011', 'reutilizar operacao_id anterior não justifica nova alteração'); assert.equal((await logs(base.op)).filter(l => l.entidade === 'hospedes').length, 1);
    // alteração sem operação (ultima_operacao_id nulo)
    t = await op1(async x => { await x.query(`update public.hospedes set nome = 'SemOp', ultima_operacao_id = null where id = $1`, [base.id]); const o2 = O(); await F31(x, o2, 'HOSPEDE'); });
    assert.equal(t.erro?.code, 'RS011');
});

test('E3 log legítimo não justifica outra alteração; id/operacao_id/hash/cabeçalho/conjunto/duplicidade divergentes são rejeitados', SO_SEQUENCIAL, async () => {
    const a = await SEMEAR(), b = await SEMEAR(); const op = O(), opB = O();
    // log legítimo para A + alteração de B sem log
    let t = await op1(async x => { await x.query(`update public.hospedes set nome='A1', ultima_operacao_id=$1 where id=$2`, [op, a.id]); await x.query(`update public.hospedes set nome='B1', ultima_operacao_id=$1 where id=$2`, [opB, b.id]); await F31(x, op, 'HOSPEDE'); });
    assert.equal(t.erro?.code, 'RS011');
    // alteração após o registro (hash final diverge)
    t = await op1(async x => { await x.query(`update public.hospedes set nome='A2', ultima_operacao_id=$1 where id=$2`, [op, a.id]); await F31(x, op, 'HOSPEDE'); await x.query(`update public.hospedes set nome='A3' where id=$1`, [a.id]); });
    assert.equal(t.erro?.code, 'RS011'); assert.notEqual((await um(`select nome from public.hospedes where id=$1`, [a.id], obsB)).nome, 'A3');
    // logs forjados à mão (proprietário): o log base é COMPLETO e correto (dados_antes do ledger, dados_depois = estado final, hash correto, cabeçalho coerente);
    // cada caso altera UMA condição e exige a mensagem da verificação específica (H02: cada teste isola a condição verificada, sem reprovar por outro campo)
    const completo = async (x, tabela, id) => { const e = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.${tabela} t where t.id = $1`, [id], x);
        const ant = (await um(`select estado_antes j from e07_proto.ledger where txid = txid_current() and entidade = $1 and entidade_id = $2`, [tabela, id], x))?.j ?? null; return {...e, ant}; };
    const logi = async (x, o, id, over = {}) => { const e = await completo(x, 'hospedes', id); const l = {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: id,
            estado_hash: e.h, dados_antes: JSON.stringify(e.ant), dados_depois: JSON.stringify(e.j), ...(typeof over === 'function' ? over(e) : over)}; await x.query(ins('reservas_log', l)); return {...e, hash: l.estado_hash}; };
    const cab = (x, o, lista, over = {}, der = []) => { const dd = {contagem: lista.length, entidades: lista, derivadas: der, contagem_derivadas: der.length, ...over};
        return x.query(`insert into public.reservas_log(acao, usuario, usuario_id, perfil, origem, operacao_id, entidade, entidade_id, dados_depois, estado_hash) values ('HOSPEDE','f',$1,'gerencia','usuario',$2::uuid,'operacao',$2::uuid::text,$3::jsonb, encode(sha256(convert_to($3::jsonb::text,'UTF8')),'hex'))`, [U.ger, o, JSON.stringify(dd)]); };
    const el = (id, h) => ({entidade: 'hospedes', entidade_id: id, estado_hash: h});
    const alterar = async (x, id, o) => { await x.query(`update public.hospedes set nome = nome || '+', ultima_operacao_id = $1 where id = $2`, [o, id]); };
    const um1 = async (x, o, over = {}, id = a.id) => { await alterar(x, id, o); const e = await logi(x, o, id, over); await cab(x, o, [el(id, e.hash)]); return e; };
    const casos = {   // [função, regex da mensagem esperada]
        'hash divergente (log e cabeçalho coerentes entre si)': [async x => { const o = O(); await alterar(x, a.id, o); await logi(x, o, a.id, {estado_hash: 'ff'.repeat(32)}); await cab(x, o, [el(a.id, 'ff'.repeat(32))]); }, /hash do log diverge/],
        'dados_depois ausente, hash correto': [x => um1(x, O(), {dados_depois: null}), /dados_depois ausente ou divergente/],
        'dados_depois adulterado (um campo), hash correto': [x => um1(x, O(), e => ({dados_depois: JSON.stringify({...e.j, nome: 'ADULTERADO'})})), /dados_depois ausente ou divergente/],
        'dados_depois com campo removido, hash correto': [x => um1(x, O(), e => { const j = {...e.j}; delete j.apto; return {dados_depois: JSON.stringify(j)}; }), /dados_depois ausente ou divergente/],
        'dados_depois com campo extra, hash correto': [x => um1(x, O(), e => ({dados_depois: JSON.stringify({...e.j, extra: 1})})), /dados_depois ausente ou divergente/],
        'dados_depois de OUTRA entidade, hash correto': [async x => { const o = O(); await alterar(x, a.id, o); const eb = await um(`select to_jsonb(t) j from public.hospedes t where id = $1`, [b.id], x); const e = await logi(x, o, a.id, {dados_depois: JSON.stringify(eb.j)}); await cab(x, o, [el(a.id, e.hash)]); }, /dados_depois ausente ou divergente/],
        'dados_depois correto mas hash de outro conteúdo': [x => um1(x, O(), {estado_hash: 'ab'.repeat(32)}), /hash do log diverge|cabeçalho diverge/],
        'operacao_id divergente': [async x => { const o = O(), o2 = O(); await alterar(x, a.id, o); const e = await logi(x, o2, a.id); await cab(x, o2, [el(a.id, e.hash)]); }, /operacao_id do log diverge/],
        'entidade_id divergente (log de B para alteração de A)': [async x => { const o = O(); await alterar(x, a.id, o); const e = await logi(x, o, b.id); await cab(x, o, [el(b.id, e.hash)]); }, /sem alteração correspondente|sem log de auditoria/],
        'autor divergente': [x => um1(x, O(), {usuario_id: U.rec, perfil: 'recepcao'}), /autor do log diverge/],
        'perfil incompatível': [x => um1(x, O(), {perfil: 'financeiro'}), /perfil do log incompatível|logs individuais incoerentes/],
        'cabeçalho incompleto (omite entidade alterada)': [async x => { const o = O(); await alterar(x, a.id, o); await alterar(x, b.id, o); const ea = await logi(x, o, a.id); await logi(x, o, b.id); await cab(x, o, [el(a.id, ea.hash)], {contagem: 1}); }, /contagem do cabeçalho diverge/],
        'contagem divergente': [async x => { const o = O(); await alterar(x, a.id, o); const e = await logi(x, o, a.id); await cab(x, o, [el(a.id, e.hash)], {contagem: 2}); }, /contagem do cabeçalho diverge/],
        'entidade extra no cabeçalho': [async x => { const o = O(); await alterar(x, a.id, o); const e = await logi(x, o, a.id); await cab(x, o, [el(a.id, e.hash), el(b.id, e.hash)]); }, /contagem do cabeçalho diverge/],
        'log de entidade não alterada': [async x => { const o = O(); await alterar(x, a.id, o); const e = await logi(x, o, a.id); const eb = await um(`select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h, to_jsonb(t) j from public.hospedes t where id = $1`, [b.id], x);
            await x.query(ins('reservas_log', {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: b.id, estado_hash: eb.h, dados_antes: JSON.stringify(eb.j), dados_depois: JSON.stringify(eb.j)})); await cab(x, o, [el(a.id, e.hash), el(b.id, eb.h)]); }, /sem alteração correspondente/],
        'log duplicado': [async x => { const o = O(); await alterar(x, a.id, o); const e = await logi(x, o, a.id); await logi(x, o, a.id); await cab(x, o, [el(a.id, e.hash)]); }, /log duplicado|contagem do cabeçalho diverge/],
        'sem cabeçalho': [async x => { const o = O(); await alterar(x, a.id, o); await logi(x, o, a.id); }, /sem cabeçalho único/],
        'cabeçalho duplicado': [async x => { const o = O(); await alterar(x, a.id, o); const e = await logi(x, o, a.id); await cab(x, o, [el(a.id, e.hash)]); await cab(x, o, [el(a.id, e.hash)]); }, /cabeçalho duplicado|cabeçalho único/],
        'dados_antes divergente': [x => um1(x, O(), {dados_antes: '{"x":1}'}), /dados_antes diverge/],
        'log de transação anterior': [x => um1(x, O(), {transacao: 1}), /outra transação|sem log de auditoria/]};
    for (const [nome, [fn, re]] of Object.entries(casos)) {
        const r = await op1(fn); assert.equal(r.erro?.code, 'RS011', `${nome}: ${r.erro?.message}`); assert.match(r.erro.message, re, `${nome}: rejeitado por outro motivo — ${r.erro.message}`);
        assert.equal((await um(`select count(*)::int n from public.hospedes where id=$1 and nome like '%+'`, [a.id], obsB)).n, 0, `${nome}: sem efeito persistido`);
    }
    // controle positivo (H02): log COMPLETO — dados_antes do ledger, dados_depois = estado final, hash — é aceito; o harness dos casos não reprova por outro motivo
    const ok = await op1(async x => { await um1(x, O()); });
    assert.equal(ok.erro, null, String(ok.erro?.message));
    // controle negativo do controle: o mesmo log SEM dados_depois (aceito pelo código anterior) agora é rejeitado
    assert.equal((await op1(x => um1(x, O(), {dados_depois: null}))).erro?.code, 'RS011');
    // segunda operação sobre a mesma entidade na mesma transação: RS011 já em F31 (regra 3) e na verificação
    const o1 = O(), o2 = O();
    const dup = await op1(async x => { await x.query(`update public.hospedes set nome='D1', ultima_operacao_id=$1 where id=$2`, [o1, b.id]); await F31(x, o1, 'HOSPEDE'); await x.query(`update public.hospedes set nome='D2', ultima_operacao_id=$1 where id=$2`, [o2, b.id]); await F31(x, o2, 'HOSPEDE'); });
    assert.equal(dup.erro?.code, 'RS011');
});

test('E4 autor/perfil: F31 rejeita sem perfil ativo; troca de identidade antes do commit é detectada; origem rotina exige execução', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR();
    for (const uid of [U.sem, U.ina, U.ghost, null]) {
        const op = O(); const r = await op1(async x => { await x.query(`update public.hospedes set nome='E4', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'HOSPEDE'); }, {uid});
        assert.equal(r.erro?.code, 'RS011', `uid ${uid}`);
    }
    const op = O();
    let r = await op1(async x => { await x.query(`update public.hospedes set nome='E4b', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'HOSPEDE'); await x.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.rec]); });
    assert.equal(r.erro?.code, 'RS011', 'autor do log diverge do autor no commit');
    const op3 = O(); r = await op1(async x => { await x.query(`update public.hospedes set nome='E4c', ultima_operacao_id=$1 where id=$2`, [op3, base.id]); await F31(x, op3, 'HOSPEDE', null, 'rotina', null); }, {uid: null});
    assert.equal(r.erro?.code, 'RS011');
    const exec = O(), op4 = O(); r = await op1(async x => { await x.query(`update public.hospedes set nome='E4d', ultima_operacao_id=$1 where id=$2`, [op4, base.id]); await F31(x, op4, 'HOSPEDE', null, 'rotina', exec); }, {uid: null});
    assert.equal(r.erro, null, String(r.erro?.message)); const l = (await logs(op4)).find(z => z.entidade === 'hospedes'); assert.equal(l.origem, 'rotina'); assert.equal(l.execucao_id, exec); assert.equal(l.perfil, null);
    for (const k of ['rec', 'ost', 'fin']) { const o = O(); const rr = await op1(async x => { await x.query(`update public.hospedes set nome=$3, ultima_operacao_id=$1 where id=$2`, [o, base.id, `P-${k}`]); await F31(x, o, 'HOSPEDE'); }, {uid: U[k]}); assert.equal(rr.erro, null); assert.equal((await logs(o)).find(z => z.entidade === 'hospedes').perfil, PERFIL[k]); }
});

test('E5 falha ao criar log desfaz a alteração (rollback integral); falhas após o registro também; verificação em segunda conexão', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR(); const antes = (await um(`select to_jsonb(t) j from public.hospedes t where id=$1`, [base.id], obsB)).j; const n0 = (await um(`select count(*)::int n from public.reservas_log`, [], obsB)).n;
    const op = O(); const h = hosp(op);
    let r = await op1(async x => { await x.query(h.sql); await x.query(`update public.hospedes set nome='X', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'ACAO_INVALIDA'); });
    assert.equal(r.erro?.code, '23514');
    r = await op1(async x => { await x.query(`update public.hospedes set nome='X', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'CORRECAO', ''); });   // CORRECAO sem motivo
    assert.equal(r.erro?.code, '23514');
    r = await op1(async x => { await x.query(`update public.hospedes set nome='X', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'HOSPEDE'); await x.query(`select 1/0`); });
    assert.equal(r.erro?.code, '22012');
    assert.deepEqual((await um(`select to_jsonb(t) j from public.hospedes t where id=$1`, [base.id], obsB)).j, antes); assert.equal(await existe('hospedes', h.id), 0);
    assert.equal((await um(`select count(*)::int n from public.reservas_log`, [], obsB)).n, n0);
});

test('E6 AC-LOG-13 exclusão com tombstone (inclusive derivadas em cascata); tombstone sem exclusão e exclusão sem tombstone rejeitados', SO_SEQUENCIAL, async () => {
    const opA = O(), opB = O(); const A = O(), B = O();
    const blq = (id, op, origem = null) => ins('reservas', {id, data: FUT, horario: '21:00', original_base: '21:00', posicao: origem ? 2 : 1, paxs: 0, natureza: origem ? 'bloqueio_derivado' : 'bloqueio_manual', bloqueado: true, tipo_cliente: null, bloqueio_origem_id: origem, ultima_operacao_id: op});
    let r = await op1(async x => { await x.query(blq(A, opA)); await x.query(blq(B, opA, A)); await F31(x, opA, 'CRIAR'); }); assert.equal(r.erro, null, String(r.erro?.message));
    assert.equal(await existe('reservas', A), 1); assert.equal(await existe('reservas', B), 1);
    const estA = (await um(`select to_jsonb(t) j from public.reservas t where id=$1`, [A], obsB)).j, estB = (await um(`select to_jsonb(t) j from public.reservas t where id=$1`, [B], obsB)).j;
    // exclusão sem tombstone
    r = await op1(async x => { await x.query(`delete from public.reservas where id=$1`, [A]); }); assert.equal(r.erro?.code, 'RS011'); assert.equal(await existe('reservas', B), 1);
    // tombstone declarado para linha que não foi excluída
    r = await op1(async x => { await x.query(`update public.reservas set ultima_operacao_id=$1 where id=$2`, [opB, A]); await F31(x, opB, 'EXCLUIR', null, 'usuario', null, [{entidade: 'reservas', entidade_id: A}]); });
    assert.equal(r.erro?.code, 'RS011');
    // exclusão em cascata: raiz + derivada com tombstones e cabeçalho
    r = await op1(async x => { await x.query(`delete from public.reservas where id=$1`, [A]); await F31(x, opB, 'EXCLUIR', null, 'usuario', null, [{entidade: 'reservas', entidade_id: A}, {entidade: 'reservas', entidade_id: B}]); });
    assert.equal(r.erro, null, String(r.erro?.message)); assert.equal(await existe('reservas', A), 0); assert.equal(await existe('reservas', B), 0);
    const L = await logs(opB); const t = L.filter(l => l.entidade === 'reservas'); assert.equal(t.length, 2);
    for (const l of t) { assert.equal(l.estado_hash, null); assert.equal(l.acao, 'EXCLUIR'); assert.equal(l.dados_depois, null); assert.deepEqual(l.dados_antes, l.entidade_id === A ? estA : estB); }
    assert.equal(L.find(l => l.entidade === 'operacao').dados_depois.contagem, 2);
    // cascata sem declarar a derivada: a derivada excluída fica sem tombstone → RS011
    const C = O(), D = O(), opC = O();
    await op1(async x => { await x.query(blq(C, opC)); await x.query(blq(D, opC, C)); await F31(x, opC, 'CRIAR'); });
    r = await op1(async x => { const o = O(); await x.query(`delete from public.reservas where id=$1`, [C]); await F31(x, o, 'EXCLUIR', null, 'usuario', null, [{entidade: 'reservas', entidade_id: C}]); });
    assert.equal(r.erro?.code, 'RS011'); assert.equal(await existe('reservas', D), 1);
});

test('E7 AC-LOG-14 múltiplas alterações da mesma entidade na operação → um registro, hash final; criada e removida na mesma operação não gera linha', SO_SEQUENCIAL, async () => {
    const op = O(); const h = hosp(op);
    const r = await op1(async x => { await x.query(h.sql); await x.query(`update public.hospedes set nome='M1' where id=$1`, [h.id]); await x.query(`update public.hospedes set nome='M2' where id=$1`, [h.id]);
        const efemero = hosp(op); await x.query(efemero.sql); await x.query(`delete from public.hospedes where id=$1`, [efemero.id]); await F31(x, op, 'CRIAR'); });
    assert.equal(r.erro, null, String(r.erro?.message));
    const L = (await logs(op)).filter(l => l.entidade === 'hospedes'); assert.equal(L.length, 1); assert.equal(L[0].dados_depois.nome, 'M2'); assert.equal(L[0].dados_antes, null);
    assert.equal((await logs(op)).find(l => l.entidade === 'operacao').dados_depois.contagem, 1);
    // só criada+removida: não há o que auditar → commit sem F31 passa; F31 chamada recusa (operação vazia)
    const e = hosp(O()); let t = await op1(async x => { await x.query(e.sql); await x.query(`delete from public.hospedes where id=$1`, [e.id]); }); assert.equal(t.erro, null);
    const op2 = O(); const e2 = hosp(op2); t = await op1(async x => { await x.query(e2.sql); await x.query(`delete from public.hospedes where id=$1`, [e2.id]); await F31(x, op2, 'CRIAR'); }); assert.equal(t.erro?.code, 'RS011');
    // atualização em estados sucessivos de uma entidade existente: dados_antes = início da operação
    const base = await SEMEAR(); const antes = (await um(`select to_jsonb(t) j from public.hospedes t where id=$1`, [base.id], obsB)).j; const op3 = O();
    t = await op1(async x => { await x.query(`update public.hospedes set nome='S1', ultima_operacao_id=$1 where id=$2`, [op3, base.id]); await x.query(`update public.hospedes set nome='S2' where id=$1`, [base.id]); await F31(x, op3, 'HOSPEDE'); });
    assert.equal(t.erro, null); const l = (await logs(op3)).find(z => z.entidade === 'hospedes'); assert.deepEqual(l.dados_antes, antes); assert.equal(l.dados_depois.nome, 'S2');
});

test('E8 AC-LOG-15 transação correta: log de transação anterior não justifica; subtransações/savepoints; transação sem alterações auditáveis; SET CONSTRAINTS', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR();
    // log legítimo anterior copiado para a transação atual (mesmo conteúdo, transacao antiga) — rejeitado
    const op = O(); const prev = await op1(async x => { await x.query(`update public.hospedes set nome='T1', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'HOSPEDE'); }); assert.equal(prev.erro, null);
    const op2 = O(); const rr = await op1(async x => { await x.query(`update public.hospedes set nome='T2', ultima_operacao_id=$1 where id=$2`, [op2, base.id]);
        const h = (await um(`select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [base.id], x)).h;
        await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,entidade,entidade_id,estado_hash,transacao) values ('HOSPEDE','f',$1,'gerencia','usuario',$2,'hospedes',$3,$4,$5)`, [U.ger, op2, base.id, h, prev.txid]); });
    assert.equal(rr.erro?.code, 'RS011');
    // savepoints: (a) tudo dentro do savepoint desfeito → sem resíduo e commit passa
    let t = await op1(async x => { const o = O(); await x.query('savepoint s1'); await x.query(`update public.hospedes set nome='SP1', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await F31(x, o, 'HOSPEDE'); await x.query('rollback to savepoint s1'); });
    assert.equal(t.erro, null); assert.notEqual((await um(`select nome from public.hospedes where id=$1`, [base.id], obsB)).nome, 'SP1');
    // (b) alteração desfeita, log mantido fora do savepoint → log sem alteração → RS011
    t = await op1(async x => { const o = O(); await x.query(`update public.hospedes set nome='SP2', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await x.query('savepoint s2'); await x.query(`update public.hospedes set nome='SP2b' where id=$1`, [base.id]);
        await x.query('rollback to savepoint s2'); await F31(x, o, 'HOSPEDE'); await x.query('savepoint s3'); await x.query(`update public.hospedes set nome='SP2c' where id=$1`, [base.id]); await x.query('rollback to savepoint s3'); });
    assert.equal(t.erro, null, 'alteração parcial desfeita: estado final é o do início do savepoint; log coerente');
    // (c) alteração em subtransação liberada + F31 depois: txid do nível superior
    const o3 = O(); t = await op1(async x => { await x.query('savepoint s4'); await x.query(`update public.hospedes set nome='SP3', ultima_operacao_id=$1 where id=$2`, [o3, base.id]); await x.query('release savepoint s4'); await F31(x, o3, 'HOSPEDE'); });
    assert.equal(t.erro, null); assert.equal((await logs(o3)).find(l => l.entidade === 'hospedes').transacao, t.txid);
    // (d) subtransação que falha e é descartada (exceção capturada) não deixa ledger: alteração só na subtransação desfeita, F31 só para a outra entidade
    const outra = await SEMEAR(), o4 = O();
    t = await op1(async x => { await x.query(`update public.hospedes set nome='SP4', ultima_operacao_id=$1 where id=$2`, [o4, outra.id]); await x.query('savepoint s5'); await x.query(`update public.hospedes set nome='SP4x', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); await x.query('rollback to savepoint s5'); await F31(x, o4, 'HOSPEDE'); });
    assert.equal(t.erro, null, String(t.erro?.message));
    // (e) log criado numa subtransação desfeita, alteração mantida → sem log → RS011
    const o5 = O(); t = await op1(async x => { await x.query(`update public.hospedes set nome='SP5', ultima_operacao_id=$1 where id=$2`, [o5, base.id]); await x.query('savepoint s6'); await F31(x, o5, 'HOSPEDE'); await x.query('rollback to savepoint s6'); });
    assert.equal(t.erro?.code, 'RS011');
    // transação sem alterações auditáveis: leitura, entidade não auditável, notificacoes.lido_por, perfis_funcionario
    t = await op1(async x => { await x.query(`select count(*) from public.hospedes`); await x.query(`update public.perfis_funcionario set nome_exibicao = nome_exibicao where user_id=$1`, [U.rec]); await x.query(`update public.notificacoes set lido_por = lido_por`); });
    assert.equal(t.erro, null, String(t.erro?.message));
    // SET CONSTRAINTS ALL IMMEDIATE não contorna: alteração sem log rejeitada na própria instrução
    t = await op1(async x => { await x.query(`set constraints all immediate`); await x.query(`update public.hospedes set nome='IM', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); }); assert.equal(t.erro?.code, 'RS011');
});

test('E9 correção retroativa (RS005): só gerência + CORRECAO + motivo; exceção de atendimento em curso; origem interna isenta', SO_SEQUENCIAL, async () => {
    const hid = (await SEMEAR()).id; const op0 = O(); const R = reserva(op0, hid, {data: PASSADO});
    let t = await op1(async x => { await x.query(R.sql); await F31(x, op0, 'CRIAR', null, 'sistema'); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
    const alt = (acao, motivo, uid) => op1(async x => { const o = O(); await x.query(`update public.reservas set obs = 'r', ultima_operacao_id = $1 where id = $2`, [o, R.id]); await F31(x, o, acao, motivo); }, {uid});
    assert.equal((await alt('EDITAR', null, U.rec)).erro?.code, 'RS005'); assert.equal((await alt('EDITAR', null, U.ger)).erro?.code, 'RS005');
    assert.equal((await alt('CORRECAO', 'ajuste', U.rec)).erro?.code, 'RS005'); assert.equal((await alt('CORRECAO', '', U.ger)).erro?.code, '23514');
    assert.equal((await alt('CORRECAO', 'ajuste de data operacional', U.ger)).erro, null);
    // exceção: atendimento em curso (inicio_mesa sem fim_mesa) pode ser alterado por equipe autorizada sem CORRECAO
    const C = reserva(O(), hid, {data: PASSADO, posicao: 1, status_recepcao: 'chegou', inicio_mesa: new Date(Date.now() - 3600e3).toISOString()});
    const opc = C.sql && (await (async () => { const o = O(); const r = await op1(async x => { await x.query(ins('reservas', {id: C.id, hospede_id: hid, data: PASSADO, horario: '20:00', original_base: '20:00', posicao: 1, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede', status_recepcao: 'chegou', inicio_mesa: new Date(Date.now() - 3600e3).toISOString(), ultima_operacao_id: o})); await F31(x, o, 'CRIAR', null, 'sistema'); }, {uid: null}); return r; })());
    assert.equal(opc.erro, null, String(opc.erro?.message));
    const oc = O(); t = await op1(async x => { await x.query(`update public.reservas set obs_atendimento = coalesce(obs_atendimento, '') || 'obs', ultima_operacao_id=$1 where id=$2`, [oc, C.id]); await F31(x, oc, 'OBSERVAR'); }, {uid: U.rec});   // F37: só obs_atendimento (H07)
    assert.equal(t.erro, null, String(t.erro?.message));
    // origem rotina/sistema não é "sessão de usuário": isenta
    const os = O(); t = await op1(async x => { await x.query(`update public.reservas set obs='sys', ultima_operacao_id=$1 where id=$2`, [os, R.id]); await F31(x, os, 'NOSHOW', null, 'rotina', O()); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
});

test('E10 notificações (H08): fixture determinística gera a derivada; vínculo, resolução sem/com auditoria, lido_por fora; persistência e rollback em 2ª conexão', SO_SEQUENCIAL, async () => {
    const hoje = await HOJE_SP();
    const op = O(); const h = hosp(op); const r = reserva(op, h.id, {data: hoje, horario: '21:30', original_base: '21:30', posicao: 0});
    const t = await op1(async x => { await x.query(h.sql); await x.query(r.sql); await F31(x, op, 'CRIAR'); }); assert.equal(t.erro, null, String(t.erro?.message));
    // (1) a notificação EXISTE (asserção explícita; sem retorno antecipado) e está vinculada à reserva de origem
    const nots = await q(`select id, reserva_id, resolvido_em, lido_por from public.notificacoes where reserva_id = $1`, [r.id], obsB);
    assert.equal(nots.length, 1, 'a reserva do dia operacional atual gera exatamente uma notificação derivada (G04): a fixture exercita a auditoria de notificações');
    const nid = nots[0].id; assert.equal(nots[0].reserva_id, r.id); assert.equal(nots[0].resolvido_em, null);
    const cab = (await logs(op)).find(l => l.entidade === 'operacao');
    assert.deepEqual(cab.dados_depois.derivadas, [{entidade: 'notificacoes', entidade_id: nid}], 'derivada declarada no cabeçalho da operação de origem'); assert.equal(cab.dados_depois.contagem_derivadas, 1);
    assert.equal((await logs(op)).filter(l => l.entidade === 'notificacoes').length, 0, 'inserção derivada não gera log de entidade (só declaração no cabeçalho)');
    // (2) derivada sem vínculo: insert direto (sem origem na transação / sem reserva_id) → RS011 e nada persiste
    const op9 = O(); const fut2 = reserva(op9, h.id, {horario: '09:15', original_base: '09:15'});
    assert.equal((await op1(async x => { await x.query(fut2.sql); await F31(x, op9, 'CRIAR'); })).erro, null);
    const n0 = (await um(`select count(*)::int n from public.notificacoes`, [], obsB)).n;
    let nr = await op1(async x => { await x.query(`insert into public.notificacoes(texto, reserva_id) values ('sint', $1)`, [fut2.id]); }); assert.equal(nr.erro?.code, 'RS011');
    nr = await op1(async x => { await x.query(`insert into public.notificacoes(texto) values ('sem origem')`); }); assert.equal(nr.erro?.code, 'RS011');
    assert.equal((await um(`select count(*)::int n from public.notificacoes`, [], obsB)).n, n0, 'rollback: nenhuma notificação persistida');
    // (3) lido_por fora do vínculo: sem log e sem ledger; persiste
    const lp = await op1(async x => { await x.query(`update public.notificacoes set lido_por = array[$2::uuid] where id=$1`, [nid, U.rec]); return (await um(`select count(*)::int n from e07_proto.ledger where txid = txid_current() and entidade = 'notificacoes'`, [], x)).n; });
    assert.equal(lp.erro, null, String(lp.erro?.message)); assert.equal(lp.out, 0, 'lido_por não é capturado pelo vínculo de auditoria');
    assert.deepEqual((await um(`select lido_por from public.notificacoes where id=$1`, [nid], obsB)).lido_por, [U.rec], 'persistido (2ª conexão)');
    // (4) resolução SEM auditoria rejeitada (com e sem operacao_id), com rollback verificado em 2ª conexão
    const o2 = O(); const naoResolvida = async () => assert.equal((await um(`select resolvido_em from public.notificacoes where id=$1`, [nid], obsB)).resolvido_em, null, 'rollback: notificação continua não resolvida');
    let rr = await op1(async x => { await x.query(`update public.notificacoes set resolvido_em = now(), resolvido_por = 'x', resolvido_por_id = '${U.rec}', ultima_operacao_id=$1 where id=$2`, [o2, nid]); });
    assert.equal(rr.erro?.code, 'RS011'); assert.match(rr.erro.message, /sem log de auditoria/); await naoResolvida();
    rr = await op1(async x => { await x.query(`update public.notificacoes set resolvido_em = now(), resolvido_por = 'x', resolvido_por_id = '${U.rec}' where id=$1`, [nid]); });
    assert.equal(rr.erro?.code, 'RS011'); assert.match(rr.erro.message, /operacao_id único/); await naoResolvida();
    // (5) resolução COM auditoria válida aprovada; log por entidade completo e coerente
    rr = await op1(async x => { await x.query(`update public.notificacoes set resolvido_em = now(), resolvido_por = 'x', resolvido_por_id = '${U.rec}', ultima_operacao_id=$1 where id=$2`, [o2, nid]); await F31(x, o2, 'NOTIFICACAO'); });
    assert.equal(rr.erro, null, String(rr.erro?.message));
    const ln = (await logs(o2)).filter(l => l.entidade === 'notificacoes'); assert.equal(ln.length, 1);
    const fin = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.notificacoes t where id=$1`, [nid], obsB);
    assert.notEqual(fin.j.resolvido_em, null); assert.equal(ln[0].entidade_id, nid); assert.equal(ln[0].operacao_id, o2); assert.equal(ln[0].acao, 'NOTIFICACAO');
    assert.deepEqual(ln[0].dados_depois, fin.j); assert.equal(ln[0].estado_hash, fin.h); assert.equal(ln[0].dados_antes.resolvido_em, null); assert.deepEqual(ln[0].dados_antes.lido_por, [U.rec]);
    const cab2 = (await logs(o2)).find(l => l.entidade === 'operacao').dados_depois; assert.equal(cab2.contagem, 1); assert.deepEqual(cab2.derivadas, []);
    // (6) resolução alterada depois do log (estado final diverge) → RS011; rollback
    const o3 = O(); rr = await op1(async x => { await x.query(`update public.notificacoes set resolvido_por = 'y', ultima_operacao_id=$1 where id=$2`, [o3, nid]); await F31(x, o3, 'NOTIFICACAO'); await x.query(`update public.notificacoes set resolvido_por = 'z' where id=$1`, [nid]); });
    assert.equal(rr.erro?.code, 'RS011'); assert.equal((await um(`select resolvido_por from public.notificacoes where id=$1`, [nid], obsB)).resolvido_por, 'x');
});

test('EH08 H08 notificação derivada criada e resolvida na MESMA transação: a resolução não é tratada apenas como efeito derivado', SO_SEQUENCIAL, async () => {
    const hoje = await HOJE_SP(); const mk = (op, hid, hh) => reserva(op, hid, {data: hoje, horario: hh, original_base: hh});
    const resolver = (o, rid) => `update public.notificacoes set resolvido_em = now(), resolvido_por = 'x', resolvido_por_id = '${U.rec}', ultima_operacao_id = '${o}' where reserva_id = '${rid}'`;
    const nDe = async rid => (await q(`select id, resolvido_em from public.notificacoes where reserva_id = $1`, [rid], obsB));
    // (1) mesma operação: derivada declarada no cabeçalho E log por entidade do estado final (resolvido)
    let o = O(); let h = hosp(o); let rs = mk(o, h.id, '22:00');
    let t = await op1(async x => { await x.query(h.sql); await x.query(rs.sql); await x.query(resolver(o, rs.id)); await F31(x, o, 'CRIAR'); });
    assert.equal(t.erro, null, String(t.erro?.message)); let ns = await nDe(rs.id); assert.equal(ns.length, 1); assert.notEqual(ns[0].resolvido_em, null);
    let L = await logs(o); const ln = L.filter(l => l.entidade === 'notificacoes'); assert.equal(ln.length, 1, 'a resolução gera log de entidade (antes: classificada só como derivada, sem log)');
    const fin = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.notificacoes t where id=$1`, [ns[0].id], obsB);
    assert.deepEqual(ln[0].dados_depois, fin.j); assert.equal(ln[0].estado_hash, fin.h); assert.equal(ln[0].dados_antes, null, 'criada na própria operação: sem estado anterior');
    const c1 = L.find(l => l.entidade === 'operacao').dados_depois; assert.equal(c1.contagem, 3); assert.deepEqual(c1.derivadas, [{entidade: 'notificacoes', entidade_id: ns[0].id}]); assert.equal(c1.contagem_derivadas, 1);
    // (2) resolução da derivada SEM operacao_id: a resolução não pode passar como mero efeito derivado → RS011, rollback
    o = O(); h = hosp(o); rs = mk(o, h.id, '22:15');
    t = await op1(async x => { await x.query(h.sql); await x.query(rs.sql); await x.query(`update public.notificacoes set resolvido_em = now(), resolvido_por = 'x', resolvido_por_id = '${U.rec}' where reserva_id = $1`, [rs.id]); await F31(x, o, 'CRIAR'); });
    assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /operacao_id único/); assert.equal(await existe('reservas', rs.id), 0); assert.equal((await nDe(rs.id)).length, 0);
    // (3) resolução com log adulterado/ausente: resolvida depois do F31 → RS011 (estado final diverge do log); rollback
    o = O(); h = hosp(o); rs = mk(o, h.id, '22:30');
    t = await op1(async x => { await x.query(h.sql); await x.query(rs.sql); await F31(x, o, 'CRIAR'); await x.query(resolver(o, rs.id)); });
    assert.equal(t.erro?.code, 'RS011'); assert.equal(await existe('reservas', rs.id), 0);
    // (4) duas operações: reserva (e a derivada) na operação A; resolução na operação B — A declara a derivada, B registra a resolução
    const oa = O(), ob = O(); h = hosp(oa); rs = mk(oa, h.id, '22:45');
    t = await op1(async x => { await x.query(h.sql); await x.query(rs.sql); const pre = (await um(`select to_jsonb(t) j from public.notificacoes t where reserva_id = $1`, [rs.id], x)).j;   // estado imediatamente anterior à resolução (já criada pela operação A)
        await x.query(resolver(ob, rs.id)); await F31(x, oa, 'CRIAR'); await F31(x, ob, 'NOTIFICACAO'); return pre; });
    assert.equal(t.erro, null, String(t.erro?.message)); ns = await nDe(rs.id); const pre4 = t.out;
    const cA = (await logs(oa)).find(l => l.entidade === 'operacao').dados_depois, LB = await logs(ob);
    assert.deepEqual(cA.derivadas, [{entidade: 'notificacoes', entidade_id: ns[0].id}]); assert.equal(cA.contagem, 2, 'A: hóspede e reserva');
    assert.equal(LB.filter(l => l.entidade === 'notificacoes').length, 1); assert.equal(LB.find(l => l.entidade === 'operacao').dados_depois.contagem, 1); assert.deepEqual(LB.find(l => l.entidade === 'operacao').dados_depois.derivadas, []);
    // H08.1: o registro da resolução (op B) tem dados_antes = estado imediatamente ANTERIOR à resolução (não o nulo da inserção da op A) e dados_depois = estado resolvido
    const lnB = LB.find(l => l.entidade === 'notificacoes'); const finB = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.notificacoes t where id=$1`, [ns[0].id], obsB);
    assert.notEqual(pre4, null); assert.equal(pre4.resolvido_em, null, 'estado anterior: ainda não resolvida'); assert.deepEqual(lnB.dados_antes, pre4, 'dados_antes da op B = estado imediatamente anterior à resolução');
    assert.deepEqual(lnB.dados_depois, finB.j); assert.notEqual(finB.j.resolvido_em, null); assert.equal(lnB.estado_hash, finB.h); assert.equal(lnB.operacao_id, ob); assert.equal(lnB.transacao, t.txid); assert.equal(lnB.usuario_id, U.ger); assert.equal(lnB.perfil, 'gerencia');
    assert.deepEqual((await logs(oa)).filter(l => l.entidade === 'notificacoes'), [], 'a operação A só DECLARA a derivada (sem log de entidade da notificação)');
    assert.deepEqual(LB.find(l => l.entidade === 'operacao').dados_depois.entidades, [{entidade: 'notificacoes', entidade_id: ns[0].id, estado_hash: finB.h}]);
    // contraste: criada e resolvida na MESMA operação (caso (1)) segue com dados_antes nulo (a linha não existia no início da operação) — verificado acima
    // ausência/adulteração do estado anterior detectada (contrato 5.4: dados_antes = estado no início da operação): o livro-razão é adulterado após F31
    for (const [nome, novo] of [['estado anterior ausente (nulo, como a inserção)', 'null'], ['estado anterior adulterado', `jsonb_set(estado_pre_resolucao, '{texto}', '"ADULTERADO"')`]]) {
        const oe = O(), of = O(); const he = hosp(oe), re_ = mk(oe, he.id, nome.startsWith('estado anterior ausente') ? '23:15' : '23:30');
        const bad = await op1(async x => { await x.query(he.sql); await x.query(re_.sql); await x.query(resolver(of, re_.id)); await F31(x, oe, 'CRIAR'); await F31(x, of, 'NOTIFICACAO');
            await x.query(`update e07_proto.ledger set estado_pre_resolucao = ${novo} where txid = txid_current() and entidade = 'notificacoes' and ref_id = $1`, [re_.id]); });
        assert.equal(bad.erro?.code, 'RS011', `${nome}: ${bad.erro?.message}`); assert.match(bad.erro.message, /dados_antes diverge/); assert.equal(await existe('reservas', re_.id), 0, `${nome}: rollback integral`); assert.equal((await nDe(re_.id)).length, 0);
    }
    // F31 sem a captura (estado anterior forçado ao da inserção, como no código anterior): o log com dados_antes nulo seria rejeitado pela verificação corrigida — coberto acima pelo caso 'ausente'
    // (5) F31 da operação de resolução ausente: só A registrada → a resolução (op B) fica sem log → RS011; rollback
    const oc = O(), od = O(); h = hosp(oc); rs = mk(oc, h.id, '23:00');
    t = await op1(async x => { await x.query(h.sql); await x.query(rs.sql); await x.query(resolver(od, rs.id)); await F31(x, oc, 'CRIAR'); });
    assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /sem log de auditoria/); assert.equal(await existe('reservas', rs.id), 0);
});

test('E11 AC-SEC/A10 contexto não privilegiado não forja nem contorna; limite declarado: proprietário/superusuário não é alcançado', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR(); const op = O();
    for (const [role, uid] of [['authenticated', U.ger], ['service_role', null], ['anon', null]]) {
        for (const sql of [ins('reservas_log', {acao: 'CRIAR', usuario: 'f', operacao_id: op, entidade: 'reservas'}), `select e07_proto.f31_registrar('${op}', 'CRIAR')`, `update public.hospedes set nome='x'`,
            `insert into e07_proto.ledger(txid, entidade, entidade_id, existia_antes, existe_depois) values (1,'x','y',false,false)`, `alter table public.hospedes disable trigger all`, `set session_replication_role = replica`,
            `truncate public.reservas_log`, `delete from e07_proto.ledger`])
            assert.equal(await cod(x => x.query(sql), {role, uid, c_: cB}), '42501', `${role}: ${sql}`);
    }
    // limite: o proprietário/superusuário pode desabilitar o vínculo (session_replication_role) — fora do alcance, declarado no relatório
    const bypass = await op1(async x => { await x.query(`set local session_replication_role = replica`); await x.query(`update public.hospedes set nome='bypass', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); });
    assert.equal(bypass.erro, null, 'proprietário privilegiado não é alcançado (limite declarado)');
    await op1(async x => { await x.query(`set local session_replication_role = replica`); await x.query(`update public.hospedes set nome='Sintético' where id=$1`, [base.id]); });
});

test('E12 concorrência: operações em entidades distintas não se bloqueiam; mesma entidade serializa e o estado anterior do segundo é o final do primeiro', SO_SEQUENCIAL, async () => {
    const a = await SEMEAR(), b = await SEMEAR();
    const c2 = await H.conectar(banco2, 's2-4-e07-c2', {instrucaoMs: 60000, travaMs: 10000});
    try {
        const o1 = O(), o2 = O(), o3 = O();
        await cB.query('begin'); await cB.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
        await cB.query(`update public.hospedes set nome='C1', ultima_operacao_id=$1 where id=$2`, [o1, a.id]); await F31(cB, o1, 'HOSPEDE');
        // outra entidade: não bloqueia e confirma
        const rb = await tx(async x => { await x.query(`update public.hospedes set nome='C2', ultima_operacao_id=$1 where id=$2`, [o2, b.id]); await F31(x, o2, 'HOSPEDE'); }, {uid: U.rec, commit: true, c_: c2}); assert.equal(rb.erro, null, String(rb.erro?.message));
        // mesma entidade: bloqueia até o commit da primeira
        const segunda = H.liquidar((async () => { await c2.query('begin'); await c2.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.rec]);
            await c2.query(`update public.hospedes set nome='C3', ultima_operacao_id=$1 where id=$2`, [o3, a.id]); await F31(c2, o3, 'HOSPEDE'); await c2.query('commit'); })());
        assert.equal(await H.esperarBloqueio(obsB, c2, segunda), 'transactionid');
        await cB.query('commit'); await segunda.p; assert.equal(segunda.ok, true, String(segunda.erro?.message));
        const antes3 = (await logs(o3)).find(l => l.entidade === 'hospedes').dados_antes; assert.equal(antes3.nome, 'C1', 'estado anterior do segundo = estado final do primeiro');
        assert.equal((await um(`select nome from public.hospedes where id=$1`, [a.id], obsB)).nome, 'C3');
    } finally { try { await cB.query('rollback'); } catch {} try { await c2.query('rollback'); } catch {} await c2.end(); }
});

test('E13 custo e manutenção do protótipo: sobrecarga medida (informativa), ledger purgável, sem efeito sobre a cadeia oficial', SO_SEQUENCIAL, async () => {
    const N = 60; const medir = async (c_, comLog) => {
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < N; i++) { const op = O(); const h = hosp(op); await c_.query('begin'); await c_.query(h.sql); if (comLog) await F31(c_, op, 'CRIAR', null, 'sistema'); await c_.query('commit'); }
        return Number(process.hrtime.bigint() - t0) / 1e6 / N;
    };
    const semProto = await medir(c, false), comProto = await medir(cB, true);
    console.log(`# E-07 custo médio por operação (1 entidade + F31, ${N} operações): sem protótipo ${semProto.toFixed(2)} ms; com protótipo ${comProto.toFixed(2)} ms`);
    assert.ok(Number.isFinite(semProto) && Number.isFinite(comProto));
    const n0 = (await um(`select count(*)::int n from e07_proto.ledger`, [], cB)).n; assert.ok(n0 > 0);
    const purgadas = (await um(`select e07_proto.purgar_ledger((txid_current() + 1)::bigint) n`, [], cB)).n; assert.equal(Number(purgadas), n0);
    assert.equal((await um(`select count(*)::int n from e07_proto.ledger`, [], cB)).n, 0);
    // verificação continua íntegra após purga
    const op = O(); const h = hosp(op); const r = await op1(async x => { await x.query(h.sql); await F31(x, op, 'CRIAR'); }); assert.equal(r.erro, null);
});

// ============================================== H01–H05: revisão da auditoria independente ==============================================
const HOJE_SP = async () => (await um(`select to_char((now() at time zone 'America/Sao_Paulo')::date, 'YYYY-MM-DD') d`, [], obsB)).d;
const hash_ = (x, tabela, id, chave = 'id') => um(`select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.${tabela} t where t.${chave}::text = $1`, [id], x);

test('EH01 H01 revalidação das constraints diferidas: alteração após a verificação antecipada não persiste', SO_SEQUENCIAL, async () => {
    const a = await SEMEAR(); const ok = async (nome, fn) => { const r = await op1(fn); assert.equal(r.erro, null, `${nome}: ${r.erro?.message}`); };
    const ruim = async (nome, fn, re = /RS011|dados_depois|hash|sem log|tombstone|operacao/) => { const n0 = (await um(`select nome from public.hospedes where id=$1`, [a.id], obsB)).nome; const r = await op1(fn);
        assert.equal(r.erro?.code, 'RS011', `${nome}: ${r.erro?.message}`); assert.match(r.erro.message, re);
        assert.equal((await um(`select nome from public.hospedes where id=$1`, [a.id], obsB)).nome, n0, `${nome}: alteração pós-verificação NÃO pode persistir`); };
    // controle: operação válida com antecipação da verificação e SEM alteração posterior é aceita
    const op0 = O(); await ok('controle', async x => { await x.query(`update public.hospedes set nome='H01-ok', ultima_operacao_id=$1 where id=$2`, [op0, a.id]); await F31(x, op0, 'HOSPEDE'); await x.query(`set constraints all immediate`); });
    const val = async (x, op, nome) => { await x.query(`update public.hospedes set nome=$3, ultima_operacao_id=$1 where id=$2`, [op, a.id, nome]); await F31(x, op, 'HOSPEDE'); };
    // (1) operação válida → SET CONSTRAINTS ALL IMMEDIATE → nova alteração da MESMA entidade e MESMA operação
    let o = O(); await ruim('imediato + nova alteração', async x => { await val(x, o, 'H01-a'); await x.query(`set constraints all immediate`); await x.query(`update public.hospedes set nome='H01-pos' where id=$1`, [a.id]); });
    // (2) antecipação, retorno a DEFERRED e nova alteração (a verificação ocorre só no commit)
    o = O(); await ruim('imediato → deferred + nova alteração', async x => { await val(x, o, 'H01-b'); await x.query(`set constraints all immediate`); await x.query(`set constraints all deferred`); await x.query(`update public.hospedes set nome='H01-pos2' where id=$1`, [a.id]); });
    // (3) antecipação por nome (ledger e log) e várias alterações repetidas
    o = O(); await ruim('antecipação seletiva + alterações repetidas', async x => { await val(x, o, 'H01-c'); await x.query(`set constraints e07_proto.zz_e07_f19_entidade, public.zz_e07_f19_log immediate`);
        for (const n of ['p1', 'p2', 'p3']) await x.query(`update public.hospedes set nome=$2 where id=$1`, [a.id, `H01-${n}`]); });
    // (4) alteração posterior que troca a operação (duas operações na entidade), e que a exclui (sem tombstone)
    o = O(); await ruim('nova alteração com outra operação', async x => { await val(x, o, 'H01-d'); await x.query(`set constraints all immediate`); await x.query(`update public.hospedes set nome='H01-pos4', ultima_operacao_id=$2 where id=$1`, [a.id, O()]); });
    o = O(); await ruim('exclusão após a verificação', async x => { await val(x, o, 'H01-e'); await x.query(`set constraints all immediate`); await x.query(`delete from public.hospedes where id=$1`, [a.id]); });
    assert.equal(await existe('hospedes', a.id), 1);
    // (5) alteração anterior ao log, antecipação e alteração depois do log de outra entidade
    const b = await SEMEAR(); o = O(); const o2 = O();
    const r5 = await op1(async x => { await val(x, o, 'H01-f'); await x.query(`set constraints all immediate`); await x.query(`update public.hospedes set nome='H01-g', ultima_operacao_id=$2 where id=$1`, [b.id, o2]); await F31(x, o2, 'HOSPEDE'); await x.query(`update public.hospedes set nome='H01-g2' where id=$1`, [b.id]); });
    assert.equal(r5.erro?.code, 'RS011'); assert.notEqual((await um(`select nome from public.hospedes where id=$1`, [b.id], obsB)).nome, 'H01-g2');
    // (6) sem antecipação, alterações repetidas após o log também falham (preservado — E3)
    o = O(); await ruim('sem antecipação', async x => { await val(x, o, 'H01-h'); await x.query(`update public.hospedes set nome='H01-pos6' where id=$1`, [a.id]); });
});

test('EH03 H03 notificações derivadas: cada efeito é atribuído à operação de ORIGEM; atribuição ambígua, ausente ou incorreta é rejeitada', SO_SEQUENCIAL, async () => {
    const hoje = await HOJE_SP(); const mk = (op, hid, extra = {}) => reserva(op, hid, {data: hoje, horario: '19:00', original_base: extra.horario ?? '19:00', ...extra});
    const nome = async n => (await um(`select count(*)::int c from public.notificacoes where reserva_id = $1`, [n], obsB)).c;
    // (1) duas operações, quatro entidades distintas (2 hóspedes + 2 reservas), cada reserva gera sua notificação derivada
    const oA = O(), oB = O(); const hA = hosp(oA), hB = hosp(oB); const rA = mk(oA, hA.id, {horario: '19:00'}), rB = mk(oB, hB.id, {horario: '19:30'});
    let t = await op1(async x => { await x.query(hA.sql); await x.query(hB.sql); await x.query(rA.sql); await x.query(rB.sql); await F31(x, oA, 'CRIAR'); await F31(x, oB, 'CRIAR'); });
    assert.equal(t.erro, null, String(t.erro?.message));
    assert.equal(await nome(rA.id), 1, 'a reserva A gerou notificação derivada (fixture exercita G04)'); assert.equal(await nome(rB.id), 1);
    const nA = (await q(`select id from public.notificacoes where reserva_id=$1`, [rA.id], obsB))[0].id, nB = (await q(`select id from public.notificacoes where reserva_id=$1`, [rB.id], obsB))[0].id;
    const cA = (await logs(oA)).find(l => l.entidade === 'operacao').dados_depois, cB_ = (await logs(oB)).find(l => l.entidade === 'operacao').dados_depois;
    assert.deepEqual(cA.derivadas, [{entidade: 'notificacoes', entidade_id: nA}], 'derivada de A só no cabeçalho de A'); assert.equal(cA.contagem_derivadas, 1);
    assert.deepEqual(cB_.derivadas, [{entidade: 'notificacoes', entidade_id: nB}], 'derivada de B só no cabeçalho de B (antes: atribuída à primeira operação)'); assert.equal(cB_.contagem_derivadas, 1);
    assert.equal(cA.contagem, 2); assert.equal(cB_.contagem, 2);
    // (2) ordem inversa de F31 e três operações com uma sem derivada (reserva futura não gera notificação)
    const o1 = O(), o2 = O(), o3 = O(); const h1 = hosp(o1), h2 = hosp(o2), h3 = hosp(o3); const r1 = mk(o1, h1.id, {horario: '20:00'}), r2 = mk(o2, h2.id, {horario: '20:30'}), r3 = reserva(o3, h3.id, {horario: '10:15', original_base: '10:15'});
    t = await op1(async x => { for (const e of [h1, h2, h3, r1, r2, r3]) await x.query(e.sql); await F31(x, o3, 'CRIAR'); await F31(x, o2, 'CRIAR'); await F31(x, o1, 'CRIAR'); });
    assert.equal(t.erro, null, String(t.erro?.message));
    const dd = async o => (await logs(o)).find(l => l.entidade === 'operacao').dados_depois;
    assert.equal((await dd(o1)).contagem_derivadas, 1); assert.equal((await dd(o2)).contagem_derivadas, 1); assert.equal((await dd(o3)).contagem_derivadas, 0); assert.deepEqual((await dd(o3)).derivadas, []);
    const n1 = (await q(`select id from public.notificacoes where reserva_id=$1`, [r1.id], obsB))[0].id; assert.deepEqual((await dd(o1)).derivadas, [{entidade: 'notificacoes', entidade_id: n1}]);
    // (3) derivada atribuída incorretamente (adulteração do livro-razão por proprietário) → rejeitada no commit
    const p1 = O(), p2 = O(); const g1 = hosp(p1), g2 = hosp(p2); const s1 = mk(p1, g1.id, {horario: '18:00'}), s2 = mk(p2, g2.id, {horario: '18:30'});
    t = await op1(async x => { for (const e of [g1, g2, s1, s2]) await x.query(e.sql); await F31(x, p1, 'CRIAR'); await F31(x, p2, 'CRIAR');
        await x.query(`update e07_proto.ledger set op_declarada = $1 where txid = txid_current() and entidade = 'notificacoes' and ref_id = $2`, [p2, s1.id]); });
    assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /efeito derivado|efeitos derivados/);
    assert.equal(await existe('reservas', s1.id), 0); assert.equal(await existe('reservas', s2.id), 0);
    // (4) derivada sem reserva de origem na transação (reserva de transação anterior) → ambígua → RS011
    t = await op1(async x => { const o = O(); const hh = hosp(o); await x.query(hh.sql); await F31(x, o, 'CRIAR'); await x.query(`insert into public.notificacoes(texto, reserva_id) values ('sint', $1)`, [r3.id]); });   // r3: reserva de transação anterior, sem notificação própria
    assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /sem operação de origem inequívoca/);
    // (5) derivada sem reserva_id → sem origem → RS011
    t = await op1(async x => { const o = O(); const hh = hosp(o); await x.query(hh.sql); await F31(x, o, 'CRIAR'); await x.query(`insert into public.notificacoes(texto) values ('sem origem')`); });
    assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /sem operação de origem inequívoca/);
    // (6) reserva de origem alterada por DUAS operações na transação → ambiguidade na própria reserva → RS011
    const q1 = O(), q2 = O(); const g3 = hosp(q1); const s3 = mk(q1, g3.id, {horario: '17:00'});
    t = await op1(async x => { await x.query(g3.sql); await x.query(s3.sql); await x.query(`update public.reservas set obs='dupla', ultima_operacao_id=$2 where id=$1`, [s3.id, q2]); await F31(x, q1, 'CRIAR'); });
    assert.equal(t.erro?.code, 'RS011');
    // (7) exclusão da reserva de origem: notificação em cascata não é derivada (não há INSERT) — comportamento real documentado; a reserva exige tombstone
    const nOutras = (await um(`select count(*)::int n from public.notificacoes`, [], obsB)).n; assert.ok(nOutras >= 4);
    // (8) F31 chamada para a operação B ANTES de existir a derivada de A não atribui a derivada de A a B (isolamento por origem)
    const w1 = O(), w2 = O(); const k1 = hosp(w1), k2 = hosp(w2); const u1 = mk(w1, k1.id, {horario: '16:00'}), u2 = mk(w2, k2.id, {horario: '16:30'});
    t = await op1(async x => { for (const e of [k1, k2, u1, u2]) await x.query(e.sql); await F31(x, w2, 'CRIAR'); await F31(x, w1, 'CRIAR'); });
    assert.equal(t.erro, null, String(t.erro?.message));
    for (const [w, u] of [[w1, u1], [w2, u2]]) { const n = (await q(`select id from public.notificacoes where reserva_id=$1`, [u.id], obsB))[0].id; assert.deepEqual((await dd(w)).derivadas, [{entidade: 'notificacoes', entidade_id: n}]); }
});

test('EH04 H04 integridade do cabeçalho: autor, perfil, origem, execução, identificador, contagens, lista, campos obrigatórios e hash', SO_SEQUENCIAL, async () => {
    const a = await SEMEAR(); const op0 = O();
    const montar = async (x, o, {hdr = {}, ddOver, logOver = {}, semHash = false} = {}) => {
        await x.query(`update public.hospedes set nome = nome || '+', ultima_operacao_id = $1 where id = $2`, [o, a.id]);
        const e = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [a.id], x);
        const ant = (await um(`select estado_antes j from e07_proto.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j;
        await x.query(ins('reservas_log', {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: a.id, estado_hash: e.h, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(e.j), ...logOver}));
        let dd = ddOver !== undefined ? ddOver : {contagem: 1, entidades: [{entidade: 'hospedes', entidade_id: a.id, estado_hash: e.h}], derivadas: [], contagem_derivadas: 0};
        const c_ = {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'operacao', entidade_id: o, ...hdr};
        const campos = Object.keys(c_), valores = Object.values(c_);
        const d = JSON.stringify(dd);
        await x.query(`insert into public.reservas_log(${campos.join(',')}, dados_depois, estado_hash) values (${valores.map(lit).join(',')}, ${d === 'null' ? 'null' : `$1::jsonb`}, ${semHash ? 'null' : d === 'null' ? 'null' : `encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex')`})`, d === 'null' ? [] : [d]);
        return e;
    };
    const base = (e) => ({contagem: 1, entidades: [{entidade: 'hospedes', entidade_id: a.id, estado_hash: e}], derivadas: [], contagem_derivadas: 0});
    const hh = async () => (await um(`select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [a.id], obsB)).h;
    // controle positivo: cabeçalho íntegro e completo é aceito
    let r = await op1(async x => { const o = O(); const e = await montar(x, o); }); assert.equal(r.erro, null, String(r.erro?.message));
    // cada caso altera UM campo/estrutura do cabeçalho (com o hash do cabeçalho recomputado, salvo no caso "hash")
    const H = async (x, o, mod, hdr = {}) => { await x.query(`update public.hospedes set nome = nome || '+', ultima_operacao_id = $1 where id = $2`, [o, a.id]); const h_ = (await um(`select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [a.id], x)).h; return {h_, dd: mod(base(h_))}; };
    const casos = [
        ['contagem ausente', d => { delete d.contagem; return d; }, {}, /campos do cabeçalho/],
        ['contagem_derivadas ausente', d => { delete d.contagem_derivadas; return d; }, {}, /campos do cabeçalho/],
        ['lista de entidades ausente', d => { delete d.entidades; return d; }, {}, /campos do cabeçalho/],
        ['derivadas ausente', d => { delete d.derivadas; return d; }, {}, /campos do cabeçalho/],
        ['campo extra no cabeçalho', d => ({...d, extra: 1}), {}, /campos do cabeçalho/],
        ['contagem nula', d => ({...d, contagem: null}), {}, /tipos do cabeçalho/],
        ['contagem como texto', d => ({...d, contagem: '1'}), {}, /tipos do cabeçalho/],
        ['contagem fracionária', d => ({...d, contagem: 1.5}), {}, /contagens do cabeçalho inválidas/],
        ['contagem negativa', d => ({...d, contagem: -1}), {}, /contagens do cabeçalho inválidas/],
        ['contagem inconsistente', d => ({...d, contagem: 2}), {}, /contagem do cabeçalho diverge/],
        ['contagem_derivadas inconsistente', d => ({...d, contagem_derivadas: 1}), {}, /efeitos derivados divergem/],
        ['lista de entidades nula', d => ({...d, entidades: null}), {}, /tipos do cabeçalho/],
        ['lista vazia com contagem 1', d => ({...d, entidades: []}), {}, /contagem do cabeçalho diverge/],
        ['entidade com chave faltando', d => ({...d, entidades: [{entidade: 'hospedes', entidade_id: a.id}]}), {}, /elemento de entidades inválido/],
        ['entidade com hash errado', d => ({...d, entidades: [{...d.entidades[0], estado_hash: '00'.repeat(32)}]}), {}, /conjunto\/hash/],
        ['entidade com identificador de outra linha', d => ({...d, entidades: [{...d.entidades[0], entidade_id: O()}]}), {}, /conjunto\/hash/],
        ['derivada inexistente declarada', d => ({...d, derivadas: [{entidade: 'notificacoes', entidade_id: O()}], contagem_derivadas: 1}), {}, /efeitos derivados divergem/],
        ['derivadas não é lista', d => ({...d, derivadas: {}}), {}, /tipos do cabeçalho/],
        ['identificador da entidade do cabeçalho ≠ operação', d => d, {entidade_id: O()}, /identidade do cabeçalho diverge/],
        ['autor ausente no cabeçalho', d => d, {usuario_id: null}, /autor do log diverge|logs individuais incoerentes/],
        ['autor divergente no cabeçalho', d => d, {usuario_id: U.rec, perfil: 'recepcao'}, /autor do log diverge|logs individuais incoerentes/],
        ['perfil ausente no cabeçalho (origem usuário)', d => d, {perfil: null}, /perfil do log incompatível|logs individuais incoerentes/],
        ['perfil divergente no cabeçalho', d => d, {perfil: 'financeiro'}, /perfil do log incompatível|logs individuais incoerentes/],
        ['origem inválida no cabeçalho', d => d, {origem: 'sessao_cliente'}, /origem .* inválida|logs individuais incoerentes/],
        ['origem rotina sem execução no cabeçalho', d => d, {origem: 'rotina', perfil: null}, /logs individuais incoerentes|execucao_id obrigatório|autor/],
        ['execução em cabeçalho de usuário', d => d, {execucao_id: O()}, /execucao_id em log de usuário|logs individuais incoerentes/],
        ['motivo do cabeçalho ≠ log individual', d => d, {motivo: 'x'}, /logs individuais incoerentes/],
        ['ação do cabeçalho ≠ log individual', d => d, {acao: 'EDITAR'}, /logs individuais incoerentes/],
        ['transação do cabeçalho de outra transação', d => d, {transacao: 1}, /outra transação|cabeçalho único/]];
    for (const [nome, mod, hdr, re] of casos) {
        const rr = await op1(async x => { const o = O(); const {h_, dd} = await H(x, o, mod);
            await x.query(ins('reservas_log', {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: a.id, estado_hash: h_,
                dados_antes: JSON.stringify((await um(`select estado_antes j from e07_proto.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j),
                dados_depois: JSON.stringify((await um(`select to_jsonb(t) j from public.hospedes t where id=$1`, [a.id], x)).j)}));
            const c_ = {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'operacao', entidade_id: o, ...hdr}; const d = JSON.stringify(dd);
            await x.query(`insert into public.reservas_log(${Object.keys(c_).join(',')}, dados_depois, estado_hash) values (${Object.values(c_).map(lit).join(',')}, $1::jsonb, encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex'))`, [d]); });
        assert.equal(rr.erro?.code, 'RS011', `${nome}: ${rr.erro?.code} ${rr.erro?.message}`); assert.match(rr.erro.message, re, `${nome}: rejeitado por outro motivo — ${rr.erro.message}`);
    }
    // hash do cabeçalho ausente / inválido / cabeçalho sem dados_depois (campos obrigatórios), cada um isolado
    for (const [nome, mk_, re] of [
        ['hash do cabeçalho ausente', async (x, o, e) => montar(x, o, {semHash: true}), /hash do cabeçalho inválido/],
        ['dados_depois do cabeçalho nulo', async (x, o) => montar(x, o, {ddOver: null}), /cabeçalho sem dados_depois/],
        ['cabeçalho com dados_antes', async (x, o) => montar(x, o, {hdr: {dados_antes: JSON.stringify({x: 1})}}), /cabeçalho não possui dados_antes/]]) {
        const rr = await op1(async x => { const o = O(); await mk_(x, o); });
        assert.equal(rr.erro?.code, 'RS011', `${nome}: ${rr.erro?.code} ${rr.erro?.message}`); assert.match(rr.erro.message, re, `${nome}: ${rr.erro.message}`);
    }
    // hash do cabeçalho adulterado (dados_depois íntegro, hash de outro conteúdo)
    const rh = await op1(async x => { const o = O(); await x.query(`update public.hospedes set nome = nome || '+', ultima_operacao_id = $1 where id = $2`, [o, a.id]);
        const e = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [a.id], x);
        const ant = (await um(`select estado_antes j from e07_proto.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j;
        await x.query(ins('reservas_log', {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: a.id, estado_hash: e.h, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(e.j)}));
        await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,entidade,entidade_id,dados_depois,estado_hash) values ('HOSPEDE','f',$1,'gerencia','usuario',$2::uuid,'operacao',$2::uuid::text,$3::jsonb,$4)`, [U.ger, o, JSON.stringify(base(e.h)), 'ee'.repeat(32)]); });
    assert.equal(rh.erro?.code, 'RS011'); assert.match(rh.erro.message, /hash do cabeçalho inválido/);
    // identificação de execução: origem rotina COM execução (cabeçalho e log coerentes) é aceita; execução divergente entre cabeçalho e log é rejeitada
    const ex = O(), ex2 = O();
    for (const [ex1, ex3, ok_] of [[ex, ex, true], [ex, ex2, false]]) {
        const rr = await op1(async x => { const o = O(); await x.query(`update public.hospedes set nome = nome || '*', ultima_operacao_id = $1 where id = $2`, [o, a.id]);
            const e = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [a.id], x);
            const ant = (await um(`select estado_antes j from e07_proto.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j;
            const comum = {acao: 'NOSHOW', usuario: 'rotina', usuario_id: null, perfil: null, origem: 'rotina', operacao_id: o};
            await x.query(ins('reservas_log', {...comum, execucao_id: ex1, entidade: 'hospedes', entidade_id: a.id, estado_hash: e.h, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(e.j)}));
            const dd = JSON.stringify(base(e.h)); await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,execucao_id,entidade,entidade_id,dados_depois,estado_hash) values ('NOSHOW','rotina',null,null,'rotina',$1::uuid,$2,'operacao',$1::uuid::text,$3::jsonb,encode(sha256(convert_to($3::jsonb::text,'UTF8')),'hex'))`, [o, ex3, dd]); }, {uid: null});
        if (ok_) assert.equal(rr.erro, null, String(rr.erro?.message)); else { assert.equal(rr.erro?.code, 'RS011'); assert.match(rr.erro.message, /logs individuais incoerentes/); }
    }
    // F31 oficial do protótipo continua produzindo cabeçalho que satisfaz todas as regras (origem usuário, rotina e sistema)
    const f = await op1(async x => { const o = O(); await x.query(`update public.hospedes set nome = nome || '.', ultima_operacao_id = $1 where id = $2`, [o, a.id]); await F31(x, o, 'HOSPEDE'); }); assert.equal(f.erro, null, String(f.erro?.message));
});

test('EH05 H05 canonização: identidade e hash independem de DateStyle e fuso da sessão (antes, durante e depois de F31)', SO_SEQUENCIAL, async () => {
    // cálculo independente do hash esperado, sempre sob UTC/ISO (referência fixa)
    const ref = async (x, tabela, chave, valor) => (await um(`select set_config('timezone','UTC',true) z, set_config('datestyle','ISO, YMD',true) d`, [], x), (await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.${tabela} t where t.${chave} = $1`, [valor], x)));
    const pres = [['German, DMY', 'Asia/Tokyo'], ['SQL, MDY', 'America/Sao_Paulo'], ['Postgres, DMY', 'Pacific/Kiritimati'], ['ISO, YMD', 'UTC']];
    const dia = '2031-09-15';
    // config_dia: chave é DATE (identidade dependia de DateStyle) e contém instantes
    const cols = (await q(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='config_dia' order by ordinal_position`, [], obsB));
    assert.ok(cols.some(c_ => c_.column_name === 'data'));
    for (const [ds, tz] of pres) {
        const o = O(); const a = await SEMEAR();
        const r = await op1(async x => {
            await x.query(`select set_config('datestyle', $1, true), set_config('timezone', $2, true)`, [ds, tz]);
            await x.query(`update public.hospedes set nome = $3, ultima_operacao_id = $1 where id = $2`, [o, a.id, `H05 ${ds}`]);
            await x.query(`select set_config('datestyle', 'ISO, YMD', true), set_config('timezone', 'America/New_York', true)`);   // muda DURANTE a transação, antes de F31
            await F31(x, o, 'HOSPEDE');
            await x.query(`select set_config('datestyle', $1, true), set_config('timezone', $2, true)`, [ds, tz]);                 // e DEPOIS de F31, antes do commit
        });
        assert.equal(r.erro, null, `${ds}/${tz}: ${r.erro?.message}`);
        const l = (await logs(o)).find(z => z.entidade === 'hospedes');
        const esp = await ref(obsB, 'hospedes', 'id', a.id);
        assert.deepEqual(l.dados_depois, esp.j, `${ds}/${tz}: dados_depois canônico`); assert.equal(l.estado_hash, esp.h, `${ds}/${tz}: hash canônico e independente da sessão`);
    }
    // entidade com chave DATE e instantes (config_dia): identidade textual e hash idênticos sob qualquer apresentação
    const colunas = (await q(`select column_name from information_schema.columns where table_schema='public' and table_name='config_dia'`, [], obsB)).map(z => z.column_name);
    const hashes = new Set(), ids = new Set();
    for (const [ds, tz] of pres) {
        const d = `2031-10-${String(10 + pres.findIndex(z => z[0] === ds)).padStart(2, '0')}`; const o = O();
        const r = await op1(async x => { await x.query(`select set_config('datestyle', $1, true), set_config('timezone', $2, true)`, [ds, tz]);
            await x.query(`insert into public.config_dia(data, ultima_operacao_id) values ($1, $2)`, [d, o]); await F31(x, o, 'CRIAR'); });
        assert.equal(r.erro, null, `config_dia ${ds}/${tz}: ${r.erro?.message}`);
        const l = (await logs(o)).find(z => z.entidade === 'config_dia'); assert.equal(l.entidade_id, d, `identidade ISO independente do DateStyle (${ds})`);
        assert.equal(l.estado_hash, (await ref(obsB, 'config_dia', 'data', d)).h); ids.add(l.entidade_id.length);
    }
    assert.deepEqual([...ids], [10]);
    // as mesmas linhas, avaliadas sob apresentações opostas em duas sessões, dão o mesmo estado canônico do protótipo
    const a = await SEMEAR();
    const e1 = await tx(async x => { await x.query(`set local datestyle = 'German, DMY'`); await x.query(`set local timezone = 'Asia/Tokyo'`); return (await um(`select e07_proto.estado_atual('hospedes', $1) j, e07_proto.hash(e07_proto.estado_atual('hospedes', $1)) h`, [a.id], x)); }, {c_: cB});
    const e2 = await tx(async x => { await x.query(`set local datestyle = 'SQL, MDY'`); await x.query(`set local timezone = 'America/Sao_Paulo'`); return (await um(`select e07_proto.estado_atual('hospedes', $1) j, e07_proto.hash(e07_proto.estado_atual('hospedes', $1)) h`, [a.id], x)); }, {c_: cB});
    assert.deepEqual(e1.out, e2.out, 'estado canônico independente da sessão'); assert.equal(e1.erro, null);
    // instante (timestamptz) e hora: representação determinística entre fusos
    const t1 = await tx(async x => { await x.query(`set local timezone = 'Asia/Tokyo'`); return (await um(`select e07_proto.hash(to_jsonb(now()::timestamptz)) h0, (select e07_proto.estado_atual('hospedes', $1) ->> 'criado_em') c`, [a.id], x)); }, {c_: cB});
    const t2 = await tx(async x => { await x.query(`set local timezone = 'America/Sao_Paulo'`); return (await um(`select e07_proto.hash(to_jsonb(now()::timestamptz)) h0, (select e07_proto.estado_atual('hospedes', $1) ->> 'criado_em') c`, [a.id], x)); }, {c_: cB});
    assert.ok(t1.out.c !== null && t1.out.c !== undefined, 'criado_em presente (sem comparação condicional)'); assert.equal(t1.out.c, t2.out.c, 'timestamptz do estado canônico não depende do fuso');
});

test('EH07 H07 exceção de atendimento em curso (EEP 6.2): só F14c, F14d e F37, com perfis, transições e campos permitidos; o resto exige CORRECAO por gerência', SO_SEQUENCIAL, async () => {
    const hid = (await SEMEAR()).id; let pos = 0, hh = 0;
    const snap = async id => (await um(`select to_jsonb(t) j from public.reservas t where id = $1`, [id], obsB)).j;
    // fixture: reserva de dia ANTERIOR com atendimento em curso (início sem fim), criada por origem interna (sistema)
    const emCurso = async (extra = {}) => { const o = O(); const id = O(); const slot = hh++; const horario = `${String([8,9,10,11,12,13,14,15,16,17,18,19,21,22,23][Math.floor(slot / 4) % 15]).padStart(2, '0')}:${String(slot % 4 * 15).padStart(2, '0')}`; pos++;
        const row = {id, hospede_id: hid, data: PASSADO, horario, original_base: horario, posicao: 0, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede', status_recepcao: 'chegou',
            inicio_mesa: new Date(Date.now() - 7200e3).toISOString(), obs_atendimento: 'inicial', ultima_operacao_id: o, ...extra};
        const r = await op1(async x => { await x.query(ins('reservas', row)); await F31(x, o, 'CRIAR', null, 'sistema'); }, {uid: null}); assert.equal(r.erro, null, String(r.erro?.message)); return id; };
    const agir = (id, uidKey, acao, set, {motivo = null, params = []} = {}) => op1(async x => { const o = O(); await x.query(`update public.reservas set ${set}, ultima_operacao_id = '${o}' where id = $1`, [id, ...params]); await F31(x, o, acao, motivo); }, {uid: U[uidKey]});
    const ok = async (nome, id, uidKey, acao, set, o = {}) => { const antes = await snap(id); const r = await agir(id, uidKey, acao, set, o); assert.equal(r.erro, null, `${nome}: ${r.erro?.message}`); assert.notDeepEqual(await snap(id), antes, `${nome}: efeito persistido`); };
    const negar = async (nome, id, uidKey, acao, set, o = {}, code = 'RS005') => { const antes = await snap(id); const r = await agir(id, uidKey, acao, set, o);
        assert.equal(r.erro?.code, code, `${nome}: ${r.erro?.code} ${r.erro?.message}`); assert.deepEqual(await snap(id), antes, `${nome}: rollback integral (2ª conexão)`); };
    // ---- positivos: F37 (OBSERVAR) por Osteria, recepção e gerência; só obs_atendimento, por concatenação
    const a = await emCurso();
    for (const k of ['ost', 'rec', 'ger']) await ok(`F37 ${k}`, a, k, 'OBSERVAR', `obs_atendimento = obs_atendimento || ' +${k}'`);
    // ---- positivos: F14c finalizar (ATENDIMENTO) por Osteria, recepção e gerência; só fim_mesa
    for (const k of ['ost', 'rec', 'ger']) await ok(`F14c ${k}`, await emCurso(), k, 'ATENDIMENTO', `fim_mesa = now()`);
    // ---- positivos: F14d cancelar atendimento (ATENDIMENTO) por recepção e gerência; só inicio_mesa → nulo
    for (const k of ['rec', 'ger']) await ok(`F14d ${k}`, await emCurso(), k, 'ATENDIMENTO', `inicio_mesa = null`);
    // ---- positivo: a gerência corrige QUALQUER campo com CORRECAO + motivo (caminho geral preservado)
    await ok('CORRECAO gerência', await emCurso(), 'ger', 'CORRECAO', `paxs = 4`, {motivo: 'ajuste de lotação'});
    // ---- negativos de PERFIL
    await negar('F37 financeiro', await emCurso(), 'fin', 'OBSERVAR', `obs_atendimento = obs_atendimento || ' x'`);
    await negar('F14c financeiro', await emCurso(), 'fin', 'ATENDIMENTO', `fim_mesa = now()`);
    await negar('F14d Osteria (F14d é de recepção/gerência)', await emCurso(), 'ost', 'ATENDIMENTO', `inicio_mesa = null`);
    await negar('F14d financeiro', await emCurso(), 'fin', 'ATENDIMENTO', `inicio_mesa = null`);
    // ---- negativos de CAMPO: alteração alheia ao atendimento junto da operação permitida, ou sozinha
    for (const k of ['ost', 'rec', 'ger']) {
        await negar(`F37 ${k} + campo alheio (obs)`, await emCurso(), k, 'OBSERVAR', `obs_atendimento = obs_atendimento || ' y', obs = 'alheio'`);
        await negar(`F37 ${k} em campo alheio (obs)`, await emCurso(), k, 'OBSERVAR', `obs = 'alheio'`);
    }
    await negar('F37 + paxs', await emCurso(), 'ger', 'OBSERVAR', `obs_atendimento = obs_atendimento || ' y', paxs = 5`);
    await negar('F14c + paxs', await emCurso(), 'rec', 'ATENDIMENTO', `fim_mesa = now(), paxs = 5`);
    await negar('F14c + observação (F14c não altera obs_atendimento)', await emCurso(), 'rec', 'ATENDIMENTO', `fim_mesa = now(), obs_atendimento = obs_atendimento || ' extra'`);
    await negar('F14d + horário', await emCurso(), 'rec', 'ATENDIMENTO', `inicio_mesa = null, horario = '23:00'`);
    await negar('F14d + volta a aguardando', await emCurso(), 'rec', 'ATENDIMENTO', `inicio_mesa = null, status_recepcao = 'aguardando'`);
    await negar('ATENDIMENTO alterando só lotação', await emCurso(), 'ger', 'ATENDIMENTO', `paxs = 6`);
    await negar('ATENDIMENTO alterando mesa', await emCurso(), 'rec', 'ATENDIMENTO', `mesa_identificador = '17'`);
    await negar('EDITAR campo alheio por gerência (sem CORRECAO)', await emCurso(), 'ger', 'EDITAR', `obs = 'alheio'`);
    await negar('mover para outra data (data)', await emCurso(), 'ger', 'ATENDIMENTO', `data = '${FUT}'`);
    await negar('marcar no_show em atendimento', await emCurso(), 'ger', 'STATUS_RECEPCAO', `status_recepcao = 'no_show', no_show_em = now(), inicio_mesa = null`);
    await negar('cancelar a reserva (cancelado_em)', await emCurso(), 'ger', 'CANCELAR', `cancelado_em = now()`);
    // ---- negativos de AÇÃO e de TRANSIÇÃO
    await negar('F14c com ação EDITAR', await emCurso(), 'rec', 'EDITAR', `fim_mesa = now()`);
    await negar('F14d com ação OBSERVAR', await emCurso(), 'rec', 'OBSERVAR', `inicio_mesa = null`);
    await negar('F37 com ação ATENDIMENTO', await emCurso(), 'rec', 'ATENDIMENTO', `obs_atendimento = obs_atendimento || ' z'`);
    await negar('F14c com fim anterior ao início', await emCurso(), 'rec', 'ATENDIMENTO', `fim_mesa = inicio_mesa - interval '1 hour'`, {}, '23514');   // já barrado pela restrição estrutural reservas_fim_mesa_ordem_check
    await negar('F37 substituindo o texto (não é concatenação)', await emCurso(), 'rec', 'OBSERVAR', `obs_atendimento = 'novo'`);
    await negar('F37 apagando o texto', await emCurso(), 'rec', 'OBSERVAR', `obs_atendimento = null`);
    await negar('CORRECAO por recepção', await emCurso(), 'rec', 'CORRECAO', `paxs = 4`, {motivo: 'ajuste'});
    await negar('CORRECAO sem motivo', await emCurso(), 'ger', 'CORRECAO', `paxs = 4`, {motivo: ''}, '23514');
    // ---- fora da exceção: atendimento FINALIZADO, não iniciado, ou reserva cancelada, em dia anterior
    const fim = await emCurso({fim_mesa: new Date(Date.now() - 3600e3).toISOString()});
    await negar('F37 em atendimento já finalizado', fim, 'rec', 'OBSERVAR', `obs_atendimento = obs_atendimento || ' w'`);
    await negar('F14d em atendimento finalizado', fim, 'rec', 'ATENDIMENTO', `inicio_mesa = null, fim_mesa = null`);
    const semInicio = await emCurso({inicio_mesa: null});
    await negar('F37 sem atendimento iniciado', semInicio, 'rec', 'OBSERVAR', `obs_atendimento = obs_atendimento || ' w'`);
    const canc = await emCurso({cancelado_em: new Date(Date.now() - 3600e3).toISOString()});
    await negar('F37 em reserva cancelada', canc, 'rec', 'OBSERVAR', `obs_atendimento = obs_atendimento || ' w'`);
    // exclusão de atendimento em curso por sessão de usuário: sem exceção (a cadeia já recusa a exclusão de reserva real)
    const del = await emCurso(); const antesDel = await snap(del);
    const rd = await op1(async x => { const o = O(); await x.query(`delete from public.reservas where id = $1`, [del]); await F31(x, o, 'EXCLUIR', null, 'usuario', null, [{entidade: 'reservas', entidade_id: del}]); }, {uid: U.ger});
    assert.equal(rd.erro?.code, 'RS006', 'reserva real nunca é excluída (regra estrutural da cadeia, anterior à auditoria)'); assert.deepEqual(await snap(del), antesDel);
    // origem interna (rotina/sistema) segue isenta; (rotina com execução)
    const alvo = await emCurso(); const ri = await op1(async x => { const o = O(); await x.query(`update public.reservas set paxs = 3, ultima_operacao_id = $1 where id = $2`, [o, alvo]); await F31(x, o, 'NOSHOW', null, 'rotina', O()); }, {uid: null});
    assert.equal(ri.erro, null, String(ri.erro?.message));
});

test('EH09 H09 cobertura integral: config_sistema, horarios_servico e mesas — eventos da matriz 5.4, estado antes/depois, hash, operacao_id, sem auditoria rejeitada, rollback', SO_SEQUENCIAL, async () => {
    const ent = [
        {tabela: 'config_sistema', chave: 'id', acao: 'CONFIG', id: '1', eventos: ['UPDATE'], upd: `bloqueio_automatico = not bloqueio_automatico`},
        {tabela: 'horarios_servico', chave: 'horario', acao: 'CONFIG', id: '10:15:00', eventos: ['INSERT', 'UPDATE'], ins: o => `insert into public.horarios_servico(horario, linhas_base, ativo, ultima_operacao_id) values ('10:15', 2, true, '${o}')`, upd: `ativo = not ativo`},
        {tabela: 'mesas', chave: 'identificador', acao: 'MESA', id: '90', eventos: ['INSERT', 'UPDATE'], ins: o => `insert into public.mesas(identificador, tipo, ultima_operacao_id) values ('90', 'numerada', '${o}')`, upd: `ativa = not ativa`}];
    const estado = async (e) => { const r = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.${e.tabela} t where t.${e.chave}::text = $1`, [e.id], obsB); return r ?? null; };
    for (const e of ent) {
        // (1) INSERT legítimo (quando previsto pela matriz): auditado, sem estado anterior, hash/operacao_id/transação corretos; persistência em 2ª conexão
        if (e.eventos.includes('INSERT')) {
            const o = O(); const t = await op1(async x => { await x.query(e.ins(o)); await F31(x, o, e.acao); }); assert.equal(t.erro, null, `${e.tabela} INSERT: ${t.erro?.message}`);
            const st = await estado(e); assert.ok(st, `${e.tabela}: linha persistida`); const L = (await logs(o)).filter(l => l.entidade === e.tabela); assert.equal(L.length, 1);
            assert.equal(L[0].entidade_id, e.id); assert.equal(L[0].dados_antes, null); assert.deepEqual(L[0].dados_depois, st.j); assert.equal(L[0].estado_hash, st.h); assert.equal(L[0].operacao_id, o); assert.equal(L[0].transacao, t.txid); assert.equal(st.j.ultima_operacao_id, o);
            const c = (await logs(o)).find(l => l.entidade === 'operacao').dados_depois; assert.equal(c.contagem, 1); assert.deepEqual(c.entidades, [{entidade: e.tabela, entidade_id: e.id, estado_hash: st.h}]);
            // INSERT sem auditoria rejeitado e sem efeito
            const e2 = {...e}; const o2 = O(); const bad = await op1(async x => { await x.query(e.ins(o2).replace(/'10:15'/, `'10:45'`).replace(/'90'/, `'91'`)); });
            assert.equal(bad.erro?.code, 'RS011', `${e.tabela} INSERT sem log: ${bad.erro?.message}`); assert.match(bad.erro.message, /sem log de auditoria/);
            assert.equal((await um(`select count(*)::int n from public.${e.tabela} where ${e.chave}::text in ('10:45:00','91')`, [], obsB)).n, 0, `${e.tabela}: rollback do INSERT sem log`);
        }
        // (2) UPDATE legítimo: dados_antes = estado anterior real; dados_depois/hash = estado posterior; operacao_id e ultima_operacao_id coerentes
        const antes = await estado(e); assert.ok(antes, `${e.tabela}: linha existe antes`);
        const o = O(); const t = await op1(async x => { await x.query(`update public.${e.tabela} set ${e.upd}, ultima_operacao_id = $1 where ${e.chave}::text = $2`, [o, e.id]); await F31(x, o, e.acao); }); assert.equal(t.erro, null, `${e.tabela} UPDATE: ${t.erro?.message}`);
        const depois = await estado(e); assert.notDeepEqual(depois.j, antes.j, `${e.tabela}: alteração persistida`);
        const L = (await logs(o)).filter(l => l.entidade === e.tabela); assert.equal(L.length, 1);
        assert.deepEqual(L[0].dados_antes, antes.j, `${e.tabela}: dados_antes = estado anterior`); assert.deepEqual(L[0].dados_depois, depois.j); assert.equal(L[0].estado_hash, depois.h); assert.equal(L[0].operacao_id, o); assert.equal(L[0].transacao, t.txid); assert.equal(depois.j.ultima_operacao_id, o);
        assert.equal(L[0].usuario_id, U.ger); assert.equal(L[0].perfil, 'gerencia'); assert.equal(L[0].origem, 'usuario');
        // (3) UPDATE sem auditoria (com e sem ultima_operacao_id) rejeitado; rollback integral
        for (const [nome, sql] of [['com operacao_id sem log', `update public.${e.tabela} set ${e.upd}, ultima_operacao_id = '${O()}' where ${e.chave}::text = '${e.id}'`], ['sem operacao_id', `update public.${e.tabela} set ${e.upd}, ultima_operacao_id = null where ${e.chave}::text = '${e.id}'`]]) {
            const bad = await op1(async x => { await x.query(sql); }); assert.equal(bad.erro?.code, 'RS011', `${e.tabela} ${nome}: ${bad.erro?.message}`); assert.deepEqual((await estado(e)).j, depois.j, `${e.tabela} ${nome}: rollback integral`);
        }
        // (4) divergência: alteração APÓS o registro (hash do log ≠ estado final) → RS011; rollback integral
        const o3 = O(); let bad = await op1(async x => { await x.query(`update public.${e.tabela} set ${e.upd}, ultima_operacao_id = $1 where ${e.chave}::text = $2`, [o3, e.id]); await F31(x, o3, e.acao); await x.query(`update public.${e.tabela} set ${e.upd} where ${e.chave}::text = $1`, [e.id]); });
        assert.equal(bad.erro?.code, 'RS011'); assert.match(bad.erro.message, /dados_depois|hash/); assert.deepEqual((await estado(e)).j, depois.j, `${e.tabela}: rollback após divergência`);
        // (5) log forjado com hash divergente e com operacao_id divergente → RS011; rollback
        const forjar = async (over, re) => { const o4 = O(); const r = await op1(async x => { await x.query(`update public.${e.tabela} set ${e.upd}, ultima_operacao_id = $1 where ${e.chave}::text = $2`, [o4, e.id]);
            const cur = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.${e.tabela} t where t.${e.chave}::text = $1`, [e.id], x);
            const ant = (await um(`select estado_antes j from e07_proto.ledger where txid = txid_current() and entidade = $1 and entidade_id = $2`, [e.tabela, e.id], x)).j;
            const opLog = over.operacao_id ?? o4; const hash = over.hash ?? cur.h;
            await x.query(ins('reservas_log', {acao: e.acao, usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: opLog, entidade: e.tabela, entidade_id: e.id, estado_hash: hash, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(cur.j)}));
            const dd = JSON.stringify({contagem: 1, entidades: [{entidade: e.tabela, entidade_id: e.id, estado_hash: hash}], derivadas: [], contagem_derivadas: 0});
            await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,entidade,entidade_id,dados_depois,estado_hash) values ($4,'f',$1,'gerencia','usuario',$2::uuid,'operacao',$2::uuid::text,$3::jsonb,encode(sha256(convert_to($3::jsonb::text,'UTF8')),'hex'))`, [U.ger, opLog, dd, e.acao]); });
            assert.equal(r.erro?.code, 'RS011', `${e.tabela} forjado: ${r.erro?.message}`); assert.match(r.erro.message, re, `${e.tabela}: ${r.erro.message}`); assert.deepEqual((await estado(e)).j, depois.j, `${e.tabela}: rollback do log forjado`); };
        await forjar({hash: 'ee'.repeat(32)}, /hash do log diverge/);
        await forjar({operacao_id: O()}, /operacao_id do log diverge/);
        // (6) controle: contexto não autorizado (sem perfil) tenta a operação legítima → RS011 (autor sem perfil) e rollback
        const o5 = O(); const sp = await op1(async x => { await x.query(`update public.${e.tabela} set ${e.upd}, ultima_operacao_id = $1 where ${e.chave}::text = $2`, [o5, e.id]); await F31(x, o5, e.acao); }, {uid: U.sem});
        assert.equal(sp.erro?.code, 'RS011'); assert.deepEqual((await estado(e)).j, depois.j);
    }
    // eventos FORA da matriz 5.4 (protótipo conservador: continuam exigindo auditoria; sem função de negócio que os use): DELETE sem log é rejeitado
    const dh = await op1(async x => { await x.query(`delete from public.horarios_servico where horario = '10:15'`); }); assert.equal(dh.erro?.code, 'RS011'); assert.ok(await estado(ent[1]));
    const dm = await op1(async x => { await x.query(`delete from public.mesas where identificador = '90'`); }); assert.equal(dm.erro?.code, 'RS011'); assert.ok(await estado(ent[2]));
    const ic = await op1(async x => { await x.query(`delete from public.config_sistema where id = 1`); }); assert.equal(ic.erro?.code, 'RS011'); assert.ok(await estado(ent[0]));
    // TRUNCATE de cada uma é recusado pelo protótipo
    for (const tb of ['config_sistema', 'horarios_servico', 'mesas']) assert.equal((await op1(async x => { await x.query(`truncate public.${tb} cascade`); })).erro?.code, 'RS011', `${tb} truncate`);
});

test('E14 conclusão E-07: critérios AC-LOG-07/10..15 cobertos pelos testes E1–E13 (aprovado como PROTÓTIPO em teste; implementação definitiva depende de nova autorização)', SO_SEQUENCIAL, async () => {
    // salvaguardas finais: o banco B não alterou o banco A (cadeia oficial) e o protótipo não está em supabase/migrations
    assert.equal((await um(`select to_regnamespace('e07_proto') n`)).n, null);
    assert.ok(!readdirSync(DIR).some(f => /e07|f19|f31/i.test(f)));
});
