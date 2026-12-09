/**
 * Contratos da reserva pública temporária e do pagamento (Mercado Pago Sandbox, futuro).
 * Funções puras: nada aqui chama o provedor, grava no banco ou move dinheiro.
 *
 * Regras para o servidor que usar estes contratos:
 * - a notificação só vale depois de o servidor consultar o pagamento no provedor
 *   (`verificadoNoServidor`); o corpo do webhook e a página de retorno não bastam;
 * - chave de idempotência e (idExterno, estado) precisam de unicidade no banco;
 * - não há estorno nem cancelamento automático: o que foge do normal vai para conciliação.
 */
import { validarTelefone } from '../features/reservas/validators.js';
import { validarConfiguracaoPublica, ehData, ehHorario } from './configuracaoPublica.js';

export const ESTADOS_RESERVA = Object.freeze(['aguardando_pagamento', 'confirmada', 'expirada', 'cancelada']);
export const ESTADOS_PAGAMENTO = Object.freeze(['pendente', 'aprovado', 'recusado', 'estornado']);

const texto = v => (typeof v === 'string' ? v.trim() : '');

/**
 * Valida e reduz os dados do cliente ao mínimo aprovado; qualquer outro campo é descartado.
 * O telefone segue a regra do sistema interno (brasileiro, com DDD).
 */
export function normalizarDadosCliente(entrada) {
    const dados = {
        nomeCompleto: texto(entrada?.nomeCompleto).replace(/\s+/g, ' '),
        whatsapp: texto(entrada?.whatsapp),
        email: texto(entrada?.email).toLowerCase(),
        observacoes: texto(entrada?.observacoes)
    };
    const erros = [];
    if (!/^\S+( \S+)+$/.test(dados.nomeCompleto) || dados.nomeCompleto.length > 120) erros.push('nomeCompleto');
    if (!dados.whatsapp || !validarTelefone(dados.whatsapp)) erros.push('whatsapp');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dados.email) || dados.email.length > 254) erros.push('email');
    if (dados.observacoes.length > 500) erros.push('observacoes');
    return { valido: erros.length === 0, erros, dados: erros.length ? null : dados };
}

/**
 * Reserva temporária sem dados pessoais. O prazo conta a partir da criação.
 * `posicoes` vem de planejarReservaPublica().
 */
export function criarReservaTemporaria({ id, chaveIdempotencia, data, horario, adultos, criancas, posicoes, agora, config }) {
    const valido = validarConfiguracaoPublica(config).length === 0 && config.ativo
        && texto(id) && /^[A-Za-z0-9_-]{16,64}$/.test(chaveIdempotencia || '')
        && ehData(data) && ehHorario(horario) && config.horarios.includes(horario)
        && Number.isInteger(adultos) && adultos >= 1 && Number.isInteger(criancas) && criancas >= 0
        && adultos + criancas <= config.maximoPessoas
        && Array.isArray(posicoes) && posicoes.length > 0 && posicoes.every(p => Number.isInteger(p) && p >= 0)
        && agora instanceof Date && !Number.isNaN(agora.getTime());
    if (!valido) throw new Error('Reserva temporária inválida');
    return {
        id, chaveIdempotencia, data, horario, adultos, criancas, posicoes: [...posicoes],
        valorCentavos: config.sinalCentavos,
        moeda: 'BRL',
        criadaEm: agora.toISOString(),
        expiraEm: new Date(agora.getTime() + config.prazoPagamentoMinutos * 60000).toISOString(),
        estado: 'aguardando_pagamento',
        pagamento: { estado: 'pendente', idExterno: null },
        eventosProcessados: [],
        conciliacao: []
    };
}

const venceu = (reserva, agora) => agora.getTime() >= Date.parse(reserva.expiraEm);

export function expirarSeVencida(reserva, agora) {
    return reserva.estado === 'aguardando_pagamento' && venceu(reserva, agora)
        ? { ...reserva, estado: 'expirada' }
        : reserva;
}

/**
 * Decide o efeito de uma notificação já verificada. `agora` é o momento do processamento:
 * depois do prazo a vaga pode ter sido oferecida a outra pessoa, então nunca confirma.
 *
 * @param {Object} reserva - criada por criarReservaTemporaria()
 * @param {{verificadoNoServidor: boolean, referencia: string, idExterno: string, estado: string,
 *          valorCentavos: number, moeda: string}} aviso
 * @param {Date} agora
 * @returns {{reserva: Object, acao: 'confirmar'|'aguardar'|'conciliar'|'duplicada'|'ignorada'}}
 *   'confirmar' ainda exige gravar a reserva em transação no banco.
 */
export function processarPagamento(reserva, aviso, agora) {
    if (aviso?.verificadoNoServidor !== true || aviso.referencia !== reserva.id
        || !texto(aviso.idExterno) || !ESTADOS_PAGAMENTO.includes(aviso.estado)) {
        return { reserva, acao: 'ignorada' };
    }
    const chave = `${aviso.idExterno}:${aviso.estado}`;
    if (reserva.eventosProcessados.includes(chave)) return { reserva, acao: 'duplicada' };

    const nova = { ...reserva, eventosProcessados: [...reserva.eventosProcessados, chave] };
    const conciliar = (motivo, mudancas = {}) => ({
        reserva: { ...nova, ...mudancas, conciliacao: [...reserva.conciliacao, { idExterno: aviso.idExterno, motivo }] },
        acao: 'conciliar'
    });
    const jaPago = reserva.pagamento.estado === 'aprovado';
    const pagamento = { estado: aviso.estado, idExterno: aviso.idExterno };

    if (aviso.estado === 'estornado') {
        const doPrincipal = aviso.idExterno === reserva.pagamento.idExterno;
        return conciliar('estorno_ou_contestacao', doPrincipal ? { pagamento } : {});
    }
    // Aviso antigo chegando depois do estorno do mesmo pagamento não o reativa.
    if (reserva.eventosProcessados.includes(`${aviso.idExterno}:estornado`)) return { reserva: nova, acao: 'ignorada' };

    if (aviso.estado !== 'aprovado') {
        if (jaPago || reserva.pagamento.estado === 'estornado') return { reserva: nova, acao: 'ignorada' };
        return { reserva: expirarSeVencida({ ...nova, pagamento }, agora), acao: 'aguardar' };
    }
    if (jaPago) return conciliar('pagamento_duplicado');
    if (aviso.valorCentavos !== reserva.valorCentavos || aviso.moeda !== reserva.moeda) {
        return conciliar('valor_divergente');
    }
    if (reserva.estado === 'cancelada') return conciliar('pago_reserva_cancelada', { pagamento });
    if (reserva.estado !== 'aguardando_pagamento' || venceu(reserva, agora)) {
        return conciliar('pago_apos_expiracao', { pagamento, estado: 'expirada' });
    }
    return { reserva: { ...nova, pagamento, estado: 'confirmada' }, acao: 'confirmar' };
}
