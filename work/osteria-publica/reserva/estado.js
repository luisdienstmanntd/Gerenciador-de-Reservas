/**
 * Estado do formulário de reserva. Funções puras: sem DOM, rede ou armazenamento.
 * Nada é persistido; ao recarregar a página, os dados somem.
 */
import { normalizarDadosCliente } from '../../../js/core/contratoReservaPublica.js';

export const ETAPAS = Object.freeze(['mesa', 'dados', 'revisao']);

const consultaParada = numero => ({ numero, status: 'parada', situacao: null, horarios: [] });

export const estadoInicial = () => ({
    etapa: 'mesa',
    mesa: { data: '', adultos: 2, criancas: 0 },
    consulta: consultaParada(0),
    horario: null,
    cliente: { nomeCompleto: '', whatsapp: '', email: '', observacoes: '' },
    envio: 'parado',   // parado | conferindo | processando
    // Identidade da tentativa. `numero` distingue cada execução (respostas de uma anterior
    // são ignoradas). `chave` identifica o pedido: repetir o mesmo pedido mantém a chave,
    // mudar mesa, horário ou dados descarta (idempotência no servidor).
    tentativa: { numero: 0, chave: null },
    aviso: null        // horario_perdido | falha_conferencia
});

const livre = (horarios, horario) => horarios.some(h => h.horario === horario && h.disponivel);

const novoPedido = e => ({ ...e.tentativa, chave: null });

/** Mudar data ou pessoas descarta a consulta e o horário escolhido. */
export function alterarMesa(e, campo, valor) {
    if (e.mesa[campo] === valor) return e;
    return { ...e, mesa: { ...e.mesa, [campo]: valor }, consulta: consultaParada(e.consulta.numero + 1), horario: null, envio: 'parado', aviso: null, tentativa: novoPedido(e) };
}

/** O número identifica o pedido: resposta de pedido antigo é ignorada. */
export function iniciarConsulta(e) {
    if (e.consulta.status === 'carregando') return e;
    return { ...e, consulta: { ...consultaParada(e.consulta.numero + 1), status: 'carregando' }, envio: 'parado', aviso: null };
}

const pendente = (e, numero) => e.consulta.numero === numero && e.consulta.status === 'carregando';

export function receberConsulta(e, numero, resposta) {
    if (!pendente(e, numero)) return e;
    const { situacao, horarios } = resposta;
    const mantido = situacao === 'ok' && livre(horarios, e.horario);
    return {
        ...e,
        consulta: { numero, status: 'pronta', situacao, horarios },
        horario: mantido ? e.horario : null,
        tentativa: mantido ? e.tentativa : novoPedido(e)
    };
}

export function falharConsulta(e, numero) {
    return pendente(e, numero) ? { ...e, consulta: { ...consultaParada(numero), status: 'falha' }, horario: null } : e;
}

export function escolherHorario(e, horario) {
    const { status, situacao, horarios } = e.consulta;
    if (status !== 'pronta' || situacao !== 'ok' || !livre(horarios, horario)) return e;
    return { ...e, horario, tentativa: horario === e.horario ? e.tentativa : novoPedido(e) };
}

export function alterarCliente(e, campo, valor) {
    if (e.cliente[campo] === valor) return e;
    return { ...e, cliente: { ...e.cliente, [campo]: valor }, envio: 'parado', tentativa: novoPedido(e) };
}

/** Só vale um horário confirmado pela consulta atual: nada avança enquanto outra roda. */
const horarioValido = ({ consulta, horario }) => consulta.status === 'pronta' && consulta.situacao === 'ok'
    && livre(consulta.horarios, horario);

export function podeIr(e, etapa) {
    if (etapa === 'mesa') return true;
    if (!horarioValido(e)) return false;
    return etapa === 'dados' || (etapa === 'revisao' && normalizarDadosCliente(e.cliente).valido);
}

export function irPara(e, etapa) {
    return podeIr(e, etapa) ? { ...e, etapa, envio: 'parado', aviso: null } : e;
}

/** Pré-verificação antes do pagamento: a disponibilidade é conferida de novo (informativa, sem reter nada). Um clique por vez. */
export function iniciarConferencia(e, gerarChave) {
    if (e.etapa !== 'revisao' || e.envio !== 'parado' || !podeIr(e, 'revisao')) return e;
    const tentativa = { numero: e.tentativa.numero + 1, chave: e.tentativa.chave ?? gerarChave() };
    return { ...e, envio: 'conferindo', aviso: null, tentativa };
}

/** A tentativa só continua se for a última e não tiver sido abandonada. */
export const tentativaVigente = (e, numero) => e.tentativa.numero === numero
    && (e.envio === 'conferindo' || e.envio === 'processando');

export function concluirConferencia(e, numero, resposta) {
    if (!tentativaVigente(e, numero) || e.envio !== 'conferindo') return e;
    const { situacao, horarios } = resposta;
    if (situacao === 'ok' && livre(horarios, e.horario)) return { ...e, envio: 'processando' };
    return {
        ...e, etapa: 'mesa', envio: 'parado', horario: null, aviso: 'horario_perdido', tentativa: novoPedido(e),
        consulta: { numero: e.consulta.numero, status: 'pronta', situacao, horarios }
    };
}

/** O servidor informou que o horário já não está disponível: nenhuma intenção foi criada; é preciso consultar de novo. */
export function perderHorario(e, numero) {
    if (!tentativaVigente(e, numero)) return e;
    return {
        ...e, etapa: 'mesa', envio: 'parado', horario: null, aviso: 'horario_perdido', tentativa: novoPedido(e),
        consulta: consultaParada(e.consulta.numero + 1)
    };
}

export const descartarPedido = e => ({ ...e, tentativa: novoPedido(e) });

/** Depois de uma reserva ou pagamento encerrado: mantém mesa e dados, esquece horário e chave. */
export function novaReserva(e) {
    return {
        ...e, etapa: 'mesa', envio: 'parado', aviso: null, horario: null,
        consulta: consultaParada(e.consulta.numero + 1), tentativa: novoPedido(e)
    };
}

export function falharConferencia(e, numero) {
    return tentativaVigente(e, numero) ? { ...e, envio: 'parado', aviso: 'falha_conferencia' } : e;
}
