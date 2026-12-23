-- S2.4b / migration 1 — mecanismo definitivo de auditoria (F19/F31/G10), parte 1: livro-razão técnico (ledger) e captura (EEP 5.4, 10.1; E-07 homologada).
-- Estruturas INTERNAS no schema aud_interno (sem acesso de papéis de API). O ledger é técnico e transitório: NÃO é o histórico permanente (public.reservas_log).
-- Esta migration só captura; a verificação diferida (F19) e o registro (F31) vêm na migration 2. Nada aqui altera dados de negócio nem migrations anteriores.
do $$
begin
  if to_regprocedure('public.perfil_atual()') is null or to_regprocedure('public.dia_operacional()') is null
     or to_regprocedure('public.reservas_log_criado_em_servidor()') is null or to_regprocedure('public.proibir_alteracao_log()') is null then
    raise exception 'S2.4b: pré-condição: cadeia S2.3e incompleta';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'rotina_no_show') then raise exception 'S2.4b: pré-condição: papel rotina_no_show ausente'; end if;
  if (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'reservas_log'
        and column_name in ('transacao', 'operacao_id', 'entidade', 'entidade_id', 'estado_hash', 'perfil', 'origem', 'execucao_id', 'motivo')) <> 9 then
    raise exception 'S2.4b: pré-condição: colunas de auditoria de reservas_log ausentes';
  end if;
end $$;

create schema if not exists aud_interno;
revoke all on schema aud_interno from public, anon, authenticated, service_role, rotina_no_show;

-- Ledger: uma linha por (transação, entidade, id). Pertence à transação que a escreveu: rollback (inclusive savepoint) a desfaz por MVCC.
create table if not exists aud_interno.ledger (
  txid bigint not null, entidade text not null, entidade_id text not null,
  existia_antes boolean not null, estado_antes jsonb, existe_depois boolean not null,
  ops uuid[] not null default '{}', op_nula boolean not null default false, op_reutilizada boolean not null default false,
  derivada boolean not null default false, retro boolean not null default false, em_curso boolean not null default false,
  op_declarada uuid, ref_id text, resolvida boolean not null default false, estado_pre_resolucao jsonb,
  declarada_explicita boolean not null default false,   -- S24B-01: efeito derivado declarado explicitamente (pendência que NÃO altera a reserva de origem)
  primary key (txid, entidade, entidade_id),
  constraint ledger_entidade_check check (entidade in ('reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'mesas', 'notificacoes')));
alter table aud_interno.ledger enable row level security;       -- sem política: fechamento adicional (backstop) a qualquer papel sem BYPASSRLS
revoke all on table aud_interno.ledger from public, anon, authenticated, service_role, rotina_no_show;

-- Índice de apoio à verificação do commit: o log é consultado por transação/entidade/id (e por operação).
create index if not exists reservas_log_transacao_entidade_idx on public.reservas_log (transacao, entidade, entidade_id);
create index if not exists reservas_log_transacao_operacao_idx on public.reservas_log (transacao, operacao_id);

create or replace function aud_interno.hash(p jsonb) returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(p::text, 'UTF8')), 'hex') $$;

-- Estado atual da linha, sem SQL dinâmico (um ramo por entidade). Canonização (H05): TimeZone=UTC e DateStyle ISO fixados na própria função; chaves por tipo.
create or replace function aud_interno.estado_atual(p_ent text, p_id text) returns jsonb language sql stable security definer
set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$ select case p_ent
  when 'reservas' then (select to_jsonb(t) from public.reservas t where t.id = p_id::uuid)
  when 'hospedes' then (select to_jsonb(t) from public.hospedes t where t.id = p_id::uuid)
  when 'config_dia' then (select to_jsonb(t) from public.config_dia t where t.data = p_id::date)
  when 'config_sistema' then (select to_jsonb(t) from public.config_sistema t where t.id = p_id::integer)
  when 'horarios_servico' then (select to_jsonb(t) from public.horarios_servico t where t.horario = p_id::time)
  when 'mesas' then (select to_jsonb(t) from public.mesas t where t.identificador = p_id)
  when 'notificacoes' then (select to_jsonb(t) from public.notificacoes t where t.id = p_id::uuid) end $$;

-- Limite seguro de limpeza: toda transação com txid < xmin do instantâneo atual já terminou (confirmada ou desfeita). Transações em curso (inclusive preparadas) nunca ficam abaixo.
create or replace function aud_interno.limite_seguro() returns bigint language sql stable set search_path = ''
as $$ select pg_snapshot_xmin(pg_current_snapshot())::text::bigint $$;

-- Limpeza do ledger (SOMENTE registros técnicos de transações encerradas; não toca reservas_log). Lote limitado, sem esperar travas alheias.
create or replace function aud_interno.purgar_ledger(p_limite integer default 500) returns bigint language sql security definer set search_path = ''
as $$ with d as (delete from aud_interno.ledger l
                  where (l.txid, l.entidade, l.entidade_id) in (select x.txid, x.entidade, x.entidade_id from aud_interno.ledger x
                                                                where x.txid < aud_interno.limite_seguro() order by x.txid limit greatest(p_limite, 1) for update skip locked)
                  returning 1)
      select count(*) from d $$;

-- Controle do ledger: nenhum registro de transação possivelmente em curso pode ser apagado, por quem quer que seja; TRUNCATE do ledger é proibido.
create or replace function aud_interno.guardar_ledger() returns trigger language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then raise exception 'TRUNCATE do ledger de auditoria não é permitido' using errcode = 'RS011'; end if;
  if old.txid >= aud_interno.limite_seguro() then raise exception 'registro de auditoria de transação possivelmente em curso não pode ser removido' using errcode = 'RS011'; end if;
  return old;
end $$;
drop trigger if exists zz_aud_guarda_del on aud_interno.ledger;
create trigger zz_aud_guarda_del before delete on aud_interno.ledger for each row execute function aud_interno.guardar_ledger();
drop trigger if exists zz_aud_guarda_trunc on aud_interno.ledger;
create trigger zz_aud_guarda_trunc before truncate on aud_interno.ledger for each statement execute function aud_interno.guardar_ledger();

-- Captura (AFTER ROW): primeiro estado, existência final e operações observadas por (transação, entidade, id). Limpeza oportunista (1x por transação, lote pequeno).
create or replace function aud_interno.capturar() returns trigger language plpgsql security definer
set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare v_ent text := tg_argv[0]; v_key text := tg_argv[1]; v_tx bigint := txid_current();
  v_old jsonb; v_new jsonb; v_id text; v_op uuid; v_retro boolean := false; v_curso boolean := false; v_hoje date;
begin
  if coalesce(current_setting('aud_interno.purga_tx', true), '') <> v_tx::text then
    perform set_config('aud_interno.purga_tx', v_tx::text, true);
    perform aud_interno.purgar_ledger(200);
  end if;
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_id := coalesce(v_new, v_old) ->> v_key;
  v_op := (v_new ->> 'ultima_operacao_id')::uuid;
  if v_ent in ('reservas', 'config_dia') then
    v_hoje := public.dia_operacional();
    v_retro := coalesce(least((v_old ->> 'data')::date, (v_new ->> 'data')::date) < v_hoje, false);
    if v_ent = 'reservas' and tg_op <> 'INSERT' then v_curso := (v_old ->> 'inicio_mesa') is not null and (v_old ->> 'fim_mesa') is null; end if;
  end if;
  insert into aud_interno.ledger as l (txid, entidade, entidade_id, existia_antes, estado_antes, existe_depois, ops, op_nula, op_reutilizada, derivada, retro, em_curso, ref_id, resolvida)
  values (v_tx, v_ent, v_id, tg_op <> 'INSERT', v_old, tg_op <> 'DELETE', case when v_op is null then '{}'::uuid[] else array[v_op] end,
          tg_op <> 'DELETE' and v_op is null, tg_op = 'UPDATE' and v_op is not distinct from (v_old ->> 'ultima_operacao_id')::uuid,
          v_ent = 'notificacoes' and tg_op = 'INSERT', v_retro, v_curso, case when v_ent = 'notificacoes' then coalesce(v_new, v_old) ->> 'reserva_id' end,
          v_ent = 'notificacoes' and tg_op = 'UPDATE')
  on conflict (txid, entidade, entidade_id) do update set
    existe_depois = excluded.existe_depois,
    ops = case when v_op is null or v_op = any (l.ops) then l.ops else array_append(l.ops, v_op) end,
    op_nula = excluded.op_nula, retro = l.retro or excluded.retro, resolvida = l.resolvida or excluded.resolvida,
    -- H08.1: estado da notificação derivada imediatamente ANTES da primeira resolução
    estado_pre_resolucao = case when l.derivada and not l.resolvida and excluded.resolvida then excluded.estado_antes else l.estado_pre_resolucao end;
  return null;
end $$;

create or replace function aud_interno.proibir_truncate() returns trigger language plpgsql security definer set search_path = ''
as $$ begin raise exception 'TRUNCATE de entidade auditável não é permitido' using errcode = 'RS011'; end $$;

-- Instalação dos gatilhos de captura nas 7 entidades (eventos da matriz 5.4; notificações: INSERT (derivada), UPDATE de resolvido_* e DELETE).
drop trigger if exists zz_aud_reservas on public.reservas;
create trigger zz_aud_reservas after insert or update or delete on public.reservas for each row execute function aud_interno.capturar('reservas', 'id');
drop trigger if exists zz_aud_hospedes on public.hospedes;
create trigger zz_aud_hospedes after insert or update or delete on public.hospedes for each row execute function aud_interno.capturar('hospedes', 'id');
drop trigger if exists zz_aud_config_dia on public.config_dia;
create trigger zz_aud_config_dia after insert or update or delete on public.config_dia for each row execute function aud_interno.capturar('config_dia', 'data');
drop trigger if exists zz_aud_config_sistema on public.config_sistema;
create trigger zz_aud_config_sistema after insert or update or delete on public.config_sistema for each row execute function aud_interno.capturar('config_sistema', 'id');
drop trigger if exists zz_aud_horarios on public.horarios_servico;
create trigger zz_aud_horarios after insert or update or delete on public.horarios_servico for each row execute function aud_interno.capturar('horarios_servico', 'horario');
drop trigger if exists zz_aud_mesas on public.mesas;
create trigger zz_aud_mesas after insert or update or delete on public.mesas for each row execute function aud_interno.capturar('mesas', 'identificador');
drop trigger if exists zz_aud_notif_ins on public.notificacoes;
create trigger zz_aud_notif_ins after insert on public.notificacoes for each row execute function aud_interno.capturar('notificacoes', 'id');
drop trigger if exists zz_aud_notif_res on public.notificacoes;
create trigger zz_aud_notif_res after update of resolvido_em, resolvido_por_id, resolvido_por on public.notificacoes for each row execute function aud_interno.capturar('notificacoes', 'id');
drop trigger if exists zz_aud_notif_del on public.notificacoes;
create trigger zz_aud_notif_del after delete on public.notificacoes for each row execute function aud_interno.capturar('notificacoes', 'id');
do $$
declare t text;
begin
  foreach t in array array['reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'mesas', 'notificacoes'] loop
    execute format('drop trigger if exists zz_aud_trunc on public.%I', t);
    execute format('create trigger zz_aud_trunc before truncate on public.%I for each statement execute function aud_interno.proibir_truncate()', t);
  end loop;
end $$;

revoke all on all functions in schema aud_interno from public, anon, authenticated, service_role, rotina_no_show;
alter default privileges in schema aud_interno revoke execute on functions from public;
