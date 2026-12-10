/**
 * O que mostrar para cada situação informada pelo servidor. Funções puras.
 * A situação da reserva e a do pagamento são independentes e aparecem separadas.
 */
const ENCERRADA = {
    expirada: ['Prazo encerrado', 'A mesa foi liberada e a reserva não foi confirmada.'],
    cancelada: ['Reserva cancelada', 'A mesa foi liberada.']
};
const SOBRE_O_PAGAMENTO = {
    pendente: ' Havia um pagamento em andamento. Não pague de novo: se ele for aprovado, a casa fará a conferência.',
    aprovado: ' Há um pagamento aprovado sem mesa confirmada. Não pague de novo: a casa precisa conferir.'
};
const OCORRENCIAS = {
    pago_apos_expiracao: 'Pagamento recebido após o prazo.',
    pago_reserva_cancelada: 'Pagamento recebido após a desistência.',
    pagamento_duplicado: 'Há um pagamento em duplicidade.',
    sem_linha_na_confirmacao: 'O horário foi ocupado antes da confirmação.',
    estorno_ou_contestacao: 'Pagamento estornado ou contestado.',
    pagamento_revertido: 'Um pagamento já aprovado voltou a outra situação.',
    reaprovado_apos_estorno: 'Um pagamento estornado voltou a ser aprovado.',
    pagamento_principal_alterado: 'O pagamento que confirmou a reserva foi alterado.',
    pagamento_apos_estorno: 'Há um novo pagamento depois de um estorno.',
    valor_divergente: 'O valor do pagamento é diferente do sinal.'
};
/** Quem concilia é o servidor, não esta página: a tela só mostra o que ele informa. */
const CONCILIACAO = ' Na versão real, a conferência dos pagamentos continua no servidor da casa, mesmo com esta página fechada.';
export const NOME_PAGAMENTO = Object.freeze({
    nenhum: 'Ainda não iniciado', pendente: 'Pendente', aprovado: 'Aprovado', recusado: 'Recusado', estornado: 'Estornado'
});

export function telaDaReserva({ estado, pagamento: { situacao }, ocorrencias }) {
    const base = {
        podePagar: false, podeDesistir: false, aguardando: false,
        ocorrencias: ocorrencias.map(m => `${OCORRENCIAS[m] ?? 'Há uma ocorrência financeira.'} Pendente de conciliação; não há estorno automático.`)
    };
    const conciliar = ocorrencias.length > 0 ? CONCILIACAO : '';
    if (estado === 'confirmada') {
        return { ...base, titulo: 'Reserva confirmada', texto: 'Confirmação fictícia: nenhuma mesa foi reservada de verdade e nada foi cobrado.' + conciliar };
    }
    if (estado !== 'aguardando_pagamento') {
        const [titulo, texto] = ENCERRADA[estado];
        const sobre = SOBRE_O_PAGAMENTO[situacao] ?? '';
        return { ...base, titulo, texto: texto + sobre + (sobre || conciliar ? CONCILIACAO : '') };
    }
    const aberta = { ...base, podeDesistir: true, aguardando: true };
    if (situacao === 'pendente') {
        return { ...aberta, titulo: 'Pagamento pendente', texto: 'Aguardando o aviso do provedor. A mesa continua separada até o fim do prazo.' };
    }
    if (situacao === 'recusado') {
        return { ...aberta, podePagar: true, titulo: 'Pagamento recusado', texto: 'Você pode tentar de novo dentro do mesmo prazo.' };
    }
    if (situacao === 'nenhum') {
        return { ...aberta, podePagar: true, titulo: 'Mesa separada', texto: 'Pague o sinal dentro do prazo para confirmar.' };
    }
    return { ...aberta, podeDesistir: false, titulo: 'Pagamento em conferência', texto: 'Recebemos o pagamento, mas ainda não é possível confirmar a mesa. Não pague de novo.' + CONCILIACAO };
}

/** Sempre a partir do instante de expiração; `desvio` corrige o relógio local pelo do servidor. */
export const restanteMs = (reserva, desvio, agora) => Math.max(0, Date.parse(reserva.expiraEm) - (agora + desvio));

export function relogio(ms) {
    const s = Math.ceil(ms / 1000);
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
