// S2.3c — testes de banco da integridade estrutural de T03 (reservas): coerência da natureza, CHECKs [Δ], FK RESTRICT e índices I01/I03/I09/I10.
// Reutiliza o harness F4.0 sem modificá-lo: PostgreSQL 17 descartável (rede interna, sem portas, dados sintéticos).
// Escopo: integridade ESTRUTURAL. NÃO comprova G01/G02/G07/G11/F14/F19/F31 (E-07), derivação do snapshot, imutabilidade da natureza,
// controle de capacidade, segurança definitiva (X-01..X-11 abertas) nem RPC futura. Uso: npm run test:s2-3c
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_25 = JSON.parse(readFileSync(new URL('docs/S2.3b-manifesto-cadeia.json', RAIZ), 'utf8'));
const MIGRADAS = MANIFESTO_25.migrations.map(m => m.arquivo);
const NOVAS = readdirSync(DIR).filter(f => /^20261215130000_s2_3c_.*\.sql$/.test(f)).sort();
const HOSP = {hospede: '11111111-1111-1111-1111-000000000001', externo: '11111111-1111-1111-1111-000000000002', roomservice: '11111111-1111-1111-1111-000000000005'};
const ORIGEM = '33333333-3333-3333-3333-000000000001';
const IDX = {i01: 'reservas_i01_posicao_ativa', legado: 'reservas_posicao_ativa_unica', i09: 'reservas_i09_mesa_ocupada'};
const CHECKS = ['reservas_natureza_hospede_check', 'reservas_linha_sem_cliente_check', 'reservas_posicao_check', 'reservas_pax_check', 'reservas_fim_mesa_inicio_check', 'reservas_fim_mesa_ordem_check', 'reservas_origem_dados_check'];
const INDICES = ['reservas_i01_posicao_ativa', 'reservas_i03_data_status', 'reservas_i09_mesa_ocupada', 'reservas_i10_em_andamento'];
let banco, c, snapAntes, defaultAclAntes;

async function aplicar(f, c_ = c) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return c_.query(sql);
    await c_.query('begin'); try { await c_.query(sql); await c_.query('commit'); } catch (e) { await c_.query('rollback'); throw e; }
}
const q = async (sql, params = [], c_ = c) => (await c_.query(sql, params)).rows;
async function tentar(sql, prep = null) {   // executa e SEMPRE desfaz; devolve o erro (ou null)
    await c.query('begin'); let erro = null;
    try { if (prep) await c.query(prep); await c.query(sql); } catch (e) { erro = e; }
    await c.query('rollback'); return erro;
}
async function retrato() {
    const r = {};
    r.colunas = await q(`select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' order by 1,2`);
    r.constraints = await q(`select conrelid::regclass::text t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace order by 1,2`);
    r.indices = await q(`select tablename, indexname, indexdef from pg_indexes where schemaname='public' order by 1,2`);
    r.politicas = await q(`select tablename, policyname, roles::text, cmd, qual, with_check from pg_policies where schemaname='public' order by 1,2`);
    r.rls = await q(`select relname, relkind, relrowsecurity, relforcerowsecurity, relacl::text from pg_class where relnamespace='public'::regnamespace and relkind in ('r','v','S') order by 1`);
    r.gatilhos = await q(`select tgrelid::regclass::text t, tgname, pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal and tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) order by 1,2`);
    r.funcoes = await q(`select proname, pg_get_function_identity_arguments(oid) a, md5(prosrc) m from pg_proc where pronamespace='public'::regnamespace order by 1,2`);
    r.vistas = await q(`select viewname, md5(definition) m from pg_views where schemaname='public' order by 1`);
    return r;
}
// Linha sintética (reserva real por padrão); `o` sobrescreve colunas; null explícito = NULL.
function ins(o = {}) {
    const v = {hospede_id: HOSP.hospede, data: '2027-01-10', horario: '20:00', original_base: '20:00', posicao: 0, natureza: 'reserva', tipo_cliente: 'hospede', ...o};
    const cols = Object.keys(v);
    return `insert into public.reservas(${cols.join(',')}) values (${cols.map(k => v[k] === null ? 'null' : `'${v[k]}'`).join(',')})`;
}
const BLOQ = {hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_manual', bloqueado: 'true'};
const LINHA = {hospede_id: null, tipo_cliente: null, natureza: 'linha_sem_cliente'};
const ATEND = {status_recepcao: 'chegou', inicio_mesa: '2027-01-10T20:05:00Z', mesa_identificador: '1'};
const limpar = () => c.query('delete from public.reservas');   // fixture descartável (nunca na migration)
const conj = async f => (await q(f)).length;
// Aceita/rejeita dentro de uma transação desfeita, com o índice legado removido apenas nela (isola I01).
const semLegado = `drop index public.${IDX.legado}`;

before(async () => {
    banco = await H.iniciarBanco();
    assert.deepEqual(H.inspecionarIsolamento(banco), {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-3c', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of MIGRADAS) await aplicar(f);
    defaultAclAntes = await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`);
    await c.query(`insert into public.hospedes (id, nome, tipo, apto) values
      ('${HOSP.hospede}','SINTETICO HOSPEDE','hospede','101'), ('${HOSP.externo}','SINTETICO EXTERNO','externo',null), ('${HOSP.roomservice}','SINTETICO ROOMSERVICE','roomservice','202')`);
    snapAntes = await retrato();
});
after(async () => {
    try { await c?.end(); } catch {}
    const l = H.encerrarBanco(banco);
    assert.equal(l.comprovada, true, 'limpeza não comprovada'); assert.equal(l.restantes, 0);
});

test('00 integridade: 25 migrations integradas byte a byte, manifestos e congelados; migration nova não destrutiva', () => {
    assert.equal(MIGRADAS.length, 25);
    for (const m of MANIFESTO_25.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(sha(MANIFESTO_25.migrations.map(m => `${m.sha256}  ${m.arquivo}`).join('\n')), '8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3');
    assert.equal(MANIFESTO_25.hashConjuntoCadeia25, '8fb7feef1b581f31bd08c397678ff7874a3fc5c5dc587cce592e58b5166272b3');
    const m24 = JSON.parse(readFileSync(new URL('docs/S2.3a-manifesto-cadeia.json', RAIZ), 'utf8'));
    assert.equal(m24.hashConjuntoCadeia24, '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72');
    assert.deepEqual(m24.migrations.map(m => m.sha256), MANIFESTO_25.migrations.slice(0, 24).map(m => m.sha256));
    const S22 = JSON.parse(readFileSync(new URL('docs/S2.2-manifesto-migrations.json', RAIZ), 'utf8'));
    assert.equal(sha(S22.migrations.map(m => `${sha(readFileSync(new URL(m.arquivo, DIR)))}  ${m.arquivo}`).join('\n')), '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS, ['20261215130000_s2_3c_t03_integridade.sql']);
    assert.ok(NOVAS[0] > MIGRADAS.at(-1));
    const sql = readFileSync(new URL(NOVAS[0], DIR), 'utf8').replace(/--.*$/gm, '');
    assert.doesNotMatch(sql, /\bdrop\s+(index|table|column|trigger|function)\b|\bcascade\b|\bdelete\s+from\b|\bupdate\s+\S+\s+set\b|\btruncate\b|\bnot valid\b|\bdisable trigger\b/i);
    assert.equal((sql.match(/drop constraint/gi) ?? []).length, 1, 'única substituição de constraint: a FK de hospede_id');
});

test('01 fail-before: antes da migration a lacuna da natureza, os valores inválidos e o FK NO ACTION existem', async () => {
    assert.equal((await q(`select count(*)::int n from pg_constraint where conrelid='public.reservas'::regclass and conname = any($1)`, [CHECKS]))[0].n, 0);
    assert.equal((await q(`select count(*)::int n from pg_indexes where schemaname='public' and indexname = any($1)`, [INDICES]))[0].n, 0);
    assert.equal((await q(`select confdeltype d from pg_constraint where conrelid='public.reservas'::regclass and contype='f' and confrelid='public.hospedes'::regclass`))[0].d, 'a');
    assert.equal(await tentar(ins(LINHA).replace('natureza', 'bloqueado,natureza').replace("'linha_sem_cliente'", "'true','linha_sem_cliente'")), null, 'lacuna S2.3b: linha_sem_cliente com bloqueio aceita');
    assert.equal(await tentar(ins({posicao: -1})), null);
    assert.equal(await tentar(ins({origem_dados: 'qualquer'})), null);
});

test('02 pré-condições: estado inesperado faz a migration FALHAR e nada é alterado', async () => {
    const executar = async prep => {
        await c.query('begin'); let erro = null;
        try { if (prep) await c.query(prep); await c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); } catch (e) { erro = e; }
        await c.query('rollback'); return erro;
    };
    const fk = `reservas_hospede_id_fkey`;
    let e = await executar(ins()); assert.match(e?.message ?? '', /S2\.3c T03.*vazia.*1 registro/);
    e = await executar(`alter table public.reservas add constraint reservas_posicao_check check (true)`); assert.match(e?.message ?? '', /restrição.*já existe/);
    e = await executar(`create index reservas_i03_data_status on public.reservas (data)`); assert.match(e?.message ?? '', /índice.*já existe/);
    e = await executar(`drop index public.${IDX.legado}`); assert.match(e?.message ?? '', /legado.*ausente/);
    e = await executar(`alter table public.reservas drop constraint ${fk}`); assert.match(e?.message ?? '', /exatamente 1 FK.*encontradas 0/);
    e = await executar(`alter table public.reservas add constraint outra_fk foreign key (hospede_id) references public.hospedes(id)`); assert.match(e?.message ?? '', /exatamente 1 FK.*encontradas 2/);
    e = await executar(`alter table public.reservas drop constraint ${fk}; alter table public.reservas add constraint ${fk} foreign key (hospede_id) references public.hospedes(id) on delete cascade`); assert.match(e?.message ?? '', /FK de hospede_id diferente da esperada/);
    e = await executar(`alter table public.reservas drop column natureza cascade`); assert.match(e?.message ?? '', /natureza ausente/);
    assert.equal(await executar(null), null, 'estado original válido: aceita (desfeita em seguida)');
    assert.deepEqual(await retrato(), snapAntes);
    assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 0);
});

test('03 rollback INDIVIDUAL (protocolo do runner): falha induzida desfaz tudo, inclusive FK, e preserva as 25 anteriores; depois aplica de fato', async () => {
    const dados = await q(`select id, nome, tipo from public.hospedes order by id`);
    await c.query('begin'); let erro = null;
    try { await c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); await c.query('select 1/0'); } catch (e) { erro = e; }
    await c.query('rollback');
    assert.equal(erro?.code, '22012');
    assert.deepEqual(await retrato(), snapAntes, 'constraints (inclusive FK), índices, gatilhos, funções, vistas, políticas e ACL idênticos');
    assert.deepEqual(await q(`select id, nome, tipo from public.hospedes order by id`), dados);
    assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
    await aplicar(NOVAS[0]);
    assert.equal((await q(`select count(*)::int n from pg_constraint where conrelid='public.reservas'::regclass and conname = any($1) and convalidated`, [CHECKS]))[0].n, 7);
    assert.equal((await q(`select count(*)::int n from pg_indexes where schemaname='public' and indexname = any($1)`, [INDICES]))[0].n, 4);
});

test('04 coerência da natureza: as cinco naturezas válidas; combinações incoerentes e linha vazia mascarando bloqueio, rejeitadas', async () => {
    assert.equal(await tentar(ins()), null, 'reserva real');
    assert.equal(await tentar(ins({cancelado_em: '2027-01-01T00:00:00Z'})), null, 'reserva cancelada continua reserva');
    assert.equal(await tentar(ins({hospede_id: HOSP.roomservice, tipo_cliente: 'roomservice'})), null, 'room service');
    assert.equal(await tentar(ins(BLOQ)), null);
    assert.equal(await tentar(ins({...BLOQ, bloqueado: 'false', somente_hospedes: 'true'})), null);
    assert.equal(await tentar(ins({...BLOQ, natureza: 'bloqueio_automatico'})), null);
    assert.equal(await tentar(ins({...BLOQ, natureza: 'bloqueio_derivado', bloqueio_origem_id: ORIGEM, posicao: 1}), `${ins({...BLOQ, id: ORIGEM})}`), null);
    assert.equal(await tentar(ins(LINHA)), null);
    const rej = async (o, ...restr) => { const e = await tentar(ins(o)); assert.equal(e?.code, '23514', JSON.stringify(o)); assert.ok(restr.includes(e.constraint), `${JSON.stringify(o)} → ${e.constraint}`); };
    // linha sem cliente jamais carrega bloqueio, hóspede, tipo ou origem
    await rej({...LINHA, bloqueado: 'true'}, 'reservas_linha_sem_cliente_check');
    await rej({...LINHA, somente_hospedes: 'true'}, 'reservas_linha_sem_cliente_check');
    await rej({...LINHA, hospede_id: HOSP.hospede}, 'reservas_natureza_hospede_check', 'reservas_natureza_reserva_check');
    await rej({...LINHA, tipo_cliente: 'hospede'}, 'reservas_tipo_cliente_natureza_check');
    await rej({...LINHA, bloqueio_origem_id: ORIGEM}, 'reservas_natureza_derivado_check');
    // bloqueio com hóspede (reserva disfarçada) e com tipo de cliente
    for (const nat of ['bloqueio_manual', 'bloqueio_automatico']) {
        await rej({...BLOQ, natureza: nat, hospede_id: HOSP.hospede}, 'reservas_natureza_hospede_check');
        await rej({...BLOQ, natureza: nat, tipo_cliente: 'hospede'}, 'reservas_tipo_cliente_natureza_check');
        await rej({...BLOQ, natureza: nat, bloqueio_origem_id: ORIGEM}, 'reservas_natureza_derivado_check');
    }
    await rej({...BLOQ, natureza: 'bloqueio_derivado', hospede_id: HOSP.hospede, bloqueio_origem_id: ORIGEM}, 'reservas_natureza_hospede_check');
    await rej({...BLOQ, natureza: 'bloqueio_derivado', tipo_cliente: 'hospede', bloqueio_origem_id: ORIGEM}, 'reservas_tipo_cliente_natureza_check');
    await rej({...BLOQ, natureza: 'bloqueio_derivado'}, 'reservas_natureza_derivado_check');
    // reserva real não carrega marca de bloqueio nem origem
    await rej({bloqueado: 'true'}, 'reservas_natureza_reserva_check', 'reservas_natureza_bloqueio_check');
    await rej({bloqueio_origem_id: ORIGEM}, 'reservas_natureza_derivado_check');
    await rej({hospede_id: null, tipo_cliente: null}, 'reservas_natureza_hospede_check', 'reservas_natureza_reserva_check', 'reservas_tipo_cliente_natureza_check');
    // limite declarado: coerência ESTÁTICA; derivação do snapshot e imutabilidade da natureza dependem de G02/G11 (não implementados)
    assert.equal(await tentar(ins({tipo_cliente: 'cortesia'})), null);
    await c.query('begin'); await c.query(ins()); const e = await c.query(`update public.reservas set natureza='linha_sem_cliente', hospede_id=null, tipo_cliente=null`).catch(x => x); await c.query('rollback');
    assert.equal(e instanceof Error, false, 'transformar reserva em linha vazia é aceito por CHECK (G11 futura impede): limitação registrada');
});

test('05 CHECKs [Δ]: posição, pessoas, cronômetro e origem dos dados', async () => {
    assert.equal(await tentar(ins({posicao: 0, paxs: 0, chd: 0})), null);
    assert.equal(await tentar(ins({posicao: 7, paxs: 25, chd: 3})), null, 'sem limite comercial arbitrário');
    const rej = async (o, restr) => { const e = await tentar(ins(o)); assert.equal(e?.code, '23514', JSON.stringify(o)); assert.equal(e.constraint, restr, JSON.stringify(o)); };
    await rej({posicao: -1}, 'reservas_posicao_check');
    await rej({paxs: -1}, 'reservas_pax_check');
    await rej({chd: -1}, 'reservas_pax_check');
    await rej({origem_dados: 'planilha'}, 'reservas_origem_dados_check');
    assert.equal(await tentar(ins({origem_dados: 'importacao'})), null);
    await rej({fim_mesa: '2027-01-10T22:00:00Z'}, 'reservas_fim_mesa_inicio_check');                                                 // fim sem início
    await rej({...ATEND, fim_mesa: '2027-01-10T20:00:00Z'}, 'reservas_fim_mesa_ordem_check');                                        // fim antes do início
    assert.equal(await tentar(ins({...ATEND, fim_mesa: '2027-01-10T22:00:00Z'})), null);
    assert.equal(await tentar(ins({...ATEND, inicio_mesa: '2027-01-10T23:30:00-03:00', fim_mesa: '2027-01-11T01:15:00-03:00'})), null, 'atravessa a meia-noite');
    assert.equal(await tentar(ins({...ATEND, fim_mesa: '2027-01-10T20:05:00Z'})), null, 'fim = início aceito (>=)');
});

test('06 FK hospede_id ON DELETE RESTRICT: definição no catálogo e comportamento', async () => {
    const f = await q(`select conname, confdeltype d, confupdtype u, convalidated v, condeferrable df, pg_get_constraintdef(oid) def from pg_constraint where conrelid='public.reservas'::regclass and contype='f' and confrelid='public.hospedes'::regclass`);
    assert.equal(f.length, 1); assert.equal(f[0].conname, 'reservas_hospede_id_fkey');
    assert.deepEqual([f[0].d, f[0].u, f[0].v, f[0].df], ['r', 'a', true, false]);
    assert.equal((await q(`select attnotnull n from pg_attribute where attrelid='public.reservas'::regclass and attname='hospede_id'`))[0].n, false, 'hospede_id continua nullable');
    // bloqueio_origem_id: FK intacta (CASCADE)
    assert.equal((await q(`select confdeltype d from pg_constraint where conrelid='public.reservas'::regclass and contype='f' and confrelid='public.reservas'::regclass`))[0].d, 'c');
    const H2 = '11111111-1111-1111-1111-0000000000ff';
    let e = await tentar(`delete from public.hospedes where id='${HOSP.hospede}'`, ins()); assert.equal(e?.code, '23503'); assert.equal(e.constraint, 'reservas_hospede_id_fkey');
    e = await tentar(`delete from public.hospedes where id='${HOSP.hospede}'`, ins({cancelado_em: '2027-01-01T00:00:00Z'})); assert.equal(e?.code, '23503', 'cancelada logicamente também protege');
    e = await tentar(ins({hospede_id: H2})); assert.equal(e?.code, '23503'); assert.equal(e.constraint, 'reservas_hospede_id_fkey');
    assert.equal(await tentar(`delete from public.hospedes where id='${HOSP.externo}'`), null, 'sem vínculo: permitido pelas restrições atuais');
    assert.equal((await q(`select count(*)::int n from public.hospedes`))[0].n, 3);
});

test('07 índices I01/I03/I09/I10: definições e predicados exatos no catálogo; índice legado preservado', async () => {
    const def = async n => (await q(`select indexdef d from pg_indexes where schemaname='public' and indexname=$1`, [n]))[0]?.d;
    assert.equal(await def('reservas_i01_posicao_ativa'), 'CREATE UNIQUE INDEX reservas_i01_posicao_ativa ON public.reservas USING btree (data, original_base, posicao) WHERE ((cancelado_em IS NULL) AND (NOT fora_grade_roomservice) AND (natureza <> \'linha_sem_cliente\'::text))');
    assert.equal(await def('reservas_i03_data_status'), 'CREATE INDEX reservas_i03_data_status ON public.reservas USING btree (data, status_recepcao) WHERE (cancelado_em IS NULL)');
    assert.equal(await def('reservas_i09_mesa_ocupada'), 'CREATE UNIQUE INDEX reservas_i09_mesa_ocupada ON public.reservas USING btree (mesa_identificador) WHERE ((inicio_mesa IS NOT NULL) AND (fim_mesa IS NULL) AND (cancelado_em IS NULL) AND (NOT fora_grade_roomservice) AND (mesa_identificador <> \'ROOM\'::text))');
    assert.equal(await def('reservas_i10_em_andamento'), 'CREATE INDEX reservas_i10_em_andamento ON public.reservas USING btree (data) WHERE ((inicio_mesa IS NOT NULL) AND (fim_mesa IS NULL))');
    const legado = snapAntes.indices.find(i => i.indexname === IDX.legado);
    assert.equal(await def(IDX.legado), legado.indexdef, 'índice legado intacto (coexistência temporária)');
    assert.equal((await q(`select count(*)::int n from pg_attribute where attrelid='public.reservas'::regclass and attname='conflito_posicao_legado'`))[0].n, 1);
    assert.equal((await q(`select count(*)::int n from pg_index i where i.indrelid='public.reservas'::regclass and not i.indisvalid`))[0].n, 0);
});

test('08 I01 isolado do índice legado e coexistência: quem rejeita, exceções legítimas e proteção contra contorno', async () => {
    await c.query('begin'); await c.query(ins());
    const dup = ins({hospede_id: HOSP.externo, tipo_cliente: 'externo'});
    await c.query('savepoint s'); let e = await c.query(dup).catch(x => x); await c.query('rollback to savepoint s');
    assert.equal(e.code, '23505'); assert.equal(e.constraint, IDX.legado, 'com os dois índices, o legado (criado antes) é o que dispara primeiro');
    await c.query('rollback');
    // I01 SOZINHO (legado removido somente nesta transação desfeita): posição ocupada por reserva ou bloqueio
    const sozinho = async (existente, nova) => {
        await c.query('begin'); await c.query(semLegado); await c.query(existente);
        await c.query('savepoint s'); const r = await c.query(nova).catch(x => x); await c.query('rollback to savepoint s'); await c.query('rollback'); return r;
    };
    for (const [ex, nv] of [[ins(), ins({hospede_id: HOSP.externo, tipo_cliente: 'externo'})], [ins(), ins(BLOQ)], [ins(BLOQ), ins()], [ins(BLOQ), ins({...BLOQ, natureza: 'bloqueio_automatico'})]]) {
        const r = await sozinho(ex, nv); assert.equal(r.code, '23505'); assert.equal(r.constraint, IDX.i01);
    }
    // exceções legítimas (I01 sozinho): cancelada não ocupa; room service fora da grade; linha sem cliente; outra posição/data/base
    for (const nv of [ins({hospede_id: HOSP.externo, tipo_cliente: 'externo', cancelado_em: '2027-01-01T00:00:00Z'}), ins({hospede_id: HOSP.roomservice, tipo_cliente: 'roomservice'}), ins(LINHA), ins({posicao: 1}), ins({data: '2027-01-11'}), ins({original_base: '20:30'})]) {
        assert.ok(!((await sozinho(ins(), nv)) instanceof Error), nv);
    }
    // duas linhas vazias na mesma posição convivem; a linha vazia não ocupa a posição de uma reserva nem de um bloqueio
    assert.ok(!((await sozinho(ins(LINHA), ins(LINHA))) instanceof Error));
    assert.ok(!((await sozinho(ins(LINHA), ins())) instanceof Error));
    // contorno: bloqueio disfarçado de linha vazia é rejeitado pela CHECK antes de chegar ao índice
    const r = await sozinho(ins(), ins({...LINHA, bloqueado: 'true'})); assert.equal(r.code, '23514'); assert.equal(r.constraint, 'reservas_linha_sem_cliente_check');
    assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 0);
});

test('09 I09 (ocupação efetiva de mesa física): semântica E-10 e índices I03/I10 em uso representativo', async () => {
    const at = (o = {}) => ins({...ATEND, ...o});
    const rodar = async (...sqls) => { await c.query('begin'); let r = null; for (const s of sqls) { await c.query('savepoint s'); r = await c.query(s).catch(x => x); if (r instanceof Error) { await c.query('rollback to savepoint s'); break; } } await c.query('rollback'); return r; };
    // atribuição antecipada (sem início) da mesma mesa para várias reservas futuras: aceita
    assert.ok(!(await rodar(ins({mesa_identificador: '1'}), ins({mesa_identificador: '1', posicao: 1}), ins({mesa_identificador: '1', data: '2027-01-12'})) instanceof Error));
    // dois atendimentos simultâneos na mesma mesa: o segundo é rejeitado (mesma data e datas distintas)
    let e = await rodar(at(), at({posicao: 1})); assert.equal(e.code, '23505'); assert.equal(e.constraint, IDX.i09);
    e = await rodar(at(), at({data: '2027-01-11', posicao: 0})); assert.equal(e.code, '23505'); assert.equal(e.constraint, IDX.i09, 'independe da data');
    e = await rodar(at({inicio_mesa: '2027-01-10T23:30:00-03:00'}), at({data: '2027-01-11', inicio_mesa: '2027-01-11T00:10:00-03:00'})); assert.equal(e.constraint, IDX.i09, 'virada da meia-noite');
    // atendimento encerrado libera a mesa
    assert.ok(!(await rodar(at({fim_mesa: '2027-01-10T22:00:00Z'}), at({posicao: 1})) instanceof Error));
    assert.ok(!(await rodar(at(), `update public.reservas set fim_mesa='2027-01-10T22:00:00Z'`, at({posicao: 1})) instanceof Error));
    // cancelada logicamente não ocupa; mesas distintas; mesa não atribuída não é compartilhada
    assert.ok(!(await rodar(at({cancelado_em: '2027-01-10T21:00:00Z'}), at({posicao: 1})) instanceof Error));
    assert.ok(!(await rodar(at(), at({posicao: 1, mesa_identificador: '2'})) instanceof Error));
    assert.ok(!(await rodar(at({mesa_identificador: null}), at({mesa_identificador: null, posicao: 1})) instanceof Error), 'sem mesa atribuída');
    // ROOM e room service não participam
    assert.ok(!(await rodar(at({mesa_identificador: 'ROOM'}), at({mesa_identificador: 'ROOM', posicao: 1})) instanceof Error), 'ROOM');
    const rs = {hospede_id: HOSP.roomservice, tipo_cliente: 'roomservice'};
    assert.ok(!(await rodar(at(rs), at({...rs, posicao: 1})) instanceof Error), 'room service (fora da grade; gatilho legado)');
    // I03/I10: planos representativos com enable_seqscan=off (tabela sintética pequena; não se exige o otimizador em produção)
    await c.query('begin'); await c.query(ins()); await c.query(at({posicao: 1}));
    await c.query('set local enable_seqscan = off');
    const plano = async s => JSON.stringify((await q(`explain (format json) ${s}`))[0]['QUERY PLAN']);
    assert.match(await plano(`select 1 from public.reservas where data='2027-01-10' and status_recepcao='aguardando' and cancelado_em is null`), /reservas_i03_data_status/);
    assert.match(await plano(`select 1 from public.reservas where data='2027-01-10' and inicio_mesa is not null and fim_mesa is null`), /reservas_i10_em_andamento/);
    await c.query('rollback');
});

test('10 concorrência estrutural: conexões independentes disputam I09 e I01; no máximo uma confirmação, estado final comprovado', async () => {
    await limpar();
    const c2 = await H.conectar(banco, 's2-3c-b', {instrucaoMs: 60000, travaMs: 10000});
    const esperarBloqueio = async () => { for (let i = 0; i < 200; i++) { if ((await q(`select count(*)::int n from pg_stat_activity where wait_event_type='Lock' and datname=current_database()`))[0].n > 0) return; await new Promise(r => setTimeout(r, 25)); } assert.fail('a segunda transação não ficou bloqueada (sem condição observável em 5 s)'); };
    try {
        // A: a primeira confirma → a segunda (bloqueada no índice) é rejeitada com 23505 no I09, mesmo em outra data
        await c.query('begin'); await c.query(ins({...ATEND}));
        await c2.query('begin');
        const segunda = c2.query(ins({...ATEND, data: '2027-01-11', posicao: 3})).then(() => null, e => e);
        await esperarBloqueio(); await c.query('commit');
        const e = await segunda; await c2.query('rollback');
        assert.equal(e?.code, '23505'); assert.equal(e.constraint, IDX.i09);
        assert.equal((await q(`select count(*)::int n from public.reservas where inicio_mesa is not null and fim_mesa is null and mesa_identificador='1'`))[0].n, 1);
        await limpar();
        // B: a primeira desfaz → a segunda prossegue e confirma
        await c.query('begin'); await c.query(ins({...ATEND}));
        await c2.query('begin');
        const seg2 = c2.query(ins({...ATEND, data: '2027-01-11', posicao: 3})).then(() => null, e => e);
        await esperarBloqueio(); await c.query('rollback');
        assert.equal(await seg2, null); await c2.query('commit');
        assert.deepEqual((await q(`select data::text d from public.reservas`)).map(r => r.d), ['2027-01-11']);
        await limpar();
        // C: I01 — mesma posição ativa disputada por duas transações: no máximo uma confirmação
        await c.query('begin'); await c.query(ins());
        await c2.query('begin');
        const seg3 = c2.query(ins({hospede_id: HOSP.externo, tipo_cliente: 'externo'})).then(() => null, e => e);
        await esperarBloqueio(); await c.query('commit');
        const e3 = await seg3; await c2.query('rollback');
        assert.equal(e3?.code, '23505'); assert.ok([IDX.legado, IDX.i01].includes(e3.constraint));
        assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 1);
        await limpar();
        // D: disparo simultâneo (sem coordenação de transações): exatamente um sucesso
        const rs = await Promise.allSettled([c.query(ins({...ATEND, posicao: 0})), c2.query(ins({...ATEND, posicao: 1}))]);
        assert.equal(rs.filter(r => r.status === 'fulfilled').length, 1);
        assert.equal(rs.find(r => r.status === 'rejected').reason.constraint, IDX.i09);
        assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 1);
    } finally { try { await c2.query('rollback'); } catch {} try { await c2.end(); } catch {} await limpar(); }
});

test('11 regressão: só o escopo autorizado mudou; legado, gatilhos, funções, vistas, políticas e privilégios intactos', async () => {
    const depois = await retrato();
    const nomesNovos = new Set(CHECKS);
    const antes = snapAntes.constraints.filter(k => k.conname !== 'reservas_hospede_id_fkey');
    const agora = depois.constraints.filter(k => !nomesNovos.has(k.conname) && k.conname !== 'reservas_hospede_id_fkey');
    assert.deepEqual(agora, antes, 'constraints preservadas (inclusive as 10 da S2.3b)');
    const fkAntes = snapAntes.constraints.find(k => k.conname === 'reservas_hospede_id_fkey').d, fkDepois = depois.constraints.find(k => k.conname === 'reservas_hospede_id_fkey').d;
    assert.equal(fkDepois, fkAntes + ' ON DELETE RESTRICT');
    assert.deepEqual(depois.indices.filter(i => !INDICES.includes(i.indexname)), snapAntes.indices, 'índices legados intactos');
    assert.deepEqual(depois.colunas, snapAntes.colunas);
    assert.deepEqual(depois.gatilhos, snapAntes.gatilhos); assert.deepEqual(depois.funcoes, snapAntes.funcoes);
    assert.deepEqual(depois.vistas, snapAntes.vistas); assert.deepEqual(depois.politicas, snapAntes.politicas); assert.deepEqual(depois.rls, snapAntes.rls);
    assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
    assert.equal((await q(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname ~* '(g01|g02|g07|g11|f14|f19|f31|no_show)'`))[0].n, 0);
});

test('12 reconstrução limpa: a cadeia de 26 migrations reproduz o retrato final em um segundo banco independente', async () => {
    const final1 = await retrato();
    const b2 = await H.iniciarBanco(); let c2;
    try {
        c2 = await H.conectar(b2, 's2-3c-2', {instrucaoMs: 60000, travaMs: 10000});
        await c2.query(STUBS); await c2.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
        for (const f of [...MIGRADAS, ...NOVAS]) await aplicar(f, c2);
        await c2.query(`insert into public.hospedes (id, nome, tipo, apto) values
          ('${HOSP.hospede}','SINTETICO HOSPEDE','hospede','101'), ('${HOSP.externo}','SINTETICO EXTERNO','externo',null), ('${HOSP.roomservice}','SINTETICO ROOMSERVICE','roomservice','202')`);
        const salvo = c; c = c2;
        try { assert.deepEqual(await retrato(), final1); } finally { c = salvo; }
    } finally { try { await c2?.end(); } catch {} assert.equal(H.encerrarBanco(b2).comprovada, true); }
});
