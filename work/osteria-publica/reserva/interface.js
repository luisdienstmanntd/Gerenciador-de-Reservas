/**
 * Liga o estado à página. Recebe os adaptadores prontos, então a origem da
 * disponibilidade e do pagamento pode mudar sem alterar este arquivo.
 * Só escreve texto (textContent): nada digitado é interpretado como HTML.
 */
import * as Estado from './estado.js';
import { errosDoCliente, mensagemDaConsulta, regrasValidas, respostaValida, visaoValida } from './validacao.js';
import { criarTelaDaReserva, identidadeAleatoria } from './tela-reserva.js';
import { normalizarDadosCliente } from '../../../js/core/contratoReservaPublica.js';
import { ehData } from '../../../js/core/configuracaoPublica.js';

const CAMPOS = ['nomeCompleto', 'whatsapp', 'email', 'observacoes'];
const moeda = centavos => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(centavos / 100);
export const dataPorExtenso = data => new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
}).format(new Date(data + 'T12:00:00Z'));
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
export const textoPessoas = ({ adultos, criancas }) =>
    plural(adultos, 'adulto', 'adultos') + (criancas ? ` e ${plural(criancas, 'criança', 'crianças')}` : '');

/** Chave aleatória da tentativa de reserva (a identidade do pedido, não a do pagamento). */
const chaveAleatoria = identidadeAleatoria;

/** Insiste, a pedido do visitante, até receber regras utilizáveis. */
async function carregarRegras($, obter) {
    for (let tentativas = 1; ; tentativas++) {
        $('carregamento-texto').textContent = 'Carregando a reserva…';
        $('tentar-carregar').hidden = true;
        try {
            const regras = await obter();
            if (!regrasValidas(regras)) throw new Error('Regras inválidas');
            $('carregamento').hidden = true;
            return { regras, repetiu: tentativas > 1 };
        } catch {
            $('carregamento-texto').textContent = 'Não foi possível carregar a reserva. Tente novamente em instantes.';
            $('tentar-carregar').hidden = false;
            const clique = new Promise(ok => $('tentar-carregar').addEventListener('click', ok, { once: true }));
            if (tentativas > 1) $('tentar-carregar').focus();
            await clique;
        }
    }
}

export async function iniciarReserva(documento, {
    disponibilidade, pagamento, tempoLimiteMs = 8000, gerarChave = chaveAleatoria,
    agora = () => Date.now(), passoMs = 500, intervaloMs = 3000, aoMudarReserva = () => {}
}) {
    const $ = id => documento.getElementById(id);
    let estado = Estado.estadoInicial();
    let erros = {};
    let horariosNaTela = null;
    let regras;
    let enviada = null;             // chave de um pedido enviado e ainda sem resultado conhecido
    const abandonadas = new Set();  // chaves cuja desistência ainda não foi confirmada
    let tela;

    /** Executa a chamada com prazo; erro lançado na hora também vira rejeição. */
    const comLimite = chamar => {
        let relogio;
        const promessa = new Promise(ok => ok(chamar()));
        const limite = new Promise((_, recusar) => { relogio = setTimeout(() => recusar(new Error('Tempo esgotado')), tempoLimiteMs); });
        return Promise.race([promessa, limite]).finally(() => clearTimeout(relogio));
    };

    const consultarAdaptador = async () => {
        const resposta = await comLimite(() => disponibilidade.consultarDisponibilidade({ ...estado.mesa }));
        if (!respostaValida(resposta)) throw new Error('Resposta inválida');
        return resposta;
    };

    function desenharHorarios() {
        const { status, situacao, horarios } = estado.consulta;
        const mostrar = status === 'pronta' && situacao === 'ok';
        $('horarios').hidden = !mostrar;
        // Só recria os botões quando a resposta muda, para não perder o foco do teclado.
        if (mostrar && horariosNaTela !== horarios) {
            horariosNaTela = horarios;
            $('horarios-lista').replaceChildren(...horarios.map(({ horario, disponivel }) => {
                const rotulo = documento.createElement('label');
                const botao = documento.createElement('input');
                const texto = documento.createElement('span');
                Object.assign(botao, { type: 'radio', name: 'horario', value: horario, disabled: !disponivel });
                botao.addEventListener('change', () => atualizar(Estado.escolherHorario(estado, horario)));
                texto.textContent = horario;
                rotulo.append(botao, texto);
                if (!disponivel) {
                    const nota = documento.createElement('small');
                    nota.textContent = 'indisponível';
                    rotulo.append(nota);
                }
                return rotulo;
            }));
        }
        for (const botao of $('horarios-lista').querySelectorAll('input')) botao.checked = botao.value === estado.horario;
    }

    function desenharRevisao() {
        const { dados } = normalizarDadosCliente(estado.cliente);
        if (!dados) return;
        const valores = {
            data: dataPorExtenso(estado.mesa.data), horario: estado.horario, pessoas: textoPessoas(estado.mesa),
            nomeCompleto: dados.nomeCompleto, whatsapp: dados.whatsapp, email: dados.email,
            observacoes: dados.observacoes || 'Nenhuma'
        };
        for (const [campo, valor] of Object.entries(valores)) $('resumo-' + campo).textContent = valor;
    }

    function desenhar() {
        for (const etapa of Estado.ETAPAS) {
            $('etapa-' + etapa).hidden = estado.etapa !== etapa;
            const marcador = $('marcador-' + etapa);
            if (estado.etapa === etapa) marcador.setAttribute('aria-current', 'step');
            else marcador.removeAttribute('aria-current');
        }

        const mensagem = mensagemDaConsulta(estado.consulta, regras);
        const perdido = estado.aviso === 'horario_perdido' && !estado.horario;
        $('mensagem').textContent = perdido ? `O horário escolhido deixou de estar disponível. ${mensagem.texto}` : mensagem.texto;
        $('mensagem').dataset.tipo = perdido ? 'aviso' : mensagem.tipo;
        $('manual').hidden = mensagem.tipo !== 'manual';
        $('consultar').disabled = estado.consulta.status === 'carregando';
        $('continuar').disabled = !Estado.podeIr(estado, 'dados');
        desenharHorarios();

        for (const campo of CAMPOS) {
            $(campo).setAttribute('aria-invalid', erros[campo] ? 'true' : 'false');
            $('erro-' + campo).textContent = erros[campo] || '';
        }

        if (estado.etapa === 'revisao') desenharRevisao();
        $('concluir').disabled = estado.envio !== 'parado';
        const falha = enviada
            ? 'Não foi possível concluir. Ao tentar de novo, primeiro conferimos o que já foi feito.'
            : 'Não foi possível concluir. Tente novamente.';
        $('resultado').textContent = { conferindo: 'Conferindo a disponibilidade…', processando: 'Separando a mesa…' }[estado.envio]
            || (estado.aviso === 'falha_conferencia' ? falha : '');
    }

    /**
     * Desiste dos pedidos abandonados, um de cada vez e uma chamada por chave: quem pede enquanto outra
     * liberação corre recebe a mesma promessa. Só é "cancelado" o que o servidor confirmou; devolve se não
     * restou nenhum. Enquanto restar, nenhuma reserva nova pode ser pedida.
     */
    let liberacao = null;
    function liberarAbandonadas() {
        liberacao ??= (async () => {
            if (abandonadas.size) $('aviso-pedido').textContent = 'Cancelando o pedido anterior…';
            let liberou = false;
            try {
                while (abandonadas.size) {
                    const chave = abandonadas.values().next().value;
                    const resposta = await comLimite(() => pagamento.desistir(chave));
                    if (!['ok', 'abandonada'].includes(resposta?.situacao)) throw new Error('Desistência não aceita');
                    abandonadas.delete(chave);
                    liberou = true;
                }
            } catch {
                // O que falhou fica na lista; a próxima operação tenta de novo.
            }
            if (abandonadas.size) $('aviso-pedido').textContent = 'Ainda não foi possível cancelar o pedido anterior. Vamos tentar de novo.';
            else if (liberou) $('aviso-pedido').textContent = 'O pedido anterior foi cancelado; se havia mesa separada, ela foi liberada.';
            return abandonadas.size === 0;
        })().finally(() => { liberacao = null; });
        return liberacao;
    }

    function atualizar(novo) {
        // Alterar ou deixar um pedido já enviado exige desistir dele de forma explícita.
        const abandonou = enviada !== null && (novo.tentativa.chave !== enviada
            || (estado.etapa === 'revisao' && novo.etapa !== 'revisao'));
        if (abandonou) {
            abandonadas.add(enviada);
            enviada = null;
            novo = Estado.descartarPedido(novo);
        }
        const mudouDeEtapa = novo.etapa !== estado.etapa;
        estado = novo;
        desenhar();
        if (mudouDeEtapa) $('titulo-' + estado.etapa).focus();
        if (abandonou) liberarAbandonadas();
    }

    async function consultar() {
        if (estado.consulta.status === 'carregando') return;
        if (!ehData(estado.mesa.data)) {
            $('mensagem').textContent = 'Escolha a data da reserva.';
            $('mensagem').dataset.tipo = 'aviso';
            $('data').focus();
            return;
        }
        atualizar(Estado.iniciarConsulta(estado));
        const { numero } = estado.consulta;
        try {
            // Só consulta horários: se o pedido anterior ainda não foi liberado, a mesa dele aparece ocupada.
            if (abandonadas.size) await liberarAbandonadas();
            const resposta = await consultarAdaptador();
            atualizar(Estado.receberConsulta(estado, numero, resposta));
        } catch {
            atualizar(Estado.falharConsulta(estado, numero));
        }
    }

    async function concluir() {
        const antes = estado;
        atualizar(Estado.iniciarConferencia(estado, gerarChave));
        if (estado === antes) return;
        // Tudo daqui em diante pertence a esta tentativa, não ao estado do momento.
        const { numero, chave } = estado.tentativa;
        const vigente = () => Estado.tentativaVigente(estado, numero);
        const consultarPedido = () => comLimite(() => pagamento.consultar(chave));
        try {
            // Já houve envio sem resposta: pergunta pelo resultado antes de criar outro.
            if (enviada === chave) {
                const anterior = await consultarPedido();
                if (!vigente()) return;
                if (anterior?.situacao === 'ok') return acompanhar(chave, anterior.reserva, esperadoDoPedido());
                if (anterior?.situacao !== 'inexistente') throw new Error('Resultado desconhecido');
            }
            // Nenhuma reserva temporária nova enquanto a anterior não foi confirmadamente liberada.
            if (abandonadas.size && !(await liberarAbandonadas())) throw new Error('Pedido anterior ainda não liberado');
            const resposta = await consultarAdaptador();
            atualizar(Estado.concluirConferencia(estado, numero, resposta));
            if (!vigente()) return;
            const dados = { chaveIdempotencia: chave, pedido: { ...estado.mesa, horario: estado.horario }, cliente: { ...estado.cliente } };
            enviada = chave;
            let resultado;
            try {
                resultado = await comLimite(() => pagamento.iniciar(dados));
            } catch {
                resultado = await consultarPedido(); // sem resposta não quer dizer que falhou
            }
            if (!vigente()) return;
            if (resultado?.situacao === 'ok') return acompanhar(chave, resultado.reserva, esperadoDoPedido(dados.pedido));
            if (resultado?.situacao === 'indisponivel') {
                enviada = null;
                return atualizar(Estado.perderHorario(estado, numero));
            }
            throw new Error('Resultado inesperado');
        } catch {
            atualizar(Estado.falharConferencia(estado, numero));
        }
    }

    /** O que a reserva devolvida tem de ser: o que foi pedido, pelo sinal vigente. */
    const esperadoDoPedido = (pedido = { ...estado.mesa, horario: estado.horario }) => ({
        data: pedido.data, horario: pedido.horario, adultos: pedido.adultos, criancas: pedido.criancas, valorCentavos: regras.sinalCentavos
    });

    function acompanhar(chave, reserva, esperado) {
        // Uma resposta de outra reserva, ou fora do contrato, não abre o acompanhamento: o pedido segue sem resultado conhecido.
        if (!visaoValida(reserva, esperado)) throw new Error('Resposta inválida');
        enviada = null;
        estado = { ...estado, envio: 'parado', aviso: null };
        $('aviso-pedido').textContent = '';
        $('fluxo').hidden = true;
        tela.abrir(chave, reserva);
    }

    tela = criarTelaDaReserva(documento, {
        pagamento, comLimite, agora, passoMs, intervaloMs,
        aoMudar: aoMudarReserva,
        formatar: r => ({ data: dataPorExtenso(r.data), horario: r.horario, pessoas: textoPessoas(r), sinal: moeda(r.valorCentavos) }),
        aoReiniciar: () => {
            $('fluxo').hidden = false;
            atualizar(Estado.novaReserva(estado));
            $('titulo-mesa').focus();
        }
    });

    let repetiu;
    ({ regras, repetiu } = await carregarRegras($, () => comLimite(() => disponibilidade.obterRegras())));

    $('data').min = regras.dataMinima;
    $('data').max = regras.dataMaxima;
    $('sinal').textContent = moeda(regras.sinalCentavos);
    $('prazo').textContent = `${regras.prazoPagamentoMinutos} minutos`;

    for (const evento of ['input', 'change']) {
        $('data').addEventListener(evento, () => atualizar(Estado.alterarMesa(estado, 'data', $('data').value)));
    }
    for (const campo of ['adultos', 'criancas']) {
        $(campo).addEventListener('change', () => atualizar(Estado.alterarMesa(estado, campo, Number($(campo).value))));
    }
    for (const campo of CAMPOS) {
        $(campo).addEventListener('input', () => {
            delete erros[campo];
            atualizar(Estado.alterarCliente(estado, campo, $(campo).value));
        });
    }

    const aoEnviar = (id, acao) => $(id).addEventListener('submit', evento => { evento.preventDefault(); acao(); });
    aoEnviar('etapa-mesa', consultar);
    aoEnviar('etapa-dados', () => {
        erros = errosDoCliente(estado.cliente);
        const primeiro = CAMPOS.find(campo => erros[campo]);
        if (primeiro) {
            desenhar();
            $(primeiro).focus();
        } else atualizar(Estado.irPara(estado, 'revisao'));
    });
    $('continuar').addEventListener('click', () => atualizar(Estado.irPara(estado, 'dados')));
    $('voltar-mesa').addEventListener('click', () => atualizar(Estado.irPara(estado, 'mesa')));
    $('corrigir-mesa').addEventListener('click', () => atualizar(Estado.irPara(estado, 'mesa')));
    $('corrigir-dados').addEventListener('click', () => atualizar(Estado.irPara(estado, 'dados')));
    $('concluir').addEventListener('click', concluir);

    // O navegador pode ter restaurado valores antigos nos campos; o estado começa vazio.
    $('data').value = '';
    $('adultos').value = String(estado.mesa.adultos);
    $('criancas').value = String(estado.mesa.criancas);
    for (const campo of CAMPOS) $(campo).value = '';
    desenhar();
    $('fluxo').hidden = false;
    if (repetiu) $('titulo-mesa').focus();
    return tela;
}
