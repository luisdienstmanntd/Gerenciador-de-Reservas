-- S2.3e (4/4) — Núcleo F30 (travas, 6.3) e rotina J01 etapas 1 e 3: F11a (abertura/posse) e F11c (registro de falha).
-- NÃO implementa F11b (fechamento atômico; depende de F31/E-07), nem agendamento, nem credencial de conexão (E-06/provisionamento).
-- NÃO substitui o contrato de três transações independentes por passo único. Sem funções de negócio que dependam de F31.
-- Cria o papel de grupo NOLOGIN rotina_no_show (sem credencial; a conexão é criada FORA do Git): só EXECUTE em F11a/F11c (+ F11b futura)
-- e USAGE no esquema; nenhum privilégio de tabela.
-- Atomicidade: o replay envolve esta migration em begin/commit.

do $$
begin
  if to_regprocedure('public.dia_operacional()') is null then
    raise exception 'S2.3e (4/4): migrations anteriores ausentes';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('f30_adquirir_travas', 'f30_travar_reserva', 'rotina_abrir', 'rotina_registrar_falha')) then
    raise exception 'S2.3e (4/4): função da S2.3e já existe';
  end if;
  if exists (select 1 from pg_roles where rolname = 'rotina_no_show') then
    raise exception 'S2.3e (4/4): papel rotina_no_show já existe';
  end if;
  if to_regclass('public.execucoes_rotina') is null then
    raise exception 'S2.3e (4/4): execucoes_rotina ausente';
  end if;
end $$;

create role rotina_no_show nologin;

-- F30 — aquisição de travas na ORDEM DETERMINÍSTICA do protocolo 6.3 (item 3) --------------------------------------------------
-- global (compartilhada; exclusiva em F27/F28) → dias em ordem crescente → mesas em ordem crescente → linhas de reservas por id
-- (FOR UPDATE) → linhas de configuração em ordem fixa (config_dia, horarios_servico, config_sistema, mesas). Interna: nenhum papel de API.
-- Não usa nem define marcador de sessão (rs.travas_ok); não verifica pg_locks (E-16, S2.4). Exige READ COMMITTED (RS009).
-- A aquisição é UMA instrução por trava; leituras de disponibilidade devem ser instruções POSTERIORES (nunca combinadas com a trava).
create function public.f30_adquirir_travas(
  p_dias date[] default '{}', p_mesas text[] default '{}', p_reservas uuid[] default '{}',
  p_global_exclusivo boolean default false, p_config text[] default '{}') returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare d date; m text; x text;
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'as funções de negócio exigem READ COMMITTED' using errcode = 'RS009';
  end if;
  foreach x in array coalesce(p_config, '{}') loop
    if x not in ('config_dia', 'horarios_servico', 'config_sistema', 'mesas') then
      raise exception 'tipo de configuração desconhecido: %', x using errcode = '22023';
    end if;
  end loop;
  -- 1. global
  if p_global_exclusivo then perform pg_advisory_xact_lock(hashtextextended('rs:global', 0));
  else perform pg_advisory_xact_lock_shared(hashtextextended('rs:global', 0)); end if;
  -- 2. dias, crescente
  for d in select distinct x1 from unnest(p_dias) x1 where x1 is not null order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('rs:dia:' || to_char(d, 'YYYY-MM-DD'), 0));
  end loop;
  -- 3. mesas físicas, crescente
  for m in select distinct x1 from unnest(p_mesas) x1 where x1 is not null order by 1 loop
    perform pg_advisory_xact_lock(hashtextextended('rs:mesa:' || m, 0));
  end loop;
  -- 4. linhas de reservas, por id crescente
  if cardinality(coalesce(p_reservas, '{}')) > 0 then
    perform 1 from public.reservas r where r.id = any (p_reservas) order by r.id for update;
  end if;
  -- 5. configuração, ordem fixa
  if 'config_dia' = any (coalesce(p_config, '{}')) and cardinality(coalesce(p_dias, '{}')) > 0 then
    perform 1 from public.config_dia c where c.data = any (p_dias) order by c.data for update;
  end if;
  if 'horarios_servico' = any (coalesce(p_config, '{}')) then
    perform 1 from public.horarios_servico h order by h.horario for update;
  end if;
  if 'config_sistema' = any (coalesce(p_config, '{}')) then
    perform 1 from public.config_sistema s order by s.id for update;
  end if;
  if 'mesas' = any (coalesce(p_config, '{}')) and cardinality(coalesce(p_mesas, '{}')) > 0 then
    perform 1 from public.mesas t where t.identificador = any (p_mesas) order by t.identificador for update;
  end if;
end $$;

-- F30 — descoberta e RECONFIRMAÇÃO da origem (6.3 item 4) ----------------------------------------------------------------------
-- (a) leitura provisória SEM trava (só para decidir quais travas adquirir); (b) travas na ordem do protocolo; (c) releitura FOR UPDATE;
-- (d) reconfirmação de data, horário, bloco, mesa e cancelamento; (e) divergência: RS013 (origem alterada; o chamador reinicia, até 3 vezes),
-- sem adquirir travas fora de ordem; só a versão diferente: RS001. Devolve a linha travada e confirmada.
create function public.f30_travar_reserva(
  p_id uuid, p_versao_esperada bigint, p_dias date[] default '{}', p_mesas text[] default '{}',
  p_config text[] default '{}', p_global_exclusivo boolean default false) returns public.reservas
language plpgsql volatile security definer set search_path = ''
as $$
declare v record; r public.reservas;
begin
  select x.data, x.horario, x.original_base, x.mesa_identificador, x.versao, x.cancelado_em, x.status_recepcao, x.inicio_mesa, x.fim_mesa
    into v from public.reservas x where x.id = p_id;
  if not found then
    raise exception 'reserva inexistente' using errcode = 'P0002';
  end if;
  perform public.f30_adquirir_travas(
    array[v.data] || coalesce(p_dias, '{}'),
    case when v.mesa_identificador is null then coalesce(p_mesas, '{}') else array[v.mesa_identificador] || coalesce(p_mesas, '{}') end,
    array[p_id], p_global_exclusivo, p_config);
  select * into r from public.reservas x where x.id = p_id for update;
  if not found
     or r.data is distinct from v.data or r.horario is distinct from v.horario or r.original_base is distinct from v.original_base
     or r.mesa_identificador is distinct from v.mesa_identificador or r.cancelado_em is distinct from v.cancelado_em then
    raise exception 'origem da reserva alterada entre a leitura provisória e as travas' using errcode = 'RS013';
  end if;
  if r.versao is distinct from p_versao_esperada then
    raise exception 'versão esperada divergente (esperada %, atual %)', p_versao_esperada, r.versao using errcode = 'RS001';
  end if;
  return r;
end $$;

-- F11a — abertura e posse (transação própria, confirmada) ----------------------------------------------------------------------
-- resultado: 'aberta' (devolve execucao_id e token), 'ocupada' (execução ativa com posse futura, em curso por F11b ou corrida perdida) ou
-- 'nada_a_fazer' (zero elegíveis e zero pendências novas e já existe execução concluída da referência: nada é registrado). Há SEMPRE
-- abertura quando existe elegível ou pendência (sem retorno antecipado). Posse vencida: a execução antiga vira 'abandonada' e a nova a
-- sucede (anterior_id, tentativa + 1). A elegibilidade (6.4) é `data < dia_operacional()` (avaliado após as travas); a referência só identifica a execução.
-- Prazo de posse: 10 minutos (decisão desta fatia; a EEP não fixa o valor; E-06 pode ajustá-lo com o orquestrador).
create function public.rotina_abrir(p_referencia date) returns table (resultado text, execucao_id uuid, token uuid)
language plpgsql volatile security definer set search_path = ''
as $$
declare v_ativa public.execucoes_rotina; v_anterior uuid := null; v_tentativa integer := 1; v_eleg integer; v_pend integer; v_nova public.execucoes_rotina; v_agora timestamptz; v_hoje date;
  c_posse constant interval := interval '10 minutes';
begin
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'as funções de negócio exigem READ COMMITTED' using errcode = 'RS009';
  end if;
  if p_referencia is null or p_referencia > public.dia_operacional() then
    raise exception 'referência inválida' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('rs:rotina:fechar_no_shows', 0));
  -- Instante real APÓS a espera pela trava (now() é o início da transação e pode estar defasado): posse e dia operacional usam clock_timestamp().
  v_agora := clock_timestamp();
  v_hoje := (v_agora at time zone 'America/Sao_Paulo')::date;
  if p_referencia > v_hoje then raise exception 'referência inválida' using errcode = '22023'; end if;
  select e.* into v_ativa from public.execucoes_rotina e where e.rotina = 'fechar_no_shows' and e.status = 'em_andamento' for update skip locked;
  if found then
    if v_ativa.posse_ate > v_agora then
      return query select 'ocupada'::text, null::uuid, null::uuid; return;
    end if;
    update public.execucoes_rotina e set status = 'abandonada', detalhe = 'posse vencida; substituída por nova tentativa' where e.id = v_ativa.id;
    v_anterior := v_ativa.id; v_tentativa := v_ativa.tentativa + 1;
  elsif exists (select 1 from public.execucoes_rotina e where e.rotina = 'fechar_no_shows' and e.status = 'em_andamento') then
    return query select 'ocupada'::text, null::uuid, null::uuid; return;   -- ativa, travada por F11b em curso
  end if;
  -- Elegibilidade (6.4, única definição): data < dia_operacional(); a referência apenas identifica a execução.
  select count(*) into v_eleg from public.reservas r
   where r.data < v_hoje and r.natureza = 'reserva' and r.cancelado_em is null and r.status_recepcao = 'aguardando'
     and r.inicio_mesa is null and r.fim_mesa is null and not r.fora_grade_roomservice
     and r.tipo_cliente is distinct from 'roomservice' and r.mesa_identificador is distinct from 'ROOM';
  select count(*) into v_pend from public.reservas r
   where r.data < v_hoje and r.natureza = 'reserva' and r.cancelado_em is null and r.status_recepcao = 'chegou' and r.inicio_mesa is null
     and not r.fora_grade_roomservice and r.tipo_cliente is distinct from 'roomservice'
     and not exists (select 1 from public.notificacoes n where n.reserva_id = r.id and n.tipo_evento = 'chegada_sem_cronometro');
  if v_eleg = 0 and v_pend = 0
     and exists (select 1 from public.execucoes_rotina e where e.rotina = 'fechar_no_shows' and e.referencia = p_referencia and e.status = 'concluida') then
    return query select 'nada_a_fazer'::text, null::uuid, null::uuid; return;
  end if;
  begin
    insert into public.execucoes_rotina(rotina, referencia, tentativa, status, anterior_id, iniciado_em, posse_ate)
    values ('fechar_no_shows', p_referencia, v_tentativa, 'em_andamento', v_anterior, v_agora, v_agora + c_posse) returning * into v_nova;
  exception when unique_violation then
    return query select 'ocupada'::text, null::uuid, null::uuid; return;
  end;
  return query select 'aberta'::text, v_nova.id, v_nova.token;
end $$;

-- F11c — registro de falha (transação própria; persiste porque está FORA da transação de negócio desfeita) -------------------------
-- Só atualiza se o token confere e a execução está em andamento; repetição idempotente sobre execução já 'falha' do mesmo token; qualquer
-- outro caso: RS012 sem efeito. T10 não armazena dado pessoal: o texto livre de p_detalhe NUNCA é persistido. Persiste apenas um código
-- técnico controlado: um dos códigos da lista fechada abaixo, ou 'SQLSTATE:<código>' (padrão do PostgreSQL/RS###); qualquer outro valor vira
-- 'ERRO_NAO_CLASSIFICADO' (a falha é registrada mesmo assim) e nulo vira 'ERRO_NAO_INFORMADO'. O token jamais é gravado em detalhe.
create function public.rotina_registrar_falha(p_execucao_id uuid, p_token uuid, p_detalhe text default null) returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare v public.execucoes_rotina; v_codigo text;
begin
  select e.* into v from public.execucoes_rotina e where e.id = p_execucao_id for update;
  if not found or v.token is distinct from p_token then
    raise exception 'posse ou token de execução inválido' using errcode = 'RS012';
  end if;
  if v.status = 'falha' then return true; end if;
  if v.status <> 'em_andamento' then
    raise exception 'execução não está em andamento' using errcode = 'RS012';
  end if;
  v_codigo := case
    when p_detalhe is null then 'ERRO_NAO_INFORMADO'
    when p_detalhe in ('TIMEOUT', 'CONEXAO_PERDIDA', 'DEADLOCK', 'ISOLAMENTO_INVALIDO', 'VERSAO_DIVERGENTE', 'FALHA_NEGOCIO', 'FALHA_INTERNA',
                       'ORQUESTRADOR_INTERROMPIDO') then p_detalhe
    when p_detalhe ~ '^SQLSTATE:(RS[0-9]{3}|[0-9]{2}[0-9A-Z]{3})$' then p_detalhe
    else 'ERRO_NAO_CLASSIFICADO' end;
  update public.execucoes_rotina e set status = 'falha', concluido_em = clock_timestamp(), detalhe = v_codigo where e.id = p_execucao_id;
  return true;
end $$;

-- Privilégios ----------------------------------------------------------------------------------------------------------------
revoke all on function public.f30_adquirir_travas(date[], text[], uuid[], boolean, text[]) from public, anon, authenticated, service_role;
revoke all on function public.f30_travar_reserva(uuid, bigint, date[], text[], text[], boolean) from public, anon, authenticated, service_role;
revoke all on function public.rotina_abrir(date) from public, anon, authenticated, service_role;
revoke all on function public.rotina_registrar_falha(uuid, uuid, text) from public, anon, authenticated, service_role;
grant usage on schema public to rotina_no_show;
grant execute on function public.rotina_abrir(date) to rotina_no_show;
grant execute on function public.rotina_registrar_falha(uuid, uuid, text) to rotina_no_show;

do $$
begin
  if exists (select 1 from information_schema.role_table_grants where grantee = 'rotina_no_show') then
    raise exception 'S2.3e (4/4): rotina_no_show não pode ter privilégio de tabela';
  end if;
  if has_function_privilege('authenticated', 'public.f30_adquirir_travas(date[],text[],uuid[],boolean,text[])', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.rotina_abrir(date)', 'EXECUTE') then
    raise exception 'S2.3e (4/4): função interna executável por papel de API';
  end if;
end $$;
