import { iniciarReserva } from './interface.js';
import { criarAdaptadorSimulado } from './adaptador-disponibilidade-simulado.js';
import { pagamentoIndisponivel } from './adaptador-pagamento.js';

// ?simular=falha, ?simular=lenta ou ?simular=sem-regras servem para conferir essas telas na demonstração.
const simular = new URLSearchParams(location.search).get('simular');

iniciarReserva(document, {
    disponibilidade: criarAdaptadorSimulado({ falhar: simular === 'falha', atrasoMs: simular === 'lenta' ? 4000 : 400, falhasAoCarregar: simular === 'sem-regras' ? 1 : 0 }),
    pagamento: pagamentoIndisponivel
});
