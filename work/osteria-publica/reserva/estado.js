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
    envio: 'parado',   // parado | conferindo | concluido
    aviso: null        // horario_perdido | falha_conferencia
});

const livre = (horarios, horario) => horarios.some(h => h.horario === horario && h.disponivel);

/** Mudar data ou pessoas descarta a consulta e o horário escolhido. */
export function alterarMesa(e, campo, valor) {
    if (e.mesa[campo] === valor) return e;
    return { ...e, mesa: { ...e.mesa, [campo]: valor }, consulta: consultaParada(e.consulta.numero + 1), horario: null, envio: 'parado', aviso: null };
}

/** O número identifica o pedido: resposta de pedido antigo é ignorada. */
export function iniciarConsulta(e) {
    if (e.consulta.status === 'carregando') return e;
    return { ...e, consulta: { ...consultaParada(e.consulta.numero + 1), status: 'carregando' }, aviso: null };
}

const pendente = (e, numero) => e.consulta.numero === numero && e.consulta.status === 'carregando';

export function receberConsulta(e, numero, resposta) {
    if (!pendente(e, numero)) return e;
    const { situacao, horarios } = resposta;
    return {
        ...e,
        consulta: { numero, status: 'pronta', situacao, horarios },
        horario: situacao === 'ok' && livre(horarios, e.horario) ? e.horario : null
    };
}

export function falharConsulta(e, numero) {
    return pendente(e, numero) ? { ...e, consulta: { ...consultaParada(numero), status: 'falha' }, horario: null } : e;
}

export function escolherHorario(e, horario) {
    const { status, situacao, horarios } = e.consulta;
    return status === 'pronta' && situacao === 'ok' && livre(horarios, horario) ? { ...e, horario } : e;
}

export function alterarCliente(e, campo, valor) {
    return { ...e, cliente: { ...e.cliente, [campo]: valor }, envio: 'parado' };
}

export function podeIr(e, etapa) {
    if (etapa === 'mesa') return true;
    if (!e.horario) return false;
    return etapa === 'dados' || (etapa === 'revisao' && normalizarDadosCliente(e.cliente).valido);
}

export function irPara(e, etapa) {
    return podeIr(e, etapa) ? { ...e, etapa, envio: 'parado', aviso: null } : e;
}

/** Antes de concluir, a disponibilidade é conferida de novo. Um clique por vez. */
export function iniciarConferencia(e) {
    if (e.etapa !== 'revisao' || e.envio !== 'parado') return e;
    return { ...e, envio: 'conferindo', aviso: null, consulta: { ...e.consulta, numero: e.consulta.numero + 1 } };
}

const conferindo = (e, numero) => e.envio === 'conferindo' && e.consulta.numero === numero;

export function concluirConferencia(e, numero, resposta) {
    if (!conferindo(e, numero)) return e;
    const { situacao, horarios } = resposta;
    if (situacao === 'ok' && livre(horarios, e.horario)) return { ...e, envio: 'concluido' };
    return {
        ...e, etapa: 'mesa', envio: 'parado', horario: null, aviso: 'horario_perdido',
        consulta: { numero, status: 'pronta', situacao, horarios }
    };
}

export function falharConferencia(e, numero) {
    return conferindo(e, numero) ? { ...e, envio: 'parado', aviso: 'falha_conferencia' } : e;
}
