-- S2.4 / migration 1 — privilégios efetivos, RLS explícita, privilégios padrão futuros e superfície de EXECUTE (EEP 8.3, 8.5, 8.6; AC-SEC-01..05, AC-RLS-01).
-- Incremental e não destrutiva: nenhuma tabela, coluna, vista, função, índice (inclusive notificacoes_reserva_unica) ou overload é removido; só são
-- revogadas concessões legadas incompatíveis com a matriz 8.3 e substituídas as políticas legadas "Autenticados podem …" (substituição autorizada).
-- Efeito conhecido no aplicativo legado (supabase-js direto em tabelas/vistas) e no keep-alive de `heartbeat` (anon): ver docs/S2.4-relatorio.md.
-- Não concede nada a `bi_leitura` (E-01 pendente). Não cria credenciais.
do $$
declare t text;
begin
  -- pré-condições: estrutura esperada e ausência de políticas já substituídas
  foreach t in array array['reservas','hospedes','reservas_log','notificacoes','mesas','config_dia','config_sistema','horarios_servico','sinais_realtime','heartbeat',
                           'perfis_funcionario','execucoes_rotina','chaves_idempotencia'] loop
    if to_regclass('public.' || t) is null then raise exception 'S2.4: pré-condição: tabela % ausente', t; end if;
  end loop;
  if to_regprocedure('public.perfil_atual()') is null or to_regprocedure('public.dia_operacional()') is null then
    raise exception 'S2.4: pré-condição: cadeia S2.3e incompleta'; end if;
end $$;

-- 1. Schema ------------------------------------------------------------------------------------------------------------------------
revoke all on schema public from public;
revoke all on schema public from anon;
grant usage on schema public to authenticated, service_role, rotina_no_show;

-- 2. Tabelas fechadas (sem privilégio direto e sem política para papéis de API; acesso só por função) -------------------------------
revoke all on table public.reservas, public.hospedes, public.reservas_log, public.notificacoes, public.heartbeat,
                    public.perfis_funcionario, public.execucoes_rotina, public.chaves_idempotencia
  from public, anon, authenticated, service_role;
revoke all on sequence public.heartbeat_id_seq from public, anon, authenticated, service_role;

-- 3. Vistas legadas V01–V05: mantidas (não removidas), sem acesso para API/BI ------------------------------------------------------
revoke all on table public.vw_log_auditoria, public.vw_reservas_detalhado, public.vw_reservas_por_dia, public.vw_reservas_por_dia_semana,
                    public.vw_reservas_tempo_real
  from public, anon, authenticated, service_role;

-- 4. Tabelas de configuração (leitura): mesas, config_dia, config_sistema, horarios_servico -> SELECT para authenticated sob RLS por perfil;
--    service_role só SELECT nelas (escrita só por função/gatilho). T12 sinais_realtime -> SELECT só para authenticated sob RLS (4 perfis ativos); service_role sem acesso.
revoke all on table public.mesas, public.config_dia, public.config_sistema, public.horarios_servico, public.sinais_realtime
  from public, anon, authenticated, service_role;
grant select on table public.mesas, public.config_dia, public.config_sistema, public.horarios_servico to authenticated, service_role;
-- T12 (matriz 8.3): "Servidor API" = "—" (só S para recepção, Osteria, financeiro e gerência): sem concessão explícita ao service_role. O acesso inerente
-- da plataforma (BYPASSRLS/superusuário do proprietário) não é concessão da migration e não é avaliado aqui (dependente de hospedado).
grant select on table public.sinais_realtime to authenticated;

-- 5. RLS explícita em todas as tabelas (ligada; FORCE não é aplicado: o proprietário executa as funções DEFINER) --------------------
do $$
declare t text; p record;
begin
  for t in select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
  -- remove TODAS as políticas existentes nas tabelas do escopo (legadas permissivas) e recria apenas as definidas aqui
  for p in select schemaname, tablename, policyname from pg_policies
           where schemaname = 'public' and tablename in ('reservas','hospedes','reservas_log','notificacoes','mesas','config_dia','config_sistema','heartbeat','horarios_servico','sinais_realtime') loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

create policy leitura_perfis_operacionais on public.mesas for select to authenticated
  using (public.perfil_atual() in ('recepcao', 'osteria', 'gerencia'));
create policy leitura_perfis_operacionais on public.config_dia for select to authenticated
  using (public.perfil_atual() in ('recepcao', 'osteria', 'gerencia'));
create policy leitura_perfis_operacionais on public.config_sistema for select to authenticated
  using (public.perfil_atual() in ('recepcao', 'osteria', 'gerencia'));
create policy leitura_perfis_operacionais on public.horarios_servico for select to authenticated
  using (public.perfil_atual() in ('recepcao', 'osteria', 'gerencia'));
-- T12: leitura só para perfis ativos autorizados (4 perfis); escrita só pelo mecanismo interno (gatilhos DEFINER do proprietário)
create policy leitura_perfis_ativos on public.sinais_realtime for select to authenticated
  using (public.perfil_atual() in ('recepcao', 'osteria', 'financeiro', 'gerencia'));
-- service_role (Servidor API: S em mesas/config_dia/config_sistema/horarios_servico pela matriz 8.3; nenhuma política em sinais_realtime)
create policy leitura_servico on public.mesas for select to service_role using (true);
create policy leitura_servico on public.config_dia for select to service_role using (true);
create policy leitura_servico on public.config_sistema for select to service_role using (true);
create policy leitura_servico on public.horarios_servico for select to service_role using (true);

-- 6. Funções: superfície de EXECUTE --------------------------------------------------------------------------------------------------
-- Funções auxiliares/legadas sem finalidade de API: sem EXECUTE para papéis de API (F04 legada = aplicar_bloqueios_semanais; gatilhos/auxiliares).
-- Os gatilhos continuam funcionando: a execução de função de gatilho exige EXECUTE apenas do criador do gatilho, e as escritas passam por funções
-- DEFINER do proprietário.
revoke all on function public.aplicar_bloqueios_semanais(date) from public, anon, authenticated, service_role;
revoke all on function public.identificar_evento_notificacao() from public, anon, authenticated, service_role;
revoke all on function public.linhas_extras_validas(jsonb) from public, anon, authenticated, service_role;
revoke all on function public.set_atualizado_em() from public, anon, authenticated, service_role;
-- set_atualizado_em (INVOKER, corpo só usa now()): search_path vazio, sem mudança de comportamento
alter function public.set_atualizado_em() set search_path = '';
-- grade_bloco: usada só por F15 (gatilho) dentro de caminhos DEFINER/proprietário; a guarda H03 permanece como defesa em profundidade.
revoke all on function public.grade_bloco(date, time) from public, anon, authenticated, service_role;

-- Garantia geral: nenhuma função de public com EXECUTE para PUBLIC/anon (as concessões legítimas a authenticated/service_role/rotina_no_show permanecem)
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prokind = 'f' loop
    execute format('revoke all on function %s from public, anon', f.sig);
  end loop;
end $$;

-- 7. Privilégios padrão futuros (AC-SEC-04): objetos novos do proprietário nascem sem acesso para PUBLIC, anon, authenticated e service_role ------
do $$
begin
  execute format('alter default privileges for role %I in schema public revoke all on tables from public, anon, authenticated, service_role', current_user);
  execute format('alter default privileges for role %I in schema public revoke all on sequences from public, anon, authenticated, service_role', current_user);
  execute format('alter default privileges for role %I in schema public revoke all on functions from public, anon, authenticated, service_role', current_user);
  execute format('alter default privileges for role %I revoke execute on functions from public', current_user);
end $$;

-- 8. Pós-condições -----------------------------------------------------------------------------------------------------------------
do $$
declare r text; t text;
begin
  foreach r in array array['anon', 'authenticated', 'service_role'] loop
    foreach t in array array['reservas','hospedes','reservas_log','notificacoes','heartbeat','perfis_funcionario','execucoes_rotina','chaves_idempotencia'] loop
      if has_table_privilege(r, 'public.' || t, 'select,insert,update,delete,truncate,references,trigger') then raise exception 'S2.4: pós-condição: % ainda tem acesso a %', r, t; end if;
    end loop;
  end loop;
  if has_schema_privilege('anon', 'public', 'usage') then raise exception 'S2.4: pós-condição: anon com USAGE em public'; end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and policyname like 'Autenticados podem%') then raise exception 'S2.4: pós-condição: política legada remanescente'; end if;
end $$;
