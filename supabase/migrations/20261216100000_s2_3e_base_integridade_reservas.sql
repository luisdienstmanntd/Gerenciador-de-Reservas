-- S2.3e (1/4) — Funções de apoio e gatilhos de integridade independentes de E-07.
-- F01/G01 (controle de versão e instante), F02/G02 (classificação por cliente), F03/G03 (backstop de derivadas),
-- F07/G05 (horário do log no servidor), F08 (limpar_logs_antigos sem EXECUTE), F09 (dia_operacional), F10 (perfil_atual),
-- F15/G06 (linhas da grade), F16/G07+G11 (reserva real protegida), F17/G08 (log imutável) e a função auxiliar grade_bloco.
-- NÃO destrutiva (S2-D25): nenhuma tabela, coluna, índice ou gatilho legado é removido; quatro funções legadas têm o CORPO evoluído
-- com CREATE OR REPLACE (mesmo nome e mesmo gatilho): classificar_grade_reserva (F02), limpar_bloqueios_reserva (F03),
-- reservas_log_criado_em_servidor (F07) e, na migration 2, notificar_nova_reserva (F06). Sem F04, F19, F31 nem qualquer função dependente de E-07.
-- Sem política RLS, sem concessão de privilégio de tabela e sem Realtime: o fechamento geral pertence à S2.4.
-- Atomicidade: o replay envolve esta migration em begin/commit.

do $$
declare f text;
begin
  foreach f in array array['classificar_grade_reserva', 'limpar_bloqueios_reserva', 'reservas_log_criado_em_servidor', 'limpar_logs_antigos'] loop
    if not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = f) then
      raise exception 'S2.3e (1/4): função legada ausente: %', f;
    end if;
  end loop;
  foreach f in array array['dia_operacional', 'perfil_atual', 'grade_bloco', 'controle_versao_atualizacao', 'verificar_linhas_grade', 'proteger_reserva_real', 'proibir_alteracao_log'] loop
    if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = f) then
      raise exception 'S2.3e (1/4): função da S2.3e já existe: %', f;
    end if;
  end loop;
  if exists (select 1 from pg_trigger where not tgisinternal and tgname like 'trg\_g0%') then
    raise exception 'S2.3e (1/4): gatilho da S2.3e já existe';
  end if;
  if to_regclass('public.horarios_servico') is null or to_regclass('public.perfis_funcionario') is null or to_regclass('public.sinais_realtime') is null then
    raise exception 'S2.3e (1/4): estruturas das fatias anteriores ausentes';
  end if;
end $$;

-- F09 ------------------------------------------------------------------------------------------------------------------------
create function public.dia_operacional() returns date
language sql stable security invoker set search_path = ''
as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- F10 ------------------------------------------------------------------------------------------------------------------------
-- Perfil lido de perfis_funcionario pelo auth.uid() NO MOMENTO da chamada (nunca por claim do JWT). Sem perfil ativo: null.
create function public.perfil_atual() returns text
language sql stable security definer set search_path = ''
as $$ select p.perfil from public.perfis_funcionario p where p.user_id = auth.uid() and p.ativo $$;

-- F01 / G01 ------------------------------------------------------------------------------------------------------------------
-- atualizado_em := now() onde há a coluna; versao := old.versao + 1 onde há a coluna (cada UPDATE, inclusive de rotinas).
create function public.controle_versao_atualizacao() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare v_novo jsonb := '{}'::jsonb;
begin
  if to_jsonb(new) ? 'atualizado_em' then v_novo := v_novo || jsonb_build_object('atualizado_em', now()); end if;
  if to_jsonb(old) ? 'versao' then v_novo := v_novo || jsonb_build_object('versao', (to_jsonb(old) ->> 'versao')::bigint + 1); end if;
  if v_novo <> '{}'::jsonb then new := jsonb_populate_record(new, v_novo); end if;
  return new;
end $$;
create trigger trg_g01_controle_atualizacao before update on public.reservas for each row execute function public.controle_versao_atualizacao();
create trigger trg_g01_controle_atualizacao before update on public.hospedes for each row execute function public.controle_versao_atualizacao();
create trigger trg_g01_controle_atualizacao before update on public.config_dia for each row execute function public.controle_versao_atualizacao();
create trigger trg_g01_controle_atualizacao before update on public.config_sistema for each row execute function public.controle_versao_atualizacao();
create trigger trg_g01_controle_atualizacao before update on public.horarios_servico for each row execute function public.controle_versao_atualizacao();
create trigger trg_g01_controle_atualizacao before update on public.perfis_funcionario for each row execute function public.controle_versao_atualizacao();

-- F02 / G02 (gatilho legado trg_classificar_grade_reserva reaproveitado; corpo evoluído) ----------------------------------------
-- tipo_cliente copiado de hospedes.tipo SOMENTE na criação e quando hospede_id muda, e só em natureza='reserva'; fora_grade_roomservice
-- derivado dele (B07: mudar hospedes.tipo depois NÃO reclassifica). Sem mudança de hospede_id, o snapshot não pode ser alterado (RS006).
-- O bloco da exceção histórica conflito_posicao_legado é preservado como estava (coluna e índice legados mantidos, S2-D25).
create or replace function public.classificar_grade_reserva() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.hospede_id is distinct from old.hospede_id then
    if new.natureza = 'reserva' then
      new.tipo_cliente := (select h.tipo from public.hospedes h where h.id = new.hospede_id);
    else
      new.tipo_cliente := null;
    end if;
    new.fora_grade_roomservice := coalesce(new.tipo_cliente = 'roomservice', false);
  elsif new.tipo_cliente is distinct from old.tipo_cliente or new.fora_grade_roomservice is distinct from old.fora_grade_roomservice then
    raise exception 'a classificação por tipo de cliente só muda com hospede_id (snapshot)' using errcode = 'RS006';
  end if;
  if tg_op = 'INSERT' then
    new.conflito_posicao_legado := false;
  else
    new.conflito_posicao_legado := old.conflito_posicao_legado
      and new.data < (now() at time zone 'America/Sao_Paulo')::date
      and new.data is not distinct from old.data
      and new.original_base is not distinct from old.original_base
      and new.posicao is not distinct from old.posicao
      and new.hospede_id is not distinct from old.hospede_id
      and new.cancelado_em is not distinct from old.cancelado_em
      and new.bloqueado is not distinct from old.bloqueado
      and new.somente_hospedes is not distinct from old.somente_hospedes;
  end if;
  return new;
end $$;

-- F03 / G03 (gatilho legado trg_limpar_bloqueios_reserva reaproveitado; agora DEFINER e restrito a bloqueio_derivado) -----------
create or replace function public.limpar_bloqueios_reserva() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.cancelado_em is not null
      or new.data is distinct from old.data
      or new.original_base is distinct from old.original_base then
    delete from public.reservas where bloqueio_origem_id = new.id and natureza = 'bloqueio_derivado';
  elsif new.paxs < old.paxs then
    delete from public.reservas
    where bloqueio_origem_id = new.id and natureza = 'bloqueio_derivado'
      and (posicao <= new.posicao or posicao > new.posicao + greatest(0, new.paxs / 2 - 1));
  end if;
  return new;
end $$;

-- F07 / G05 (gatilho legado trg_reservas_log_criado_em reaproveitado): criado_em SEMPRE do servidor ------------------------------
create or replace function public.reservas_log_criado_em_servidor() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  new.criado_em := now();
  return new;
end $$;

-- F08 -----------------------------------------------------------------------------------------------------------------------
revoke all on function public.limpar_logs_antigos(int) from public, anon, authenticated, service_role;

-- Função auxiliar (não é F-xx de negócio): linhas da grade de um bloco, regra de T11 + extras do dia ---------------------------
-- DEFINER para que F15 (INVOKER) funcione enquanto horarios_servico não tem concessão a authenticated (S2.4). VOLATILE: lê o confirmado.
create function public.grade_bloco(p_data date, p_bloco time, out linhas integer, out inativo boolean)
language plpgsql volatile security definer set search_path = ''
as $$
declare h record; v_extras integer; v_api boolean;
begin
  -- Controle de acesso (matriz 8.3: horarios_servico/config_dia só para recepção, Osteria e gerência). Chamadas vindas de papel de API
  -- (authenticated/anon ou requisição com identidade) exigem perfil ativo permitido; financeiro, sem perfil e inativo recebem 42501.
  -- Contextos internos (proprietário, service_role, gatilhos dentro de rotinas de servidor) seguem sem perfil.
  v_api := coalesce(current_setting('role', true), 'none') in ('authenticated', 'anon') or auth.uid() is not null;
  if v_api and not coalesce(public.perfil_atual() = any (array['recepcao', 'osteria', 'gerencia']), false) then
    raise exception 'configuração da grade não disponível ao perfil' using errcode = '42501';
  end if;
  select s.ativo, s.linhas_base into h from public.horarios_servico s where s.horario = p_bloco;
  if not found then linhas := 1; inativo := false;
  elsif h.ativo then linhas := h.linhas_base; inativo := false;
  else linhas := 0; inativo := true;
  end if;
  select (c.linhas_extras ->> to_char(p_bloco, 'HH24:MI'))::integer into v_extras from public.config_dia c where c.data = p_data;
  linhas := linhas + coalesce(v_extras, 0);
end $$;

-- F15 / G06 ------------------------------------------------------------------------------------------------------------------
-- Verificação estrutural de ÚLTIMO RECURSO, por instrução: não consulta marcador de sessão e não adquire trava (6.3.1).
-- Só avalia OCUPAÇÃO NOVA (inserção, mudança de data/bloco/posição, ou reativação por restauração): reservas existentes em horário
-- depois desativado ou com linhas reduzidas permanecem válidas (B07).
create function public.verificar_linhas_grade() returns trigger
language plpgsql security invoker set search_path = ''
as $$
declare g record; v_nova boolean;
begin
  if new.cancelado_em is not null or new.fora_grade_roomservice or new.natureza = 'linha_sem_cliente' then return new; end if;
  if tg_op = 'UPDATE' then
    v_nova := not (old.cancelado_em is null and not old.fora_grade_roomservice and old.natureza <> 'linha_sem_cliente')
              or old.data is distinct from new.data or old.original_base is distinct from new.original_base or old.posicao is distinct from new.posicao;
  else
    v_nova := true;
  end if;
  if not v_nova then return new; end if;
  select * into g from public.grade_bloco(new.data, new.original_base);
  if g.inativo then
    raise exception 'horário % desativado: novas reservas não são aceitas', new.original_base using errcode = 'RS015';
  end if;
  if new.posicao >= g.linhas then
    raise exception 'posição % indisponível: o bloco % de % tem % linha(s); faltam % linha(s)', new.posicao, new.original_base, new.data, g.linhas, new.posicao + 1 - g.linhas using errcode = 'RS002';
  end if;
  return new;
end $$;
create trigger trg_g06_verificar_linhas before insert or update of data, original_base, posicao, cancelado_em, natureza, bloqueado, somente_hospedes, hospede_id, fora_grade_roomservice
  on public.reservas for each row execute function public.verificar_linhas_grade();

-- F16 / G07 + G11 ------------------------------------------------------------------------------------------------------------
create function public.proteger_reserva_real() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.natureza = 'reserva' then
      raise exception 'reserva real nunca é excluída' using errcode = 'RS006';
    end if;
    return old;
  end if;
  if old.natureza = 'reserva' and new.natureza is distinct from 'reserva' then
    raise exception 'reserva real não muda de natureza' using errcode = 'RS006';
  end if;
  if old.natureza = 'reserva' and new.hospede_id is null then
    raise exception 'reserva real não perde o hóspede' using errcode = 'RS006';
  end if;
  if new.bloqueio_origem_id is distinct from old.bloqueio_origem_id then
    raise exception 'bloqueio_origem_id é imutável' using errcode = 'RS006';
  end if;
  return new;
end $$;
create trigger trg_g07_proteger_exclusao before delete on public.reservas for each row execute function public.proteger_reserva_real();
create trigger trg_g11_proteger_natureza before update of natureza, hospede_id, bloqueio_origem_id on public.reservas for each row execute function public.proteger_reserva_real();

-- F17 / G08 ------------------------------------------------------------------------------------------------------------------
-- Nível de instrução: rejeita sempre, mesmo sem linhas afetadas, para qualquer papel (inclusive proprietário comum).
create function public.proibir_alteracao_log() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  raise exception 'reservas_log é imutável' using errcode = 'RS006';
end $$;
create trigger trg_g08_log_imutavel before update or delete or truncate on public.reservas_log for each statement execute function public.proibir_alteracao_log();

-- Privilégios de função: nada a PUBLIC/anon; só o necessário. (Funções novas nascem com EXECUTE a PUBLIC e, na plataforma, a anon/authenticated/service_role.)
revoke all on function public.dia_operacional() from public, anon, authenticated, service_role;
revoke all on function public.perfil_atual() from public, anon, authenticated, service_role;
revoke all on function public.grade_bloco(date, time) from public, anon, authenticated, service_role;
revoke all on function public.controle_versao_atualizacao() from public, anon, authenticated, service_role;
revoke all on function public.verificar_linhas_grade() from public, anon, authenticated, service_role;
revoke all on function public.proteger_reserva_real() from public, anon, authenticated, service_role;
revoke all on function public.proibir_alteracao_log() from public, anon, authenticated, service_role;
revoke all on function public.limpar_bloqueios_reserva() from public, anon, authenticated, service_role;
revoke all on function public.classificar_grade_reserva() from public, anon, authenticated, service_role;
revoke all on function public.reservas_log_criado_em_servidor() from public, anon, authenticated, service_role;
grant execute on function public.dia_operacional() to authenticated, service_role;
grant execute on function public.perfil_atual() to authenticated;
grant execute on function public.grade_bloco(date, time) to authenticated, service_role;

do $$
begin
  if exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
             where p.pronamespace = 'public'::regnamespace and p.proname in ('dia_operacional','perfil_atual','grade_bloco','controle_versao_atualizacao','verificar_linhas_grade','proteger_reserva_real','proibir_alteracao_log','limpar_logs_antigos')
               and (a.grantee = 0 or a.grantee in (select oid from pg_roles where rolname = 'anon'))) then
    raise exception 'S2.3e (1/4): EXECUTE indevido a PUBLIC/anon';
  end if;
  if has_function_privilege('authenticated', 'public.limpar_logs_antigos(int)', 'EXECUTE') then
    raise exception 'S2.3e (1/4): F08 ainda executável';
  end if;
end $$;
