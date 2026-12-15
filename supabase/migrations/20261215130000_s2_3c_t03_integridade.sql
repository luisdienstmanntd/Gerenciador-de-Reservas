-- S2.3c / T03 reservas (EEP 5.3): coerência complementar da natureza, CHECKs [Δ], FK hospede_id ON DELETE RESTRICT e índices I01/I03/I09/I10.
-- NÃO destrutiva: preserva reservas_posicao_ativa_unica, conflito_posicao_legado, fora_grade_roomservice, gatilhos e funções legados
-- (S2-D25). I01 COEXISTE com o índice legado (proteção dupla; nenhuma janela sem unicidade). Sem backfill/UPDATE/DELETE/DROP CASCADE.
-- Ordem: (1) coerência da natureza; (2) CHECKs [Δ]; (3) FK; (4) índices (I01 só depois da coerência estabelecida).
-- Pré-condição: tabela vazia (base reconstruída; E-13), nenhuma restrição/índice desta migration preexistente, FK de hospede_id única e NO ACTION.
-- Dependências reservadas: equivalência fora_grade_roomservice × tipo_cliente (G02), validação de mesa ativa e origem elegível do bloqueio
-- derivado (funções), imutabilidade da natureza (G11), G07, G01, F14, E-07.
do $$
declare n bigint; fk record;
begin
  if to_regclass('public.reservas') is null then raise exception 'S2.3c T03: tabela public.reservas ausente'; end if;
  if not exists (select 1 from pg_attribute where attrelid = 'public.reservas'::regclass and attname = 'natureza' and not attisdropped) then
    raise exception 'S2.3c T03: coluna natureza ausente (S2.3b não aplicada)';
  end if;
  select count(*) into n from public.reservas;
  if n <> 0 then
    raise exception 'S2.3c T03: reservas deveria estar vazia (base reconstruída); encontrados % registro(s); nenhum foi alterado ou removido (E-13)', n;
  end if;
  if exists (select 1 from pg_constraint where conrelid = 'public.reservas'::regclass
             and conname in ('reservas_natureza_hospede_check', 'reservas_linha_sem_cliente_check', 'reservas_posicao_check', 'reservas_pax_check',
                             'reservas_fim_mesa_inicio_check', 'reservas_fim_mesa_ordem_check', 'reservas_origem_dados_check')) then
    raise exception 'S2.3c T03: restrição da S2.3c já existe (estado inesperado)';
  end if;
  if exists (select 1 from pg_class where relnamespace = 'public'::regnamespace
             and relname in ('reservas_i01_posicao_ativa', 'reservas_i03_data_status', 'reservas_i09_mesa_ocupada', 'reservas_i10_em_andamento')) then
    raise exception 'S2.3c T03: índice da S2.3c já existe (estado inesperado)';
  end if;
  if to_regclass('public.reservas_posicao_ativa_unica') is null then
    raise exception 'S2.3c T03: índice legado reservas_posicao_ativa_unica ausente (estado inesperado)';
  end if;
  select count(*) into n from pg_constraint
   where conrelid = 'public.reservas'::regclass and contype = 'f' and confrelid = 'public.hospedes'::regclass
     and conkey = array[(select attnum from pg_attribute where attrelid = 'public.reservas'::regclass and attname = 'hospede_id')]::smallint[];
  if n <> 1 then raise exception 'S2.3c T03: esperada exatamente 1 FK reservas.hospede_id → hospedes, encontradas %', n; end if;
  select conname, confdeltype, confupdtype, confmatchtype, condeferrable, confkey into fk from pg_constraint
   where conrelid = 'public.reservas'::regclass and contype = 'f' and confrelid = 'public.hospedes'::regclass;
  if fk.confdeltype <> 'a' or fk.condeferrable or fk.confmatchtype <> 's'
     or fk.confkey <> array[(select attnum from pg_attribute where attrelid = 'public.hospedes'::regclass and attname = 'id')]::smallint[] then
    raise exception 'S2.3c T03: FK de hospede_id diferente da esperada (NO ACTION, não adiável, referência a hospedes.id): %', fk.conname;
  end if;
end $$;

-- (1) Coerência complementar da natureza (CHECKs sobre colunas da própria linha; sem consultas a outras tabelas).
--     Hospede só em reserva real; linha sem cliente nunca carrega marca de bloqueio (não mascara bloqueio ativo em I01).
alter table public.reservas
  add constraint reservas_natureza_hospede_check check ((natureza = 'reserva') = (hospede_id is not null)),
  add constraint reservas_linha_sem_cliente_check check (natureza <> 'linha_sem_cliente' or (not bloqueado and not somente_hospedes));

-- (2) CHECKs [Δ] de T03 (sem NOT VALID).
alter table public.reservas
  add constraint reservas_posicao_check check (posicao >= 0),
  add constraint reservas_pax_check check (paxs >= 0 and chd >= 0),
  add constraint reservas_fim_mesa_inicio_check check (fim_mesa is null or inicio_mesa is not null),
  add constraint reservas_fim_mesa_ordem_check check (fim_mesa is null or fim_mesa >= inicio_mesa),
  add constraint reservas_origem_dados_check check (origem_dados in ('sistema', 'importacao'));

-- (3) FK hospede_id → hospedes(id) ON DELETE RESTRICT: substituição atômica (mesma transação) da constraint real do catálogo.
do $$
declare nome text;
begin
  select conname into strict nome from pg_constraint
   where conrelid = 'public.reservas'::regclass and contype = 'f' and confrelid = 'public.hospedes'::regclass;
  execute format('alter table public.reservas drop constraint %I', nome);
  execute format('alter table public.reservas add constraint %I foreign key (hospede_id) references public.hospedes (id) on delete restrict', nome);
end $$;

-- (4) Índices (EEP 5.3). I01 coexiste com reservas_posicao_ativa_unica.
create unique index reservas_i01_posicao_ativa on public.reservas (data, original_base, posicao)
  where cancelado_em is null and not fora_grade_roomservice and natureza <> 'linha_sem_cliente';
create index reservas_i03_data_status on public.reservas (data, status_recepcao) where cancelado_em is null;
create unique index reservas_i09_mesa_ocupada on public.reservas (mesa_identificador)
  where inicio_mesa is not null and fim_mesa is null and cancelado_em is null and not fora_grade_roomservice and mesa_identificador <> 'ROOM';
create index reservas_i10_em_andamento on public.reservas (data) where inicio_mesa is not null and fim_mesa is null;

-- Pós-condição.
do $$
declare n bigint;
begin
  select count(*) into n from pg_constraint where conrelid = 'public.reservas'::regclass and convalidated
     and conname in ('reservas_natureza_hospede_check', 'reservas_linha_sem_cliente_check', 'reservas_posicao_check', 'reservas_pax_check',
                     'reservas_fim_mesa_inicio_check', 'reservas_fim_mesa_ordem_check', 'reservas_origem_dados_check');
  if n <> 7 then raise exception 'S2.3c T03: esperadas 7 restrições novas validadas, encontradas %', n; end if;
  select count(*) into n from pg_index i join pg_class c on c.oid = i.indexrelid
   where i.indrelid = 'public.reservas'::regclass and i.indisvalid and i.indisready
     and c.relname in ('reservas_i01_posicao_ativa', 'reservas_i03_data_status', 'reservas_i09_mesa_ocupada', 'reservas_i10_em_andamento');
  if n <> 4 then raise exception 'S2.3c T03: esperados 4 índices novos válidos, encontrados %', n; end if;
  if to_regclass('public.reservas_posicao_ativa_unica') is null then raise exception 'S2.3c T03: índice legado não pode ser removido'; end if;
  if not exists (select 1 from pg_constraint where conrelid = 'public.reservas'::regclass and contype = 'f' and confrelid = 'public.hospedes'::regclass and confdeltype = 'r') then
    raise exception 'S2.3c T03: FK de hospede_id não ficou RESTRICT';
  end if;
end $$;
