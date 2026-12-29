-- REL-02 — contexto histórico na reserva, estrutura do cadastro principal, F02, G06, F32 e retorno explícito da F36
-- (docs/REL-adendo-proposto.md e docs/REL-01-aceite-e-plano.md §3; H12 aprovado). Sem backfill, sem concessões, sem função nova.
do $$
begin
  if to_regprocedure('public.salvar_hospede(uuid,jsonb,bigint)') is null or to_regprocedure('public.ler_reservas(date,date,text)') is null
     or not exists (select 1 from pg_trigger where tgname = 'trg_g06_verificar_linhas' and tgrelid = 'public.reservas'::regclass) then
    raise exception 'REL-02: pré-condição: cadeia FF1 incompleta';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public'
             and ((table_name = 'reservas' and column_name in ('apto_reserva', 'codigo_hospedagem')) or (table_name = 'hospedes' and column_name = 'principal_id'))) then
    raise exception 'REL-02: coluna já existe (estado inesperado)';
  end if;
end $$;

-- Contexto da ocasião: nulo = desconhecido; só em reserva real; nunca vazio. Nada é copiado do cadastro.
alter table public.reservas
  add column apto_reserva text,
  add column codigo_hospedagem text,
  add constraint reservas_contexto_natureza_check check (natureza = 'reserva' or (apto_reserva is null and codigo_hospedagem is null)),
  add constraint reservas_apto_reserva_check check (apto_reserva !~ '^\s*$'),
  add constraint reservas_codigo_hospedagem_check check (codigo_hospedagem !~ '^\s*$');

-- Cadastro principal: só a estrutura. Um nível, ciclos, travas e agrupamento dependem das funções futuras (FF3).
alter table public.hospedes
  add column principal_id uuid,
  add constraint hospedes_principal_id_fkey foreign key (principal_id) references public.hospedes (id) on delete restrict,
  add constraint hospedes_principal_id_check check (principal_id <> id);

-- F02
create or replace function public.classificar_grade_reserva() returns trigger
language plpgsql security invoker set search_path = ''
as $$
begin
  if tg_op = 'INSERT' or new.hospede_id is distinct from old.hospede_id then
    if new.natureza = 'reserva' then
      -- REL-02: na INSERÇÃO o tipo informado prevalece; NULL (omitido) usa o cadastro. Na troca de titular continua a recaptura.
      if tg_op <> 'INSERT' or new.tipo_cliente is null then
        new.tipo_cliente := (select h.tipo from public.hospedes h where h.id = new.hospede_id);
      end if;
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

-- G06: a categoria passa a disparar a verificação (a função não muda)
create or replace trigger trg_g06_verificar_linhas before insert or update of data, original_base, posicao, cancelado_em, natureza, bloqueado, somente_hospedes, hospede_id, fora_grade_roomservice, tipo_cliente
  on public.reservas for each row execute function public.verificar_linhas_grade();

-- F32: apartamento e código vêm da reserva (mesmas chaves, perfis e concessões)
create or replace function public.ler_reservas(p_de date, p_ate date, p_filtro text default null) returns jsonb[]
language plpgsql volatile security definer set search_path = ''
as $$
declare v_perfil text; v_hoje date := public.dia_operacional(); v_res jsonb[];
begin
  v_perfil := public.perfil_atual();
  if auth.uid() is null or v_perfil is null then
    raise exception 'perfil ativo obrigatório' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_de > p_ate then
    raise exception 'intervalo de datas inválido' using errcode = '22023';
  end if;
  if p_filtro is not null and p_filtro <> 'pendencias_chegada' then
    raise exception 'filtro desconhecido' using errcode = '22023';
  end if;
  if p_filtro = 'pendencias_chegada' and v_perfil <> 'gerencia' then
    raise exception 'filtro restrito à gerência' using errcode = '42501';
  end if;
  with base as (
    select r.*, h.nome as h_nome, h.telefone as h_telefone, h.tipo as h_tipo,
           (r.natureza = 'reserva' and r.cancelado_em is null and not r.fora_grade_roomservice
            and r.mesa_identificador is not null and r.mesa_identificador <> 'ROOM'
            and (exists (select 1 from public.reservas o
                         where o.data = r.data and o.id <> r.id and o.mesa_identificador = r.mesa_identificador
                           and o.natureza = 'reserva' and o.cancelado_em is null and not o.fora_grade_roomservice)
                 -- F41: mesa desativada com reserva futura ainda não iniciada (nada é desatribuído; só sinaliza)
                 or (r.data >= v_hoje and r.inicio_mesa is null and r.fim_mesa is null
                     and exists (select 1 from public.mesas m where m.identificador = r.mesa_identificador and not m.ativa)))) as conflito_mesa,
           (r.data < v_hoje and r.natureza = 'reserva' and r.cancelado_em is null and not r.fora_grade_roomservice
            and r.tipo_cliente is distinct from 'roomservice' and r.status_recepcao = 'chegou' and r.inicio_mesa is null
            and not exists (select 1 from public.notificacoes n where n.reserva_id = r.id and n.tipo_evento = 'chegada_sem_cronometro' and n.resolvido_em is not null)) as pendencia
      from public.reservas r left join public.hospedes h on h.id = r.hospede_id
     where r.data between p_de and p_ate
  ), vis as (
    select * from base b
     where case v_perfil
             -- Osteria (adendo H06): só reservas reais não canceladas (sem bloqueios nem linhas sem cliente), hoje+ ou atendimento em curso
             when 'osteria' then (b.natureza = 'reserva' and b.cancelado_em is null
                                  and (b.data >= v_hoje or (b.inicio_mesa is not null and b.fim_mesa is null)))
             when 'financeiro' then b.natureza = 'reserva'
             else true end
       and (p_filtro is null or b.pendencia)
  )
  select coalesce(array_agg(
    case v_perfil
      when 'financeiro' then jsonb_build_object(
        'id', v.id, 'data', v.data, 'horario', v.horario, 'paxs', v.paxs, 'chd', v.chd, 'pagamento', v.pagamento,
        'cancelado_em', v.cancelado_em, 'status_recepcao', v.status_recepcao,
        'hospede', jsonb_build_object('id', v.hospede_id, 'nome', v.h_nome, 'apto', v.apto_reserva, 'codigo_reserva', v.codigo_hospedagem, 'tipo', v.h_tipo))
      when 'osteria' then jsonb_build_object(
        'id', v.id, 'data', v.data, 'horario', v.horario, 'original_base', v.original_base, 'posicao', v.posicao, 'paxs', v.paxs, 'chd', v.chd,
        'mesa_identificador', v.mesa_identificador, 'status_recepcao', v.status_recepcao, 'inicio_mesa', v.inicio_mesa, 'fim_mesa', v.fim_mesa,
        'obs', v.obs, 'obs_atendimento', v.obs_atendimento, 'versao', v.versao, 'conflito_mesa', v.conflito_mesa,
        'hospede', jsonb_build_object('nome', v.h_nome, 'apto', v.apto_reserva, 'tipo', v.h_tipo))
      else jsonb_build_object(
        'id', v.id, 'hospede_id', v.hospede_id, 'mesa_identificador', v.mesa_identificador, 'data', v.data, 'horario', v.horario,
        'original_base', v.original_base, 'posicao', v.posicao, 'paxs', v.paxs, 'chd', v.chd, 'avulsa', v.avulsa, 'obs', v.obs,
        'bloqueado', v.bloqueado, 'somente_hospedes', v.somente_hospedes, 'pagamento', v.pagamento, 'menu_degustacao', v.menu_degustacao,
        'inicio_mesa', v.inicio_mesa, 'fim_mesa', v.fim_mesa, 'criado_em', v.criado_em, 'atualizado_em', v.atualizado_em,
        'bloqueio_origem_id', v.bloqueio_origem_id, 'cancelado_em', v.cancelado_em, 'deposito_retido', v.deposito_retido,
        'origem_dados', v.origem_dados, 'confiavel_para_tempo', v.confiavel_para_tempo, 'fora_grade_roomservice', v.fora_grade_roomservice,
        'natureza', v.natureza, 'tipo_cliente', v.tipo_cliente, 'status_recepcao', v.status_recepcao, 'no_show_em', v.no_show_em,
        'obs_atendimento', v.obs_atendimento, 'versao', v.versao, 'conflito_mesa', v.conflito_mesa,
        'hospede', jsonb_build_object('id', v.hospede_id, 'nome', v.h_nome, 'apto', v.apto_reserva, 'telefone', v.h_telefone, 'codigo_reserva', v.codigo_hospedagem, 'tipo', v.h_tipo))
        || case when v_perfil = 'gerencia' then jsonb_build_object('pendencia_chegada_sem_cronometro', v.pendencia) else '{}'::jsonb end
    end order by v.data, v.horario, v.posicao, v.id), '{}'::jsonb[])
    into v_res from vis v;
  return v_res;
end $$;

-- F36: mesmo corpo da FF1; muda apenas o retorno
create or replace function public.salvar_hospede(p_id uuid, p_dados jsonb, p_versao_esperada bigint default null) returns jsonb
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
  -- REL-02 (H12): contrato explícito; nenhuma coluna interna, presente ou futura, é devolvida
  return jsonb_build_object('id', v_res.id, 'nome', v_res.nome, 'apto', v_res.apto, 'codigo_reserva', v_res.codigo_reserva,
    'telefone', v_res.telefone, 'tipo', v_res.tipo, 'versao', v_res.versao);
end $$;
