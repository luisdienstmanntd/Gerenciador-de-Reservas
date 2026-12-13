/**
 * Disponibilidade para o público. Contrato puro para a futura API, que roda no servidor:
 * recebe os registros internos e devolve apenas horário e "disponível ou não".
 *
 * É uma consulta, não uma garantia (RO-13): nada é retido nem separado antes do pagamento.
 * A reserva só existe depois de pagamento verificado e de uma transação no banco que refaça
 * a verificação e grave. Por isso o retorno traz `garantida: false`. Pagamentos pendentes
 * e intenções de pagamento não são fonte desta consulta e não reduzem a disponibilidade.
 *
 * Falha fechada: um único dado ausente, malformado ou incoerente torna a data indisponível.
 */
import { linhasDoHorario, linhasExtrasNecessarias, linhaPreenchida, ocupacaoDoBloco, bloqueiosSemanaisPendentes } from './disponibilidade.js';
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

/** Maior posição aceita em um registro; muito acima de qualquer grade real. */
const POSICAO_MAXIMA = 49;
const TIPOS = ['hospede', 'externo', 'passante', 'roomservice', 'cortesia'];

const inteiroEntre = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
export const ehInstante = v => typeof v === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}(:?\d{2})?)$/.test(v)
    && !Number.isNaN(Date.parse(v));

/** Linhas que uma reserva pública ocupa. Não depende do bloqueio automático interno. */
export const linhasPublicas = adultos => 1 + linhasExtrasNecessarias(adultos);

/** Posições inteiras, dentro do limite e seguidas (o que também as torna únicas). */
export const posicoesConsecutivas = p => Array.isArray(p) && p.length > 0
    && p.every((v, i) => inteiroEntre(v, 0, POSICAO_MAXIMA) && v === p[0] + i);

/** Formato dos registros internos (database.js `_paraReservaApp`), todos da data consultada. */
const reservaValida = (r, data) => ehObjeto(r)
    && typeof r.id === 'string' && r.id !== ''
    && r.data === data && ehHorario(r.horario) && ehHorario(r.originalBase)
    && inteiroEntre(r.posicao, 0, POSICAO_MAXIMA)
    && inteiroEntre(r.paxs, 0, 100) && inteiroEntre(r.chd, 0, 100)
    && typeof r.nomes === 'string' && typeof r.bloqueado === 'boolean' && typeof r.somenteHospedes === 'boolean'
    && TIPOS.includes(r.tipo)
    && (r.canceladoEm === null || ehInstante(r.canceladoEm));

/** O banco não permite dois donos ativos na mesma linha; se aparecer, a fonte está errada. */
function semLinhaDuplicada(reservas) {
    const chaves = reservas.filter(r => r.tipo !== 'roomservice' && !r.canceladoEm && linhaPreenchida(r))
        .map(r => `${r.originalBase}#${r.posicao}`);
    return new Set(chaves).size === chaves.length;
}

const bloqueiosSemanaisValidos = v => ehObjeto(v) && Object.entries(v).every(([dia, porHorario]) =>
    /^[0-6]$/.test(dia) && ehObjeto(porHorario)
    && Object.entries(porHorario).every(([h, n]) => ehHorario(h) && inteiroEntre(n, 0, 20)));

function fontesCompletas(e) {
    const { data, horariosPadrao, linhasExtras } = e;
    return Array.isArray(horariosPadrao) && horariosPadrao.every(ehHorario)
        && new Set(horariosPadrao).size === horariosPadrao.length
        && e.config.horarios.every(h => horariosPadrao.includes(h))
        && ehObjeto(linhasExtras)
        && Object.entries(linhasExtras).every(([h, n]) => ehHorario(h) && inteiroEntre(n, -3, POSICAO_MAXIMA))
        && e.configCarregada === true && typeof e.semeada === 'boolean'
        && (e.semeada || bloqueiosSemanaisValidos(e.bloqueiosSemanais))
        && Array.isArray(e.reservas) && e.reservas.every(r => reservaValida(r, data))
        && semLinhaDuplicada(e.reservas);
}

/**
 * Registros que tiram uma linha do público. Cancelada libera; bloqueio continua ocupando,
 * como na gravação. Linha sem nome e sem bloqueio, mas com pessoas, é duvidosa: ocupa.
 */
const ocupaLinha = r => r.tipo !== 'roomservice'
    && (r.bloqueado || r.somenteHospedes || (!r.canceladoEm && (r.nomes !== '' || r.paxs > 0 || r.chd > 0)));

/**
 * Diagnóstico do pedido, antes de olhar a ocupação. `causa` só existe quando o problema é técnico
 * (configuração inválida, relógio inválido, fontes incompletas): não é um veredito comercial.
 * @returns {{situacao: string, causa: 'configuracao'|'relogio'|'fontes'|null}}
 */
function diagnosticar(e) {
    const { config, data, adultos, criancas, agora } = e;
    if (validarConfiguracaoPublica(config).length) return { situacao: 'indisponivel', causa: 'configuracao' };
    if (!(agora instanceof Date) || Number.isNaN(agora.getTime())) return { situacao: 'indisponivel', causa: 'relogio' };
    if (!config.ativo) return { situacao: 'desativado', causa: null };
    if (!ehData(data) || !Number.isInteger(adultos) || adultos < 1
        || !Number.isInteger(criancas) || criancas < 0) return { situacao: 'dados_invalidos', causa: null };
    if (adultos + criancas > config.maximoPessoas) return { situacao: 'atendimento_manual', causa: null };
    const dias = (Date.parse(data) - Date.parse(relogioSaoPaulo(agora).hoje)) / 86400000;
    if (dias < 0 || dias > config.antecedenciaMaximaDias) return { situacao: 'fora_do_periodo', causa: null };
    return fontesCompletas(e) ? { situacao: 'ok', causa: null } : { situacao: 'indisponivel', causa: 'fontes' };
}
const situacaoDoPedido = e => diagnosticar(e).situacao;

/** Primeira sequência de linhas livres: o bloqueio de grupo ocupa as linhas seguintes. */
function sequenciaLivre(ocupadas, total, quantidade) {
    for (let inicio = 0; inicio + quantidade <= total; inicio++) {
        const posicoes = Array.from({ length: quantidade }, (_, i) => inicio + i);
        if (posicoes.every(p => !ocupadas.has(p))) return posicoes;
    }
    return null;
}

/** Antecedência mínima entre o instante da verificação e o horário (RO-02), em São Paulo. */
function antecedenciaSuficiente(e, horario) {
    const { config, data, agora } = e;
    return Date.parse(`${data}T${horario}:00Z`) - relogioSaoPaulo(agora).ms >= config.antecedenciaMinimaMinutos * 60000;
}

function posicoesNoHorario(e, horario) {
    const { config, data, adultos, agora } = e;
    const relogio = relogioSaoPaulo(agora);
    if (!antecedenciaSuficiente(e, horario)) return null;

    const doBloco = e.reservas.filter(r => r.originalBase === horario && ocupaLinha(r))
        .map(r => (linhaPreenchida(r) ? r : { ...r, bloqueado: true }));
    const pendentes = bloqueiosSemanaisPendentes({
        bloqueiosSemanais: e.bloqueiosSemanais, data, hoje: relogio.hoje,
        semeada: e.semeada, configCarregada: e.configCarregada
    });
    const ocupadas = ocupacaoDoBloco(doBloco, pendentes[horario]);

    // Extras da recepção só aparecem se liberadas; linhas removidas valem sempre.
    const extras = Math.min(e.linhasExtras[horario] || 0, config.linhasExtrasLiberadas[data]?.[horario] || 0);
    const total = Math.max(0, linhasDoHorario(horario, e.horariosPadrao) + extras);
    return sequenciaLivre(ocupadas, Math.min(total, POSICAO_MAXIMA + 1), linhasPublicas(adultos));
}

/**
 * Uso interno do servidor, na pré-verificação. Não expor `posicoes`.
 * @returns {{situacao: string, posicoes: number[]|null}}
 */
export function planejarReservaPublica(entrada, horario) {
    const e = ehObjeto(entrada) ? entrada : {};
    const situacao = situacaoDoPedido(e);
    if (situacao !== 'ok') return { situacao, posicoes: null };
    if (!e.config.horarios.includes(horario)) return { situacao: 'fora_da_configuracao', posicoes: null };
    const posicoes = posicoesNoHorario(e, horario);
    return { situacao: posicoes ? 'ok' : 'indisponivel', posicoes };
}

/**
 * Nova verificação feita depois do pagamento verificado (RO-13, P3). O servidor a executa sob o
 * lock da data; uso interno. Nunca lança e distingue, em `situacao` e `motivo`:
 * - 'ok' (motivo null): há linhas livres;
 * - 'indisponivel' com motivo 'capacidade' (nenhuma sequência livre) ou 'antecedencia' (prazo mínimo vencido):
 *   indisponibilidade comercial comprovada;
 * - qualquer outra situação do pedido ('desativado', 'fora_do_periodo', 'atendimento_manual',
 *   'dados_invalidos', 'fora_da_configuracao') com motivo 'regra_comercial': o pedido já não vale;
 * - 'falha_tecnica' com motivo 'tecnica' e `causa` ('configuracao' | 'relogio' | 'fontes' | 'entrada'):
 *   configuração, relógio ou fontes inválidos ou incompletos. Isso NÃO prova indisponibilidade:
 *   quem chama não deve confirmar a reserva, nem estornar, nem perder o pagamento verificado.
 * @returns {{situacao: string, posicoes: number[]|null, motivo: string|null, causa?: string}}
 */
export function revalidarReservaPublica(entrada, horario) {
    const tecnica = causa => ({ situacao: 'falha_tecnica', posicoes: null, motivo: 'tecnica', causa });
    try {
        if (!ehObjeto(entrada)) return tecnica('entrada');
        const { situacao, causa } = diagnosticar(entrada);
        if (causa) return tecnica(causa);
        if (situacao !== 'ok') return { situacao, posicoes: null, motivo: 'regra_comercial' };
        if (!entrada.config.horarios.includes(horario)) return { situacao: 'fora_da_configuracao', posicoes: null, motivo: 'regra_comercial' };
        if (!antecedenciaSuficiente(entrada, horario)) return { situacao: 'indisponivel', posicoes: null, motivo: 'antecedencia' };
        const posicoes = posicoesNoHorario(entrada, horario);
        return posicoes ? { situacao: 'ok', posicoes, motivo: null } : { situacao: 'indisponivel', posicoes: null, motivo: 'capacidade' };
    } catch {
        return tecnica('entrada');
    }
}

/**
 * Resposta pública. Nenhum dado de reservas ou clientes sai daqui.
 *
 * @param {Object} entrada - config, data, adultos, criancas, agora (Date) e as fontes internas
 *   da data: reservas, horariosPadrao, linhasExtras, bloqueiosSemanais, semeada,
 *   configCarregada.
 * @returns {{situacao: string, data: string|null, horarios: Array<{horario: string, disponivel: boolean}>, garantida: false}}
 */
export function consultarDisponibilidadePublica(entrada) {
    const e = ehObjeto(entrada) ? entrada : {};
    const situacao = situacaoDoPedido(e);
    const horarios = situacao !== 'ok' ? [] : [...e.config.horarios].sort()
        .map(horario => ({ horario, disponivel: posicoesNoHorario(e, horario) !== null }));
    return { situacao, data: ehData(e.data) ? e.data : null, horarios, garantida: false };
}
