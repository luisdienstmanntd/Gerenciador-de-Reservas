// S2.3b — testes de banco da estrutura T03 (reservas): natureza, tipo_cliente, status de recepção, versão e vínculo de auditoria.
// Reutiliza o harness F4.0 sem modificá-lo: PostgreSQL 17 descartável (rede interna, sem portas, dados sintéticos).
// Escopo: estrutura e CHECKs declarativos. NÃO comprova derivação por funções futuras (F02/G02, G01, F14, F19/F31, J01), nem
// índices I01/I03/I09/I10 (S2.3c), nem segurança definitiva (X-01..X-11 abertas). Uso: npm run test:s2-3b
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
const sha = b => createHash('sha256').update(b).digest('hex');
const MANIFESTO_24 = JSON.parse(readFileSync(new URL('docs/S2.3a-manifesto-cadeia.json', RAIZ), 'utf8'));
const MIGRADAS = MANIFESTO_24.migrations.map(m => m.arquivo);           // 20 históricas + 4 da S2.3a (integradas)
const NOVAS = readdirSync(DIR).filter(f => /^20261215\d+_s2_3b_.*\.sql$/.test(f)).sort();
const NOVAS_COLUNAS = ['natureza', 'tipo_cliente', 'status_recepcao', 'no_show_em', 'obs_atendimento', 'versao', 'ultima_operacao_id'];
const H_ = {hospede: '11111111-1111-1111-1111-000000000001', externo: '11111111-1111-1111-1111-000000000002', roomservice: '11111111-1111-1111-1111-000000000005'};
const ORIGEM = '33333333-3333-3333-3333-000000000001';
let banco, c, snapAntes, defaultAclAntes;

async function aplicar(f, c_ = c) {
    const sql = readFileSync(new URL(f, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return c_.query(sql);
    await c_.query('begin'); try { await c_.query(sql); await c_.query('commit'); } catch (e) { await c_.query('rollback'); throw e; }
}
const q = async (sql, params = []) => (await c.query(sql, params)).rows;
async function tentar(sql, params = []) {   // executa e SEMPRE desfaz; devolve o erro (ou null)
    await c.query('begin'); let erro = null;
    try { await c.query(sql, params); } catch (e) { erro = e; }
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
const semReservas = ret => ({...ret, colunas: ret.colunas.filter(x => x.table_name !== 'reservas'), constraints: ret.constraints.filter(x => x.t !== 'reservas')});
// Linha sintética: base válida de reserva real; `o` sobrescreve colunas (null explícito = NULL).
function ins(o = {}) {
    const v = {hospede_id: H_.hospede, data: '2027-01-10', horario: '20:00', original_base: '20:00', posicao: 0, natureza: 'reserva', tipo_cliente: 'hospede', ...o};
    const cols = Object.keys(v);
    return `insert into public.reservas(${cols.join(',')}) values (${cols.map(k => v[k] === null ? 'null' : `'${v[k]}'`).join(',')})`;
}
const cod = async (sql) => (await tentar(sql))?.code ?? null;

before(async () => {
    banco = await H.iniciarBanco();
    assert.deepEqual(H.inspecionarIsolamento(banco), {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
    c = await H.conectar(banco, 's2-3b', {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
    for (const f of MIGRADAS) await aplicar(f);
    defaultAclAntes = await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`);
    await c.query(`insert into public.hospedes (id, nome, tipo, apto) values
      ('${H_.hospede}','SINTETICO HOSPEDE','hospede','101'), ('${H_.externo}','SINTETICO EXTERNO','externo',null),
      ('${H_.roomservice}','SINTETICO ROOMSERVICE','roomservice','202')`);
    snapAntes = await retrato();
});
after(async () => {
    try { await c?.end(); } catch {}
    const l = H.encerrarBanco(banco);
    assert.equal(l.comprovada, true, 'limpeza não comprovada'); assert.equal(l.restantes, 0);
});

test('00 integridade: 24 migrations integradas byte a byte, manifestos e documentos congelados', () => {
    assert.equal(MIGRADAS.length, 24);
    for (const m of MANIFESTO_24.migrations) assert.equal(sha(readFileSync(new URL(m.arquivo, DIR))), m.sha256, m.arquivo);
    assert.equal(sha(MANIFESTO_24.migrations.map(m => `${m.sha256}  ${m.arquivo}`).join('\n')), '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72');
    assert.equal(MANIFESTO_24.hashConjuntoCadeia24, '56e78ed094b15a785391535051f57d7ae95a7c38527fe15de85fec52b3df1c72');
    const S22 = JSON.parse(readFileSync(new URL('docs/S2.2-manifesto-migrations.json', RAIZ), 'utf8'));
    assert.equal(sha(S22.migrations.map(m => `${sha(readFileSync(new URL(m.arquivo, DIR)))}  ${m.arquivo}`).join('\n')), '233f3343c0aae4d9c3459cf329fafcb35618121e707874b6f34be04533a53721');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-EEP.md', RAIZ))), '66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4');
    assert.equal(sha(readFileSync(new URL('docs/S2.1-rastreabilidade.md', RAIZ))), '7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c');
    assert.deepEqual(NOVAS, ['20261215120000_s2_3b_t03_reservas.sql']);
    assert.ok(NOVAS[0] > MIGRADAS.at(-1), 'identificador cronológico posterior às 24');
    // nenhuma migration nova remove/neutraliza objetos legados
    assert.doesNotMatch(readFileSync(new URL(NOVAS[0], DIR), 'utf8').replace(/--.*$/gm, ''), /\bdrop\b|\bdelete\b|\bupdate\b|\btruncate\b|rename/i);
});

test('01 fail-before: antes da migration as colunas e CHECKs novos NÃO existem; objetos legados presentes', async () => {
    assert.equal((await q(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name='reservas' and column_name = any($1)`, [NOVAS_COLUNAS]))[0].n, 0);
    for (const col of ['conflito_posicao_legado', 'fora_grade_roomservice', 'obs', 'bloqueio_origem_id', 'inicio_mesa', 'fim_mesa']) {
        assert.equal((await q(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name='reservas' and column_name=$1`, [col]))[0].n, 1, col);
    }
    assert.equal((await q(`select count(*)::int n from pg_indexes where schemaname='public' and indexname='reservas_posicao_ativa_unica'`))[0].n, 1);
    assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 0);
    // fail-before: sem a migration, uma linha classificada fora do padrão legado simplesmente não é possível
    assert.equal((await tentar(ins()))?.code, '42703');
});

test('02 pré-condições: tabela não vazia, coluna ou restrição preexistente → a migration FALHA e nada é alterado', async () => {
    const executar = async prep => {
        await c.query('begin'); let erro = null;
        try { if (prep) await c.query(prep); await c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); } catch (e) { erro = e; }
        await c.query('rollback'); return erro;
    };
    const legada = `insert into public.reservas(hospede_id,data,horario,original_base) values ('${H_.hospede}','2027-01-10','20:00','20:00')`;
    let e = await executar(legada);
    assert.match(e?.message ?? '', /S2\.3b T03.*vazia.*1 registro/);
    e = await executar(`insert into public.reservas(data,horario,original_base,bloqueado) values ('2027-01-10','20:00','20:00',true)`);
    assert.match(e?.message ?? '', /S2\.3b T03.*vazia/);                       // bloqueio legado: origem indemonstrável, não classificado
    for (const col of ['natureza text', 'versao bigint', 'no_show_em timestamptz']) {
        e = await executar(`alter table public.reservas add column ${col}`);
        assert.match(e?.message ?? '', /S2\.3b T03.*já possui coluna/);
    }
    e = await executar(`alter table public.reservas add constraint reservas_status_recepcao_check check (true)`);
    assert.match(e?.message ?? '', /S2\.3b T03.*restrição.*já existe/);
    e = await executar(`drop table public.reservas cascade`);
    assert.match(e?.message ?? '', /S2\.3b T03.*ausente/);
    assert.equal(await executar(null), null, 'estado original válido: aceita (desfeita em seguida)');
    assert.deepEqual(await retrato(), snapAntes, 'nenhuma alteração persistida');
    assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 0, 'nenhum registro criado, alterado ou removido');
});

test('03 rollback INDIVIDUAL da migration (protocolo do runner): falha induzida desfaz tudo e preserva as 24 anteriores', async () => {
    const dadosAntes = await q(`select id, nome, tipo from public.hospedes order by id`);
    const tabelasAntes = (await q(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1`)).map(r => r.relname);
    await c.query('begin'); let erro = null;
    try { await c.query(readFileSync(new URL(NOVAS[0], DIR), 'utf8')); await c.query('select 1/0'); } catch (e) { erro = e; }
    await c.query('rollback');
    assert.equal(erro?.code, '22012');
    assert.deepEqual(await retrato(), snapAntes, 'estrutura, ACL, políticas, índices, gatilhos e funções idênticos');
    assert.deepEqual(await q(`select id, nome, tipo from public.hospedes order by id`), dadosAntes);
    assert.deepEqual((await q(`select relname from pg_class where relnamespace='public'::regnamespace and relkind='r' order by 1`)).map(r => r.relname), tabelasAntes);
    assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
    for (const f of MIGRADAS) assert.equal(sha(readFileSync(new URL(f, DIR))), MANIFESTO_24.migrations.find(m => m.arquivo === f).sha256);
    await aplicar(NOVAS[0]);   // aplicação real (begin; sql; commit)
    assert.equal((await q(`select count(*)::int n from information_schema.columns where table_schema='public' and table_name='reservas' and column_name = any($1)`, [NOVAS_COLUNAS]))[0].n, 7);
});

test('04 estrutura T03: tipos, nulabilidade, padrões e restrições novas (10) validadas; sem FK nova', async () => {
    const cols = Object.fromEntries((await q(`select column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema='public' and table_name='reservas' and column_name = any($1)`, [NOVAS_COLUNAS])).map(r => [r.column_name, r]));
    assert.deepEqual([cols.natureza.data_type, cols.natureza.is_nullable, cols.natureza.column_default], ['text', 'NO', null]);
    assert.deepEqual([cols.tipo_cliente.data_type, cols.tipo_cliente.is_nullable, cols.tipo_cliente.column_default], ['text', 'YES', null]);
    assert.deepEqual([cols.status_recepcao.data_type, cols.status_recepcao.is_nullable, cols.status_recepcao.column_default], ['text', 'NO', "'aguardando'::text"]);
    assert.deepEqual([cols.no_show_em.data_type, cols.no_show_em.is_nullable], ['timestamp with time zone', 'YES']);
    assert.deepEqual([cols.obs_atendimento.data_type, cols.obs_atendimento.is_nullable], ['text', 'YES']);
    assert.deepEqual([cols.versao.data_type, cols.versao.is_nullable, cols.versao.column_default], ['bigint', 'NO', '1']);
    assert.deepEqual([cols.ultima_operacao_id.data_type, cols.ultima_operacao_id.is_nullable, cols.ultima_operacao_id.column_default], ['uuid', 'YES', null]);
    const novas = (await q(`select conname, contype, convalidated from pg_constraint where conrelid='public.reservas'::regclass order by 1`)).filter(k => !snapAntes.constraints.some(a => a.t === 'reservas' && a.conname === k.conname));
    assert.equal(novas.length, 10); for (const k of novas) { assert.equal(k.contype, 'c', k.conname); assert.equal(k.convalidated, true); }
    assert.equal((await q(`select count(*)::int n from pg_constraint where conrelid='public.reservas'::regclass and contype='f' and conkey && array(select attnum from pg_attribute where attrelid='public.reservas'::regclass and attname='ultima_operacao_id')`))[0].n, 0, 'sem FK em ultima_operacao_id');
    // sem padrão em natureza: a omissão é rejeitada (nada é classificado automaticamente) e a observação legada não é tocada
    assert.equal(await cod(`insert into public.reservas(hospede_id,data,horario,original_base,tipo_cliente) values ('${H_.hospede}','2027-01-10','20:00','20:00','hospede')`), '23502');
    assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 0);
    assert.equal(await tentar(ins({obs: 'observação legada', obs_atendimento: 'atendimento'})), null);
});

test('05 natureza e tipo_cliente: as cinco naturezas coerentes são aceitas; incoerências e valores inventados, rejeitados', async () => {
    // aceitas
    assert.equal(await tentar(ins()), null, 'reserva real');
    assert.equal(await tentar(ins({tipo_cliente: 'externo', hospede_id: H_.externo})), null);
    assert.equal(await tentar(ins({cancelado_em: '2027-01-01T00:00:00Z'})), null, 'reserva cancelada logicamente continua reserva');
    assert.equal(await tentar(ins({hospede_id: H_.roomservice, tipo_cliente: 'roomservice', fora_grade_roomservice: 'true'})), null, 'room service real');
    assert.equal(await tentar(ins({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_manual', bloqueado: 'true'})), null);
    assert.equal(await tentar(ins({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_manual', somente_hospedes: 'true'})), null, 'manual inclui somente_hospedes');
    assert.equal(await tentar(ins({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_automatico', bloqueado: 'true'})), null);
    assert.equal(await tentar(`${ins({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_manual', bloqueado: 'true'}).replace('insert into public.reservas(', 'insert into public.reservas(id,')}`.replace(/values \(/, `values ('${ORIGEM}',`) + `; ` + ins({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_derivado', bloqueado: 'true', bloqueio_origem_id: ORIGEM, posicao: 1})), null, 'bloqueio derivado exige origem');
    assert.equal(await tentar(ins({hospede_id: null, tipo_cliente: null, natureza: 'linha_sem_cliente'})), null);
    // rejeitadas
    // Quando mais de uma CHECK é violada, o PostgreSQL reporta apenas uma (ordem interna): aceita-se qualquer das listadas.
    const rej = async (o, ...restr) => { const e = await tentar(ins(o)); assert.equal(e?.code, '23514', JSON.stringify(o)); assert.ok(restr.includes(e.constraint), `${JSON.stringify(o)} → ${e.constraint}`); };
    await rej({natureza: 'inventada'}, 'reservas_natureza_check', 'reservas_tipo_cliente_natureza_check', 'reservas_natureza_reserva_check', 'reservas_natureza_bloqueio_check');
    await rej({natureza: 'bloqueio'}, 'reservas_natureza_check', 'reservas_tipo_cliente_natureza_check', 'reservas_natureza_reserva_check', 'reservas_natureza_bloqueio_check');
    await rej({tipo_cliente: 'vip'}, 'reservas_tipo_cliente_dominio_check');
    await rej({tipo_cliente: null}, 'reservas_tipo_cliente_natureza_check');                                         // reserva real sem tipo
    await rej({hospede_id: null, natureza: 'bloqueio_manual', bloqueado: 'true'}, 'reservas_tipo_cliente_natureza_check'); // bloqueio com tipo
    await rej({hospede_id: null, natureza: 'linha_sem_cliente'}, 'reservas_tipo_cliente_natureza_check');
    await rej({hospede_id: null, tipo_cliente: null}, 'reservas_natureza_reserva_check', 'reservas_tipo_cliente_natureza_check');                            // reserva sem hóspede
    await rej({bloqueado: 'true'}, 'reservas_natureza_reserva_check', 'reservas_natureza_bloqueio_check');                                               // reserva bloqueada
    await rej({somente_hospedes: 'true'}, 'reservas_natureza_reserva_check');
    await rej({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_manual'}, 'reservas_natureza_bloqueio_check'); // bloqueio sem marca
    await rej({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_derivado', bloqueado: 'true'}, 'reservas_natureza_derivado_check');   // derivado sem origem
    await rej({hospede_id: null, tipo_cliente: null, natureza: 'bloqueio_manual', bloqueado: 'true', bloqueio_origem_id: ORIGEM}, 'reservas_natureza_derivado_check');
    // limite declarado: a CHECK valida a classificação FORNECIDA; a derivação correta (snapshot de hospedes.tipo, F02/G02) não é provada aqui
    assert.equal(await tentar(ins({tipo_cliente: 'cortesia'})), null, 'snapshot divergente de hospedes.tipo ainda é aceito (G02 futura)');
    assert.equal(await tentar(ins({tipo_cliente: 'roomservice'})), null, 'equivalência com fora_grade_roomservice reservada à fatia do G02');
});

test('06 status de recepção: padrão, domínio, no-show × timestamp, atendimento iniciado e room service', async () => {
    await c.query('begin');
    await c.query(ins());
    assert.deepEqual((await q(`select status_recepcao, no_show_em, versao::int v, ultima_operacao_id from public.reservas`))[0], {status_recepcao: 'aguardando', no_show_em: null, v: 1, ultima_operacao_id: null});
    await c.query('rollback');
    const rej = async (o, restr) => { const e = await tentar(ins(o)); assert.equal(e?.code, '23514', JSON.stringify(o)); assert.equal(e.constraint, restr); };
    await rej({status_recepcao: 'faltou'}, 'reservas_status_recepcao_check');
    await rej({status_recepcao: 'no_show'}, 'reservas_no_show_em_check');                                   // no-show exige timestamp
    await rej({status_recepcao: 'aguardando', no_show_em: '2027-01-11T03:00:00Z'}, 'reservas_no_show_em_check');
    await rej({status_recepcao: 'chegou', no_show_em: '2027-01-11T03:00:00Z'}, 'reservas_no_show_em_check');
    assert.equal(await tentar(ins({status_recepcao: 'no_show', no_show_em: '2027-01-11T03:00:00Z'})), null);
    assert.equal(await tentar(ins({status_recepcao: 'chegou'})), null);
    await rej({inicio_mesa: '2027-01-10T20:05:00Z'}, 'reservas_inicio_mesa_chegou_check');                   // atendimento iniciado exige 'chegou'
    await rej({inicio_mesa: '2027-01-10T20:05:00Z', status_recepcao: 'no_show', no_show_em: '2027-01-11T03:00:00Z'}, 'reservas_inicio_mesa_chegou_check');
    assert.equal(await tentar(ins({inicio_mesa: '2027-01-10T20:05:00Z', status_recepcao: 'chegou'})), null);
    // room service: nunca no-show (R-05). O sinalizador legado é calculado pelo gatilho existente (não substituído nesta fatia).
    const rs = {hospede_id: H_.roomservice, tipo_cliente: 'roomservice'};
    await rej({...rs, status_recepcao: 'no_show', no_show_em: '2027-01-11T03:00:00Z'}, 'reservas_roomservice_no_show_check');
    assert.equal(await tentar(ins({...rs, status_recepcao: 'chegou', inicio_mesa: '2027-01-10T20:05:00Z'})), null);
    // atualização: a CHECK vale também em UPDATE (sem função de transição implementada)
    await c.query('begin'); await c.query(ins()); const e = await c.query(`update public.reservas set status_recepcao='no_show'`).catch(x => x); await c.query('rollback');
    assert.equal(e.code, '23514');
});

test('07 regressão estrutural: nada legado removido; unicidade de posição, gatilhos, funções, vistas, políticas e privilégios intactos', async () => {
    const depois = await retrato();
    assert.deepEqual(semReservas(depois), semReservas(snapAntes));
    for (const col of snapAntes.colunas.filter(x => x.table_name === 'reservas')) assert.ok(depois.colunas.some(x => JSON.stringify(x) === JSON.stringify(col)), col.column_name);
    for (const k of snapAntes.constraints.filter(x => x.t === 'reservas')) assert.ok(depois.constraints.some(x => JSON.stringify(x) === JSON.stringify(k)), k.conname);
    assert.deepEqual(depois.indices, snapAntes.indices);
    assert.deepEqual(depois.gatilhos, snapAntes.gatilhos);
    assert.deepEqual(depois.funcoes, snapAntes.funcoes);
    assert.deepEqual(depois.vistas, snapAntes.vistas);
    assert.deepEqual(depois.politicas, snapAntes.politicas);
    assert.deepEqual(depois.rls.find(x => x.relname === 'reservas'), snapAntes.rls.find(x => x.relname === 'reservas'));
    assert.deepEqual(await q(`select defaclrole::regrole::text r, defaclnamespace::regnamespace::text n, defaclacl::text a from pg_default_acl order by 1,2`), defaultAclAntes);
    // unicidade legada continua protegendo a posição; room service segue fora da grade; gatilho legado continua classificando
    await c.query('begin');
    await c.query(ins());
    await c.query('savepoint s');
    assert.equal((await c.query(ins({hospede_id: H_.externo, tipo_cliente: 'externo'})).catch(x => x)).code, '23505', 'reservas_posicao_ativa_unica preservada');
    await c.query('rollback to savepoint s');
    await c.query(ins({hospede_id: H_.roomservice, tipo_cliente: 'roomservice'}));     // mesma posição: room service fora da grade
    assert.equal((await q(`select fora_grade_roomservice f from public.reservas where hospede_id='${H_.roomservice}'`))[0].f, true, 'gatilho legado preservado');
    await c.query('rollback');
    assert.equal((await q(`select count(*)::int n from public.reservas`))[0].n, 0);
    assert.equal((await q(`select count(*)::int n from pg_proc where pronamespace='public'::regnamespace and proname ~* '(g01|g02|f19|f31|no_show|versao)'`))[0].n, 0, 'sem funções da fatia funcional/E-07');
});

test('08 reconstrução limpa: a cadeia de 25 migrations reproduz o retrato final em um segundo banco independente', async () => {
    const final1 = await retrato();
    const b2 = await H.iniciarBanco(); let c2;
    try {
        c2 = await H.conectar(b2, 's2-3b-2', {instrucaoMs: 60000, travaMs: 10000});
        await c2.query(STUBS); await c2.query(`alter default privileges in schema public grant all on tables to anon, authenticated, service_role`);
        for (const f of [...MIGRADAS, ...NOVAS]) await aplicar(f, c2);
        await c2.query(`insert into public.hospedes (id, nome, tipo, apto) values
          ('${H_.hospede}','SINTETICO HOSPEDE','hospede','101'), ('${H_.externo}','SINTETICO EXTERNO','externo',null), ('${H_.roomservice}','SINTETICO ROOMSERVICE','roomservice','202')`);
        const salvo = c; c = c2;
        try { assert.deepEqual(await retrato(), final1); } finally { c = salvo; }
    } finally { try { await c2?.end(); } catch {} assert.equal(H.encerrarBanco(b2).comprovada, true); }
});
