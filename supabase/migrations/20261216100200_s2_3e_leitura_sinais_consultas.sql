-- S2.3e (3/4) — Leitura por perfil (F32), sinais Realtime (F38/G12/G13), consulta de execuções (F39) e consulta de log (F40).
-- NÃO destrutiva. Sem P01 (nenhuma tabela entra ou sai da publicação supabase_realtime), sem AF-08, sem política de leitura de T12
-- (depende da integração com o aplicativo/S2.4). F40 NÃO audita a leitura (CONSULTA_LOG pendente de decisão do proprietário).
-- Atomicidade: o replay envolve esta migration em begin/commit.

do $$
begin
  if to_regprocedure('public.perfil_atual()') is null or to_regprocedure('public.ler_notificacoes()') is null then
    raise exception 'S2.3e (3/4): migrations anteriores ausentes';
  end if;
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname in ('ler_reservas', 'emitir_sinal_realtime', 'consultar_execucoes', 'consultar_log')) then
    raise exception 'S2.3e (3/4): função da S2.3e já existe';
  end if;
  if to_regclass('public.sinais_realtime') is null or to_regclass('public.execucoes_rotina') is null or to_regclass('public.vw_log_auditoria') is null then
    raise exception 'S2.3e (3/4): estruturas necessárias ausentes';
  end if;
end $$;

-- F38 / G12 + G13 -------------------------------------------------------------------------------------------------------------
-- Sinal sem dado pessoal: chave técnica + instante. reservas: uma chave por data afetada (antiga e nova, em ordem crescente, para não
-- inverter a ordem de escrita entre sessões); notificacoes: chave única. Mesma transação do evento de negócio.
create function public.emitir_sinal_realtime() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare v_chaves text[];
begin
  if tg_table_name = 'reservas' then
    if tg_op = 'INSERT' then v_chaves := array['reservas:' || to_char(new.data, 'YYYY-MM-DD')];
    elsif tg_op = 'DELETE' then v_chaves := array['reservas:' || to_char(old.data, 'YYYY-MM-DD')];
    else v_chaves := (select array_agg(distinct 'reservas:' || to_char(d, 'YYYY-MM-DD') order by 'reservas:' || to_char(d, 'YYYY-MM-DD')) from unnest(array[old.data, new.data]) d);
    end if;
  else
    v_chaves := array['notificacoes'];
  end if;
  insert into public.sinais_realtime(chave, atualizado_em)
  select k, now() from unnest(v_chaves) k order by k
  on conflict (chave) do update set atualizado_em = now();
  return null;
end $$;
create trigger trg_g12_sinal_reservas after insert or update or delete on public.reservas for each row execute function public.emitir_sinal_realtime();
create trigger trg_g13_sinal_notificacoes after insert or update or delete on public.notificacoes for each row execute function public.emitir_sinal_realtime();

-- F32 ------------------------------------------------------------------------------------------------------------------------
-- Colunas e linhas por perfil (matriz 8.3), listas EXPLÍCITAS (sem select *); nenhum nome de coluna vem do chamador.
-- Janela (E-04): recepção, financeiro e gerência leem qualquer data; osteria lê hoje+ e, de datas anteriores, só atendimentos em curso.
-- Osteria: somente reservas reais não canceladas, com `versao` (controle de concorrência de F14a–c); ver docs/S2.3e-adendo-H06.md.
-- conflito_mesa: outra reserva ativa da mesma data com a mesma mesa física (atribuição antecipada repetida; não aplicável a ROOM).
-- pendencia_chegada_sem_cronometro (só gerência, E-12): dia anterior, chegou, sem cronômetro, ainda não resolvida por F13.
create function public.ler_reservas(p_de date, p_ate date, p_filtro text default null) returns jsonb[]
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
            and exists (select 1 from public.reservas o
                         where o.data = r.data and o.id <> r.id and o.mesa_identificador = r.mesa_identificador
                           and o.natureza = 'reserva' and o.cancelado_em is null and not o.fora_grade_roomservice)) as conflito_mesa,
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

-- F39 ------------------------------------------------------------------------------------------------------------------------
-- Somente gerência; NUNCA devolve o token (posse da execução).
create function public.consultar_execucoes(p_limite integer default 50)
returns table (id uuid, rotina text, referencia date, tentativa integer, status text, anterior_id uuid, iniciado_em timestamptz,
               posse_ate timestamptz, concluido_em timestamptz, quantidade integer, quantidade_pendencias integer, detalhe text)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null or public.perfil_atual() is distinct from 'gerencia' then
    raise exception 'restrito à gerência' using errcode = '42501';
  end if;
  if p_limite is null or p_limite < 1 or p_limite > 200 then
    raise exception 'limite inválido (1..200)' using errcode = '22023';
  end if;
  return query
    select e.id, e.rotina, e.referencia, e.tentativa, e.status, e.anterior_id, e.iniciado_em, e.posse_ate, e.concluido_em, e.quantidade, e.quantidade_pendencias, e.detalhe
      from public.execucoes_rotina e order by e.iniciado_em desc, e.id limit p_limite;
end $$;

-- F40 ------------------------------------------------------------------------------------------------------------------------
-- Somente gerência; colunas de V05 (vw_log_auditoria, reaproveitada); intervalo <= 93 dias; sem auditoria de leitura (decisão pendente).
create function public.consultar_log(p_de date, p_ate date, p_acao text default null, p_reserva uuid default null, p_limite integer default 200)
returns setof public.vw_log_auditoria
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if auth.uid() is null or public.perfil_atual() is distinct from 'gerencia' then
    raise exception 'restrito à gerência' using errcode = '42501';
  end if;
  if p_de is null or p_ate is null or p_de > p_ate or p_ate - p_de > 93 then
    raise exception 'intervalo inválido (máximo de 93 dias)' using errcode = '22023';
  end if;
  if p_limite is null or p_limite < 1 or p_limite > 500 then
    raise exception 'limite inválido (1..500)' using errcode = '22023';
  end if;
  if p_acao is not null and p_acao not in ('CRIAR','EDITAR','MOVER','EXCLUIR','DESBLOQUEAR','CANCELAR','RESTAURAR','RECRIAR','OBSERVAR','NOSHOW','CONFIG',
                                           'LOGIN','LOGOUT','STATUS_RECEPCAO','ATENDIMENTO','MESA','HOSPEDE','NOTIFICACAO','CORRECAO') then
    raise exception 'ação desconhecida' using errcode = '22023';
  end if;
  return query
    select * from public.vw_log_auditoria v
     where v.data_alteracao between p_de and p_ate and (p_acao is null or v.acao = p_acao) and (p_reserva is null or v.reserva_id = p_reserva)
     order by v.criado_em desc, v.id limit p_limite;
end $$;

-- Privilégios ----------------------------------------------------------------------------------------------------------------
revoke all on function public.emitir_sinal_realtime() from public, anon, authenticated, service_role;
revoke all on function public.ler_reservas(date, date, text) from public, anon, authenticated, service_role;
revoke all on function public.consultar_execucoes(integer) from public, anon, authenticated, service_role;
revoke all on function public.consultar_log(date, date, text, uuid, integer) from public, anon, authenticated, service_role;
grant execute on function public.ler_reservas(date, date, text) to authenticated;
grant execute on function public.consultar_execucoes(integer) to authenticated;
grant execute on function public.consultar_log(date, date, text, uuid, integer) to authenticated;

do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('sinais_realtime', 'execucoes_rotina')) then
    raise exception 'S2.3e (3/4): P01 não faz parte desta fatia';
  end if;
end $$;
