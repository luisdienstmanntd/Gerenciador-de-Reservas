-- S2.3a / T09 perfis_funcionario (EEP 5.9): tabela FECHADA desde a criação (RLS ligada, sem política, sem privilégio de API).
-- Sem F10, sem carga de funcionários (E-08), sem autoelevação. Escrita futura só por proprietário/administração.
do $$
begin
  if to_regclass('auth.users') is null then
    raise exception 'S2.3a T09: auth.users ausente (pré-requisito da FK)';
  end if;
end $$;

create table public.perfis_funcionario (
  user_id uuid primary key references auth.users (id) on delete restrict,
  perfil text not null,
  nome_exibicao text not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint perfis_funcionario_perfil_check check (perfil in ('recepcao', 'osteria', 'financeiro', 'gerencia')),
  constraint perfis_funcionario_nome_exibicao_check check (btrim(nome_exibicao) <> '')
);

alter table public.perfis_funcionario enable row level security;
revoke all on table public.perfis_funcionario from public, anon, authenticated, service_role;

do $$
declare c pg_class%rowtype; n bigint;
begin
  select * into c from pg_class where oid = 'public.perfis_funcionario'::regclass;
  if not c.relrowsecurity then raise exception 'S2.3a T09: RLS não habilitada'; end if;
  select count(*) into n from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
   where a.grantee <> c.relowner;   -- PUBLIC é grantee 0; qualquer papel de API também
  if n > 0 then raise exception 'S2.3a T09: tabela deveria nascer fechada, mas há % concessão(ões) a não-proprietários', n; end if;
  if exists (select 1 from pg_policy where polrelid = c.oid) then
    raise exception 'S2.3a T09: política inesperada na tabela fechada';
  end if;
end $$;
