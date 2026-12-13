/**
 * Faz o papel do futuro servidor de reservas e do provedor de pagamento, só em memória.
 * É ele, e não o navegador, que decide se há disponibilidade e se a reserva existe (RO-13):
 * o cliente paga, o pagamento é verificado, a disponibilidade é revalidada e somente então a
 * reserva é efetuada. Não existe reserva temporária: intenções e pagamentos pendentes não
 * ocupam linha, não têm prazo e não alteram a disponibilidade. Recarregar a página apaga tudo.
 *
 * A "concorrência" daqui é simulação de contrato: as operações são síncronas e não provam
 * nenhuma garantia de banco (lock por data, índice único), que pertence a F4/F5a.
 *
 * `disponibilidade` e `pagamento` são o que a futura API oferecerá à página.
 * `controles` existe apenas na demonstração: faz o papel do provedor, do relógio e da recepção.
 */
import {
    normalizarDadosCliente, criarIntencaoPagamento, preVerificarReserva, processarPagamento, reprocessarPagamento,
    AVISOS_ANTES_DO_PAGAMENTO, METODOS_PAGAMENTO
} from '../../../js/core/contratoReservaPublica.js';
import { revalidarReservaPublica } from '../../../js/core/disponibilidadePublica.js';
import { criarAdaptadorSimulado, entradaSintetica } from './adaptador-disponibilidade-simulado.js';

const esperar = ms => new Promise(ok => setTimeout(ok, ms));
const codigo = () => Array.from(globalThis.crypto.getRandomValues(new Uint8Array(4)),
    b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
const TENTATIVA = /^[A-Za-z0-9_-]{16,64}$/;

export function criarServidorSimulado({ agora = () => new Date(), atrasoMs = 400, falhar = false, falhasAoCarregar = 0 } = {}) {
    let adiantado = 0;
    let sequencia = 0;
    const relogio = () => new Date(agora().getTime() + adiantado);
    const pedidos = new Map(); // chave de idempotência → registro
    const internas = [];       // linhas ocupadas de forma definitiva (reservas efetuadas e recepção)
    const perder = new Set();
    let fontesFora = false;    // demonstração: a revalidação falha tecnicamente (C04)

    const linha = (data, horario, posicao, id) => ({
        id: `${id}-${posicao}`, data, horario, originalBase: horario, posicao, paxs: 2, chd: 0,
        nomes: 'Registro sintético', bloqueado: false, somenteHospedes: false, tipo: 'externo', canceladoEm: null
    });
    /** Soma às fontes só o que foi ocupado de forma definitiva: nenhuma intenção ou pagamento pendente. */
    const comOcupacao = entrada => ({ ...entrada, reservas: [...entrada.reservas, ...internas.filter(l => l.data === entrada.data)] });
    const disponibilidade = criarAdaptadorSimulado({ agora: relogio, atrasoMs, falhar, falhasAoCarregar, ajustar: comOcupacao });
    const entradaDe = ({ data, adultos, criancas }) => comOcupacao(entradaSintetica({ data, adultos, criancas }, relogio()));

    /**
     * O que a página pode saber: nada de linhas, chave ou dados do cliente. Mantém separados o resultado
     * da tentativa de reserva (`estado`), a situação financeira atual do pagamento que importa
     * (`pagamento`), o histórico financeiro recebido (`historico`), as ocorrências e a situação do estorno.
     */
    function visao(registro) {
        const { intencao, cobrancas, metodos } = registro;
        const { id, estado, data, horario, adultos, criancas, valorCentavos, pagamentos } = intencao;
        const estados = Object.values(pagamentos).map(p => p.estado);
        const alvo = intencao.pagamentoPrincipal ?? intencao.pagamentoSemReserva ?? intencao.pagamentoPendente;
        const situacao = pagamentos[alvo]?.estado
            ?? ['aprovado', 'estornado'].find(e => estados.includes(e)) ?? pagamentos[cobrancas.at(-1)]?.estado ?? 'nenhum';
        return {
            id, estado, data, horario, adultos, criancas, valorCentavos,
            pagamento: { situacao, metodo: metodos.get(alvo ?? cobrancas.at(-1)) ?? null, quantidade: cobrancas.length },
            historico: intencao.historico.map(h => h.estado),
            ocorrencias: intencao.ocorrencias.map(c => c.motivo),
            estorno: intencao.estorno?.estado ?? null
        };
    }

    /** Executa a operação; a resposta pode se perder depois de ela já ter acontecido. */
    async function operar(nome, operacao) {
        await esperar(atrasoMs);
        const resposta = operacao(); // sem await: conferir e gravar são um passo só
        if (perder.delete(nome)) throw new Error('Resposta perdida');
        return resposta;
    }
    const existente = (chave, usar) => (pedidos.has(chave) ? usar(pedidos.get(chave)) : { situacao: 'inexistente' });

    function preVerificar({ data, horario, adultos, criancas }) {
        const resultado = preVerificarReserva(entradaDe({ data, adultos, criancas }), horario);
        return { ...resultado, avisos: [...AVISOS_ANTES_DO_PAGAMENTO] };
    }

    function iniciar({ chaveIdempotencia, pedido, cliente }) {
        const { data, horario, adultos, criancas } = pedido;
        const normalizado = normalizarDadosCliente(cliente);
        // Em memória e só para comparar; o servidor real guardará um resumo, não os dados.
        const assinatura = JSON.stringify([data, horario, adultos, criancas, normalizado.dados]);
        const anterior = pedidos.get(chaveIdempotencia);
        if (anterior) return anterior.assinatura === assinatura ? { situacao: 'ok', intencao: visao(anterior) } : { situacao: 'chave_divergente' };
        if (!normalizado.valido) return { situacao: 'dados_invalidos' };
        let intencao;
        try {
            intencao = criarIntencaoPagamento({ id: `DEMO-${codigo()}`, chaveIdempotencia, horario, entrada: entradaDe({ data, adultos, criancas }) });
        } catch (erro) {
            if (!erro.situacao) throw erro;
            return { situacao: erro.situacao }; // nada é guardado: a intenção não existe e a chave continua livre
        }
        const registro = { assinatura, intencao, cobrancas: [], metodos: new Map(), avisos: [], tentativas: new Map() };
        pedidos.set(chaveIdempotencia, registro);
        return { situacao: 'ok', intencao: visao(registro) };
    }

    /**
     * Aviso do provedor, já verificado, aplicado pelo contrato. A nova verificação de validade
     * comercial e disponibilidade acontece aqui, no momento do processamento, e só o contrato
     * decide se a reserva passa a existir.
     */
    /** Fontes da revalidação: com `fontesFora` simulam uma falha técnica, que nunca é tratada como falta de vaga. */
    const revalidacaoDe = antes => () => {
        if (fontesFora) throw new Error('Fontes da revalidação indisponíveis');
        return revalidarReservaPublica(entradaDe(antes), antes.horario);
    };
    const gravar = (registro, intencao, acao) => {
        if (acao === 'confirmar') internas.push(...intencao.reserva.posicoes.map(p => linha(intencao.data, intencao.horario, p, intencao.id)));
        registro.intencao = intencao;
        return acao;
    };
    function aplicar(registro, aviso) {
        const { intencao: antes } = registro;
        const { intencao, acao } = processarPagamento(antes, aviso, relogio(), revalidacaoDe(antes));
        return gravar(registro, intencao, acao);
    }
    /** Reprocessamento controlado (em produção, um processo do servidor; aqui, um botão da demonstração). */
    function reprocessar(registro) {
        const { intencao: antes } = registro;
        const { intencao, acao } = reprocessarPagamento(antes, relogio(), revalidacaoDe(antes));
        return gravar(registro, intencao, acao);
    }
    function avisar(registro, idExterno, estado, atualizadoEm = new Date(relogio().getTime() + ++sequencia).toISOString()) {
        const { id, valorCentavos, moeda } = registro.intencao;
        const aviso = { verificadoNoServidor: true, referencia: id, idExterno, estado, valorCentavos, moeda, atualizadoEm };
        registro.avisos.push(aviso);
        return aplicar(registro, aviso);
    }
    function cobrar(registro, estado, metodo) {
        const idExterno = `pg-${++sequencia}`;
        registro.cobrancas.push(idExterno);
        registro.metodos.set(idExterno, metodo);
        return avisar(registro, idExterno, estado);
    }

    const estadoDe = (intencao, id) => intencao.pagamentos[id]?.estado;

    /**
     * Pedido de pagamento. `tentativa` é a identidade de UMA ação do visitante (um clique):
     * repetir o mesmo pedido, por timeout ou resposta perdida, devolve a situação sem cobrar de novo.
     * Exige método (cartão de crédito ou PIX) e a ciência dos avisos obrigatórios, e refaz a
     * pré-verificação: sem disponibilidade no momento, não há cobrança. Pagamento aprovado
     * (mesmo sem reserva) ou pendente bloqueia qualquer cobrança nova.
     */
    function pagar(registro, tentativa, { metodo, avisoCiente } = {}) {
        if (typeof tentativa !== 'string' || !TENTATIVA.test(tentativa)) return { situacao: 'tentativa_invalida' };
        if (registro.tentativas.has(tentativa)) return { situacao: 'ok', intencao: visao(registro) };
        if (avisoCiente !== true) return { situacao: 'aviso_obrigatorio' };
        if (!METODOS_PAGAMENTO.includes(metodo)) return { situacao: 'metodo_invalido' };
        const { intencao, cobrancas } = registro;
        const livre = cobrancas.every(id => estadoDe(intencao, id) === 'recusado');
        if (intencao.estado !== 'aberta' || !livre) return { situacao: 'nao_permitido', intencao: visao(registro) };
        if (!preVerificarReserva(entradaDe(intencao), intencao.horario).disponivel) {
            return { situacao: 'indisponivel', intencao: visao(registro) };
        }
        cobrar(registro, 'pendente', metodo);
        registro.tentativas.set(tentativa, registro.cobrancas.at(-1));
        return { situacao: 'ok', intencao: visao(registro) };
    }

    const pagamento = Object.freeze({
        preVerificar: pedido => operar('preVerificar', () => preVerificar(pedido)),
        iniciar: dados => operar('iniciar', () => iniciar(dados)),
        consultar: chave => operar('consultar', () => existente(chave, r => ({ situacao: 'ok', intencao: visao(r) }))),
        pagar: (chave, tentativa, opcoes) => operar('pagar', () => existente(chave, registro => pagar(registro, tentativa, opcoes)))
    });

    const comCobranca = (chave, usar) => {
        const registro = pedidos.get(chave);
        return registro?.cobrancas.length ? usar(registro, registro.cobrancas.at(-1)) : 'sem_cobranca';
    };
    const controles = Object.freeze({
        aprovar: chave => comCobranca(chave, (r, id) => avisar(r, id, 'aprovado')),
        recusar: chave => comCobranca(chave, (r, id) => avisar(r, id, 'recusado')),
        repetirAviso: chave => comCobranca(chave, r => aplicar(r, r.avisos.at(-1))),
        /** Aviso antigo, chegando depois de um mais novo. */
        avisoAtrasado: chave => comCobranca(chave, (r, id) =>
            avisar(r, id, 'pendente', new Date(relogio().getTime() - 3600000).toISOString())),
        pagarEmDuplicidade: chave => comCobranca(chave, r => cobrar(r, 'aprovado', 'cartao_credito')),
        /** Aviso do provedor sobre uma cobrança específica (0 = a primeira), não só sobre a última. */
        avisarCobranca: (chave, indice, estado) => comCobranca(chave, r => (r.cobrancas[indice]
            ? avisar(r, r.cobrancas[indice], estado) : 'sem_cobranca')),
        /** Estorno integral manual, só simulado: o provedor avisa que devolveu o valor pago. */
        estornarManual: chave => comCobranca(chave, r => {
            const id = r.intencao.pagamentoSemReserva ?? r.intencao.pagamentoPrincipal ?? r.cobrancas.at(-1);
            return avisar(r, id, 'estornado');
        }),
        /** Liga ou desliga uma falha técnica nas fontes da revalidação (não é falta de vaga). */
        falharRevalidacao: ligado => { fontesFora = ligado === true; },
        /** Tenta de novo a confirmação de um pagamento aprovado e registrado, mas ainda não processado. */
        reprocessar: chave => (pedidos.has(chave) ? reprocessar(pedidos.get(chave)) : 'sem_cobranca'),
        /** Adianta só o relógio do servidor, para provar a antecedência na confirmação; não há prazo de pagamento. */
        adiantar: minutos => { adiantado += minutos * 60000; },
        /** A recepção ocupa o que o sistema interno ainda vê como livre (ou outro pagante chegou antes). */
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
