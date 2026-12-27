-- FF1 3/4 — F26 alterar_config_dia, F27 alterar_horario_servico, F28 alterar_config_sistema (EEP 5.5, 5.6, 5.12, 6.3, 6.5).
-- Nenhuma delas exclui, cancela ou desloca reserva; configuração incompatível é rejeitada (RS003) sem alterar nada.
do $$
begin
  if to_regprocedure('public.f30_adquirir_travas(date[],text[],uuid[],boolean,text[])') is null
     or to_regprocedure('public.linhas_extras_validas(jsonb)') is null or to_regclass('public.horarios_servico') is null then
    raise exception 'FF1: pré-condição: cadeia incompleta';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
             and proname in ('posicoes_ocupadas', 'bloqueios_semanais_validos', 'alterar_config_dia', 'alterar_horario_servico', 'alterar_config_sistema')) then
    raise exception 'FF1: função já existe (estado inesperado)';
  end if;
end $$;

-- Auxiliar INTERNA (sem EXECUTE de API): linhas necessárias por (data, bloco) para as linhas ATIVAS da grade (mesmo critério de ocupação da F15),
-- incluindo a necessidade das derivadas de reserva grande (floor(paxs/2) - 1 linhas seguintes). Só datas de hoje em diante e atendimentos em curso.
create function public.posicoes_ocupadas(p_bloco time, p_hoje date, p_data date default null)
returns table (data date, necessarias integer)
language sql volatile security definer set search_path = ''
as $$
  select r.data, max(r.posicao + case when r.natureza = 'reserva' then greatest(0, r.paxs / 2 - 1) else 0 end) + 1
    from public.reservas r
   where r.original_base = p_bloco and (p_data is null or r.data = p_data)
     and r.cancelado_em is null and not r.fora_grade_roomservice and r.natureza <> 'linha_sem_cliente'
     and (r.data >= p_hoje or (r.inicio_mesa is not null and r.fim_mesa is null))
   group by r.data
$$;

-- Forma de config_sistema.bloqueios_semanais: {"0".."6": {"HH:MM": 0..3}} (dia da semana como em extract(dow); 0..3 é a faixa que a F04 usa).
create function public.bloqueios_semanais_validos(p jsonb) returns boolean
language plpgsql immutable set search_path = ''
as $$
declare d record; h record;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return false; end if;
  for d in select * from jsonb_each(p) loop
    if d.key !~ '^[0-6]$' or jsonb_typeof(d.value) <> 'object' then return false; end if;
    for h in select * from jsonb_each(d.value) loop
      if h.key !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or jsonb_typeof(h.value) <> 'number' or (h.value #>> '{}') !~ '^[0-3]$' then return false; end if;
    end loop;
  end loop;
  return true;
end $$;

-- F26 — substitui o mapa de linhas extras do dia (ação explícita de recepção ou gerência, hoje em diante).
create function public.alterar_config_dia(p_data date, p_linhas_extras jsonb, p_versao_esperada bigint) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_op uuid := gen_random_uuid(); v_atual public.config_dia; v_res public.config_dia; v_existe boolean; v_limite integer; k record;
        v_antes integer; v_depois integer; v_base integer; v_nec integer; v_conflitos text[] := '{}'; v_hoje date;
begin
  if auth.uid() is null or not coalesce(public.perfil_atual() = any (array['recepcao', 'gerencia']), false) then
    raise exception 'perfil sem permissão para linhas extras' using errcode = '42501';
  end if;
  if p_data is null or not public.linhas_extras_validas(p_linhas_extras) then
    raise exception 'data ou linhas extras inválidas' using errcode = '22023';
  end if;
  perform public.f30_adquirir_travas(array[p_data], '{}', '{}', false, array['config_dia']);
  -- dia operacional avaliado DEPOIS das travas, pelo relógio real (a espera pode atravessar a meia-noite)
  v_hoje := (clock_timestamp() at time zone 'America/Sao_Paulo')::date;
  if p_data < v_hoje then
    raise exception 'data passada: linhas extras só de hoje em diante' using errcode = 'RS005';
  end if;
  select * into v_atual from public.config_dia c where c.data = p_data;
  v_existe := found;
  if (v_existe and v_atual.versao is distinct from p_versao_esperada) or (not v_existe and p_versao_esperada is not null) then
    raise exception 'versão esperada divergente (esperada %, atual %)', p_versao_esperada, v_atual.versao using errcode = 'RS001';
  end if;
  select s.limite_tecnico_linhas_extras into v_limite from public.config_sistema s where s.id = 1;
  for k in select key, value from jsonb_each_text(p_linhas_extras) loop
    if k.value::integer > v_limite then
      raise exception 'linhas extras de % (%) acima do limite técnico (%)', k.key, k.value, v_limite using errcode = 'RS017';
    end if;
  end loop;
  -- redução: nenhuma posição ativa (nem necessidade de derivada) pode ficar fora das novas linhas
  if v_existe then
    for k in select key, value from jsonb_each_text(v_atual.linhas_extras) order by key loop
      v_antes := k.value::integer;
      v_depois := coalesce((p_linhas_extras ->> k.key)::integer, 0);
      continue when v_depois >= v_antes;
      select h.linhas_base into v_base from public.horarios_servico h where h.horario = k.key::time;
      if not found then v_base := 1; end if;                 -- horário avulso: 1 linha
      select o.necessarias into v_nec from public.posicoes_ocupadas(k.key::time, v_hoje, p_data) o;
      if found and v_nec > v_base + v_depois then v_conflitos := v_conflitos || k.key; end if;
    end loop;
  end if;
  if cardinality(v_conflitos) > 0 then
    raise exception 'redução removeria posição ocupada no(s) bloco(s): %', array_to_string(v_conflitos, ', ') using errcode = 'RS003';
  end if;
  if v_existe then
    update public.config_dia c set linhas_extras = p_linhas_extras, ultima_operacao_id = v_op where c.data = p_data returning * into v_res;
  else
    insert into public.config_dia (data, linhas_extras, ultima_operacao_id) values (p_data, p_linhas_extras, v_op) returning * into v_res;
  end if;
  perform aud_interno.registrar_auditoria(v_op, 'CONFIG');
  return to_jsonb(v_res);
end $$;

-- F27 — cria (versão nula e horário não cadastrado) ou altera um horário de serviço; trava global exclusiva.
create function public.alterar_horario_servico(p_horario time, p_linhas_base integer, p_ativo boolean, p_versao_esperada bigint) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_op uuid := gen_random_uuid(); v_atual public.horarios_servico; v_res public.horarios_servico; v_existe boolean; v_conflitos text; v_hoje date;
begin
  if auth.uid() is null or public.perfil_atual() is distinct from 'gerencia' then
    raise exception 'horários de serviço: somente gerência' using errcode = '42501';
  end if;
  if p_horario is null or p_horario <> date_trunc('minute', p_horario::interval)::time or p_horario >= time '24:00'
     or p_linhas_base is null or p_linhas_base not between 1 and 3 or p_ativo is null then
    raise exception 'horário, linhas base (1 a 3) ou situação inválidos' using errcode = '22023';
  end if;
  perform public.f30_adquirir_travas('{}', '{}', '{}', true, array['horarios_servico']);
  v_hoje := (clock_timestamp() at time zone 'America/Sao_Paulo')::date;   -- depois das travas, como na F26
  select * into v_atual from public.horarios_servico h where h.horario = p_horario;
  v_existe := found;
  if (v_existe and v_atual.versao is distinct from p_versao_esperada) or (not v_existe and p_versao_esperada is not null) then
    raise exception 'versão esperada divergente (esperada %, atual %)', p_versao_esperada, v_atual.versao using errcode = 'RS001';
  end if;
  if v_existe and p_linhas_base < v_atual.linhas_base then
    select string_agg(to_char(o.data, 'YYYY-MM-DD'), ', ' order by o.data) into v_conflitos
      from public.posicoes_ocupadas(p_horario, v_hoje) o
     where o.necessarias > p_linhas_base + coalesce((select (c.linhas_extras ->> to_char(p_horario, 'HH24:MI'))::integer
                                                      from public.config_dia c where c.data = o.data), 0);
    if v_conflitos is not null then
      raise exception 'redução deixaria posições ocupadas fora das linhas em: %', v_conflitos using errcode = 'RS003';
    end if;
  end if;
  if v_existe then
    update public.horarios_servico h set linhas_base = p_linhas_base, ativo = p_ativo, ultima_operacao_id = v_op
     where h.horario = p_horario returning * into v_res;
  else
    insert into public.horarios_servico (horario, linhas_base, ativo, ultima_operacao_id)
    values (p_horario, p_linhas_base, p_ativo, v_op) returning * into v_res;
  end if;
  perform aud_interno.registrar_auditoria(v_op, 'CONFIG');
  return to_jsonb(v_res);
end $$;

-- F28 — alteração parcial da linha única (lista fechada). capacidade/mesas não têm regra de negócio no banco (S2-D11): só > 0.
create function public.alterar_config_sistema(p_campos jsonb, p_versao_esperada bigint) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_op uuid := gen_random_uuid(); v_atual public.config_sistema; v_res public.config_sistema; k text; v_uso integer; v_hoje date;
begin
  if auth.uid() is null or public.perfil_atual() is distinct from 'gerencia' then
    raise exception 'configuração do sistema: somente gerência' using errcode = '42501';
  end if;
  if p_campos is null or jsonb_typeof(p_campos) <> 'object' or p_campos = '{}'::jsonb then
    raise exception 'campos ausentes ou inválidos' using errcode = '22023';
  end if;
  for k in select * from jsonb_object_keys(p_campos) loop
    if k in ('capacidade', 'mesas', 'limite_tecnico_linhas_extras') then
      if jsonb_typeof(p_campos -> k) <> 'number' or (p_campos ->> k) !~ '^[1-9][0-9]{0,8}$' then
        raise exception '% deve ser inteiro positivo', k using errcode = '22023';
      end if;
      if k = 'limite_tecnico_linhas_extras' and (p_campos ->> k)::integer > 50 then
        raise exception 'limite técnico fora de 1 a 50' using errcode = '22023';
      end if;
    elsif k = 'bloqueio_automatico' then
      if jsonb_typeof(p_campos -> k) <> 'boolean' then raise exception 'bloqueio_automatico deve ser booleano' using errcode = '22023'; end if;
    elsif k = 'bloqueios_semanais' then
      if not public.bloqueios_semanais_validos(p_campos -> k) then raise exception 'bloqueios_semanais inválidos' using errcode = '22023'; end if;
    else
      raise exception 'campo não permitido: %', k using errcode = '22023';
    end if;
  end loop;
  perform public.f30_adquirir_travas('{}', '{}', '{}', true, array['config_sistema']);
  select * into v_atual from public.config_sistema s where s.id = 1;
  if v_atual.versao is distinct from p_versao_esperada then
    raise exception 'versão esperada divergente (esperada %, atual %)', p_versao_esperada, v_atual.versao using errcode = 'RS001';
  end if;
  -- o limite técnico nunca fica abaixo do maior número de extras já autorizado de hoje em diante
  if p_campos ? 'limite_tecnico_linhas_extras' then
    v_hoje := (clock_timestamp() at time zone 'America/Sao_Paulo')::date;
    -- hoje em diante: o configurado; dias anteriores: só o que um atendimento ainda em curso de fato ocupa além das linhas base
    select greatest(
      coalesce((select max(e.value::integer) from public.config_dia c cross join lateral jsonb_each_text(c.linhas_extras) e
                 where c.data >= v_hoje), 0),
      coalesce((select max(o.necessarias - coalesce(h.linhas_base, 1))
                  from (select distinct r.original_base from public.reservas r
                         where r.data < v_hoje and r.inicio_mesa is not null and r.fim_mesa is null) b
                  cross join lateral public.posicoes_ocupadas(b.original_base, v_hoje) o
                  left join public.horarios_servico h on h.horario = b.original_base
                 where o.data < v_hoje), 0)) into v_uso;
    if (p_campos ->> 'limite_tecnico_linhas_extras')::integer < v_uso then
      raise exception 'limite técnico abaixo do número de linhas extras em uso (%)', v_uso using errcode = 'RS003';
    end if;
  end if;
  update public.config_sistema s set
    capacidade = coalesce((p_campos ->> 'capacidade')::integer, s.capacidade),
    mesas = coalesce((p_campos ->> 'mesas')::integer, s.mesas),
    bloqueio_automatico = coalesce((p_campos ->> 'bloqueio_automatico')::boolean, s.bloqueio_automatico),
    limite_tecnico_linhas_extras = coalesce((p_campos ->> 'limite_tecnico_linhas_extras')::integer, s.limite_tecnico_linhas_extras),
    bloqueios_semanais = coalesce(p_campos -> 'bloqueios_semanais', s.bloqueios_semanais),
    ultima_operacao_id = v_op
  where s.id = 1 returning * into v_res;
  perform aud_interno.registrar_auditoria(v_op, 'CONFIG');
  return to_jsonb(v_res);
end $$;

revoke all on function public.posicoes_ocupadas(time, date, date) from public, anon, authenticated, service_role, rotina_no_show;
revoke all on function public.bloqueios_semanais_validos(jsonb) from public, anon, authenticated, service_role, rotina_no_show;
revoke all on function public.alterar_config_dia(date, jsonb, bigint) from public, anon, authenticated, service_role, rotina_no_show;
revoke all on function public.alterar_horario_servico(time, integer, boolean, bigint) from public, anon, authenticated, service_role, rotina_no_show;
revoke all on function public.alterar_config_sistema(jsonb, bigint) from public, anon, authenticated, service_role, rotina_no_show;
grant execute on function public.alterar_config_dia(date, jsonb, bigint) to authenticated;
grant execute on function public.alterar_horario_servico(time, integer, boolean, bigint) to authenticated;
grant execute on function public.alterar_config_sistema(jsonb, bigint) to authenticated;
