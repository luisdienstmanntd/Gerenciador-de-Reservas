/**
 * Disponibilidade para o público. Contrato puro para a futura API, que roda no servidor:
 * recebe os registros internos e devolve apenas horário e "disponível ou não".
 *
 * É uma consulta, não uma garantia: a reserva só existe depois que uma transação no
 * banco refizer a verificação e gravar. Por isso o retorno traz `garantida: false`.
 *
 * Falha fechada: dado ausente ou inválido nunca vira vaga.
 */
import { linhasDoHorario, linhasExtrasNecessarias, ocupacaoDoBloco, bloqueiosSemanaisPendentes } from './disponibilidade.js';
import { FUSO_REFERENCIA, validarConfiguracaoPublica, ehData, ehHorario, ehObjeto } from './configuracaoPublica.js';

const formato = new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO_REFERENCIA, hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
});

/** Relógio de parede de São Paulo escrito como se fosse UTC, para comparar com data + horário. */
function relogioSaoPaulo(agora) {
    const p = Object.fromEntries(formato.formatToParts(agora).map(x => [x.type, Number(x.value)]));
    const ms = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, agora.getUTCMilliseconds());
    return { ms, hoje: new Date(ms).toISOString().slice(0, 10) };
}

const temporariaValida = t => ehObjeto(t) && ehData(t.data) && ehHorario(t.horario)
    && Array.isArray(t.posicoes) && t.posicoes.every(Number.isInteger)
    && ['aguardando_pagamento', 'confirmada', 'expirada', 'cancelada'].includes(t.estado)
    && !Number.isNaN(Date.parse(t.expiraEm));

/**
 * Só a pendente e dentro do prazo segura linhas aqui (no instante exato, já está livre).
 * Confirmada precisa estar em `reservas`, gravada na mesma transação; assim um
 * cancelamento interno libera a vaga.
 */
const seguraLinhas = (t, agora) => t.estado === 'aguardando_pagamento' && Date.parse(t.expiraEm) > agora.getTime();

function fontesCompletas(e) {
    return Array.isArray(e.reservas) && e.reservas.every(ehObjeto)
        && Array.isArray(e.horariosPadrao) && e.horariosPadrao.length > 0
        && ehObjeto(e.linhasExtras) && Object.values(e.linhasExtras).every(Number.isInteger)
        && e.configCarregada === true && typeof e.semeada === 'boolean'
        && (e.semeada || ehObjeto(e.bloqueiosSemanais))
        && Array.isArray(e.reservasTemporarias) && e.reservasTemporarias.every(temporariaValida);
}

/** Motivo pelo qual o pedido não pode ser atendido, antes de olhar a ocupação. */
function situacaoDoPedido(e) {
    const { config, data, adultos, criancas, agora } = e;
    if (validarConfiguracaoPublica(config).length) return 'indisponivel';
    if (!config.ativo) return 'desativado';
    if (!ehData(data) || !Number.isInteger(adultos) || adultos < 1
        || !Number.isInteger(criancas) || criancas < 0) return 'dados_invalidos';
    if (!(agora instanceof Date) || Number.isNaN(agora.getTime())) return 'indisponivel';
    if (adultos + criancas > config.maximoPessoas) return 'atendimento_manual';
    const dias = (Date.parse(data) - Date.parse(relogioSaoPaulo(agora).hoje)) / 86400000;
    if (dias < 0 || dias > config.antecedenciaMaximaDias) return 'fora_do_periodo';
    return fontesCompletas(e) ? 'ok' : 'indisponivel';
}

/** Primeira sequência de linhas livres: o bloqueio de grupo ocupa as linhas seguintes. */
function sequenciaLivre(ocupadas, total, quantidade) {
    for (let inicio = 0; inicio + quantidade <= total; inicio++) {
        const posicoes = Array.from({ length: quantidade }, (_, i) => inicio + i);
        if (posicoes.every(p => !ocupadas.has(p))) return posicoes;
    }
    return null;
}

function posicoesNoHorario(e, horario) {
    const { config, data, adultos, agora } = e;
    const relogio = relogioSaoPaulo(agora);
    const antecedencia = Date.parse(`${data}T${horario}:00Z`) - relogio.ms;
    if (antecedencia < config.antecedenciaMinimaMinutos * 60000) return null;

    // Cancelada libera a linha; registro de bloqueio continua ocupando, como na gravação.
    const doBloco = e.reservas.filter(r => (r.originalBase || r.horario) === horario
        && r.tipo !== 'roomservice' && (!r.canceladoEm || r.bloqueado || r.somenteHospedes));
    const pendentes = bloqueiosSemanaisPendentes({
        bloqueiosSemanais: e.bloqueiosSemanais, data, hoje: relogio.hoje,
        semeada: e.semeada, configCarregada: e.configCarregada
    });
    const ocupadas = ocupacaoDoBloco(doBloco, pendentes[horario]);
    e.reservasTemporarias
        .filter(t => t.data === data && t.horario === horario && seguraLinhas(t, agora))
        .forEach(t => t.posicoes.forEach(p => ocupadas.add(p)));

    // Extras da recepção só aparecem se liberadas; linhas removidas valem sempre.
    const extras = Math.min(e.linhasExtras[horario] || 0, config.linhasExtrasLiberadas[data]?.[horario] || 0);
    const total = Math.max(0, linhasDoHorario(horario, e.horariosPadrao) + extras);
    const quantidade = e.bloqueioAutomatico === false ? 1 : 1 + linhasExtrasNecessarias(adultos);
    return sequenciaLivre(ocupadas, total, quantidade);
}

/**
 * Uso interno do servidor, antes de criar a reserva temporária. Não expor `posicoes`.
 * @returns {{situacao: string, posicoes: number[]|null}}
 */
export function planejarReservaPublica(entrada, horario) {
    const situacao = situacaoDoPedido(entrada);
    if (situacao !== 'ok') return { situacao, posicoes: null };
    if (!entrada.config.horarios.includes(horario)) return { situacao: 'fora_da_configuracao', posicoes: null };
    const posicoes = posicoesNoHorario(entrada, horario);
    return { situacao: posicoes ? 'ok' : 'indisponivel', posicoes };
}

/**
 * Resposta pública. Nenhum dado de reservas ou clientes sai daqui.
 *
 * @param {Object} entrada - config, data, adultos, criancas, agora (Date) e as fontes internas
 *   da data: reservas, horariosPadrao, linhasExtras, bloqueioAutomatico, bloqueiosSemanais,
 *   semeada, configCarregada e reservasTemporarias.
 * @returns {{situacao: string, data: string|null, horarios: Array<{horario: string, disponivel: boolean}>, garantida: false}}
 */
export function consultarDisponibilidadePublica(entrada) {
    const situacao = situacaoDoPedido(entrada);
    const horarios = situacao !== 'ok' ? [] : [...entrada.config.horarios].sort()
        .map(horario => ({ horario, disponivel: posicoesNoHorario(entrada, horario) !== null }));
    return { situacao, data: ehData(entrada.data) ? entrada.data : null, horarios, garantida: false };
}
