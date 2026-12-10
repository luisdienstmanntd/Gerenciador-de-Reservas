// T5: relógio autoritativo — now() é o início da transação; decisões usam o instante lido após obter o lock.
import * as H from '../harness.mjs';
import {criarRetidas} from '../modelos.mjs';

export const experimentos = [
{
    id: 'T5-1-now-vs-clock-timestamp', titulo: 'now() fica congelado no início da transação; clock_timestamp() avança após a espera',
    requisito: 'Diferença entre now() e clock_timestamp()',
    async executar(ctx) {
        const {assert, observador} = ctx;
        const a = await ctx.conectar('A'), b = await ctx.conectar('B');
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-08-01']);
        await b.query('begin');
        const antes = (await b.query('select now() n, clock_timestamp() c')).rows[0];
        const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, ['2099-08-01']));
        await H.esperarBloqueio(observador, b, pb);
        await a.query('commit'); await pb.p;
        const depois = (await b.query('select now() n, clock_timestamp() c')).rows[0];
        await b.query('commit');
        ctx.ev('relógios', {nowAntes: antes.n, nowDepois: depois.n, clockAntes: antes.c, clockDepois: depois.c});
        assert.equal(+depois.n, +antes.n, 'now() não muda dentro da transação');
        assert.ok(depois.c > antes.c, 'clock_timestamp() avança');
        ctx.negativo('após a espera, now() está atrás do instante real (decidir com now() usaria hora velha)', depois.n < depois.c);
    }
},
{
    id: 'T5-2-expiracao-durante-espera', titulo: 'Retenção expira enquanto a operação espera o lock: decisão correta só com instante lido após o lock',
    requisito: 'Expiração enquanto uma operação aguarda lock',
    async executar(ctx) {
        const {assert, observador, schema} = ctx;
        const ddl = await ctx.conectar('ddl'); await criarRetidas(ddl);
        await ddl.query(`create function osteria_agora() returns timestamptz language sql volatile as 'select clock_timestamp()'`);
        const decidir = async (rotulo, expr) => {
            const D = '2099-08-1' + (expr === 'osteria_agora()' ? 1 : 2);
            const a = await ctx.conectar('A' + rotulo), b = await ctx.conectar('B' + rotulo);
            await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, [D]);
            await b.query('begin');
            const inicioTx = (await b.query('select now() as n')).rows[0].n;
            const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, [D]));
            await H.esperarBloqueio(observador, b, pb);
            const expira = (await observador.query(`insert into ${schema}.linha_retida (data, original_base, posicao, retencao, janela)
                values ($1, '20:00', 1, $2, tstzrange(clock_timestamp() - interval '1 minute', clock_timestamp() + interval '250 milliseconds')) returning upper(janela) as e`, [D, rotulo])).rows[0].e;
            assert.ok(inicioTx < expira, 'no início da transação de B a retenção ainda era válida');
            await H.esperarCondicao(observador, 'select clock_timestamp() > $1::timestamptz as ok', [expira]); // a expiração ocorre durante a espera de B
            await a.query('commit'); await pb.p;
            const r = (await b.query(`select exists (select 1 from linha_retida where data = $1 and posicao = 1 and janela @> ${expr}) as retida`, [D])).rows[0].retida;
            await b.query('commit');
            return r;
        };
        const correta = await decidir('ok', 'osteria_agora()');
        ctx.ev('decisão com osteria_agora() (clock_timestamp após o lock)', {retida: correta});
        assert.equal(correta, false, 'a posição deve ser vista como livre');
        const errada = await decidir('ruim', 'now()');
        ctx.ev('decisão com now() (início da transação)', {retida: errada});
        ctx.negativo('decidir com now() enxerga retenção já expirada como ativa', errada === true);
    }
}
];
