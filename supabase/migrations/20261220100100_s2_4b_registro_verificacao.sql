-- S2.4b / migration 2 — mecanismo definitivo de auditoria, parte 2: F31 (registrar_auditoria, interna), F19 (verificação diferida G10 + validar_correcao_retroativa) e vínculos.
-- Requer a migration 1 (ledger e captura). Funções SECURITY DEFINER, search_path vazio, sem EXECUTE para papéis de API (EEP 8.3; AC-SEC-01).
-- Divergência normativa justificada: a EEP lista F19 como invoker; aqui as funções de verificação são DEFINER porque o ledger e o schema aud_interno não são acessíveis aos papéis de API
-- (a verificação executaria no contexto do autor da transação, que não pode ler o ledger). Superfície: nenhuma função aud_interno tem EXECUTE para PUBLIC/API; gatilhos não exigem EXECUTE em disparo.
do $$
begin
  if to_regclass('aud_interno.ledger') is null or to_regprocedure('aud_interno.capturar()') is null then raise exception 'S2.4b: pré-condição: migration 1 (ledger/captura) ausente'; end if;
end $$;

-- Atribuição de efeito derivado (H03): a notificação derivada pertence à operação que alterou/excluiu a RESERVA de origem (reserva_id) na mesma transação.
-- Sem reserva de origem na transação, ou com operação indefinida, a atribuição é ambígua e a verificação rejeita (RS011).
create or replace function aud_interno.op_da_derivada(p_txid bigint, p_ref text) returns uuid language sql stable security definer set search_path = ''
as $$ select case when r.existe_depois then case when cardinality(r.ops) = 1 and not r.op_nula then r.ops[1] end else r.op_declarada end
        from aud_interno.ledger r where r.txid = p_txid and r.entidade = 'reservas' and r.entidade_id = p_ref and not r.derivada $$;

-- Autoria coerente (usada no log por entidade e no cabeçalho): origem válida; usuário/perfil/execução coerentes com a transação.
create or replace function aud_interno.checar_autoria(g public.reservas_log) returns void language plpgsql stable security definer set search_path = ''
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

-- F31 (registrar_auditoria): única inserção em reservas_log; deriva autor/perfil/transação/hash; escreve no fim da operação -----------------------
create or replace function aud_interno.registrar_auditoria(p_operacao_id uuid, p_acao text, p_motivo text default null, p_origem text default 'usuario',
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
  if exists (select 1 from aud_interno.ledger l join public.reservas_log g on g.transacao = v_tx and g.entidade = l.entidade and g.entidade_id = l.entidade_id
             where l.txid = v_tx and g.operacao_id <> p_operacao_id and l.ops @> array[p_operacao_id]) then
    raise exception 'entidade já registrada por outra operação nesta transação' using errcode = 'RS011'; end if;
  for x in select * from jsonb_array_elements(p_exclusoes) loop
    update aud_interno.ledger set op_declarada = p_operacao_id
     where txid = v_tx and entidade = x ->> 'entidade' and entidade_id = x ->> 'entidade_id' and existia_antes and not existe_depois and op_declarada is null and not derivada;
    if not found then raise exception 'exclusão declarada sem evento DELETE correspondente' using errcode = 'RS011'; end if;
  end loop;
  -- efeitos derivados: só os atribuíveis a ESTA operação (reserva de origem desta operação); os demais ficam para a operação correta ou são rejeitados no commit
  update aud_interno.ledger d set op_declarada = p_operacao_id
   where d.txid = v_tx and d.derivada and d.op_declarada is null and (d.existia_antes or d.existe_depois)
     and aud_interno.op_da_derivada(v_tx, d.ref_id) = p_operacao_id;
  for e in select * from aud_interno.ledger l
            where l.txid = v_tx and (not l.derivada or l.resolvida) and (l.existia_antes or l.existe_depois)
              and ((l.existe_depois and l.ops = array[p_operacao_id]) or (not l.existe_depois and l.op_declarada = p_operacao_id))
            order by l.entidade, l.entidade_id loop
    v_depois := case when e.existe_depois then aud_interno.estado_atual(e.entidade, e.entidade_id) end;
    if e.existe_depois and v_depois is null then raise exception 'estado final ausente' using errcode = 'RS011'; end if;
    v_hash := case when e.existe_depois then aud_interno.hash(v_depois) end;
    insert into public.reservas_log (reserva_id, acao, usuario, dados_antes, dados_depois, usuario_id, perfil, origem, execucao_id, transacao, operacao_id, entidade, entidade_id, estado_hash, motivo)
    values (case when e.entidade = 'reservas' then e.entidade_id::uuid end, case when e.existe_depois then p_acao else 'EXCLUIR' end,
            coalesce(v_rotulo, p_origem), aud_interno.antes_esperado(e.txid, e.entidade, e.entidade_id), v_depois, v_uid, v_perfil, p_origem, p_execucao_id, v_tx, p_operacao_id, e.entidade, e.entidade_id, v_hash, p_motivo);
    v_n := v_n + 1;
    v_lista := v_lista || jsonb_build_array(jsonb_build_object('entidade', e.entidade, 'entidade_id', e.entidade_id, 'estado_hash', v_hash));
  end loop;
  select coalesce(jsonb_agg(jsonb_build_object('entidade', l.entidade, 'entidade_id', l.entidade_id) order by l.entidade_id), '[]'), count(*) into v_der, v_nder
    from aud_interno.ledger l where l.txid = v_tx and l.derivada and l.op_declarada = p_operacao_id and (l.existia_antes or l.existe_depois);
  if v_n = 0 and v_nder = 0 then raise exception 'operação sem alterações auditáveis' using errcode = 'RS011'; end if;
  v_depois := jsonb_build_object('contagem', v_n, 'entidades', v_lista, 'derivadas', v_der, 'contagem_derivadas', v_nder);
  insert into public.reservas_log (acao, usuario, dados_depois, usuario_id, perfil, origem, execucao_id, transacao, operacao_id, entidade, entidade_id, estado_hash, motivo)
  values (p_acao, coalesce(v_rotulo, p_origem), v_depois, v_uid, v_perfil, p_origem, p_execucao_id, v_tx, p_operacao_id, 'operacao', p_operacao_id::text, aud_interno.hash(v_depois), p_motivo);
  return v_n;
end $$;

-- dados_antes esperado = estado no INÍCIO da operação (EEP 5.4 (2)): o estado anterior da linha; para notificação derivada criada pela operação A e resolvida pela operação
-- B (distinta) na mesma transação, o estado imediatamente anterior à resolução (H08.1); criada e resolvida na MESMA operação: sem estado anterior (nulo).
create or replace function aud_interno.antes_esperado(p_txid bigint, p_ent text, p_id text) returns jsonb language sql stable security definer set search_path = ''
as $$ select case when l.derivada and l.resolvida and aud_interno.op_da_derivada(l.txid, l.ref_id) is distinct from l.ops[1] then l.estado_pre_resolucao else l.estado_antes end
        from aud_interno.ledger l where l.txid = p_txid and l.entidade = p_ent and l.entidade_id = p_id $$;

-- Exceção de atendimento em curso (EEP 6.2, R-04), restrita às operações EXPRESSAMENTE autorizadas, avaliada sobre o estado no INÍCIO da operação e o estado final:
--   F14c finalizar (ATENDIMENTO; Osteria, recepção, gerência): em_atendimento → finalizado; muda SÓ fim_mesa (nulo → preenchido, ≥ inicio_mesa);
--   F14d cancelar atendimento (ATENDIMENTO; recepção, gerência): em_atendimento → chegou; muda SÓ inicio_mesa (preenchido → nulo), status_recepcao = chegou;
--   F37 observação (OBSERVAR; Osteria, recepção, gerência): muda SÓ obs_atendimento, por concatenação (o texto anterior é prefixo do novo).
-- Reserva cancelada, já finalizada, sem atendimento iniciado, outra ação, outro perfil ou qualquer outro campo alterado (além de versao/ultima_operacao_id/atualizado_em): NÃO há exceção (exige CORRECAO por gerência com motivo).
create or replace function aud_interno.excecao_atendimento(l aud_interno.ledger, g public.reservas_log, p_atual jsonb) returns boolean language plpgsql stable security definer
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

-- F19 (validar_correcao_retroativa): data anterior ao dia operacional exige CORRECAO por gerência com motivo, salvo as exceções de atendimento em curso (H07).
create or replace function aud_interno.validar_correcao_retroativa(l aud_interno.ledger, g public.reservas_log, p_atual jsonb) returns void language plpgsql stable security definer
set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
begin
  if l.retro and g.origem = 'usuario'
     and not (g.acao = 'CORRECAO' and g.perfil = 'gerencia' and g.motivo is not null and g.motivo !~ '^\s*$')
     and not aud_interno.excecao_atendimento(l, g, p_atual) then
    raise exception 'correção retroativa exige gerência, ação CORRECAO e motivo' using errcode = 'RS005'; end if;
end $$;

-- F19 (verificação diferida), parte 1 — por entidade; disparada em INSERT **e UPDATE** do ledger (H01): cada nova captura reenfileira a verificação, que avalia o ESTADO FINAL
-- da linha real contra o log (id, operação, transação, hash, dados_antes, dados_depois, autor).
create or replace function aud_interno.verificar_entidade() returns trigger language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare l aud_interno.ledger%rowtype; n integer; g public.reservas_log%rowtype; v_atual jsonb; v_op uuid;
begin
  select * into l from aud_interno.ledger where txid = new.txid and entidade = new.entidade and entidade_id = new.entidade_id;
  if not found or (not l.existia_antes and not l.existe_depois) then return null; end if;   -- criada e removida na mesma operação: sem linha
  if l.derivada then
    v_op := aud_interno.op_da_derivada(l.txid, l.ref_id);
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
  v_atual := aud_interno.estado_atual(l.entidade, l.entidade_id);
  if g.reserva_id is distinct from (case when l.entidade = 'reservas' then l.entidade_id::uuid end) then raise exception 'reserva_id do log incoerente' using errcode = 'RS011'; end if;
  if l.existe_depois then
    if g.operacao_id is distinct from l.ops[1] then raise exception 'operacao_id do log diverge da linha' using errcode = 'RS011'; end if;
    if v_atual is null then raise exception 'estado final ausente' using errcode = 'RS011'; end if;
    -- H02: correspondência INTEGRAL entre estado persistido, dados_depois e estado_hash
    if g.dados_depois is null or g.dados_depois is distinct from v_atual then raise exception 'dados_depois ausente ou divergente do estado final' using errcode = 'RS011'; end if;
    if g.estado_hash is distinct from aud_interno.hash(v_atual) then raise exception 'hash do log diverge do estado final' using errcode = 'RS011'; end if;
    if g.acao = 'EXCLUIR' then raise exception 'ação EXCLUIR para linha existente' using errcode = 'RS011'; end if;
  else
    if v_atual is not null then raise exception 'tombstone sem exclusão real' using errcode = 'RS011'; end if;
    if g.estado_hash is not null or g.dados_depois is not null or g.acao <> 'EXCLUIR' or g.operacao_id is distinct from l.op_declarada then raise exception 'tombstone inconsistente' using errcode = 'RS011'; end if;
  end if;
  if g.dados_antes is distinct from aud_interno.antes_esperado(l.txid, l.entidade, l.entidade_id) then raise exception 'dados_antes diverge do estado no início da operação' using errcode = 'RS011'; end if;
  perform aud_interno.checar_autoria(g);
  -- H07: correção retroativa (EEP 6.2): gerência/CORRECAO/motivo, ou uma das três operações de atendimento expressamente autorizadas
  perform aud_interno.validar_correcao_retroativa(l, g, v_atual);
  return null;
end $$;

-- F19 (verificação diferida), parte 2 — por linha de log: transação correta; log sem alteração; cabeçalho = conjunto efetivo (H04) --------------------
create or replace function aud_interno.verificar_log() returns trigger language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare lr aud_interno.ledger%rowtype; dd jsonb; v_lista jsonb; v_der jsonb; v_esp jsonb; v_der_esp jsonb; n integer; nd integer; k text[]; el jsonb;
begin
  if new.transacao <> txid_current() then raise exception 'log de outra transação não justifica alteração atual' using errcode = 'RS011'; end if;
  if new.entidade <> 'operacao' then
    select * into lr from aud_interno.ledger g0 where g0.txid = new.transacao and g0.entidade = new.entidade and g0.entidade_id = new.entidade_id;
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
  perform aud_interno.checar_autoria(new);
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
  if new.estado_hash is distinct from aud_interno.hash(dd) then raise exception 'hash do cabeçalho inválido' using errcode = 'RS011'; end if;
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
  if exists (select 1 from aud_interno.ledger l where l.txid = new.transacao and (not l.derivada or l.resolvida) and (l.existia_antes or l.existe_depois)
               and ((l.existe_depois and l.ops = array[new.operacao_id]) or (not l.existe_depois and l.op_declarada = new.operacao_id))
               and not exists (select 1 from jsonb_array_elements(v_lista) e where e ->> 'entidade' = l.entidade and e ->> 'entidade_id' = l.entidade_id)) then
    raise exception 'entidade alterada ausente do cabeçalho' using errcode = 'RS011'; end if;
  -- efeitos derivados (H03): exatamente os atribuídos a esta operação
  select coalesce(jsonb_agg(jsonb_build_object('entidade', l.entidade, 'entidade_id', l.entidade_id) order by l.entidade, l.entidade_id), '[]'), count(*) into v_der_esp, nd
    from aud_interno.ledger l where l.txid = new.transacao and l.derivada and l.op_declarada = new.operacao_id and (l.existia_antes or l.existe_depois);
  select coalesce(jsonb_agg(e order by e ->> 'entidade', e ->> 'entidade_id'), '[]') into v_der from jsonb_array_elements(dd -> 'derivadas') e;
  if v_der is distinct from v_der_esp or (dd ->> 'contagem_derivadas')::int <> nd then raise exception 'efeitos derivados divergem do cabeçalho' using errcode = 'RS011'; end if;
  if n = 0 and nd = 0 then raise exception 'cabeçalho vazio' using errcode = 'RS011'; end if;
  return null;
end $$;

-- F19: constraint triggers DEFERRABLE INITIALLY DEFERRED (G10). Reavaliam no commit; INSERT **e UPDATE** do ledger (H01) e INSERT em reservas_log.
drop trigger if exists zz_aud_verifica_entidade on aud_interno.ledger;
create constraint trigger zz_aud_verifica_entidade after insert or update on aud_interno.ledger deferrable initially deferred for each row execute function aud_interno.verificar_entidade();
drop trigger if exists zz_aud_verifica_log on public.reservas_log;
create constraint trigger zz_aud_verifica_log after insert on public.reservas_log deferrable initially deferred for each row execute function aud_interno.verificar_log();

revoke all on all functions in schema aud_interno from public, anon, authenticated, service_role, rotina_no_show;
