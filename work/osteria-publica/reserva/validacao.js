/**
 * Textos para o visitante. As regras não estão aqui: quem decide é o contrato
 * (dados do cliente) e a resposta da consulta de disponibilidade.
 */
import { normalizarDadosCliente } from '../../../js/core/contratoReservaPublica.js';
import { ehData, ehHorario, ehObjeto } from '../../../js/core/configuracaoPublica.js';

/* Formato do que chega do adaptador (no futuro, de uma API). Fora dele, é falha. */
const inteiroPositivo = v => Number.isInteger(v) && v > 0;

export const regrasValidas = r => ehObjeto(r) && inteiroPositivo(r.maximoPessoas)
    && inteiroPositivo(r.sinalCentavos) && inteiroPositivo(r.prazoPagamentoMinutos)
    && ehData(r.dataMinima) && ehData(r.dataMaxima) && r.dataMinima <= r.dataMaxima;

export const respostaValida = r => ehObjeto(r) && typeof r.situacao === 'string' && Array.isArray(r.horarios)
    && r.horarios.every(h => ehObjeto(h) && ehHorario(h.horario) && typeof h.disponivel === 'boolean');

export const MENSAGENS_CAMPO = Object.freeze({
    nomeCompleto: 'Informe nome e sobrenome.',
    whatsapp: 'Informe um número válido com o código do país, por exemplo +55 54 99999-0000.',
    email: 'Informe um e-mail válido, como nome@exemplo.com.',
    observacoes: 'Use no máximo 500 caracteres.'
});

/** @returns {Object<string, string>} mensagem por campo inválido */
export function errosDoCliente(cliente) {
    return Object.fromEntries(normalizarDadosCliente(cliente).erros.map(campo => [campo, MENSAGENS_CAMPO[campo]]));
}

const FALHA = 'Não foi possível consultar os horários agora. Tente novamente.';

/** @returns {{tipo: 'ok'|'aviso'|'manual', texto: string}} */
export function mensagemDaConsulta({ status, situacao, horarios }, regras) {
    if (status === 'parada') return { tipo: 'ok', texto: '' };
    if (status === 'carregando') return { tipo: 'ok', texto: 'Consultando horários…' };
    if (status === 'falha') return { tipo: 'aviso', texto: FALHA };
    if (situacao === 'atendimento_manual') {
        return { tipo: 'manual', texto: `Para mais de ${regras.maximoPessoas} pessoas, o atendimento é feito diretamente pela casa.` };
    }
    if (situacao === 'fora_do_periodo') return { tipo: 'aviso', texto: 'Escolha uma data dentro do período de reservas.' };
    if (situacao === 'dados_invalidos') return { tipo: 'aviso', texto: 'Confira a data e a quantidade de pessoas.' };
    if (situacao !== 'ok') return { tipo: 'aviso', texto: FALHA };
    return horarios.some(h => h.disponivel)
        ? { tipo: 'ok', texto: 'Escolha um horário.' }
        : { tipo: 'aviso', texto: 'Não há mesa disponível nesta data para esse grupo. Tente outra data.' };
}

/* ---- Resposta do servidor sobre uma reserva ---- */
const ESTADOS = ['aguardando_pagamento', 'confirmada', 'expirada', 'cancelada'];
const SITUACOES = ['nenhum', 'pendente', 'aprovado', 'recusado', 'estornado'];
/** Motivos de conciliação que a tela sabe nomear (os mesmos que o contrato pode produzir). */
export const MOTIVOS_CONHECIDOS = Object.freeze([
    'estorno_ou_contestacao', 'pagamento_revertido', 'reaprovado_apos_estorno', 'pagamento_principal_alterado',
    'pagamento_apos_estorno', 'pagamento_duplicado', 'valor_divergente', 'pago_reserva_cancelada',
    'pago_apos_expiracao', 'sem_linha_na_confirmacao'
]);
const instanteValido = v => typeof v === 'string' && !Number.isNaN(Date.parse(v));

/**
 * Confere a resposta do servidor sobre uma reserva. Sem `esperado`, só o formato e a coerência interna;
 * com ele, também que seja a reserva que a página pediu (identidade, data, horário, grupo e sinal).
 * Uma reserva confirmada pode trazer ocorrência financeira depois: isso não a desfaz.
 */
export function visaoValida(r, esperado = {}) {
    if (!ehObjeto(r) || typeof r.id !== 'string' || r.id === '') return false;
    if (!ESTADOS.includes(r.estado)) return false;
    if (!instanteValido(r.expiraEm) || !instanteValido(r.agoraServidor)) return false;
    if (!ehData(r.data) || !ehHorario(r.horario)) return false;
    if (!Number.isInteger(r.adultos) || r.adultos < 1 || !Number.isInteger(r.criancas) || r.criancas < 0) return false;
    if (!inteiroPositivo(r.valorCentavos)) return false;
    const { situacao, quantidade } = r.pagamento ?? {};
    if (!SITUACOES.includes(situacao) || !Number.isInteger(quantidade) || quantidade < 0) return false;
    if ((situacao === 'nenhum') !== (quantidade === 0)) return false;
    if (!Array.isArray(r.ocorrencias) || !r.ocorrencias.every(m => MOTIVOS_CONHECIDOS.includes(m))) return false;
    if (quantidade === 0 && r.ocorrencias.length > 0) return false;
    // Confirmada teve um pagamento aprovado; se hoje ele não aparece como tal, a ocorrência que o reverteu aparece.
    if (r.estado === 'confirmada' && (situacao === 'nenhum' || (situacao !== 'aprovado' && r.ocorrencias.length === 0))) return false;
    // Pagamento aprovado sem mesa confirmada só existe quando a linha foi tomada: a ocorrência o explica.
    if (r.estado === 'aguardando_pagamento' && ['aprovado', 'estornado'].includes(situacao)
        && !r.ocorrencias.includes('sem_linha_na_confirmacao')) return false;
    return ['id', 'data', 'horario', 'adultos', 'criancas', 'valorCentavos'].every(c => esperado[c] === undefined || esperado[c] === r[c]);
}

/** O que a página deve ter como esperado de uma reserva: o que foi pedido e o que o servidor devolveu. */
export const esperadoDe = r => ({ id: r.id, data: r.data, horario: r.horario, adultos: r.adultos, criancas: r.criancas, valorCentavos: r.valorCentavos });

/**
 * A reserva só avança: estados finais não voltam a aguardar nem trocam entre si, o número de cobranças
 * e de ocorrências não diminui. Uma resposta que contraria isso é antiga ou de outra origem.
 */
export function transicaoValida(anterior, nova) {
    if (!visaoValida(anterior) || !visaoValida(nova, esperadoDe(anterior))) return false;
    if (anterior.estado !== 'aguardando_pagamento' && nova.estado !== anterior.estado) return false;
    return nova.pagamento.quantidade >= anterior.pagamento.quantidade && nova.ocorrencias.length >= anterior.ocorrencias.length;
}
