// T6: o gatilho por posição NÃO basta para operações com várias gravações, várias datas ou mudança de capacidade.
import * as H from '../harness.mjs';
import {criarGuarda, criarReservasExp, criarRetidas, HOSPEDE} from '../modelos.mjs';

async function preparar(ctx) {
    const ddl = await ctx.conectar('ddl');
    await criarReservasExp(ddl); await criarRetidas(ddl); await criarGuarda(ddl);
    await ddl.query(`create table config_exp (data date primary key, linhas_extras int not null)`);
    return ddl;
}
const reter = (obs, schema, D, p) => obs.query(`insert into ${schema}.linha_retida (data, original_base, posicao, retencao, janela)
    values ($1, '20:00', $2::int, 'R' || $2::text, tstzrange(clock_timestamp() - interval '1 minute', clock_timestamp() + interval '1 hour'))`, [D, p]);
const bloquear = (c, D, p) => c.query(`insert into reservas_exp (data, original_base, posicao, bloqueado) values ($1, '20:00', $2, true)`, [D, p]);

export const experimentos = [
{
    id: 'T6-1-varias-gravacoes', titulo: 'Bloqueio em lote sem transação fica pela metade; função transacional com lock é tudo-ou-nada',
    requisito: 'Gatilho por posição não garante operações com múltiplas gravações',
    async executar(ctx) {
        const {assert, observador, schema} = ctx;
        await preparar(ctx);
        const D = '2099-11-01', E = '2099-11-02';
        await reter(observador, schema, D, 2); await reter(observador, schema, E, 2);       // retenção na 3ª posição do lote
        const lote = async (c, dia, transacional) => {
            try {
                if (transacional) { await c.query('begin'); await H.travarDatas(c, [dia]); }
                for (const p of [0, 1, 2]) await bloquear(c, dia, p);
                if (transacional) await c.query('commit');
                return null;
            } catch (e) { if (transacional) await c.query('rollback'); return e.code; }
        };
        const c = await ctx.conectar('lote');
        const tx = await lote(c, D, true);
        const nTx = (await observador.query(`select count(*)::int n from ${schema}.reservas_exp where data = $1`, [D])).rows[0].n;
        ctx.ev('lote transacional', {erro: tx, linhasGravadas: nTx});
        assert.equal(tx, 'RE001'); assert.equal(nTx, 0, 'tudo ou nada');
        const sem = await lote(c, E, false);
        const nSem = (await observador.query(`select count(*)::int n from ${schema}.reservas_exp where data = $1`, [E])).rows[0].n;
        ctx.ev('lote com gravações independentes (modelo atual do app)', {erro: sem, linhasGravadas: nSem});
        ctx.negativo('gravações independentes deixam o lote pela metade (2 de 3 linhas) apesar do gatilho', sem === 'RE001' && nSem === 2);
    }
},
{
    id: 'T6-2-varias-datas', titulo: 'Gatilho trava só a data de destino: movimentações cruzadas entre duas datas geram deadlock; pré-lock ordenado evita',
    requisito: 'Gatilho por posição não garante operações com múltiplas datas; ordenação determinística',
    async executar(ctx) {
        const {assert, observador} = ctx;
        const ddl = await preparar(ctx);
        const D1 = '2099-11-11', D2 = '2099-11-12';
        const sem = async (c, d, p) => (await c.query(`insert into reservas_exp (data, original_base, posicao, hospede_id) values ($1, '20:00', $2, $3) returning id`, [d, p, HOSPEDE])).rows[0].id;
        const rodar = async (prelock, base) => {
            const ids = [await sem(ddl, D1, base + 0), await sem(ddl, D2, base + 1), await sem(ddl, D2, base + 2), await sem(ddl, D1, base + 3)]; // r1,r2 de A; r3,r4 de B
            const mover = (c, id, d, p) => H.liquidar(c.query('update reservas_exp set data = $2, posicao = $3 where id = $1', [id, d, p]));
            const a = await ctx.conectar('A' + base), b = await ctx.conectar('B' + base);
            await a.query('begin'); await b.query('begin');
            if (prelock) await H.travarDatas(a, [D2, D1]);                       // A pré-trava as duas datas em ordem crescente
            const a1 = mover(a, ids[0], D2, base + 10); await a1.p; if (!a1.ok) throw a1.erro;   // A: D1→D2 (gatilho trava D2)
            let b1p;
            if (prelock) { b1p = H.liquidar(H.travarDatas(b, [D1, D2])); } else { b1p = mover(b, ids[2], D1, base + 12); } // B: pré-trava (espera) ou D2→D1 (gatilho trava D1)
            const estadoB = await H.estadoDe(observador, b, b1p);
            const r = {deadlocks: 0, estadoB};
            if (estadoB === 'concluida') {
                const a2 = mover(a, ids[1], D1, base + 11); await H.esperarBloqueio(observador, a, a2);   // A precisa de D1 (de B)
                const b2 = mover(b, ids[3], D2, base + 13);                                               // B precisa de D2 (de A) → ciclo
                await Promise.race([a2.p, b2.p]);
                for (const [c, p] of [[a, a2], [b, b2]]) if (p.fim && !p.ok && p.erro.code === '40P01') { r.deadlocks++; await c.query('rollback'); }
                await Promise.all([a2.p, b2.p]);
                for (const [c, p] of [[a, a2], [b, b2]]) if (p.ok) await c.query('commit');
            } else {
                const a2 = mover(a, ids[1], D1, base + 11); await a2.p; if (!a2.ok) throw a2.erro;
                await a.query('commit'); await b1p.p; if (!b1p.ok) throw b1p.erro;
                for (const [id, d, p] of [[ids[2], D1, base + 12], [ids[3], D2, base + 13]]) { const m = mover(b, id, d, p); await m.p; if (!m.ok) throw m.erro; }
                await b.query('commit');
            }
            return r;
        };
        const so = await rodar(false, 100);
        ctx.ev('apenas o gatilho', so);
        ctx.negativo('com apenas o gatilho, movimentações cruzadas entre duas datas entram em deadlock', so.deadlocks === 1);
        const pre = await rodar(true, 200);
        ctx.ev('pré-lock ordenado + gatilho', pre);
        assert.equal(pre.deadlocks, 0); assert.equal(pre.estadoB, 'esperando');
    }
},
{
    id: 'T6-3-capacidade', titulo: 'Reduzir linhas extras não passa pelo gatilho de posição; confirmação precisa revalidar a capacidade',
    requisito: 'Gatilho por posição não cobre mudança de capacidade (config)',
    async executar(ctx) {
        const {assert, observador, schema} = ctx;
        const ddl = await preparar(ctx);
        const D = '2099-11-21';
        await ddl.query('insert into config_exp values ($1, 1)', [D]);                // 3 linhas base + 1 extra
        await reter(observador, schema, D, 3);                                       // retenção na linha extra (posição 3)
        const e = await ddl.query('update config_exp set linhas_extras = 0 where data = $1', [D]).then(() => null, x => x);
        ctx.ev('reduzir linhas extras com retenção ativa na extra', {erro: e?.code ?? null});
        assert.equal(e, null, 'nenhum gatilho de reservas enxerga a mudança de configuração');
        const confirmar = async (c, pos) => {                                         // protocolo: lock, revalida capacidade, só então converte
            await c.query('begin'); await H.travarDatas(c, [D]);
            const cap = (await c.query('select 3 + linhas_extras as n from config_exp where data = $1', [D])).rows[0].n;
            const r = pos < cap ? 'confirmada' : 'sem_linha_na_confirmacao';
            await c.query(r === 'confirmada' ? 'commit' : 'rollback');
            return r;
        };
        const c = await ctx.conectar('conf');
        assert.equal(await confirmar(c, 3), 'sem_linha_na_confirmacao');
        ctx.negativo('confirmar sem revalidar capacidade aceitaria a posição 3 já inexistente', 3 >= (await c.query('select 3 + linhas_extras as n from config_exp where data = $1', [D])).rows[0].n);
    }
}
];
