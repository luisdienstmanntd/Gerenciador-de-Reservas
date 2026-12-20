-- S2.4 / E-07 — PROTÓTIPO de prova técnica de F19 (G10) e F31 (EEP 5.4, 10.1, E-07). SOMENTE INFRAESTRUTURA DESCARTÁVEL DE TESTES.
-- NÃO é migration, NÃO integra a cadeia oficial (supabase/migrations), NÃO é implementação definitiva de F19/F31 e não pode ser aplicado ao banco hospedado.
-- Mecanismo avaliado: livro-razão (ledger) por transação alimentado por gatilhos AFTER ROW + constraint triggers DEFERRABLE INITIALLY DEFERRED que, no
-- commit, confrontam ledger × reservas_log × cabeçalho × estado final das linhas. Pré-requisito: cadeia oficial (32 + S2.4) aplicada.
-- Limite declarado: proprietário/superusuário (que pode desabilitar gatilhos ou usar session_replication_role) não é alcançado.
create schema e07_proto;
revoke all on schema e07_proto from public;

create table e07_proto.ledger (
  txid bigint not null, entidade text not null, entidade_id text not null,
  existia_antes boolean not null, estado_antes jsonb, existe_depois boolean not null,
  ops uuid[] not null default '{}', op_nula boolean not null default false, op_reutilizada boolean not null default false,
  derivada boolean not null default false, retro boolean not null default false, em_curso boolean not null default false,
  op_declarada uuid, ref_id text, resolvida boolean not null default false, estado_pre_resolucao jsonb, primary key (txid, entidade, entidade_id));
revoke all on table e07_proto.ledger from public;

create function e07_proto.hash(p jsonb) returns text language sql immutable set search_path = ''
as $$ select encode(sha256(convert_to(p::text, 'UTF8')), 'hex') $$;

-- estado atual da linha (sem SQL dinâmico: um ramo por entidade). Canonização (H05): a função fixa TimeZone=UTC e DateStyle ISO durante a chamada, de modo que
-- datas/horários/instantes do jsonb não dependem da apresentação da sessão; as chaves são comparadas por tipo (nunca por ::text, que depende de DateStyle).
create function e07_proto.estado_atual(p_ent text, p_id text) returns jsonb language sql stable security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$ select case p_ent
  when 'reservas' then (select to_jsonb(t) from public.reservas t where t.id = p_id::uuid)
  when 'hospedes' then (select to_jsonb(t) from public.hospedes t where t.id = p_id::uuid)
  when 'config_dia' then (select to_jsonb(t) from public.config_dia t where t.data = p_id::date)
  when 'config_sistema' then (select to_jsonb(t) from public.config_sistema t where t.id = p_id::integer)
  when 'horarios_servico' then (select to_jsonb(t) from public.horarios_servico t where t.horario = p_id::time)
  when 'mesas' then (select to_jsonb(t) from public.mesas t where t.identificador = p_id)
  when 'notificacoes' then (select to_jsonb(t) from public.notificacoes t where t.id = p_id::uuid) end $$;

-- captura (AFTER ROW): registra o primeiro estado, a existência final e as operações observadas por (transação, entidade, id)
create function e07_proto.capturar() returns trigger language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare v_ent text := tg_argv[0]; v_key text := tg_argv[1]; v_tx bigint := txid_current();
  v_old jsonb; v_new jsonb; v_id text; v_op uuid; v_retro boolean := false; v_curso boolean := false; v_hoje date;
begin
  if tg_op <> 'INSERT' then v_old := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then v_new := to_jsonb(new); end if;
  v_id := coalesce(v_new, v_old) ->> v_key;
  v_op := (v_new ->> 'ultima_operacao_id')::uuid;
  if v_ent in ('reservas', 'config_dia') then
    v_hoje := public.dia_operacional();
    v_retro := coalesce(least((v_old ->> 'data')::date, (v_new ->> 'data')::date) < v_hoje, false);
    if v_ent = 'reservas' and tg_op <> 'INSERT' then v_curso := (v_old ->> 'inicio_mesa') is not null and (v_old ->> 'fim_mesa') is null; end if;
  end if;
  insert into e07_proto.ledger as l (txid, entidade, entidade_id, existia_antes, estado_antes, existe_depois, ops, op_nula, op_reutilizada, derivada, retro, em_curso, ref_id, resolvida)
  values (v_tx, v_ent, v_id, tg_op <> 'INSERT', v_old, tg_op <> 'DELETE', case when v_op is null then '{}'::uuid[] else array[v_op] end,
          tg_op <> 'DELETE' and v_op is null, tg_op = 'UPDATE' and v_op is not distinct from (v_old ->> 'ultima_operacao_id')::uuid,
          v_ent = 'notificacoes' and tg_op = 'INSERT', v_retro, v_curso, case when v_ent = 'notificacoes' then coalesce(v_new, v_old) ->> 'reserva_id' end,
          v_ent = 'notificacoes' and tg_op = 'UPDATE')
  on conflict (txid, entidade, entidade_id) do update set
    existe_depois = excluded.existe_depois,
    ops = case when v_op is null or v_op = any (l.ops) then l.ops else array_append(l.ops, v_op) end,
    op_nula = excluded.op_nula, retro = l.retro or excluded.retro, resolvida = l.resolvida or excluded.resolvida,
    -- H08.1: estado da notificação derivada imediatamente ANTES da primeira resolução (início da operação que a resolve, quando distinta da que a criou)
    estado_pre_resolucao = case when l.derivada and not l.resolvida and excluded.resolvida then excluded.estado_antes else l.estado_pre_resolucao end;
  return null;
end $$;

create function e07_proto.proibir_truncate() returns trigger language plpgsql security definer set search_path = ''
as $$ begin raise exception 'TRUNCATE de entidade auditável não é permitido' using errcode = 'RS011'; end $$;

-- Atribuição de efeito derivado (H03): a notificação derivada pertence à operação que alterou/excluiu a RESERVA de origem (reserva_id) na mesma transação.
-- Sem reserva de origem na transação, ou com operação indefinida, a atribuição é ambígua e a verificação rejeita (RS011).
create function e07_proto.op_da_derivada(p_txid bigint, p_ref text) returns uuid language sql stable security definer set search_path = ''
as $$ select case when r.existe_depois then case when cardinality(r.ops) = 1 and not r.op_nula then r.ops[1] end else r.op_declarada end
        from e07_proto.ledger r where r.txid = p_txid and r.entidade = 'reservas' and r.entidade_id = p_ref and not r.derivada $$;

-- Autoria coerente (usada no log por entidade e no cabeçalho): origem válida; usuário/perfil/execução coerentes com a transação.
create function e07_proto.checar_autoria(g public.reservas_log) returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if g.origem not in ('usuario', 'rotina', 'sistema') then raise exception 'origem % inválida para auditoria', g.origem using errcode = 'RS011'; end if;
  if g.usuario_id is distinct from auth.uid() then raise exception 'autor do log diverge do autor da transação' using errcode = 'RS011'; end if;
  if g.origem = 'usuario' then
    if g.perfil is null or g.perfil is distinct from public.perfil_atual() then raise exception 'perfil do log incompatível' using errcode = 'RS011'; end if;
    if g.execucao_id is not null then raise exception 'execucao_id em log de usuário' using errcode = 'RS011'; end if;
  else
    if g.perfil is not null then raise exception 'perfil em log de origem interna' using errcode = 'RS011'; end if;
    if g.origem = 'rotina' and g.execucao_id is null then raise exception 'execucao_id obrigatório para origem rotina' using errcode = 'RS011'; end if;
    if g.origem = 'sistema' and g.execucao_id is not null then raise exception 'execucao_id em log de origem sistema' using errcode = 'RS011'; end if;
  end if;
end $$;

-- F31 (protótipo): única inserção em reservas_log; deriva autor/perfil/transação/hash; escreve no fim da operação -----------------------
create function e07_proto.f31_registrar(p_operacao_id uuid, p_acao text, p_motivo text default null, p_origem text default 'usuario',
                                        p_execucao_id uuid default null, p_exclusoes jsonb default '[]') returns integer
language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare v_tx bigint := txid_current(); v_perfil text; v_rotulo text; e record; x jsonb; v_n integer := 0; v_lista jsonb := '[]'; v_der jsonb := '[]';
        v_depois jsonb; v_hash text; v_uid uuid := auth.uid(); v_nder integer;
begin
  if p_operacao_id is null then raise exception 'operacao_id obrigatório' using errcode = 'RS011'; end if;
  if p_origem = 'usuario' then
    v_perfil := public.perfil_atual();
    if v_uid is null or v_perfil is null then raise exception 'autor sem perfil ativo' using errcode = 'RS011'; end if;
    select nome_exibicao into v_rotulo from public.perfis_funcionario where user_id = v_uid;
  elsif p_origem = 'rotina' then
    if p_execucao_id is null then raise exception 'execução obrigatória para origem rotina' using errcode = 'RS011'; end if;
  elsif p_origem <> 'sistema' then raise exception 'origem inválida' using errcode = 'RS011'; end if;
  if exists (select 1 from public.reservas_log where transacao = v_tx and entidade = 'operacao' and operacao_id = p_operacao_id) then
    raise exception 'operação já registrada nesta transação' using errcode = 'RS011'; end if;
  -- regra 3 (5.4): outra operação já registrou a mesma entidade nesta transação
  if exists (select 1 from e07_proto.ledger l join public.reservas_log g on g.transacao = v_tx and g.entidade = l.entidade and g.entidade_id = l.entidade_id
             where l.txid = v_tx and g.operacao_id <> p_operacao_id and l.ops @> array[p_operacao_id]) then
    raise exception 'entidade já registrada por outra operação nesta transação' using errcode = 'RS011'; end if;
  for x in select * from jsonb_array_elements(p_exclusoes) loop
    update e07_proto.ledger set op_declarada = p_operacao_id
     where txid = v_tx and entidade = x ->> 'entidade' and entidade_id = x ->> 'entidade_id' and existia_antes and not existe_depois and op_declarada is null and not derivada;
    if not found then raise exception 'exclusão declarada sem evento DELETE correspondente' using errcode = 'RS011'; end if;
  end loop;
  -- efeitos derivados: só os atribuíveis a ESTA operação (reserva de origem desta operação); os demais ficam para a operação correta ou são rejeitados no commit
  update e07_proto.ledger d set op_declarada = p_operacao_id
   where d.txid = v_tx and d.derivada and d.op_declarada is null and (d.existia_antes or d.existe_depois)
     and e07_proto.op_da_derivada(v_tx, d.ref_id) = p_operacao_id;
  for e in select * from e07_proto.ledger l
            where l.txid = v_tx and (not l.derivada or l.resolvida) and (l.existia_antes or l.existe_depois)
              and ((l.existe_depois and l.ops = array[p_operacao_id]) or (not l.existe_depois and l.op_declarada = p_operacao_id))
            order by l.entidade, l.entidade_id loop
    v_depois := case when e.existe_depois then e07_proto.estado_atual(e.entidade, e.entidade_id) end;
    if e.existe_depois and v_depois is null then raise exception 'estado final ausente' using errcode = 'RS011'; end if;
    v_hash := case when e.existe_depois then e07_proto.hash(v_depois) end;
    insert into public.reservas_log (reserva_id, acao, usuario, dados_antes, dados_depois, usuario_id, perfil, origem, execucao_id, transacao, operacao_id, entidade, entidade_id, estado_hash, motivo)
    values (case when e.entidade = 'reservas' then e.entidade_id::uuid end, case when e.existe_depois then p_acao else 'EXCLUIR' end,
            coalesce(v_rotulo, p_origem), e07_proto.antes_esperado(e.txid, e.entidade, e.entidade_id), v_depois, v_uid, v_perfil, p_origem, p_execucao_id, v_tx, p_operacao_id, e.entidade, e.entidade_id, v_hash, p_motivo);
    v_n := v_n + 1;
    v_lista := v_lista || jsonb_build_array(jsonb_build_object('entidade', e.entidade, 'entidade_id', e.entidade_id, 'estado_hash', v_hash));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('entidade', l.entidade, 'entidade_id', l.entidade_id) order by l.entidade_id), '[]'), count(*) into v_der, v_nder
    from e07_proto.ledger l where l.txid = v_tx and l.derivada and l.op_declarada = p_operacao_id and (l.existia_antes or l.existe_depois);
  if v_n = 0 and v_nder = 0 then raise exception 'operação sem alterações auditáveis' using errcode = 'RS011'; end if;
  v_depois := jsonb_build_object('contagem', v_n, 'entidades', v_lista, 'derivadas', v_der, 'contagem_derivadas', v_nder);
  insert into public.reservas_log (acao, usuario, dados_depois, usuario_id, perfil, origem, execucao_id, transacao, operacao_id, entidade, entidade_id, estado_hash, motivo)
  values (p_acao, coalesce(v_rotulo, p_origem), v_depois, v_uid, v_perfil, p_origem, p_execucao_id, v_tx, p_operacao_id, 'operacao', p_operacao_id::text, e07_proto.hash(v_depois), p_motivo);
  return v_n;
end $$;

-- dados_antes esperado = estado no INÍCIO da operação (EEP 5.4 (2)): o estado anterior da linha; para notificação derivada criada pela operação A e resolvida pela operação
-- B (distinta) na mesma transação, o estado imediatamente anterior à resolução (H08.1); criada e resolvida na MESMA operação: sem estado anterior (nulo).
create function e07_proto.antes_esperado(p_txid bigint, p_ent text, p_id text) returns jsonb language sql stable security definer set search_path = ''
as $$ select case when l.derivada and l.resolvida and e07_proto.op_da_derivada(l.txid, l.ref_id) is distinct from l.ops[1] then l.estado_pre_resolucao else l.estado_antes end
        from e07_proto.ledger l where l.txid = p_txid and l.entidade = p_ent and l.entidade_id = p_id $$;

-- Exceção de atendimento em curso (EEP 6.2, R-04), restrita às operações EXPRESSAMENTE autorizadas, avaliada sobre o estado no INÍCIO da operação e o estado final:
--   F14c finalizar (ATENDIMENTO; Osteria, recepção, gerência): em_atendimento → finalizado; muda SÓ fim_mesa (nulo → preenchido, ≥ inicio_mesa);
--   F14d cancelar atendimento (ATENDIMENTO; recepção, gerência): em_atendimento → chegou; muda SÓ inicio_mesa (preenchido → nulo), status_recepcao = chegou;
--   F37 observação (OBSERVAR; Osteria, recepção, gerência): muda SÓ obs_atendimento, por concatenação (o texto anterior é prefixo do novo).
-- Reserva cancelada, já finalizada, sem atendimento iniciado, outra ação, outro perfil ou qualquer outro campo alterado (além de versao/ultima_operacao_id/atualizado_em): NÃO há exceção (exige CORRECAO por gerência com motivo).
create function e07_proto.excecao_atendimento(l e07_proto.ledger, g public.reservas_log, p_atual jsonb) returns boolean language plpgsql stable security definer
set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare a jsonb := l.estado_antes; campos text[]; v_ant text;
begin
  if l.entidade <> 'reservas' or not l.existia_antes or not l.existe_depois or a is null or p_atual is null then return false; end if;
  if (a ->> 'inicio_mesa') is null or (a ->> 'fim_mesa') is not null or (a ->> 'cancelado_em') is not null or (p_atual ->> 'cancelado_em') is not null then return false; end if;
  select coalesce(array_agg(u.key order by u.key), '{}') into campos
    from (select key from jsonb_each(a) union select key from jsonb_each(p_atual)) u
   where u.key not in ('ultima_operacao_id', 'versao', 'atualizado_em') and (a -> u.key) is distinct from (p_atual -> u.key);
  if g.acao = 'OBSERVAR' then
    v_ant := coalesce(a ->> 'obs_atendimento', '');
    return g.perfil in ('osteria', 'recepcao', 'gerencia') and campos = array['obs_atendimento']
       and (p_atual ->> 'obs_atendimento') is not null and length(p_atual ->> 'obs_atendimento') > length(v_ant) and left(p_atual ->> 'obs_atendimento', length(v_ant)) = v_ant;
  elsif g.acao = 'ATENDIMENTO' then
    if campos = array['fim_mesa'] then
      return g.perfil in ('osteria', 'recepcao', 'gerencia') and (p_atual ->> 'fim_mesa') is not null and (p_atual ->> 'fim_mesa')::timestamptz >= (a ->> 'inicio_mesa')::timestamptz;
    elsif campos = array['inicio_mesa'] then
      return g.perfil in ('recepcao', 'gerencia') and (p_atual ->> 'inicio_mesa') is null and a ->> 'status_recepcao' = 'chegou';
    end if;
  end if;
  return false;
end $$;

-- F19 (protótipo), parte 1 — por entidade; disparada em INSERT **e UPDATE** do ledger (H01): cada nova captura reenfileira a verificação, que avalia o ESTADO FINAL
-- da linha real contra o log (id, operação, transação, hash, dados_antes, dados_depois, autor).
create function e07_proto.verificar_entidade() returns trigger language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare l e07_proto.ledger%rowtype; n integer; g public.reservas_log%rowtype; v_atual jsonb; v_op uuid;
begin
  select * into l from e07_proto.ledger where txid = new.txid and entidade = new.entidade and entidade_id = new.entidade_id;
  if not found or (not l.existia_antes and not l.existe_depois) then return null; end if;   -- criada e removida na mesma operação: sem linha
  if l.derivada then
    v_op := e07_proto.op_da_derivada(l.txid, l.ref_id);
    if l.op_declarada is null or v_op is null or v_op is distinct from l.op_declarada then
      raise exception 'efeito derivado % % sem operação de origem inequívoca (declarada %, origem %)', l.entidade, l.entidade_id, l.op_declarada, v_op using errcode = 'RS011'; end if;
    -- H08: derivada criada E resolvida na mesma transação — a resolução é alteração própria e exige log de entidade (além da declaração como efeito derivado)
    if not l.resolvida or not l.existe_depois then return null; end if;
  end if;
  if l.existe_depois and (l.op_nula or cardinality(l.ops) <> 1) then raise exception 'entidade % % sem operacao_id único (alteração sem operação ou duas operações)', l.entidade, l.entidade_id using errcode = 'RS011'; end if;
  if l.op_reutilizada and l.existe_depois and cardinality(l.ops) = 1 and l.ops[1] = (l.estado_antes ->> 'ultima_operacao_id')::uuid then
    raise exception 'entidade % % alterada sem nova operação', l.entidade, l.entidade_id using errcode = 'RS011'; end if;
  select count(*) into n from public.reservas_log where transacao = l.txid and entidade = l.entidade and entidade_id = l.entidade_id;
  if n = 0 then raise exception 'alteração de % % sem log de auditoria', l.entidade, l.entidade_id using errcode = 'RS011'; end if;
  if n > 1 then raise exception 'log duplicado para % %', l.entidade, l.entidade_id using errcode = 'RS011'; end if;
  select * into g from public.reservas_log where transacao = l.txid and entidade = l.entidade and entidade_id = l.entidade_id;
  v_atual := e07_proto.estado_atual(l.entidade, l.entidade_id);
  if g.reserva_id is distinct from (case when l.entidade = 'reservas' then l.entidade_id::uuid end) then raise exception 'reserva_id do log incoerente' using errcode = 'RS011'; end if;
  if l.existe_depois then
    if g.operacao_id is distinct from l.ops[1] then raise exception 'operacao_id do log diverge da linha' using errcode = 'RS011'; end if;
    if v_atual is null then raise exception 'estado final ausente' using errcode = 'RS011'; end if;
    -- H02: correspondência INTEGRAL entre estado persistido, dados_depois e estado_hash
    if g.dados_depois is null or g.dados_depois is distinct from v_atual then raise exception 'dados_depois ausente ou divergente do estado final' using errcode = 'RS011'; end if;
    if g.estado_hash is distinct from e07_proto.hash(v_atual) then raise exception 'hash do log diverge do estado final' using errcode = 'RS011'; end if;
    if g.acao = 'EXCLUIR' then raise exception 'ação EXCLUIR para linha existente' using errcode = 'RS011'; end if;
  else
    if v_atual is not null then raise exception 'tombstone sem exclusão real' using errcode = 'RS011'; end if;
    if g.estado_hash is not null or g.dados_depois is not null or g.acao <> 'EXCLUIR' or g.operacao_id is distinct from l.op_declarada then raise exception 'tombstone inconsistente' using errcode = 'RS011'; end if;
  end if;
  if g.dados_antes is distinct from e07_proto.antes_esperado(l.txid, l.entidade, l.entidade_id) then raise exception 'dados_antes diverge do estado no início da operação' using errcode = 'RS011'; end if;
  perform e07_proto.checar_autoria(g);
  -- H07: a exceção de atendimento em curso (EEP 6.2) NÃO dispensa a correção gerencial de forma geral: só as três operações expressamente listadas
  if l.retro and g.origem = 'usuario'
     and not (g.acao = 'CORRECAO' and g.perfil = 'gerencia' and g.motivo is not null and g.motivo !~ '^\s*$')
     and not e07_proto.excecao_atendimento(l, g, v_atual) then
    raise exception 'correção retroativa exige gerência, ação CORRECAO e motivo' using errcode = 'RS005'; end if;
  return null;
end $$;

-- F19 (protótipo), parte 2 — por linha de log: transação correta; log sem alteração; cabeçalho = conjunto efetivo (H04) --------------------
create function e07_proto.verificar_log() returns trigger language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare lr e07_proto.ledger%rowtype; dd jsonb; v_lista jsonb; v_der jsonb; v_esp jsonb; v_der_esp jsonb; n integer; nd integer; k text[]; el jsonb;
begin
  if new.transacao <> txid_current() then raise exception 'log de outra transação não justifica alteração atual' using errcode = 'RS011'; end if;
  if new.entidade <> 'operacao' then
    select * into lr from e07_proto.ledger g0 where g0.txid = new.transacao and g0.entidade = new.entidade and g0.entidade_id = new.entidade_id;
    if not found or (lr.derivada and not lr.resolvida) or (not lr.existia_antes and not lr.existe_depois) then raise exception 'log de % % sem alteração correspondente na transação', new.entidade, new.entidade_id using errcode = 'RS011'; end if;
    if (select count(*) from public.reservas_log h where h.transacao = new.transacao and h.entidade = 'operacao' and h.operacao_id = new.operacao_id) <> 1 then
      raise exception 'log sem cabeçalho único da operação' using errcode = 'RS011'; end if;
    return null;
  end if;
  -- ---- cabeçalho (H04) ----
  select count(*) into n from public.reservas_log h where h.transacao = new.transacao and h.entidade = 'operacao' and h.operacao_id = new.operacao_id;
  if n <> 1 then raise exception 'cabeçalho duplicado da operação' using errcode = 'RS011'; end if;
  if new.entidade_id is distinct from new.operacao_id::text then raise exception 'identidade do cabeçalho diverge da operação' using errcode = 'RS011'; end if;
  if new.dados_antes is not null or new.reserva_id is not null then raise exception 'cabeçalho não possui dados_antes nem reserva_id' using errcode = 'RS011'; end if;
  perform e07_proto.checar_autoria(new);
  dd := new.dados_depois;
  if dd is null or jsonb_typeof(dd) <> 'object' then raise exception 'cabeçalho sem dados_depois objeto' using errcode = 'RS011'; end if;
  select array_agg(x order by x) into k from jsonb_object_keys(dd) x;
  if k is distinct from array['contagem', 'contagem_derivadas', 'derivadas', 'entidades'] then raise exception 'campos do cabeçalho ausentes ou extras' using errcode = 'RS011'; end if;
  if jsonb_typeof(dd -> 'contagem') <> 'number' or jsonb_typeof(dd -> 'contagem_derivadas') <> 'number' or jsonb_typeof(dd -> 'entidades') <> 'array' or jsonb_typeof(dd -> 'derivadas') <> 'array' then
    raise exception 'tipos do cabeçalho inválidos' using errcode = 'RS011'; end if;
  if (dd ->> 'contagem')::numeric <> trunc((dd ->> 'contagem')::numeric) or (dd ->> 'contagem')::numeric < 0
     or (dd ->> 'contagem_derivadas')::numeric <> trunc((dd ->> 'contagem_derivadas')::numeric) or (dd ->> 'contagem_derivadas')::numeric < 0 then
    raise exception 'contagens do cabeçalho inválidas' using errcode = 'RS011'; end if;
  for el in select * from jsonb_array_elements(dd -> 'entidades') loop
    select array_agg(x order by x) into k from jsonb_object_keys(el) x;
    if jsonb_typeof(el) <> 'object' or k is distinct from array['entidade', 'entidade_id', 'estado_hash'] or jsonb_typeof(el -> 'entidade') <> 'string' or jsonb_typeof(el -> 'entidade_id') <> 'string'
       or jsonb_typeof(el -> 'estado_hash') not in ('string', 'null') then raise exception 'elemento de entidades inválido' using errcode = 'RS011'; end if;
  end loop;
  for el in select * from jsonb_array_elements(dd -> 'derivadas') loop
    select array_agg(x order by x) into k from jsonb_object_keys(el) x;
    if jsonb_typeof(el) <> 'object' or k is distinct from array['entidade', 'entidade_id'] or jsonb_typeof(el -> 'entidade') <> 'string' or jsonb_typeof(el -> 'entidade_id') <> 'string' then
      raise exception 'elemento de derivadas inválido' using errcode = 'RS011'; end if;
  end loop;
  if new.estado_hash is distinct from e07_proto.hash(dd) then raise exception 'hash do cabeçalho inválido' using errcode = 'RS011'; end if;
  -- logs individuais da operação: coerência com o cabeçalho (autor, perfil, origem, execução, motivo, ação)
  select count(*) into n from public.reservas_log g where g.transacao = new.transacao and g.operacao_id = new.operacao_id and g.entidade <> 'operacao';
  if (dd ->> 'contagem')::int <> n or jsonb_array_length(dd -> 'entidades') <> n then raise exception 'contagem do cabeçalho diverge dos logs da operação' using errcode = 'RS011'; end if;
  if exists (select 1 from public.reservas_log g where g.transacao = new.transacao and g.operacao_id = new.operacao_id and g.entidade <> 'operacao'
             and (g.usuario_id is distinct from new.usuario_id or g.perfil is distinct from new.perfil or g.origem is distinct from new.origem or g.execucao_id is distinct from new.execucao_id
                  or g.motivo is distinct from new.motivo or g.acao not in (new.acao, 'EXCLUIR'))) then
    raise exception 'logs individuais incoerentes com o cabeçalho (autor/perfil/origem/execução/motivo/ação)' using errcode = 'RS011'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('entidade', x.entidade, 'entidade_id', x.entidade_id, 'estado_hash', x.estado_hash) order by x.entidade, x.entidade_id), '[]') into v_esp
    from (select g.entidade, g.entidade_id, g.estado_hash from public.reservas_log g where g.transacao = new.transacao and g.operacao_id = new.operacao_id and g.entidade <> 'operacao') x;
  select coalesce(jsonb_agg(e order by e ->> 'entidade', e ->> 'entidade_id'), '[]') into v_lista from jsonb_array_elements(dd -> 'entidades') e;
  if v_lista is distinct from v_esp then raise exception 'cabeçalho diverge dos logs da operação (conjunto/hash)' using errcode = 'RS011'; end if;
  -- conjunto efetivo = ledger da operação
  if exists (select 1 from e07_proto.ledger l where l.txid = new.transacao and (not l.derivada or l.resolvida) and (l.existia_antes or l.existe_depois)
               and ((l.existe_depois and l.ops = array[new.operacao_id]) or (not l.existe_depois and l.op_declarada = new.operacao_id))
               and not exists (select 1 from jsonb_array_elements(v_lista) e where e ->> 'entidade' = l.entidade and e ->> 'entidade_id' = l.entidade_id)) then
    raise exception 'entidade alterada ausente do cabeçalho' using errcode = 'RS011'; end if;
  -- efeitos derivados (H03): exatamente os atribuídos a esta operação
  select coalesce(jsonb_agg(jsonb_build_object('entidade', l.entidade, 'entidade_id', l.entidade_id) order by l.entidade, l.entidade_id), '[]'), count(*) into v_der_esp, nd
    from e07_proto.ledger l where l.txid = new.transacao and l.derivada and l.op_declarada = new.operacao_id and (l.existia_antes or l.existe_depois);
  select coalesce(jsonb_agg(e order by e ->> 'entidade', e ->> 'entidade_id'), '[]') into v_der from jsonb_array_elements(dd -> 'derivadas') e;
  if v_der is distinct from v_der_esp or (dd ->> 'contagem_derivadas')::int <> nd then raise exception 'efeitos derivados divergem do cabeçalho' using errcode = 'RS011'; end if;
  if n = 0 and nd = 0 then raise exception 'cabeçalho vazio' using errcode = 'RS011'; end if;
  return null;
end $$;

create function e07_proto.purgar_ledger(p_ate_txid bigint) returns bigint language sql security definer set search_path = ''
as $$ with d as (delete from e07_proto.ledger where txid < p_ate_txid returning 1) select count(*) from d $$;

-- instalação dos gatilhos ----------------------------------------------------------------------------------------------------------
create trigger zz_e07_reservas after insert or update or delete on public.reservas for each row execute function e07_proto.capturar('reservas', 'id');
create trigger zz_e07_hospedes after insert or update or delete on public.hospedes for each row execute function e07_proto.capturar('hospedes', 'id');
create trigger zz_e07_config_dia after insert or update or delete on public.config_dia for each row execute function e07_proto.capturar('config_dia', 'data');
create trigger zz_e07_config_sistema after insert or update or delete on public.config_sistema for each row execute function e07_proto.capturar('config_sistema', 'id');
create trigger zz_e07_horarios after insert or update or delete on public.horarios_servico for each row execute function e07_proto.capturar('horarios_servico', 'horario');
create trigger zz_e07_mesas after insert or update or delete on public.mesas for each row execute function e07_proto.capturar('mesas', 'identificador');
create trigger zz_e07_notif_ins after insert on public.notificacoes for each row execute function e07_proto.capturar('notificacoes', 'id');
create trigger zz_e07_notif_res after update of resolvido_em, resolvido_por_id, resolvido_por on public.notificacoes for each row execute function e07_proto.capturar('notificacoes', 'id');
create trigger zz_e07_notif_del after delete on public.notificacoes for each row execute function e07_proto.capturar('notificacoes', 'id');
create trigger zz_e07_trunc_reservas before truncate on public.reservas for each statement execute function e07_proto.proibir_truncate();
create trigger zz_e07_trunc_hospedes before truncate on public.hospedes for each statement execute function e07_proto.proibir_truncate();
create trigger zz_e07_trunc_config_dia before truncate on public.config_dia for each statement execute function e07_proto.proibir_truncate();
create trigger zz_e07_trunc_config_sistema before truncate on public.config_sistema for each statement execute function e07_proto.proibir_truncate();
create trigger zz_e07_trunc_horarios before truncate on public.horarios_servico for each statement execute function e07_proto.proibir_truncate();
create trigger zz_e07_trunc_mesas before truncate on public.mesas for each statement execute function e07_proto.proibir_truncate();
create trigger zz_e07_trunc_notificacoes before truncate on public.notificacoes for each statement execute function e07_proto.proibir_truncate();
create constraint trigger zz_e07_f19_entidade after insert or update on e07_proto.ledger deferrable initially deferred for each row execute function e07_proto.verificar_entidade();
create constraint trigger zz_e07_f19_log after insert on public.reservas_log deferrable initially deferred for each row execute function e07_proto.verificar_log();
revoke all on all functions in schema e07_proto from public, anon, authenticated, service_role;
