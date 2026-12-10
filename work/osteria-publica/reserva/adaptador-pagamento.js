/**
 * Lugar do futuro pagamento (F3.0c.3 simulado; depois Mercado Pago Sandbox pela API).
 * Nesta fatia nada é cobrado, nenhuma reserva é criada e não há rede.
 */
export const pagamentoIndisponivel = Object.freeze({
    async iniciar() {
        return { situacao: 'nao_disponivel' };
    }
});
