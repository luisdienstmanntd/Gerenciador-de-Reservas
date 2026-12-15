-- S2.3d / T04–T08 (EEP 5.4–5.8): colunas, CHECKs, índices e fechamento do heartbeat nas tabelas JÁ EXISTENTES. NÃO destrutiva.
-- Preserva reservas_log (colunas/índices/gatilho legados), notificacoes.evento_reserva_id, notificacoes_reserva_unica e o gatilho
-- trg_identificar_evento_notificacao (S2-D25), políticas/privilégios das demais tabelas e a publicação supabase_realtime (P01).
-- NÃO implementa F19/F31/G08 nem qualquer função dependente de E-07; não cria funções de negócio.
-- Pré-condição (sem backfill/UPDATE/DELETE): reservas_log, config_dia e notificacoes VAZIAS (base reconstruída; E-13); config_sistema com a
-- linha única legada válida; nenhuma coluna/restrição/índice da S2.3d preexistente; objetos legados presentes.
-- Adiado: notificacoes.lido_por text[] → uuid[] (A09) — a função legada marcar_notificacao_lida grava texto; a troca de tipo a quebraria e
-- pertence à substituição de F05 (S2.3e). Também adiados: G01/G08/G13, publicação de T12, leitura de T05/T06/T12 por política (S2.4).
do $$
declare n bigint;
begin
  if to_regclass('public.reservas_log') is null or to_regclass('public.config_dia') is null or to_regclass('public.config_sistema') is null
     or to_regclass('public.notificacoes') is null or to_regclass('public.heartbeat') is null then
    raise exception 'S2.3d T04-T08: tabela legada ausente (estado inesperado)';
  end if;
  select count(*) into n from public.reservas_log;
  if n <> 0 then raise exception 'S2.3d T04: reservas_log deveria estar vazia (base reconstruída); % registro(s); nada alterado (E-13)', n; end if;
  select count(*) into n from public.config_dia;
  if n <> 0 then raise exception 'S2.3d T05: config_dia deveria estar vazia; % registro(s); nada alterado (E-13)', n; end if;
  select count(*) into n from public.notificacoes;
  if n <> 0 then raise exception 'S2.3d T07: notificacoes deveria estar vazia; % registro(s); nada alterado (E-13)', n; end if;
  select count(*) into n from public.config_sistema where id = 1 and capacidade > 0 and mesas > 0;
  if n <> 1 or (select count(*) from public.config_sistema) <> 1 then
    raise exception 'S2.3d T06: config_sistema deveria ter exatamente a linha única legada (id=1, capacidade>0, mesas>0)';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and (
        (table_name = 'reservas_log' and column_name in ('perfil', 'origem', 'execucao_id', 'transacao', 'operacao_id', 'entidade', 'entidade_id', 'estado_hash', 'motivo'))
     or (table_name = 'config_dia' and column_name in ('versao', 'atualizado_em', 'ultima_operacao_id'))
     or (table_name = 'config_sistema' and column_name in ('limite_tecnico_linhas_extras', 'versao', 'ultima_operacao_id'))
     or (table_name = 'notificacoes' and column_name in ('tipo_evento', 'resolvido_em', 'resolvido_por_id', 'resolvido_por', 'ultima_operacao_id')))) then
    raise exception 'S2.3d T04-T08: coluna da S2.3d já existe (estado inesperado)';
  end if;
  if exists (select 1 from pg_constraint where conname in ('reservas_log_origem_check', 'reservas_log_entidade_check', 'reservas_log_motivo_correcao_check',
        'reservas_log_motivo_tamanho_check', 'config_dia_linhas_extras_check', 'config_sistema_capacidade_check', 'config_sistema_mesas_check',
        'config_sistema_limite_tecnico_check', 'notificacoes_tipo_evento_check', 'notificacoes_resolucao_check')) then
    raise exception 'S2.3d T04-T08: restrição da S2.3d já existe (estado inesperado)';
  end if;
  if to_regprocedure('public.linhas_extras_validas(jsonb)') is not null
     or exists (select 1 from pg_class where relnamespace = 'public'::regnamespace and relname in ('notificacoes_i04_reserva_tipo', 'notificacoes_i06_pendentes')) then
    raise exception 'S2.3d T05/T07: função ou índice da S2.3d já existe (estado inesperado)';
  end if;
  if to_regclass('public.notificacoes_reserva_unica') is null or to_regclass('public.idx_notificacoes_reserva') is null
     or not exists (select 1 from pg_trigger where tgname = 'trg_identificar_evento_notificacao' and not tgisinternal) then
    raise exception 'S2.3d T07: estruturas legadas de notificacoes ausentes (estado inesperado)';
  end if;
  -- a lista legada de ações deve ser subconjunto da nova (o domínio só se AMPLIA)
  if not exists (select 1 from pg_constraint where conrelid = 'public.reservas_log'::regclass and conname = 'reservas_log_acao_check') then
    raise exception 'S2.3d T04: reservas_log_acao_check ausente (estado inesperado)';
  end if;
end $$;

-- ---- T04 reservas_log (EEP 5.4). Sem FK em reserva_id. Sem F31/G08.
alter table public.reservas_log
  add column perfil text,
  add column origem text not null default 'usuario',
  add column execucao_id uuid,
  add column transacao bigint not null default txid_current(),
  add column operacao_id uuid not null,
  add column entidade text not null,
  add column entidade_id text,
  add column estado_hash text,
  add column motivo text;
alter table public.reservas_log drop constraint reservas_log_acao_check;
alter table public.reservas_log
  add constraint reservas_log_acao_check check (acao in ('CRIAR', 'EDITAR', 'MOVER', 'EXCLUIR', 'DESBLOQUEAR', 'CANCELAR', 'RESTAURAR', 'RECRIAR', 'OBSERVAR', 'NOSHOW', 'CONFIG', 'LOGIN', 'LOGOUT', 'STATUS_RECEPCAO', 'ATENDIMENTO', 'MESA', 'HOSPEDE', 'NOTIFICACAO', 'CORRECAO')),
  add constraint reservas_log_origem_check check (origem in ('usuario', 'rotina', 'sistema', 'sessao_cliente')),
  add constraint reservas_log_entidade_check check (entidade in ('reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'mesas', 'notificacoes', 'operacao')),
  add constraint reservas_log_motivo_correcao_check check (acao <> 'CORRECAO' or (motivo is not null and motivo !~ '^\s*$')),
  add constraint reservas_log_motivo_tamanho_check check (motivo is null or char_length(motivo) <= 1000);

-- ---- T05 config_dia (EEP 5.5). Função auxiliar immutable/invoker (parte de T05); EXECUTE mantido (a CHECK roda com o papel do chamador).
create function public.linhas_extras_validas(p jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select p is not null and jsonb_typeof(p) = 'object' and not exists (
    select 1 from jsonb_each(p) e
     where e.key !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or jsonb_typeof(e.value) <> 'number'
        or (e.value #>> '{}') !~ '^[0-9]+$'
        or (e.value #>> '{}')::numeric > 50)
$$;
alter table public.config_dia
  add column versao bigint not null default 1,
  add column atualizado_em timestamptz not null default now(),
  add column ultima_operacao_id uuid,
  add constraint config_dia_linhas_extras_check check (public.linhas_extras_validas(linhas_extras));

-- ---- T06 config_sistema (EEP 5.6). Sem regra de negócio sobre capacidade/mesas além de > 0 (S2-D11).
alter table public.config_sistema
  add column limite_tecnico_linhas_extras int not null default 12,
  add column versao bigint not null default 1,
  add column ultima_operacao_id uuid,
  add constraint config_sistema_capacidade_check check (capacidade > 0),
  add constraint config_sistema_mesas_check check (mesas > 0),
  add constraint config_sistema_limite_tecnico_check check (limite_tecnico_linhas_extras between 1 and 50);

-- ---- T07 notificacoes (EEP 5.7). I05 (reserva_id) já existe como idx_notificacoes_reserva (mesma definição).
alter table public.notificacoes
  add column tipo_evento text not null default 'nova_reserva',
  add column resolvido_em timestamptz,
  add column resolvido_por_id uuid,
  add column resolvido_por text,
  add column ultima_operacao_id uuid,
  add constraint notificacoes_tipo_evento_check check (tipo_evento in ('nova_reserva', 'no_show', 'chegada_sem_cronometro')),
  add constraint notificacoes_resolucao_check check ((resolvido_em is null) = (resolvido_por_id is null));
create unique index notificacoes_i04_reserva_tipo on public.notificacoes (reserva_id, tipo_evento) where reserva_id is not null;
create index notificacoes_i06_pendentes on public.notificacoes (tipo_evento, criado_em desc) where resolvido_em is null;

-- ---- T08 heartbeat (EEP 5.8): sem privilégio nem política para anon/authenticated; RLS ligada.
drop policy "Qualquer um pode inserir heartbeat" on public.heartbeat;
drop policy "Qualquer um pode ver heartbeat" on public.heartbeat;
drop policy "Qualquer um pode limpar heartbeat antigo" on public.heartbeat;
alter table public.heartbeat enable row level security;
revoke all on table public.heartbeat from public, anon, authenticated;
revoke all on sequence public.heartbeat_id_seq from public, anon, authenticated;

-- Pós-condição.
do $$
declare n bigint;
begin
  select count(*) into n from pg_constraint where convalidated and conname in ('reservas_log_acao_check', 'reservas_log_origem_check', 'reservas_log_entidade_check',
    'reservas_log_motivo_correcao_check', 'reservas_log_motivo_tamanho_check', 'config_dia_linhas_extras_check', 'config_sistema_capacidade_check',
    'config_sistema_mesas_check', 'config_sistema_limite_tecnico_check', 'notificacoes_tipo_evento_check', 'notificacoes_resolucao_check');
  if n <> 11 then raise exception 'S2.3d T04-T08: esperadas 11 restrições validadas, encontradas %', n; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.heartbeat'::regclass) then raise exception 'S2.3d T08: RLS desligada'; end if;
  if exists (select 1 from pg_policy where polrelid = 'public.heartbeat'::regclass) then raise exception 'S2.3d T08: política remanescente em heartbeat'; end if;
  select count(*) into n from pg_class c, aclexplode(coalesce(c.relacl, acldefault((case c.relkind when 'S' then 'S' else 'r' end)::"char", c.relowner))) a
   where c.oid in ('public.heartbeat'::regclass, 'public.heartbeat_id_seq'::regclass) and (a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname in ('anon', 'authenticated')));
  if n <> 0 then raise exception 'S2.3d T08: privilégio remanescente de anon/authenticated/PUBLIC em heartbeat (%)', n; end if;
  if to_regclass('public.notificacoes_reserva_unica') is null or to_regclass('public.idx_notificacoes_reserva') is null then raise exception 'S2.3d T07: legado removido'; end if;
end $$;
