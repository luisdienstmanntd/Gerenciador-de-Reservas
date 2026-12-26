// S2.5 — ESPECIFICAÇÃO ESPERADA (elemento A do protocolo C04).
// Transcrita à mão de docs/S2.1-EEP.md (congelada, 66674a17…), da rastreabilidade e das decisões ratificadas.
// Escrita ANTES de qualquer captura de catálogo; NÃO importa nada do banco, das migrations nem das suítes.
// O que a EEP não define fica `undefined` aqui e é listado em LACUNAS — nunca preenchido pelo observado.
// Expressões SQL são as da EEP; o comparador as materializa num esquema de referência descartável para que o
// próprio PostgreSQL normalize os dois lados da mesma forma.

const NN = false, NUL = true;
const SEM = null;          // EEP define: sem padrão
const INDEF = undefined;   // EEP não define (lacuna declarada)
const PRESENTE = '*';      // EEP exige padrão, mas não fixa o valor literal
// Parâmetro resto, e não valor padrão: `c(…, INDEF)` precisa continuar INDEF (um valor padrão do JS o converteria em SEM).
const c = (nome, tipo, nulo, ...p) => ({nome, tipo, nulo, padrao: p.length ? p[0] : SEM});

const TIPOS_CLIENTE = `('hospede','externo','passante','cortesia','roomservice')`;
const ACOES_LOG = `('CRIAR','EDITAR','MOVER','EXCLUIR','DESBLOQUEAR','CANCELAR','RESTAURAR','RECRIAR','OBSERVAR','NOSHOW','CONFIG','LOGIN','LOGOUT','STATUS_RECEPCAO','ATENDIMENTO','MESA','HOSPEDE','NOTIFICACAO','CORRECAO')`;

export const TABELAS = [
    {id: 'T01', nome: 'hospedes', sec: '§5.1', ac: 'AC-HIS-05, AC-DOM-01', req: 'M, C; A05/A06/B04', pk: ['id'], colunas: [
        c('id', 'uuid', NN, 'gen_random_uuid()'), c('nome', 'text', NN), c('apto', 'text', NUL), c('codigo_reserva', 'text', NUL), c('telefone', 'text', NUL),
        c('tipo', 'text', NN), c('versao', 'bigint', NN, '1'), c('anonimizado_em', 'timestamptz', NUL), c('ultima_operacao_id', 'uuid', NUL), c('criado_em', 'timestamptz', NN, 'now()')],
        checks: [`btrim(nome) <> ''`, `tipo in ${TIPOS_CLIENTE}`]},
    {id: 'T02', nome: 'mesas', sec: '§5.2', ac: 'AC-MESA-10, AC-OPS-04', req: 'S2-D12, S2-D17', pk: ['identificador'], colunas: [
        c('identificador', 'text', NN), c('tipo', 'text', NN, `'numerada'`), c('ativa', 'boolean', NN, 'true'), c('versao', 'bigint', NN, '1'), c('ultima_operacao_id', 'uuid', NUL)],
        checks: [`tipo in ('numerada','room_service')`]},
    {id: 'T03', nome: 'reservas', sec: '§5.3', ac: 'AC-CAP-01..11, AC-HIS-04', req: 'D-S1-1, S2-D06/D11/D17, A05/A06/B07/C02', pk: ['id'], colunas: [
        c('id', 'uuid', NN, 'gen_random_uuid()'), c('hospede_id', 'uuid', NUL), c('mesa_identificador', 'text', NUL), c('data', 'date', NN), c('horario', 'time', NN), c('original_base', 'time', NN),
        c('posicao', 'integer', NN, '0'), c('paxs', 'integer', NN, '0'), c('chd', 'integer', NN, '0'), c('avulsa', 'text', NUL), c('obs', 'text', NUL),
        c('bloqueado', 'boolean', NN, 'false'), c('somente_hospedes', 'boolean', NN, 'false'), c('natureza', 'text', NN), c('pagamento', 'text', NUL), c('menu_degustacao', 'boolean', NN, 'false'),
        c('inicio_mesa', 'timestamptz', NUL), c('fim_mesa', 'timestamptz', NUL), c('bloqueio_origem_id', 'uuid', NUL), c('cancelado_em', 'timestamptz', NUL), c('deposito_retido', 'boolean', NUL),
        c('origem_dados', 'text', NN, `'sistema'`), c('confiavel_para_tempo', 'boolean', NN, 'true'), c('fora_grade_roomservice', 'boolean', NN, 'false'),
        c('status_recepcao', 'text', NN, `'aguardando'`), c('no_show_em', 'timestamptz', NUL), c('obs_atendimento', 'text', NUL), c('versao', 'bigint', NN, '1'), c('tipo_cliente', 'text', NUL),
        c('ultima_operacao_id', 'uuid', NUL), c('criado_em', 'timestamptz', NN, 'now()'), c('atualizado_em', 'timestamptz', NN, 'now()')],
        checks: [
            `posicao >= 0`, `paxs >= 0 and chd >= 0`,
            `natureza in ('reserva','bloqueio_manual','bloqueio_automatico','bloqueio_derivado','linha_sem_cliente')`,
            `pagamento is null or pagamento in ('pago','pendente','direto')`,
            `fim_mesa is null or inicio_mesa is not null`, `fim_mesa is null or fim_mesa >= inicio_mesa`,
            `origem_dados in ('sistema','importacao')`,
            `fora_grade_roomservice = coalesce(tipo_cliente = 'roomservice', false)`,
            `status_recepcao in ('aguardando','chegou','no_show')`,
            `(status_recepcao = 'no_show') = (no_show_em is not null)`,
            `inicio_mesa is null or status_recepcao = 'chegou'`,
            `not (fora_grade_roomservice and status_recepcao = 'no_show')`,
            `tipo_cliente is null or tipo_cliente in ${TIPOS_CLIENTE}`,
            `(natureza = 'reserva') = (tipo_cliente is not null)`,
            `(natureza = 'reserva') = (hospede_id is not null and not bloqueado and not somente_hospedes)`,
            `(natureza = 'bloqueio_derivado') = (bloqueio_origem_id is not null)`,
            `natureza in ('reserva','linha_sem_cliente') or (bloqueado or somente_hospedes)`],
        fks: [
            {colunas: ['hospede_id'], ref: 'public.hospedes', refColunas: ['id'], aoExcluir: 'restrict'},
            {colunas: ['mesa_identificador'], ref: 'public.mesas', refColunas: ['identificador'], aoExcluir: INDEF},
            {colunas: ['bloqueio_origem_id'], ref: 'public.reservas', refColunas: ['id'], aoExcluir: 'cascade'}]},
    {id: 'T04', nome: 'reservas_log', sec: '§5.4', ac: 'AC-LOG-01..15', req: 'D-S1-4, A07, A10, B04', pk: ['id'], semFk: ['reserva_id'], colunas: [
        c('id', 'uuid', NN, 'gen_random_uuid()'), c('reserva_id', 'uuid', NUL), c('acao', 'text', NN), c('usuario', 'text', NN), c('usuario_id', 'uuid', NUL, 'auth.uid()'), c('perfil', 'text', NUL),
        c('origem', 'text', NN, `'usuario'`), c('execucao_id', 'uuid', NUL), c('transacao', 'bigint', NN, 'txid_current()'), c('operacao_id', 'uuid', NN), c('entidade', 'text', NN), c('entidade_id', 'text', NUL),
        c('estado_hash', 'text', NUL), c('dados_antes', 'jsonb', NUL), c('dados_depois', 'jsonb', NUL), c('motivo', 'text', NUL), c('criado_em', 'timestamptz', NN, 'now()')],
        checks: [`acao in ${ACOES_LOG}`, `origem in ('usuario','rotina','sistema','sessao_cliente')`,
            `entidade in ('reservas','hospedes','config_dia','config_sistema','horarios_servico','mesas','notificacoes','operacao')`,
            `acao <> 'CORRECAO' or (motivo is not null and motivo !~ '^\\s*$')`, `motivo is null or char_length(motivo) <= 1000`]},
    {id: 'T05', nome: 'config_dia', sec: '§5.5', ac: 'AC-LIN-01..05, AC-CFG-02', req: 'S2-D11, S2-D18', pk: ['data'], colunas: [
        c('data', 'date', NN), c('linhas_extras', 'jsonb', NN, `'{}'::jsonb`), c('bloqueios_semanais_aplicados', 'boolean', NN, 'false'), c('versao', 'bigint', NN, '1'),
        c('atualizado_em', 'timestamptz', INDEF, INDEF), c('ultima_operacao_id', 'uuid', NUL)],
        checks: [`public.linhas_extras_validas(linhas_extras)`]},
    {id: 'T06', nome: 'config_sistema', sec: '§5.6', ac: 'AC-CFG-01, AC-CFG-05, AC-LIN-05', req: 'S2-D10, S2-D11', pk: ['id'], colunas: [
        c('id', 'integer', NN, '1'), c('capacidade', 'integer', NN, '30'), c('mesas', 'integer', NN, '18'), c('bloqueio_automatico', 'boolean', NN, 'true'),
        c('limite_tecnico_linhas_extras', 'integer', NN, '12'), c('bloqueios_semanais', 'jsonb', NN, PRESENTE), c('versao', 'bigint', NN, '1'), c('atualizado_em', 'timestamptz', INDEF, INDEF), c('ultima_operacao_id', 'uuid', NUL)],
        checks: [`id = 1`, `capacidade > 0`, `mesas > 0`, `limite_tecnico_linhas_extras between 1 and 50`]},
    {id: 'T07', nome: 'notificacoes', sec: '§5.7', ac: 'AC-NOT-01..10', req: 'D-S1-2, S2-D03/D04/D14, A09', pk: ['id'], semFk: ['reserva_id'], colunas: [
        c('id', 'uuid', NN, 'gen_random_uuid()'), c('texto', 'text', NN), c('reserva_id', 'uuid', NUL), c('lido_por', 'uuid[]', NN, `'{}'::uuid[]`), c('tipo_evento', 'text', NN, `'nova_reserva'`),
        c('resolvido_em', 'timestamptz', NUL), c('resolvido_por_id', 'uuid', NUL), c('resolvido_por', 'text', NUL), c('ultima_operacao_id', 'uuid', NUL), c('criado_em', 'timestamptz', NN, 'now()')],
        checks: [`tipo_evento in ('nova_reserva','no_show','chegada_sem_cronometro')`, `(resolvido_em is null) = (resolvido_por_id is null)`]},
    {id: 'T08', nome: 'heartbeat', sec: '§5.8', ac: 'AC-SEC-03', req: 'D-S1-6, D03', pk: ['id'], colunas: [
        c('id', 'integer', NN, PRESENTE), c('checado_em', 'timestamptz', NN, 'now()')], checks: []},
    {id: 'T09', nome: 'perfis_funcionario', sec: '§5.9', ac: 'AC-PROF-01', req: 'S2-D05..D07, D-S1-4', pk: ['user_id'], colunas: [
        c('user_id', 'uuid', NN), c('perfil', 'text', NN), c('nome_exibicao', 'text', NN), c('ativo', 'boolean', NN, 'true'),
        c('criado_em', 'timestamptz', INDEF, INDEF), c('atualizado_em', 'timestamptz', INDEF, INDEF)],
        checks: [`perfil in ('recepcao','osteria','financeiro','gerencia')`, `btrim(nome_exibicao) <> ''`],
        fks: [{colunas: ['user_id'], ref: 'auth.users', refColunas: ['id'], aoExcluir: 'restrict'}]},
    {id: 'T10', nome: 'execucoes_rotina', sec: '§5.11', ac: 'AC-ROT-01..07, AC-OPS-05', req: 'S2-D02, B01', pk: ['id'], colunas: [
        c('id', 'uuid', NN, 'gen_random_uuid()'), c('rotina', 'text', NN), c('referencia', 'date', NN), c('tentativa', 'integer', NN, '1'), c('status', 'text', NN), c('token', 'uuid', NN, 'gen_random_uuid()'),
        c('anterior_id', 'uuid', NUL), c('iniciado_em', 'timestamptz', NN, 'now()'), c('posse_ate', 'timestamptz', NN), c('concluido_em', 'timestamptz', NUL), c('quantidade', 'integer', NUL),
        c('quantidade_pendencias', 'integer', NUL), c('detalhe', 'text', NUL)],
        checks: [`rotina in ('fechar_no_shows')`, `status in ('em_andamento','concluida','falha','abandonada')`]},
    {id: 'T11', nome: 'horarios_servico', sec: '§5.12', ac: 'AC-HOR-01..04', req: 'S2-D11, B07', pk: ['horario'], colunas: [
        c('horario', 'time', NN), c('linhas_base', 'integer', NN), c('ativo', 'boolean', NN, 'true'), c('versao', 'bigint', NN, '1'), c('ultima_operacao_id', 'uuid', NUL), c('atualizado_em', 'timestamptz', INDEF, INDEF)],
        checks: [`linhas_base between 1 and 3`]},
    {id: 'T12', nome: 'sinais_realtime', sec: '§5.13', ac: 'AC-RT-03', req: 'A01', pk: ['chave'], colunas: [
        c('chave', 'text', NN), c('atualizado_em', 'timestamptz', NN, 'now()')], checks: []},
    {id: 'T13', nome: 'chaves_idempotencia', sec: '§5.14', ac: 'AC-IDE-01..05', req: 'B05', pk: ['escopo', 'usuario_id', 'chave'], colunas: [
        c('escopo', 'text', NN), c('usuario_id', 'uuid', NN), c('chave', 'uuid', NN), c('conteudo_hash', 'text', NN), c('operacao_id', 'uuid', NN), c('reserva_id', 'uuid', NN), c('resultado', 'jsonb', NN),
        c('criado_em', 'timestamptz', NN, 'now()')],
        checks: [`escopo in ('criar_reserva')`]}
];

// Índices nomeados (§5.3, §5.7, §5.11, §5.14). A comparação é por ESTRUTURA (tabela, unicidade, colunas/ordem, predicado), não por nome (S2-D10, §5.10).
const i = (id, sec, tabela, unico, colunas, onde, ac, req) => ({id, sec, tabela, unico, colunas, onde: onde ?? null, ac, req});
export const INDICES = [
    i('I01', '§5.3', 'reservas', true, 'data, original_base, posicao', `cancelado_em is null and not fora_grade_roomservice and natureza <> 'linha_sem_cliente'`, 'AC-CAP-01, AC-CAP-05', 'RC-01, RO-13'),
    i('I02a', '§5.3', 'reservas', false, 'data', null, 'AC-LEG-01', 'M'),
    i('I02b', '§5.3', 'reservas', false, 'hospede_id', null, 'AC-LEG-01', 'M'),
    i('I02c', '§5.3', 'reservas', false, 'mesa_identificador', null, 'AC-LEG-01', 'M'),
    i('I02d', '§5.3', 'reservas', false, 'bloqueio_origem_id', null, 'AC-LEG-01', 'M'),
    i('I03', '§5.3', 'reservas', false, 'data, status_recepcao', `cancelado_em is null`, 'AC-REC-02', 'J01'),
    i('I04', '§5.7', 'notificacoes', true, 'reserva_id, tipo_evento', `reserva_id is not null`, 'AC-NOT-01, AC-NOT-02', 'D-S1-2, S2-D03'),
    i('I05', '§5.7', 'notificacoes', false, 'reserva_id', null, 'AC-NOT-03', 'consulta'),
    i('I06', '§5.7', 'notificacoes', false, 'tipo_evento, criado_em desc', `resolvido_em is null`, 'AC-NOT-03', 'pendentes'),
    i('I07', '§5.11', 'execucoes_rotina', true, 'rotina', `status = 'em_andamento'`, 'AC-REC-12', 'B01'),
    i('I08', '§5.14', 'chaves_idempotencia', true, 'escopo, usuario_id, chave', null, 'AC-IDE-03', 'B05'),
    i('I09', '§5.3', 'reservas', true, 'mesa_identificador', `inicio_mesa is not null and fim_mesa is null and cancelado_em is null and not fora_grade_roomservice and mesa_identificador <> 'ROOM'`, 'AC-MESA-04, AC-MESA-08', 'S2-D17'),
    i('I10', '§5.3', 'reservas', false, 'data', `inicio_mesa is not null and fim_mesa is null`, 'AC-ATD-07', 'R-04'),
    i('I11', '§5.11', 'execucoes_rotina', false, 'rotina, referencia, iniciado_em desc', null, 'AC-OPS-05', 'consulta')
];

// Funções (§4, §6). `args` = tipos dos parâmetros; `ret` = tipo de retorno; `definer`/`vol` conforme §6.1, §6.5 e §1.
// `exec` = papéis de API (entre anon, authenticated, service_role, rotina_no_show) que DEVEM ter EXECUTE (§8.3); `dependente` = lista de §10.1 item 3.
const f = (id, nome, o) => ({id, nome, args: INDEF, ret: INDEF, definer: INDEF, vol: INDEF, exec: [], dependente: false, ...o});
const AUTH = ['authenticated'], ROT = ['rotina_no_show'];
const neg = (id, nome, args, o = {}) => f(id, nome, {args, definer: true, vol: 'volatile', exec: AUTH, ret: INDEF, dependente: true, sec: '§6.5', ...o});
export const FUNCOES = [
    f('F01', 'set_atualizado_em', {sec: '§6.1', args: '', ret: 'trigger', definer: false, ac: 'AC-CAP-06'}),
    f('F02', 'classificar_grade_reserva', {sec: '§6.1', args: '', ret: 'trigger', definer: false, ac: 'AC-CAP-07, AC-TIPO-05..09'}),
    f('F03', 'limpar_bloqueios_reserva', {sec: '§6.1', args: '', ret: 'trigger', definer: true, ac: 'AC-CAP-04'}),
    f('F04', 'aplicar_bloqueios_semanais', {sec: '§6.1', args: 'date', ret: 'integer', definer: true, vol: 'volatile', exec: AUTH, dependente: true, ac: 'AC-CAP-03, AC-CFG-02'}),
    f('F05', 'marcar_notificacao_lida', {sec: '§6.1', args: 'uuid', ret: 'boolean', definer: true, vol: 'volatile', exec: AUTH, ac: 'AC-NOT-07, AC-NOT-10', semSobrecargas: true}),
    f('F06', 'notificar_nova_reserva', {sec: '§6.1', args: '', ret: 'trigger', definer: true, ac: 'AC-NOT-01, AC-NOT-08'}),
    f('F07', 'reservas_log_criado_em_servidor', {sec: '§6.1', args: '', ret: 'trigger', definer: false, ac: 'AC-LOG-02'}),
    f('F08', 'limpar_logs_antigos', {sec: '§6.1', args: 'integer', ac: 'AC-LOG-01'}),
    f('F09', 'dia_operacional', {sec: '§1, §6.1', args: '', ret: 'date', definer: false, vol: 'stable', exec: INDEF, ac: 'AC-REC-02'}),
    f('F10', 'perfil_atual', {sec: '§6.1', args: '', ret: 'text', definer: true, vol: 'stable', exec: AUTH, ac: 'AC-PROF-01'}),
    f('F11a', 'rotina_abrir', {sec: '§6.4', args: 'date', definer: true, vol: 'volatile', exec: ROT, ac: 'AC-ROT-01..03'}),
    f('F11b', 'rotina_fechar_no_shows', {sec: '§6.4', args: 'uuid, uuid', definer: true, vol: 'volatile', exec: ROT, dependente: true, ac: 'AC-REC-02..05, AC-ROT-04..07, AC-PEN-01..05'}),
    f('F11c', 'rotina_registrar_falha', {sec: '§6.4', args: 'uuid, uuid, text', definer: true, vol: 'volatile', exec: ROT, ac: 'AC-REC-09'}),
    neg('F12', 'corrigir_status_recepcao', INDEF, {sec: '§6.2', ac: 'AC-REC-06, AC-LOG-03'}),
    neg('F13', 'resolver_notificacao', 'uuid, text', {sec: '§6.5b', ret: 'boolean', ac: 'AC-NOT-03..05, AC-OPS-02'}),
    neg('F14a', 'registrar_chegada', INDEF, {sec: '§6.2', ac: 'AC-ATD-01'}),
    neg('F14b', 'iniciar_atendimento', INDEF, {sec: '§6.2', ac: 'AC-ATD-02, AC-MESA-04'}),
    neg('F14c', 'finalizar_atendimento', INDEF, {sec: '§6.2', ac: 'AC-ATD-03, AC-ATD-07'}),
    neg('F14d', 'cancelar_atendimento', INDEF, {sec: '§6.2', ac: 'AC-ATD-04'}),
    f('F15', 'validar_linhas_reserva', {sec: '§6.1', args: '', ret: 'trigger', definer: false, ac: 'AC-CAP-02, AC-HOR-01'}),
    f('F16', 'proteger_historico_reserva', {sec: '§6.1', args: '', ret: 'trigger', definer: false, ac: 'AC-HIS-01, AC-HIS-04'}),
    f('F17', 'proteger_log', {sec: '§6.1', args: '', ret: 'trigger', definer: false, ac: 'AC-LOG-01'}),
    f('F18', 'notificar_no_show', {sec: '§6.1', args: '', ret: 'trigger', definer: true, ac: 'AC-NOT-02, AC-NOT-06'}),
    f('F19', 'validar_correcao_retroativa', {sec: '§6.1', definer: false, ac: 'AC-HIS-03, AC-LOG-07', dependente: true, qualquerEsquema: true}),
    neg('F20', 'criar_reserva', 'jsonb, uuid', {ac: 'AC-IDE-01..05, AC-CAP-08, AC-CON-01'}),
    neg('F21', 'editar_reserva', 'uuid, jsonb, bigint', {ac: 'AC-FUN-01, AC-VER-01, AC-FIN-01'}),
    neg('F22', 'mover_reserva', 'uuid, date, time, integer, bigint', {ac: 'AC-CON-05, AC-CON-12'}),
    neg('F23', 'cancelar_reserva', 'uuid, text, boolean, bigint', {ac: 'AC-CAP-04, AC-FIN-01'}),
    neg('F24', 'restaurar_reserva', 'uuid, bigint', {ac: 'AC-CAP-04'}),
    neg('F25', 'recalcular_bloqueios_derivados', 'uuid', {exec: [], ac: 'AC-CAP-09'}),
    neg('F26', 'alterar_config_dia', 'date, jsonb, bigint', {ac: 'AC-LIN-02..04'}),
    neg('F27', 'alterar_horario_servico', 'time, integer, boolean, bigint', {ac: 'AC-HOR-01..04, AC-CFG-03'}),
    neg('F28', 'alterar_config_sistema', 'jsonb, bigint', {ac: 'AC-CFG-05'}),
    neg('F29', 'atribuir_mesa_fisica', 'uuid, text, bigint', {ac: 'AC-MESA-01..07'}),
    f('F30', 'adquirir_travas', {sec: '§6.3', definer: true, vol: 'volatile', ac: 'AC-CON-01..12'}),
    f('F31', 'registrar_auditoria', {sec: '§5.4', definer: true, vol: 'volatile', dependente: true, qualquerEsquema: true, ac: 'AC-LOG-06..15'}),
    f('F32', 'ler_reservas', {sec: '§3.3, §6.5', args: 'date, date, text', ret: 'jsonb[]', definer: true, exec: AUTH, ac: 'AC-SEC-08, AC-HIS-02'}),
    f('F33', 'ler_notificacoes', {sec: '§3.3, §6.5', args: '', ret: 'jsonb[]', definer: true, exec: AUTH, ac: 'AC-NOT-09'}),
    neg('F34', 'remover_linha_sem_cliente', 'uuid, bigint', {ac: 'AC-HIS-01, AC-LOG-13'}),
    neg('F35', 'registrar_evento_sessao', 'text', {ac: 'AC-LOG-08'}),
    neg('F36', 'salvar_hospede', 'uuid, jsonb, bigint', {ac: 'AC-TIPO-01..04, AC-SEC-01'}),
    neg('F37', 'registrar_observacao_atendimento', 'uuid, text, bigint', {sec: '§6.2', ac: 'AC-ATD-06'}),
    f('F38', 'emitir_sinal', {sec: '§6.1', args: '', ret: 'trigger', definer: true, ac: 'AC-RT-01..03'}),
    f('F39', 'consultar_execucoes', {sec: '§6.5b', args: 'integer', definer: true, vol: 'volatile', exec: AUTH, ac: 'AC-OPS-05'}),
    f('F40', 'consultar_log', {sec: '§6.5b', args: 'date, date, text, uuid, integer', definer: true, vol: 'volatile', exec: AUTH, ac: 'AC-OPS-01'}),
    neg('F41', 'administrar_mesa', 'text, text, bigint', {sec: '§6.5b', ac: 'AC-OPS-04, AC-MESA-10'}),
    f('F-aux', 'linhas_extras_validas', {sec: '§5.5, §6.1', args: 'jsonb', ret: 'boolean', definer: false, vol: 'immutable', exec: INDEF, ac: 'AC-LIN-01'})
];

// Gatilhos (§6.7; lista de colunas conforme §6.1). `colunas` = UPDATE OF exigido; INDEF quando a EEP diz só "(colunas)".
const g = (id, tabela, momento, eventos, funcao, o = {}) => ({id, tabela, momento, eventos, funcao, nivel: 'row', diferido: false, colunas: INDEF, sec: '§6.7', ...o});
export const GATILHOS = [
    ...['reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'perfis_funcionario'].map(t => g(`G01:${t}`, t, 'before', ['update'], 'set_atualizado_em', {colunas: [], ac: 'AC-VER-02'})),
    g('G02', 'reservas', 'before', ['insert', 'update'], 'classificar_grade_reserva', {colunas: ['hospede_id'], ac: 'AC-CAP-07'}),
    g('G03', 'reservas', 'after', ['update'], 'limpar_bloqueios_reserva', {colunas: ['cancelado_em', 'data', 'original_base', 'paxs'], ac: 'AC-CAP-04'}),
    g('G04', 'reservas', 'after', ['insert', 'update'], 'notificar_nova_reserva', {colunas: ['hospede_id'], ac: 'AC-NOT-01'}),
    g('G05', 'reservas_log', 'before', ['insert'], 'reservas_log_criado_em_servidor', {colunas: [], ac: 'AC-LOG-02'}),
    g('G06', 'reservas', 'before', ['insert', 'update'], 'validar_linhas_reserva', {colunas: ['data', 'original_base', 'posicao', 'cancelado_em', 'natureza', 'bloqueado', 'somente_hospedes', 'hospede_id', 'fora_grade_roomservice'], ac: 'AC-CAP-02'}),
    g('G07', 'reservas', 'before', ['delete'], 'proteger_historico_reserva', {colunas: [], ac: 'AC-HIS-01'}),
    // §6.7 não fixa o nível (linha ou instrução) do G08: um gatilho por instrução ou dois atendem (L-12).
    g('G08', 'reservas_log', 'before', ['delete', 'truncate', 'update'], 'proteger_log', {nivel: INDEF, colunas: [], ac: 'AC-LOG-01'}),
    g('G09', 'reservas', 'after', ['update'], 'notificar_no_show', {colunas: ['status_recepcao'], ac: 'AC-NOT-02'}),
    // §6.7 lista cinco tabelas; §6.1 (F19) e §5.4/C03 incluem `mesas` — ver LACUNAS L-01. Aqui vale a união (§5.4 é o requisito).
    ...['reservas', 'hospedes', 'config_dia', 'config_sistema', 'horarios_servico', 'mesas'].map(t => g(`G10:${t}`, t, 'after', ['delete', 'insert', 'update'], INDEF, {diferido: true, colunas: [], sec: '§6.1, §6.7', ac: 'AC-LOG-07, AC-LOG-10..15'})),
    g('G11', 'reservas', 'before', ['update'], 'proteger_historico_reserva', {colunas: ['natureza', 'hospede_id', 'bloqueio_origem_id'], ac: 'AC-HIS-04'}),
    g('G12', 'reservas', 'after', ['delete', 'insert', 'update'], 'emitir_sinal', {colunas: [], ac: 'AC-RT-03'}),
    g('G13', 'notificacoes', 'after', ['delete', 'insert', 'update'], 'emitir_sinal', {colunas: [], ac: 'AC-RT-03'})
];

// Segurança (§3.3, §8.3, §8.5).
export const PAPEIS_API = ['anon', 'authenticated', 'service_role', 'rotina_no_show', 'api_servidor', 'bi_leitura'];
export const PAPEIS_EXIGIDOS = [
    {nome: 'anon', login: false}, {nome: 'authenticated', login: false}, {nome: 'bi_leitura', login: false},
    {nome: 'api_servidor', login: false}, {nome: 'rotina_no_show', login: false}];
export const TABELAS_SELECT_AUTHENTICATED = ['mesas', 'config_dia', 'config_sistema', 'horarios_servico', 'sinais_realtime'];
export const POLITICA_LEITURA = 'perfil_atual() is not null';
export const PRIVILEGIOS_TABELA = ['select', 'insert', 'update', 'delete', 'truncate', 'references', 'trigger'];
// service_role: "fora da matriz de perfis" (§2) — o observado é informativo, nunca conformidade (lacuna L-03 / E-15).
export const PAPEIS_FORA_DA_MATRIZ = ['service_role'];

// Vistas (§7, §8.3). Nenhuma com SELECT para papel de API hoje: V02/V03 só após E-01 e avaliação de risco (S2-D21).
const V01_COLS = ['id', 'data', 'ano', 'mes', 'dia_semana_num', 'dia_semana_nome', 'horario', 'original_base', 'paxs', 'chd', 'pax_total', 'bloqueado', 'somente_hospedes', 'pagamento', 'menu_degustacao', 'inicio_mesa', 'fim_mesa', 'tempo_mesa_minutos', 'mesa_identificador', 'mesa_tipo', 'tipo_cliente', 'eh_reserva_real', 'eh_bloqueio', 'criado_em', 'atualizado_em', 'cancelado_em', 'eh_cancelada', 'origem_dados', 'confiavel_para_tempo', 'status_recepcao'];
export const V01_PROIBIDAS = ['hospede_id', 'hospede_nome', 'apto', 'telefone', 'ddd_telefone', 'obs', 'avulsa', 'deposito_retido'];
export const VISTAS = [
    // `id` é avaliado em 7.1 e "salvo justificativa, não é exposto": portanto a lista esperada o exclui.
    {id: 'V01', nome: 'vw_reservas_detalhado', colunas: V01_COLS.filter(n => n !== 'id'), proibidas: [...V01_PROIBIDAS, 'id'], ac: 'AC-BI-02, AC-BI-05'},
    {id: 'V02', nome: 'vw_reservas_por_dia', colunas: ['data', 'ano', 'mes', 'dia_semana_num', 'dia_semana_nome', 'total_reservas', 'total_pax', 'qtd_hospede', 'qtd_externo', 'qtd_passante', 'qtd_roomservice', 'total_bloqueios', 'total_cancelamentos', 'qtd_cortesia', 'pax_cortesia'], tiposDoBaseline: true, ac: 'AC-BI-01, AC-BI-03'},
    {id: 'V03', nome: 'vw_reservas_por_dia_semana', colunas: ['dia_semana_num', 'dia_semana_nome', 'total_reservas', 'total_pax', 'media_pax_por_reserva', 'total_cancelamentos'], tiposDoBaseline: true, ac: 'AC-BI-01'},
    {id: 'V04', nome: 'vw_reservas_tempo_real', colunas: [...V01_COLS.filter(n => n !== 'id'), 'dias_antecedencia'], proibidas: [...V01_PROIBIDAS, 'id'], ac: 'AC-BI-02'},
    {id: 'V05', nome: 'vw_log_auditoria', colunas: ['id', 'criado_em', 'data_alteracao', 'hora_alteracao', 'acao', 'usuario', 'usuario_id', 'reserva_id', 'data_reserva', 'horario', 'nomes', 'apto', 'codigo_reserva', 'tipo', 'paxs', 'chd', 'mesa', 'obs', 'campos_alterados'], ac: 'AC-SEC-07'}
];

export const PUBLICACAO = {nome: 'supabase_realtime', tabelas: ['config_dia', 'config_sistema', 'sinais_realtime'], identidade: {config_dia: 'full', config_sistema: 'full', sinais_realtime: 'default'}, sec: '§9', ac: 'AC-RT-01, AC-RT-02'};

export const SEMENTES = [
    {id: 'S-mesas', sec: '§5.2', sql: `select identificador from public.mesas order by identificador`, esperado: [...Array.from({length: 18}, (_, k) => String(k + 1)), 'ROOM'].sort().map(identificador => ({identificador}))},
    {id: 'S-horarios', sec: '§5.12', sql: `select to_char(horario,'HH24:MI') horario, linhas_base from public.horarios_servico order by horario`, esperado: ['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00'].map(horario => ({horario, linhas_base: 3}))}
];

// Estruturas legadas que a EEP §5.10 manda manter inertes/condicionadas (classificação E quando presentes).
export const LEGADO_PREVISTO = {
    colunas: ['reservas.conflito_posicao_legado', 'notificacoes.evento_reserva_id'],
    indices: ['notificacoes_reserva_unica'],
    funcoes: ['identificar_evento_notificacao'],
    gatilhos: ['identificar_evento_notificacao']
};

// Decisões formalmente aprovadas pelo proprietário que alteram a leitura do resultado (nunca a especificação acima).
export const RATIFICACOES = {
    D1: 'F19 permanece SECURITY DEFINER, com isolamento do ledger e privilégios mínimos (proprietário, autorização da S2.5).',
    D2: 'Verificação do proprietário efetivo no banco hospedado fica para etapa futura autorizada.',
    D3: 'F11b futura registra a auditoria com a execução em andamento e conclui a execução atomicamente na mesma transação.',
    D4: 'Ressalvas estruturais documentadas permanecem aceitas, sem autorização para remover legado.',
    H06: 'docs/S2.3e-adendo-H06.md — colunas e linhas de F32 para a Osteria.'
};

export const LACUNAS = [
    {id: 'L-01', objeto: 'G10 × mesas', texto: '§6.7 (G10) lista cinco tabelas; §6.1 (F19) e §5.4/C03 incluem `mesas`. Adotada a união; requer emenda editorial.'},
    {id: 'L-02', objeto: 'Assinaturas F12, F14a–d, F19, F30, F31; retornos F11a–c, F20–F29, F34–F41', texto: 'A EEP não fixa parâmetros e/ou tipo de retorno; não há o que comparar estruturalmente.'},
    {id: 'L-03', objeto: 'service_role', texto: '§2 o coloca "fora da matriz de perfis": não há privilégio esperado em tabelas, funções ou padrões.'},
    {id: 'L-04', objeto: 'api_servidor', texto: '§8.3 (coluna Servidor API: S/I) conflita com §2 ("só EXECUTE das funções da API; nada na S2"). Adotado §2 (nenhum privilégio de tabela na S2).'},
    {id: 'L-05', objeto: 'atualizado_em de config_dia, config_sistema, horarios_servico; criado_em/atualizado_em de perfis_funcionario', texto: 'Nulabilidade e padrão não especificados.'},
    {id: 'L-06', objeto: 'FK reservas.mesa_identificador', texto: 'Ação referencial não especificada.'},
    {id: 'L-07', objeto: 'EXECUTE de F09 e linhas_extras_validas', texto: 'A matriz §8.3 não lista essas duas funções.'},
    {id: 'L-08', objeto: 'Ordem de disparo dos gatilhos', texto: 'A EEP não fixa ordem entre gatilhos do mesmo momento; o PostgreSQL usa ordem alfabética do nome.'},
    {id: 'L-09', objeto: 'Tipos das colunas de V01, V04 e V05', texto: 'Só os nomes são definidos (V02/V03 remetem ao baseline das 20 migrations).'},
    {id: 'L-10', objeto: 'Esquema interno de auditoria', texto: '§1 diz "sem esquema novo" para o domínio; a EEP não prevê onde ficam ledger e funções internas do mecanismo (E-07).'},
    {id: 'L-11', objeto: 'Políticas de leitura de mesas, config_dia, config_sistema, horarios_servico', texto: '§3.3 pede `perfil_atual() is not null` (inclui financeiro); a matriz §8.3 marca "—" para o financeiro nessas quatro tabelas. Conflito interno; requer decisão.'},
    {id: 'L-12', objeto: 'Nível do gatilho G08', texto: '§6.7 não diz se é por linha ou por instrução.'}
];
