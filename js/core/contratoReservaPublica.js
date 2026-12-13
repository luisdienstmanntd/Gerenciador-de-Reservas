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
 * - `estado`: 'aberta' (sem pagamento aprovado e válido), 'confirmada' (reserva efetuada) ou
 *   'pago_sem_reserva' (pagamento aprovado sem validade comercial ou sem disponibilidade);
 * - `pagamentos` e `historico`: situação financeira por pagamento do provedor e tudo o que foi
 *   recebido (o histórico só cresce);
 * - `ocorrencias`: o que uma pessoa precisa resolver. Nada é estornado nem cancelado
 *   automaticamente; o estorno integral é inicialmente manual (P1) e só é registrado aqui
 *   quando o provedor o notifica.
 *
 * Regras para o servidor:
 * - a notificação só vale depois de o servidor consultar o pagamento no provedor
 *   (`verificadoNoServidor`); o corpo do webhook e a página de retorno não bastam;
 * - o registro financeiro verificado deve ser durável e recuperável independentemente da
 *   transação que tenta criar a reserva (A01–A06, N2);
 * - a verificação de validade comercial e disponibilidade (`revalidar`) roda sob o lock da
 *   data, na mesma transação que grava a reserva. Aqui ela é uma função injetada; proteção
 *   transacional real pertence a F4/F5a.
 */
import { normalizarTelefoneE164 } from './telefonePublico.js';
import { ehData, ehHorario, ehObjeto } from './configuracaoPublica.js';
import { planejarReservaPublica, posicoesConsecutivas, linhasPublicas, ehInstante } from './disponibilidadePublica.js';

export const ESTADOS_INTENCAO = Object.freeze(['aberta', 'confirmada', 'pago_sem_reserva']);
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
        return existe(r.pagamentoPrincipal) && r.pagamentoSemReserva === null && r.estorno === null
            && ehObjeto(r.reserva) && ehInstante(r.reserva.confirmadaEm)
            && posicoesConsecutivas(r.reserva.posicoes) && r.reserva.posicoes.length === linhasPublicas(r.adultos);
    }
    if (r.reserva !== null || r.pagamentoPrincipal !== null) return false;
    if (r.estado === 'aberta') return r.pagamentoSemReserva === null && r.estorno === null;
    return existe(r.pagamentoSemReserva) && ehObjeto(r.estorno) && r.estorno.idExterno === r.pagamentoSemReserva
        && ['manual_pendente', 'registrado'].includes(r.estorno.estado) && r.estorno.integral === true
        && Number.isInteger(r.estorno.valorCentavos);
}
const CAMPOS = ['id', 'chaveIdempotencia', 'data', 'horario', 'adultos', 'criancas', 'valorCentavos', 'moeda', 'criadaEm',
    'estado', 'reserva', 'pagamentoPrincipal', 'pagamentoSemReserva', 'estorno', 'pagamentos', 'historico', 'ocorrencias'];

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
    if (principal !== null) {
        return intencao.pagamentos[principal].estado === 'estornado' ? 'pagamento_apos_estorno' : 'pagamento_duplicado';
    }
    if (semReserva !== null) return 'pagamento_duplicado';
    if (aviso.valorCentavos !== intencao.valorCentavos || aviso.moeda !== intencao.moeda) return 'valor_divergente';
    return null;
}

/** Plano devolvido por `revalidar`, ou null se a resposta não for confiável (falha fechada). */
function planoConfiavel(plano, intencao) {
    if (!ehObjeto(plano) || typeof plano.situacao !== 'string') return null;
    if (plano.situacao !== 'ok') return plano;
    return posicoesConsecutivas(plano.posicoes) && plano.posicoes.length === linhasPublicas(intencao.adultos) ? plano : null;
}

const motivoSemReserva = plano => (plano.situacao !== 'indisponivel' ? 'validade_comercial'
    : plano.motivo === 'antecedencia' ? 'antecedencia_insuficiente' : 'sem_disponibilidade');

/**
 * Efeito de uma notificação verificada. `aviso.atualizadoEm` é a data da última alteração
 * informada pelo provedor e ordena os avisos de um mesmo pagamento. `agora` é o momento do
 * processamento. `revalidar()` devolve o resultado de `revalidarReservaPublica` calculado com
 * as fontes do momento (sob lock, no servidor real); só é chamada para um pagamento aprovado
 * novo. Se faltar, lançar erro ou devolver algo incoerente, nada é gravado (`rejeitada`) e a
 * notificação pode ser reenviada.
 *
 * Só são lembrados avisos aceitos; um aviso recusado pode ser reenviado corrigido.
 * Uma reserva efetuada nunca deixa de existir por aqui, e um pagamento já tratado nunca gera
 * uma segunda reserva.
 *
 * @returns {{intencao: Object, acao: 'confirmar'|'sem_disponibilidade'|'aguardar'|'conciliar'|'registrar'|'duplicada'|'desatualizada'|'rejeitada'}}
 */
export function processarPagamento(intencao, aviso, agora, revalidar) {
    if (!intencaoIntegra(intencao) || !avisoValido(aviso, intencao) || !ehRelogio(agora)) {
        return { intencao, acao: 'rejeitada' };
    }
    if (intencao.historico.some(h => mesmaVersao(h, aviso))) return { intencao, acao: 'duplicada' };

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
    const abrir = (base, motivo) => {
        const aberta = base.ocorrencias.some(c => c.idExterno === idExterno && c.motivo === motivo);
        const ocorrencias = aberta ? base.ocorrencias
            : [...base.ocorrencias, { idExterno, motivo, abertaEm: agora.toISOString(), encerradaEm: null }];
        return { ...base, ocorrencias };
    };
    const conciliar = motivo => ({ intencao: abrir(nova, motivo), acao: 'conciliar' });
    const mesmoConteudo = anterior && anterior.estado === estado
        && anterior.valorCentavos === valorCentavos && anterior.moeda === moeda;
    if (mesmoConteudo) return { intencao: nova, acao: 'registrar' };

    if (estado === 'estornado') {
        // Estorno integral do pagamento sem reserva é o desfecho esperado (P1): fecha, não abre.
        if (intencao.pagamentoSemReserva === idExterno && anterior?.estado === 'aprovado'
            && valorCentavos === intencao.estorno.valorCentavos && moeda === intencao.moeda) {
            const fim = agora.toISOString();
            return {
                intencao: {
                    ...nova, estorno: { ...intencao.estorno, estado: 'registrado', concluidoEm: fim },
                    ocorrencias: nova.ocorrencias.map(c => (c.idExterno === idExterno && !c.encerradaEm ? { ...c, encerradaEm: fim } : c))
                },
                acao: 'registrar'
            };
        }
        return conciliar('estorno_ou_contestacao');
    }
    if (estado === 'aprovado') {
        const motivo = impedimento(intencao, aviso, anterior);
        if (motivo !== null) return conciliar(motivo);
        let plano;
        try { plano = typeof revalidar === 'function' ? planoConfiavel(revalidar(), intencao) : null; } catch { plano = null; }
        if (plano === null) return { intencao, acao: 'rejeitada' };
        if (plano.situacao === 'ok') {
            return {
                intencao: {
                    ...nova, estado: 'confirmada', pagamentoPrincipal: idExterno,
                    reserva: { posicoes: [...plano.posicoes], confirmadaEm: agora.toISOString() }
                },
                acao: 'confirmar'
            };
        }
        return {
            intencao: abrir({
                ...nova, estado: 'pago_sem_reserva', pagamentoSemReserva: idExterno,
                estorno: { idExterno, estado: 'manual_pendente', valorCentavos, integral: true }
            }, motivoSemReserva(plano)),
            acao: 'sem_disponibilidade'
        };
    }
    // pendente ou recusado
    if (anterior?.estado === 'aprovado' || anterior?.estado === 'estornado') return conciliar('pagamento_revertido');
    return { intencao: nova, acao: 'aguardar' };
}
