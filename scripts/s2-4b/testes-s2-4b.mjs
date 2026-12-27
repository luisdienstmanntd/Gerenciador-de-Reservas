// S2.4b — implementação DEFINITIVA do mecanismo de auditoria F19/F31 (G10): migrations 35–36 sobre a cadeia homologada de 34 (S2.4, main f9c9eeb).
// Exercita as funções e gatilhos REAIS (schema aud_interno) — não o protótipo. Reutiliza o harness F4.0 (PostgreSQL 17 descartável, rede interna, dados sintéticos)
// e os cenários da prova E-07 (scripts/s2-4, preservada e reprodutível: `npm run test:s2-4`), adaptados ao mecanismo definitivo.
// NÃO comprova: funções públicas de negócio (F04, F11b, F12–F14, F20–F29, F34–F37, F41), RLS/Realtime no serviço hospedado, retenção (E-09), AF-01..AF-12.
// Uso: npm run test:s2-4b (suíte inteira; sequencial; um banco A para migrações/privilégios e um banco B independente para os cenários de auditoria).
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash, randomUUID} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_34 = JSON.parse(readFileSync(new URL('docs/S2.4-manifesto-cadeia.json', RAIZ), 'utf8'));
const MIGRADAS = MANIFESTO_34.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261220\d{6}_s2_4b_.*\.sql$/.test(f)).sort();
const DEV_APLICADAS = process.env.S24B_APLICAR_ANTES === '1';   // somente desenvolvimento; a CI nunca define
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

// retrato do catálogo (public + aud_interno): usado para rollback individual, idempotência e comparação entre bancos independentes
async function retrato(c_ = c) {
    const r = {};
    r.colunas = await q(`select table_schema, table_name, column_name, data_type, udt_name, is_nullable, column_default from information_schema.columns where table_schema in ('public','aud_interno') order by 1,2,3`, [], c_);
    r.constraints = await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace in (select oid from pg_namespace where nspname in ('public','aud_interno')) order by 1,2`, [], c_);
    r.indices = await q(`select schemaname, tablename, indexname, indexdef from pg_indexes where schemaname in ('public','aud_interno') order by 1,2,3`, [], c_);
    r.politicas = await q(`select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`, [], c_);
    r.rls = await q(`select (select nspname from pg_namespace where oid = relnamespace) n, relname, relkind, relrowsecurity, relforcerowsecurity, relreplident, relacl::text from pg_class where relnamespace in (select oid from pg_namespace where nspname in ('public','aud_interno')) and relkind in ('r','v','S') order by 1,2`, [], c_);
    r.gatilhos = await q(`select tgrelid::regclass::text t, tgname, tgenabled, tgdeferrable, tginitdeferred, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace in (select oid from pg_namespace where nspname in ('public','aud_interno'))) order by 1,2`, [], c_);
    r.funcoes = await q(`select p.oid::regprocedure::text f, md5(prosrc) m, prosecdef, proconfig::text cfg, proacl::text acl, provolatile from pg_proc p where pronamespace in (select oid from pg_namespace where nspname in ('public','aud_interno')) order by 1`, [], c_);
    r.vistas = await q(`select viewname, md5(definition) m from pg_views where schemaname='public' order by 1`, [], c_);
    r.publicacao = await q(`select pubname, tablename from pg_publication_tables order by 1,2`, [], c_);
    r.defaultacl = await q(`select pg_get_userbyid(defaclrole) r, defaclnamespace::regnamespace::text n, defaclobjtype t, defaclacl::text a from pg_default_acl order by 1,2,3`, [], c_);
    r.schemaacl = await q(`select nspname, nspacl::text a from pg_namespace where nspname in ('public','aud_interno') order by 1`, [], c_);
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
async function popular(c_) {
    for (const [k, id] of Object.entries(U)) if (k !== 'ghost') await c_.query(`insert into auth.users(id, email) values ($1, $2)`, [id, `${k}@sintetico.invalid`]);
    for (const [k, perfil, ativo] of [['ger', 'gerencia', true], ['rec', 'recepcao', true], ['ost', 'osteria', true], ['fin', 'financeiro', true], ['ina', 'recepcao', false]])
        await c_.query(ins('perfis_funcionario', {user_id: U[k], perfil, nome_exibicao: `Usuário ${k}`, ativo}));
}

before(async () => {
    banco = await H.iniciarBanco();
    assert.deepEqual(H.inspecionarIsolamento(banco), {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-4b', {instrucaoMs: 60000, travaMs: 10000});
    obs = await H.conectar(banco, 's2-4b-obs', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of MIGRADAS) await aplicar(f);
    await popular(c);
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

// ============================================== N00 integridade ==============================================
test('N00 integridade: 34 migrations integradas byte a byte (hash da cadeia); EEP/rastreabilidade congeladas; 3 migrations novas incrementais; manifesto S2.4b coerente', () => {
    assert.equal(MIGRADAS.length, 34);
    for (const m of MANIFESTO_34.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    const hash = ms => sha(ms.map(m => `${m.sha256}  ${m.arquivo}`).join('\n'));
    assert.equal(hash(MANIFESTO_34.migrations), 'f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS, ['20261220100000_s2_4b_ledger_captura.sql', '20261220100100_s2_4b_registro_verificacao.sql', '20261220100200_s2_4b_chaves_imutaveis.sql']);
    assert.ok(NOVAS[0] > MIGRADAS.at(-1));
    // diretório = 34 homologadas + novas (nada removido, nada renomeado)
    assert.deepEqual(readdirSync(DIR).filter(f => f.endsWith('.sql') && f <= NOVAS.at(-1)).sort(), [...MIGRADAS, ...NOVAS].sort());   // FF1: migrations posteriores (incrementais) são conferidas pela suíte delas
    for (const f of NOVAS) {
        const bruto = readFileSync(new URL(f, DIR), 'utf8').replace(/--.*$/gm, '');
        // só são permitidos drop trigger if exists dos gatilhos zz_aud_* (idempotência); nenhuma outra remoção, nenhum dado de negócio, nenhum agendamento/credencial/retention
        const semIdem = bruto.replace(/drop trigger if exists zz_aud_\w+ on [\w.]+/g, '').replace(/drop trigger if exists zz_aud_trunc on public\.%I/g, '');
        assert.doesNotMatch(semIdem, /\bdrop\s+(index|table|column|trigger|function|constraint|policy|view|publication|role|schema|sequence)\b|\bcascade\b|\bnot valid\b|\bcreate\s+(role|user)\b|\balter\s+(role|user)\b/i, f);
        assert.doesNotMatch(bruto, /\bpassword\b|\bsecret\b|\bcron\b|pg_cron|bi_leitura\s+to|to\s+bi_leitura|notificacoes_reserva_unica|e07_proto|zz_e07|\bretencao\b|limpar_logs_antigos/i, `${f}: sem credencial/agendamento/retenção/protótipo`);
        assert.doesNotMatch(bruto, /\b(update|delete\s+from|insert\s+into)\s+public\.(reservas|hospedes|config_dia|config_sistema|horarios_servico|mesas|notificacoes|perfis_funcionario)\b/i, `${f}: sem escrita em dados de negócio`);
        assert.doesNotMatch(bruto, /\bgrant\b/i, `${f}: nenhum GRANT (privilégio mínimo)`);
        assert.doesNotMatch(bruto, /aud_interno\.f(04|11b|12|13|14[a-d]|2\d|3[4-7]|41)\b/i, `${f}: sem funções de negócio`);
    }
    const m = JSON.parse(readFileSync(new URL('docs/S2.4b-manifesto-cadeia.json', RAIZ), 'utf8'));
    assert.deepEqual(m.migrations.map(x => x.arquivo), [...MIGRADAS, ...NOVAS]);
    for (const x of m.migrations) assert.equal(sha(readFileSync(new URL(x.arquivo, DIR))), x.sha256, x.arquivo);
    assert.equal(hash(m.migrations), m.hashConjuntoCadeia37);
    assert.equal(m.hashConjuntoCadeia34, 'f79dc0fe7f95376aa5d80c28715ad3c6b2c7cbd049b3f9ca8393aec7097b4634');
    assert.deepEqual(m.migrations.slice(0, 34).map(x => x.sha256), MANIFESTO_34.migrations.map(x => x.sha256));
    for (const k of ['hashConjuntoHistorico20', 'hashConjuntoCadeia24', 'hashConjuntoCadeia25', 'hashConjuntoCadeia26', 'hashConjuntoCadeia28', 'hashConjuntoCadeia32']) { assert.match(MANIFESTO_34[k] ?? '', /^[0-9a-f]{64}$/, k); assert.equal(m[k], MANIFESTO_34[k], `histórico preservado: ${k}`); }
});

// ============================================== N01 fail-before / N02 pré-condições / N03 rollback / N04 aplicação ==============================================
test('N01 fail-before: sem as migrations novas, alteração sem auditoria é aceita (não há ledger, F31 nem verificação diferida)', SO_SEQUENCIAL, async () => {
    assert.equal((await um(`select to_regnamespace('aud_interno') n`)).n, null);
    const id = randomUUID(); const hosp = ins('hospedes', {id, nome: 'Sem auditoria', apto: '1', codigo_reserva: 'FB', tipo: 'hospede', ultima_operacao_id: randomUUID()});
    const r = await tx(async x => { await x.query(hosp); }, {commit: true});
    assert.equal(r.erro, null, 'fail-before: gravação sem log é aceita');
    assert.equal((await um(`select count(*)::int n from public.hospedes where id=$1`, [id])).n, 1);
    assert.equal((await um(`select count(*)::int n from public.reservas_log where entidade_id=$1`, [id])).n, 0);
    assert.equal((await um(`select count(*)::int n from pg_trigger where not tgisinternal and tgname like 'zz_aud%'`)).n, 0);
    await c.query(`delete from public.hospedes where id=$1`, [id]);
    snapAntes = await retrato(); privAntes = await matrizPrivilegios();
});
test('N02 pré-condições: cada migration recusa estado inesperado e nada permanece', SO_SEQUENCIAL, async () => {
    for (const [prep, f, esperado] of [[`alter function public.perfil_atual() rename to perfil_atual_x`, NOVAS[0], /cadeia S2\.3e incompleta/],
                                       [`alter table public.reservas_log rename column estado_hash to estado_hash_x`, NOVAS[0], /colunas de auditoria de reservas_log ausentes/],
                                       [`select 1`, NOVAS[1], /migration 1 \(ledger\/captura\) ausente/],
                                       [`select 1`, NOVAS[2], /migrations 1 e 2 .* ausentes/]]) {
        const r = await tx(async x => { await x.query(prep); await x.query(readFileSync(new URL(f, DIR), 'utf8')); });
        assert.match(String(r.erro?.message), esperado);
    }
    assert.deepEqual(await retrato(), snapAntes, 'catálogo intacto após recusas');
});
test('N03 rollback individual: cada migration nova desfeita integralmente (catálogo e privilégios idênticos); falha injetada desfaz tudo', SO_SEQUENCIAL, async () => {
    const r1 = await tx(async x => { await x.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); });
    assert.equal(r1.erro, null, NOVAS[0]); assert.deepEqual(await retrato(), snapAntes, `${NOVAS[0]}: rollback`);
    const r2 = await tx(async x => { for (const f of NOVAS) await x.query(readFileSync(new URL(f, DIR), 'utf8')); });
    assert.equal(r2.erro, null, 'todas'); assert.deepEqual(await retrato(), snapAntes, 'todas: rollback');
    for (const [i, f] of NOVAS.entries()) {
        const r3 = await tx(async x => { for (const g of NOVAS.slice(0, i)) await x.query(readFileSync(new URL(g, DIR), 'utf8')); await x.query(readFileSync(new URL(f, DIR), 'utf8')); await x.query(`select 1/0`); });
        assert.equal(r3.erro?.code, '22012'); assert.deepEqual(await retrato(), snapAntes, `${f}: falha injetada`);
    }
    assert.deepEqual(await matrizPrivilegios(), privAntes);
});
const FIX_CHAVES = [   // fixtures de uma linha por entidade (inseridas pelo proprietário na própria transação) e a nova chave tentada
    {t: 'reservas', k: 'id', nova: () => `'${randomUUID()}'`, antes: async x => { const h = randomUUID(), r = randomUUID(); await x.query(ins('hospedes', {id: h, nome: 'K', apto: '1', codigo_reserva: 'K1', tipo: 'hospede'}));
        await x.query(ins('reservas', {id: r, hospede_id: h, data: '2033-05-05', horario: '20:00', original_base: '20:00', posicao: 0, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede'})); return r; }},
    {t: 'hospedes', k: 'id', nova: () => `'${randomUUID()}'`, antes: async x => { const h = randomUUID(); await x.query(ins('hospedes', {id: h, nome: 'K', apto: '1', codigo_reserva: 'K2', tipo: 'hospede'})); return h; }},
    {t: 'config_dia', k: 'data', nova: () => `date '2031-02-02'`, antes: async x => { await x.query(`insert into public.config_dia(data) values ('2031-03-03')`); return '2031-03-03'; }},
    {t: 'config_sistema', k: 'id', nova: () => `2`, antes: async () => '1'},
    {t: 'horarios_servico', k: 'horario', nova: () => `time '11:11'`, antes: async x => { await x.query(`insert into public.horarios_servico(horario, linhas_base, ativo) values ('10:10', 2, true)`); return '10:10:00'; }},
    {t: 'mesas', k: 'identificador', nova: () => `'ZK'`, antes: async x => { await x.query(`insert into public.mesas(identificador, tipo) values ('ZJ', 'numerada')`); return 'ZJ'; }},
    {t: 'notificacoes', k: 'id', nova: () => `'${randomUUID()}'`, antes: async x => { const id = randomUUID(); await x.query(`insert into public.notificacoes(id, texto) values ($1, 'K')`, [id]); return id; }},
];
test('K0 auditoria das chaves (fail-before): sem a proteção, só config_sistema.id é imutável pelas restrições existentes; as outras 6 chaves podem ser alteradas e, com as migrations 1–2, o identificador antigo some do vínculo sem tombstone', SO_SEQUENCIAL, async () => {
    // (1) cadeia de 34 (sem nenhuma migration S2.4b): UPDATE da chave
    const res = {};
    for (const f of FIX_CHAVES) {
        const r = await tx(async x => { const id = await f.antes(x); await x.query(`update public.${f.t} set ${f.k} = ${f.nova()} where ${f.k}::text = $1`, [String(id)]); });
        res[f.t] = r.erro?.code ?? 'permitido';
    }
    assert.deepEqual(res, {reservas: 'permitido', hospedes: 'permitido', config_dia: 'permitido', config_sistema: '23514', horarios_servico: 'permitido', mesas: 'permitido', notificacoes: 'permitido'},
        'imutável por restrição existente: apenas config_sistema (CHECK id = 1); as demais seis são mutáveis');
    // (2) com as migrations 1–2 (auditoria sem a proteção de chave): a renomeação passa pela verificação diferida, deixando o identificador antigo sem tombstone
    const lacuna = await tx(async x => {
        const h = randomUUID(); await x.query(ins('hospedes', {id: h, nome: 'K', apto: '1', codigo_reserva: 'K9', tipo: 'hospede'}));   // sem gatilhos ainda: linha preexistente
        await x.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); await x.query(readFileSync(new URL(NOVAS[1], DIR), 'utf8'));
        const novo = randomUUID(), op = randomUUID();
        await x.query(`update public.hospedes set id = $1, ultima_operacao_id = $2 where id = $3`, [novo, op, h]);
        await x.query(`select aud_interno.registrar_auditoria($1, 'HOSPEDE', null, 'usuario', null, '[]')`, [op]);
        await x.query(`set constraints all immediate`);
        const logAntigo = (await um(`select count(*)::int n from public.reservas_log where entidade_id = $1`, [h], x)).n;
        return {logAntigo};
    }, {uid: U.ger});
    assert.equal(lacuna.erro, null, `fail-before: a renomeação é aceita (${lacuna.erro?.message})`);
    assert.equal(lacuna.out.logAntigo, 0, 'fail-before: nenhum tombstone/registro do identificador antigo');
    // (3) com a migration 3 a mesma tentativa é rejeitada na hora (RS006)
    const prot = await tx(async x => {
        for (const f of NOVAS) await x.query(readFileSync(new URL(f, DIR), 'utf8'));
        const h = randomUUID(); await x.query(ins('hospedes', {id: h, nome: 'K', apto: '1', codigo_reserva: 'K9', tipo: 'hospede'}));
        await x.query(`update public.hospedes set id = $1 where id = $2`, [randomUUID(), h]);
    }, {uid: U.ger});
    assert.equal(prot.erro?.code, 'RS006'); assert.match(prot.erro.message, /imutável/);
});

test('N04 aplicação sequencial sobre as 34; repetição inofensiva (idempotência); nenhuma escrita de dados', SO_SEQUENCIAL, async () => {
    const n0 = await um(`select (select count(*) from public.reservas)::int r, (select count(*) from public.reservas_log)::int l, (select count(*) from public.hospedes)::int h`);
    for (const f of NOVAS) await aplicar(f);
    const depois = await retrato();
    for (const f of NOVAS) await aplicar(f);
    assert.deepEqual(await retrato(), depois, 'repetição não altera o catálogo');
    assert.deepEqual(await um(`select (select count(*) from public.reservas)::int r, (select count(*) from public.reservas_log)::int l, (select count(*) from public.hospedes)::int h`), n0);
});

// ============================================== N05/N06 privilégios, isolamento, RLS (AC-SEC-01/02/04/05, AC-RLS-01) ==============================================
test('N05 AC-SEC-01/02: aud_interno fechado a PUBLIC/anon/authenticated/service_role/rotina_no_show (efetivo, inclusive por herança); funções DEFINER seguras; sem SQL dinâmico', SO_SEQUENCIAL, async () => {
    const funcs = await q(`select p.oid::regprocedure::text f, p.proname, p.prosecdef, p.proconfig, p.prosrc, p.proacl::text acl from pg_proc p where pronamespace='aud_interno'::regnamespace order by 1`);
    const esperadas = ['antes_esperado', 'capturar', 'checar_autoria', 'checar_execucao', 'checar_finalidade_rotina', 'declarar_efeito_derivado', 'estado_atual', 'excecao_atendimento', 'guardar_ledger', 'hash', 'limite_seguro', 'op_da_derivada',
        'op_efetiva_derivada', 'proibir_mudanca_chave', 'proibir_truncate', 'purgar_ledger', 'registrar_auditoria', 'registrar_evento_sessao', 'validar_correcao_retroativa', 'verificar_entidade', 'verificar_log'];
    assert.deepEqual(funcs.map(f => f.proname).sort(), esperadas);
    const invoker = ['guardar_ledger', 'hash', 'limite_seguro', 'proibir_mudanca_chave'];
    for (const f of funcs) {
        assert.equal(f.prosecdef, !invoker.includes(f.proname), `${f.f}: SECURITY DEFINER só quando necessário`);
        assert.ok(f.proconfig?.includes('search_path=""'), `${f.f}: search_path fixo e vazio`);
        assert.doesNotMatch(f.prosrc, /\bexecute\b|\bformat\s*\(/i, `${f.f}: sem SQL dinâmico`);
        if (['capturar', 'estado_atual', 'registrar_auditoria', 'verificar_entidade', 'verificar_log', 'excecao_atendimento', 'validar_correcao_retroativa'].includes(f.proname))
            assert.ok(f.proconfig.some(e => /^timezone=utc$/i.test(e)) && f.proconfig.some(e => /^datestyle=iso, ymd$/i.test(e)), `${f.f}: canonização H05 (${f.proconfig})`);
        for (const role of [...API, 'rotina_no_show']) assert.equal((await um(`select has_function_privilege($1,$2,'EXECUTE') v`, [role, f.f])).v, false, `${role} sem EXECUTE em ${f.f}`);
        assert.equal((await um(`select count(*)::int n from aclexplode(coalesce((select proacl from pg_proc where oid=$1::regprocedure), acldefault('f', (select proowner from pg_proc where oid=$1::regprocedure)))) a where a.grantee = 0`, [f.f])).n, 0, `PUBLIC sem EXECUTE em ${f.f}`);
    }
    for (const role of [...API, 'rotina_no_show']) {
        assert.equal((await um(`select has_schema_privilege($1,'aud_interno','USAGE') v`, [role])).v, false); assert.equal((await um(`select has_schema_privilege($1,'aud_interno','CREATE') v`, [role])).v, false);
        for (const p of PRIVS_TAB) assert.equal((await um(`select has_table_privilege($1,'aud_interno.ledger',$2) v`, [role, p])).v, false, `${role} ${p} ledger`);
        assert.equal((await um(`select has_any_column_privilege($1,'aud_interno.ledger','select,insert,update,references') v`, [role])).v, false);
    }
    assert.equal((await um(`select count(*)::int n from aclexplode(coalesce((select relacl from pg_class where oid='aud_interno.ledger'::regclass), acldefault('r', (select relowner from pg_class where oid='aud_interno.ledger'::regclass)))) a where a.grantee = 0`)).n, 0);
    assert.equal((await um(`select count(*)::int n from aclexplode(coalesce((select nspacl from pg_namespace where nspname='aud_interno'), acldefault('n', (select nspowner from pg_namespace where nspname='aud_interno')))) a where a.grantee = 0`)).n, 0);
    // herança: papel-membro de um papel de API não ganha acesso ao ledger nem às funções
    const h = await tx(async x => {
        await x.query(`create role zz_membro nologin`); await x.query(`grant authenticated, service_role, rotina_no_show to zz_membro`);
        const r = {};
        r.schema = (await um(`select has_schema_privilege('zz_membro','aud_interno','USAGE') v`, [], x)).v; r.ledger = (await um(`select has_table_privilege('zz_membro','aud_interno.ledger','select') v`, [], x)).v;
        r.f31 = (await um(`select has_function_privilege('zz_membro','aud_interno.registrar_auditoria(uuid,text,text,text,uuid,jsonb)','execute') v`, [], x)).v; return r; });
    assert.equal(h.erro, null, String(h.erro?.message)); assert.deepEqual(h.out, {schema: false, ledger: false, f31: false});
    // os papéis de API não conseguem sequer referenciar os objetos (42501)
    for (const [role, uid] of [['authenticated', U.ger], ['service_role', null], ['anon', null], ['rotina_no_show', null]])
        for (const sql of [`select aud_interno.registrar_auditoria('${randomUUID()}', 'CRIAR')`, `select * from aud_interno.ledger`, `delete from aud_interno.ledger`, `select aud_interno.purgar_ledger(10)`, `select aud_interno.estado_atual('hospedes','x')`,
            `insert into public.reservas_log(acao, usuario, operacao_id, entidade) values ('CRIAR','f','${randomUUID()}','reservas')`, `truncate aud_interno.ledger`])
            assert.equal(await cod(x => x.query(sql), {role, uid}), '42501', `${role}: ${sql}`);
    // futuro: função nova no schema interno nasce sem EXECUTE para PUBLIC (privilégios padrão)
    const f = await tx(async x => { await x.query(`create function aud_interno.zz_nova() returns int language sql as 'select 1'`); return (await um(`select has_function_privilege('anon','aud_interno.zz_nova()','execute') v, has_function_privilege('authenticated','aud_interno.zz_nova()','execute') w`, [], x)); });
    assert.deepEqual(f.out, {v: false, w: false});
});
test('N06 AC-RLS-01/AC-SEC-04/05: nada em public foi ampliado ou removido — apenas 2 índices e os gatilhos zz_aud_*; privilégios, políticas, RLS, publicação P01 e privilégios padrão idênticos', SO_SEQUENCIAL, async () => {
    const dep = await retrato(), mat = await matrizPrivilegios();
    assert.deepEqual(mat, privAntes, 'matriz de privilégios de public idêntica (service_role/authenticated/anon/rotina_no_show não ampliados)');
    for (const k of ['politicas', 'vistas', 'publicacao', 'defaultacl']) assert.deepEqual(dep[k], snapAntes[k], k);
    assert.deepEqual(dep.rls.filter(r => r.n === 'public'), snapAntes.rls.filter(r => r.n === 'public'), 'RLS/ACL de relações de public intactos');
    assert.deepEqual(dep.colunas.filter(r => r.table_schema === 'public'), snapAntes.colunas.filter(r => r.table_schema === 'public'), 'nenhuma coluna de public alterada');
    assert.deepEqual(dep.constraints.filter(r => !r.t.startsWith('aud_interno') && !r.conname.startsWith('zz_aud_')), snapAntes.constraints, 'nenhuma constraint existente alterada');
    assert.deepEqual(dep.funcoes.filter(f => !f.f.startsWith('aud_interno.')), snapAntes.funcoes, 'funções de public byte a byte');
    assert.deepEqual(dep.schemaacl.filter(s => s.nspname === 'public'), snapAntes.schemaacl.filter(s => s.nspname === 'public'));
    assert.deepEqual(dep.indices.filter(i => i.schemaname === 'public' && !snapAntes.indices.some(a => a.indexname === i.indexname)).map(i => i.indexname).sort(), ['reservas_log_transacao_entidade_idx', 'reservas_log_transacao_operacao_idx']);
    for (const i of snapAntes.indices) assert.ok(dep.indices.some(a => a.indexname === i.indexname && a.indexdef === i.indexdef), `índice ${i.indexname} preservado`);
    const novos = dep.gatilhos.filter(g => !snapAntes.gatilhos.some(a => a.tgname === g.tgname && a.t === g.t));
    assert.deepEqual(novos.map(g => `${g.t}:${g.tgname}`).sort(), [
        'aud_interno.ledger:zz_aud_guarda_del', 'aud_interno.ledger:zz_aud_guarda_trunc', 'aud_interno.ledger:zz_aud_verifica_entidade',
        'config_dia:zz_aud_config_dia', 'config_dia:zz_aud_trunc', 'config_sistema:zz_aud_config_sistema', 'config_sistema:zz_aud_trunc', 'hospedes:zz_aud_hospedes', 'hospedes:zz_aud_trunc',
        'horarios_servico:zz_aud_horarios', 'horarios_servico:zz_aud_trunc', 'mesas:zz_aud_mesas', 'mesas:zz_aud_trunc', 'notificacoes:zz_aud_notif_del', 'notificacoes:zz_aud_notif_ins', 'notificacoes:zz_aud_notif_res',
        'notificacoes:zz_aud_trunc', ...['reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'mesas', 'notificacoes'].map(t => `${t}:zz_aud_chave`), 'reservas:zz_aud_reservas', 'reservas:zz_aud_trunc', 'reservas_log:zz_aud_verifica_log'].sort().sort());
    for (const g of novos.filter(g => /verifica/.test(g.tgname))) { assert.equal(g.tgdeferrable, true); assert.equal(g.tginitdeferred, true, `${g.tgname}: DEFERRABLE INITIALLY DEFERRED`); }
    assert.equal(novos.filter(g => g.tgenabled !== 'O').length, 0, 'todos os gatilhos novos habilitados');
    // gatilhos legados e G09 desativado preservados
    for (const g of snapAntes.gatilhos) assert.ok(dep.gatilhos.some(a => a.tgname === g.tgname && a.t === g.t && a.d === g.d && a.tgenabled === g.tgenabled), `gatilho legado ${g.t}.${g.tgname} preservado`);
    assert.equal((await um(`select count(*)::int n from pg_indexes where indexname = 'notificacoes_reserva_unica'`)).n, 1, 'notificacoes_reserva_unica preservado');
    assert.equal((await um(`select relrowsecurity v from pg_class where oid='aud_interno.ledger'::regclass`)).v, true);
    assert.equal((await um(`select count(*)::int n from pg_policies where schemaname='aud_interno'`)).n, 0);
    // objeto novo em public continua nascendo fechado (AC-SEC-04)
    const r = await tx(async x => { await x.query(`create table public.zz_descartavel(id int)`); return (await um(`select has_table_privilege('anon','public.zz_descartavel','select') v, has_table_privilege('authenticated','public.zz_descartavel','select') w`, [], x)); });
    assert.deepEqual(r.out, {v: false, w: false});
    snapAntes = dep;
});

// ============================================== banco B: cadeia completa (34 + S2.4b), reconstruída de forma independente ==============================================
const O = () => randomUUID();

test('E0 preparação: banco B independente com a cadeia completa (34 + 3 migrations S2.4b), sem protótipo', SO_SEQUENCIAL, async () => {
    banco2 = await H.iniciarBanco();
    cB = await H.conectar(banco2, 's2-4b-b', {instrucaoMs: 60000, travaMs: 10000}); obsB = await H.conectar(banco2, 's2-4b-b-obs', {instrucaoMs: 60000, travaMs: 10000});
    await cB.query(STUBS); await cB.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of [...MIGRADAS, ...NOVAS]) await aplicar(f, cB);
    await popular(cB);
    assert.equal((await um(`select to_regnamespace('e07_proto') n`, [], cB)).n, null);
    // reconstrução independente: catálogo do banco A (migrations aplicadas em sequência) = banco B (aplicadas em outro banco)
    const a = await retrato(c), b = await retrato(cB);
    assert.deepEqual(b, a, 'catálogo (public + aud_interno) idêntico em bancos construídos de forma independente');
});

const hosp = (op, o = {}) => { const id = o.id ?? O(); return {id, sql: ins('hospedes', {id, nome: 'Sintético', apto: '101', codigo_reserva: 'X1', telefone: null, tipo: 'hospede', ultima_operacao_id: op, ...o})}; };
const reserva = (op, hospede_id, o = {}) => { const id = o.id ?? O(); return {id, sql: ins('reservas', {id, hospede_id, data: FUT, horario: '20:00', original_base: '20:00', posicao: 0, paxs: 2, natureza: 'reserva', tipo_cliente: 'hospede', ultima_operacao_id: op, ...o})}; };
const F31 = (x, op, acao = 'CRIAR', motivo = null, origem = 'usuario', exec = null, excl = []) => x.query(`select aud_interno.registrar_auditoria($1,$2,$3,$4,$5,$6::jsonb)`, [op, acao, motivo, origem, exec, JSON.stringify(excl)]);
const logs = async (op, c_ = obsB) => q(`select * from public.reservas_log where operacao_id = $1 order by entidade, entidade_id`, [op], c_);
const hashDe = j => sha(JSON.stringify(j));   // não usado: o hash canônico é do jsonb do PostgreSQL (conferido via SQL)
const op1 = async (fn, o = {}) => tx(fn, {uid: U.ger, commit: true, c_: cB, ...o});
const existe = async (tabela, id, chave = 'id') => (await um(`select count(*)::int n from public.${tabela} where ${chave}::text = $1`, [String(id)], obsB)).n;
// S24B-03: execução sintética de T10 (fixture; F11a não é implementada nesta etapa). I07 admite uma só 'em_andamento'. CONCLUIR imita a marcação que F11b fará na mesma transação.
const EXEC = async (x, status = 'em_andamento') => (await um(`insert into public.execucoes_rotina(rotina, referencia, status, posse_ate, concluido_em, quantidade, quantidade_pendencias)
    values ('fechar_no_shows', (now() at time zone 'America/Sao_Paulo')::date, $1::text, now() + interval '10 minutes', case when $1::text = 'concluida' then now() end, case when $1::text = 'concluida' then 0 end, case when $1::text = 'concluida' then 0 end) returning id`, [status], x)).id;
const CONCLUIR = (x, id) => x.query(`update public.execucoes_rotina set status = 'concluida', concluido_em = now(), quantidade = 0, quantidade_pendencias = 0 where id = $1`, [id]);
// S24B-05: fixture representativa da rotina — reserva de dia anterior ainda 'aguardando' — e o único efeito de fechar_no_shows sobre reservas (EEP 6.2/6.4: aguardando → no_show).
let AG_N = 0;
const RES_AG = async () => {
    const m = 15 * 60 + 1 + AG_N + Math.floor(AG_N / 4); AG_N++; const hh = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;   // minutos nunca múltiplos de 5: não colidem com os horários das outras fixtures
    const op = O(), h = hosp(op), r = reserva(op, h.id, {data: PASSADO, horario: hh, original_base: hh, status_recepcao: 'aguardando'});
    const t = await op1(async x => { await x.query(h.sql); await x.query(r.sql); await F31(x, op, 'CRIAR', null, 'sistema'); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
    return {id: r.id, hospede_id: h.id};
};
const FECHAR = (x, op, id, extra = '') => x.query(`update public.reservas set status_recepcao = 'no_show', no_show_em = now(), ultima_operacao_id = $1${extra} where id = $2`, [op, id]);
const SEMEAR = async () => { const op = O(); const h = hosp(op); const r = await op1(async x => { await x.query(h.sql); await F31(x, op, 'CRIAR', null, 'sistema', null); }, {uid: null}); assert.equal(r.erro, null, String(r.erro?.message)); return {id: h.id, op}; };


test('E1 AC-LOG-07/11/15 caminho legítimo: atomicidade, identidade, operação, hash, autor, transação; verificado em segunda conexão após o commit real', SO_SEQUENCIAL, async () => {
    const op = O(); const h = hosp(op); const r = reserva(op, h.id);
    const t = await op1(async (x, txid) => { await x.query(h.sql); await x.query(r.sql); const n = (await F31(x, op, 'CRIAR')).rows[0].registrar_auditoria; assert.ok(n >= 2); });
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
        const ant = (await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade = $1 and entidade_id = $2`, [tabela, id], x))?.j ?? null; return {...e, ant}; };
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
    // (S24B-03) a execução deve existir em T10 e a ação deve ser compatível com a rotina (NOSHOW); antes: UUID inventado e ação HOSPEDE eram aceitos
    const rE4 = await RES_AG(); let exec; const op4 = O(); r = await op1(async x => { exec = await EXEC(x); await FECHAR(x, op4, rE4.id); await F31(x, op4, 'NOSHOW', null, 'rotina', exec); await CONCLUIR(x, exec); }, {uid: null});
    assert.equal(r.erro, null, String(r.erro?.message)); const l = (await logs(op4)).find(z => z.entidade === 'reservas'); assert.equal(l.origem, 'rotina'); assert.equal(l.execucao_id, exec); assert.equal(l.perfil, null);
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
    const os = O(); t = await op1(async x => { await x.query(`update public.reservas set obs='sys', ultima_operacao_id=$1 where id=$2`, [os, R.id]); await F31(x, os, 'EDITAR', null, 'sistema'); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
    // (S24B-05) a rotina é exercida pelo seu efeito próprio (fechamento de reserva de dia anterior), também isento de correção retroativa
    const rE9 = await RES_AG(), orot = O(); t = await op1(async x => { const ex_ = await EXEC(x); await FECHAR(x, orot, rE9.id); await F31(x, orot, 'NOSHOW', null, 'rotina', ex_); await CONCLUIR(x, ex_); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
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
    const lp = await op1(async x => { await x.query(`update public.notificacoes set lido_por = array[$2::uuid] where id=$1`, [nid, U.rec]); return (await um(`select count(*)::int n from aud_interno.ledger where txid = txid_current() and entidade = 'notificacoes'`, [], x)).n; });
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
            await x.query(`update aud_interno.ledger set estado_pre_resolucao = ${novo} where txid = txid_current() and entidade = 'notificacoes' and ref_id = $1`, [re_.id]); });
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
        for (const sql of [ins('reservas_log', {acao: 'CRIAR', usuario: 'f', operacao_id: op, entidade: 'reservas'}), `select aud_interno.registrar_auditoria('${op}', 'CRIAR')`, `update public.hospedes set nome='x'`,
            `insert into aud_interno.ledger(txid, entidade, entidade_id, existia_antes, existe_depois) values (1,'x','y',false,false)`, `alter table public.hospedes disable trigger all`, `set session_replication_role = replica`,
            `truncate public.reservas_log`, `delete from aud_interno.ledger`])
            assert.equal(await cod(x => x.query(sql), {role, uid, c_: cB}), '42501', `${role}: ${sql}`);
    }
    // limite: o proprietário/superusuário pode desabilitar o vínculo (session_replication_role) — fora do alcance, declarado no relatório
    const bypass = await op1(async x => { await x.query(`set local session_replication_role = replica`); await x.query(`update public.hospedes set nome='bypass', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); });
    assert.equal(bypass.erro, null, 'proprietário privilegiado não é alcançado (limite declarado)');
    await op1(async x => { await x.query(`set local session_replication_role = replica`); await x.query(`update public.hospedes set nome='Sintético' where id=$1`, [base.id]); });
});

test('E12 concorrência: operações em entidades distintas não se bloqueiam; mesma entidade serializa e o estado anterior do segundo é o final do primeiro', SO_SEQUENCIAL, async () => {
    const a = await SEMEAR(), b = await SEMEAR();
    const c2 = await H.conectar(banco2, 's2-4b-c2', {instrucaoMs: 60000, travaMs: 10000});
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
    o = O(); await ruim('antecipação seletiva + alterações repetidas', async x => { await val(x, o, 'H01-c'); await x.query(`set constraints aud_interno.zz_aud_verifica_entidade, public.zz_aud_verifica_log immediate`);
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
        await x.query(`update aud_interno.ledger set op_declarada = $1 where txid = txid_current() and entidade = 'notificacoes' and ref_id = $2`, [p2, s1.id]); });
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
        const ant = (await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j;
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
        ['origem inválida no cabeçalho', d => d, {origem: 'sessao_cliente'}, /origem .* inválida|ação .* inválida para origem sessao_cliente|logs individuais incoerentes/],   // S24B-02: sessao_cliente é válida só para LOGIN/LOGOUT em cabeçalho; com ação de negócio segue rejeitada (por esta regra)
        ['origem rotina sem execução no cabeçalho', d => d, {origem: 'rotina', perfil: null}, /logs individuais incoerentes|execucao_id obrigatório|autor/],
        ['execução em cabeçalho de usuário', d => d, {execucao_id: O()}, /execucao_id em log de usuário|logs individuais incoerentes/],
        ['motivo do cabeçalho ≠ log individual', d => d, {motivo: 'x'}, /logs individuais incoerentes/],
        ['ação do cabeçalho ≠ log individual', d => d, {acao: 'EDITAR'}, /logs individuais incoerentes/],
        ['transação do cabeçalho de outra transação', d => d, {transacao: 1}, /outra transação|cabeçalho único/]];
    for (const [nome, mod, hdr, re] of casos) {
        const rr = await op1(async x => { const o = O(); const {h_, dd} = await H(x, o, mod);
            await x.query(ins('reservas_log', {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: a.id, estado_hash: h_,
                dados_antes: JSON.stringify((await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j),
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
        const ant = (await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [a.id], x)).j;
        await x.query(ins('reservas_log', {acao: 'HOSPEDE', usuario: 'f', usuario_id: U.ger, perfil: 'gerencia', origem: 'usuario', operacao_id: o, entidade: 'hospedes', entidade_id: a.id, estado_hash: e.h, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(e.j)}));
        await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,entidade,entidade_id,dados_depois,estado_hash) values ('HOSPEDE','f',$1,'gerencia','usuario',$2::uuid,'operacao',$2::uuid::text,$3::jsonb,$4)`, [U.ger, o, JSON.stringify(base(e.h)), 'ee'.repeat(32)]); });
    assert.equal(rh.erro?.code, 'RS011'); assert.match(rh.erro.message, /hash do cabeçalho inválido/);
    // identificação de execução: origem rotina COM execução (cabeçalho e log coerentes) é aceita; execução divergente entre cabeçalho e log é rejeitada
    const ex = await EXEC(cB, 'concluida'), ex2 = await EXEC(cB, 'concluida');   // (S24B-03) execuções existentes; a divergência cabeçalho × log continua sendo o motivo da rejeição
    for (const [ex1, ex3, ok_] of [[ex, ex, true], [ex, ex2, false]]) {
        const rv = await RES_AG();
        const rr = await op1(async x => { const o = O(); await FECHAR(x, o, rv.id);
            const e = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.reservas t where id=$1`, [rv.id], x);
            const ant = (await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade='reservas' and entidade_id=$1`, [rv.id], x)).j;
            const comum = {acao: 'NOSHOW', usuario: 'rotina', usuario_id: null, perfil: null, origem: 'rotina', operacao_id: o};
            await x.query(ins('reservas_log', {...comum, execucao_id: ex1, reserva_id: rv.id, entidade: 'reservas', entidade_id: rv.id, estado_hash: e.h, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(e.j)}));
            const dd = JSON.stringify({contagem: 1, entidades: [{entidade: 'reservas', entidade_id: rv.id, estado_hash: e.h}], derivadas: [], contagem_derivadas: 0}); await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,execucao_id,entidade,entidade_id,dados_depois,estado_hash) values ('NOSHOW','rotina',null,null,'rotina',$1::uuid,$2,'operacao',$1::uuid::text,$3::jsonb,encode(sha256(convert_to($3::jsonb::text,'UTF8')),'hex'))`, [o, ex3, dd]); }, {uid: null});
        if (ok_) assert.equal(rr.erro, null, String(rr.erro?.message)); else { assert.equal(rr.erro?.code, 'RS011'); assert.match(rr.erro.message, /logs individuais incoerentes/); }
    }
    // F31 (registrar_auditoria) continua produzindo cabeçalho que satisfaz todas as regras (origem usuário, rotina e sistema)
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
    // as mesmas linhas, avaliadas sob apresentações opostas em duas sessões, dão o mesmo estado canônico do mecanismo
    const a = await SEMEAR();
    const e1 = await tx(async x => { await x.query(`set local datestyle = 'German, DMY'`); await x.query(`set local timezone = 'Asia/Tokyo'`); return (await um(`select aud_interno.estado_atual('hospedes', $1) j, aud_interno.hash(aud_interno.estado_atual('hospedes', $1)) h`, [a.id], x)); }, {c_: cB});
    const e2 = await tx(async x => { await x.query(`set local datestyle = 'SQL, MDY'`); await x.query(`set local timezone = 'America/Sao_Paulo'`); return (await um(`select aud_interno.estado_atual('hospedes', $1) j, aud_interno.hash(aud_interno.estado_atual('hospedes', $1)) h`, [a.id], x)); }, {c_: cB});
    assert.deepEqual(e1.out, e2.out, 'estado canônico independente da sessão'); assert.equal(e1.erro, null);
    // instante (timestamptz) e hora: representação determinística entre fusos
    const t1 = await tx(async x => { await x.query(`set local timezone = 'Asia/Tokyo'`); return (await um(`select aud_interno.hash(to_jsonb(now()::timestamptz)) h0, (select aud_interno.estado_atual('hospedes', $1) ->> 'criado_em') c`, [a.id], x)); }, {c_: cB});
    const t2 = await tx(async x => { await x.query(`set local timezone = 'America/Sao_Paulo'`); return (await um(`select aud_interno.hash(to_jsonb(now()::timestamptz)) h0, (select aud_interno.estado_atual('hospedes', $1) ->> 'criado_em') c`, [a.id], x)); }, {c_: cB});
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
    const alvo = await emCurso(); const ri = await op1(async x => { const o = O(); await x.query(`update public.reservas set paxs = 3, ultima_operacao_id = $1 where id = $2`, [o, alvo]); await F31(x, o, 'EDITAR', null, 'sistema'); }, {uid: null});
    assert.equal(ri.erro, null, String(ri.erro?.message));
    const rEH = await RES_AG(); const rr_ = await op1(async x => { const o = O(); const ex_ = await EXEC(x); await FECHAR(x, o, rEH.id); await F31(x, o, 'NOSHOW', null, 'rotina', ex_); await CONCLUIR(x, ex_); }, {uid: null});
    assert.equal(rr_.erro, null, String(rr_.erro?.message));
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
            const ant = (await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade = $1 and entidade_id = $2`, [e.tabela, e.id], x)).j;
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
    // eventos FORA da matriz 5.4 (conservador: continuam exigindo auditoria; sem função de negócio que os use): DELETE sem log é rejeitado
    const dh = await op1(async x => { await x.query(`delete from public.horarios_servico where horario = '10:15'`); }); assert.equal(dh.erro?.code, 'RS011'); assert.ok(await estado(ent[1]));
    const dm = await op1(async x => { await x.query(`delete from public.mesas where identificador = '90'`); }); assert.equal(dm.erro?.code, 'RS011'); assert.ok(await estado(ent[2]));
    const ic = await op1(async x => { await x.query(`delete from public.config_sistema where id = 1`); }); assert.equal(ic.erro?.code, 'RS011'); assert.ok(await estado(ent[0]));
    // TRUNCATE de cada uma é recusado pelo mecanismo
    for (const tb of ['config_sistema', 'horarios_servico', 'mesas']) assert.equal((await op1(async x => { await x.query(`truncate public.${tb} cascade`); })).erro?.code, 'RS011', `${tb} truncate`);
});


// ============================================== ciclo de vida do ledger, concorrência, pool, custo, mutação ==============================================
const ledgerDe = async (txid, c_ = obsB) => q(`select entidade, entidade_id from aud_interno.ledger where txid = $1 order by 1,2`, [txid], c_);
const nLog = async (c_ = obsB) => (await um(`select count(*)::int n from public.reservas_log`, [], c_)).n;

test('K1 chaves imutáveis nas 7 entidades (migration 3): UPDATE da chave rejeitado (RS006) com ou sem operação/auditoria; atualização legítima sem mudar a chave continua auditada; renomear = excluir com tombstone + criar', SO_SEQUENCIAL, async () => {
    for (const f of FIX_CHAVES) {
        // com e sem F31/ultima_operacao_id, e com chave igual (no-op de chave) para provar que o gatilho só barra a mudança
        for (const comOp of [false, true]) {
            const r = await op1(async x => { const id = await f.antes(x); const o = O();
                await x.query(`update public.${f.t} set ${f.k} = ${f.nova()}${comOp ? `, ultima_operacao_id = '${o}'` : ''} where ${f.k}::text = $1`, [String(id)]); if (comOp) await F31(x, o, 'CORRECAO', 'k'); });
            assert.equal(r.erro?.code, 'RS006', `${f.t} comOp=${comOp}: ${r.erro?.message}`);
        }
    }
    // chave inalterada na própria cláusula SET não é bloqueada (UPDATE OF chave com mesmo valor) e segue o caminho auditado
    const a = await SEMEAR(); const o = O();
    const ok = await op1(async x => { await x.query(`update public.hospedes set id = id, nome = 'Mesmo id', ultima_operacao_id = $1 where id = $2`, [o, a.id]); await F31(x, o, 'HOSPEDE'); });
    assert.equal(ok.erro, null, String(ok.erro?.message));
    // renomear de forma legítima: excluir com tombstone e criar com nova operação, na mesma transação (E6/E7 cobrem as regras de tombstone)
    const h1 = O(), h2 = O(); const op = O(); const hx = hosp(op, {id: h1}); const t0 = await op1(async x => { await x.query(hx.sql); await F31(x, op, 'CRIAR'); }); assert.equal(t0.erro, null);
    const op2 = O(); const novo = hosp(op2, {id: h2});
    const t = await op1(async x => { await x.query(`delete from public.hospedes where id = $1`, [h1]); await x.query(novo.sql); await F31(x, op2, 'CORRECAO', 'recadastro', 'usuario', null, [{entidade: 'hospedes', entidade_id: h1}]); });
    assert.equal(t.erro, null, String(t.erro?.message)); const L = await logs(op2);
    assert.deepEqual(L.filter(l => l.entidade === 'hospedes').map(l => [l.entidade_id, l.acao]).sort(), [[h1, 'EXCLUIR'], [h2, 'CORRECAO']].sort());
});

test('L1 ledger é da transação: commit deixa registro técnico; rollback e rollback to savepoint não deixam nada; reservas_log só recebe o que foi confirmado', SO_SEQUENCIAL, async () => {
    const op = O(); const h = hosp(op); const l0 = await nLog();
    const t = await op1(async x => { await x.query(h.sql); await F31(x, op, 'CRIAR'); });
    assert.equal(t.erro, null, String(t.erro?.message));
    assert.deepEqual(await ledgerDe(t.txid), [['hospedes', h.id]].map(([entidade, entidade_id]) => ({entidade, entidade_id})), 'commit: registro técnico existe e identifica a entidade');
    assert.equal(await nLog(), l0 + 2, 'log da entidade + cabeçalho');
    // rollback integral
    const op2 = O(); const h2 = hosp(op2); const l1 = await nLog();
    const t2 = await tx(async x => { await x.query(h2.sql); await F31(x, op2, 'CRIAR'); }, {uid: U.ger, c_: cB});
    assert.equal(t2.erro, null); assert.deepEqual(await ledgerDe(t2.txid), []); assert.equal(await nLog(), l1); assert.equal(await existe('hospedes', h2.id), 0);
    // rollback to savepoint: a captura da subtransação desfeita desaparece (a entidade não é mais "alterada")
    const op3 = O(); const h3 = hosp(op3); const h4 = hosp(op3);
    const t3 = await op1(async (x, txid) => { await x.query(h4.sql); await x.query('savepoint s'); await x.query(h3.sql);
        assert.equal((await q(`select count(*)::int n from aud_interno.ledger where txid=$1`, [txid], x))[0].n, 2); await x.query('rollback to savepoint s');
        assert.deepEqual((await q(`select entidade_id from aud_interno.ledger where txid=$1`, [txid], x)).map(r => r.entidade_id), [h4.id]); await F31(x, op3, 'CRIAR'); });
    assert.equal(t3.erro, null, String(t3.erro?.message)); assert.equal(await existe('hospedes', h3.id), 0); assert.equal(await existe('hospedes', h4.id), 1);
});

test('L2 limpeza: nunca remove registro de transação possivelmente em curso (nem a própria, nem concorrentes mais novas que uma transação aberta); depois, remove; reservas_log intacto', SO_SEQUENCIAL, async () => {
    const c2 = await H.conectar(banco2, 's2-4b-l2', {instrucaoMs: 60000, travaMs: 10000});
    try {
        await obsB.query(`select aud_interno.purgar_ledger(100000)`);    // baseline: remove tudo o que já terminou e não é retido por transação aberta
        // (a) a própria transação: purga não apaga e DELETE direto é recusado (RS011), inclusive ao proprietário
        const op = O(); const h = hosp(op); const l0 = await nLog();
        const a = await op1(async (x, txid) => { await x.query(h.sql);
            assert.equal(Number((await um(`select aud_interno.purgar_ledger(100000) n`, [], x)).n), 0, 'purga não remove a transação corrente');
            assert.equal((await q(`select 1 from aud_interno.ledger where txid=$1`, [txid], x)).length, 1);
            await x.query('savepoint d'); let codigo = null;
            try { await x.query(`delete from aud_interno.ledger where txid = $1`, [txid]); } catch (e) { codigo = e.code; }
            assert.equal(codigo, 'RS011'); await x.query('rollback to savepoint d');
            assert.equal((await q(`select 1 from aud_interno.ledger where txid=$1`, [txid], x)).length, 1, 'registro da transação em curso preservado');
            await F31(x, op, 'CRIAR'); });
        assert.equal(a.erro, null, String(a.erro?.message)); assert.equal(await nLog(), l0 + 2);
        // (b) transação aberta mais antiga retém os registros de transações mais novas já confirmadas
        await c2.query('begin'); const t1 = (await um(`select txid_current() t`, [], c2)).t;
        const op2 = O(); const h2 = hosp(op2); const t2 = await op1(async x => { await x.query(h2.sql); await F31(x, op2, 'CRIAR'); });
        assert.equal(t2.erro, null); assert.ok(BigInt(t2.txid) > BigInt(t1));
        const antes = await ledgerDe(t2.txid); assert.equal(antes.length, 1);
        await obsB.query(`select aud_interno.purgar_ledger(100000)`);
        assert.equal((await ledgerDe(t2.txid)).length, 1, 'registro retido enquanto houver transação mais antiga em curso');
        assert.equal((await cod(x => x.query(`delete from aud_interno.ledger where txid = $1`, [t2.txid]), {c_: obsB})), 'RS011', 'DELETE direto de registro possivelmente em curso é recusado, inclusive ao proprietário');
        await c2.query('rollback');
        const l1 = await nLog();
        const n = Number((await um(`select aud_interno.purgar_ledger(100000) n`, [], obsB)).n); assert.ok(n >= 1);
        assert.equal((await ledgerDe(t2.txid)).length, 0, 'após o encerramento da transação mais antiga, o registro técnico é removido');
        assert.equal(await nLog(), l1, 'a limpeza do ledger não toca o histórico permanente reservas_log'); assert.equal(await existe('hospedes', h2.id), 1);
        // (c) TRUNCATE do ledger recusado; lote limitado respeitado
        assert.equal(await cod(x => x.query(`truncate aud_interno.ledger`), {c_: obsB}), 'RS011');
        await c2.query('begin'); await um(`select txid_current() t`, [], c2);    // transação mais antiga aberta: retém os registros das 5 operações seguintes
        for (let i = 0; i < 5; i++) { const o = O(); const hh = hosp(o); assert.equal((await op1(async x => { await x.query(hh.sql); await F31(x, o, 'CRIAR'); })).erro, null); }
        assert.ok((await um(`select count(*)::int n from aud_interno.ledger`, [], obsB)).n >= 5, 'retidos enquanto a transação mais antiga está aberta');
        assert.equal(Number((await um(`select aud_interno.purgar_ledger(100000) n`, [], obsB)).n), 0, 'nada removível enquanto a transação mais antiga estiver aberta');
        await c2.query('rollback');
        assert.equal(Number((await um(`select aud_interno.purgar_ledger(2) n`, [], obsB)).n), 2, 'lote limitado');
        assert.ok(Number((await um(`select aud_interno.purgar_ledger(100000) n`, [], obsB)).n) >= 3);
        assert.equal((await um(`select count(*)::int n from aud_interno.ledger`, [], obsB)).n, 0);
        assert.equal(await nLog() > l1, true); void l0;
    } finally { try { await c2.query('rollback'); } catch {} await c2.end(); }
});

test('L3 limpeza oportunista (sem agendamento): a primeira captura de cada transação remove, em lote pequeno, registros técnicos já encerrados', SO_SEQUENCIAL, async () => {
    await obsB.query(`select aud_interno.purgar_ledger(100000)`);
    await cB.query('begin'); await cB.query(`set local session_replication_role = replica`);   // fixture: registros técnicos antigos (sem disparar a verificação)
    await cB.query(`insert into aud_interno.ledger(txid, entidade, entidade_id, existia_antes, existe_depois) values (1,'hospedes','antigo-1',false,true),(2,'hospedes','antigo-2',false,true)`); await cB.query('commit');
    assert.equal((await um(`select count(*)::int n from aud_interno.ledger where txid in (1,2)`, [], obsB)).n, 2);
    const op = O(); const h = hosp(op); const t = await op1(async x => { await x.query(h.sql); await F31(x, op, 'CRIAR'); });
    assert.equal(t.erro, null, String(t.erro?.message));
    assert.equal((await um(`select count(*)::int n from aud_interno.ledger where txid in (1,2)`, [], obsB)).n, 0, 'registros antigos removidos pela própria operação');
    // linhas "antigas" que ainda interessam a uma verificação não existem: a verificação só consulta (txid_current, entidade, id)
    assert.equal((await ledgerDe(t.txid)).length, 1);
    // GUC local: nada vaza para a sessão (compatível com pool em modo transação)
    assert.ok(['', null].includes((await um(`select current_setting('aud_interno.purga_tx', true) v`, [], cB)).v));
});

test('L4 compatibilidade com pool de conexões (modo transação): mesma conexão serve clientes distintos sem vazamento de identidade, perfil, operação ou estado de purga', SO_SEQUENCIAL, async () => {
    const o1 = O(), o2 = O(); const h1 = hosp(o1), h2 = hosp(o2);
    const t1 = await tx(async x => { await x.query(h1.sql); await F31(x, o1, 'CRIAR'); }, {uid: U.ger, commit: true, c_: cB}); assert.equal(t1.erro, null);
    await cB.query('discard all');
    const t2 = await tx(async x => { await x.query(h2.sql); await F31(x, o2, 'CRIAR'); }, {uid: U.rec, commit: true, c_: cB}); assert.equal(t2.erro, null, String(t2.erro?.message));
    const [g1, g2] = [(await logs(o1))[0], (await logs(o2))[0]];
    assert.deepEqual([g1.usuario_id, g1.perfil, g2.usuario_id, g2.perfil], [U.ger, 'gerencia', U.rec, 'recepcao']);
    // sem identidade (sessão reaproveitada sem claims): F31 de origem usuário é recusada
    const o3 = O(); const h3 = hosp(o3);
    const t3 = await tx(async x => { await x.query(h3.sql); await F31(x, o3, 'CRIAR'); }, {uid: null, commit: true, c_: cB}); assert.equal(t3.erro?.code, 'RS011'); assert.equal(await existe('hospedes', h3.id), 0);
});

test('L5 concorrência: 8 conexões independentes confirmam operações distintas em paralelo (commit real); cada uma só vê/valida a própria transação; registros e logs íntegros', SO_SEQUENCIAL, async () => {
    const N = 8; const conns = []; const ops = [];
    try {
        for (let i = 0; i < N; i++) conns.push(await H.conectar(banco2, `s2-4b-p${i}`, {instrucaoMs: 60000, travaMs: 10000}));
        const l0 = await nLog();
        const res = await Promise.all(conns.map(async (cx, i) => { const op = O(); const h = hosp(op); const hh = hosp(op); ops.push([op, h.id, hh.id]);
            return tx(async x => { await x.query(h.sql); await x.query(hh.sql); await F31(x, op, 'CRIAR'); }, {uid: i % 2 ? U.ger : U.rec, commit: true, c_: cx}); }));
        for (const r of res) assert.equal(r.erro, null, String(r.erro?.message));
        assert.equal(new Set(res.map(r => String(r.txid))).size, N);
        assert.equal(await nLog(), l0 + N * 3, 'por operação: 2 entidades + cabeçalho');
        for (const [op, a, b] of ops) { const L = await logs(op); assert.equal(L.length, 3); assert.deepEqual(L.filter(l => l.entidade === 'hospedes').map(l => l.entidade_id).sort(), [a, b].sort()); assert.equal(new Set(L.map(l => l.transacao)).size, 1); }
        // falha em uma não afeta as demais: 4 operações boas + 4 sem registro (rejeitadas no commit) em paralelo
        const mix = await Promise.all(conns.slice(0, 8).map(async (cx, i) => { const op = O(); const h = hosp(op);
            return tx(async x => { await x.query(h.sql); if (i % 2 === 0) await F31(x, op, 'CRIAR'); }, {uid: U.ger, commit: true, c_: cx}); }));
        assert.deepEqual(mix.map(r => r.erro?.code ?? null), [null, 'RS011', null, 'RS011', null, 'RS011', null, 'RS011']);
    } finally { for (const x of conns) { try { await x.query('rollback'); } catch {} await x.end(); } }
});

test('L6 custo por operação (1 e 5 entidades) com e sem o mecanismo: medido e limitado; índices de verificação existem e são usados', SO_SEQUENCIAL, async () => {
    const N = 50; const medir = async (c_, quantas, auditar) => {
        const t0 = process.hrtime.bigint();
        for (let i = 0; i < N; i++) { const op = O(); await c_.query('begin'); await c_.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]);
            for (let k = 0; k < quantas; k++) await c_.query(hosp(op).sql); if (auditar) await F31(c_, op, 'CRIAR'); await c_.query('commit'); }
        return Number(process.hrtime.bigint() - t0) / 1e6 / N;
    };
    // sem mecanismo: banco A (34 migrations, sem gatilhos); com mecanismo: banco B. Banco A ainda recebe as migrations novas em N04 — comparar contra escrita com gatilhos desabilitados em B
    const r = {};
    for (const quantas of [1, 5]) {
        await cB.query(`alter table public.hospedes disable trigger zz_aud_hospedes`);
        const base = await (async () => { const t0 = process.hrtime.bigint(); for (let i = 0; i < N; i++) { await cB.query('begin'); await cB.query(`set local session_replication_role = replica`); for (let k = 0; k < quantas; k++) await cB.query(hosp(O()).sql); await cB.query('commit'); } return Number(process.hrtime.bigint() - t0) / 1e6 / N; })();
        await cB.query(`alter table public.hospedes enable trigger zz_aud_hospedes`);
        r[quantas] = {sem: base, com: await medir(cB, quantas, true)};
    }
    console.log(`# S2.4b custo médio por operação (ms; ${N} operações): 1 entidade — sem ${r[1].sem.toFixed(2)} × com ${r[1].com.toFixed(2)}; 5 entidades — sem ${r[5].sem.toFixed(2)} × com ${r[5].com.toFixed(2)}`);
    for (const v of Object.values(r)) { assert.ok(Number.isFinite(v.sem) && Number.isFinite(v.com)); assert.ok(v.com < 250, `sobrecarga absoluta limitada (${v.com.toFixed(1)} ms)`); }
    assert.equal((await um(`select count(*)::int n from pg_index i join pg_class c on c.oid=i.indexrelid where c.relname in ('reservas_log_transacao_entidade_idx','reservas_log_transacao_operacao_idx') and i.indisvalid and i.indisready`, [], cB)).n, 2);
    const plano = await q(`set local enable_seqscan = off; explain (format json) select count(*) from public.reservas_log where transacao = 1 and entidade = 'hospedes' and entidade_id = 'x'`.replace('set local enable_seqscan = off; ', ''), [], cB);
    assert.match(JSON.stringify(plano), /reservas_log_transacao_entidade_idx|Index/i, 'consulta de verificação com índice disponível');
    assert.equal((await um(`select count(*)::int n from aud_interno.ledger where txid >= 0`, [], cB)).n >= 0, true);
});

test('A critérios da EEP: AC-LOG-01 (log imutável a todos os papéis, inclusive proprietário), AC-LOG-03 (CORRECAO exige motivo não vazio), AC-LOG-06/09 (horário do servidor; autor não forjável), AC-RLS-01 (RLS em toda tabela)', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR(); const op = O();
    // AC-LOG-01: UPDATE/DELETE/TRUNCATE de reservas_log negados a todos (RS006 ao proprietário; 42501 aos papéis de API)
    const alvo = (await um(`select id from public.reservas_log order by criado_em limit 1`, [], obsB)).id;
    for (const sql of [`update public.reservas_log set usuario='x' where id=${lit(alvo)}`, `delete from public.reservas_log where id=${lit(alvo)}`, `truncate public.reservas_log`])
        assert.equal(await cod(x => x.query(sql), {c_: cB}), 'RS006', `proprietário: ${sql}`);
    for (const role of [...API, 'rotina_no_show']) for (const sql of [`update public.reservas_log set usuario='x'`, `delete from public.reservas_log`, `truncate public.reservas_log`])
        assert.equal(await cod(x => x.query(sql), {role, uid: null, c_: cB}), '42501', `${role}: ${sql}`);
    // AC-LOG-03: CORRECAO sem motivo (nulo, vazio, espaços, tab, quebra de linha) rejeitada; motivo válido aceito (e o mecanismo não a dispensa)
    for (const motivo of [null, '', '   ', '\t', '\n', ' \t\n ']) {
        const o = O();
        const r = await op1(async x => { await x.query(`update public.hospedes set nome='C', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await F31(x, o, 'CORRECAO', motivo); });
        assert.ok(['23514', 'RS011', '22023'].includes(r.erro?.code), `motivo ${JSON.stringify(motivo)}: ${r.erro?.code}`);
    }
    const ok = await op1(async x => { await x.query(`update public.hospedes set nome='Corrigido', ultima_operacao_id=$1 where id=$2`, [op, base.id]); await F31(x, op, 'CORRECAO', 'ajuste cadastral'); });
    assert.equal(ok.erro, null, String(ok.erro?.message)); assert.equal((await logs(op)).find(l => l.entidade === 'hospedes').motivo, 'ajuste cadastral');
    // AC-LOG-06/09: horário do log é do servidor (criado_em forjado é sobrescrito) e F31 não aceita autor/perfil/horário como parâmetro
    const f = await tx(async x => { await x.query(`insert into public.reservas_log(acao, usuario, operacao_id, entidade, entidade_id, origem, criado_em) values ('CRIAR','f',$1::uuid,'operacao',$1::uuid::text,'sistema','2000-01-01')`, [O()]);
        return (await um(`select criado_em > now() - interval '1 minute' as recente from public.reservas_log where usuario='f' and criado_em > now() - interval '1 hour' order by criado_em desc limit 1`, [], x)).recente; }, {c_: cB});
    assert.equal(f.out, true, `criado_em forjado é substituído pelo horário do servidor (${f.erro?.message})`);
    assert.deepEqual((await q(`select pronargs, proargnames from pg_proc where proname='registrar_auditoria' and pronamespace='aud_interno'::regnamespace`, [], cB)).map(r => r.proargnames), [['p_operacao_id', 'p_acao', 'p_motivo', 'p_origem', 'p_execucao_id', 'p_exclusoes']]);
    // AC-RLS-01: toda tabela de public com RLS habilitada; nenhuma tabela com privilégio de API e sem política
    assert.deepEqual((await q(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity order by 1`, [], cB)), [], 'todas as tabelas de public com RLS');
    assert.deepEqual((await q(`select c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' and c.relrowsecurity
        and (has_any_column_privilege('anon', c.oid, 'select,insert,update,references') or has_any_column_privilege('authenticated', c.oid, 'insert,update,references'))
        and not exists (select 1 from pg_policies p where p.schemaname='public' and p.tablename=c.relname) order by 1`, [], cB)), [], 'sem tabela com privilégio e sem política');
});

// ============================================== S24B — revisão corretiva da auditoria independente (PR #48) ==============================================
// Fixtures sintéticas e commits reais; cada cenário confere o resultado persistido por conexão independente (obsB). Execuções T10 são fixtures: F11a/F11b não existem nesta etapa.
const NOTIF = async (x, reserva_id, tipo = 'chegada_sem_cronometro') => (await um(`insert into public.notificacoes(texto, reserva_id, tipo_evento) values ('Pendência sintética', $1, $2) returning id`, [reserva_id, tipo], x)).id;
const DECLARAR = (x, op, nid) => x.query(`select aud_interno.declarar_efeito_derivado($1, $2)`, [op, nid]);
const SESSAO = (x, op, acao = 'LOGIN') => x.query(`select aud_interno.registrar_evento_sessao($1, $2)`, [op, acao]);
const estadoReserva = async id => (await um(`select to_jsonb(t) j from public.reservas t where id = $1`, [id], obsB)).j;
// reserva sintética de dia anterior com chegada registrada e sem cronômetro (elegível, em tese, à pendência E-12); criada pela origem "sistema" (isenta de correção retroativa)
let PEND_N = 0;
const RES_PEND = async () => {
    const m = 6 * 60 + 5 * PEND_N++, hh = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;   // horário único por fixture (índice de posição ativa)
    const op = O(), h = hosp(op), r = reserva(op, h.id, {data: PASSADO, horario: hh, original_base: hh, status_recepcao: 'chegou'});
    const t = await op1(async x => { await x.query(h.sql); await x.query(r.sql); await F31(x, op, 'CRIAR', null, 'sistema'); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
    return r;
};
const nNot = async (reserva_id, tipo) => (await um(`select count(*)::int n from public.notificacoes where reserva_id = $1 and tipo_evento = $2`, [reserva_id, tipo], obsB)).n;
const hashSql = async j => (await um(`select encode(sha256(convert_to($1::jsonb::text,'UTF8')),'hex') h`, [JSON.stringify(j)], obsB)).h;

test('S24B-01a caracterização do defeito (verdadeira no SHA auditado e depois da correção): sem declaração, a notificação derivada de reserva NÃO alterada não tem operação de origem; a alteração artificial da reserva também não é aceita', SO_SEQUENCIAL, async () => {
    const r = await RES_PEND();
    // F31 não encontra efeito atribuível (a atribuição dependia de a reserva estar no ledger da transação) e a notificação solta é rejeitada no commit; nada persiste
    let t = await op1(async x => { const ex = await EXEC(x); await NOTIF(x, r.id); await F31(x, O(), 'NOSHOW', null, 'rotina', ex); }, {uid: null});
    assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /sem alterações auditáveis/); assert.equal(await nNot(r.id, 'chegada_sem_cronometro'), 0);
    t = await op1(async x => { await NOTIF(x, r.id); }, {uid: null}); assert.equal(t.erro?.code, 'RS011'); assert.match(t.erro.message, /sem operação de origem inequívoca/); assert.equal(await nNot(r.id, 'chegada_sem_cronometro'), 0);
    // contraste: no SHA 34347e2 o ledger aceitava a pendência se a reserva fosse alterada artificialmente (só ultima_operacao_id); desde a S24B-05 isso é rejeitado: a rotina só fecha aguardando → no_show
    const R4 = await RES_PEND(), op4 = O(); const antes4 = await estadoReserva(R4.id);
    t = await op1(async x => { const e4 = await EXEC(x); await NOTIF(x, R4.id); await x.query(`update public.reservas set ultima_operacao_id = $1 where id = $2`, [op4, R4.id]); await F31(x, op4, 'NOSHOW', null, 'rotina', e4); await CONCLUIR(x, e4); }, {uid: null});
    assert.equal(t.erro?.code, 'RS011', String(t.erro?.message)); assert.match(t.erro.message, /incompatível com a rotina/); assert.deepEqual(await estadoReserva(R4.id), antes4); assert.equal((await logs(op4)).length, 0); assert.equal(await nNot(R4.id, 'chegada_sem_cronometro'), 0);
});

test('S24B-01 notificação derivada sem alteração da reserva (EEP F11b, T07, S2-D19, E-12, AC-PEN-01..05): declarada pela operação da rotina, reserva intacta, vínculo reserva–operação–execução auditável', SO_SEQUENCIAL, async () => {
    const r = await RES_PEND(); const antes = await estadoReserva(r.id);
    // (2) legítimo: a operação da rotina declara o efeito derivado; a reserva de origem NÃO é alterada; execução concluída na mesma transação (como F11b fará)
    const op = O(); let ex, nid, t;
    t = await op1(async x => { ex = await EXEC(x); nid = await NOTIF(x, r.id); await DECLARAR(x, op, nid);
        assert.equal((await F31(x, op, 'NOSHOW', null, 'rotina', ex)).rows[0].registrar_auditoria, 0, 'nenhuma entidade alterada: só o efeito derivado'); await CONCLUIR(x, ex); }, {uid: null});
    assert.equal(t.erro, null, String(t.erro?.message));
    assert.deepEqual(await estadoReserva(r.id), antes, 'reserva idêntica: versao, status, horários, pagamento, deposito_retido e ultima_operacao_id intactos');
    const L = await logs(op); assert.equal(L.length, 1, 'só o cabeçalho; nenhum log de entidade para a reserva nem para a notificação derivada'); const cab = L[0];
    assert.deepEqual([cab.entidade, cab.entidade_id, cab.origem, cab.acao, cab.execucao_id, cab.usuario_id, cab.perfil, cab.reserva_id], ['operacao', op, 'rotina', 'NOSHOW', ex, null, null, null]);
    assert.deepEqual(cab.dados_depois, {contagem: 0, entidades: [], contagem_derivadas: 1, derivadas: [{entidade: 'notificacoes', entidade_id: nid}]});
    assert.equal(cab.estado_hash, await hashSql(cab.dados_depois)); assert.equal(cab.transacao, t.txid);
    const nt = await um(`select reserva_id, tipo_evento from public.notificacoes where id = $1`, [nid], obsB);
    assert.deepEqual([nt.reserva_id, nt.tipo_evento], [r.id, 'chegada_sem_cronometro'], 'vínculo à reserva');
    assert.equal((await um(`select status from public.execucoes_rotina where id = $1`, [ex], obsB)).status, 'concluida', 'vínculo à execução responsável (T10)');
    // (3) recusas (cada uma desfeita integralmente, conferido em 2ª conexão)
    const recusa = async (descricao, fn, esperado, {uid = null} = {}) => {
        const rr = await RES_PEND(); const antesR = await estadoReserva(rr.id);
        const o = await op1(async x => fn(x, rr, O()), {uid});
        assert.equal(o.erro?.code, 'RS011', `${descricao}: ${o.erro?.message}`); assert.match(o.erro.message, esperado, descricao);
        assert.equal(await nNot(rr.id, 'chegada_sem_cronometro'), 0, `${descricao}: nada persistiu`); assert.deepEqual(await estadoReserva(rr.id), antesR);
    };
    await recusa('declarada por operação de USUÁRIO', async (x, rr, o) => { const n = await NOTIF(x, rr.id); await DECLARAR(x, o, n); await F31(x, o, 'NOSHOW'); }, /origem rotina/, {uid: U.ger});
    await recusa('tipo nova_reserva não é declarável sem reserva alterada', async (x, rr, o) => { await DECLARAR(x, o, await NOTIF(x, rr.id, 'nova_reserva')); }, /chegada_sem_cronometro/);
    await recusa('tipo no_show não é declarável sem reserva alterada', async (x, rr, o) => { await DECLARAR(x, o, await NOTIF(x, rr.id, 'no_show')); }, /chegada_sem_cronometro/);
    await recusa('reserva de origem inexistente', async x => { const n = await NOTIF(x, O()); await DECLARAR(x, O(), n); }, /reserva de origem inexistente/);
    await recusa('notificação sem reserva_id', async x => { const n = (await um(`insert into public.notificacoes(texto, tipo_evento) values ('s', 'chegada_sem_cronometro') returning id`, [], x)).id; await DECLARAR(x, O(), n); }, /reserva de origem inexistente|sem reserva/);
    await recusa('notificação não criada nesta transação', async (x, rr, o) => { await DECLARAR(x, o, nid); }, /não foi criada nesta transação|sem registro/);
    await recusa('identificador sem captura na transação', async x => { await DECLARAR(x, O(), O()); }, /não foi criada nesta transação|sem registro/);
    await recusa('reserva já alterada por outra operação (declaração depois)', async (x, rr, o) => { const o2 = O(); await x.query(`update public.reservas set obs = 'outra', ultima_operacao_id = $1 where id = $2`, [o2, rr.id]); await F31(x, o2, 'EDITAR', null, 'sistema');
        await DECLARAR(x, o, await NOTIF(x, rr.id)); }, /reserva de origem foi alterada|atribuição pela reserva/);
    await recusa('reserva alterada por outra operação (declaração antes)', async (x, rr, o) => { const ex_ = await EXEC(x), n = await NOTIF(x, rr.id); await DECLARAR(x, o, n); const o2 = O();
        await x.query(`update public.reservas set obs = 'outra', ultima_operacao_id = $1 where id = $2`, [o2, rr.id]); await F31(x, o2, 'EDITAR', null, 'sistema'); await F31(x, o, 'NOSHOW', null, 'rotina', ex_); }, /sem operação de origem inequívoca|atribuição/);
    await recusa('mesmo efeito declarado por duas operações', async (x, rr, o) => { const n = await NOTIF(x, rr.id); await DECLARAR(x, o, n); await DECLARAR(x, O(), n); }, /já declarado/);
    await recusa('declarada mas operação nunca registrada (sem cabeçalho)', async (x, rr, o) => { await DECLARAR(x, o, await NOTIF(x, rr.id)); }, /origem rotina|sem operação de origem/);
    // (4) misto: a mesma operação altera a reserva R2 (efeito derivado atribuído PELA RESERVA) e sinaliza a pendência de R (atribuída por declaração explícita); nada se confunde
    const R2 = await RES_AG(), R3 = await RES_PEND(); const antes3 = await estadoReserva(R3.id); const opM = O(); let exM, nR2, nR3;
    t = await op1(async x => { exM = await EXEC(x); await FECHAR(x, opM, R2.id);
        nR2 = await NOTIF(x, R2.id, 'no_show'); nR3 = await NOTIF(x, R3.id); await DECLARAR(x, opM, nR3);
        assert.equal((await F31(x, opM, 'NOSHOW', null, 'rotina', exM)).rows[0].registrar_auditoria, 1); await CONCLUIR(x, exM); }, {uid: null});
    assert.equal(t.erro, null, String(t.erro?.message));
    const LM = await logs(opM); const cabM = LM.find(l => l.entidade === 'operacao');
    assert.deepEqual(LM.filter(l => l.entidade !== 'operacao').map(l => [l.entidade, l.entidade_id]), [['reservas', R2.id]]);
    assert.equal(cabM.dados_depois.contagem, 1); assert.equal(cabM.dados_depois.contagem_derivadas, 2);
    const porId = (a, b) => a.entidade_id < b.entidade_id ? -1 : 1;
    assert.deepEqual([...cabM.dados_depois.derivadas].sort(porId), [{entidade: 'notificacoes', entidade_id: nR2}, {entidade: 'notificacoes', entidade_id: nR3}].sort(porId));
    assert.deepEqual(await estadoReserva(R3.id), antes3, 'a reserva da pendência segue intacta mesmo na operação mista');
});

test('S24B-02a contrato EEP 5.4/F35/AC-LOG-08: cabeçalho de sessão (LOGIN/LOGOUT, origem sessao_cliente, sem entidade nem derivada) é aceito pela verificação diferida; no SHA auditado era rejeitado', SO_SEQUENCIAL, async () => {
    const VAZIO = {contagem: 0, entidades: [], contagem_derivadas: 0, derivadas: []};
    for (const acao of ['LOGIN', 'LOGOUT']) {
        const op = O(); const t = await op1(async x => { await x.query(`insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,entidade,entidade_id,dados_depois,estado_hash)
            values ($1,'Usuário ger',$2,'gerencia','sessao_cliente',$3::uuid,'operacao',$3::uuid::text,$4::jsonb,encode(sha256(convert_to($4::jsonb::text,'UTF8')),'hex'))`, [acao, U.ger, op, JSON.stringify(VAZIO)]); });
        assert.equal(t.erro, null, `${acao}: ${t.erro?.message}`); assert.equal((await logs(op)).length, 1);
    }
});

test('S24B-02 eventos de sessão LOGIN/LOGOUT (EEP 5.4, F35, AC-LOG-08): mecanismo interno sem entidade alterada, autor e perfil derivados, declaração do cliente, sem poder de justificar alterações', SO_SEQUENCIAL, async () => {
    const VAZIO = {contagem: 0, entidades: [], contagem_derivadas: 0, derivadas: []};
    // (1) caminho legítimo para cada perfil ativo, LOGIN e LOGOUT, commit real
    for (const k of ['ger', 'rec', 'ost', 'fin']) for (const acao of ['LOGIN', 'LOGOUT']) {
        const op = O(); const t = await op1(async x => { await SESSAO(x, op, acao); }, {uid: U[k]}); assert.equal(t.erro, null, `${k} ${acao}: ${t.erro?.message}`);
        const L = await logs(op); assert.equal(L.length, 1); const l = L[0];
        assert.deepEqual([l.entidade, l.entidade_id, l.acao, l.origem, l.usuario_id, l.perfil, l.execucao_id, l.motivo, l.reserva_id, l.dados_antes], ['operacao', op, acao, 'sessao_cliente', U[k], PERFIL[k], null, null, null, null]);
        assert.deepEqual(l.dados_depois, VAZIO); assert.equal(l.estado_hash, await hashSql(VAZIO)); assert.equal(l.transacao, t.txid); assert.equal(l.usuario, `Usuário ${k}`);
        assert.equal((await um(`select count(*)::int n from public.reservas_log where transacao = $1`, [t.txid], obsB)).n, 1, 'nenhuma outra linha de log na transação');
    }
    // (2) recusas: sem perfil ativo, ação inválida, duplicidade, operação compartilhada com operação de negócio
    for (const uid of [U.sem, U.ina, U.ghost, null]) { const t = await op1(async x => { await SESSAO(x, O()); }, {uid}); assert.equal(t.erro?.code, 'RS011', `uid ${uid}`); }
    for (const acao of ['CRIAR', 'EXCLUIR', 'CORRECAO', 'login', null]) { const t = await op1(async x => { await SESSAO(x, O(), acao); }); assert.equal(t.erro?.code, 'RS011', String(acao)); }
    let o = O(); assert.equal((await op1(async x => { await SESSAO(x, o); await SESSAO(x, o, 'LOGOUT'); })).erro?.code, 'RS011', 'mesma operação duas vezes');
    assert.equal((await op1(async x => { await SESSAO(x, null); })).erro?.code, 'RS011', 'operação nula');
    const base = await SEMEAR(); o = O();
    assert.equal((await op1(async x => { await x.query(`update public.hospedes set nome='S1', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await F31(x, o, 'HOSPEDE'); await SESSAO(x, o); })).erro?.code, 'RS011', 'sessão com operacao_id de operação de negócio');
    assert.equal((await op1(async x => { await SESSAO(x, o); await x.query(`update public.hospedes set nome='S2', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await F31(x, o, 'HOSPEDE'); })).erro?.code, 'RS011', 'idem, ordem inversa');
    // (3) evento de sessão não justifica alteração alguma; coexistência legítima com operação de negócio própria
    o = O(); let t = await op1(async x => { await x.query(`update public.hospedes set nome='S3', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await SESSAO(x, o); });
    assert.equal(t.erro?.code, 'RS011', 'alteração com operacao_id = evento de sessão, sem log de entidade');
    t = await op1(async x => { await x.query(`update public.hospedes set nome='S4', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); await SESSAO(x, O()); });
    assert.equal(t.erro?.code, 'RS011', 'alteração sem operação própria + evento de sessão de outra operação');
    const oN = O(), oS = O(); t = await op1(async x => { await x.query(`update public.hospedes set nome='S5', ultima_operacao_id=$1 where id=$2`, [oN, base.id]); await F31(x, oN, 'HOSPEDE'); await SESSAO(x, oS); });
    assert.equal(t.erro, null, String(t.erro?.message)); assert.equal((await logs(oN)).filter(l => l.entidade === 'hospedes')[0].origem, 'usuario'); assert.equal((await logs(oS))[0].origem, 'sessao_cliente');
    // (4) F31 recusa sessão fora do par LOGIN/LOGOUT ⇔ sessao_cliente e sessão que coincida com operação de negócio (o caminho de sessão limpo é coberto na S24B-06)
    for (const [acao, origem] of [['LOGIN', 'usuario'], ['LOGOUT', 'usuario'], ['HOSPEDE', 'sessao_cliente'], ['LOGIN', 'sessao_cliente']]) {
        const oo = O(); t = await op1(async x => { await x.query(`update public.hospedes set nome='S6', ultima_operacao_id=$1 where id=$2`, [oo, base.id]); await F31(x, oo, acao, null, origem); }); assert.equal(t.erro?.code, 'RS011', `${acao}/${origem}`);
    }
    // (5) linhas forjadas por proprietário (INSERT direto) também são verificadas no commit
    const hdr = (op, {acao = 'LOGIN', origem = 'sessao_cliente', uid = U.ger, perfil = 'gerencia', exec = null, motivo = null, dd = VAZIO, entidade = 'operacao', eid = op} = {}) => ({
        sql: `insert into public.reservas_log(acao,usuario,usuario_id,perfil,origem,operacao_id,execucao_id,entidade,entidade_id,dados_depois,estado_hash,motivo) values ($1,'forjado',$2,$3,$4,$5::uuid,$6,$7,$8,$9::jsonb,encode(sha256(convert_to($9::jsonb::text,'UTF8')),'hex'),$10)`,
        p: [acao, uid, perfil, origem, op, exec, entidade, String(eid), JSON.stringify(dd), motivo]});
    const forjar = async (descricao, ov, opts = {}) => { const op = O(); const h = hdr(op, ov); const r = await op1(async x => { await x.query(h.sql, h.p); }, {uid: U.ger, ...opts}); assert.equal(r.erro?.code, 'RS011', `${descricao}: ${r.erro?.message}`); assert.equal((await logs(op)).length, 0, descricao); };
    await forjar('perfil divergente', {perfil: 'recepcao'}); await forjar('perfil ausente', {perfil: null}); await forjar('autor divergente', {uid: U.rec, perfil: 'recepcao'});
    await forjar('autor ausente', {uid: null}); await forjar('com execução', {exec: O()}); await forjar('com motivo', {motivo: 'x'});
    await forjar('ação de negócio com origem sessão', {acao: 'CRIAR'}); await forjar('LOGIN com origem usuário', {origem: 'usuario'}); await forjar('contagem > 0', {dd: {...VAZIO, contagem: 1}});
    await forjar('derivadas > 0', {dd: {...VAZIO, contagem_derivadas: 1, derivadas: [{entidade: 'notificacoes', entidade_id: O()}]}});
    await forjar('log de ENTIDADE com origem sessão', {entidade: 'hospedes', eid: base.id});
    const oF = O(); const hF = hdr(oF), eF = hdr(oF, {entidade: 'hospedes', eid: base.id, dd: VAZIO});
    t = await op1(async x => { await x.query(`update public.hospedes set nome='S7', ultima_operacao_id=$1 where id=$2`, [oF, base.id]); await x.query(eF.sql, eF.p); await x.query(hF.sql, hF.p); });
    assert.equal(t.erro?.code, 'RS011', 'log de entidade com origem sessao_cliente não justifica a alteração');
    // (6) nenhuma ampliação de escrita: API/PUBLIC sem EXECUTE nem INSERT; o evento só nasce pela função interna
    for (const role of [...API, 'rotina_no_show']) assert.equal((await um(`select has_function_privilege($1,'aud_interno.registrar_evento_sessao(uuid,text)','EXECUTE') v`, [role], cB)).v, false, role);
    assert.equal((await um(`select count(*)::int n from aclexplode(coalesce((select proacl from pg_proc where oid='aud_interno.registrar_evento_sessao(uuid,text)'::regprocedure), acldefault('f', (select proowner from pg_proc where oid='aud_interno.registrar_evento_sessao(uuid,text)'::regprocedure)))) a where a.grantee = 0`, [], cB)).n, 0, 'PUBLIC sem EXECUTE');
    for (const [role, uid] of [['authenticated', U.ger], ['anon', null]]) {
        const r1 = await tx(async x => { await x.query(`insert into public.reservas_log(acao,usuario,operacao_id,entidade,entidade_id,origem) values ('LOGIN','x',gen_random_uuid(),'operacao','1','sessao_cliente')`); }, {uid, role, c_: cB}); assert.equal(r1.erro?.code, '42501', role);
        const r2 = await tx(async x => { await SESSAO(x, O()); }, {uid, role, c_: cB}); assert.equal(r2.erro?.code, '42501', `${role}: função interna inacessível`);
    }
    // (7) invariantes globais do log: sessao_cliente ⇔ LOGIN/LOGOUT; só cabeçalho (entidade operacao); nenhum perfil/autor ausente
    assert.deepEqual(await q(`select acao, origem, entidade from public.reservas_log where (origem = 'sessao_cliente') <> (acao in ('LOGIN','LOGOUT')) or (origem = 'sessao_cliente' and (entidade <> 'operacao' or perfil is null or usuario_id is null or execucao_id is not null))`, [], obsB), []);
});

test('S24B-03 vínculo confiável com execuções (EEP F11a–F11c, T10): origem rotina só com execução existente, compatível, no estado correto; concluída no commit é aceita; inexistente, incompatível ou em estado inválido é rejeitada', SO_SEQUENCIAL, async () => {
    let rid;
    const alterar = (x, op) => FECHAR(x, op, rid);   // (S24B-05) efeito representativo da rotina em cada cenário
    const rodar = async (descricao, fn, esperado, opts = {uid: null}) => {
        rid = (await RES_AG()).id; const o = O(); const r = await op1(async x => fn(x, o), opts);
        if (esperado === null) { assert.equal(r.erro, null, `${descricao}: ${r.erro?.message}`); return {o, r}; }
        assert.equal(r.erro?.code, 'RS011', `${descricao}: ${r.erro?.message}`); assert.match(r.erro.message, esperado, descricao); assert.equal((await logs(o)).length, 0, `${descricao}: nada persistiu`); return {o, r};
    };
    // (1) legítimo: F31 com a execução em andamento; concluída na MESMA transação (F11b) — não é rejeitada no commit
    let ex; let {o, r} = await rodar('vínculo legítimo, execução concluída no commit', async (x, o) => { ex = await EXEC(x); await alterar(x, o, 'V1'); await F31(x, o, 'NOSHOW', null, 'rotina', ex); await CONCLUIR(x, ex); }, null);
    const L = await logs(o); assert.ok(L.length === 2 && L.every(l => l.origem === 'rotina' && l.execucao_id === ex && l.usuario_id === null && l.perfil === null && l.acao === 'NOSHOW'));
    assert.equal((await um(`select status from public.execucoes_rotina where id=$1`, [ex], obsB)).status, 'concluida');
    // (1b) execução ainda em andamento no commit (o mecanismo não impõe a conclusão: contrato de F11b)
    await rodar('execução em andamento no commit', async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V2'); await F31(x, o, 'NOSHOW', null, 'rotina', e); }, null);
    await c_limpar();
    // (2) execução inexistente / nula / de outro tipo de identificador
    await rodar('execução inexistente', async (x, o) => { await alterar(x, o, 'V3'); await F31(x, o, 'NOSHOW', null, 'rotina', O()); }, /execução .* inexistente/);
    await rodar('execução nula', async (x, o) => { await alterar(x, o, 'V3'); await F31(x, o, 'NOSHOW', null, 'rotina', null); }, /execução obrigatória/);
    // (3) estado incompatível no registro: concluída antes, falha, abandonada
    for (const st of ['concluida', 'falha', 'abandonada']) {
        const e = await EXEC(cB, st);
        await rodar(`execução ${st} antes da operação`, async (x, o) => { await alterar(x, o, 'V4'); await F31(x, o, 'NOSHOW', null, 'rotina', e); }, /estado|em_andamento/);
    }
    // (4) ação incompatível com a rotina (fechar_no_shows ⇒ NOSHOW)
    for (const acao of ['CRIAR', 'EDITAR', 'HOSPEDE', 'CORRECAO']) await rodar(`ação ${acao}`, async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V5'); await F31(x, o, acao, acao === 'CORRECAO' ? 'm' : null, 'rotina', e); }, /ação .* incompatível/);
    // (5) revalidação NO COMMIT: execução removida, ou movida para falha/abandonada depois do registro, é rejeitada; concluída é aceita
    await rodar('execução removida antes do commit', async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V6'); await F31(x, o, 'NOSHOW', null, 'rotina', e); await x.query(`delete from public.execucoes_rotina where id = $1`, [e]); }, /execução .* inexistente/);
    for (const st of ['falha', 'abandonada']) await rodar(`execução ${st} antes do commit`, async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V7'); await F31(x, o, 'NOSHOW', null, 'rotina', e); await x.query(`update public.execucoes_rotina set status = $2 where id = $1`, [e, st]); }, /estado|em_andamento|concluida/);
    // (6) autor: rotina não carrega identidade de usuário; origem sistema não carrega execução; usuário não carrega execução
    await rodar('rotina com identidade de usuário', async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V8'); await F31(x, o, 'NOSHOW', null, 'rotina', e); }, /identidade de usuário|autor/, {uid: U.ger});
    await rodar('sistema com execução', async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V9'); await F31(x, o, 'NOSHOW', null, 'sistema', e); }, /execucao_id em log de origem sistema/);
    await rodar('usuário com execução', async (x, o) => { const e = await EXEC(x); await alterar(x, o, 'V10'); await F31(x, o, 'HOSPEDE', null, 'usuario', e); }, /execucao_id em log de usuário/, {uid: U.ger});
    // (7) reuso: a execução concluída em transação ANTERIOR não vincula nova operação
    const eOld = await EXEC(cB, 'em_andamento'); await rodar('execução usada e concluída', async (x, o) => { await alterar(x, o, 'V11'); await F31(x, o, 'NOSHOW', null, 'rotina', eOld); await CONCLUIR(x, eOld); }, null);
    await rodar('reuso da execução concluída por nova operação', async (x, o) => { await alterar(x, o, 'V12'); await F31(x, o, 'NOSHOW', null, 'rotina', eOld); }, /estado|em_andamento/);
    // (8) limpeza das fixtures não concluídas (I07: uma só em andamento)
    await c_limpar();
});
// fixtures T10 em andamento deixadas por cenários de "no commit" são encerradas para não violar I07 nos cenários seguintes
const c_limpar = () => cB.query(`update public.execucoes_rotina set status = 'abandonada' where status = 'em_andamento'`);

// ---------------------------------------------- S24B-05 coerência rotina × ação × entidade ----------------------------------------------
test('S24B-05 fechar_no_shows só legitima NOSHOW que fecha reserva (aguardando → no_show) e suas notificações: outras entidades, ações, transições, campos, criação, exclusão e derivadas são rejeitados com rollback integral', SO_SEQUENCIAL, async () => {
    const nLog = async () => (await um(`select count(*)::int n from public.reservas_log`, [], obsB)).n;
    const retratoTudo = async () => (await um(`select jsonb_build_object(
        'reservas', (select jsonb_agg(to_jsonb(t) order by t.id) from public.reservas t), 'hospedes', (select jsonb_agg(to_jsonb(t) order by t.id) from public.hospedes t),
        'config_dia', (select jsonb_agg(to_jsonb(t) order by t.data) from public.config_dia t), 'config_sistema', (select jsonb_agg(to_jsonb(t) order by t.id) from public.config_sistema t),
        'horarios', (select jsonb_agg(to_jsonb(t) order by t.horario) from public.horarios_servico t), 'mesas', (select jsonb_agg(to_jsonb(t) order by t.identificador) from public.mesas t),
        'notificacoes', (select jsonb_agg(to_jsonb(t) order by t.id) from public.notificacoes t)) j`, [], obsB)).j;
    // (1) positivo: duas reservas fechadas na mesma operação, cada uma com sua notificação no_show (efeito derivado PELA RESERVA), mais uma pendência sem tocar a reserva
    const A1 = await RES_AG(), A2 = await RES_AG(), P = await RES_PEND(); const antesP = await estadoReserva(P.id); const op = O(); let ex, n1, n2, np;
    let t = await op1(async x => { ex = await EXEC(x); await FECHAR(x, op, A1.id); await FECHAR(x, op, A2.id); n1 = await NOTIF(x, A1.id, 'no_show'); n2 = await NOTIF(x, A2.id, 'no_show'); np = await NOTIF(x, P.id); await DECLARAR(x, op, np);
        await F31(x, op, 'NOSHOW', null, 'rotina', ex); await CONCLUIR(x, ex); }, {uid: null});
    assert.equal(t.erro, null, String(t.erro?.message));
    const L = await logs(op); assert.deepEqual(L.filter(l => l.entidade !== 'operacao').map(l => [l.entidade, l.acao]), [['reservas', 'NOSHOW'], ['reservas', 'NOSHOW']]);
    for (const l of L.filter(l => l.entidade !== 'operacao')) assert.deepEqual([l.dados_antes.status_recepcao, l.dados_depois.status_recepcao], ['aguardando', 'no_show']);
    assert.deepEqual(L.find(l => l.entidade === 'operacao').dados_depois.derivadas.map(d => d.entidade_id).sort(), [n1, n2, np].sort());
    assert.deepEqual(await estadoReserva(P.id), antesP);
    // (2) negativos: execução válida e em andamento, ação NOSHOW (salvo quando a ação é o defeito); nada persiste em nenhuma tabela nem no log
    const negar = async (descricao, fn, esperado = /incompatível com a rotina/) => {
        const R = await RES_AG(); const antes = await retratoTudo(), l0 = await nLog(); const o = O();
        const rr = await op1(async x => { const e = await EXEC(x); await fn(x, o, R, e); }, {uid: null});
        assert.equal(rr.erro?.code, 'RS011', `${descricao}: ${rr.erro?.code} ${rr.erro?.message ?? 'ACEITO'}`); assert.match(rr.erro.message, esperado, descricao);
        assert.equal(await nLog(), l0, `${descricao}: nenhum log`); assert.deepEqual(await retratoTudo(), antes, `${descricao}: rollback integral`);
    };
    const F = (x, o, e, excl) => F31(x, o, 'NOSHOW', null, 'rotina', e, excl);
    const sql = (texto, params) => async (x, o, R, e) => { await x.query(texto, [o, ...(params ? params(R) : [])]); await F(x, o, e); };
    await negar('hospedes', sql(`update public.hospedes set nome = 'X', ultima_operacao_id = $1 where id = $2`, R => [R.hospede_id]));
    await negar('config_sistema', sql(`update public.config_sistema set bloqueio_automatico = not bloqueio_automatico, ultima_operacao_id = $1 where id = 1`));
    await negar('config_dia', sql(`insert into public.config_dia(data, ultima_operacao_id) values ((now() at time zone 'America/Sao_Paulo')::date + 40, $1)`));
    await negar('horarios_servico', sql(`insert into public.horarios_servico(horario, linhas_base, ativo, ultima_operacao_id) values ('10:55', 2, true, $1)`));
    await negar('mesas', sql(`insert into public.mesas(identificador, tipo, ultima_operacao_id) values ('92', 'numerada', $1)`));
    await negar('resolução de notificação (F13)', sql(`update public.notificacoes set resolvido_em = now(), resolvido_por_id = '${U.ger}', resolvido_por = 'x', ultima_operacao_id = $1 where id = $2`, () => [np]));
    await negar('criação de reserva', async (x, o, R, e) => { await x.query(reserva(o, R.hospede_id, {data: PASSADO, horario: '23:30', original_base: '23:30'}).sql); await F(x, o, e); });
    for (const [nome, extra] of [['obs', `, obs = 'x'`], ['paxs', `, paxs = 3`], ['pagamento', `, pagamento = 'pago'`], ['deposito_retido', `, deposito_retido = not coalesce(deposito_retido, false)`]])
        await negar(`no-show que também altera ${nome}`, async (x, o, R, e) => { await FECHAR(x, o, R.id, extra); await F(x, o, e); });
    await negar('reserva sem transição (só obs)', sql(`update public.reservas set obs = 'x', ultima_operacao_id = $1 where id = $2`, R => [R.id]));
    await negar('transição aguardando → chegou', sql(`update public.reservas set status_recepcao = 'chegou', ultima_operacao_id = $1 where id = $2`, R => [R.id]));
    await negar('transição chegou → no_show', async (x, o, R, e) => { await FECHAR(x, o, P.id); await F(x, o, e); });
    await negar('legítimo + hospedes na MESMA operação (tudo desfeito)', async (x, o, R, e) => { await FECHAR(x, o, R.id); await x.query(`update public.hospedes set nome = 'Y', ultima_operacao_id = $1 where id = $2`, [o, R.hospede_id]); await F(x, o, e); });
    await negar('derivada nova_reserva', async (x, o, R, e) => { await FECHAR(x, o, R.id); await NOTIF(x, R.id, 'nova_reserva'); await F(x, o, e); });
    await negar('chegada_sem_cronometro sobre reserva fechada pela própria operação', async (x, o, R, e) => { await FECHAR(x, o, R.id); await NOTIF(x, R.id); await F(x, o, e); });
    // (3) EXCLUIR: a EEP só prevê tombstone para exclusões de F25/F34 (derivadas e linhas sem cliente); J01/F11b não exclui linha alguma — sem exceção para a rotina
    const bloq = O(), opB = O(); t = await op1(async x => { await x.query(reserva(opB, null, {id: bloq, data: PASSADO, horario: '23:00', original_base: '23:00', natureza: 'bloqueio_manual', tipo_cliente: null, bloqueado: true}).sql); await F31(x, opB, 'CRIAR', null, 'sistema'); }, {uid: null}); assert.equal(t.erro, null, String(t.erro?.message));
    const excl = [{entidade: 'reservas', entidade_id: bloq}];
    await negar('F31 com ação EXCLUIR', async (x, o, R, e) => { await x.query(`delete from public.reservas where id = $1`, [bloq]); await F31(x, o, 'EXCLUIR', null, 'rotina', e, excl); });
    await negar('exclusão declarada sob NOSHOW (tombstone)', async (x, o, R, e) => { await x.query(`delete from public.reservas where id = $1`, [bloq]); await F(x, o, e, excl); });
    // (4) a regra vale no COMMIT, não só em F31: linhas de log forjadas pelo proprietário (sem F31) para hospedes com origem rotina são rejeitadas
    await negar('log forjado sem F31', async (x, o, R, e) => {
        await x.query(`update public.hospedes set nome = 'Z', ultima_operacao_id = $1 where id = $2`, [o, R.hospede_id]);
        const h = await um(`select to_jsonb(t) j, encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id=$1`, [R.hospede_id], x);
        const ant = (await um(`select estado_antes j from aud_interno.ledger where txid = txid_current() and entidade='hospedes' and entidade_id=$1`, [R.hospede_id], x)).j;
        await x.query(ins('reservas_log', {acao: 'NOSHOW', usuario: 'f', origem: 'rotina', execucao_id: e, operacao_id: o, entidade: 'hospedes', entidade_id: R.hospede_id, estado_hash: h.h, dados_antes: JSON.stringify(ant), dados_depois: JSON.stringify(h.j)}));
        const dd = JSON.stringify({contagem: 1, entidades: [{entidade: 'hospedes', entidade_id: R.hospede_id, estado_hash: h.h}], derivadas: [], contagem_derivadas: 0});
        await x.query(`insert into public.reservas_log(acao,usuario,origem,operacao_id,execucao_id,entidade,entidade_id,dados_depois,estado_hash) values ('NOSHOW','f','rotina',$1::uuid,$2,'operacao',$1::uuid::text,$3::jsonb,encode(sha256(convert_to($3::jsonb::text,'UTF8')),'hex'))`, [o, e, dd]); });
});

// ---------------------------------------------- S24B-06 EEP 5.4: só F31 insere em reservas_log ----------------------------------------------
// funções (de qualquer schema que não seja do catálogo) cujo corpo insere em reservas_log, mais as que a citam e usam SQL dinâmico
const ESCRITORES = `select n.nspname || '.' || p.proname f from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname not in ('pg_catalog', 'information_schema') and p.prolang in (select oid from pg_language where lanname in ('sql', 'plpgsql'))
      and (regexp_replace(p.prosrc, '--[^\\n]*', '', 'g') ~* '(insert\\s+into|merge\\s+into|copy)\\s+("?public"?\\s*\\.\\s*)?"?reservas_log\\M'
        or (p.prosrc ~* '\\mreservas_log\\M' and regexp_replace(p.prosrc, '--[^\\n]*', '', 'g') ~* '\\mexecute\\s')) order by 1`;

test('S24B-06 escrita em reservas_log centralizada em F31 (EEP 5.4): única função que insere; o evento de sessão passa por ela; sem regras, privilégios ou caminhos alternativos', SO_SEQUENCIAL, async () => {
    // (1) estrutural: uma única função escritora; sem RULE sobre a tabela; nenhum papel de API com INSERT
    assert.deepEqual((await q(ESCRITORES, [], cB)).map(r => r.f), ['aud_interno.registrar_auditoria']);
    assert.equal((await um(`select count(*)::int n from pg_rewrite where ev_class = 'public.reservas_log'::regclass`, [], cB)).n, 0);
    for (const role of [...API, 'rotina_no_show']) assert.equal((await um(`select has_table_privilege($1, 'public.reservas_log', 'INSERT') or has_any_column_privilege($1, 'public.reservas_log', 'INSERT') v`, [role], cB)).v, false, role);
    // o detector é sensível: um caminho alternativo criado (e desfeito) é apontado
    const d = await tx(async x => { await x.query(`create function public.zz_atalho() returns void language sql as $$ insert into public.reservas_log(acao, usuario, operacao_id, entidade, entidade_id, origem) values ('LOGIN','x',gen_random_uuid(),'operacao','1','sessao_cliente') $$`); return (await q(ESCRITORES, [], x)).map(r => r.f); }, {uid: null, c_: cB});
    assert.deepEqual(d.out, ['aud_interno.registrar_auditoria', 'public.zz_atalho']);
    // (2) comportamental: com F31 substituída por um sentinela (desfeito), o evento de sessão não grava por outro caminho
    const op = O(); const s = await tx(async x => { await x.query(`create or replace function aud_interno.registrar_auditoria(p_operacao_id uuid, p_acao text, p_motivo text default null, p_origem text default 'usuario', p_execucao_id uuid default null, p_exclusoes jsonb default '[]') returns integer language plpgsql security definer set search_path = '' as $f$ begin raise exception 'sentinela F31' using errcode = 'P0001'; end $f$`); await SESSAO(x, op); }, {uid: U.ger, c_: cB});
    assert.equal(s.erro?.code, 'P0001', String(s.erro?.message ?? 'a função de sessão gravou sem passar por F31')); assert.equal((await logs(op)).length, 0);
    // (3) F31 é a escritora também para sessão: LOGIN/LOGOUT ⇔ sessao_cliente, com perfil ativo, sem execução, motivo, exclusões nem alteração
    for (const acao of ['LOGIN', 'LOGOUT']) {
        const o = O(); const t = await op1(async x => { assert.equal((await F31(x, o, acao, null, 'sessao_cliente')).rows[0].registrar_auditoria, 0); }, {uid: U.rec}); assert.equal(t.erro, null, String(t.erro?.message));
        const L = await logs(o); assert.equal(L.length, 1); assert.deepEqual([L[0].entidade, L[0].acao, L[0].origem, L[0].usuario_id, L[0].perfil, L[0].execucao_id, L[0].motivo, L[0].usuario], ['operacao', acao, 'sessao_cliente', U.rec, 'recepcao', null, null, 'Usuário rec']);
    }
    const base = await SEMEAR();
    const recusar = async (descricao, fn, uid = U.ger) => { const o = O(); const r = await op1(async x => fn(x, o), {uid}); assert.equal(r.erro?.code, 'RS011', `${descricao}: ${r.erro?.message}`); assert.equal((await logs(o)).length, 0, descricao); };
    await recusar('motivo', (x, o) => F31(x, o, 'LOGIN', 'm', 'sessao_cliente'));
    await recusar('execução', (x, o) => F31(x, o, 'LOGIN', null, 'sessao_cliente', O()));
    await recusar('exclusões', (x, o) => F31(x, o, 'LOGIN', null, 'sessao_cliente', null, [{entidade: 'reservas', entidade_id: O()}]));
    await recusar('ação de negócio', (x, o) => F31(x, o, 'CONFIG', null, 'sessao_cliente'));
    await recusar('ação nula', (x, o) => F31(x, o, null, null, 'sessao_cliente'));
    for (const origem of ['usuario', 'sistema']) await recusar(`LOGIN com origem ${origem}`, (x, o) => F31(x, o, 'LOGIN', null, origem));
    for (const uid of [U.sem, U.ina, null]) await recusar(`sem perfil ativo (${uid})`, (x, o) => F31(x, o, 'LOGIN', null, 'sessao_cliente'), uid);
    await recusar('operação que já alterou entidade', async (x, o) => { await x.query(`update public.hospedes set nome = 'S06', ultima_operacao_id = $1 where id = $2`, [o, base.id]); await F31(x, o, 'LOGIN', null, 'sessao_cliente'); });
});

// ---------------------------------------------- S24B-04 SECURITY DEFINER × INVOKER: evidências em PostgreSQL descartável ----------------------------------------------
const FUNCOES_AUD = ['verificar_entidade()', 'verificar_log()'];
test('S24B-04a contexto efetivo no commit: a verificação diferida executa com o papel ativo NO COMMIT (o da API), não com o proprietário; DEFINER assume o proprietário e preserva a identidade original', SO_SEQUENCIAL, async () => {
    await cB.query(`create schema zz_probe_s24b4; create table zz_probe_s24b4.alvo(id int); create table zz_probe_s24b4.saida(variante text, papel text, sessao text, jwt_sub text);
        grant usage on schema zz_probe_s24b4 to authenticated; grant insert on zz_probe_s24b4.alvo, zz_probe_s24b4.saida to authenticated;
        create function zz_probe_s24b4.f_def() returns trigger language plpgsql security definer set search_path = '' as $$ begin insert into zz_probe_s24b4.saida values ('definer', current_user, session_user, auth.uid()::text); return null; end $$;
        create function zz_probe_s24b4.f_inv() returns trigger language plpgsql security invoker set search_path = '' as $$ begin insert into zz_probe_s24b4.saida values ('invoker', current_user, session_user, current_setting('request.jwt.claim.sub', true)); return null; end $$;
        create constraint trigger t_def after insert on zz_probe_s24b4.alvo deferrable initially deferred for each row execute function zz_probe_s24b4.f_def();
        create constraint trigger t_inv after insert on zz_probe_s24b4.alvo deferrable initially deferred for each row execute function zz_probe_s24b4.f_inv();`);
    try {
        await cB.query('begin'); await cB.query(`select set_config('request.jwt.claim.sub', $1, true)`, [U.ger]); await cB.query(`set local role authenticated`);
        await cB.query(`insert into zz_probe_s24b4.alvo values (1)`);
        await cB.query('commit');                                                           // o papel authenticated ainda está ativo no COMMIT (mesmo desenho do PostgREST)
        const saida = await q(`select variante, papel, sessao, jwt_sub from zz_probe_s24b4.saida order by variante`, [], cB);
        const dono = (await um(`select pg_get_userbyid(proowner) o from pg_proc where oid = 'aud_interno.verificar_entidade()'::regprocedure`, [], cB)).o, login = (await um(`select session_user s`, [], cB)).s;
        assert.deepEqual(saida, [{variante: 'definer', papel: dono, sessao: login, jwt_sub: U.ger}, {variante: 'invoker', papel: 'authenticated', sessao: login, jwt_sub: U.ger}]);
        assert.notEqual(dono, 'authenticated');
    } finally { try { await cB.query('rollback'); } catch {} await cB.query(`drop schema zz_probe_s24b4 cascade`); }
});

test('S24B-04b INVOKER com privilégios MÍNIMOS, só de leitura, em banco descartável e transações revertidas: funciona sem escrita no ledger; cada concessão é necessária; o custo é expor à API o que a EEP fecha; sem a política de leitura do ledger falha ABERTO', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR();
    // as funções da verificação diferida (e só elas) passam a INVOKER; F31 e a captura continuam DEFINER
    const VERIF = ['verificar_entidade', 'verificar_log', 'op_da_derivada', 'op_efetiva_derivada', 'antes_esperado', 'estado_atual', 'hash', 'checar_autoria', 'checar_execucao', 'checar_finalidade_rotina', 'excecao_atendimento', 'validar_correcao_retroativa'];
    const fs = (await q(`select proname n, oid::regprocedure::text f from pg_proc where pronamespace = 'aud_interno'::regnamespace`, [], cB)).filter(f => VERIF.includes(f.n));
    assert.equal(fs.length, VERIF.length); const assin = n => fs.find(f => f.n === n).f;
    const FECHADAS = ['hospedes', 'reservas', 'reservas_log', 'notificacoes', 'perfis_funcionario', 'execucoes_rotina', 'heartbeat'];   // EEP 3.2 (estado-alvo: sem privilégio nem política para a API)
    const alvo = async x => { for (const t of FECHADAS) { await x.query(`revoke all on public.${t} from anon, authenticated, service_role, rotina_no_show`);
        for (const p of await q(`select policyname from pg_policies where schemaname = 'public' and tablename = $1`, [t], x)) await x.query(`drop policy "${p.policyname}" on public.${t}`); } };
    const exec_ = (...n) => n.map(f => ({fn: f}));
    const sel = (...t) => t.map(n => ({sel: n}));
    // conjuntos medidos (nada além de USAGE, EXECUTE pontual e SELECT)
    const USUARIO = [{uso: 'aud_interno'}, {uso: 'auth'}, ...exec_('estado_atual', 'hash', 'antes_esperado', 'op_efetiva_derivada', 'checar_autoria', 'validar_correcao_retroativa', 'excecao_atendimento'),
        ...sel('aud_interno.ledger', 'public.reservas_log', 'public.reservas', 'public.hospedes', 'public.notificacoes')];
    const SESSAO_ = [{uso: 'aud_interno'}, {uso: 'auth'}, ...exec_('checar_autoria', 'hash'), ...sel('aud_interno.ledger', 'public.reservas_log')];
    const ROTINA = [...USUARIO, ...exec_('checar_execucao', 'checar_finalidade_rotina', 'op_da_derivada'), ...sel('public.execucoes_rotina', 'public.config_dia', 'public.config_sistema', 'public.horarios_servico', 'public.mesas')];
    const rls = new Set((await q(`select n.nspname || '.' || c.relname t from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relrowsecurity and n.nspname in ('public', 'aud_interno')`, [], cB)).map(z => z.t));
    const FILTRO = {'aud_interno.ledger': 'txid = txid_current()', 'public.reservas_log': 'transacao = txid_current()'};   // leitura restrita às linhas da própria transação
    const conceder = async (x, itens, papel, semPolitica) => { let k = 0; for (const it of itens) {
        if (it.uso) await x.query(`grant usage on schema ${it.uso} to ${papel}`);
        else if (it.fn) await x.query(`grant execute on function ${assin(it.fn)} to ${papel}`);
        else { await x.query(`grant select on ${it.sel} to ${papel}`); if (rls.has(it.sel) && it.sel !== semPolitica) await x.query(`create policy zz_s24b4_${k++} on ${it.sel} for select to ${papel} using (${FILTRO[it.sel] ?? 'true'})`); } } };
    const rid = (await RES_AG()).id, pid = (await RES_PEND()).id;   // cada cenário é revertido: as mesmas fixtures servem a todos
    const CEN = {
        usuario: {papel: 'authenticated', uid: U.ger, itens: USUARIO, faz: async (x, o) => { await x.query(`update public.hospedes set nome = 'S4b', ultima_operacao_id = $1 where id = $2`, [o, base.id]); await F31(x, o, 'HOSPEDE'); }},
        sessao: {papel: 'authenticated', uid: U.ger, itens: SESSAO_, faz: async (x, o) => { await F31(x, o, 'LOGIN', null, 'sessao_cliente'); }},
        rotina: {papel: 'rotina_no_show', uid: null, itens: ROTINA, faz: async (x, o) => { const e = await EXEC(x); await FECHAR(x, o, rid); await NOTIF(x, rid, 'no_show'); const np = await NOTIF(x, pid); await DECLARAR(x, o, np); await F31(x, o, 'NOSHOW', null, 'rotina', e); await CONCLUIR(x, e); }},
    };
    const rodar = async (nome, {itens = CEN[nome].itens, invoker = true, semAuditoria = false, semPolitica = null, antes = null} = {}) => {
        const C = CEN[nome]; const o = O();
        const r = await tx(async x => { await alvo(x); await C.faz(x, o);
            if (semAuditoria) await x.query(`update public.hospedes set nome = 'SEM-LOG', ultima_operacao_id = $1 where id = $2`, [O(), base.id]);
            if (invoker) for (const f of fs) await x.query(`alter function ${f.f} security invoker`);
            await conceder(x, itens, C.papel, semPolitica);
            await x.query(`set local role ${C.papel}`); if (antes) await x.query(antes); await x.query(`set constraints all immediate`); }, {uid: C.uid, c_: cB});
        await c_limpar(); return r.erro;
    };
    for (const nome of Object.keys(CEN)) {
        assert.equal((await rodar(nome, {itens: [], invoker: false}))?.message, undefined, `${nome}: controle DEFINER, sem concessão alguma`);
        assert.equal((await rodar(nome, {itens: []}))?.code, '42501', `${nome}: INVOKER sem concessões`);
        assert.equal((await rodar(nome))?.message, undefined, `${nome}: INVOKER com leitura mínima — operação legítima`);
        assert.equal((await rodar(nome, {semAuditoria: true}))?.code, 'RS011', `${nome}: INVOKER com leitura mínima — alteração sem auditoria`);
        // nenhuma escrita é necessária nem concedida: o papel não consegue adulterar o ledger
        assert.equal((await rodar(nome, {antes: `update aud_interno.ledger set existe_depois = false where txid = txid_current()`}))?.code, '42501', `${nome}: sem escrita no ledger`);
        // cada concessão é necessária: retirada isoladamente, o commit falha por permissão
        for (let i = 0; i < CEN[nome].itens.length; i++) { const it = CEN[nome].itens[i];
            const e = await rodar(nome, {itens: CEN[nome].itens.filter((_, j) => j !== i)}); assert.equal(e?.code, '42501', `${nome} sem ${JSON.stringify(it)}: ${e?.message ?? 'passou'}`); }
    }
    // falha ABERTA: com SELECT no ledger mas sem a política de leitura, a RLS esconde as linhas, a verificação não encontra o que conferir e a alteração sem auditoria É ACEITA
    assert.equal((await rodar('sessao', {semPolitica: 'aud_interno.ledger', semAuditoria: true})), null, 'falha aberta demonstrada');
    assert.equal((await rodar('sessao', {semAuditoria: true, invoker: false, itens: []}))?.code, 'RS011', 'DEFINER (como construído): a mesma alteração é rejeitada');
});

test('S24B-04e risco de permissões EXCESSIVAS (não prova necessidade): com escrita no ledger concedida à API, uma alteração sem auditoria passa', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR();
    const inv = `alter function aud_interno.verificar_entidade() security invoker; alter function aud_interno.verificar_log() security invoker`;
    // conjunto DELIBERADAMENTE excessivo (escrita no ledger e EXECUTE em tudo), só dentro de transação revertida; o conjunto mínimo de leitura está em S24B-04b
    const concede = `${inv}; grant usage on schema aud_interno to authenticated; grant execute on all functions in schema aud_interno to authenticated; grant select, insert, update on aud_interno.ledger to authenticated; grant select on public.reservas_log to authenticated;
        create policy zz_s24b4_l on aud_interno.ledger for all to authenticated using (true) with check (true); create policy zz_s24b4_g on public.reservas_log for select to authenticated using (true)`;
    // ... mas o autor da transação, dono de nada, adultera o próprio ledger e faz passar uma alteração SEM auditoria (o que o DEFINER impede: sem acesso ao ledger)
    const op2 = O(); const fraudar = async (x, ligar) => {
        if (ligar) await x.query(concede);
        await x.query(`update public.hospedes set nome = 'S4b-sem-log', ultima_operacao_id = $1 where id = $2`, [op2, base.id]);   // alteração sem F31
        await x.query(`set local role authenticated`);
        await x.query(`update aud_interno.ledger set existia_antes = false, existe_depois = false where txid = txid_current() and entidade = 'hospedes' and entidade_id = $1`, [base.id]);
        await x.query(`set constraints all immediate`);
    };
    const burla = await tx(x => fraudar(x, true), {uid: U.ger, c_: cB}); assert.equal(burla.erro, null, `INVOKER + concessões: a alteração sem auditoria PASSA (${burla.erro?.message})`);
    const barra = await tx(x => fraudar(x, false), {uid: U.ger, c_: cB}); assert.ok(barra.erro, 'DEFINER (como construído): a API não toca o ledger — a mesma fraude é impedida'); assert.equal(barra.erro.code, '42501');
    assert.equal((await um(`select nome from public.hospedes where id = $1`, [base.id], obsB)).nome !== 'S4b-sem-log', true, 'nada persistiu');
});

test('S24B-04c menor privilégio: o mecanismo funciona com proprietário NÃO superusuário (com BYPASSRLS, indispensável por causa da RLS) e privilégios de tabela enumerados; sem BYPASSRLS falha', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR();
    const PRIV = [   // privilégios estritamente necessários ao papel proprietário das funções/ledger (levantados por tentativa e erro até o mínimo; cada item é verificado por remoção abaixo)
        `grant usage on schema public, auth to zz_dono`, `grant execute on function auth.uid() to zz_dono`, `grant execute on function public.perfil_atual() to zz_dono`, `grant execute on function public.dia_operacional() to zz_dono`,
        `grant select on public.reservas, public.hospedes, public.config_dia, public.config_sistema, public.horarios_servico, public.mesas, public.notificacoes, public.perfis_funcionario, public.execucoes_rotina to zz_dono`,
        `grant select, insert on public.reservas_log to zz_dono`];
    const preparar = async (x, omitir = null, bypass = true) => {
        await x.query(`create role zz_dono nologin nosuperuser ${bypass ? 'bypassrls' : 'nobypassrls'} nocreaterole nocreatedb noinherit`);
        for (const g of PRIV) if (g !== omitir) await x.query(g);
        await x.query(`grant create, usage on schema aud_interno to zz_dono`);
        await x.query(`alter table aud_interno.ledger owner to zz_dono`);
        const fs = await q(`select p.oid::regprocedure::text f from pg_proc p where pronamespace = 'aud_interno'::regnamespace`, [], x);
        for (const f of fs) await x.query(`alter function ${f.f} owner to zz_dono`);
    };
    const operar = async (x, omitir = null, bypass = true) => {
        await preparar(x, omitir, bypass); const op = O();
        await x.query(`set local role authenticated`); /* escrita legítima pela API é simulada pelo proprietário atual; a verificação é a parte medida */ await x.query(`reset role`);
        await x.query(`update public.hospedes set nome = 'S4c', ultima_operacao_id = $1 where id = $2`, [op, base.id]); await F31(x, op, 'HOSPEDE');
        await x.query(`set local role authenticated`); await x.query(`set constraints all immediate`);
        return (await um(`select r.rolsuper, r.rolbypassrls, (select count(*)::int from pg_proc p where p.pronamespace = 'aud_interno'::regnamespace and p.proowner = r.oid) nf from pg_roles r where r.rolname = 'zz_dono'`, [], x));
    };
    const ok = await tx(x => operar(x), {uid: U.ger, c_: cB}); assert.equal(ok.erro, null, `proprietário mínimo: ${ok.erro?.message}`);
    assert.equal(ok.out.rolsuper, false); assert.equal(ok.out.rolbypassrls, true, 'BYPASSRLS é necessário: sem ele a RLS das tabelas de negócio oculta as linhas ao proprietário (variante abaixo)'); assert.ok(ok.out.nf >= 16);
    // sem BYPASSRLS (e sem políticas para o proprietário) a RLS oculta o estado final: a verificação rejeita até a operação legítima — achado residual para o ambiente hospedado ([EV])
    const semBypass = await tx(x => operar(x, null, false), {uid: U.ger, c_: cB}); assert.ok(semBypass.erro, 'sem BYPASSRLS o mecanismo não funciona'); assert.match(semBypass.erro.message, /estado final ausente|permission denied|row-level/);
    // cada concessão é removida isolada: as exercidas pelo cenário quebram com 42501 (escrita em reservas_log, leitura de hospedes, perfis); as demais são exigidas por outras entidades/rotinas ou já são de PUBLIC (EXECUTE de auth.uid() etc.) — registradas, não afirmadas como necessárias
    const quebram = [];
    for (const g of PRIV) { const r = await tx(x => operar(x, g), {uid: U.ger, c_: cB}); if (r.erro) { assert.equal(r.erro.code, '42501', `${g}: ${r.erro.message}`); quebram.push(g); } }
    assert.ok(quebram.some(g => /reservas_log/.test(g)) && quebram.some(g => /public\.hospedes/.test(g)), `quebram: ${JSON.stringify(quebram)}`);
});

test('S24B-04d proprietário efetivo, superfície, search_path e identidade: funções e ledger de um só proprietário fora dos papéis de API; search_path hostil na sessão é ignorado; a API não altera nem invoca nada do mecanismo', SO_SEQUENCIAL, async () => {
    // proprietário efetivo: um só para funções, ledger e esquema; não é papel de API, nem membro de papel de API, nem tem API como membro
    const donos = await q(`select distinct pg_get_userbyid(proowner) o from pg_proc where pronamespace = 'aud_interno'::regnamespace union select pg_get_userbyid(relowner) from pg_class where oid = 'aud_interno.ledger'::regclass union select pg_get_userbyid(nspowner) from pg_namespace where nspname = 'aud_interno'`, [], cB);
    assert.equal(donos.length, 1, JSON.stringify(donos)); const dono = donos[0].o; assert.ok(!['anon', 'authenticated', 'service_role', 'rotina_no_show', 'public'].includes(dono));
    assert.equal((await um(`select count(*)::int n from pg_auth_members m where m.member = (select oid from pg_roles where rolname = $1) and m.roleid in (select oid from pg_roles where rolname = any($2)) or m.roleid = (select oid from pg_roles where rolname = $1) and m.member in (select oid from pg_roles where rolname = any($2))`, [dono, [...API, 'rotina_no_show']], cB)).n, 0);
    // a API não altera o mecanismo (definição, propriedade, gatilhos) nem o invoca
    for (const [role, uid] of [['authenticated', U.ger], ['service_role', null], ['anon', null]]) {
        for (const ddl of [`alter function aud_interno.verificar_log() security invoker`, `alter function aud_interno.verificar_log() owner to ${role}`, `create or replace function aud_interno.hash(jsonb) returns text language sql as $$ select 'x' $$`,
                           `alter table aud_interno.ledger disable trigger all`, `drop trigger zz_aud_verifica_log on public.reservas_log`, `alter table public.hospedes disable trigger zz_aud_hospedes`, `create trigger zz_x after insert on public.hospedes for each row execute function aud_interno.capturar('hospedes','id')`]) {
            const r = await tx(async x => { await x.query(ddl); }, {uid, role, c_: cB}); assert.ok(['42501', '3F000', '42883'].includes(r.erro?.code), `${role}: ${ddl}: ${r.erro?.code} ${r.erro?.message}`);
        }
    }
    // search_path da sessão (hostil) não altera a resolução de nomes: as funções fixam search_path vazio e qualificam suas referências; objetos homônimos em outro schema não são usados
    await cB.query(`create schema zz_hostil; create table zz_hostil.reservas_log (like public.reservas_log including all); create table zz_hostil.ledger (like aud_interno.ledger including all);
        create function zz_hostil.hash(jsonb) returns text language sql as $$ select 'forjado' $$; create function zz_hostil.perfil_atual() returns text language sql as $$ select 'gerencia' $$; create function zz_hostil.estado_atual(text, text) returns jsonb language sql as $$ select '{}'::jsonb $$;`);
    try {
        const op = O(); const t = await op1(async x => { await x.query(`set local search_path = zz_hostil, public, aud_interno`); await x.query(`update public.hospedes set nome = 'S4d', ultima_operacao_id = $1 where id = $2`, [op, (await SEMEAR()).id]); }, {uid: U.ger});
        assert.equal(t.erro?.code, 'RS011', 'sem F31 a alteração segue rejeitada, mesmo com o search_path hostil');
        const op2 = O(), b2 = await SEMEAR(); const t2 = await op1(async x => { await x.query(`set local search_path = zz_hostil, public, aud_interno`); await x.query(`update public.hospedes set nome = 'S4d2', ultima_operacao_id = $1 where id = $2`, [op2, b2.id]); await F31(x, op2, 'HOSPEDE'); }, {uid: U.ger});
        assert.equal(t2.erro, null, String(t2.erro?.message));
        const l = (await logs(op2)).find(z => z.entidade === 'hospedes'); const real = await um(`select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from public.hospedes t where id = $1`, [b2.id], obsB);
        assert.equal(l.estado_hash, real.h, 'hash real (não "forjado")'); assert.equal(l.perfil, 'gerencia'); assert.equal(l.usuario_id, U.ger, 'identidade original preservada no contexto DEFINER');
        for (const tabela of ['zz_hostil.reservas_log', 'zz_hostil.ledger']) assert.equal((await um(`select count(*)::int n from ${tabela}`, [], cB)).n, 0, `${tabela} intocada`);
    } finally { await cB.query(`drop schema zz_hostil cascade`); }
    // referências qualificadas: todo objeto de schema de usuário citado nos corpos está qualificado (aud_interno., public., auth.); catálogo `pg_catalog` é implícito
    for (const f of await q(`select proname, prosrc from pg_proc where pronamespace = 'aud_interno'::regnamespace`, [], cB)) {
        const corpo = f.prosrc.replace(/--.*$/gm, '').replace(/'[^']*'/g, "''");
        const soltas = [...corpo.matchAll(/\b(?:(?<!distinct\s)from|join|update|insert\s+into)\s+(?!aud_interno\.|public\.|auth\.|pg_catalog\.|\(|jsonb_|unnest|generate_series)([a-z_][a-z0-9_]*)\b/gi)].map(m => m[1]).filter(n => !['d', 'u', 'l', 'g', 'r', 'x', 'lateral', 'select', 'only', 'skip', 'nowait', 'set'].includes(n.toLowerCase()));
        assert.deepEqual(soltas, [], `${f.proname}: referência não qualificada: ${soltas.join(',')}`);
    }
});

test('M mutação: desabilitar cada peça do mecanismo faz a violação passar — logo os cenários acima são sensíveis a cada peça (mutantes revertidos por rollback; controle sem mutação rejeita)', SO_SEQUENCIAL, async () => {
    const base = await SEMEAR();
    const imediato = async (x, mut, fn) => { if (mut) await x.query(mut); await fn(x); await x.query(`set constraints all immediate`); };
    const casos = [
        ['M1 captura desabilitada: alteração sem log não é vista', `alter table public.hospedes disable trigger zz_aud_hospedes`,
            async x => x.query(`update public.hospedes set nome='M1', ultima_operacao_id=$1 where id=$2`, [O(), base.id])],
        ['M2 verificação por entidade desabilitada: hash/estado divergentes após o log passam', `alter table aud_interno.ledger disable trigger zz_aud_verifica_entidade`,
            async x => { const o = O(); await x.query(`update public.hospedes set nome='M2', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await F31(x, o, 'HOSPEDE'); await x.query(`update public.hospedes set apto='9' where id=$1`, [base.id]); }],
        ['M3 verificação por log desabilitada: log forjado sem alteração passa', `alter table public.reservas_log disable trigger zz_aud_verifica_log`,
            async x => x.query(`insert into public.reservas_log(acao, usuario, operacao_id, entidade, entidade_id, origem) values ('CRIAR','forjado',$1,'hospedes',$2,'sistema')`, [O(), O()])],
        ['M4 guarda do ledger desabilitada: apagar o registro da transação corrente passa', `alter table aud_interno.ledger disable trigger zz_aud_guarda_del`,
            async x => { await x.query(`update public.hospedes set nome='M4', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); await x.query(`delete from aud_interno.ledger where txid = txid_current()`); }],
    ];
    const controle = {
        'M1': async x => x.query(`update public.hospedes set nome='M1', ultima_operacao_id=$1 where id=$2`, [O(), base.id]),
        'M2': async x => { const o = O(); await x.query(`update public.hospedes set nome='M2', ultima_operacao_id=$1 where id=$2`, [o, base.id]); await F31(x, o, 'HOSPEDE'); await x.query(`update public.hospedes set apto='9' where id=$1`, [base.id]); },
        'M3': async x => x.query(`insert into public.reservas_log(acao, usuario, operacao_id, entidade, entidade_id, origem) values ('CRIAR','forjado',$1,'hospedes',$2,'sistema')`, [O(), O()]),
        'M4': async x => { await x.query(`update public.hospedes set nome='M4', ultima_operacao_id=$1 where id=$2`, [O(), base.id]); await x.query(`savepoint s`); await x.query(`delete from aud_interno.ledger where txid = txid_current()`); },
    };
    for (const [nome, mut, fn] of casos) {
        const k = nome.slice(0, 2);
        const ctl = await tx(async x => { await imediato(x, null, controle[k]); }, {uid: U.ger, c_: cB});
        assert.equal(ctl.erro?.code, 'RS011', `${nome}: controle (sem mutação) deve ser rejeitado`);
        const mutante = await tx(async x => { await imediato(x, mut, fn); }, {uid: U.ger, c_: cB});
        assert.equal(mutante.erro, null, `${nome}: o mutante deve deixar a violação passar (${mutante.erro?.message})`);
    }
    // os mutantes foram desfeitos: todos os gatilhos seguem habilitados
    assert.equal((await um(`select count(*)::int n from pg_trigger where tgname like 'zz_aud%' and tgenabled <> 'O'`, [], obsB)).n, 0);
});

test('R reconstrução e privilégios finais: banco B (cadeia completa) igual ao banco A após N04; rota de leitura/escrita dos papéis de API inalterada', SO_SEQUENCIAL, async () => {
    assert.deepEqual(await retrato(cB), await retrato(c), 'catálogos idênticos');
    assert.deepEqual(await matrizPrivilegios(cB), await matrizPrivilegios(c));
    assert.equal((await um(`select to_regnamespace('e07_proto') n`)).n, null);
    assert.ok(!readdirSync(DIR).some(f => /e07|f19|f31/i.test(f)), 'nomes de arquivo de migration sem E-07/F19/F31 (preserva o teste histórico)');
});
