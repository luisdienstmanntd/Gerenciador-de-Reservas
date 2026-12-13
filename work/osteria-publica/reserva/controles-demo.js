/** Botões da demonstração: fazem o papel do provedor de pagamento, da recepção e do relógio do servidor. */
const RESULTADOS = {
    confirmar: 'Aviso aceito: pagamento verificado, disponibilidade conferida e reserva efetuada.',
    sem_disponibilidade: 'Aviso aceito: pagamento aprovado, mas sem disponibilidade. Reserva não efetuada; ocorrência financeira aberta.',
    processamento_pendente: 'Pagamento aprovado e registrado, mas a conferência de disponibilidade falhou tecnicamente: nada foi decidido e nenhum estorno foi iniciado.',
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
    let falha = false;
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
        } else if (controle === 'falharRevalidacao') {
            falha = !falha;
            controles.falharRevalidacao(falha);
            saida.textContent = falha ? 'Falha técnica ligada: a próxima conferência de disponibilidade não consegue ler as fontes (isso não é falta de vaga).'
                : 'Falha técnica desligada: use "Reprocessar a confirmação" para retomar o pagamento já registrado.';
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
