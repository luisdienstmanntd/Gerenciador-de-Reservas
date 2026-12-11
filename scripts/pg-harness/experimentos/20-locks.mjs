// T3/T5: locks por data, ordenação determinística, deadlock, visibilidade após espera.
import * as H from '../harness.mjs';
import {duasTransacoes} from '../modelos.mjs';

function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const SEMENTE = 20261210;

export const experimentos = [
{
    id: 'T3-1-lock-por-data', titulo: 'Lock por data serializa a mesma data e não bloqueia outra data',
    requisito: 'Locks por data',
    async executar(ctx) {
        const {assert, observador} = ctx;
        await (await ctx.conectar('ddl')).query('create table ordem (seq bigserial primary key, quem text)');
        const a = await ctx.conectar('A'), b = await ctx.conectar('B'), c = await ctx.conectar('C');
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-05-01']); await a.query(`insert into ordem(quem) values ('A')`);
        await b.query('begin');
        const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, ['2099-05-01']));
        ctx.ev('B espera', {wait_event: await H.esperarBloqueio(observador, b, pb)});
        await c.query('begin'); await c.query(H.SQL_TRAVAR_DATA, ['2099-05-02']); await c.query('commit'); // outra data: não espera
        ctx.ev('C (outra data) concluiu enquanto B esperava', {bAindaEsperando: !pb.fim});
        assert.equal(pb.fim, false);
        await a.query('commit');
        await pb.p; assert.ok(pb.ok);
        await b.query(`insert into ordem(quem) values ('B')`); await b.query('commit');
        const quem = (await observador.query('select quem from exp_t3_1_lock_por_data.ordem order by seq')).rows.map(r => r.quem);
        assert.deepEqual(quem, ['A', 'B']);
        // negativo: sem lock, B não espera
        const d = await ctx.conectar('D'); await d.query('begin');
        const pd = H.liquidar(d.query('select 1'));
        ctx.negativo('implementação sem lock não faz B esperar', (await H.estadoDe(observador, d, pd)) === 'concluida');
        await d.query('rollback');
    }
},
{
    id: 'T3-2-ordem-deterministica', titulo: 'Travar datas em ordem crescente evita deadlock (roteiro + estresse com semente fixa)',
    requisito: 'Ordenação determinística de locks',
    async executar(ctx) {
        const {assert} = ctx;
        const ok = await duasTransacoes(ctx, true, 'ord');
        ctx.ev('ordenada', ok);
        assert.equal(ok.deadlocks, 0); assert.equal(ok.primeiroEstadoDeB, 'esperando'); assert.equal(ok.concluiram.length, 2);
        const ruim = await duasTransacoes(ctx, false, 'naive');
        ctx.ev('sem ordenação', ruim);
        ctx.negativo('ordem inversa entre transações produz deadlock', ruim.deadlocks === 1);
        // estresse: 6 conexões x 12 operações, subconjuntos aleatórios (semente fixa) de 4 datas
        const datas = ['2099-06-01', '2099-06-02', '2099-06-03', '2099-06-04'];
        const rnd = mulberry32(SEMENTE);
        const clientes = []; for (let i = 0; i < 6; i++) clientes.push(await ctx.conectar('E' + i));
        let feitas = 0, deadlocks = 0;
        await Promise.all(clientes.map(async cl => {
            for (let k = 0; k < 12; k++) {
                const n = 1 + Math.floor(rnd() * 4), pool = [...datas].sort(() => rnd() - 0.5).slice(0, n); // ordem embaralhada
                try { await cl.query('begin'); await H.travarDatas(cl, pool); await cl.query('commit'); feitas++; }
                catch (e) { if (e.code === '40P01') deadlocks++; try { await cl.query('rollback'); } catch {} }
            }
        }));
        ctx.ev('estresse', {semente: SEMENTE, operacoes: feitas, deadlocks});
        assert.equal(deadlocks, 0); assert.equal(feitas, 72);
    }
},
{
    id: 'T3-3-deteccao-de-deadlock', titulo: 'Deadlock é detectado (40P01), a vítima desfaz e a outra conclui; nova tentativa é segura',
    requisito: 'Detecção de deadlocks',
    async executar(ctx) {
        const {assert} = ctx;
        const r = await duasTransacoes(ctx, false, 'dl');
        ctx.ev('resultado', r);
        assert.equal(r.deadlocks, 1); assert.equal(r.concluiram.length, 1);
        assert.notEqual(r.vitima, r.concluiram[0]);
        // nova tentativa da vítima, agora com a ordem do protocolo, conclui
        const v = await ctx.conectar('retry');
        await v.query('begin'); await H.travarDatas(v, ['2099-04-02', '2099-04-01']); await v.query('commit');
        ctx.ev('nova tentativa da vítima concluiu', {ok: true});
        // negativo: se ninguém detectasse, a espera seria infinita; lock_timeout curto é a rede de segurança
        const a = await ctx.conectar('A2'), b = await ctx.conectar('B2', {travaMs: 300});
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-04-09']); await b.query('begin');
        const e = await b.query(H.SQL_TRAVAR_DATA, ['2099-04-09']).then(() => null, x => x);
        ctx.negativo('lock_timeout impede espera infinita (55P03)', e?.code === '55P03');
    }
},
{
    id: 'T3-4-visibilidade-apos-espera', titulo: 'Em READ COMMITTED, leitura DEPOIS do lock enxerga o que o dono anterior confirmou',
    requisito: 'Visibilidade dos dados após espera pelo lock',
    async executar(ctx) {
        const {assert, observador} = ctx;
        await (await ctx.conectar('ddl')).query('create table ocup (d date, n int)');
        const tentar = async (rotulo, ordem) => {              // capacidade 1; retorna linhas ocupadas ao final
            const a = await ctx.conectar('A' + rotulo), b = await ctx.conectar('B' + rotulo);
            const D = '2099-07-0' + (rotulo === 'ok' ? 1 : rotulo === 'ruim' ? 2 : 3);
            await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, [D]);
            await b.query('begin');
            let contagem;
            if (ordem === 'ler-antes') contagem = (await b.query('select count(*)::int n from ocup where d = $1', [D])).rows[0].n; // decisão tomada antes do lock
            const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, [D]));
            await H.esperarBloqueio(observador, b, pb);
            await a.query('insert into ocup values ($1, 1)', [D]); await a.query('commit');
            await pb.p;
            if (ordem === 'travar-antes') contagem = (await b.query('select count(*)::int n from ocup where d = $1', [D])).rows[0].n;
            if (contagem < 1) await b.query('insert into ocup values ($1, 1)', [D]);
            await b.query('commit');
            return {contagemVistaPorB: contagem, linhas: (await observador.query('select count(*)::int n from exp_t3_4_visibilidade_apos_espera.ocup where d = $1', [D])).rows[0].n};
        };
        const ok = await tentar('ok', 'travar-antes');
        ctx.ev('lock e depois leitura', ok);
        assert.equal(ok.contagemVistaPorB, 1); assert.equal(ok.linhas, 1);
        const ruim = await tentar('ruim', 'ler-antes');
        ctx.ev('leitura antes do lock', ruim);
        ctx.negativo('decisão baseada em leitura anterior ao lock estoura a capacidade', ruim.linhas > 1);
        // REPEATABLE READ: o snapshot da primeira consulta não enxerga o commit do dono do lock
        const a = await ctx.conectar('Arr'), b = await ctx.conectar('Brr');
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-07-09']);
        await b.query('begin isolation level repeatable read'); await b.query('select 1');
        const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, ['2099-07-09']));
        await H.esperarBloqueio(observador, b, pb);
        await a.query(`insert into ocup values ('2099-07-09', 1)`); await a.query('commit'); await pb.p;
        const visto = (await b.query(`select count(*)::int n from ocup where d = '2099-07-09'`)).rows[0].n;
        await b.query('rollback');
        ctx.ev('REPEATABLE READ', {linhasVistasPorB: visto});
        ctx.negativo('REPEATABLE READ não enxerga o commit após a espera (protocolo exige READ COMMITTED)', visto === 0);
        assert.equal((await a.query('show transaction_isolation')).rows[0].transaction_isolation, 'read committed');
    }
}
];
