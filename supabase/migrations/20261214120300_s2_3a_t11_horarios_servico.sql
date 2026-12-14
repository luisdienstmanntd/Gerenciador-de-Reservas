-- S2.3a / T11 horarios_servico (EEP 5.12): tabela de horários de serviço, semeada com os 7 horários padrão (3 posições base, ativos).
-- Nasce FECHADA: RLS ligada, sem política e sem privilégio de API. A leitura direta por authenticated prevista na EEP fica
-- POSTERGADA (estado intermediário, não divergência definitiva) até haver política definida e testada (S2.4).
-- Sem F15/F27/G01, sem linhas extras, sem relação com mesas físicas ou limite de pessoas.
create table public.horarios_servico (
  horario time primary key,
  linhas_base int not null,
  ativo boolean not null default true,
  versao bigint not null default 1,
  ultima_operacao_id uuid,
  atualizado_em timestamptz not null default now(),
  constraint horarios_servico_linhas_base_check check (linhas_base between 1 and 3)
);

alter table public.horarios_servico enable row level security;
revoke all on table public.horarios_servico from public, anon, authenticated, service_role;

insert into public.horarios_servico (horario, linhas_base) values
  ('20:00', 3), ('20:30', 3), ('21:00', 3), ('21:30', 3), ('22:00', 3), ('22:30', 3), ('23:00', 3);

do $$
declare c pg_class%rowtype; n bigint;
begin
  select * into c from pg_class where oid = 'public.horarios_servico'::regclass;
  if not c.relrowsecurity then raise exception 'S2.3a T11: RLS não habilitada'; end if;
  select count(*) into n from aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a where a.grantee <> c.relowner;
  if n > 0 then raise exception 'S2.3a T11: tabela deveria nascer fechada, mas há % concessão(ões) a não-proprietários', n; end if;
  if exists (select 1 from pg_policy where polrelid = c.oid) then raise exception 'S2.3a T11: política inesperada'; end if;
  select count(*) into n from public.horarios_servico where ativo and linhas_base = 3
     and horario in ('20:00','20:30','21:00','21:30','22:00','22:30','23:00');
  if n <> 7 or (select count(*) from public.horarios_servico) <> 7 then
    raise exception 'S2.3a T11: semente inesperada (esperados exatamente 7 horários ativos com 3 linhas base)';
  end if;
end $$;
