import { normalizarDadosCliente } from '../../../js/core/contratoReservaPublica.js';

// Valida isoladamente o telefone pelo contrato já permitido no protótipo.
function normalizarTelefoneE164(whatsapp) {
    return normalizarDadosCliente({ whatsapp, nomeCompleto: 'Exemplo Local', email: 'teste@example.com' }).dados?.whatsapp;
}

export function ligarTelefone(doc) {
    const entrada = doc.getElementById('whatsapp');
    const indicador = doc.getElementById('pais-telefone');
    function indicar() {
        const numero = normalizarTelefoneE164(entrada.value);
        const pais = numero?.startsWith('+55') ? 'Brasil' : numero?.startsWith('+54') ? 'Argentina'
            : numero?.startsWith('+598') ? 'Uruguai' : 'Internacional';
        indicador.textContent = numero ? pais + ' · ' + numero : '';
    }
    entrada.addEventListener('input', indicar);
    entrada.addEventListener('blur', () => {
        const numero = normalizarTelefoneE164(entrada.value);
        if (numero && entrada.value !== numero) {
            entrada.value = numero;
            entrada.dispatchEvent(new doc.defaultView.Event('input', {bubbles:true}));
        }
    });
    doc.getElementById('nova-reserva').addEventListener('click', indicar);
}

// A chave pertence exclusivamente à sessão simulada. A URL nunca define o resultado.
export function ligarRetorno(doc, tela, controles) {
    const id = nome => doc.getElementById(nome);
    const janela = id('checkout');
    let consultando = false;
    async function voltar() {
        if (consultando) return;
        const chave = tela?.chaveAtual();
        id('retorno').hidden = false;
        id('reconsultar').hidden = true;
        id('ajuda-retorno').hidden = true;
        id('titulo-retorno').focus();
        if (!chave) {
            id('estado-retorno').textContent = 'Não identificamos este pedido. Não repita o pagamento. Consulte o atendimento.';
            id('ajuda-retorno').hidden = false;
            return;
        }
        consultando = true;
        id('acompanhamento').hidden = true;
        id('controles-demo').hidden = true;
        id('estado-retorno').textContent = 'Consultando a situação do pagamento…';
        let ok = false;
        try { ok = await tela.atualizarSituacao(); }
        catch { /* Sem resposta confiável, manter o pedido em aberto. */ }
        finally { consultando = false; }
        if (tela.chaveAtual() !== chave) return;
        if (!ok) {
            id('estado-retorno').textContent = 'Não foi possível confirmar a situação. Não pague novamente. Confira sua conexão e tente consultar de novo.';
            id('reconsultar').hidden = false;
            id('ajuda-retorno').hidden = false;
            return;
        }
        id('retorno').hidden = true;
        id('acompanhamento').hidden = false;
        id('controles-demo').hidden = false;
        id('titulo-acompanhamento').focus();
    }
    if (!tela) return voltar();
    id('reconsultar').addEventListener('click', voltar);
    id('voltar-demo').addEventListener('click', () => janela.close());
    for (const acao of ['aprovar', 'recusar']) {
        id(acao + '-demo').addEventListener('click', () => {
            if (!janela.open || id('reabrir-checkout').hidden) return;
            controles[acao](tela.chaveAtual());
            janela.close();
        });
    }
    janela.addEventListener('close', voltar);
}
