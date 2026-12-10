/**
 * Liga o estado à página. Recebe os adaptadores prontos, então a origem da
 * disponibilidade e do pagamento pode mudar sem alterar este arquivo.
 * Só escreve texto (textContent): nada digitado é interpretado como HTML.
 */
import * as Estado from './estado.js';
import { errosDoCliente, mensagemDaConsulta } from './validacao.js';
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

export async function iniciarReserva(documento, { disponibilidade, pagamento, tempoLimiteMs = 8000 }) {
    const $ = id => documento.getElementById(id);
    const regras = await disponibilidade.obterRegras();
    let estado = Estado.estadoInicial();
    let erros = {};
    let horariosNaTela = null;

    const comLimite = promessa => {
        let relogio;
        const limite = new Promise((_, recusar) => { relogio = setTimeout(() => recusar(new Error('Tempo esgotado')), tempoLimiteMs); });
        return Promise.race([promessa, limite]).finally(() => clearTimeout(relogio));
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
        $('resultado').textContent = {
            conferindo: 'Conferindo a disponibilidade…',
            concluido: 'Demonstração concluída. Nenhuma mesa foi reservada, nada foi cobrado e nenhum dado foi enviado.'
        }[estado.envio] || (estado.aviso === 'falha_conferencia' ? 'Não foi possível conferir a disponibilidade. Tente novamente.' : '');
    }

    function atualizar(novo) {
        const mudouDeEtapa = novo.etapa !== estado.etapa;
        estado = novo;
        desenhar();
        if (mudouDeEtapa) $('titulo-' + estado.etapa).focus();
    }

    const pedido = () => ({ ...estado.mesa });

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
            const resposta = await comLimite(disponibilidade.consultarDisponibilidade(pedido()));
            atualizar(Estado.receberConsulta(estado, numero, resposta));
        } catch {
            atualizar(Estado.falharConsulta(estado, numero));
        }
    }

    async function concluir() {
        const antes = estado;
        atualizar(Estado.iniciarConferencia(estado));
        if (estado === antes) return;
        const { numero } = estado.consulta;
        try {
            const resposta = await comLimite(disponibilidade.consultarDisponibilidade(pedido()));
            atualizar(Estado.concluirConferencia(estado, numero, resposta));
            if (estado.envio === 'concluido') await pagamento.iniciar();
        } catch {
            atualizar(Estado.falharConferencia(estado, numero));
        }
    }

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
}
