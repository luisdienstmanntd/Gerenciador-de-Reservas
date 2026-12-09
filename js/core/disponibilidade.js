/**
 * Regras de ocupação das linhas por horário.
 *
 * Funções puras: sem DOM, banco, relógio, estado global ou imports, para poderem ser
 * usadas também fora do navegador (futura API). Quem chama informa os dados, inclusive
 * a data de hoje.
 *
 * Isto é uma prévia de disponibilidade, não uma garantia: duas consultas simultâneas
 * podem ver a mesma linha livre. A confirmação precisa ser feita na transação que grava.
 */

/** Linha que tem dono: reserva com nome, bloqueio ou "somente hóspedes". */
export const linhaPreenchida = r => Boolean(r.nomes || r.bloqueado || r.somenteHospedes);

/** Horários padrão têm 3 linhas; horários avulsos, 1. Extras do dia somam (ou subtraem). */
export function linhasDoHorario(horario, horariosPadrao, linhasExtras = {}) {
    return (horariosPadrao.includes(horario) ? 3 : 1) + (linhasExtras[horario] || 0);
}

/** Cada linha atende 2 adultos: 4-5 pessoas pedem 1 linha a mais, 6-7 pedem 2, etc. */
export function linhasExtrasNecessarias(paxs) {
    return Math.max(0, Math.floor(paxs / 2) - 1);
}

/** Dia da semana (0 = domingo) de uma data ISO; o meio-dia evita virada por fuso. */
export function diaDaSemana(dataISO) {
    return new Date(dataISO + 'T12:00:00').getDay();
}

/**
 * Posição para gravar no bloco: a desejada, se livre; senão a menor livre.
 * Room service não ocupa a grade. Reserva cancelada libera a posição; um registro de
 * bloqueio continua ocupando mesmo com cancelamento marcado.
 */
export function calcularPosicaoLivre(reservasBloco, posicaoDesejada = 0) {
    const ocupadas = [];
    reservasBloco.forEach(r => {
        if (r.tipo === 'roomservice') return;
        if ((r.nomes && !r.canceladoEm) || r.bloqueado || r.somenteHospedes) {
            ocupadas.push(r.posicao ?? 0);
        }
    });
    let pos = ocupadas.includes(posicaoDesejada) ? 0 : posicaoDesejada;
    while (ocupadas.includes(pos)) pos++;
    return pos;
}

/**
 * Bloqueios semanais que ainda vão nascer na data: só em data de hoje em diante,
 * ainda não semeada e com a configuração real carregada.
 * @returns {Object<string, number>} quantidade de linhas por horário
 */
export function bloqueiosSemanaisPendentes({ bloqueiosSemanais, data, hoje, semeada, configCarregada }) {
    if (semeada || data < hoje || !configCarregada) return {};
    return bloqueiosSemanais?.[diaDaSemana(data)] || {};
}

/**
 * Posições ocupadas de um bloco, já contando os bloqueios semanais que vão nascer.
 * A semeadura é a mesma da função do banco: apenas as três posições base livres.
 * @param {Array<Object>} registros - registros ativos do bloco (quem chama filtra)
 * @param {number} [bloqueiosPendentes]
 * @returns {Set<number>}
 */
export function ocupacaoDoBloco(registros, bloqueiosPendentes = 0) {
    const ocupadas = new Set(registros.filter(linhaPreenchida).map(r => r.posicao ?? 0));
    let pendentes = Math.min(3, Math.max(0, Number(bloqueiosPendentes) || 0));
    for (let pos = 0; pos < 3 && pendentes > 0; pos++) {
        if (!ocupadas.has(pos)) { ocupadas.add(pos); pendentes--; }
    }
    return ocupadas;
}

/**
 * Diz, para cada horário, se há ao menos uma linha livre.
 *
 * @param {Object} entrada
 * @param {Array<Object>} entrada.reservas - todas as reservas e bloqueios da data
 * @param {string[]} entrada.horariosPadrao
 * @param {Object<string, number>} [entrada.linhasExtras]
 * @param {Object<string, number>} [entrada.bloqueiosPendentes]
 * @param {{id?: string, horario?: string, originalBase?: string, tipo?: string}} [entrada.reserva]
 *   reserva sendo transferida; ela e os bloqueios que gerou não contam como ocupação.
 * @returns {Array<{horario: string, disponivel: boolean}>}
 */
export function disponibilidadePorHorario({ reservas, horariosPadrao, linhasExtras = {}, bloqueiosPendentes = {}, reserva = {} }) {
    const daPropria = r => Boolean(reserva.id) && (r.id === reserva.id || r.bloqueioOrigemId === reserva.id);
    const ativas = reservas.filter(r => !r.canceladoEm && !daPropria(r) && r.tipo !== 'roomservice');
    const horarios = [...new Set([...horariosPadrao, reserva.horario])].filter(Boolean).sort();
    return horarios.map(horario => {
        const base = horario === reserva.horario ? (reserva.originalBase || horario) : horario;
        const ocupadas = ocupacaoDoBloco(ativas.filter(r => (r.originalBase || r.horario) === base), bloqueiosPendentes[base]);
        const linhas = Math.max(0, linhasDoHorario(base, horariosPadrao, linhasExtras));
        const disponivel = reserva.tipo === 'roomservice'
            || Array.from({ length: linhas }, (_, pos) => pos).some(pos => !ocupadas.has(pos));
        return { horario, disponivel };
    });
}
