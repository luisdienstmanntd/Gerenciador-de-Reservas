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
    aoMudarReserva: reserva => mostrarControles(reserva)
}).then(tela => { mostrarControles = ligarControles(document, servidor.controles, tela); });
