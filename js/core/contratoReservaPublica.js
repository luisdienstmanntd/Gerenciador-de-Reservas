/**
 * Contratos da reserva pública sem retenção (RO-13) e do pagamento (Mercado Pago Sandbox, futuro).
 * Funções puras: nada aqui chama o provedor, grava no banco ou move dinheiro.
 *
 * Regra: o cliente paga, o pagamento é verificado, a disponibilidade é revalidada e somente
 * então a reserva é efetuada. NÃO existe reserva temporária: nada retém mesa, horário ou
 * linha antes do pagamento, não há prazo comercial nem cronômetro, e uma intenção de pagamento
 * (ou um pagamento pendente) não altera a disponibilidade.
 *
 * A intenção de pagamento é independente da reserva e guarda três informações separadas:
 * - `estado`: 'aberta' (sem pagamento aprovado e válido), 'confirmada' (reserva efetuada),
 *   'pago_sem_reserva' (pagamento aprovado sem validade comercial ou sem disponibilidade comprovada)
 *   ou 'pago_a_processar' (pagamento aprovado e verificado, mas a revalidação falhou por motivo
 *   técnico: nada foi decidido, o pagamento fica registrado e a ocorrência 'revalidacao_pendente'
 *   aberta até o reprocessamento; uma falha técnica nunca prova indisponibilidade);
 * - `pagamentos` e `historico`: situação financeira por pagamento do provedor e tudo o que foi
 *   recebido (o histórico só cresce);
 * - `ocorrencias`: o que uma pessoa precisa resolver. Nada é estornado nem cancelado
 *   automaticamente; o estorno integral é inicialmente manual (P1) e só é registrado aqui
 *   quando o provedor o notifica.
 *
 * Regras para o servidor:
 * - a notificação só vale depois de o servidor consultar o pagamento no provedor
 *   (`verificadoNoServidor`); o corpo do webhook e a página de retorno não bastam;
 * - uma falha técnica da revalidação não perde o pagamento verificado (A03): a intenção passa a
 *   'pago_a_processar' e `reprocessarPagamento` (ou o reenvio do mesmo aviso) a retoma. A
 *   durabilidade real desse registro e do reprocessamento (outbox, jobs) é de F4/F5a; aqui é só o contrato;
 * - o registro financeiro verificado deve ser durável e recuperável independentemente da
 *   transação que tenta criar a reserva (A01–A06, N2);
 * - a verificação de validade comercial e disponibilidade (`revalidar`) roda sob o lock da
 *   data, na mesma transação que grava a reserva. Aqui ela é uma função injetada; proteção
 *   transacional real pertence a F4/F5a.
 */
import { normalizarTelefoneE164 } from './telefonePublico.js';
import { ehData, ehHorario, ehObjeto } from './configuracaoPublica.js';
import { planejarReservaPublica, posicoesConsecutivas, linhasPublicas, ehInstante } from './disponibilidadePublica.js';

export const ESTADOS_INTENCAO = Object.freeze(['aberta', 'confirmada', 'pago_sem_reserva', 'pago_a_processar']);
export const ESTADOS_PAGAMENTO = Object.freeze(['pendente', 'aprovado', 'recusado', 'estornado']);
export const METODOS_PAGAMENTO = Object.freeze(['cartao_credito', 'pix']);

/** Avisos que a página deve exibir, e o servidor exigir, antes de qualquer pagamento (P5, P8). */
export const AVISOS_ANTES_DO_PAGAMENTO = Object.freeze([
    'Pagamento pendente não reserva mesa: a disponibilidade não é separada enquanto você paga.',
    'A reserva só existe depois que o pagamento for verificado e o servidor confirmar a reserva.',
    'Outro atendimento pode ocupar este horário antes da confirmação; nesse caso o valor pago é estornado integralmente.'
]);

/** Mensagem imediata quando há pagamento aprovado, mas não há reserva (P1, P10). */
export const ORIENTACAO_ATENDIMENTO = 'Seu pagamento foi aprovado, mas o horário não está mais disponível e a reserva não foi efetuada. '
    + 'O valor será estornado integralmente. Fale agora com o atendimento do restaurante para escolher outro horário ou acompanhar o estorno.';

/** Desempate quando dois avisos do mesmo pagamento trazem o mesmo instante. */
const PRECEDENCIA = { pendente: 0, recusado: 1, aprovado: 2, estornado: 3 };

const texto = v => (typeof v === 'string' ? v.trim() : '');
const ehIdentificador = v => typeof v === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(v);
const ehRelogio = v => v instanceof Date && !Number.isNaN(v.getTime());

/** Valida e reduz os dados do cliente ao mínimo aprovado; qualquer outro campo é descartado. */
export function normalizarDadosCliente(entrada) {
    const dados = {
        nomeCompleto: texto(entrada?.nomeCompleto).replace(/\s+/g, ' '),
        whatsapp: normalizarTelefoneE164(entrada?.whatsapp),
        email: texto(entrada?.email).toLowerCase(),
        observacoes: texto(entrada?.observacoes)
    };
    const erros = [];
    if (!/^\S+( \S+)+$/.test(dados.nomeCompleto) || dados.nomeCompleto.length > 120) erros.push('nomeCompleto');
    if (!dados.whatsapp) erros.push('whatsapp');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email) || dados.email.length > 254) erros.push('email');
    if (dados.observacoes.length > 500) erros.push('observacoes');
    return { valido: erros.length === 0, erros, dados: erros.length ? null : dados };
}

/**
 * Pré-verificação obrigatória antes do pagamento (P8). Informativa: não garante lugar e não
 * retém disponibilidade. Nunca devolve linhas.
 * @param {Object} entrada - a mesma de consultarDisponibilidadePublica()
 * @returns {{situacao: string, disponivel: boolean, garantida: false}}
 */
export function preVerificarReserva(entrada, horario) {
    const { situacao } = planejarReservaPublica(entrada, horario);
    return { situacao, disponivel: situacao === 'ok', garantida: false };
}

/**
 * Cria a intenção de pagamento, sem dados pessoais, sem linhas e sem prazo. Não recebe
 * posições: refaz a verificação completa (configuração, limites, data, antecedência e
 * linhas) só para recusar pedidos que já não podem ser atendidos.
 *
 * @param {Object} pedido
 * @param {string} pedido.id
 * @param {string} pedido.chaveIdempotencia
 * @param {string} pedido.horario
 * @param {Object} pedido.entrada - a mesma de consultarDisponibilidadePublica()
 * @throws {Error} com `situacao` quando o pedido não pode ser atendido
 */
export function criarIntencaoPagamento({ id, chaveIdempotencia, horario, entrada } = {}) {
    const recusar = situacao => { throw Object.assign(new Error('Intenção de pagamento inválida'), { situacao }); };
    if (!ehIdentificador(id) || !ehIdentificador(chaveIdempotencia) || chaveIdempotencia.length < 16) {
        recusar('identificacao_invalida');
    }
    const plano = planejarReservaPublica(entrada, horario);
    if (plano.situacao !== 'ok') recusar(plano.situacao);
    const { config, data, adultos, criancas, agora } = entrada;
    return {
        id, chaveIdempotencia, data, horario, adultos, criancas,
        valorCentavos: config.sinalCentavos,
        moeda: 'BRL',
        criadaEm: agora.toISOString(),
        estado: 'aberta',
        reserva: null,
        pagamentoPrincipal: null,
        pagamentoSemReserva: null,
        pagamentoPendente: null,
        estorno: null,
        pagamentos: {},
        historico: [],
        ocorrencias: []
    };
}

const pagamentoIntegro = p => ehObjeto(p) && ESTADOS_PAGAMENTO.includes(p.estado)
    && Number.isInteger(p.valorCentavos) && ehInstante(p.atualizadoEm);

/** Confere uma intenção lida de armazenamento antes de agir sobre ela. */
export function intencaoIntegra(r) {
    if (!(ehObjeto(r) && ehIdentificador(r.id) && ehIdentificador(r.chaveIdempotencia)
        && ehData(r.data) && ehHorario(r.horario)
        && Number.isInteger(r.adultos) && r.adultos >= 1 && Number.isInteger(r.criancas) && r.criancas >= 0
        && Number.isInteger(r.valorCentavos) && r.valorCentavos > 0 && r.moeda === 'BRL'
        && ehInstante(r.criadaEm) && ESTADOS_INTENCAO.includes(r.estado)
        && ehObjeto(r.pagamentos) && Array.isArray(r.historico) && Array.isArray(r.ocorrencias)
        && Object.values(r.pagamentos).every(pagamentoIntegro)
        && r.historico.every(ehObjeto) && r.ocorrencias.every(ehObjeto))) return false;
    // Intenção nunca guarda linhas nem prazo: só a reserva efetuada tem posições.
    if (Object.keys(r).some(c => !CAMPOS.includes(c))) return false;
    const existe = id => typeof id === 'string' && Object.hasOwn(r.pagamentos, id);
    if (r.estado === 'confirmada') {
        return (r.pagamentoPendente ?? null) === null && existe(r.pagamentoPrincipal) && r.pagamentoSemReserva === null && r.estorno === null
            && ehObjeto(r.reserva) && ehInstante(r.reserva.confirmadaEm)
            && posicoesConsecutivas(r.reserva.posicoes) && r.reserva.posicoes.length === linhasPublicas(r.adultos);
    }
    if (r.reserva !== null || r.pagamentoPrincipal !== null) return false;
    const pendente = r.pagamentoPendente ?? null;
    if (r.estado === 'pago_a_processar') {
        return existe(pendente) && r.pagamentoSemReserva === null && r.estorno === null;
    }
    if (pendente !== null) return false;
    if (r.estado === 'aberta') return r.pagamentoSemReserva === null && r.estorno === null;
    return existe(r.pagamentoSemReserva) && ehObjeto(r.estorno) && r.estorno.idExterno === r.pagamentoSemReserva
        && ['manual_pendente', 'registrado'].includes(r.estorno.estado) && r.estorno.integral === true
        && Number.isInteger(r.estorno.valorCentavos);
}
const CAMPOS = ['id', 'chaveIdempotencia', 'data', 'horario', 'adultos', 'criancas', 'valorCentavos', 'moeda', 'criadaEm',
    'estado', 'reserva', 'pagamentoPrincipal', 'pagamentoSemReserva', 'pagamentoPendente', 'estorno', 'pagamentos', 'historico', 'ocorrencias'];

const avisoValido = (aviso, intencao) => ehObjeto(aviso) && aviso.verificadoNoServidor === true
    && aviso.referencia === intencao.id
    && typeof aviso.idExterno === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(aviso.idExterno)
    && ESTADOS_PAGAMENTO.includes(aviso.estado)
    && Number.isInteger(aviso.valorCentavos) && aviso.valorCentavos >= 0
    && typeof aviso.moeda === 'string' && /^[A-Z]{3}$/.test(aviso.moeda)
    && ehInstante(aviso.atualizadoEm);

const mesmaVersao = (a, b) => ['idExterno', 'estado', 'valorCentavos', 'moeda'].every(c => a[c] === b[c])
    && Date.parse(a.atualizadoEm) === Date.parse(b.atualizadoEm);

/** Motivo de ocorrência para um pagamento que passou a aprovado, ou null para revalidar. */
function impedimento(intencao, aviso, anterior) {
    if (anterior?.estado === 'estornado') return 'reaprovado_apos_estorno';
    const { pagamentoPrincipal: principal, pagamentoSemReserva: semReserva } = intencao;
    if (principal === aviso.idExterno) return 'pagamento_principal_alterado';
    if (semReserva === aviso.idExterno) return 'pagamento_sem_reserva_alterado';
    if (intencao.pagamentoPendente && intencao.pagamentoPendente !== aviso.idExterno) return 'pagamento_duplicado';
    if (principal !== null) {
        return intencao.pagamentos[principal].estado === 'estornado' ? 'pagamento_apos_estorno' : 'pagamento_duplicado';
    }
    if (semReserva !== null) return 'pagamento_duplicado';
    if (aviso.valorCentavos !== intencao.valorCentavos || aviso.moeda !== intencao.moeda) return 'valor_divergente';
    return null;
}

const SITUACOES_COMERCIAIS = ['desativado', 'dados_invalidos', 'atendimento_manual', 'fora_do_periodo', 'fora_da_configuracao'];

/**
 * Resultado de `revalidar` já conferido: 'ok' com posições coerentes, 'indisponivel' com motivo
 * comprovado ('capacidade' ou 'antecedencia') ou outra situação comercial. Qualquer outra coisa
 * (ausente, 'falha_tecnica', situação desconhecida, posições incoerentes) é incerteza: devolve null.
 */
function planoConfiavel(plano, intencao) {
    if (!ehObjeto(plano) || typeof plano.situacao !== 'string') return null;
    if (plano.situacao === 'ok') {
        return posicoesConsecutivas(plano.posicoes) && plano.posicoes.length === linhasPublicas(intencao.adultos) ? plano : null;
    }
    if (plano.situacao === 'indisponivel') return ['capacidade', 'antecedencia'].includes(plano.motivo) ? plano : null;
    return SITUACOES_COMERCIAIS.includes(plano.situacao) ? plano : null;
}

const motivoSemReserva = plano => (plano.situacao !== 'indisponivel' ? 'validade_comercial'
    : plano.motivo === 'antecedencia' ? 'antecedencia_insuficiente' : 'sem_disponibilidade');
/** Motivos que originam o estorno do pagamento sem reserva. */
const MOTIVOS_SEM_RESERVA = ['sem_disponibilidade', 'antecedencia_insuficiente', 'validade_comercial'];

const aberta = c => c.encerradaEm === null;
/** Abre uma ocorrência, a menos que o mesmo pagamento já tenha a mesma ainda aberta; as encerradas ficam no histórico. */
const abrirOcorrencia = (ocorrencias, idExterno, motivo, quando) => (ocorrencias.some(c => aberta(c) && c.idExterno === idExterno && c.motivo === motivo)
    ? ocorrencias : [...ocorrencias, { idExterno, motivo, abertaEm: quando, encerradaEm: null }]);
const fecharOcorrencias = (ocorrencias, idExterno, motivos, quando) => ocorrencias.map(c => (aberta(c) && c.idExterno === idExterno
    && motivos.includes(c.motivo) ? { ...c, encerradaEm: quando } : c));

/**
 * Encerra (sem apagar) a ocorrência aberta de um pagamento e motivo, depois de uma pessoa resolvê-la.
 * Devolve a mesma intenção se não houver ocorrência aberta correspondente ou se o relógio for inválido.
 */
export function encerrarOcorrencia(intencao, idExterno, motivo, agora) {
    if (!intencaoIntegra(intencao) || !ehRelogio(agora)) return intencao;
    if (!intencao.ocorrencias.some(c => aberta(c) && c.idExterno === idExterno && c.motivo === motivo)) return intencao;
    return { ...intencao, ocorrencias: fecharOcorrencias(intencao.ocorrencias, idExterno, [motivo], agora.toISOString()) };
}

/**
 * Decide a reserva de um pagamento aprovado e registrado em `base`. Não grava nada fora do retorno.
 * Revalidação ausente, lançando erro, incoerente ou com falha técnica não decide nada: o pagamento
 * continua registrado e a intenção fica 'pago_a_processar' com a ocorrência 'revalidacao_pendente'.
 */
function decidirReserva(base, idExterno, agora, revalidar) {
    const quando = agora.toISOString();
    let plano;
    try { plano = typeof revalidar === 'function' ? planoConfiavel(revalidar(), base) : null; } catch { plano = null; }
    if (plano === null) {
        return {
            intencao: {
                ...base, estado: 'pago_a_processar', pagamentoPendente: idExterno,
                ocorrencias: abrirOcorrencia(base.ocorrencias, idExterno, 'revalidacao_pendente', quando)
            },
            acao: 'processamento_pendente'
        };
    }
    const resolvida = { pagamentoPendente: null, ocorrencias: fecharOcorrencias(base.ocorrencias, idExterno, ['revalidacao_pendente'], quando) };
    if (plano.situacao === 'ok') {
        return {
            intencao: {
                ...base, ...resolvida, estado: 'confirmada', pagamentoPrincipal: idExterno,
                reserva: { posicoes: [...plano.posicoes], confirmadaEm: quando }
            },
            acao: 'confirmar'
        };
    }
    return {
        intencao: {
            ...base, ...resolvida, estado: 'pago_sem_reserva', pagamentoSemReserva: idExterno,
            estorno: { idExterno, estado: 'manual_pendente', valorCentavos: base.pagamentos[idExterno].valorCentavos, integral: true },
            ocorrencias: abrirOcorrencia(resolvida.ocorrencias, idExterno, motivoSemReserva(plano), quando)
        },
        acao: 'sem_disponibilidade'
    };
}

/**
 * Reprocessamento controlado de um pagamento aprovado e registrado cuja revalidação falhou
 * tecnicamente. Só atua em 'pago_a_processar' com o pagamento ainda aprovado; nos demais casos devolve
 * `rejeitada` sem alterar nada. Se a revalidação comprovar disponibilidade, cria uma única reserva;
 * se comprovar indisponibilidade comercial, abre a ocorrência e o estorno manual; se continuar
 * falhando, mantém a pendência.
 * @returns {{intencao: Object, acao: 'confirmar'|'sem_disponibilidade'|'processamento_pendente'|'rejeitada'}}
 */
export function reprocessarPagamento(intencao, agora, revalidar) {
    if (!intencaoIntegra(intencao) || !ehRelogio(agora) || intencao.estado !== 'pago_a_processar') return { intencao, acao: 'rejeitada' };
    if (!pagamentoReprocessavel(intencao)) return { intencao, acao: 'rejeitada' };
    return decidirReserva(intencao, intencao.pagamentoPendente, agora, revalidar);
}

/**
 * O pagamento registrado agora (não o do aviso que chegou) precisa pertencer à intenção, continuar
 * aprovado e ter valor e moeda iguais aos da intenção. Se mudou depois do registro, a divergência já
 * foi enviada à conciliação e a reserva não é decidida por cima dele.
 */
function pagamentoReprocessavel(intencao) {
    const id = intencao.pagamentoPendente;
    if (typeof id !== 'string' || !Object.hasOwn(intencao.pagamentos, id)) return false;
    const p = intencao.pagamentos[id];
    return p.estado === 'aprovado' && p.valorCentavos === intencao.valorCentavos && p.moeda === intencao.moeda;
}

/**
 * Efeito de uma notificação verificada. `aviso.atualizadoEm` é a data da última alteração
 * informada pelo provedor e ordena os avisos de um mesmo pagamento. `agora` é o momento do
 * processamento. `revalidar()` devolve o resultado de `revalidarReservaPublica` calculado com
 * as fontes do momento (sob lock, no servidor real); só é chamada para um pagamento aprovado
 * novo. Se faltar, lançar erro, devolver algo incoerente ou falha técnica, o pagamento aprovado
 * continua registrado e a intenção fica 'pago_a_processar' (`processamento_pendente`), sem decidir a
 * reserva nem estornar; o reenvio do mesmo aviso ou `reprocessarPagamento` a retoma.
 *
 * Só são lembrados avisos aceitos; um aviso recusado pode ser reenviado corrigido.
 * Uma reserva efetuada nunca deixa de existir por aqui, e um pagamento já tratado nunca gera
 * uma segunda reserva.
 *
 * @returns {{intencao: Object, acao: 'confirmar'|'sem_disponibilidade'|'processamento_pendente'|'aguardar'|'conciliar'|'registrar'|'duplicada'|'desatualizada'|'rejeitada'}}
 */
export function processarPagamento(intencao, aviso, agora, revalidar) {
    if (!intencaoIntegra(intencao) || !avisoValido(aviso, intencao) || !ehRelogio(agora)) {
        return { intencao, acao: 'rejeitada' };
    }
    const retomada = intencao.estado === 'pago_a_processar' && intencao.pagamentoPendente === aviso.idExterno && aviso.estado === 'aprovado';
    // A deduplicação não impede a recuperação de um pagamento já registrado e ainda não processado.
    if (intencao.historico.some(h => mesmaVersao(h, aviso))) return retomada && pagamentoReprocessavel(intencao) ? reprocessarPagamento(intencao, agora, revalidar) : { intencao, acao: 'duplicada' };

    const { idExterno, estado, valorCentavos, moeda, atualizadoEm } = aviso;
    const anterior = Object.hasOwn(intencao.pagamentos, idExterno) ? intencao.pagamentos[idExterno] : null;
    const diferenca = anterior ? Date.parse(atualizadoEm) - Date.parse(anterior.atualizadoEm) : 1;
    const atrasado = diferenca < 0 || (diferenca === 0 && PRECEDENCIA[estado] < PRECEDENCIA[anterior.estado]);
    const registro = { idExterno, estado, valorCentavos, moeda, atualizadoEm, recebidoEm: agora.toISOString() };
    const comHistorico = { ...intencao, historico: [...intencao.historico, registro] };
    if (atrasado) return { intencao: comHistorico, acao: 'desatualizada' };

    const nova = {
        ...comHistorico,
        pagamentos: { ...intencao.pagamentos, [idExterno]: { estado, valorCentavos, moeda, atualizadoEm } }
    };
    const abrir = (base, motivo) => ({ ...base, ocorrencias: abrirOcorrencia(base.ocorrencias, idExterno, motivo, agora.toISOString()) });
    const conciliar = motivo => ({ intencao: abrir(nova, motivo), acao: 'conciliar' });
    const mesmoConteudo = anterior && anterior.estado === estado
        && anterior.valorCentavos === valorCentavos && anterior.moeda === moeda;
    if (mesmoConteudo) {
        return retomada && nova.pagamentos[idExterno].estado === 'aprovado' ? reprocessarPagamento(nova, agora, revalidar) : { intencao: nova, acao: 'registrar' };
    }

    if (estado === 'estornado') {
        // Estorno integral do pagamento sem reserva é o desfecho esperado (P1): fecha, não abre.
        if (intencao.pagamentoSemReserva === idExterno && anterior?.estado === 'aprovado'
            && valorCentavos === intencao.estorno.valorCentavos && moeda === intencao.moeda) {
            const fim = agora.toISOString();
            return {
                intencao: {
                    ...nova, estorno: { ...intencao.estorno, estado: 'registrado', concluidoEm: fim },
                    // Só a ocorrência que originou o estorno é encerrada; as demais continuam para conciliação.
                    ocorrencias: fecharOcorrencias(nova.ocorrencias, idExterno, MOTIVOS_SEM_RESERVA, fim)
                },
                acao: 'registrar'
            };
        }
        return conciliar('estorno_ou_contestacao');
    }
    if (estado === 'aprovado') {
        const motivo = impedimento(intencao, aviso, anterior);
        if (motivo !== null) return conciliar(motivo);
        return decidirReserva(nova, idExterno, agora, revalidar);
    }
    // pendente ou recusado
    if (anterior?.estado === 'aprovado' || anterior?.estado === 'estornado') return conciliar('pagamento_revertido');
    return { intencao: nova, acao: 'aguardar' };
}
