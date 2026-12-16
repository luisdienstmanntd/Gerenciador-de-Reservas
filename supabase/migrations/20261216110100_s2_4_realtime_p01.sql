-- S2.4 / migration 2 — P01: publicação supabase_realtime exatamente {config_dia, config_sistema, sinais_realtime} (EEP 9; AC-RT-01..03).
-- Retira `reservas` e `notificacoes` da publicação (as tabelas permanecem). REPLICA IDENTITY FULL permanece em config_dia/config_sistema; T12 em DEFAULT.
-- REPLICA IDENTITY FULL de reservas/notificacoes NÃO é revertido aqui (fora da publicação não há emissão; reversão adiada para evitar alteração de tabela quente).
do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    raise exception 'S2.4: pré-condição: publicação supabase_realtime ausente';
  end if;
  if exists (select 1 from pg_publication p where p.pubname = 'supabase_realtime' and p.puballtables) then
    raise exception 'S2.4: pré-condição: publicação FOR ALL TABLES não é suportada por esta migration';
  end if;
end $$;

do $$
declare t text;
begin
  foreach t in array array['reservas', 'notificacoes'] loop
    if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime drop table public.%I', t);
    end if;
  end loop;
  foreach t in array array['config_dia', 'config_sistema', 'sinais_realtime'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

alter table public.config_dia replica identity full;
alter table public.config_sistema replica identity full;
alter table public.sinais_realtime replica identity default;

do $$
begin
  if (select array_agg(tablename order by tablename) from pg_publication_tables where pubname = 'supabase_realtime')
     is distinct from array['config_dia', 'config_sistema', 'sinais_realtime']::name[] then
    raise exception 'S2.4: pós-condição: publicação supabase_realtime divergente';
  end if;
end $$;
