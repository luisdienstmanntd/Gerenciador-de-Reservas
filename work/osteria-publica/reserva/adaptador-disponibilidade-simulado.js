/**
 * Faz o papel da futura API, com registros SINTÉTICOS e os contratos aprovados.
 * A interface só conhece `obterRegras()` e `consultarDisponibilidade()`: trocar este
 * arquivo por um cliente HTTP não exige reescrevê-la. Como na API, a resposta traz
 * apenas horário e disponibilidade, nunca os registros internos.
 */
import { CONFIGURACAO_PUBLICA_PADRAO, FUSO_REFERENCIA, ehData } from '../../../js/core/configuracaoPublica.js';
import { consultarDisponibilidadePublica } from '../../../js/core/disponibilidadePublica.js';

const diaEmSaoPaulo = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO_REFERENCIA, year: 'numeric', month: '2-digit', day: '2-digit' });
export const somarDias = (data, dias) => new Date(Date.parse(data + 'T12:00:00Z') + dias * 86400000).toISOString().slice(0, 10);

/**
 * Cenários, em dias a partir de hoje. Servem para demonstrar cada regra.
 * +3 casa lotada; +4 bloqueios internos (20h às 21h) e linhas só para hóspedes (22h);
 * +6 grupo de 4 adultos não cabe às 21h30 e há uma linha extra liberada às 23h.
 */
export const CENARIOS = Object.freeze({ lotado: 3, bloqueios: 4, linhas: 6 });

export function fontesSinteticas(data, hoje) {
    const dias = ehData(data) ? Math.round((Date.parse(data) - Date.parse(hoje)) / 86400000) : null;
    const reservas = [];
    const ocupar = (horario, posicoes, extra = {}) => posicoes.forEach(posicao => reservas.push({
        id: `sintetica-${horario}-${posicao}`, data, horario, originalBase: horario, posicao,
        paxs: 2, chd: 0, nomes: 'Registro sintético', bloqueado: false, somenteHospedes: false,
        tipo: 'externo', canceladoEm: null, ...extra
    }));
    const bloqueio = { paxs: 0, nomes: '', bloqueado: true };
    const hospedes = { paxs: 0, nomes: '', somenteHospedes: true };
    const horarios = CONFIGURACAO_PUBLICA_PADRAO.horarios;

    if (dias === CENARIOS.lotado) horarios.forEach(h => ocupar(h, [0, 1, 2], bloqueio));
    else if (dias === CENARIOS.bloqueios) {
        ['20:00', '20:30', '21:00'].forEach(h => ocupar(h, [0, 1, 2], bloqueio));
        ocupar('22:00', [0, 1, 2], hospedes);
    } else if (dias === CENARIOS.linhas) {
        ocupar('21:30', [0, 2]);
        ocupar('23:00', [0, 1, 2]);
    } else {
        ocupar('20:30', [0, 1]);
        ocupar('21:00', [0]);
    }

    return {
        reservas,
        horariosPadrao: [...horarios],
        linhasExtras: dias === CENARIOS.linhas ? { '23:00': 1 } : {},
        // Mesmo desenho dos bloqueios antecipados de quinta a sábado.
        bloqueiosSemanais: { 4: { '20:30': 1 }, 5: { '20:30': 1 }, 6: { '20:30': 1 } },
        semeada: dias === CENARIOS.linhas,
        configCarregada: true,
        reservasTemporarias: []
    };
}

const esperar = ms => new Promise(ok => setTimeout(ok, ms));

const hojeEm = instante => diaEmSaoPaulo.format(instante);

// `ativo` só é ligado nesta simulação local; a configuração real continua desativada.
const configuracaoEm = hoje => ({
    ...CONFIGURACAO_PUBLICA_PADRAO,
    ativo: true,
    linhasExtrasLiberadas: { [somarDias(hoje, CENARIOS.linhas)]: { '23:00': 1 } }
});

/** Entrada completa dos contratos para um pedido, no instante informado. */
export function entradaSintetica({ data, adultos, criancas }, agora) {
    const hoje = hojeEm(agora);
    return { ...fontesSinteticas(data, hoje), config: configuracaoEm(hoje), data, adultos, criancas, agora };
}

/** `ajustar` permite ao servidor simulado somar o que ele próprio já ocupou. */
export function criarAdaptadorSimulado({ agora = () => new Date(), atrasoMs = 400, falhar = false, falhasAoCarregar = 0, ajustar = entrada => entrada } = {}) {
    let falhasRestantes = falhasAoCarregar;
    return Object.freeze({
        async obterRegras() {
            if (falhasRestantes-- > 0) throw new Error('Falha simulada');
            const hoje = hojeEm(agora());
            const { maximoPessoas, sinalCentavos, prazoPagamentoMinutos, antecedenciaMaximaDias } = configuracaoEm(hoje);
            return { maximoPessoas, sinalCentavos, prazoPagamentoMinutos, dataMinima: hoje, dataMaxima: somarDias(hoje, antecedenciaMaximaDias) };
        },
        async consultarDisponibilidade(pedido) {
            await esperar(atrasoMs);
            if (falhar) throw new Error('Falha simulada');
            return consultarDisponibilidadePublica(ajustar(entradaSintetica(pedido, agora())));
        }
    });
}
