-- S2.4b / migration 3 — chaves identificadoras das 7 entidades auditáveis são imutáveis (EEP 5.4: o vínculo de auditoria é por (entidade, entidade_id) estável).
-- Auditoria da alteração de chave: config_sistema.id já é imutável pelo CHECK (id = 1); nas demais (reservas.id, hospedes.id, config_dia.data, horarios_servico.horario,
-- mesas.identificador, notificacoes.id) nenhuma restrição existente impede o UPDATE da chave quando a linha não é referenciada — o identificador antigo sumiria do vínculo sem tombstone.
-- Proteção: BEFORE UPDATE rejeita (RS006, como as demais imutabilidades) qualquer mudança da chave. Renomear = excluir (com tombstone) + criar, por função pública própria.
do $$
begin
  if to_regprocedure('aud_interno.verificar_log()') is null or to_regprocedure('aud_interno.capturar()') is null then
    raise exception 'S2.4b: pré-condição: migrations 1 e 2 (ledger/registro/verificação) ausentes';
  end if;
end $$;

create or replace function aud_interno.proibir_mudanca_chave() returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if to_jsonb(new) -> tg_argv[0] is distinct from to_jsonb(old) -> tg_argv[0] then
    raise exception 'a chave identificadora % de % é imutável (excluir e criar com nova operação)', tg_argv[0], tg_table_name using errcode = 'RS006';
  end if;
  return new;
end $$;

drop trigger if exists zz_aud_chave on public.reservas;
create trigger zz_aud_chave before update of id on public.reservas for each row execute function aud_interno.proibir_mudanca_chave('id');
drop trigger if exists zz_aud_chave on public.hospedes;
create trigger zz_aud_chave before update of id on public.hospedes for each row execute function aud_interno.proibir_mudanca_chave('id');
drop trigger if exists zz_aud_chave on public.config_dia;
create trigger zz_aud_chave before update of data on public.config_dia for each row execute function aud_interno.proibir_mudanca_chave('data');
drop trigger if exists zz_aud_chave on public.config_sistema;
create trigger zz_aud_chave before update of id on public.config_sistema for each row execute function aud_interno.proibir_mudanca_chave('id');
drop trigger if exists zz_aud_chave on public.horarios_servico;
create trigger zz_aud_chave before update of horario on public.horarios_servico for each row execute function aud_interno.proibir_mudanca_chave('horario');
drop trigger if exists zz_aud_chave on public.mesas;
create trigger zz_aud_chave before update of identificador on public.mesas for each row execute function aud_interno.proibir_mudanca_chave('identificador');
drop trigger if exists zz_aud_chave on public.notificacoes;
create trigger zz_aud_chave before update of id on public.notificacoes for each row execute function aud_interno.proibir_mudanca_chave('id');

revoke all on all functions in schema aud_interno from public, anon, authenticated, service_role, rotina_no_show;
