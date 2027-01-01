/**
 * O que mostrar para cada situação informada pelo servidor (RO-13). Funções puras.
 * A situação da intenção e a do pagamento são independentes e aparecem separadas.
 * Nada aqui fala em prazo, contagem regressiva, mesa separada ou expiração: nada é retido.
 */
import { MOTIVOS_SEM_RESERVA } from './validacao.js';
import { ORIENTACAO_ATENDIMENTO } from '../../../js/core/contratoReservaPublica.js';

const OCORRENCIAS = {
    sem_disponibilidade: 'O horário foi ocupado antes da confirmação.',
    revalidacao_pendente: 'Pagamento aprovado e registrado; falta conferir a disponibilidade, o que ainda não foi possível.',
    antecedencia_insuficiente: 'Na confirmação, o horário já não respeitava a antecedência mínima.',
    validade_comercial: 'Na confirmação, o pedido já não era válido pelas regras da casa.',
    pagamento_duplicado: 'Há um pagamento em duplicidade.',
    estorno_ou_contestacao: 'Pagamento estornado ou contestado.',
    pagamento_revertido: 'Um pagamento já aprovado voltou a outra situação.',
    reaprovado_apos_estorno: 'Um pagamento estornado voltou a ser aprovado.',
    pagamento_principal_alterado: 'O pagamento que confirmou a reserva foi alterado.',
    pagamento_sem_reserva_alterado: 'O pagamento aprovado sem reserva foi alterado.',
    pagamento_apos_estorno: 'Há um novo pagamento depois de um estorno.',
    valor_divergente: 'O valor do pagamento é diferente do sinal.'
};
/** Quem concilia é o servidor, não esta página: a tela só mostra o que ele informa. */
const CONCILIACAO = ' Na versão real, a conferência dos pagamentos continua no servidor da casa, mesmo com esta página fechada.';
const ESTORNO = {
    manual_pendente: ' Estorno integral: o atendimento fará a devolução manualmente (simulado nesta demonstração). O registro do estorno ainda está pendente.',
    registrado: 'Estorno integral registrado (simulado nesta demonstração). O registro não confirma que o crédito já está disponível na sua conta.'
};
export const NOME_PAGAMENTO = Object.freeze({
    nenhum: 'Ainda não iniciado', pendente: 'Pendente', aprovado: 'Aprovado', recusado: 'Recusado', estornado: 'Estornado'
});
export const NOME_METODO = Object.freeze({ cartao_credito: 'Cartão de crédito', pix: 'PIX' });

export function telaDaReserva({ estado, pagamento: { situacao }, ocorrencias, estorno }) {
    const registrado = estorno === 'registrado';
    const base = {
        podePagar: false, pendente: false, semReserva: false, comAtendimento: false,
        ocorrencias: ocorrencias.map(m => registrado && MOTIVOS_SEM_RESERVA.includes(m)
            ? OCORRENCIAS[m] : `${OCORRENCIAS[m] ?? 'Há uma ocorrência financeira.'} Pendente de conciliação; não há estorno automático.`)
    };
    const aprovadoOuEstornado = ['aprovado', 'estornado'].includes(situacao);
    if (estado === 'confirmada') {
        return {
            ...base, titulo: 'Reserva confirmada',
            texto: 'Pagamento verificado e disponibilidade conferida de novo pelo servidor. Confirmação fictícia: nenhuma mesa foi reservada de verdade e nada foi cobrado.'
                + (situacao !== 'aprovado' ? ` Depois da confirmação, o pagamento mudou de situação (${NOME_PAGAMENTO[situacao].toLowerCase()}). A reserva foi mantida e o atendimento vai conferir.` : '')
                + (ocorrencias.length ? CONCILIACAO : '')
        };
    }
    if (estado === 'pago_a_processar') {
        return {
            ...base, comAtendimento: true, titulo: 'Pagamento aprovado, confirmando a reserva',
            texto: 'Seu pagamento foi aprovado e está registrado. Ainda não foi possível conferir a disponibilidade com segurança, e isso não significa que o horário esteja indisponível. '
                + 'A reserva depende do resultado da conferência. Não pague de novo. Se preferir, fale agora com o atendimento.' + CONCILIACAO
        };
    }
    if (estado === 'pago_sem_reserva') {
        // pago_sem_disponibilidade é a ocorrência RO-13 apenas para sem_disponibilidade.
        const causa = ocorrencias.find(m => ['antecedencia_insuficiente', 'validade_comercial'].includes(m));
        if (registrado) return {
            ...base, semReserva: true, comAtendimento: true,
            titulo: 'Reserva não efetuada · Estorno registrado',
            texto: ESTORNO.registrado + ' Em caso de dúvida, fale com o atendimento.'
        };
        if (causa) return {
            ...base, semReserva: true, comAtendimento: true,
            titulo: 'Reserva não efetuada',
            texto: OCORRENCIAS[causa] + (aprovadoOuEstornado ? ESTORNO[estorno] ?? '' : ' Pagamento em conferência.')
                + ' Não pague de novo. Fale com o atendimento.' + CONCILIACAO
        };
        if (!aprovadoOuEstornado) {
            return {
                ...base, semReserva: true, comAtendimento: true, titulo: 'Reserva não efetuada; pagamento em conferência',
                texto: `O horário não estava mais disponível e a reserva não foi efetuada. Depois da aprovação, o pagamento voltou para "${NOME_PAGAMENTO[situacao].toLowerCase()}" `
                    + 'e o atendimento vai conferir. Não pague de novo e fale com o atendimento se precisar.' + CONCILIACAO
            };
        }
        return { ...base, semReserva: true, comAtendimento: true, titulo: 'Pagamento aprovado, reserva não efetuada', texto: ORIENTACAO_ATENDIMENTO + (ESTORNO[estorno] ?? '') + CONCILIACAO };
    }
    if (situacao === 'pendente') {
        return {
            ...base, pendente: true, titulo: 'Pagamento pendente',
            texto: 'Aguardando a verificação do pagamento. Sua reserva ainda não existe: pagamento pendente não reserva mesa nem separa a disponibilidade.'
        };
    }
    if (situacao === 'recusado') {
        return { ...base, podePagar: true, titulo: 'Pagamento recusado', texto: 'Nenhuma reserva foi criada. Você pode tentar de novo; vamos conferir a disponibilidade antes de pagar e novamente na aprovação.' };
    }
    if (situacao === 'nenhum') {
        return {
            ...base, podePagar: true, titulo: 'Pagamento do sinal',
            texto: 'Sua reserva ainda não existe. Ela só será efetuada depois que o pagamento for verificado e a disponibilidade for conferida de novo.'
        };
    }
    return { ...base, titulo: 'Pagamento em conferência', texto: 'Recebemos uma informação de pagamento que a casa precisa conferir. Não pague de novo.' + CONCILIACAO };
}
