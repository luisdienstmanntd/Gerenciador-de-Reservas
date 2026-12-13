// F2.1b.2b — captura do catálogo nominal de um PostgreSQL descartável após replay COMPLETO.
// Mesma forma e mesmos atributos da coleta hospedada da F2.1b.1 (só o que existe nos dois lados é comparável).
// Este módulo só emite consultas de catálogo (somente leitura); nunca executa SQL de migration nem SQL histórico.

/** Categorias comparáveis, na ordem canônica, com a chave de identidade e os atributos comparados. */
export const CATEGORIAS = Object.freeze({
    tabelas: { chave: ['nome'], atributos: ['rls', 'rls_forcada'] },
    colunas: { chave: ['tabela', 'coluna'], atributos: ['tipo', 'udt', 'nula', 'ordem'] },
    constraints: { chave: ['tabela', 'nome'], atributos: ['tipo', 'validada'] },
    indices: { chave: ['tabela', 'nome'], atributos: ['unico', 'primario', 'valido'] },
    funcoes: { chave: ['nome', 'argumentos'], atributos: ['retorno', 'security_definer'] },
    triggers: { chave: ['tabela', 'nome'], atributos: ['estado'] },
    views: { chave: ['nome'], atributos: ['opcoes'] },
    politicas: { chave: ['tabela', 'nome'], atributos: ['comando', 'permissiva'] },
    grants: { chave: ['tabela', 'papel', 'privilegio'], atributos: [] },
    extensoes: { chave: ['nome'], atributos: ['versao'] },
    realtime: { chave: ['publicacao', 'schema', 'tabela'], atributos: [] },
});

/** O que a coleta hospedada da F2.1b.1 NÃO coletou (e que, portanto, não é comparado). */
export const ATRIBUTOS_NAO_COLETADOS = Object.freeze({
    tabelas: ['proprietario', 'tablespace', 'comentarios', 'particionamento', 'tabelas de outros schemas'],
    colunas: ['valor padrao', 'expressao gerada', 'identidade', 'collation', 'comentarios'],
    constraints: ['definicao (colunas, expressao CHECK, tabela referenciada, acoes ON DELETE/UPDATE)', 'deferrability'],
    indices: ['definicao (colunas, metodo, predicado, expressoes)', 'tablespace'],
    funcoes: ['corpo', 'linguagem', 'volatilidade', 'privilegio EXECUTE', 'proprietario', 'search_path configurado'],
    triggers: ['funcao executada', 'evento/momento', 'condicao WHEN'],
    views: ['definicao da consulta', 'colunas', 'proprietario', 'privilegios'],
    politicas: ['papeis', 'predicado USING', 'predicado WITH CHECK'],
    grants: ['privilegios de colunas', 'privilegios de funcoes, sequencias e schemas', 'papeis fora de anon/authenticated/PUBLIC', 'default privileges'],
    extensoes: ['schema da extensao', 'extensoes de vault foram excluidas da coleta'],
    realtime: ['colunas/filtros da publicacao', 'tabelas de outros schemas'],
});

/**
 * Consulta única, em transação somente leitura, espelhando a forma da coleta F2.1b.1 (chaves e tipos).
 * `dependencias_stub` é um bloco EXTRA, só do replay: objetos locais que dependem de objetos criados pelos stubs.
 */
export const CONSULTA_CATALOGO = `select json_build_object(
'postgresql', current_setting('server_version'),
'tabelas', (select coalesce(json_agg(json_build_object('nome', c.relname, 'rls', c.relrowsecurity, 'rls_forcada', c.relforcerowsecurity) order by c.relname), '[]'::json) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('r', 'p')),
'colunas', (select coalesce(json_agg(json_build_object('tabela', c.table_name, 'coluna', c.column_name, 'tipo', c.data_type, 'udt', c.udt_name, 'nula', c.is_nullable, 'ordem', c.ordinal_position) order by c.table_name, c.ordinal_position), '[]'::json) from information_schema.columns c where c.table_schema = 'public'),
'constraints', (select coalesce(json_agg(json_build_object('tabela', r.relname, 'nome', c.conname, 'tipo', c.contype, 'validada', c.convalidated) order by r.relname, c.conname), '[]'::json) from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace where n.nspname = 'public'),
'indices', (select coalesce(json_agg(json_build_object('tabela', t.relname, 'nome', i.relname, 'unico', x.indisunique, 'primario', x.indisprimary, 'valido', x.indisvalid) order by t.relname, i.relname), '[]'::json) from pg_index x join pg_class t on t.oid = x.indrelid join pg_class i on i.oid = x.indexrelid join pg_namespace n on n.oid = t.relnamespace where n.nspname = 'public'),
'funcoes', (select coalesce(json_agg(json_build_object('nome', p.proname, 'argumentos', pg_get_function_identity_arguments(p.oid), 'retorno', pg_get_function_result(p.oid), 'security_definer', p.prosecdef) order by p.proname, p.oid), '[]'::json) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'),
'triggers', (select coalesce(json_agg(json_build_object('tabela', c.relname, 'nome', t.tgname, 'estado', t.tgenabled) order by c.relname, t.tgname), '[]'::json) from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and not t.tgisinternal),
'views', (select coalesce(json_agg(json_build_object('nome', c.relname, 'opcoes', c.reloptions) order by c.relname), '[]'::json) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('v', 'm')),
'politicas', (select coalesce(json_agg(json_build_object('tabela', tablename, 'nome', policyname, 'comando', cmd, 'permissiva', permissive) order by tablename, policyname), '[]'::json) from pg_policies where schemaname = 'public'),
'grants', (select coalesce(json_agg(json_build_object('tabela', table_name, 'papel', grantee, 'privilegio', privilege_type) order by table_name, grantee, privilege_type), '[]'::json) from information_schema.role_table_grants where table_schema = 'public' and grantee in ('anon', 'authenticated', 'PUBLIC')),
'extensoes', (select coalesce(json_agg(json_build_object('nome', extname, 'versao', extversion) order by extname), '[]'::json) from pg_extension where extname not ilike '%vault%'),
'realtime', (select coalesce(json_agg(json_build_object('publicacao', pubname, 'schema', schemaname, 'tabela', tablename) order by pubname, schemaname, tablename), '[]'::json) from pg_publication_tables where schemaname = 'public'),
'dependencias_stub', json_build_object(
  'constraints', (select coalesce(json_agg(json_build_object('tabela', r.relname, 'nome', c.conname) order by r.relname, c.conname), '[]'::json) from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace join pg_class f on f.oid = c.confrelid join pg_namespace fn on fn.oid = f.relnamespace where n.nspname = 'public' and c.contype = 'f' and fn.nspname <> 'public'),
  'funcoes', (select coalesce(json_agg(json_build_object('nome', p.proname, 'argumentos', pg_get_function_identity_arguments(p.oid)) order by p.proname, p.oid), '[]'::json) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc ~* '(^|[^a-z0-9_])(auth|extensions)\\.'),
  'politicas', (select coalesce(json_agg(json_build_object('tabela', tablename, 'nome', policyname) order by tablename, policyname), '[]'::json) from pg_policies where schemaname = 'public' and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~* '(^|[^a-z0-9_])(auth|extensions)\\.'),
  'views', (select coalesce(json_agg(json_build_object('nome', c.relname) order by c.relname), '[]'::json) from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind in ('v', 'm') and pg_get_viewdef(c.oid) ~* '(^|[^a-z0-9_])(auth|extensions)\\.'),
  'colunas', (select coalesce(json_agg(json_build_object('tabela', c.relname, 'coluna', a.attname) order by c.relname, a.attnum), '[]'::json) from pg_attrdef d join pg_class c on c.oid = d.adrelid join pg_namespace n on n.oid = c.relnamespace join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum where n.nspname = 'public' and pg_get_expr(d.adbin, d.adrelid) ~* '(^|[^a-z0-9_])(auth|extensions)\\.')
)
) as catalogo`;

export class CapturaRecusada extends Error {
    constructor(motivo) { super('captura recusada: ' + motivo); this.name = 'CapturaRecusada'; this.motivo = motivo; }
}

/**
 * Captura o catálogo na conexão `c` (a mesma do replay) DENTRO de uma transação somente leitura.
 * Recusa se o replay não estiver completo: `progresso.replayCompleto === true` e todas as migrations 'aplicada'.
 * Projetada para ser usada como `onAntesDaLimpeza` do replay compartilhado; o resultado fica em `progresso.catalogo`.
 */
export async function capturarCatalogo(c, progresso) {
    const migs = progresso?.migrations;
    if (!progresso || progresso.replayCompleto !== true || !Array.isArray(migs) || migs.length === 0 || !migs.every(m => m.resultado === 'aplicada')) {
        throw new CapturaRecusada('replay incompleto ou vazio');
    }
    await c.query('begin transaction read only');
    try {
        const r = await c.query(CONSULTA_CATALOGO);
        progresso.catalogo = r.rows[0].catalogo;
    } finally {
        await c.query('rollback');
    }
    return progresso.catalogo;
}
