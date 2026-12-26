-- FF1 4/4 — F41 administrar_mesa (EEP 6.5b) e ajuste da F32: conflito_mesa passa a sinalizar também mesa DESATIVADA em reserva futura.
do $$
begin
  if to_regprocedure('public.ler_reservas(date,date,text)') is null or to_regprocedure('public.f30_adquirir_travas(date[],text[],uuid[],boolean,text[])') is null then
    raise exception 'FF1: pré-condição: cadeia incompleta';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'administrar_mesa') then
    raise exception 'FF1: função já existe (estado inesperado)';
  end if;
end $$;

-- G01 em mesas (decisão S2-D24, ainda não implementada): a F41 depende do incremento de versao a cada UPDATE.
create trigger trg_g01_controle_atualizacao before update on public.mesas for each row execute function public.controle_versao_atualizacao();

-- Sem exclusão física; nunca cria, renomeia, ativa ou desativa a mesa especial (room_service).
create function public.administrar_mesa(p_acao text, p_identificador text, p_versao_esperada bigint default null) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare v_op uuid := gen_random_uuid(); v_atual public.mesas; v_res public.mesas; v_existe boolean;
begin
  if auth.uid() is null or public.perfil_atual() is distinct from 'gerencia' then
    raise exception 'administração de mesas: somente gerência' using errcode = '42501';
  end if;
  if p_acao is null or p_acao not in ('criar', 'ativar', 'desativar') or p_identificador is null then
    raise exception 'ação ou identificador inválidos' using errcode = '22023';
  end if;
  if p_acao = 'criar' and (p_identificador !~ '^[1-9][0-9]{0,3}$' or p_versao_esperada is not null) then
    raise exception 'mesa nova: identificador numérico (1 a 9999) e sem versão esperada' using errcode = '22023';
  end if;
  perform public.f30_adquirir_travas('{}', array[p_identificador], '{}', false, array['mesas']);
  select * into v_atual from public.mesas t where t.identificador = p_identificador;
  v_existe := found;
  if p_acao = 'criar' then
    if v_existe then raise exception 'mesa % já existe', p_identificador using errcode = '22023'; end if;
    insert into public.mesas (identificador, tipo, ativa, ultima_operacao_id) values (p_identificador, 'numerada', true, v_op) returning * into v_res;
  else
    if not v_existe then raise exception 'mesa inexistente' using errcode = '22023'; end if;
    if v_atual.tipo <> 'numerada' then raise exception 'a mesa especial de room service não é administrável' using errcode = '22023'; end if;
    if v_atual.versao is distinct from p_versao_esperada then
      raise exception 'versão esperada divergente (esperada %, atual %)', p_versao_esperada, v_atual.versao using errcode = 'RS001';
    end if;
    if v_atual.ativa = (p_acao = 'ativar') then
      raise exception 'a mesa % já está nessa situação', p_identificador using errcode = '22023';
    end if;
    if p_acao = 'desativar' and exists (select 1 from public.reservas r where r.mesa_identificador = p_identificador
                                        and r.inicio_mesa is not null and r.fim_mesa is null and r.cancelado_em is null) then
      raise exception 'mesa % ocupada por atendimento em curso', p_identificador using errcode = 'RS007';
    end if;
    update public.mesas t set ativa = (p_acao = 'ativar'), ultima_operacao_id = v_op where t.identificador = p_identificador returning * into v_res;
  end if;
  perform aud_interno.registrar_auditoria(v_op, 'MESA');
  return to_jsonb(v_res);
end $$;

revoke all on function public.administrar_mesa(text, text, bigint) from public, anon, authenticated, service_role, rotina_no_show;
grant execute on function public.administrar_mesa(text, text, bigint) to authenticated;

-- F32 (corpo da S2.3e, com o único acréscimo acima descrito; assinatura, colunas por perfil e concessões preservadas)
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
    select r.*, h.nome as h_nome, h.apto as h_apto, h.codigo_reserva as h_codigo, h.telefone as h_telefone, h.tipo as h_tipo,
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
        'hospede', jsonb_build_object('id', v.hospede_id, 'nome', v.h_nome, 'apto', v.h_apto, 'codigo_reserva', v.h_codigo, 'tipo', v.h_tipo))
      when 'osteria' then jsonb_build_object(
        'id', v.id, 'data', v.data, 'horario', v.horario, 'original_base', v.original_base, 'posicao', v.posicao, 'paxs', v.paxs, 'chd', v.chd,
        'mesa_identificador', v.mesa_identificador, 'status_recepcao', v.status_recepcao, 'inicio_mesa', v.inicio_mesa, 'fim_mesa', v.fim_mesa,
        'obs', v.obs, 'obs_atendimento', v.obs_atendimento, 'versao', v.versao, 'conflito_mesa', v.conflito_mesa,
        'hospede', jsonb_build_object('nome', v.h_nome, 'apto', v.h_apto, 'tipo', v.h_tipo))
      else jsonb_build_object(
        'id', v.id, 'hospede_id', v.hospede_id, 'mesa_identificador', v.mesa_identificador, 'data', v.data, 'horario', v.horario,
        'original_base', v.original_base, 'posicao', v.posicao, 'paxs', v.paxs, 'chd', v.chd, 'avulsa', v.avulsa, 'obs', v.obs,
        'bloqueado', v.bloqueado, 'somente_hospedes', v.somente_hospedes, 'pagamento', v.pagamento, 'menu_degustacao', v.menu_degustacao,
        'inicio_mesa', v.inicio_mesa, 'fim_mesa', v.fim_mesa, 'criado_em', v.criado_em, 'atualizado_em', v.atualizado_em,
        'bloqueio_origem_id', v.bloqueio_origem_id, 'cancelado_em', v.cancelado_em, 'deposito_retido', v.deposito_retido,
        'origem_dados', v.origem_dados, 'confiavel_para_tempo', v.confiavel_para_tempo, 'fora_grade_roomservice', v.fora_grade_roomservice,
        'natureza', v.natureza, 'tipo_cliente', v.tipo_cliente, 'status_recepcao', v.status_recepcao, 'no_show_em', v.no_show_em,
        'obs_atendimento', v.obs_atendimento, 'versao', v.versao, 'conflito_mesa', v.conflito_mesa,
        'hospede', jsonb_build_object('id', v.hospede_id, 'nome', v.h_nome, 'apto', v.h_apto, 'telefone', v.h_telefone, 'codigo_reserva', v.h_codigo, 'tipo', v.h_tipo))
        || case when v_perfil = 'gerencia' then jsonb_build_object('pendencia_chegada_sem_cronometro', v.pendencia) else '{}'::jsonb end
    end order by v.data, v.horario, v.posicao, v.id), '{}'::jsonb[])
    into v_res from vis v;
  return v_res;
end $$;
