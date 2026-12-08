# Como reproduzir a auditoria do Supabase hospedado (somente leitura)

Este documento substitui a dependência de relatórios privados: qualquer IA ou pessoa autorizada pode refazer a coleta e obter as mesmas evidências. Os **resultados brutos não devem ser commitados** (repositório público); guarde-os em local privado designado pelo proprietário e registre aqui só conclusões sanitizadas.

## Regras

- Projeto: o que o código do repositório usa (ver `js/core/supabaseClient.js`). Confirme a URL antes de consultar; a conta tem outros projetos que **não** pertencem a este.
- Somente leitura: execute dentro de `BEGIN READ ONLY; ... ROLLBACK;`. Nada de INSERT/UPDATE/DELETE/DDL, migration, GRANT/REVOKE ou chamada de função com efeito.
- Apenas catálogo, metadados e contagens agregadas. Não selecione e-mails, telefones, nomes, observações, JSON de eventos, hashes, tokens ou valores de segredos. No Vault, apenas permissões e contagem.
- Ferramentas aceitas: SQL Editor do painel Supabase, ou conector/ferramenta de consulta do ambiente da IA. Se a IA não tiver acesso, apresente as consultas ao proprietário.
- Configuração do Auth **não** está no banco: confira no painel (Authentication) ou pelo endpoint público de configurações do Auth; registre apenas "ligado/desligado".

## Consultas de catálogo (copie e execute)

```sql
BEGIN READ ONLY;

-- 1. Histórico de migrations aplicadas
select version, name from supabase_migrations.schema_migrations order by 1;

-- 2. Tabelas/views, RLS, dono e opções (ex.: security_invoker)
select c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity,
       pg_get_userbyid(c.relowner) dono, c.reloptions, c.relacl::text
from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','m','p','S') order by 1;

-- 3. Colunas e constraints da tabela de log (e demais)
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns where table_schema='public' order by table_name, ordinal_position;
select conrelid::regclass tbl, conname, pg_get_constraintdef(oid)
from pg_constraint where connamespace='public'::regnamespace order by 1,2;

-- 4. Políticas RLS
select tablename, policyname, roles, cmd, qual, with_check from pg_policies
where schemaname in ('public','storage','realtime') order by 1,2;

-- 5. Privilégios efetivos por perfil de API (matriz)
select r, t, has_table_privilege(r,'public.'||t,'SELECT') sel, has_table_privilege(r,'public.'||t,'INSERT') ins,
       has_table_privilege(r,'public.'||t,'UPDATE') upd, has_table_privilege(r,'public.'||t,'DELETE') del,
       has_table_privilege(r,'public.'||t,'TRUNCATE') trunc, has_table_privilege(r,'public.'||t,'TRIGGER') trg
from (values ('anon'),('authenticated'),('service_role')) a(r),
     (select tablename t from pg_tables where schemaname='public') b order by 2,1;

-- 6. Funções: SECURITY DEFINER, search_path, dono e quem pode executar
select p.proname, pg_get_function_identity_arguments(p.oid) args, p.prosecdef, p.proconfig,
       (select string_agg(coalesce(r.rolname,'PUBLIC')||':'||a.privilege_type, ',')
        from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a left join pg_roles r on r.oid=a.grantee) acl
from pg_proc p where p.pronamespace='public'::regnamespace order by 1;

-- 7. Triggers, event triggers, extensões
select c.relname, t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) from pg_trigger t
join pg_class c on c.oid=t.tgrelid where c.relnamespace='public'::regnamespace and not t.tgisinternal;
select evtname, evtevent, evtenabled, evtfoid::regproc from pg_event_trigger;
select extname, extversion from pg_extension order by 1;
select name, installed_version from pg_available_extensions where name in ('pg_cron','pg_net','supabase_vault');

-- 8. Privilégios default e sequences
select defaclrole::regrole, defaclnamespace::regnamespace, defaclobjtype, defaclacl::text from pg_default_acl;

-- 9. Realtime, Storage e Vault (apenas configuração/contagens)
select pubname, schemaname, tablename from pg_publication_tables order by 1,2,3;
select (select count(*) from storage.buckets) buckets, (select count(*) from storage.objects) objetos;
select (select count(*) from vault.secrets) segredos;  -- somente a contagem; nunca selecione valores
select r, has_schema_privilege(r,'vault','USAGE') vault_usage, has_table_privilege(r,'vault.decrypted_secrets','SELECT') vault_sel,
       has_table_privilege(r,'auth.users','SELECT') users_sel
from (values ('anon'),('authenticated')) a(r);

-- 10. Auth: somente agregados (sem e-mails, ids ou tokens)
select count(*) total, count(*) filter (where is_anonymous) anonimos,
       count(*) filter (where email_confirmed_at is not null) confirmados from auth.users;
select provider, count(*) from auth.identities group by 1;
select (select count(*) from auth.mfa_factors) mfa, (select count(*) from auth.sessions) sessoes;

-- 11. Definições de funções/views citadas pelo PR em análise (texto da definição, não dados)
-- select pg_get_functiondef('public.<funcao>'::regproc);
-- select definition from pg_views where schemaname='public' and viewname='<view>';

ROLLBACK;
```

## Consulta agregada permitida sobre o log

Somente contagens por ação/período e por existência do autor (sem ler campos do evento):

```sql
select acao, count(*), count(*) filter (where usuario_id is null) sem_autor from public.reservas_log group by 1 order by 1;
```

## Configuração do Auth (painel, somente leitura)

Anote apenas ligado/desligado ou o valor numérico: cadastro público de usuários; login anônimo; confirmação de e-mail; expiração do JWT; tempo máximo e inatividade de sessão; MFA; proteção contra senhas vazadas; política de senha; provedores externos; URLs de redirecionamento permitidas. Um GET público no endpoint de configurações do Auth do projeto também informa o estado do cadastro e dos provedores.

## O que registrar no GitHub

Conclusão por categoria, severidade, pendência e critério de aceite, em `docs/` ou no checkpoint. Não registre nomes de objetos explorados, resultados brutos, contagens de pessoas, identificadores de proteção de branch, nem comandos de exploração.
