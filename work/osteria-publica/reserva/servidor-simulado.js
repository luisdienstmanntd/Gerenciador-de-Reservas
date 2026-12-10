/**
 * Faz o papel do futuro servidor de reservas e do provedor de pagamento, só em memória.
 * É ele, e não o navegador, que decide se há linha, quando o prazo venceu e se a reserva
 * está confirmada. Recarregar a página apaga tudo.
 *
 * `disponibilidade` e `pagamento` são o que a futura API oferecerá à página.
 * `controles` existe apenas na demonstração: faz o papel do provedor e do relógio.
 */
import {
    normalizarDadosCliente, criarReservaTemporaria, expirarSeVencida,
    cancelarAntesDoPagamento, processarPagamento
} from '../../../js/core/contratoReservaPublica.js';
import { criarAdaptadorSimulado, entradaSintetica } from './adaptador-disponibilidade-simulado.js';

const esperar = ms => new Promise(ok => setTimeout(ok, ms));
const codigo = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)),
    b => b.toString(16).padStart(2, '0')).join('').toUpperCase();

export function criarServidorSimulado({ agora = () => new Date(), atrasoMs = 400, falhar = false, falhasAoCarregar = 0 } = {}) {
    let adiantado = 0;
    let sequencia = 0;
    const relogio = () => new Date(agora().getTime() + adiantado);
    const pedidos = new Map(); // chave de idempotência → registro
    const internas = [];       // linhas ocupadas de forma definitiva
    const perder = new Set();

    const linha = (data, horario, posicao, id) => ({
        id: `${id}-${posicao}`, data, horario, originalBase: horario, posicao, paxs: 2, chd: 0,
        nomes: 'Registro sintético', bloqueado: false, somenteHospedes: false, tipo: 'externo', canceladoEm: null
    });
    function expirar(registro) {
        if (registro?.reserva) registro.reserva = expirarSeVencida(registro.reserva, relogio());
        return registro;
    }
    /** Soma às fontes o que este servidor ocupou: linhas definitivas e reservas temporárias. */
    const comOcupacao = entrada => ({
        ...entrada,
        reservas: [...entrada.reservas, ...internas.filter(l => l.data === entrada.data)],
        reservasTemporarias: [...pedidos.values()].filter(p => p.reserva).map(p => expirar(p).reserva)
    });
    const disponibilidade = criarAdaptadorSimulado({ agora: relogio, atrasoMs, falhar, falhasAoCarregar, ajustar: comOcupacao });

    /** O que a página pode saber: nada de linhas, chave ou dados do cliente. */
    function visao(registro) {
        const { reserva, cobrancas } = expirar(registro);
        const { id, estado, data, horario, adultos, criancas, valorCentavos, expiraEm, pagamentos } = reserva;
        const estados = Object.values(pagamentos).map(p => p.estado);
        const situacao = ['aprovado', 'estornado'].find(e => estados.includes(e)) ?? pagamentos[cobrancas.at(-1)]?.estado ?? 'nenhum';
        return {
            id, estado, data, horario, adultos, criancas, valorCentavos, expiraEm,
            agoraServidor: relogio().toISOString(),
            pagamento: { situacao, quantidade: cobrancas.length },
            ocorrencias: reserva.conciliacao.map(c => c.motivo)
        };
    }

    /** Executa a operação; a resposta pode se perder depois de ela já ter acontecido. */
    async function operar(nome, operacao) {
        await esperar(atrasoMs);
        const resposta = operacao(); // sem await: conferir e gravar são um passo só
        if (perder.delete(nome)) throw new Error('Resposta perdida');
        return resposta;
    }
    function existente(chave, usar) {
        const registro = pedidos.get(chave);
        if (!registro || registro.rejeicao) return { situacao: 'inexistente' }; // pedido rejeitado não gerou reserva
        return registro.reserva ? usar(registro) : { situacao: 'abandonada' };
    }

    function iniciar({ chaveIdempotencia, pedido, cliente }) {
        const { data, horario, adultos, criancas } = pedido;
        const normalizado = normalizarDadosCliente(cliente);
        // Em memória e só para comparar; o servidor real guardará um resumo, não os dados.
        const assinatura = JSON.stringify([data, horario, adultos, criancas, normalizado.dados]);
        const anterior = pedidos.get(chaveIdempotencia);
        if (anterior) {
            if (anterior.abandonada) return { situacao: 'abandonada' };
            if (anterior.assinatura !== assinatura) return { situacao: 'chave_divergente' };
            return anterior.rejeicao ? { situacao: anterior.rejeicao } : { situacao: 'ok', reserva: visao(anterior) };
        }
        if (!normalizado.valido) return { situacao: 'dados_invalidos' };
        let reserva;
        try {
            reserva = criarReservaTemporaria({
                id: `DEMO-${codigo()}`, chaveIdempotencia, horario,
                entrada: comOcupacao(entradaSintetica({ data, adultos, criancas }, relogio()))
            });
        } catch (erro) {
            if (!erro.situacao) throw erro;
            // Falta de linha é o resultado da conferência sob esta chave: repetir devolve o mesmo, sem reavaliar.
            // As demais recusas só dependem do pedido e do relógio e não prendem a chave.
            if (erro.situacao === 'indisponivel') pedidos.set(chaveIdempotencia, { assinatura, reserva: null, rejeicao: 'indisponivel' });
            return { situacao: erro.situacao };
        }
        const registro = { assinatura, reserva, cobrancas: [], avisos: [], tentativas: new Map() };
        pedidos.set(chaveIdempotencia, registro);
        return { situacao: 'ok', reserva: visao(registro) };
    }

    const linhaTomada = r => comOcupacao(entradaSintetica(r, relogio())).reservas
        .some(l => l.originalBase === r.horario && r.posicoes.includes(l.posicao) && !l.canceladoEm);

    /** Aviso do provedor, já verificado, aplicado pelo contrato e gravado pelo servidor. */
    function aplicar(registro, aviso) {
        const antes = expirar(registro).reserva;
        let { reserva, acao } = processarPagamento(antes, aviso, relogio());
        if (acao === 'confirmar') {
            if (linhaTomada(antes)) {
                acao = 'conciliar';
                reserva = {
                    ...reserva, estado: antes.estado, pagamentoPrincipal: null,
                    conciliacao: [...reserva.conciliacao, { idExterno: aviso.idExterno, motivo: 'sem_linha_na_confirmacao' }]
                };
            } else {
                internas.push(...reserva.posicoes.map(p => linha(reserva.data, reserva.horario, p, reserva.id)));
            }
        }
        registro.reserva = reserva;
        return acao;
    }
    function avisar(registro, idExterno, estado, atualizadoEm = new Date(relogio().getTime() + ++sequencia).toISOString()) {
        const aviso = {
            verificadoNoServidor: true, referencia: registro.reserva.id, idExterno, estado,
            valorCentavos: registro.reserva.valorCentavos, moeda: registro.reserva.moeda, atualizadoEm
        };
        registro.avisos.push(aviso);
        return aplicar(registro, aviso);
    }
    function cobrar(registro, estado) {
        const idExterno = `pg-${++sequencia}`;
        registro.cobrancas.push(idExterno);
        return avisar(registro, idExterno, estado);
    }

    const TENTATIVA = /^[A-Za-z0-9_-]{16,64}$/;
    const estadoDe = (reserva, id) => reserva.pagamentos[id]?.estado;

    /**
     * Pedido de pagamento. `tentativa` é a identidade de UMA ação do visitante (um clique):
     * repetir o mesmo pedido, por timeout ou resposta perdida, devolve a situação sem cobrar de novo.
     * Só uma tentativa nova, depois de toda cobrança anterior recusada, cria outra cobrança.
     * Pagamento aprovado (mesmo sem mesa confirmada) ou pendente bloqueia qualquer cobrança nova.
     */
    function pagar(registro, tentativa) {
        if (typeof tentativa !== 'string' || !TENTATIVA.test(tentativa)) return { situacao: 'tentativa_invalida' };
        if (registro.tentativas.has(tentativa)) return { situacao: 'ok', reserva: visao(registro) };
        const { reserva, cobrancas } = expirar(registro);
        const livre = cobrancas.every(id => estadoDe(reserva, id) === 'recusado');
        if (reserva.estado !== 'aguardando_pagamento' || !livre) return { situacao: 'nao_permitido', reserva: visao(registro) };
        cobrar(registro, 'pendente');
        registro.tentativas.set(tentativa, registro.cobrancas.at(-1));
        return { situacao: 'ok', reserva: visao(registro) };
    }

    function desistir(chave) {
        const registro = pedidos.get(chave);
        if (!registro?.reserva) {
            pedidos.set(chave, { reserva: null, abandonada: true }); // um pedido atrasado com esta chave não cria reserva
            return { situacao: 'abandonada' };
        }
        const { reserva } = expirar(registro);
        // Confirmada não se desfaz aqui; com pagamento já aprovado e sem mesa, quem decide é a conciliação.
        const aprovado = Object.values(reserva.pagamentos).some(p => p.estado === 'aprovado');
        const permitido = reserva.estado !== 'confirmada' && !aprovado;
        if (permitido) registro.reserva = cancelarAntesDoPagamento(registro.reserva);
        return { situacao: permitido ? 'ok' : 'nao_permitido', reserva: visao(registro) };
    }

    const pagamento = Object.freeze({
        iniciar: dados => operar('iniciar', () => iniciar(dados)),
        consultar: chave => operar('consultar', () => existente(chave, r => ({ situacao: 'ok', reserva: visao(r) }))),
        pagar: (chave, tentativa) => operar('pagar', () => existente(chave, registro => pagar(registro, tentativa))),
        desistir: chave => operar('desistir', () => desistir(chave))
    });

    const comCobranca = (chave, usar) => {
        const registro = expirar(pedidos.get(chave));
        return registro?.cobrancas?.length ? usar(registro, registro.cobrancas.at(-1)) : 'sem_cobranca';
    };
    const controles = Object.freeze({
        aprovar: chave => comCobranca(chave, (r, id) => avisar(r, id, 'aprovado')),
        recusar: chave => comCobranca(chave, (r, id) => avisar(r, id, 'recusado')),
        repetirAviso: chave => comCobranca(chave, r => aplicar(r, r.avisos.at(-1))),
        avisoAtrasado: chave => comCobranca(chave, (r, id) =>
            avisar(r, id, 'pendente', new Date(relogio().getTime() - 3600000).toISOString())),
        pagarEmDuplicidade: chave => comCobranca(chave, r => cobrar(r, 'aprovado')),
        /** Aviso do provedor sobre uma cobrança específica (0 = a primeira), não só sobre a última. */
        avisarCobranca: (chave, indice, estado) => comCobranca(chave, r => (r.cobrancas[indice]
            ? avisar(r, r.cobrancas[indice], estado) : 'sem_cobranca')),
        adiantar: minutos => { adiantado += minutos * 60000; },
        /** A recepção ocupa o que o sistema interno ainda vê como livre (ele não vê as temporárias). */
        ocuparPelaRecepcao(data, horario) {
            const entrada = entradaSintetica({ data, adultos: 1, criancas: 0 }, relogio());
            const ocupadas = [...entrada.reservas, ...internas.filter(l => l.data === data)]
                .filter(l => l.originalBase === horario).map(l => l.posicao);
            const plano = [0, 1, 2, 3].filter(p => !ocupadas.includes(p) && (p < 3 || entrada.linhasExtras[horario]));
            internas.push(...plano.map(p => linha(data, horario, p, `recepcao-${++sequencia}`)));
        },
        perderProximaResposta: operacao => { perder.add(operacao); }
    });

    return Object.freeze({ disponibilidade, pagamento, controles });
}
