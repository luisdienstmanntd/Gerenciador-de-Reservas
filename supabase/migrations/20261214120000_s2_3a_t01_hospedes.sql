-- S2.3a / T01 hospedes (EEP 5.1): colunas preparatórias e restrição de nome não vazio.
-- Sem funções, gatilhos, anonimização nem mudança de privilégios (S2.4). Falha em estrutura ou dado inesperado.
do $$
declare n bigint;
begin
  if to_regclass('public.hospedes') is null then
    raise exception 'S2.3a T01: tabela public.hospedes ausente';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'hospedes'
               and column_name in ('versao', 'anonimizado_em', 'ultima_operacao_id')) then
    raise exception 'S2.3a T01: hospedes já possui coluna da S2.3a (estado inesperado)';
  end if;
  select count(*) into n from public.hospedes where nome is null or btrim(nome) = '';
  if n > 0 then
    raise exception 'S2.3a T01: % hospede(s) com nome vazio ou só de espaços; corrigir antes (nenhuma correção silenciosa)', n;
  end if;
end $$;

alter table public.hospedes
  add column versao bigint not null default 1,
  add column anonimizado_em timestamptz,
  add column ultima_operacao_id uuid,
  add constraint hospedes_nome_nao_vazio check (btrim(nome) <> '');
