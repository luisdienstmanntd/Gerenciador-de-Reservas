-- S2.3e (2/4) — Notificações: A09 (lido_por text[] → uuid[]), F05, F06/G04 e F18 (função; G09 NÃO ativado), F33 e visibilidade por perfil.
-- NÃO destrutiva (S2-D25): o índice legado notificacoes_reserva_unica, a coluna evento_reserva_id e a função/gatilho identificar_evento_notificacao
-- são MANTIDOS. O índice legado (único por evento_reserva_id = reserva_id) impede que uma reserva tenha notificações de tipos diferentes;
-- por isso F18 (no_show após nova_reserva) NÃO é ativada: o gatilho G09 não é criado (ver docs/S2.3e-relatorio.md). Nenhum conflito é silenciado.
-- A assinatura legada marcar_notificacao_lida(uuid, text) tem o EXECUTE revogado (a estrutura permanece).
-- Atomicidade: o replay envolve esta migration em begin/commit.

do $$
begin
  if to_regprocedure('public.dia_operacional()') is null or to_regprocedure('public.perfil_atual()') is null then
    raise exception 'S2.3e (2/4): migration 1/4 ausente';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('perfil_ve_notificacao', 'ler_notificacoes', 'notificar_no_show')) then
    raise exception 'S2.3e (2/4): função da S2.3e já existe';
  end if;
  if to_regprocedure('public.marcar_notificacao_lida(uuid)') is not null then
    raise exception 'S2.3e (2/4): F05 já existe';
  end if;
  if (select format_type(a.atttypid, a.atttypmod) from pg_attribute a where a.attrelid = 'public.notificacoes'::regclass and a.attname = 'lido_por') <> 'text[]' then
    raise exception 'S2.3e (2/4): notificacoes.lido_por não é text[] (A09 já aplicada?)';
  end if;
  if exists (select 1 from public.notificacoes n, unnest(n.lido_por) e where e !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$') then
    raise exception 'S2.3e (2/4): notificacoes.lido_por contém nome livre (legado); a conversão para uuid[] não faz backfill nem descarta dados';
  end if;
  if to_regclass('public.notificacoes_reserva_unica') is null or not exists (select 1 from pg_trigger where tgname = 'trg_identificar_evento_notificacao') then
    raise exception 'S2.3e (2/4): estruturas legadas de notificacoes ausentes';
  end if;
end $$;

-- A09 ------------------------------------------------------------------------------------------------------------------------
alter table public.notificacoes alter column lido_por drop default;
alter table public.notificacoes alter column lido_por type uuid[] using lido_por::uuid[];
alter table public.notificacoes alter column lido_por set default '{}'::uuid[];

-- Visibilidade por perfil (E-05; F33 e F05 usam a MESMA regra) ----------------------------------------------------------------
create function public.perfil_ve_notificacao(p_perfil text, p_tipo text) returns boolean
language sql immutable security invoker set search_path = ''
as $$
  select case p_tipo
    when 'nova_reserva' then p_perfil in ('recepcao', 'osteria', 'gerencia')
    when 'no_show' then p_perfil in ('recepcao', 'gerencia')
    when 'chegada_sem_cronometro' then p_perfil = 'gerencia'
    else false end
$$;

-- F33 ------------------------------------------------------------------------------------------------------------------------
-- Lista explícita de colunas (sem select *); `lido` é derivado do usuário; lido_por (ids de terceiros) nunca é devolvido.
create function public.ler_notificacoes() returns jsonb[]
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_perfil text; v_res jsonb[];
begin
  v_perfil := public.perfil_atual();
  if v_uid is null or v_perfil is null then
    raise exception 'perfil ativo obrigatório' using errcode = '42501';
  end if;
  select coalesce(array_agg(jsonb_build_object(
           'id', n.id, 'texto', n.texto, 'reserva_id', n.reserva_id, 'tipo_evento', n.tipo_evento, 'criado_em', n.criado_em,
           'lido', v_uid = any (n.lido_por), 'resolvido_em', n.resolvido_em, 'resolvido_por', n.resolvido_por)
         order by n.criado_em desc, n.id), '{}'::jsonb[])
    into v_res
    from public.notificacoes n
   where public.perfil_ve_notificacao(v_perfil, n.tipo_evento);
  return v_res;
end $$;

-- F05 ------------------------------------------------------------------------------------------------------------------------
-- Identidade SOMENTE de auth.uid(); sem parâmetro de usuário. Um UPDATE atômico preserva leitores concorrentes (o filtro é reavaliado
-- sobre a versão confirmada da linha) e é idempotente. false: já lida ou inexistente. 42501: sem perfil ou notificação invisível.
create function public.marcar_notificacao_lida(p_id uuid) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare v_uid uuid := auth.uid(); v_perfil text; v_tipo text; v_lidas integer;
begin
  v_perfil := public.perfil_atual();
  if v_uid is null or v_perfil is null then
    raise exception 'perfil ativo obrigatório' using errcode = '42501';
  end if;
  select n.tipo_evento into v_tipo from public.notificacoes n where n.id = p_id;
  if not found then return false; end if;
  if not public.perfil_ve_notificacao(v_perfil, v_tipo) then
    raise exception 'notificação não visível ao perfil' using errcode = '42501';
  end if;
  update public.notificacoes n set lido_por = n.lido_por || v_uid where n.id = p_id and not (v_uid = any (n.lido_por));
  get diagnostics v_lidas = row_count;
  return v_lidas = 1;
end $$;

-- F06 / G04 (gatilho legado trg_notificar_nova_reserva reaproveitado; corpo evoluído, agora DEFINER) --------------------------
-- Reserva real, do dia operacional, não cancelada, não room service: UMA notificação nova_reserva (texto E-05). O alvo de conflito é I04
-- (reserva_id, tipo_evento): conflito com o MESMO tipo é ignorado; qualquer outra violação (inclusive o índice legado) PROPAGA e desfaz.
create or replace function public.notificar_nova_reserva() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_nome text;
begin
  if new.natureza <> 'reserva' or new.cancelado_em is not null or new.fora_grade_roomservice or new.tipo_cliente = 'roomservice'
     or new.hospede_id is null or new.data <> public.dia_operacional() then
    return new;
  end if;
  select h.nome into v_nome from public.hospedes h where h.id = new.hospede_id;
  if v_nome is null or btrim(v_nome) = '' then return new; end if;
  insert into public.notificacoes(texto, reserva_id, tipo_evento)
  values ('Nova reserva — ' || to_char(new.horario, 'HH24:MI') || ' — ' || v_nome, new.id, 'nova_reserva')
  on conflict (reserva_id, tipo_evento) where reserva_id is not null do nothing;
  return new;
end $$;

-- F18 (FUNÇÃO apenas; o gatilho G09 NÃO é criado — incompatibilidade com o índice legado, S2-D25) ---------------------------------
-- Ao entrar em no_show: UMA notificação no_show por reserva. Nunca toca pagamento, deposito_retido ou outra tabela financeira.
create function public.notificar_no_show() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_nome text;
begin
  if new.status_recepcao <> 'no_show' or old.status_recepcao = 'no_show' then return new; end if;
  select h.nome into v_nome from public.hospedes h where h.id = new.hospede_id;
  if v_nome is null or btrim(v_nome) = '' then return new; end if;
  insert into public.notificacoes(texto, reserva_id, tipo_evento)
  values ('Cliente não compareceu — ' || to_char(new.data, 'DD/MM/YYYY') || ' — ' || to_char(new.horario, 'HH24:MI') || ' — ' || v_nome, new.id, 'no_show')
  on conflict (reserva_id, tipo_evento) where reserva_id is not null do nothing;
  return new;
end $$;

-- Privilégios ----------------------------------------------------------------------------------------------------------------
revoke all on function public.perfil_ve_notificacao(text, text) from public, anon, authenticated, service_role;
revoke all on function public.ler_notificacoes() from public, anon, authenticated, service_role;
revoke all on function public.marcar_notificacao_lida(uuid) from public, anon, authenticated, service_role;
revoke all on function public.notificar_nova_reserva() from public, anon, authenticated, service_role;
revoke all on function public.notificar_no_show() from public, anon, authenticated, service_role;
revoke all on function public.marcar_notificacao_lida(uuid, text) from public, anon, authenticated, service_role;   -- assinatura legada: estrutura mantida, execução revogada
grant execute on function public.ler_notificacoes() to authenticated;
grant execute on function public.marcar_notificacao_lida(uuid) to authenticated;

do $$
begin
  if has_function_privilege('authenticated', 'public.marcar_notificacao_lida(uuid, text)', 'EXECUTE') or has_function_privilege('anon', 'public.marcar_notificacao_lida(uuid, text)', 'EXECUTE') then
    raise exception 'S2.3e (2/4): assinatura legada de F05 ainda executável';
  end if;
  if exists (select 1 from pg_trigger where tgname = 'trg_g09_notificar_no_show') then
    raise exception 'S2.3e (2/4): G09 não deve existir (índice legado)';
  end if;
  if to_regclass('public.notificacoes_reserva_unica') is null then
    raise exception 'S2.3e (2/4): índice legado não pode ser removido (S2-D25)';
  end if;
end $$;
