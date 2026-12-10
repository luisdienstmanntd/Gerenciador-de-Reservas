/**
 * Acompanha uma reserva temporária já criada. Toda mudança de situação vem de uma resposta
 * do servidor; o relógio da página só informa e pede para conferir.
 */
import { telaDaReserva, restanteMs, relogio, NOME_PAGAMENTO } from './acompanhamento.js';
import { visaoValida } from './validacao.js';

const SEM_CONSULTA = 'Não foi possível conferir a situação agora. Isso não muda a reserva.';

export function criarTelaDaReserva(documento, { pagamento, comLimite, agora, passoMs, intervaloMs, formatar, aoMudar, aoReiniciar }) {
    const $ = id => documento.getElementById(id);
    const janela = documento.defaultView;
    let sessao = null;      // { chave, reserva, desvio, enviado, aplicado }
    let timer = null;
    let ocupado = false;
    let confirmando = false;
    let consultando = false;
    let ultimaConsulta = 0;

    const aguardando = () => sessao?.reserva.estado === 'aguardando_pagamento';
    const restante = () => restanteMs(sessao.reserva, sessao.desvio, agora());
    const avisar = texto => { $('aviso-operacao').textContent = texto; };

    function desenharContagem() {
        const ms = restante();
        $('contagem').textContent = relogio(ms);
        $('pagar').disabled = ocupado || !telaDaReserva(sessao.reserva).podePagar || ms === 0;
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
        confirmando = confirmando && tela.podeDesistir;
        $('pagar').hidden = !tela.aguardando;
        $('desistir').hidden = !tela.podeDesistir || confirmando;
        $('desistir').disabled = ocupado;
        $('confirmar-desistencia').hidden = !confirmando;
        $('desistir-sim').disabled = ocupado;
        $('nova-reserva').hidden = aguardando();
        desenharContagem();
    }

    /** Aplica a resposta só se ela for do pedido mais recente já respondido. */
    function aplicar(atual, numero, resposta) {
        if (sessao !== atual || numero < atual.aplicado) return;
        if (!visaoValida(resposta?.reserva)) throw new Error('Resposta inválida');
        atual.aplicado = numero;
        atual.reserva = resposta.reserva;
        atual.desvio = Date.parse(resposta.reserva.agoraServidor) - agora();
        desenhar();
        aoMudar(resposta.reserva);
    }

    async function pedir(operacao) {
        const atual = sessao;
        const numero = ++atual.enviado;
        aplicar(atual, numero, await comLimite(() => pagamento[operacao](atual.chave)));
    }

    async function atualizarSituacao() {
        if (!sessao) return;
        consultando = true;
        ultimaConsulta = agora();
        try {
            await pedir('consultar');
            if ($('aviso-operacao').textContent === SEM_CONSULTA) avisar('');
        } catch {
            avisar(SEM_CONSULTA);
        } finally {
            consultando = false;
        }
    }

    /** Uma operação por vez; sem resposta, consulta antes de qualquer nova tentativa. */
    async function executar(operacao, semResposta) {
        if (ocupado || !sessao) return;
        ocupado = true;
        avisar('');
        desenhar();
        try {
            await pedir(operacao);
        } catch {
            avisar(semResposta);
            await atualizarSituacao();
        } finally {
            ocupado = false;
            if (sessao) desenhar();
        }
    }

    function passo() {
        if (!sessao) return;
        const vencido = aguardando() && restante() === 0;
        if (aguardando()) desenharContagem();
        const acompanhar = aguardando() || sessao.reserva.pagamento.situacao === 'pendente';
        // Com o prazo vencido na tela, insiste mais, mas sem consultar a cada passo.
        const espera = vencido ? Math.min(intervaloMs, 2000) : intervaloMs;
        if (!consultando && acompanhar && agora() - ultimaConsulta >= espera) atualizarSituacao();
    }

    $('pagar').addEventListener('click', () => {
        if (!$('pagar').disabled) executar('pagar', 'Não recebemos a resposta. Isso não significa que o pagamento falhou. Confira a situação antes de repetir.');
    });
    $('atualizar-situacao').addEventListener('click', () => { avisar(''); atualizarSituacao(); });
    $('desistir').addEventListener('click', () => { confirmando = true; desenhar(); $('manter').focus(); });
    $('manter').addEventListener('click', () => { confirmando = false; desenhar(); $('desistir').focus(); });
    $('desistir-sim').addEventListener('click', async () => {
        await executar('desistir', 'Não recebemos a resposta da desistência. Confira a situação.');
        if (sessao && !aguardando()) $('titulo-acompanhamento').focus();
    });
    $('nova-reserva').addEventListener('click', () => {
        sessao = null;
        janela.clearInterval(timer);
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
            sessao = { chave, reserva, desvio: Date.parse(reserva.agoraServidor) - agora(), enviado: 0, aplicado: 0 };
            ocupado = confirmando = consultando = false;
            ultimaConsulta = agora();
            avisar('');
            $('acompanhamento').hidden = false;
            desenhar();
            janela.clearInterval(timer);
            timer = janela.setInterval(passo, passoMs);
            aoMudar(reserva);
            $('titulo-acompanhamento').focus();
        },
        atualizarSituacao,
        chaveAtual: () => sessao?.chave ?? null,
        reservaAtual: () => sessao?.reserva ?? null
    });
}
