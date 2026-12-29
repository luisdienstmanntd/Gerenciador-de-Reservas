import { iniciarReserva } from './interface.js';
import { criarServidorSimulado } from './servidor-simulado.js';
import { ligarControles } from './controles-demo.js';

// ?simular=falha, lenta, sem-regras ou sem-resposta servem para conferir essas telas na demonstração.
const simular = new URLSearchParams(location.search).get('simular');
const servidor = criarServidorSimulado({ falhar: simular === 'falha', atrasoMs: simular === 'lenta' ? 4000 : 400, falhasAoCarregar: simular === 'sem-regras' ? 1 : 0 });
if (simular === 'sem-resposta') {
    servidor.controles.perderProximaResposta('iniciar');
    servidor.controles.perderProximaResposta('pagar');
}

let mostrarControles = () => {};
iniciarReserva(document, {
    disponibilidade: servidor.disponibilidade,
    pagamento: servidor.pagamento,
    aoMudarReserva: reserva => { mostrarControles(reserva); sincronizarCheckout(reserva); }
}).then(tela => { mostrarControles = ligarControles(document, servidor.controles, tela); });

// A saída e a volta acontecem na mesma aba para manter o provedor fictício em memória.
const checkout = document.getElementById('checkout');
const retomar = document.getElementById('reabrir-checkout');
let tentativaVisivel;
function sincronizarCheckout(reserva) {
    const pagamento = reserva?.pagamento;
    const pendente = reserva?.estado === 'aberta' && pagamento.situacao === 'pendente';
    retomar.hidden = !pendente;
    if (!pendente) {
        tentativaVisivel = null;
        if (checkout.open) checkout.close();
        return;
    }
    if (tentativaVisivel === pagamento.quantidade) return;
    tentativaVisivel = pagamento.quantidade;
    const valor = new Intl.NumberFormat('pt-BR', {style: 'currency', currency: 'BRL'}).format(reserva.valorCentavos / 100);
    document.getElementById('checkout-valor').textContent = valor + (pagamento.metodo === 'pix' ? ' · PIX' : ' · Cartão de crédito');
    checkout.showModal();
}

retomar.addEventListener('click', () => checkout.showModal());
document.getElementById('voltar-demo').addEventListener('click', () => checkout.close());
for (const acao of ['aprovar', 'recusar']) {
    document.getElementById(acao + '-demo').addEventListener('click', () => {
        if (!checkout.open || retomar.hidden) return;
        checkout.close('evento');
        document.querySelector('[data-controle="' + acao + '"]').click();
    });
}
checkout.addEventListener('close', () => {
    // Os controles já fazem uma consulta ao receber o evento do provedor.
    if (checkout.returnValue !== 'evento' && !retomar.hidden) document.getElementById('atualizar-situacao').click();
    checkout.returnValue = '';
    document.getElementById('titulo-acompanhamento').focus();
});
