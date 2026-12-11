// T2: unicidade com expiração sem now() em índice; reutilização de linhas expiradas; histórico preservado.
import {criarRetidas, reter} from '../modelos.mjs';

async function sobrepostaRejeitada(ctx, variante, rotulo) {
    const c = await ctx.conectar('c-' + rotulo);
    await c.query('drop table if exists linha_retida');
    await criarRetidas(c, variante);
    const a = await reter(c, {retencao: 'A', deMin: 0, ateMin: 10});
    const b = await reter(c, {retencao: 'B', deMin: 5, ateMin: 15});   // sobrepõe A
    await c.query('drop table linha_retida');
    return {a, b};
}

export const experimentos = [
{
    id: 'T2-1-exclusao-por-janela', titulo: 'Restrição de exclusão (posição × janela) rejeita retenções sobrepostas',
    requisito: 'Exclusão por janela temporal',
    async executar(ctx) {
        const {assert} = ctx;
        const ok = await sobrepostaRejeitada(ctx, 'correta', 'ok');
        ctx.ev('retenção A / sobreposta B', ok);
        assert.equal(ok.a, null);
        assert.equal(ok.b, '23P01', 'sobreposição deve violar a exclusão (23P01)');
        const c = await ctx.conectar('dif'); await criarRetidas(c);
        assert.equal(await reter(c, {retencao: 'A', deMin: 0, ateMin: 10}), null);
        assert.equal(await reter(c, {retencao: 'B', posicao: 2, deMin: 5, ateMin: 15}), null, 'outra posição não conflita');
        assert.equal(await reter(c, {retencao: 'C', data: '2099-03-02', deMin: 5, ateMin: 15}), null, 'outra data não conflita');
        assert.equal(await reter(c, {retencao: 'D', base: '19:00', deMin: 5, ateMin: 15}), null, 'outro horário-base não conflita');
        const neg = await sobrepostaRejeitada(ctx, 'sem-restricao', 'sem');
        ctx.negativo('implementação sem restrição aceita retenção sobreposta', neg.b === null);
    }
},
{
    id: 'T2-2-reuso-de-expiradas', titulo: 'Linha expirada é reutilizada sem varredor; intervalo semiaberto não conflita',
    requisito: 'Reutilização de linhas expiradas',
    async executar(ctx) {
        const {assert} = ctx;
        const c = await ctx.conectar('c'); await criarRetidas(c);
        assert.equal(await reter(c, {retencao: 'A', deMin: 0, ateMin: 10}), null);
        assert.equal(await reter(c, {retencao: 'B', deMin: 10, ateMin: 20}), null, 'começar exatamente no fim da anterior é permitido');
        assert.equal(await reter(c, {retencao: 'C', deMin: 9, ateMin: 12}), '23P01', 'começar antes do fim da anterior é recusado');
        ctx.ev('reuso após expirar sem DELETE', {linhas: (await c.query('select count(*)::int n from linha_retida')).rows[0].n});
        // evidência T2: predicado de índice não pode usar now()
        const e = await c.query(`create index nao_pode on linha_retida (data) where upper(janela) > now()`).then(() => null, x => x);
        ctx.ev('índice parcial com now()', {codigo: e?.code, mensagem: e?.message});
        assert.equal(e?.code, '42P17');
        // negativo: unicidade simples por posição não deixa reutilizar a linha expirada
        const u = await ctx.conectar('u'); await u.query('drop table if exists linha_retida'); await criarRetidas(u, 'unico-simples');
        await reter(u, {retencao: 'A', deMin: 0, ateMin: 10});
        const legit = await reter(u, {retencao: 'B', deMin: 10, ateMin: 20});
        ctx.negativo('unicidade simples por posição impede reutilizar linha expirada', legit === '23505');
    }
},
{
    id: 'T2-3-historico-preservado', titulo: 'Histórico de retenções permanece; janelas nunca se sobrepõem',
    requisito: 'Preservação de histórico',
    async executar(ctx) {
        const {assert} = ctx;
        const c = await ctx.conectar('c'); await criarRetidas(c);
        await reter(c, {retencao: 'A', deMin: 0, ateMin: 10});
        await reter(c, {retencao: 'B', deMin: 10, ateMin: 30});
        // desistência/conversão encerra a janela (encurta) em vez de apagar
        await c.query(`update linha_retida set janela = tstzrange(lower(janela), lower(janela) + interval '5 min') where retencao = 'B'`);
        assert.equal(await reter(c, {retencao: 'C', deMin: 15, ateMin: 25}), null, 'após encerrar B, a posição volta a ficar livre');
        const n = (await c.query('select count(*)::int n from linha_retida')).rows[0].n;
        const sobre = (await c.query(`select count(*)::int n from linha_retida x join linha_retida y on x.id < y.id
            and (x.data, x.original_base, x.posicao) = (y.data, y.original_base, y.posicao) and x.janela && y.janela`)).rows[0].n;
        ctx.ev('histórico', {linhas: n, paresSobrepostos: sobre});
        assert.equal(n, 3); assert.equal(sobre, 0);
        // negativo: limpeza por DELETE (varredor) perde o histórico
        const v = await ctx.conectar('v'); await v.query('drop table linha_retida'); await criarRetidas(v);
        await reter(v, {retencao: 'A', deMin: 0, ateMin: 10});
        await v.query(`delete from linha_retida where upper(janela) <= $1::timestamptz + interval '10 min'`, ['2099-03-01 20:00:00+00']);
        await reter(v, {retencao: 'B', deMin: 10, ateMin: 20});
        const restou = (await v.query('select count(*)::int n from linha_retida')).rows[0].n;
        ctx.negativo('varredor que apaga expiradas perde histórico (1 de 2 retenções)', restou < 2);
    }
},
{
    id: 'T2-4-uma-retencao-ativa-por-contato', titulo: 'Uma retenção ativa por contato (HMAC), reutilizável após expirar',
    requisito: 'D4 (unicidade por contato) pela mesma técnica',
    async executar(ctx) {
        const {assert} = ctx;
        const c = await ctx.conectar('c');
        await c.query(`create table reserva_publica_exp (id bigserial primary key, contato_hmac text not null, janela tstzrange not null,
            exclude using gist (contato_hmac with =, janela with &&))`);
        const ins = async (h, de, ate) => c.query(`insert into reserva_publica_exp (contato_hmac, janela)
            values ($1, tstzrange('2099-03-01 20:00+00'::timestamptz + make_interval(mins => $2), '2099-03-01 20:00+00'::timestamptz + make_interval(mins => $3)))`, [h, de, ate]).then(() => null, e => e.code);
        assert.equal(await ins('h1', 0, 10), null);
        assert.equal(await ins('h1', 5, 15), '23P01', 'mesmo contato com retenção ativa');
        assert.equal(await ins('h2', 5, 15), null, 'outro contato');
        assert.equal(await ins('h1', 10, 20), null, 'mesmo contato após expirar');
        ctx.ev('regra por contato', {ok: true});
        // negativo: sem a restrição o mesmo contato acumula retenções ativas
        await c.query('create table sem_restricao (id bigserial primary key, contato_hmac text not null, janela tstzrange not null)');
        for (const [de, ate] of [[0, 10], [5, 15]]) await c.query(`insert into sem_restricao (contato_hmac, janela) values ('h1', tstzrange('2099-03-01 20:00+00'::timestamptz + make_interval(mins => $1), '2099-03-01 20:00+00'::timestamptz + make_interval(mins => $2)))`, [de, ate]);
        const ativas = (await c.query(`select count(*)::int n from sem_restricao x where x.janela @> '2099-03-01 20:07+00'::timestamptz`)).rows[0].n;
        ctx.negativo('sem restrição o mesmo contato mantém 2 retenções ativas simultâneas', ativas === 2);
    }
}
];
