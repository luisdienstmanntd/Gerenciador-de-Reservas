/** Botões da demonstração: fazem o papel do provedor de pagamento, da recepção e do relógio do servidor. */
const RESULTADOS = {
    confirmar: 'Aviso aceito: pagamento verificado, disponibilidade conferida e reserva efetuada.',
    sem_disponibilidade: 'Aviso aceito: pagamento aprovado, mas sem disponibilidade. Reserva não efetuada; ocorrência financeira aberta.',
    aguardar: 'Aviso aceito.',
    registrar: 'Aviso registrado, sem criar reserva.',
    conciliar: 'Aviso aceito com pendência de conciliação.',
    duplicada: 'Aviso repetido: nada mudou.',
    desatualizada: 'Aviso antigo: nada mudou.',
    rejeitada: 'Aviso rejeitado.',
    sem_cobranca: 'Ainda não há pagamento iniciado.'
};

export function ligarControles(documento, controles, tela) {
    const painel = documento.getElementById('controles-demo');
    const saida = documento.getElementById('controle-resultado');
    painel.addEventListener('click', async evento => {
        const botao = evento.target.closest('button[data-controle]');
        const chave = tela.chaveAtual();
        if (!botao || !chave) return;
        const { controle } = botao.dataset;
        const { data, horario } = tela.reservaAtual();
        if (controle === 'adiantar') {
            controles.adiantar(Number(botao.dataset.minutos));
            saida.textContent = `Relógio do servidor adiantado em ${botao.dataset.minutos} minutos (só afeta a antecedência mínima na confirmação).`;
        } else if (controle === 'ocuparPelaRecepcao') {
            controles.ocuparPelaRecepcao(data, horario);
            saida.textContent = 'A recepção (ou outro pagamento confirmado) ocupou as linhas livres deste horário.';
        } else {
            saida.textContent = RESULTADOS[controles[controle](chave)] ?? '';
        }
        await tela.atualizarSituacao();
    });
    return reserva => {
        painel.hidden = !reserva;
        if (!reserva) saida.textContent = '';
    };
}
