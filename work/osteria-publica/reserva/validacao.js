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
