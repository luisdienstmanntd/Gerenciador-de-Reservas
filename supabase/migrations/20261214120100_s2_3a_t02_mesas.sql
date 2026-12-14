-- S2.3a / T02 mesas (EEP 5.2): colunas preparatórias. Mesas 1..18 (numerada) e ROOM (room_service, virtual) preservadas.
-- Sem F41/F29/I09/transferência/cronômetro e sem mudança de privilégios (S2.4).
do $$
declare n_antes bigint;
begin
  if to_regclass('public.mesas') is null then
    raise exception 'S2.3a T02: tabela public.mesas ausente';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'mesas'
               and column_name in ('ativa', 'versao', 'ultima_operacao_id')) then
    raise exception 'S2.3a T02: mesas já possui coluna da S2.3a (estado inesperado)';
  end if;
  select count(*) into n_antes from public.mesas
   where (identificador in ('1','2','3','4','5','6','7','8','9','10','11','12','13','14','15','16','17','18') and tipo = 'numerada')
      or (identificador = 'ROOM' and tipo = 'room_service');
  if n_antes <> 19 then
    raise exception 'S2.3a T02: esperadas as 18 mesas físicas e ROOM semeadas; encontradas % conforme o esperado', n_antes;
  end if;
end $$;

alter table public.mesas
  add column ativa boolean not null default true,
  add column versao bigint not null default 1,
  add column ultima_operacao_id uuid;
