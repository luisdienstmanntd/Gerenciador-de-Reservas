-- FF1 2/4 — F35 registrar_evento_sessao e F36 salvar_hospede (EEP 6.3, 6.5, 6.5b). DEFINER, search_path vazio, EXECUTE só a authenticated.
do $$
begin
  if to_regprocedure('aud_interno.registrar_auditoria(uuid,text,text,text,uuid,jsonb)') is null
     or to_regprocedure('aud_interno.registrar_evento_sessao(uuid,text)') is null
     or to_regprocedure('public.f30_adquirir_travas(date[],text[],uuid[],boolean,text[])') is null then
    raise exception 'FF1: pré-condição: cadeia S2.4b incompleta';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('registrar_evento_sessao', 'salvar_hospede')) then
    raise exception 'FF1: função já existe (estado inesperado)';
  end if;
end $$;

-- F35 — evento DECLARATÓRIO de sessão: identidade, perfil e horário vêm do servidor; a escrita é da F31 (via intermediária interna).
create function public.registrar_evento_sessao(p_acao text) returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null or public.perfil_atual() is null then
    raise exception 'perfil ativo obrigatório' using errcode = '42501';
  end if;
  if p_acao is null or p_acao not in ('LOGIN', 'LOGOUT') then
    raise exception 'ação de sessão inválida' using errcode = '22023';
  end if;
  perform aud_interno.registrar_evento_sessao(gen_random_uuid(), p_acao);
end $$;

-- F36 — cadastro (p_id nulo) ou alteração parcial (só as chaves presentes mudam). Sem exclusão; anonimizado_em e campos internos não são aceitos;
-- cadastro anonimizado não é editável (RS006).
create function public.salvar_hospede(p_id uuid, p_dados jsonb, p_versao_esperada bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_op uuid := gen_random_uuid(); v_atual public.hospedes; v_res public.hospedes; v_tipo_antes text; v_tipo_novo text;
        v_reservas uuid[] := '{}'; v_dias date[] := '{}'; k text;
begin
  if auth.uid() is null or not coalesce(public.perfil_atual() = any (array['recepcao', 'gerencia']), false) then
    raise exception 'perfil sem permissão para cadastro de hóspede' using errcode = '42501';
  end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object' or p_dados = '{}'::jsonb then
    raise exception 'dados do hóspede ausentes ou inválidos' using errcode = '22023';
  end if;
  for k in select * from jsonb_object_keys(p_dados) loop
    if k not in ('nome', 'apto', 'codigo_reserva', 'telefone', 'tipo') then
      raise exception 'campo não permitido: %', k using errcode = '22023';
    end if;
    if jsonb_typeof(p_dados -> k) not in ('string', 'null') then
      raise exception 'campo % deve ser texto', k using errcode = '22023';
    end if;
  end loop;
  if (p_dados ? 'nome' or p_id is null) and coalesce(p_dados ->> 'nome', '') ~ '^\s*$' then
    raise exception 'nome obrigatório' using errcode = '22023';
  end if;
  if (p_dados ? 'tipo' or p_id is null) and not coalesce(p_dados ->> 'tipo' = any (array['hospede', 'externo', 'passante', 'cortesia', 'roomservice']), false) then
    raise exception 'tipo de cliente inválido' using errcode = '22023';
  end if;

  if p_id is null then
    if p_versao_esperada is not null then raise exception 'cadastro novo não tem versão esperada' using errcode = '22023'; end if;
    perform public.f30_adquirir_travas();
    insert into public.hospedes (nome, apto, codigo_reserva, telefone, tipo, ultima_operacao_id)
    values (p_dados ->> 'nome', p_dados ->> 'apto', p_dados ->> 'codigo_reserva', p_dados ->> 'telefone', p_dados ->> 'tipo', v_op)
    returning * into v_res;
  else
    -- leitura provisória (só para decidir as travas); tudo é relido e reconfirmado depois delas
    select h.tipo into v_tipo_antes from public.hospedes h where h.id = p_id;
    if not found then raise exception 'hóspede inexistente' using errcode = '22023'; end if;
    v_tipo_novo := case when p_dados ? 'tipo' then p_dados ->> 'tipo' else v_tipo_antes end;
    if v_tipo_novo is distinct from v_tipo_antes then
      -- protocolo 6.3 (mudança de tipo): dias e reservas vinculadas antes da linha do hóspede
      select coalesce(array_agg(r.id), '{}'), coalesce(array_agg(r.data), '{}') into v_reservas, v_dias
        from public.reservas r where r.hospede_id = p_id;
    end if;
    perform public.f30_adquirir_travas(v_dias, '{}', v_reservas);
    if v_tipo_novo is distinct from v_tipo_antes then
      -- FOR UPDATE conflita com a trava de chave de uma reserva nova que referencie este hóspede
      select * into v_atual from public.hospedes h where h.id = p_id for update;
    else
      select * into v_atual from public.hospedes h where h.id = p_id for no key update;
    end if;
    -- REL-D5: conferido no estado persistido, depois das travas; vale para todos os perfis e não há reversão por aqui
    if v_atual.anonimizado_em is not null then
      raise exception 'cadastro anonimizado não admite alteração' using errcode = 'RS006';
    end if;
    if v_atual.versao is distinct from p_versao_esperada then
      raise exception 'versão esperada divergente (esperada %, atual %)', p_versao_esperada, v_atual.versao using errcode = 'RS001';
    end if;
    -- B07: entrada ou saída de room service com reservas vinculadas
    if v_tipo_novo is distinct from v_atual.tipo and 'roomservice' in (v_tipo_novo, v_atual.tipo)
       and exists (select 1 from public.reservas r where r.hospede_id = p_id) then
      raise exception 'há reservas vinculadas: não é possível mudar o tipo de/para room service; cadastre outro hóspede' using errcode = 'RS016';
    end if;
    update public.hospedes h set
      nome = case when p_dados ? 'nome' then p_dados ->> 'nome' else h.nome end,
      apto = case when p_dados ? 'apto' then p_dados ->> 'apto' else h.apto end,
      codigo_reserva = case when p_dados ? 'codigo_reserva' then p_dados ->> 'codigo_reserva' else h.codigo_reserva end,
      telefone = case when p_dados ? 'telefone' then p_dados ->> 'telefone' else h.telefone end,
      tipo = case when p_dados ? 'tipo' then p_dados ->> 'tipo' else h.tipo end,
      ultima_operacao_id = v_op
    where h.id = p_id returning * into v_res;
  end if;

  perform aud_interno.registrar_auditoria(v_op, 'HOSPEDE');
  return to_jsonb(v_res);
end $$;

revoke all on function public.registrar_evento_sessao(text) from public, anon, authenticated, service_role, rotina_no_show;
revoke all on function public.salvar_hospede(uuid, jsonb, bigint) from public, anon, authenticated, service_role, rotina_no_show;
grant execute on function public.registrar_evento_sessao(text) to authenticated;
grant execute on function public.salvar_hospede(uuid, jsonb, bigint) to authenticated;
