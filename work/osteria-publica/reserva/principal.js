import { iniciarReserva } from './interface.js';
import { criarAdaptadorSimulado } from './adaptador-disponibilidade-simulado.js';
import { pagamentoIndisponivel } from './adaptador-pagamento.js';

// ?simular=falha ou ?simular=lenta servem para conferir essas telas na demonstração.
const simular = new URLSearchParams(location.search).get('simular');

iniciarReserva(document, {
    disponibilidade: criarAdaptadorSimulado({ falhar: simular === 'falha', atrasoMs: simular === 'lenta' ? 4000 : 400 }),
    pagamento: pagamentoIndisponivel
});
