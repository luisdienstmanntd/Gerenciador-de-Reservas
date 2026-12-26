// S2.5 — CATÁLOGO OBSERVADO (elemento B do protocolo C04). Só lê pg_catalog; não conhece a especificação além
// das listas de papéis a sondar. Deve ser chamado DENTRO de uma transação (usa savepoint; quem chama faz rollback).
import {PAPEIS_API, PRIVILEGIOS_TABELA, SEMENTES} from './especificacao.mjs';

const ESQUEMAS = `('public','aud_interno')`;

export async function capturar(c) {
    const q = async (sql, p = []) => (await c.query(sql, p)).rows;
    await c.query(`set local search_path = ''`);
    const cat = {};
    cat.papeis = await q(`select rolname nome, rolcanlogin login, rolsuper super, rolbypassrls bypassrls,
        coalesce((select array_agg(g.rolname::text order by 1) from pg_catalog.pg_auth_members m join pg_catalog.pg_roles g on g.oid = m.roleid where m.member = r.oid), '{}') membro_de
        from pg_catalog.pg_roles r where rolname = any($1) order by 1`, [PAPEIS_API]);
    const papeis = cat.papeis.map(p => p.nome);
    cat.esquemas = await q(`select nspname nome from pg_catalog.pg_namespace where nspname !~ '^pg_' and nspname <> 'information_schema' order by 1`);
    cat.relacoes = await q(`select n.nspname esquema, c.relname nome, c.relkind tipo, c.relrowsecurity rls, c.relforcerowsecurity rls_forcada, c.relreplident identidade,
        coalesce(c.reloptions::text[], '{}') opcoes, o.rolname dono
        from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace join pg_catalog.pg_roles o on o.oid = c.relowner
        where n.nspname in ${ESQUEMAS} and c.relkind in ('r','p','v','m','S') order by 1,2`);
    cat.colunas = await q(`select n.nspname esquema, c.relname tabela, a.attname nome, pg_catalog.format_type(a.atttypid, a.atttypmod) tipo, not a.attnotnull nulo,
        pg_catalog.pg_get_expr(d.adbin, d.adrelid) padrao, a.attidentity identidade, a.attgenerated gerada, a.attnum ordem
        from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid = a.attrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace
        left join pg_catalog.pg_attrdef d on d.adrelid = c.oid and d.adnum = a.attnum
        where n.nspname in ${ESQUEMAS} and c.relkind in ('r','p','v','m') and a.attnum > 0 and not a.attisdropped order by 1,2,9`);
    cat.restricoes = await q(`select n.nspname esquema, t.relname tabela, k.conname nome, k.contype tipo, pg_catalog.pg_get_constraintdef(k.oid) def,
        k.condeferrable diferivel, k.condeferred diferida, k.convalidated validada, k.confdeltype ao_excluir, k.confupdtype ao_atualizar, k.confrelid::pg_catalog.regclass::text ref,
        (select array_agg(a.attname::text order by u.i) from unnest(k.conkey) with ordinality u(n,i) join pg_catalog.pg_attribute a on a.attrelid = k.conrelid and a.attnum = u.n) colunas,
        (select array_agg(a.attname::text order by u.i) from unnest(k.confkey) with ordinality u(n,i) join pg_catalog.pg_attribute a on a.attrelid = k.confrelid and a.attnum = u.n) ref_colunas
        from pg_catalog.pg_constraint k join pg_catalog.pg_class t on t.oid = k.conrelid join pg_catalog.pg_namespace n on n.oid = t.relnamespace
        where n.nspname in ${ESQUEMAS} and k.contype <> 't' order by 1,2,3`);
    cat.indices = await q(`select n.nspname esquema, t.relname tabela, i.relname nome, x.indisunique unico, x.indisprimary primario, x.indisvalid valido,
        (select array_agg(pg_catalog.pg_get_indexdef(x.indexrelid, k, true) || case when x.indoption[k-1] & 1 = 1 then ' desc' else '' end order by k) from generate_series(1, x.indnkeyatts) k) colunas,
        pg_catalog.pg_get_expr(x.indpred, x.indrelid) onde, exists(select 1 from pg_catalog.pg_constraint k where k.conindid = x.indexrelid) de_restricao
        from pg_catalog.pg_index x join pg_catalog.pg_class i on i.oid = x.indexrelid join pg_catalog.pg_class t on t.oid = x.indrelid join pg_catalog.pg_namespace n on n.oid = t.relnamespace
        where n.nspname in ${ESQUEMAS} order by 1,2,3`);
    cat.funcoes = await q(`select n.nspname esquema, p.proname nome,
        coalesce((select pg_catalog.string_agg(pg_catalog.format_type(t, null), ', ' order by i) from unnest(p.proargtypes) with ordinality u(t,i)), '') args,
        pg_catalog.pg_get_function_arguments(p.oid) parametros, (case when p.proretset then 'setof ' else '' end) || pg_catalog.format_type(p.prorettype, null) ret,
        p.prosecdef definer, case p.provolatile when 'v' then 'volatile' when 's' then 'stable' else 'immutable' end vol, coalesce(p.proconfig::text[], '{}') config,
        l.lanname linguagem, o.rolname dono, o.rolsuper dono_super, p.prosrc corpo, p.oid::pg_catalog.regprocedure::text assinatura,
        coalesce((select array_agg(r::text order by 1) from unnest($1::text[]) r where pg_catalog.has_function_privilege(r, p.oid, 'EXECUTE')), '{}') exec,
        exists(select 1 from pg_catalog.aclexplode(coalesce(p.proacl, pg_catalog.acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') exec_public
        from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace join pg_catalog.pg_language l on l.oid = p.prolang join pg_catalog.pg_roles o on o.oid = p.proowner
        where n.nspname in ${ESQUEMAS} order by 1,2,3`, [papeis]);
    cat.gatilhos = await q(`select n.nspname esquema, t.relname tabela, g.tgname nome,
        case when g.tgtype & 2 = 2 then 'before' when g.tgtype & 64 = 64 then 'instead' else 'after' end momento,
        array_remove(array[case when g.tgtype & 8 = 8 then 'delete' end, case when g.tgtype & 4 = 4 then 'insert' end, case when g.tgtype & 32 = 32 then 'truncate' end, case when g.tgtype & 16 = 16 then 'update' end], null) eventos,
        case when g.tgtype & 1 = 1 then 'row' else 'statement' end nivel, g.tgdeferrable diferivel, g.tginitdeferred diferido, g.tgenabled ativo, g.tgqual is not null com_condicao,
        coalesce((select array_agg(a.attname::text order by a.attname) from unnest(g.tgattr::int2[]) u(n) join pg_catalog.pg_attribute a on a.attrelid = g.tgrelid and a.attnum = u.n), '{}') colunas,
        fn.nspname funcao_esquema, p.proname funcao,
        array_remove(pg_catalog.string_to_array(pg_catalog.encode(g.tgargs, 'escape'), '\\000'), '') args
        from pg_catalog.pg_trigger g join pg_catalog.pg_class t on t.oid = g.tgrelid join pg_catalog.pg_namespace n on n.oid = t.relnamespace
        join pg_catalog.pg_proc p on p.oid = g.tgfoid join pg_catalog.pg_namespace fn on fn.oid = p.pronamespace
        where not g.tgisinternal and n.nspname in ${ESQUEMAS} order by 1,2,3`);
    cat.politicas = await q(`select schemaname esquema, tablename tabela, policyname nome, permissive, roles::text[] papeis, cmd, qual, with_check from pg_catalog.pg_policies where schemaname in ${ESQUEMAS} order by 1,2,3`);

    // Privilégios EFETIVOS (inclui herança e PUBLIC).
    cat.privilegios = [];
    for (const r of cat.relacoes) {
        const alvo = `${r.esquema}.${r.nome}`;
        const lista = r.tipo === 'S' ? ['usage', 'select', 'update'] : PRIVILEGIOS_TABELA;
        const fn = r.tipo === 'S' ? 'has_sequence_privilege' : 'has_table_privilege';
        for (const papel of papeis) {
            const tem = [];
            for (const p of lista) if ((await q(`select pg_catalog.${fn}($1,$2,$3) v`, [papel, alvo, p]))[0].v) tem.push(p);
            if (r.tipo !== 'S') for (const p of ['select', 'insert', 'update']) if (!tem.includes(p) && (await q(`select pg_catalog.has_any_column_privilege($1,$2,$3) v`, [papel, alvo, p]))[0].v) tem.push(`coluna:${p}`);
            cat.privilegios.push({relacao: alvo, papel, tem});
        }
    }
    cat.privilegiosEsquema = [];
    for (const e of cat.esquemas.filter(e => ['public', 'aud_interno'].includes(e.nome))) for (const papel of papeis) {
        const r = (await q(`select pg_catalog.has_schema_privilege($1,$2,'USAGE') usage, pg_catalog.has_schema_privilege($1,$2,'CREATE') "create"`, [papel, e.nome]))[0];
        cat.privilegiosEsquema.push({esquema: e.nome, papel, ...r});
    }
    // Privilégios padrão: medidos pelo efeito (objetos sondas criados e desfeitos por savepoint).
    await c.query('savepoint sonda');
    await c.query(`create table public.zz_sonda_t(id serial)`);
    await c.query(`create function public.zz_sonda_f() returns int language sql as 'select 1'`);
    cat.padroes = [];
    for (const papel of papeis) {
        const r = (await q(`select pg_catalog.has_table_privilege($1,'public.zz_sonda_t','select,insert,update,delete') tabela,
            pg_catalog.has_sequence_privilege($1,'public.zz_sonda_t_id_seq','usage,select,update') sequencia,
            pg_catalog.has_function_privilege($1,'public.zz_sonda_f()','EXECUTE') funcao`, [papel]))[0];
        cat.padroes.push({papel, ...r});
    }
    await c.query('rollback to savepoint sonda');

    cat.publicacoes = await q(`select pubname publicacao, schemaname esquema, tablename tabela from pg_catalog.pg_publication_tables order by 1,2,3`);
    cat.sementes = {};
    for (const s of SEMENTES) {
        await c.query('savepoint s');
        try { cat.sementes[s.id] = await q(s.sql); await c.query('release savepoint s'); }
        catch (e) { cat.sementes[s.id] = {erro: e.code}; await c.query('rollback to savepoint s'); }
    }
    cat.agendador = await q(`select extname from pg_catalog.pg_extension where extname <> 'plpgsql' order by 1`);
    return cat;
}
