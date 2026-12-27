-- FF1 (primeira fatia funcional pós-E-07) 1/4 — CHECK de room service (EEP 5.3; item CHK:reservas:7 do diagnóstico E2; decisão FF1-D3).
-- Incremental e não destrutiva: não reclassifica nem corrige dado algum. Se houver linha incompatível, a migration ABORTA (decisão de negócio).
-- O gatilho F02/G02 continua sendo quem deriva o valor; a CHECK é a defesa declarativa caso o gatilho seja contornado.
do $$
declare n bigint;
begin
  if to_regprocedure('public.classificar_grade_reserva()') is null then raise exception 'FF1: pré-condição: F02 ausente'; end if;
  select count(*) into n from public.reservas where fora_grade_roomservice is distinct from coalesce(tipo_cliente = 'roomservice', false);
  if n <> 0 then
    raise exception 'FF1: % reserva(s) com fora_grade_roomservice incompatível com tipo_cliente; nada alterado (exige decisão do proprietário)', n;
  end if;
end $$;

alter table public.reservas
  add constraint reservas_fora_grade_roomservice_check check (fora_grade_roomservice = coalesce(tipo_cliente = 'roomservice', false));
