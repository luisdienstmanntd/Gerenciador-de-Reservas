/**
 * Contratos da reserva pública temporária e do pagamento (Mercado Pago Sandbox, futuro).
 * Funções puras: nada aqui chama o provedor, grava no banco ou move dinheiro.
 *
 * Três informações separadas em cada reserva:
 * - `estado`: situação da reserva (aguardando_pagamento, confirmada, expirada, cancelada);
 * - `pagamentos` e `historico`: situação financeira por pagamento do provedor e tudo o
 *   que foi recebido (o histórico só cresce);
 * - `conciliacao`: ocorrências que uma pessoa precisa resolver. Nada é estornado nem
 *   cancelado automaticamente.
 *
 * Regras para o servidor:
 * - a notificação só vale depois de o servidor consultar o pagamento no provedor
 *   (`verificadoNoServidor`); o corpo do webhook e a página de retorno não bastam;
 * - gravar reserva, histórico, conciliação e a reserva definitiva na mesma transação.
 */
import { normalizarTelefoneE164 } from './telefonePublico.js';
import { ehData, ehHorario, ehObjeto } from './configuracaoPublica.js';
import { planejarReservaPublica, posicoesConsecutivas, linhasPublicas, ehInstante } from './disponibilidadePublica.js';

export const ESTADOS_RESERVA = Object.freeze(['aguardando_pagamento', 'confirmada', 'expirada', 'cancelada']);
export const ESTADOS_PAGAMENTO = Object.freeze(['pendente', 'aprovado', 'recusado', 'estornado']);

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
 * Cria a reserva temporária, sem dados pessoais. Não recebe posições: refaz aqui a
 * verificação completa (configuração, limites, data, antecedência e linhas).
 *
 * @param {Object} pedido
 * @param {string} pedido.id
 * @param {string} pedido.chaveIdempotencia
 * @param {string} pedido.horario
 * @param {Object} pedido.entrada - a mesma de consultarDisponibilidadePublica()
 * @throws {Error} com `situacao` quando o pedido não pode ser atendido
 */
export function criarReservaTemporaria({ id, chaveIdempotencia, horario, entrada } = {}) {
    const recusar = situacao => { throw Object.assign(new Error('Reserva temporária inválida'), { situacao }); };
    if (!ehIdentificador(id) || !ehIdentificador(chaveIdempotencia) || chaveIdempotencia.length < 16) {
        recusar('identificacao_invalida');
    }
    const plano = planejarReservaPublica(entrada, horario);
    if (plano.situacao !== 'ok') recusar(plano.situacao);
    const { config, data, adultos, criancas, agora } = entrada;
    return {
        id, chaveIdempotencia, data, horario, adultos, criancas, posicoes: plano.posicoes,
        valorCentavos: config.sinalCentavos,
        moeda: 'BRL',
        criadaEm: agora.toISOString(),
        expiraEm: new Date(agora.getTime() + config.prazoPagamentoMinutos * 60000).toISOString(),
        estado: 'aguardando_pagamento',
        pagamentoPrincipal: null,
        pagamentos: {},
        historico: [],
        conciliacao: []
    };
}

/** Confere uma reserva temporária lida de armazenamento antes de agir sobre ela. */
export function reservaTemporariaIntegra(r) {
    return ehObjeto(r) && ehIdentificador(r.id) && ehIdentificador(r.chaveIdempotencia)
        && ehData(r.data) && ehHorario(r.horario)
        && Number.isInteger(r.adultos) && r.adultos >= 1 && Number.isInteger(r.criancas) && r.criancas >= 0
        && posicoesConsecutivas(r.posicoes) && r.posicoes.length === linhasPublicas(r.adultos)
        && Number.isInteger(r.valorCentavos) && r.valorCentavos > 0 && r.moeda === 'BRL'
        && ehInstante(r.criadaEm) && ehInstante(r.expiraEm) && Date.parse(r.expiraEm) > Date.parse(r.criadaEm)
        && ESTADOS_RESERVA.includes(r.estado)
        && ehObjeto(r.pagamentos) && Array.isArray(r.historico) && Array.isArray(r.conciliacao)
        && Object.values(r.pagamentos).every(p => ehObjeto(p) && ESTADOS_PAGAMENTO.includes(p.estado)
            && Number.isInteger(p.valorCentavos) && ehInstante(p.atualizadoEm))
        && r.historico.every(ehObjeto) && r.conciliacao.every(ehObjeto)
        // O pagamento principal existe exatamente quando a reserva está confirmada.
        && (r.pagamentoPrincipal === null
            ? r.estado !== 'confirmada'
            : r.estado === 'confirmada' && Object.hasOwn(r.pagamentos, r.pagamentoPrincipal));
}

const venceu = (reserva, agora) => agora.getTime() >= Date.parse(reserva.expiraEm);

export function expirarSeVencida(reserva, agora) {
    return reserva.estado === 'aguardando_pagamento' && venceu(reserva, agora)
        ? { ...reserva, estado: 'expirada' }
        : reserva;
}

/** Desistência antes do pagamento. Confirmada não muda: a política de cancelamento está pendente. */
export function cancelarAntesDoPagamento(reserva) {
    return reserva.estado === 'aguardando_pagamento' ? { ...reserva, estado: 'cancelada' } : reserva;
}

const avisoValido = (aviso, reserva) => ehObjeto(aviso) && aviso.verificadoNoServidor === true
    && aviso.referencia === reserva.id
    && typeof aviso.idExterno === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(aviso.idExterno)
    && ESTADOS_PAGAMENTO.includes(aviso.estado)
    && Number.isInteger(aviso.valorCentavos) && aviso.valorCentavos >= 0
    && typeof aviso.moeda === 'string' && /^[A-Z]{3}$/.test(aviso.moeda)
    && ehInstante(aviso.atualizadoEm);

const mesmaVersao = (a, b) => ['idExterno', 'estado', 'valorCentavos', 'moeda'].every(c => a[c] === b[c])
    && Date.parse(a.atualizadoEm) === Date.parse(b.atualizadoEm);

/** Motivo de conciliação para um pagamento que passou a aprovado, ou null para confirmar. */
function impedimento(reserva, aviso, anterior, agora) {
    if (anterior?.estado === 'estornado') return 'reaprovado_apos_estorno';
    const principal = reserva.pagamentoPrincipal;
    if (principal === aviso.idExterno) return 'pagamento_principal_alterado';
    if (principal !== null) {
        return reserva.pagamentos[principal].estado === 'estornado' ? 'pagamento_apos_estorno' : 'pagamento_duplicado';
    }
    if (aviso.valorCentavos !== reserva.valorCentavos || aviso.moeda !== reserva.moeda) return 'valor_divergente';
    if (reserva.estado === 'cancelada') return 'pago_reserva_cancelada';
    if (reserva.estado !== 'aguardando_pagamento' || venceu(reserva, agora)) return 'pago_apos_expiracao';
    return null;
}

/**
 * Efeito de uma notificação verificada. `aviso.atualizadoEm` é a data da última alteração
 * informada pelo provedor e ordena os avisos de um mesmo pagamento. `agora` é o momento
 * do processamento: depois do prazo a vaga pode ter ido para outra pessoa.
 *
 * Só são lembrados avisos aceitos; um aviso recusado pode ser reenviado corrigido.
 * Uma reserva confirmada nunca deixa de estar confirmada por aqui.
 *
 * @returns {{reserva: Object, acao: 'confirmar'|'aguardar'|'conciliar'|'registrar'|'duplicada'|'desatualizada'|'rejeitada'}}
 *   'confirmar' ainda exige gravar em transação que revalide as linhas; se não houver
 *   linha, o servidor não grava a confirmação e abre conciliação.
 */
export function processarPagamento(reserva, aviso, agora) {
    if (!reservaTemporariaIntegra(reserva) || !avisoValido(aviso, reserva) || !ehRelogio(agora)) {
        return { reserva, acao: 'rejeitada' };
    }
    if (reserva.historico.some(h => mesmaVersao(h, aviso))) return { reserva, acao: 'duplicada' };

    const { idExterno, estado, valorCentavos, moeda, atualizadoEm } = aviso;
    const anterior = Object.hasOwn(reserva.pagamentos, idExterno) ? reserva.pagamentos[idExterno] : null;
    const diferenca = anterior ? Date.parse(atualizadoEm) - Date.parse(anterior.atualizadoEm) : 1;
    const atrasado = diferenca < 0 || (diferenca === 0 && PRECEDENCIA[estado] < PRECEDENCIA[anterior.estado]);
    const registro = { idExterno, estado, valorCentavos, moeda, atualizadoEm, recebidoEm: agora.toISOString() };
    const comHistorico = { ...reserva, historico: [...reserva.historico, registro] };
    if (atrasado) return { reserva: comHistorico, acao: 'desatualizada' };

    const nova = {
        ...comHistorico,
        pagamentos: { ...reserva.pagamentos, [idExterno]: { estado, valorCentavos, moeda, atualizadoEm } }
    };
    const conciliar = motivo => {
        const aberta = reserva.conciliacao.some(c => c.idExterno === idExterno && c.motivo === motivo);
        const conciliacao = aberta ? reserva.conciliacao : [...reserva.conciliacao, { idExterno, motivo }];
        return { reserva: expirarSeVencida({ ...nova, conciliacao }, agora), acao: 'conciliar' };
    };
    const mesmoConteudo = anterior && anterior.estado === estado
        && anterior.valorCentavos === valorCentavos && anterior.moeda === moeda;
    if (mesmoConteudo) return { reserva: expirarSeVencida(nova, agora), acao: 'registrar' };

    if (estado === 'estornado') return conciliar('estorno_ou_contestacao');
    if (estado === 'aprovado') {
        const motivo = impedimento(reserva, aviso, anterior, agora);
        if (motivo === null) {
            return { reserva: { ...nova, estado: 'confirmada', pagamentoPrincipal: idExterno }, acao: 'confirmar' };
        }
        return conciliar(motivo);
    }
    // pendente ou recusado
    if (anterior?.estado === 'aprovado' || anterior?.estado === 'estornado') return conciliar('pagamento_revertido');
    const resultado = expirarSeVencida(nova, agora);
    return { reserva: resultado, acao: resultado.estado === 'aguardando_pagamento' ? 'aguardar' : 'registrar' };
}
