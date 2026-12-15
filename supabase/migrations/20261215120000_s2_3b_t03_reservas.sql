-- S2.3b / T03 reservas (EEP 5.3): colunas novas e CHECKs declarativos coerentes com elas. NÃO destrutiva.
-- Preserva colunas, índices, gatilhos, funções, views, políticas e privilégios legados (inclui conflito_posicao_legado,
-- fora_grade_roomservice, evento_reserva_id e reservas_posicao_ativa_unica). Sem G01, F02/G02, F19/F31, índices I01/I03/I09/I10.
-- Pré-condição (sem backfill, sem UPDATE, sem DELETE): a tabela deve estar VAZIA (base reconstruída; E-13 não decidida) e
-- nenhuma coluna da S2.3b pode existir. `natureza` não tem padrão: não se classifica nada automaticamente.
-- Adiadas para a S2.3c/fatia funcional: equivalência fora_grade_roomservice = (tipo_cliente = 'roomservice') (depende de G02 e da
-- substituição do gatilho legado), unicidade/índices e demais [Δ] de T03 (posicao, paxs, inicio/fim, origem_dados, FKs).
do $$
declare n bigint;
begin
  if to_regclass('public.reservas') is null then
    raise exception 'S2.3b T03: tabela public.reservas ausente';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'reservas'
               and column_name in ('natureza', 'tipo_cliente', 'status_recepcao', 'no_show_em', 'obs_atendimento', 'versao', 'ultima_operacao_id')) then
    raise exception 'S2.3b T03: reservas já possui coluna da S2.3b (estado inesperado)';
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.reservas'::regclass
             and conname in ('reservas_natureza_check', 'reservas_tipo_cliente_dominio_check', 'reservas_tipo_cliente_natureza_check',
                             'reservas_natureza_reserva_check', 'reservas_natureza_derivado_check', 'reservas_natureza_bloqueio_check',
                             'reservas_status_recepcao_check', 'reservas_no_show_em_check', 'reservas_inicio_mesa_chegou_check',
                             'reservas_roomservice_no_show_check')) then
    raise exception 'S2.3b T03: restrição da S2.3b já existe (estado inesperado)';
  end if;
  select count(*) into n from public.reservas;
  if n <> 0 then
    raise exception 'S2.3b T03: reservas deveria estar vazia (base reconstruída); encontrados % registro(s); nenhum foi alterado ou removido (migração de dados = E-13)', n;
  end if;
end $$;

alter table public.reservas
  add column natureza text not null,
  add column tipo_cliente text,
  add column status_recepcao text not null default 'aguardando',
  add column no_show_em timestamptz,
  add column obs_atendimento text,
  add column versao bigint not null default 1,
  add column ultima_operacao_id uuid;

alter table public.reservas
  add constraint reservas_natureza_check check (natureza in ('reserva', 'bloqueio_manual', 'bloqueio_automatico', 'bloqueio_derivado', 'linha_sem_cliente')),
  add constraint reservas_tipo_cliente_dominio_check check (tipo_cliente is null or tipo_cliente in ('hospede', 'externo', 'passante', 'cortesia', 'roomservice')),
  add constraint reservas_tipo_cliente_natureza_check check ((natureza = 'reserva') = (tipo_cliente is not null)),
  add constraint reservas_natureza_reserva_check check ((natureza = 'reserva') = (hospede_id is not null and not bloqueado and not somente_hospedes)),
  add constraint reservas_natureza_derivado_check check ((natureza = 'bloqueio_derivado') = (bloqueio_origem_id is not null)),
  add constraint reservas_natureza_bloqueio_check check (natureza in ('reserva', 'linha_sem_cliente') or (bloqueado or somente_hospedes)),
  add constraint reservas_status_recepcao_check check (status_recepcao in ('aguardando', 'chegou', 'no_show')),
  add constraint reservas_no_show_em_check check ((status_recepcao = 'no_show') = (no_show_em is not null)),
  add constraint reservas_inicio_mesa_chegou_check check (inicio_mesa is null or status_recepcao = 'chegou'),
  add constraint reservas_roomservice_no_show_check check (not (fora_grade_roomservice and status_recepcao = 'no_show'));

-- Pós-condição: as 10 restrições existem e validadas; objetos legados preservados.
do $$
declare n bigint;
begin
  select count(*) into n from pg_constraint
   where conrelid = 'public.reservas'::regclass and convalidated and conname like any (array['reservas\_natureza\_%', 'reservas\_tipo\_cliente\_%', 'reservas\_status\_recepcao\_check', 'reservas\_no\_show\_em\_check', 'reservas\_inicio\_mesa\_chegou\_check', 'reservas\_roomservice\_no\_show\_check']);
  if n <> 10 then raise exception 'S2.3b T03: esperadas 10 restrições novas validadas, encontradas %', n; end if;
  if to_regclass('public.reservas_posicao_ativa_unica') is null then
    raise exception 'S2.3b T03: índice legado reservas_posicao_ativa_unica não pode ser removido';
  end if;
end $$;
