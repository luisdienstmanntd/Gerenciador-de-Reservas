// Corridas reais: última posição, restauração × inserção, conversão sem janela e sem bypass, rollback integral.
// O índice único usado é o DDL REAL extraído da migration do repositório (ver modelos.mjs).
import * as H from '../harness.mjs';
import {criarGuarda, criarReservasExp, criarRetidas, HOSPEDE} from '../modelos.mjs';

const ativas = (obs, schema, D) => obs.query(`select count(*)::int n from ${schema}.reservas_exp where data = $1 and cancelado_em is null`, [D]).then(r => r.rows[0].n);
const livre = (c, D, cap) => c.query(`select p from generate_series(0, $2 - 1) p where not exists
    (select 1 from reservas_exp where data = $1 and original_base = '20:00' and posicao = p and cancelado_em is null) order by p limit 1`, [D, cap]).then(r => r.rows[0]?.p ?? null);
const inserir = (c, D, p) => c.query(`insert into reservas_exp (data, original_base, posicao, hospede_id) values ($1, '20:00', $2, $3)`, [D, p, HOSPEDE]);

export const experimentos = [
{
    id: 'C-1-ultima-posicao', titulo: 'Duas criações disputam a última posição: com lock o perdedor recebe "indisponível" limpo',
    requisito: 'Concorrência pela última posição disponível; rollback do perdedor sem efeitos',
    async executar(ctx) {
        const {assert, observador, schema} = ctx;
        const ddl = await ctx.conectar('ddl'); await criarReservasExp(ddl);
        ctx.ev('índice real usado', {ddl: (await import('../modelos.mjs')).ddlIndiceReal().replace(/\s+/g, ' ')});
        const cenario = async (D, {lock, indice}) => {
            if (!indice) { await ddl.query('drop index if exists reservas_exp_posicao_ativa_unica'); }
            const a = await ctx.conectar('A' + D), b = await ctx.conectar('B' + D);
            const r = {a: null, b: null};
            await a.query('begin'); await b.query('begin');
            if (lock) {
                await H.travarDatas(a, [D]);
                const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, [D]));
                r.espera = await H.esperarBloqueio(observador, b, pb);
                const pa = await livre(a, D, 1); await inserir(a, D, pa); await a.query('commit'); r.a = 'criada';
                await pb.p;
                const pbl = await livre(b, D, 1);
                r.b = pbl === null ? 'indisponivel' : 'criada';
                if (pbl !== null) await inserir(b, D, pbl);
                await b.query('commit');
            } else {
                const pa = await livre(a, D, 1), pbl = await livre(b, D, 1);   // ambos decidem com a mesma foto
                await inserir(a, D, pa); await a.query('commit'); r.a = 'criada';
                try { await inserir(b, D, pbl); await b.query('commit'); r.b = 'criada'; }
                catch (e) { r.b = 'erro:' + e.code; await b.query('rollback'); }
            }
            r.linhas = await ativas(observador, schema, D);
            return r;
        };
        const ok = await cenario('2099-09-01', {lock: true, indice: true});
        ctx.ev('com lock + índice', ok);
        assert.deepEqual([ok.a, ok.b, ok.linhas, ok.espera], ['criada', 'indisponivel', 1, 'advisory']);
        const semLock = await cenario('2099-09-02', {lock: false, indice: true});
        ctx.ev('sem lock, com índice (última defesa)', semLock);
        assert.equal(semLock.linhas, 1, 'o índice real impede duplicidade');
        ctx.negativo('sem lock o perdedor recebe erro bruto (23505) em vez de "indisponível"', semLock.b === 'erro:23505');
        const nada = await cenario('2099-09-03', {lock: false, indice: false});
        ctx.ev('sem lock e sem índice', nada);
        ctx.negativo('sem lock e sem índice a última posição é vendida duas vezes', nada.linhas === 2);
    }
},
{
    id: 'C-2-restauracao-vs-insercao', titulo: 'Restauração de reserva cancelada concorrendo com nova inserção na mesma posição',
    requisito: 'Restauração de reserva concorrendo com nova inserção',
    async executar(ctx) {
        const {assert, observador, schema} = ctx;
        const ddl = await ctx.conectar('ddl'); await criarReservasExp(ddl);
        const semear = async D => (await ddl.query(`insert into reservas_exp (data, original_base, posicao, hospede_id, cancelado_em) values ($1, '20:00', 0, $2, now()) returning id`, [D, HOSPEDE])).rows[0].id;
        // (i) só o índice: restauração aberta; inserção espera o resultado e depois falha com 23505
        let D = '2099-09-11'; const id1 = await semear(D);
        const a = await ctx.conectar('A1'), b = await ctx.conectar('B1');
        await a.query('begin'); await a.query('update reservas_exp set cancelado_em = null where id = $1', [id1]);
        await b.query('begin'); const pb = H.liquidar(inserir(b, D, 0));
        const espera = await H.esperarBloqueio(observador, b, pb);
        await a.query('commit'); await pb.p; await b.query('rollback');
        ctx.ev('índice apenas', {esperaDaInsercao: espera, codigoDaInsercao: pb.erro?.code, ativas: await ativas(observador, schema, D)});
        assert.equal(espera, 'transactionid'); assert.equal(pb.erro?.code, '23505'); assert.equal(await ativas(observador, schema, D), 1);
        // (ii) ordem inversa: a inserção confirma primeiro e a restauração falha
        D = '2099-09-12'; const id2 = await semear(D);
        await inserir(ddl, D, 0);
        const e = await ddl.query('update reservas_exp set cancelado_em = null where id = $1', [id2]).then(() => null, x => x);
        ctx.ev('inserção primeiro', {codigoDaRestauracao: e?.code});
        assert.equal(e?.code, '23505');
        // (iii) com o protocolo (lock + checagem), os dois recebem resposta limpa, sem exceção
        D = '2099-09-13'; const id3 = await semear(D);
        const r = await ctx.conectar('R'), n = await ctx.conectar('N');
        await r.query('begin'); await H.travarDatas(r, [D]);
        await n.query('begin'); const pn = H.liquidar(n.query(H.SQL_TRAVAR_DATA, [D]));
        await H.esperarBloqueio(observador, n, pn);
        const livreR = await livre(r, D, 1);
        if (livreR === 0) await r.query('update reservas_exp set cancelado_em = null where id = $1', [id3]);
        await r.query('commit'); await pn.p;
        const livreN = await livre(n, D, 1);
        const resN = livreN === null ? 'indisponivel' : 'criada';
        await n.query('commit');
        ctx.ev('protocolo com lock', {restauracao: livreR === 0 ? 'restaurada' : 'conflito', nova: resN});
        assert.equal(resN, 'indisponivel'); assert.equal(await ativas(observador, schema, D), 1);
        // negativo: sem índice nem lock, os dois ficam ativos
        await ddl.query('drop index reservas_exp_posicao_ativa_unica');
        D = '2099-09-14'; const id4 = await semear(D);
        await ddl.query('update reservas_exp set cancelado_em = null where id = $1', [id4]); await inserir(ddl, D, 0);
        ctx.negativo('sem índice nem lock restauração e nova reserva coexistem na mesma posição', (await ativas(observador, schema, D)) === 2);
    }
},
{
    id: 'C-3-conversao-sem-janela-e-rollback', titulo: 'Conversão retenção → reserva: mesma transação, sem janela livre, sem bypass, rollback integral',
    requisito: 'Rollback integral; conversão sem janela de disponibilidade; site × recepção',
    async executar(ctx) {
        const {assert, observador, schema} = ctx;
        const ddl = await ctx.conectar('ddl');
        await criarReservasExp(ddl); await criarRetidas(ddl);
        await ddl.query(`create table reserva_publica_exp (id text primary key, estado text not null, versao int not null, reserva_id bigint)`);
        await criarGuarda(ddl);
        const preparar = async (D, id) => {
            await observador.query(`insert into ${schema}.linha_retida (data, original_base, posicao, retencao, janela)
                values ($1, '20:00', 0, $2, tstzrange(clock_timestamp() - interval '1 minute', clock_timestamp() + interval '1 hour'))`, [D, id]);
            await observador.query(`insert into ${schema}.reserva_publica_exp values ($1, 'retida', 1, null)`, [id]);
        };
        const estado = async id => (await observador.query(`select p.estado, p.versao, p.reserva_id,
            (select upper(janela) > clock_timestamp() from ${schema}.linha_retida where retencao = p.id) as "janelaAberta",
            (select count(*)::int from ${schema}.reservas_exp) as reservas from ${schema}.reserva_publica_exp p where p.id = $1`, [id])).rows[0];
        const converter = async (c, D, id, {falhaNoFim}) => {
            await c.query('begin'); await H.travarDatas(c, [D]);
            await c.query(`update linha_retida set janela = tstzrange(lower(janela), clock_timestamp()) where retencao = $1 and janela @> clock_timestamp()`, [id]);
            const rid = (await c.query(`insert into reservas_exp (data, original_base, posicao, hospede_id) values ($1, '20:00', 0, $2) returning id`, [D, HOSPEDE])).rows[0].id;
            if (falhaNoFim) await c.query('select 1/0');
            await c.query(`update reserva_publica_exp set estado = 'confirmada', versao = versao + 1, reserva_id = $2 where id = $1`, [id, rid]);
        };
        // 1) recepção não passa por cima de retenção ativa (e não há bypass por variável de sessão)
        const D = '2099-10-01'; await preparar(D, 'R1');
        const rec = await ctx.conectar('recepcao');
        const e1 = await inserir(rec, D, 0).then(() => null, e => e);
        await rec.query(`set osteria.bypass = 'on'`);
        const e2 = await inserir(rec, D, 0).then(() => null, e => e);
        ctx.ev('recepção durante retenção', {codigo: e1?.code, comVariavelDeBypass: e2?.code});
        assert.equal(e1?.code, 'RE001'); assert.equal(e2?.code, 'RE001');
        // 2) rollback integral quando um passo posterior falha
        const f = await ctx.conectar('falha');
        const falhou = await converter(f, D, 'R1', {falhaNoFim: true}).then(() => null, e => e);
        await f.query('rollback');
        const apos = await estado('R1');
        ctx.ev('após falha e rollback', apos);
        assert.equal(falhou?.code, '22012'); assert.deepEqual([apos.estado, apos.versao, apos.janelaAberta, apos.reservas], ['retida', 1, true, 0]);
        // 3) conversão com sucesso: observador não vê estado intermediário; recepção concorrente espera e depois é recusada por posição ocupada
        const c = await ctx.conectar('conv'), r2 = await ctx.conectar('recepcao2');
        await converter(c, D, 'R1', {falhaNoFim: false});
        const durante = await estado('R1');
        assert.deepEqual([durante.estado, durante.janelaAberta, durante.reservas], ['retida', true, 0], 'antes do commit nada é visível');
        await r2.query('begin'); const pr = H.liquidar(inserir(r2, D, 0));
        const espera = await H.esperarBloqueio(observador, r2, pr);
        await c.query('commit'); await pr.p; await r2.query('rollback');
        const fim = await estado('R1');
        ctx.ev('conversão confirmada', {duranteAntesDoCommit: durante, esperaDaRecepcao: espera, recepcaoAposCommit: pr.erro?.code, final: fim});
        assert.equal(espera, 'advisory');
        assert.equal(pr.erro?.code, '23505', 'após o commit a posição pertence à reserva definitiva (sem janela livre)');
        assert.deepEqual([fim.estado, fim.versao, fim.janelaAberta, fim.reservas], ['confirmada', 2, false, 1]);
        // negativos
        const D2 = '2099-10-02'; await preparar(D2, 'R2');
        await ddl.query('alter table reservas_exp disable trigger trg_guarda');
        const furou = await inserir(rec, D2, 0).then(() => true, () => false);
        await ddl.query('alter table reservas_exp enable trigger trg_guarda');
        ctx.negativo('sem o gatilho a recepção grava sobre posição retida', furou);
        const D3 = '2099-10-03'; await preparar(D3, 'R3');
        const semTx = await ctx.conectar('semtx');                       // implementação sem transação (autocommit)
        await semTx.query(`update linha_retida set janela = tstzrange(lower(janela), clock_timestamp()) where retencao = 'R3'`);
        await inserir(semTx, D3, 0);
        await semTx.query('select 1/0').catch(() => {});
        const parcial = await estado('R3');
        ctx.negativo('sem transação a falha deixa janela encerrada e reserva criada com a retenção ainda "retida"', parcial.estado === 'retida' && parcial.janelaAberta === false);
    }
}
];
