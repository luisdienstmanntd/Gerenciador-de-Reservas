/**
 * Acompanha uma reserva temporária já criada. Toda mudança de situação vem de uma resposta
 * do servidor; o relógio da página só informa e pede para conferir.
 *
 * Cada reserva aberta é uma sessão com o próprio estado (operação em andamento, consulta em curso,
 * confirmação de desistência, relógio, tentativa de pagamento). Uma operação assíncrona guarda a
 * sessão que a iniciou e, ao terminar, só mexe na tela se essa ainda for a sessão atual.
 */
import { telaDaReserva, restanteMs, relogio, NOME_PAGAMENTO } from './acompanhamento.js';
import { visaoValida, transicaoValida, esperadoDe } from './validacao.js';

const SEM_CONSULTA = 'Não foi possível conferir a situação agora. Isso não muda a reserva.';
/** Quanto mais devagar se confere uma reserva já encerrada, que só espera aviso tardio do provedor. */
const FATOR_ENCERRADA = 5;

/** Identificador aleatório de 128 bits; getRandomValues funciona também fora de HTTPS. */
export const identidadeAleatoria = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function criarTelaDaReserva(documento, {
    pagamento, comLimite, agora, passoMs, intervaloMs, formatar, aoMudar, aoReiniciar, gerarTentativa = identidadeAleatoria
}) {
    const $ = id => documento.getElementById(id);
    const janela = documento.defaultView;
    /** { chave, reserva, esperado, desvio, enviado, aplicado, ocupado, confirmando, consultando, ultimaConsulta, timer, tentativa } */
    let sessao = null;

    const viva = s => s !== null && sessao === s;
    const aguardando = () => sessao?.reserva.estado === 'aguardando_pagamento';
    const restante = () => restanteMs(sessao.reserva, sessao.desvio, agora());
    const avisar = (s, texto) => { if (viva(s)) $('aviso-operacao').textContent = texto; };
    const encerrar = () => {
        if (sessao) janela.clearInterval(sessao.timer);
        sessao = null;
    };

    function desenharContagem() {
        const ms = restante();
        $('contagem').textContent = relogio(ms);
        $('pagar').disabled = sessao.ocupado || !telaDaReserva(sessao.reserva).podePagar || ms === 0;
    }

    function desenhar() {
        const { reserva } = sessao;
        const tela = telaDaReserva(reserva);
        $('titulo-acompanhamento').textContent = tela.titulo;
        if ($('situacao-texto').textContent !== tela.texto) $('situacao-texto').textContent = tela.texto;
        $('prazo-bloco').hidden = !tela.aguardando;
        $('ocorrencias').replaceChildren(...tela.ocorrencias.map(texto => {
            const item = documento.createElement('li');
            item.textContent = texto;
            return item;
        }));
        const valores = { id: reserva.id, ...formatar(reserva), pagamento: NOME_PAGAMENTO[reserva.pagamento.situacao] };
        for (const [campo, valor] of Object.entries(valores)) $('res-' + campo).textContent = valor;
        sessao.confirmando = sessao.confirmando && tela.podeDesistir;
        $('pagar').hidden = !tela.aguardando;
        $('desistir').hidden = !tela.podeDesistir || sessao.confirmando;
        $('desistir').disabled = sessao.ocupado;
        $('confirmar-desistencia').hidden = !sessao.confirmando;
        $('desistir-sim').disabled = sessao.ocupado;
        $('nova-reserva').hidden = aguardando();
        desenharContagem();
    }

    /**
     * Aplica a resposta só se for da sessão atual, do pedido mais recente já respondido, da mesma reserva
     * (identidade, data, horário, grupo e sinal) e coerente com o que já se sabia: a reserva só avança.
     */
    function aplicar(atual, numero, resposta) {
        if (!viva(atual) || numero < atual.aplicado) return;
        const nova = resposta?.reserva;
        if (!visaoValida(nova, atual.esperado) || !transicaoValida(atual.reserva, nova)) throw new Error('Resposta inválida');
        atual.aplicado = numero;
        atual.reserva = nova;
        atual.desvio = Date.parse(nova.agoraServidor) - agora();
        desenhar();
        aoMudar(nova);
    }

    async function pedir(atual, operacao, ...argumentos) {
        const numero = ++atual.enviado;
        aplicar(atual, numero, await comLimite(() => pagamento[operacao](atual.chave, ...argumentos)));
    }

    async function atualizarSituacao(atual = sessao) {
        if (!viva(atual)) return;
        atual.consultando = true;
        atual.ultimaConsulta = agora();
        try {
            await pedir(atual, 'consultar');
            if (viva(atual) && $('aviso-operacao').textContent === SEM_CONSULTA) avisar(atual, '');
        } catch {
            avisar(atual, SEM_CONSULTA);
        } finally {
            atual.consultando = false;
        }
    }

    /** Uma operação por vez; sem resposta, consulta antes de qualquer nova tentativa. */
    async function executar(operacao, semResposta, ...argumentos) {
        const atual = sessao;
        if (!atual || atual.ocupado) return;
        atual.ocupado = true;
        avisar(atual, '');
        desenhar();
        try {
            await pedir(atual, operacao, ...argumentos);
        } catch {
            avisar(atual, semResposta);
            await atualizarSituacao(atual);
        } finally {
            atual.ocupado = false;
            if (viva(atual)) desenhar();
        }
    }

    function passo(atual) {
        if (!viva(atual)) return;
        const { estado, pagamento: { situacao, quantidade } } = atual.reserva;
        const vencido = aguardando() && restante() === 0;
        if (aguardando()) desenharContagem();
        const emAndamento = aguardando() || situacao === 'pendente';
        // Encerrada, mas com cobrança já feita: ainda pode chegar aprovação tardia ou conciliação.
        const tardia = !emAndamento && estado !== 'confirmada' && quantidade > 0;
        // Com o prazo vencido na tela, insiste mais, mas sem consultar a cada passo.
        const espera = tardia ? intervaloMs * FATOR_ENCERRADA : vencido ? Math.min(intervaloMs, 2000) : intervaloMs;
        if (!atual.consultando && (emAndamento || tardia) && agora() - atual.ultimaConsulta >= espera) atualizarSituacao(atual);
    }

    $('pagar').addEventListener('click', () => {
        if ($('pagar').disabled) return;
        const atual = sessao;
        const { situacao, quantidade } = atual.reserva.pagamento;
        // Cada clique do visitante é uma tentativa. Repetir sem saber o resultado reaproveita a identidade,
        // para o servidor não cobrar duas vezes; só uma recusa dessa tentativa permite uma nova.
        if (atual.tentativa && situacao === 'recusado' && quantidade > atual.tentativa.cobrancasAntes) atual.tentativa = null;
        atual.tentativa ??= { id: gerarTentativa(), cobrancasAntes: quantidade };
        executar('pagar', 'Não recebemos a resposta. Isso não significa que o pagamento falhou. Confira a situação antes de repetir.', atual.tentativa.id);
    });
    $('atualizar-situacao').addEventListener('click', () => { avisar(sessao, ''); atualizarSituacao(); });
    $('desistir').addEventListener('click', () => { sessao.confirmando = true; desenhar(); $('manter').focus(); });
    $('manter').addEventListener('click', () => { sessao.confirmando = false; desenhar(); $('desistir').focus(); });
    $('desistir-sim').addEventListener('click', async () => {
        const atual = sessao;
        await executar('desistir', 'Não recebemos a resposta da desistência. Confira a situação.');
        if (viva(atual) && !aguardando()) $('titulo-acompanhamento').focus();
    });
    $('nova-reserva').addEventListener('click', () => {
        encerrar();
        $('acompanhamento').hidden = true;
        aoMudar(null);
        aoReiniciar();
    });
    documento.addEventListener('visibilitychange', () => { if (documento.visibilityState !== 'hidden') atualizarSituacao(); });
    janela.addEventListener('pageshow', () => atualizarSituacao());
    // Recarregar apaga a demonstração (nada é guardado): o navegador pergunta antes.
    janela.addEventListener('beforeunload', evento => { if (aguardando()) evento.preventDefault(); });

    return Object.freeze({
        abrir(chave, reserva) {
            if (!visaoValida(reserva)) throw new Error('Resposta inválida');
            encerrar();
            const atual = {
                chave, reserva, esperado: esperadoDe(reserva), desvio: Date.parse(reserva.agoraServidor) - agora(),
                enviado: 0, aplicado: 0, ocupado: false, confirmando: false, consultando: false,
                ultimaConsulta: agora(), timer: null, tentativa: null
            };
            sessao = atual;
            avisar(atual, '');
            $('acompanhamento').hidden = false;
            desenhar();
            atual.timer = janela.setInterval(() => passo(atual), passoMs);
            aoMudar(reserva);
            $('titulo-acompanhamento').focus();
        },
        atualizarSituacao: () => atualizarSituacao(),
        chaveAtual: () => sessao?.chave ?? null,
        reservaAtual: () => sessao?.reserva ?? null
    });
}
