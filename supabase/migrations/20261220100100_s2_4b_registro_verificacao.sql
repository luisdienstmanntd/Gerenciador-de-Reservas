-- S2.4b / migration 2 — mecanismo definitivo de auditoria, parte 2: F31 (registrar_auditoria, interna), F19 (verificação diferida G10 + validar_correcao_retroativa) e vínculos.
-- Requer a migration 1 (ledger e captura). Funções SECURITY DEFINER, search_path vazio, sem EXECUTE para papéis de API (EEP 8.3; AC-SEC-01).
-- Divergência normativa justificada: a EEP lista F19 como invoker; aqui as funções de verificação são DEFINER porque o ledger e o schema aud_interno não são acessíveis aos papéis de API
-- (a verificação executaria no contexto do autor da transação, que não pode ler o ledger). Evidências: testes S24B-04a..d; proposta de adendo (não ratificada): docs/S2.4b-adendo-proposto-F19-definer.md. Superfície: nenhuma função aud_interno tem EXECUTE para PUBLIC/API; gatilhos não exigem EXECUTE em disparo.
do $$
begin
  if to_regclass('aud_interno.ledger') is null or to_regprocedure('aud_interno.capturar()') is null then raise exception 'S2.4b: pré-condição: migration 1 (ledger/captura) ausente'; end if;
end $$;

-- Atribuição de efeito derivado (H03): a notificação derivada pertence à operação que alterou/excluiu a RESERVA de origem (reserva_id) na mesma transação.
-- Sem reserva de origem na transação, ou com operação indefinida, a atribuição é ambígua e a verificação rejeita (RS011).
create or replace function aud_interno.op_da_derivada(p_txid bigint, p_ref text) returns uuid language sql stable security definer set search_path = ''
as $$ select case when r.existe_depois then case when cardinality(r.ops) = 1 and not r.op_nula then r.ops[1] end else r.op_declarada end
        from aud_interno.ledger r where r.txid = p_txid and r.entidade = 'reservas' and r.entidade_id = p_ref and not r.derivada $$;

-- S24B-01: atribuição EFETIVA do efeito derivado. Regra 1 (H03): se a reserva de origem está no ledger da transação, vale a operação que a alterou (a declaração explícita não pode contrariá-la).
-- Regra 2: se a reserva NÃO foi alterada (pendência E-12: a reserva permanece intacta), vale a declaração explícita feita por declarar_efeito_derivado.
create or replace function aud_interno.op_efetiva_derivada(l aud_interno.ledger) returns uuid language sql stable security definer set search_path = ''
as $$ select case when exists (select 1 from aud_interno.ledger r where r.txid = l.txid and r.entidade = 'reservas' and r.entidade_id = l.ref_id and not r.derivada)
                  then aud_interno.op_da_derivada(l.txid, l.ref_id)
                  when l.declarada_explicita then l.op_declarada end $$;

-- S24B-01: declaração explícita de efeito derivado SEM alteração da reserva de origem (contrato futuro de F11b; interna, sem EXECUTE para papéis de API, não substitui F31).
-- Vínculo inequívoco: notificação (criada NESTA transação) → reserva_id → reserva existente e intocada; a operação declarante é validada no commit (cabeçalho de origem rotina, com execução).
create or replace function aud_interno.declarar_efeito_derivado(p_operacao_id uuid, p_notificacao_id uuid) returns void language plpgsql security definer set search_path = ''
as $$
declare v_tx bigint := txid_current(); l aud_interno.ledger%rowtype; v_tipo text;
begin
  if p_operacao_id is null or p_notificacao_id is null then raise exception 'operação e notificação obrigatórias' using errcode = 'RS011'; end if;
  select * into l from aud_interno.ledger g where g.txid = v_tx and g.entidade = 'notificacoes' and g.entidade_id = p_notificacao_id::text for update;
  if not found or not l.derivada or not l.existe_depois or l.resolvida then raise exception 'notificação % não foi criada nesta transação (sem registro de efeito derivado)', p_notificacao_id using errcode = 'RS011'; end if;
  if l.op_declarada is not null then raise exception 'efeito derivado % já declarado por uma operação', p_notificacao_id using errcode = 'RS011'; end if;
  select n.tipo_evento into v_tipo from public.notificacoes n where n.id = p_notificacao_id;
  if v_tipo is distinct from 'chegada_sem_cronometro' then raise exception 'declaração explícita só vale para chegada_sem_cronometro (tipo %)', v_tipo using errcode = 'RS011'; end if;
  if l.ref_id is null or not exists (select 1 from public.reservas r where r.id = l.ref_id::uuid) then raise exception 'reserva de origem inexistente' using errcode = 'RS011'; end if;
  if exists (select 1 from aud_interno.ledger r where r.txid = v_tx and r.entidade = 'reservas' and r.entidade_id = l.ref_id and not r.derivada) then
    raise exception 'reserva de origem foi alterada nesta transação: atribuição pela reserva' using errcode = 'RS011'; end if;
  update aud_interno.ledger g set op_declarada = p_operacao_id, declarada_explicita = true where g.txid = v_tx and g.entidade = 'notificacoes' and g.entidade_id = p_notificacao_id::text;
end $$;

-- S24B-03/05: vínculo confiável com a execução (T10). Existe; rotina fechar_no_shows; única ação compatível: NOSHOW (a EEP 6.4/F11b não exclui linha alguma; tombstone é de F25/F34). No registro (F31): estado exatamente em_andamento.
-- No commit: em_andamento OU concluida (F11b marca a execução concluida na MESMA transação, depois de F31); falha/abandonada/removida são rejeitadas.
create or replace function aud_interno.checar_execucao(p_execucao_id uuid, p_acao text, p_no_commit boolean) returns void language plpgsql stable security definer set search_path = ''
as $$
declare e public.execucoes_rotina%rowtype;
begin
  select * into e from public.execucoes_rotina x where x.id = p_execucao_id;
  if not found then raise exception 'execução % inexistente', p_execucao_id using errcode = 'RS011'; end if;
  if e.rotina <> 'fechar_no_shows' then raise exception 'rotina % da execução incompatível', e.rotina using errcode = 'RS011'; end if;
  if p_acao is distinct from 'NOSHOW' then raise exception 'ação % incompatível com a rotina %', p_acao, e.rotina using errcode = 'RS011'; end if;
  if p_no_commit then
    if e.status not in ('em_andamento', 'concluida') then raise exception 'estado % da execução % inválido no commit (esperado em_andamento ou concluida)', e.status, e.id using errcode = 'RS011'; end if;
  elsif e.status <> 'em_andamento' then raise exception 'estado % da execução % inválido (esperado em_andamento)', e.status, e.id using errcode = 'RS011'; end if;
end $$;

-- S24B-05: finalidade da rotina (EEP 6.2/6.4, F11b). Um log de entidade de origem rotina só legitima o fechamento de no-show de uma reserva EXISTENTE:
-- aguardando → no_show, alterando apenas os campos próprios do fechamento e os técnicos. A ELEGIBILIDADE (data, natureza, room service etc.) é regra da F11b, não verificada aqui.
-- Notificações da rotina são efeitos derivados (conferidos no cabeçalho, em verificar_log), nunca alteração de entidade.
create or replace function aud_interno.checar_finalidade_rotina(g public.reservas_log) returns void language plpgsql stable security definer
set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare l aud_interno.ledger%rowtype; a jsonb; d jsonb; v_proprios constant text[] := array['status_recepcao', 'no_show_em', 'ultima_operacao_id', 'versao', 'atualizado_em'];
begin
  if g.entidade is distinct from 'reservas' then raise exception 'entidade % incompatível com a rotina fechar_no_shows', g.entidade using errcode = 'RS011'; end if;
  select * into l from aud_interno.ledger x where x.txid = g.transacao and x.entidade = g.entidade and x.entidade_id = g.entidade_id;
  if not found or not l.existia_antes or not l.existe_depois then raise exception 'criação ou exclusão incompatível com a rotina fechar_no_shows' using errcode = 'RS011'; end if;
  a := l.estado_antes; d := aud_interno.estado_atual(g.entidade, g.entidade_id);
  if (a ->> 'status_recepcao') is distinct from 'aguardando' or (d ->> 'status_recepcao') is distinct from 'no_show' then
    raise exception 'transição % → % incompatível com a rotina fechar_no_shows', a ->> 'status_recepcao', d ->> 'status_recepcao' using errcode = 'RS011'; end if;
  if (a - v_proprios) is distinct from (d - v_proprios) then raise exception 'alteração de outros campos incompatível com a rotina fechar_no_shows' using errcode = 'RS011'; end if;
end $$;

-- Autoria coerente (usada no log por entidade e no cabeçalho): origem válida; usuário/perfil/execução coerentes com a transação.
create or replace function aud_interno.checar_autoria(g public.reservas_log) returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if g.origem not in ('usuario', 'rotina', 'sistema', 'sessao_cliente') then raise exception 'origem % inválida para auditoria', g.origem using errcode = 'RS011'; end if;
  if g.usuario_id is distinct from auth.uid() then raise exception 'autor do log diverge do autor da transação' using errcode = 'RS011'; end if;
  -- S24B-02 (EEP 5.4, F35): LOGIN/LOGOUT ⇔ origem sessao_cliente; só em cabeçalho; autor e perfil derivados; declaração do cliente, sem execução nem motivo. Não prova autenticação.
  if g.acao in ('LOGIN', 'LOGOUT') and g.origem is distinct from 'sessao_cliente' then raise exception 'ação de sessão exige origem sessao_cliente' using errcode = 'RS011'; end if;
  if g.origem = 'sessao_cliente' then
    if g.entidade is distinct from 'operacao' then raise exception 'origem sessao_cliente só é válida no cabeçalho da operação' using errcode = 'RS011'; end if;
    if g.acao not in ('LOGIN', 'LOGOUT') then raise exception 'ação % inválida para origem sessao_cliente', g.acao using errcode = 'RS011'; end if;
    if g.usuario_id is null then raise exception 'evento de sessão sem autor' using errcode = 'RS011'; end if;
    if g.perfil is null or g.perfil is distinct from public.perfil_atual() then raise exception 'perfil do log incompatível' using errcode = 'RS011'; end if;
    if g.execucao_id is not null or g.motivo is not null then raise exception 'evento de sessão sem execução nem motivo' using errcode = 'RS011'; end if;
    return;
  end if;
  if g.origem = 'usuario' then
    if g.perfil is null or g.perfil is distinct from public.perfil_atual() then raise exception 'perfil do log incompatível' using errcode = 'RS011'; end if;
    if g.execucao_id is not null then raise exception 'execucao_id em log de usuário' using errcode = 'RS011'; end if;
  else
    if g.perfil is not null then raise exception 'perfil em log de origem interna' using errcode = 'RS011'; end if;
    if g.origem = 'rotina' and g.execucao_id is null then raise exception 'execucao_id obrigatório para origem rotina' using errcode = 'RS011'; end if;
    if g.origem = 'rotina' then
      if g.usuario_id is not null then raise exception 'identidade de usuário em log de origem rotina' using errcode = 'RS011'; end if;
      perform aud_interno.checar_execucao(g.execucao_id, g.acao, true);   -- S24B-03
      if g.entidade is distinct from 'operacao' then perform aud_interno.checar_finalidade_rotina(g); end if;   -- S24B-05
    end if;
    if g.origem = 'sistema' and g.execucao_id is not null then raise exception 'execucao_id em log de origem sistema' using errcode = 'RS011'; end if;
  end if;
end $$;

-- F31 (registrar_auditoria): única inserção em reservas_log (EEP 5.4, inclusive eventos de sessão — S24B-06); deriva autor/perfil/transação/hash; escreve no fim da operação -----------------------
create or replace function aud_interno.registrar_auditoria(p_operacao_id uuid, p_acao text, p_motivo text default null, p_origem text default 'usuario',
                                        p_execucao_id uuid default null, p_exclusoes jsonb default '[]') returns integer
language plpgsql security definer set search_path = '' set timezone = 'UTC' set datestyle = 'ISO, YMD'
as $$
declare v_tx bigint := txid_current(); v_perfil text; v_rotulo text; e record; x jsonb; v_n integer := 0; v_lista jsonb := '[]'; v_der jsonb := '[]';
        v_depois jsonb; v_hash text; v_uid uuid := auth.uid(); v_nder integer;
begin
  if p_operacao_id is null then raise exception 'operacao_id obrigatório' using errcode = 'RS011'; end if;
  if p_origem = 'sessao_cliente' then
    -- evento de sessão (S24B-02/06): só LOGIN/LOGOUT; autor e perfil derivados da sessão; sem execução, motivo, exclusões ou alteração alguma
    if p_acao is null or p_acao not in ('LOGIN', 'LOGOUT') then raise exception 'ação de sessão inválida' using errcode = 'RS011'; end if;
    if p_motivo is not null or p_execucao_id is not null or p_exclusoes is distinct from '[]'::jsonb then raise exception 'evento de sessão sem execução, motivo nem exclusões' using errcode = 'RS011'; end if;
    v_perfil := public.perfil_atual();
    if v_uid is null or v_perfil is null then raise exception 'autor sem perfil ativo' using errcode = 'RS011'; end if;
    if exists (select 1 from public.reservas_log g where g.transacao = v_tx and g.operacao_id = p_operacao_id)
       or exists (select 1 from aud_interno.ledger l where l.txid = v_tx and (l.ops @> array[p_operacao_id] or l.op_declarada = p_operacao_id)) then
      raise exception 'operação já registrada ou usada por alteração nesta transação' using errcode = 'RS011'; end if;
    select nome_exibicao into v_rotulo from public.perfis_funcionario where user_id = v_uid;
  elsif p_acao in ('LOGIN', 'LOGOUT') then raise exception 'ação de sessão exige origem sessao_cliente' using errcode = 'RS011';
  elsif p_origem = 'usuario' then
    v_perfil := public.perfil_atual();
    if v_uid is null or v_perfil is null then raise exception 'autor sem perfil ativo' using errcode = 'RS011'; end if;
    select nome_exibicao into v_rotulo from public.perfis_funcionario where user_id = v_uid;
  elsif p_origem = 'rotina' then
    if p_execucao_id is null then raise exception 'execução obrigatória para origem rotina' using errcode = 'RS011'; end if;
    if v_uid is not null then raise exception 'identidade de usuário em operação de origem rotina' using errcode = 'RS011'; end if;
    perform aud_interno.checar_execucao(p_execucao_id, p_acao, false);   -- S24B-03: existente, compatível e em_andamento no registro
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
  if v_n = 0 and v_nder = 0 and p_origem is distinct from 'sessao_cliente' then raise exception 'operação sem alterações auditáveis' using errcode = 'RS011'; end if;
  v_depois := jsonb_build_object('contagem', v_n, 'entidades', v_lista, 'derivadas', v_der, 'contagem_derivadas', v_nder);
  insert into public.reservas_log (acao, usuario, dados_depois, usuario_id, perfil, origem, execucao_id, transacao, operacao_id, entidade, entidade_id, estado_hash, motivo)
  values (p_acao, coalesce(v_rotulo, p_origem), v_depois, v_uid, v_perfil, p_origem, p_execucao_id, v_tx, p_operacao_id, 'operacao', p_operacao_id::text, aud_interno.hash(v_depois), p_motivo);
  return v_n;
end $$;

-- dados_antes esperado = estado no INÍCIO da operação (EEP 5.4 (2)): o estado anterior da linha; para notificação derivada criada pela operação A e resolvida pela operação
-- B (distinta) na mesma transação, o estado imediatamente anterior à resolução (H08.1); criada e resolvida na MESMA operação: sem estado anterior (nulo).
create or replace function aud_interno.antes_esperado(p_txid bigint, p_ent text, p_id text) returns jsonb language sql stable security definer set search_path = ''
as $$ select case when l.derivada and l.resolvida and aud_interno.op_efetiva_derivada(l) is distinct from l.ops[1] then l.estado_pre_resolucao else l.estado_antes end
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
    v_op := aud_interno.op_efetiva_derivada(l);
    if l.op_declarada is null or v_op is null or v_op is distinct from l.op_declarada then
      raise exception 'efeito derivado % % sem operação de origem inequívoca (declarada %, origem %)', l.entidade, l.entidade_id, l.op_declarada, v_op using errcode = 'RS011'; end if;
    -- S24B-01: declaração explícita (reserva NÃO alterada) revalidada no commit: operação declarante de origem rotina registrada nesta transação; tipo, vínculo e reserva ainda válidos
    if l.declarada_explicita and l.existe_depois then
      if not exists (select 1 from public.reservas_log h where h.transacao = l.txid and h.entidade = 'operacao' and h.operacao_id = l.op_declarada and h.origem = 'rotina') then
        raise exception 'declaração explícita de efeito derivado exige operação de origem rotina registrada na transação' using errcode = 'RS011'; end if;
      if not exists (select 1 from public.notificacoes n join public.reservas r on r.id = n.reserva_id where n.id = l.entidade_id::uuid and n.tipo_evento = 'chegada_sem_cronometro' and n.reserva_id::text = l.ref_id) then
        raise exception 'declaração explícita inconsistente com a notificação ou a reserva de origem' using errcode = 'RS011'; end if;
    end if;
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
  -- S24B-05: efeitos derivados admitidos à rotina: somente notificações NOVAS 'no_show' (atribuída pela reserva fechada) e 'chegada_sem_cronometro' (declarada, reserva intacta)
  if new.origem = 'rotina' and exists (select 1 from aud_interno.ledger l left join public.notificacoes nt on nt.id::text = l.entidade_id
        where l.txid = new.transacao and l.derivada and l.op_declarada = new.operacao_id and (l.existia_antes or l.existe_depois)
          and not coalesce(l.entidade = 'notificacoes' and not l.existia_antes and l.existe_depois
                           and ((nt.tipo_evento = 'no_show' and not l.declarada_explicita) or (nt.tipo_evento = 'chegada_sem_cronometro' and l.declarada_explicita)), false)) then
    raise exception 'efeito derivado incompatível com a rotina fechar_no_shows' using errcode = 'RS011'; end if;
  -- S24B-02: evento de sessão não altera entidade nem declara efeito derivado; cabeçalho vazio só é admitido para ele
  if new.origem = 'sessao_cliente' and (n <> 0 or nd <> 0) then raise exception 'evento de sessão não pode justificar alterações' using errcode = 'RS011'; end if;
  if n = 0 and nd = 0 and new.origem is distinct from 'sessao_cliente' then raise exception 'cabeçalho vazio' using errcode = 'RS011'; end if;
  return null;
end $$;

-- S24B-02/06: evento de sessão (EEP 5.4: LOGIN/LOGOUT, origem sessao_cliente) — intermediária INTERNA; NÃO insere: a escrita é da F31. A F35 pública NÃO é implementada nesta etapa.
-- Declaração do cliente (não é prova independente de autenticação).
create or replace function aud_interno.registrar_evento_sessao(p_operacao_id uuid, p_acao text) returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform aud_interno.registrar_auditoria(p_operacao_id, p_acao, null, 'sessao_cliente');
end $$;

-- F19: constraint triggers DEFERRABLE INITIALLY DEFERRED (G10). Reavaliam no commit; INSERT **e UPDATE** do ledger (H01) e INSERT em reservas_log.
drop trigger if exists zz_aud_verifica_entidade on aud_interno.ledger;
create constraint trigger zz_aud_verifica_entidade after insert or update on aud_interno.ledger deferrable initially deferred for each row execute function aud_interno.verificar_entidade();
drop trigger if exists zz_aud_verifica_log on public.reservas_log;
create constraint trigger zz_aud_verifica_log after insert on public.reservas_log deferrable initially deferred for each row execute function aud_interno.verificar_log();

revoke all on all functions in schema aud_interno from public, anon, authenticated, service_role, rotina_no_show;
