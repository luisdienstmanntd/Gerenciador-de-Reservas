/**
 * Textos para o visitante. As regras não estão aqui: quem decide é o contrato
 * (dados do cliente) e a resposta da consulta de disponibilidade.
 */
import { normalizarDadosCliente } from '../../../js/core/contratoReservaPublica.js';
import { ehData, ehHorario, ehObjeto } from '../../../js/core/configuracaoPublica.js';

/* Formato do que chega do adaptador (no futuro, de uma API). Fora dele, é falha. */
const inteiroPositivo = v => Number.isInteger(v) && v > 0;

export const regrasValidas = r => ehObjeto(r) && inteiroPositivo(r.maximoPessoas)
    && inteiroPositivo(r.sinalCentavos)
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

/* ---- Resposta do servidor sobre uma intenção de pagamento / reserva (RO-13) ---- */
const ESTADOS = ['aberta', 'confirmada', 'pago_sem_reserva'];
const SITUACOES = ['nenhum', 'pendente', 'aprovado', 'recusado', 'estornado'];
const METODOS = ['cartao_credito', 'pix'];
const ESTORNOS = ['manual_pendente', 'registrado'];
/** Motivos que impedem a reserva depois de um pagamento aprovado. */
export const MOTIVOS_SEM_RESERVA = Object.freeze(['sem_disponibilidade', 'antecedencia_insuficiente', 'validade_comercial']);
/** Motivos de ocorrência que a tela sabe nomear (os mesmos que o contrato pode produzir). */
export const MOTIVOS_CONHECIDOS = Object.freeze([
    ...MOTIVOS_SEM_RESERVA, 'estorno_ou_contestacao', 'pagamento_revertido', 'reaprovado_apos_estorno',
    'pagamento_principal_alterado', 'pagamento_sem_reserva_alterado', 'pagamento_apos_estorno', 'pagamento_duplicado', 'valor_divergente'
]);

/**
 * Confere a resposta do servidor sobre uma intenção. Sem `esperado`, só o formato e a coerência interna;
 * com ele, também que seja a intenção que a página pediu (identidade, data, horário, grupo e sinal).
 * Uma reserva confirmada pode trazer ocorrência financeira depois: isso não a desfaz.
 */
export function visaoValida(r, esperado = {}) {
    if (!ehObjeto(r) || typeof r.id !== 'string' || r.id === '') return false;
    if (!ESTADOS.includes(r.estado)) return false;
    if (!ehData(r.data) || !ehHorario(r.horario)) return false;
    if (!Number.isInteger(r.adultos) || r.adultos < 1 || !Number.isInteger(r.criancas) || r.criancas < 0) return false;
    if (!inteiroPositivo(r.valorCentavos)) return false;
    const { situacao, metodo, quantidade } = r.pagamento ?? {};
    if (!SITUACOES.includes(situacao) || !Number.isInteger(quantidade) || quantidade < 0) return false;
    if ((situacao === 'nenhum') !== (quantidade === 0) || (metodo === null) !== (quantidade === 0)) return false;
    if (metodo !== null && !METODOS.includes(metodo)) return false;
    if (!Array.isArray(r.ocorrencias) || !r.ocorrencias.every(m => MOTIVOS_CONHECIDOS.includes(m))) return false;
    if (quantidade === 0 && r.ocorrencias.length > 0) return false;
    if ((r.estorno !== null) !== (r.estado === 'pago_sem_reserva') || (r.estorno !== null && !ESTORNOS.includes(r.estorno))) return false;
    // Confirmada teve um pagamento aprovado; se hoje ele não aparece como tal, a ocorrência que o reverteu aparece.
    if (r.estado === 'confirmada' && (situacao === 'nenhum' || (situacao !== 'aprovado' && r.ocorrencias.length === 0))) return false;
    // Pagamento aprovado sem reserva sempre é explicado por uma ocorrência financeira.
    if (r.estado === 'pago_sem_reserva' && (!['aprovado', 'estornado'].includes(situacao) || !r.ocorrencias.some(m => MOTIVOS_SEM_RESERVA.includes(m)))) return false;
    // Intenção aberta com pagamento aprovado ou estornado só existe quando uma ocorrência o explica.
    if (r.estado === 'aberta' && ['aprovado', 'estornado'].includes(situacao) && r.ocorrencias.length === 0) return false;
    return ['id', 'data', 'horario', 'adultos', 'criancas', 'valorCentavos'].every(c => esperado[c] === undefined || esperado[c] === r[c]);
}

/** O que a página deve ter como esperado de uma intenção: o que foi pedido e o que o servidor devolveu. */
export const esperadoDe = r => ({ id: r.id, data: r.data, horario: r.horario, adultos: r.adultos, criancas: r.criancas, valorCentavos: r.valorCentavos });

/**
 * A intenção só avança: a reserva efetuada e o pagamento sem reserva não voltam a aberta nem trocam entre si,
 * o estorno registrado não volta a pendente, e o número de cobranças e de ocorrências não diminui.
 * Uma resposta que contraria isso é antiga ou de outra origem.
 */
export function transicaoValida(anterior, nova) {
    if (!visaoValida(anterior) || !visaoValida(nova, esperadoDe(anterior))) return false;
    if (anterior.estado !== 'aberta' && nova.estado !== anterior.estado) return false;
    if (anterior.estorno === 'registrado' && nova.estorno !== 'registrado') return false;
    return nova.pagamento.quantidade >= anterior.pagamento.quantidade && nova.ocorrencias.length >= anterior.ocorrencias.length;
}
