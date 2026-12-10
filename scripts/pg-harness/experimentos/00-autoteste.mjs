// Autotestes do próprio harness: prova que as ferramentas de sincronização, timeouts e isolamento funcionam.
import * as H from '../harness.mjs';

export const experimentos = [
{
    id: 'H0-1-versao-e-isolamento', titulo: 'PostgreSQL 17, rede interna, sem portas publicadas, privilégios reduzidos',
    requisito: 'PostgreSQL 17 por digest; ambiente efêmero e isolado',
    async executar(ctx) {
        const {assert, banco, observador} = ctx;
        const v = (await observador.query(`select current_setting('server_version_num')::int as n`)).rows[0].n;
        assert.ok(v >= 170000 && v < 180000, 'servidor deve ser PostgreSQL 17.x, veio ' + v);
        assert.match(H.IMAGEM.imagem, /@sha256:[0-9a-f]{64}$/);
        const iso = H.inspecionarIsolamento(banco);
        ctx.ev('isolamento', iso);
        assert.deepEqual(iso, {redeInterna: true, portasPublicadas: 0, usuarioDocker: true, capacidadesRemovidas: true, semNovosPrivilegios: true});
        ctx.negativo('um contêiner na rede padrão NÃO seria considerado interno', !H.inspecionarIsolamento({...banco, rede: 'bridge'}).redeInterna);
    }
},
{
    id: 'H0-2-barreira-detecta-espera', titulo: 'Barreira por condição detecta espera por lock e conclusão sem tempo fixo',
    requisito: 'Barreiras determinísticas',
    async executar(ctx) {
        const {assert, observador} = ctx;
        const a = await ctx.conectar('A'), b = await ctx.conectar('B');
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-01-01']);
        await b.query('begin');
        const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, ['2099-01-01']));
        const espera = await H.esperarBloqueio(observador, b, pb);
        ctx.ev('B bloqueado', {wait_event: espera});
        assert.equal(espera, 'advisory');
        assert.equal(pb.fim, false);
        await a.query('commit');
        await pb.p; assert.equal(pb.ok, true);
        await b.query('commit');
        // sem lock concorrente a barreira informa 'concluida'
        const pc = H.liquidar(b.query('select 1'));
        assert.equal(await H.estadoDe(observador, b, pc), 'concluida');
        // negativo: se ninguém bloqueia, esperarBloqueio reclama
        const pd = H.liquidar(b.query('select 2'));
        let reclamou = false;
        try { await H.esperarBloqueio(observador, b, pd); } catch { reclamou = true; }
        ctx.negativo('esperarBloqueio acusa quando não há espera', reclamou);
    }
},
{
    id: 'H0-3-timeouts', titulo: 'Timeouts de trava, de instrução, de teste e de barreira efetivos',
    requisito: 'Timeouts por conexão, teste e execução',
    async executar(ctx) {
        const {assert, observador} = ctx;
        const cfg = (await (await ctx.conectar('cfg')).query(`select current_setting('lock_timeout') lt, current_setting('statement_timeout') st, current_setting('idle_in_transaction_session_timeout') it`)).rows[0];
        ctx.ev('configuração padrão por conexão', cfg);
        assert.deepEqual(cfg, {lt: '5s', st: '10s', it: '20s'});
        const a = await ctx.conectar('A'), b = await ctx.conectar('B', {travaMs: 300});
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-01-02']);
        await b.query('begin');
        const e1 = await b.query(H.SQL_TRAVAR_DATA, ['2099-01-02']).then(() => null, e => e);
        assert.equal(e1?.code, '55P03', 'lock_timeout deve abortar a espera');
        ctx.ev('lock_timeout por conexão', {codigo: e1.code});
        await b.query('rollback');
        const b2 = await ctx.conectar('B2', {instrucaoMs: 300});
        const e2 = await b2.query('select pg_sleep(5)').then(() => null, e => e);
        assert.equal(e2?.code, '57014', 'statement_timeout deve abortar');
        ctx.ev('statement_timeout por conexão', {codigo: e2.code});
        await a.query('rollback');
        // timeout de teste: promessa que nunca termina
        const e3 = await H.comTimeout(new Promise(() => {}), 150, 'nunca termina').then(() => null, e => e);
        assert.match(e3?.message || '', /Tempo esgotado/);
        // barreira com prazo curto expira em vez de travar
        const c = await ctx.conectar('C'); const d = await ctx.conectar('D');
        await c.query('begin'); const pd = H.liquidar(d.query('select pg_sleep(0.4)'));
        let expirou = false;
        try { await H.esperarBloqueio(observador, d, pd, 100); } catch (e) { expirou = /Barreira expirou|deveria esperar/.test(e.message); }
        await pd.p; await c.query('rollback');
        ctx.negativo('barreira com prazo curto não trava para sempre', expirou);
    }
},
{
    id: 'H0-4-limpeza-de-backends', titulo: 'Encerramento do teste termina backends presos e remove o esquema',
    requisito: 'Limpeza garantida, inclusive após falhas',
    async executar(ctx) {
        const {assert, observador} = ctx;
        const a = await ctx.conectar('A'); const b = await ctx.conectar('B');
        await a.query('begin'); await a.query(H.SQL_TRAVAR_DATA, ['2099-01-03']);
        await b.query('begin'); const pb = H.liquidar(b.query(H.SQL_TRAVAR_DATA, ['2099-01-03']));
        await H.esperarBloqueio(observador, b, pb);
        await ctx.encerrar(); // simula o caminho de falha: backends presos são terminados
        await pb.p;
        assert.equal(pb.ok, false, 'consulta presa deve ter sido interrompida');
        const n = (await observador.query(`select count(*)::int n from pg_stat_activity where application_name like $1`, [ctx.id + ':%'])).rows[0].n;
        ctx.ev('consulta presa interrompida', {codigo: pb.erro.code ?? null});
        assert.equal(n, 0);
        // negativo: uma limpeza que só fecha clientes (sem terminar backends) deixaria o backend preso
        const x = await ctx.conectar('X'), y = await ctx.conectar('Y');
        await x.query('begin'); await x.query(H.SQL_TRAVAR_DATA, ['2099-01-04']);
        await y.query('begin'); const py = H.liquidar(y.query(H.SQL_TRAVAR_DATA, ['2099-01-04']));
        await H.esperarBloqueio(observador, y, py);
        const ainda = (await observador.query('select count(*)::int n from pg_stat_activity where pid = $1', [y.pid])).rows[0].n;
        ctx.negativo('sem terminar backends o backend preso continua vivo após o "fim" do teste', ainda === 1 && !py.fim);
    }
}
];
