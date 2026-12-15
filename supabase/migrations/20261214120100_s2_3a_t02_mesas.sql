-- S2.3a / T02 mesas (EEP 5.2): colunas preparatórias. Mesas 1..18 (numerada) e ROOM (room_service, virtual) preservadas.
-- Sem F41/F29/I09/transferência/cronômetro e sem mudança de privilégios (S2.4).
-- Pré-condição (H03): a base inicial tem EXATAMENTE as 19 mesas semeadas; qualquer ausência, tipo incompatível ou registro
-- adicional faz a migration falhar (nada é removido nem corrigido). Não cria restrição permanente: F41 poderá cadastrar mesas físicas.
do $$
declare n_total bigint; n_esperadas bigint;
begin
  if to_regclass('public.mesas') is null then
    raise exception 'S2.3a T02: tabela public.mesas ausente';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'mesas'
               and column_name in ('ativa', 'versao', 'ultima_operacao_id')) then
    raise exception 'S2.3a T02: mesas já possui coluna da S2.3a (estado inesperado)';
  end if;
  select count(*) into n_total from public.mesas;
  select count(*) into n_esperadas from public.mesas
   where (identificador in ('1','2','3','4','5','6','7','8','9','10','11','12','13','14','15','16','17','18') and tipo = 'numerada')
      or (identificador = 'ROOM' and tipo = 'room_service');
  if n_total <> 19 or n_esperadas <> 19 then
    raise exception 'S2.3a T02: esperadas exatamente as 18 mesas físicas (numerada) e ROOM (room_service); total=%, conforme o esperado=%', n_total, n_esperadas;
  end if;
end $$;

alter table public.mesas
  add column ativa boolean not null default true,
  add column versao bigint not null default 1,
  add column ultima_operacao_id uuid;
