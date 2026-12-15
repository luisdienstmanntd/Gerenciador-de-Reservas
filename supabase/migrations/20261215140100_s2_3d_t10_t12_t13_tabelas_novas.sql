-- S2.3d / T10 execucoes_rotina, T12 sinais_realtime, T13 chaves_idempotencia (EEP 5.11, 5.13, 5.14): tabelas NOVAS, FECHADAS desde a criação
-- (RLS ligada, sem política, sem privilégio a PUBLIC/anon/authenticated/service_role), como T09/T11.
-- Sem F11/F38/F39/G12/G13, sem política de leitura (depende de perfil_atual(), F10), sem inclusão em supabase_realtime (P01; AF-08), sem FKs
-- não especificadas pela EEP, sem dados. Dependências: S2.3e (funções) e S2.4 (privilégios/RLS/prova E-07).
do $$
begin
  if to_regclass('public.execucoes_rotina') is not null or to_regclass('public.sinais_realtime') is not null or to_regclass('public.chaves_idempotencia') is not null then
    raise exception 'S2.3d T10/T12/T13: tabela já existe (estado inesperado)';
  end if;
end $$;

create table public.execucoes_rotina (
  id uuid primary key default gen_random_uuid(),
  rotina text not null,
  referencia date not null,
  tentativa int not null default 1,
  status text not null,
  token uuid not null default gen_random_uuid(),
  anterior_id uuid,
  iniciado_em timestamptz not null default now(),
  posse_ate timestamptz not null,
  concluido_em timestamptz,
  quantidade int,
  quantidade_pendencias int,
  detalhe text,
  constraint execucoes_rotina_rotina_check check (rotina in ('fechar_no_shows')),
  constraint execucoes_rotina_status_check check (status in ('em_andamento', 'concluida', 'falha', 'abandonada'))
);
create unique index execucoes_rotina_i07_ativa on public.execucoes_rotina (rotina) where status = 'em_andamento';
create index execucoes_rotina_i11_referencia on public.execucoes_rotina (rotina, referencia, iniciado_em desc);

create table public.sinais_realtime (
  chave text primary key,
  atualizado_em timestamptz not null default now()
);

create table public.chaves_idempotencia (
  escopo text not null,
  usuario_id uuid not null,
  chave uuid not null,
  conteudo_hash text not null,
  operacao_id uuid not null,
  reserva_id uuid not null,
  resultado jsonb not null,
  criado_em timestamptz not null default now(),
  constraint chaves_idempotencia_pkey primary key (escopo, usuario_id, chave),
  constraint chaves_idempotencia_escopo_check check (escopo in ('criar_reserva'))
);

alter table public.execucoes_rotina enable row level security;
alter table public.sinais_realtime enable row level security;
alter table public.chaves_idempotencia enable row level security;
revoke all on table public.execucoes_rotina, public.sinais_realtime, public.chaves_idempotencia from public, anon, authenticated, service_role;

do $$
declare t text; c pg_class%rowtype; n bigint;
begin
  foreach t in array array['execucoes_rotina', 'sinais_realtime', 'chaves_idempotencia'] loop
    select * into c from pg_class where oid = ('public.' || t)::regclass;
    if not c.relrowsecurity then raise exception 'S2.3d: RLS não habilitada em %', t; end if;
    select count(*) into n from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where a.grantee <> c.relowner;
    if n > 0 then raise exception 'S2.3d: % deveria nascer fechada, mas há % concessão(ões) a não-proprietários', t, n; end if;
    if exists (select 1 from pg_policy where polrelid = c.oid) then raise exception 'S2.3d: política inesperada em %', t; end if;
  end loop;
end $$;
