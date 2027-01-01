/**
 * Acompanha uma intenção de pagamento já criada (RO-13): não existe reserva até o pagamento ser
 * verificado e a disponibilidade, conferida de novo no servidor. Toda mudança de situação vem de uma
 * resposta do servidor; a página não tem prazo nem cronômetro e não separa mesa.
 *
 * Cada intenção aberta é uma sessão com o próprio estado (operação em andamento, consulta em curso,
 * tentativa de pagamento). Uma operação assíncrona guarda a sessão que a iniciou e, ao terminar, só
 * mexe na tela se essa ainda for a sessão atual.
 */
import { telaDaReserva, NOME_PAGAMENTO, NOME_METODO } from './acompanhamento.js';
import { visaoValida, transicaoValida, esperadoDe } from './validacao.js';
import { AVISOS_ANTES_DO_PAGAMENTO } from '../../../js/core/contratoReservaPublica.js';

const SEM_CONSULTA = 'Não foi possível conferir a situação agora. Isso não muda a reserva.';
/** Quanto mais devagar se confere uma intenção que já não está em andamento (confirmada ou sem reserva). */
const FATOR_ENCERRADA = 5;
/** Recusas do servidor que não são falha: a tela explica e nada foi cobrado. */
const RECUSAS = {
    aviso_obrigatorio: 'Confirme que leu os avisos antes de pagar.',
    metodo_invalido: 'Escolha cartão de crédito ou PIX.',
    indisponivel: 'Este horário deixou de estar disponível antes do pagamento. Nenhuma cobrança foi feita; escolha outro horário.',
    nao_permitido: 'Já existe um pagamento em andamento ou aprovado. Não pague de novo: confira a situação.',
    tentativa_invalida: 'Não foi possível identificar o pedido. Tente novamente.'
};

/** Identificador aleatório de 128 bits; getRandomValues funciona também fora de HTTPS. */
export const identidadeAleatoria = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');

export function criarTelaDaReserva(documento, {
    pagamento, comLimite, agora, passoMs, intervaloMs, formatar, aoMudar, aoReiniciar, gerarTentativa = identidadeAleatoria
}) {
    const $ = id => documento.getElementById(id);
    const janela = documento.defaultView;
    /** { chave, reserva, esperado, enviado, aplicado, ocupado, consultando, ultimaConsulta, timer, tentativa, semHorario } */
    let sessao = null;

    // Sem o documento (página descarregada) a sessão não existe mais: respostas tardias não tocam em nada.
    const viva = s => s !== null && sessao === s && $('acompanhamento') !== null;
    const metodoEscolhido = () => documento.querySelector('#metodos input:checked')?.value ?? null;
    const avisar = (s, texto) => { if (viva(s)) $('aviso-operacao').textContent = texto; };
    const encerrar = () => {
        if (sessao) janela.clearInterval(sessao.timer);
        sessao = null;
    };
    $('avisos-pagamento').replaceChildren(...AVISOS_ANTES_DO_PAGAMENTO.map(texto => Object.assign(documento.createElement('li'), { textContent: texto })));

    function desenhar() {
        const { reserva } = sessao;
        const tela = telaDaReserva(reserva);
        $('acompanhamento').dataset.estado = reserva.estado;
        $('acompanhamento').dataset.pagamento = reserva.pagamento.situacao;
        $('titulo-acompanhamento').textContent = tela.titulo;
        if ($('situacao-texto').textContent !== tela.texto) $('situacao-texto').textContent = tela.texto;
        $('ocorrencias').replaceChildren(...tela.ocorrencias.map(texto => {
            const item = documento.createElement('li');
            item.textContent = texto;
            return item;
        }));
        const { situacao, metodo } = reserva.pagamento;
        const nome = metodo ? `${NOME_METODO[metodo]}, ${NOME_PAGAMENTO[situacao].toLowerCase()}` : NOME_PAGAMENTO[situacao];
        const valores = { id: reserva.id, ...formatar(reserva), pagamento: nome };
        for (const [campo, valor] of Object.entries(valores)) $('res-' + campo).textContent = valor;
        const pagavel = tela.podePagar && !sessao.semHorario;
        const inicial = situacao === 'nenhum' && !sessao.tentativa && !sessao.semHorario;
        $('fase').textContent = pagavel ? 'Etapa 4 de 4 · Pagamento' : 'Acompanhamento do pedido';
        $('atualizar-situacao').hidden = inicial;
        $('pagamento-form').hidden = !pagavel;
        $('pagar').hidden = !pagavel;
        $('pagar').disabled = !pagavel || sessao.ocupado || !$('aviso-ciente').checked || metodoEscolhido() === null;
        $('atendimento').hidden = !tela.comAtendimento;
        // Histórico financeiro: só quando houve mais de uma situação (ex.: pendente, aprovado, estornado).
        const historico = (reserva.historico ?? []).map(h => NOME_PAGAMENTO[h]);
        $('historico-pagamento').hidden = historico.length < 2;
        $('historico-pagamento').textContent = historico.length < 2 ? '' : `Histórico do pagamento: ${historico.join(', ')}.`;
        // Com pagamento aprovado ainda sem decisão, não se abre outra reserva: a atual precisa ser resolvida.
        $('nova-reserva').hidden = !((reserva.estado !== 'aberta' && reserva.estado !== 'pago_a_processar') || sessao.semHorario);
    }

    /**
     * Aplica a resposta só se for da sessão atual, do pedido mais recente já respondido, da mesma intenção
     * (identidade, data, horário, grupo e sinal) e coerente com o que já se sabia: a situação só avança.
     */
    function aplicar(atual, numero, resposta) {
        if (!viva(atual) || numero < atual.aplicado) return;
        const nova = resposta?.intencao;
        if (!visaoValida(nova, atual.esperado) || !transicaoValida(atual.reserva, nova)) throw new Error('Resposta inválida');
        atual.aplicado = numero;
        atual.reserva = nova;
        desenhar();
        aoMudar(nova);
    }

    async function pedir(atual, operacao, ...argumentos) {
        const numero = ++atual.enviado;
        const resposta = await comLimite(() => pagamento[operacao](atual.chave, ...argumentos));
        const recusa = RECUSAS[resposta?.situacao];
        if (resposta?.situacao !== 'ok' && !recusa) throw new Error('Resposta inválida');
        if (resposta.situacao === 'ok' || resposta.intencao) aplicar(atual, numero, resposta);
        if (operacao === 'consultar' && resposta.situacao !== 'ok') throw new Error('Consulta sem intenção');
        if (recusa && viva(atual)) {
            if (resposta.situacao === 'indisponivel') atual.semHorario = true;
            avisar(atual, recusa);
            desenhar();
        }
    }

    async function atualizarSituacao(atual = sessao) {
        if (!viva(atual)) return;
        atual.consultando = true;
        atual.ultimaConsulta = agora();
        try {
            await pedir(atual, 'consultar');
            if (viva(atual) && $('aviso-operacao').textContent === SEM_CONSULTA) avisar(atual, '');
            return viva(atual);
        } catch {
            avisar(atual, SEM_CONSULTA);
            return false;
        } finally {
            atual.consultando = false;
        }
    }

    /** Uma operação por vez; sem resposta, consulta antes de qualquer nova tentativa. */
    async function solicitarPagamento(metodo) {
        const atual = sessao;
        if (!atual || atual.ocupado) return;
        atual.ocupado = true;
        avisar(atual, '');
        desenhar();
        try {
            const anterior = atual.reserva;
            if (!atual.tentativa) {
                const { data, horario, adultos, criancas } = anterior;
                let previa;
                try {
                    previa = await comLimite(() => pagamento.preVerificar({ data, horario, adultos, criancas }));
                } catch {
                    avisar(atual, 'Não foi possível conferir o horário. Tente consultar novamente.');
                    return;
                }
                if (!viva(atual) || atual.reserva !== anterior || metodoEscolhido() !== metodo || !$('aviso-ciente').checked) return;
                if (previa?.situacao === 'indisponivel') {
                    atual.semHorario = true;
                    avisar(atual, RECUSAS.indisponivel);
                    return;
                }
                if (previa?.situacao !== 'ok' || previa.disponivel !== true || previa.garantida !== false
                    || JSON.stringify(previa.avisos) !== JSON.stringify(AVISOS_ANTES_DO_PAGAMENTO)) {
                    avisar(atual, 'Não foi possível validar o horário e os avisos. Confira o pedido com o atendimento.');
                    return;
                }
                atual.tentativa = { id: gerarTentativa(), cobrancasAntes: anterior.pagamento.quantidade, metodo };
            }
            if (atual.tentativa.metodo !== metodo) {
                avisar(atual, 'Confira a situação antes de mudar a forma de pagamento.');
                return;
            }
            await pedir(atual, 'pagar', atual.tentativa.id, { metodo, avisoCiente: true });
        } catch {
            avisar(atual, 'Não recebemos a resposta. Isso não significa que o pagamento falhou. Confira a situação antes de repetir.');
            await atualizarSituacao(atual);
        } finally {
            atual.ocupado = false;
            if (viva(atual)) desenhar();
        }
    }

    /**
     * Enquanto a sessão estiver ativa e houver cobrança, a página continua conferindo o servidor: um estorno,
     * um pagamento em duplicidade ou uma reversão podem chegar depois da confirmação. Uma intenção que
     * não está mais em andamento (reserva confirmada, sem reserva) é conferida mais devagar. Nenhuma
     * alteração financeira desfaz sozinha uma reserva confirmada; a tela só mostra o que o servidor informa.
     */
    /** Conferência automática (temporizador, volta à aba): não empilha consultas na mesma sessão. */
    const conferirSeLivre = (atual = sessao) => { if (viva(atual) && !atual.consultando) atualizarSituacao(atual); };

    function passo(atual) {
        if (!viva(atual)) return;
        const { pagamento: { situacao, quantidade }, estado } = atual.reserva;
        if (quantidade === 0) return;
        const emAndamento = situacao === 'pendente' || estado === 'pago_a_processar';
        const espera = emAndamento ? intervaloMs : intervaloMs * FATOR_ENCERRADA;
        if (agora() - atual.ultimaConsulta >= espera) conferirSeLivre(atual);
    }

    for (const controle of [$('aviso-ciente'), ...documento.querySelectorAll('#metodos input')]) {
        controle.addEventListener('change', () => { if (sessao) desenhar(); });
    }
    $('pagar').addEventListener('click', () => {
        if (!sessao || $('pagar').disabled || $('pagar').hidden) return;
        const atual = sessao;
        const { situacao, quantidade } = atual.reserva.pagamento;
        // Cada clique do visitante é uma tentativa. Repetir sem saber o resultado reaproveita a identidade,
        // para o servidor não cobrar duas vezes; só uma recusa dessa tentativa permite uma nova.
        if (atual.tentativa && situacao === 'recusado' && quantidade > atual.tentativa.cobrancasAntes) atual.tentativa = null;
        solicitarPagamento(metodoEscolhido());
    });
    $('atualizar-situacao').addEventListener('click', () => { avisar(sessao, ''); atualizarSituacao(); });
    $('nova-reserva').addEventListener('click', () => {
        encerrar();
        $('acompanhamento').hidden = true;
        aoMudar(null);
        aoReiniciar();
    });
    documento.addEventListener('visibilitychange', () => { if (documento.visibilityState !== 'hidden') conferirSeLivre(); });
    janela.addEventListener('pageshow', () => conferirSeLivre());
    // Recarregar apaga a demonstração (nada é guardado): o navegador pergunta enquanto há pagamento em andamento, aprovado e não processado ou estorno a acompanhar.
    janela.addEventListener('beforeunload', evento => {
        const r = sessao?.reserva;
        if (r && (r.pagamento.situacao === 'pendente' || r.estado === 'pago_a_processar' || r.estorno === 'manual_pendente')) evento.preventDefault();
    });

    return Object.freeze({
        abrir(chave, reserva) {
            if (!visaoValida(reserva)) throw new Error('Resposta inválida');
            encerrar();
            const atual = {
                chave, reserva, esperado: esperadoDe(reserva), enviado: 0, aplicado: 0, ocupado: false, consultando: false,
                ultimaConsulta: agora(), timer: null, tentativa: null, semHorario: false
            };
            sessao = atual;
            avisar(atual, '');
            $('aviso-ciente').checked = false;
            for (const radio of documento.querySelectorAll('#metodos input')) radio.checked = false;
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
