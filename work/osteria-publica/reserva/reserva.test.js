// @vitest-environment node
import { vi, describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import * as Estado from './estado.js';
import { errosDoCliente, visaoValida, transicaoValida, MOTIVOS_CONHECIDOS } from './validacao.js';
import { telaDaReserva } from './acompanhamento.js';
import { criarAdaptadorSimulado, fontesSinteticas, somarDias } from './adaptador-disponibilidade-simulado.js';
import { criarServidorSimulado } from './servidor-simulado.js';
import { iniciarReserva } from './interface.js';
import { ligarControles } from './controles-demo.js';
import { CONFIGURACAO_PUBLICA_PADRAO } from '../../../js/core/configuracaoPublica.js';
import { consultarDisponibilidadePublica } from '../../../js/core/disponibilidadePublica.js';
import { AVISOS_ANTES_DO_PAGAMENTO, ORIENTACAO_ATENDIMENTO } from '../../../js/core/contratoReservaPublica.js';

const pasta = fileURLToPath(new URL('./', import.meta.url));
const pagina = readFileSync(pasta + '../reserva.html', 'utf8');
const HOJE = '2026-12-09'; // quarta-feira
const meioDia = () => new Date(`${HOJE}T12:00:00-03:00`);
const dia = n => somarDias(HOJE, n);
const simulado = (opcoes = {}) => criarAdaptadorSimulado({ agora: meioDia, atrasoMs: 0, ...opcoes });
const consultar = (data, adultos = 2, criancas = 0, opcoes) => simulado(opcoes).consultarDisponibilidade({ data, adultos, criancas });
const livres = r => r.horarios.filter(h => h.disponivel).map(h => h.horario);
const TODOS = [...CONFIGURACAO_PUBLICA_PADRAO.horarios];
const CLIENTE = { nomeCompleto: 'Pessoa Fictícia', whatsapp: '+55 54 99999-0000', email: 'ficticia@exemplo.com', observacoes: '' };

describe('adaptador simulado sobre os contratos', () => {
    it('regras públicas vêm da configuração aprovada, sem ligar a real', async () => {
        expect(await simulado().obterRegras()).toEqual({
            maximoPessoas: 4, sinalCentavos: 20000, dataMinima: HOJE, dataMaxima: '2027-01-08'
        });
        expect(CONFIGURACAO_PUBLICA_PADRAO.ativo).toBe(false);
        expect(TODOS).toEqual(['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00']);
    });

    it('devolve só horário e disponibilidade, sem registros internos', async () => {
        const r = await consultar(dia(2));
        expect(Object.keys(r).sort()).toEqual(['data', 'garantida', 'horarios', 'situacao']);
        expect(r.horarios.every(h => Object.keys(h).join() === 'horario,disponivel')).toBe(true);
        expect(JSON.stringify(r)).not.toContain('sintétic');
    });

    it('recusa data passada e além de 30 dias, aceita os limites', async () => {
        expect((await consultar(dia(-1))).situacao).toBe('fora_do_periodo');
        expect((await consultar(dia(30))).situacao).toBe('ok');
        expect((await consultar(dia(31))).situacao).toBe('fora_do_periodo');
    });

    it('recusa data inexistente', async () => {
        expect((await consultar('2026-12-32')).situacao).toBe('dados_invalidos');
    });

    it('aplica a antecedência de 120 minutos', async () => {
        const r = await consultar(HOJE, 2, 0, { agora: () => new Date(`${HOJE}T19:00:00-03:00`) });
        expect(livres(r)).toEqual(['21:00', '21:30', '22:00', '22:30', '23:00']);
    });

    it('encaminha mais de quatro pessoas, contando crianças', async () => {
        expect((await consultar(dia(2), 2, 2)).situacao).toBe('ok');
        expect((await consultar(dia(2), 3, 2)).situacao).toBe('atendimento_manual');
        expect((await consultar(dia(2), 5)).situacao).toBe('atendimento_manual');
    });

    it('casa lotada não tem horário', async () => {
        expect(livres(await consultar(dia(3)))).toEqual([]);
    });

    it('bloqueios internos e linhas de hóspedes tiram o horário do público', async () => {
        expect(livres(await consultar(dia(4)))).toEqual(['21:30', '22:30', '23:00']);
    });

    it('bloqueio semanal antecipado ocupa a última linha na quinta', async () => {
        expect(livres(await consultar(dia(1)))).not.toContain('20:30');
        expect(livres(await consultar(dia(5)))).toContain('20:30');
    });

    it('quatro adultos exigem duas linhas seguidas', async () => {
        expect(livres(await consultar(dia(6), 3))).toContain('21:30');
        expect(livres(await consultar(dia(6), 4))).not.toContain('21:30');
    });

    it('linha extra só vale quando foi liberada', async () => {
        expect(livres(await consultar(dia(6)))).toContain('23:00');
        const semLiberar = consultarDisponibilidadePublica({
            ...fontesSinteticas(dia(6), HOJE), config: { ...CONFIGURACAO_PUBLICA_PADRAO, ativo: true },
            data: dia(6), adultos: 2, criancas: 0, agora: meioDia()
        });
        expect(livres(semLiberar)).not.toContain('23:00');
    });
});

const comHorarios = (...horarios) => ({ situacao: 'ok', horarios: horarios.map(horario => ({ horario, disponivel: true })) });

function comHorarioEscolhido() {
    let e = Estado.alterarMesa(Estado.estadoInicial(), 'data', dia(2));
    e = Estado.iniciarConsulta(e);
    e = Estado.receberConsulta(e, e.consulta.numero, comHorarios('21:00'));
    return Estado.escolherHorario(e, '21:00');
}

describe('estado e validação do formulário', () => {
    it('trocar data, adultos ou crianças invalida o horário', () => {
        for (const [campo, valor] of [['data', dia(5)], ['adultos', 4], ['criancas', 1]]) {
            const e = Estado.alterarMesa(comHorarioEscolhido(), campo, valor);
            expect([e.horario, e.consulta.status, e.consulta.horarios]).toEqual([null, 'parada', []]);
        }
    });

    it('resposta de consulta antiga é ignorada', () => {
        let e = Estado.iniciarConsulta(comHorarioEscolhido());
        const antigo = e.consulta.numero;
        e = Estado.alterarMesa(e, 'adultos', 3);
        e = Estado.iniciarConsulta(e);
        expect(Estado.receberConsulta(e, antigo, comHorarios('20:00'))).toBe(e);
        expect(Estado.falharConsulta(e, antigo)).toBe(e);
        expect(Estado.iniciarConsulta(e)).toBe(e); // já há uma consulta em andamento
    });

    it('só aceita horário disponível e só avança com horário e dados válidos', () => {
        const e = comHorarioEscolhido();
        expect(Estado.escolherHorario(e, '22:00')).toBe(e);
        expect(Estado.irPara(Estado.estadoInicial(), 'dados').etapa).toBe('mesa');
        expect(Estado.irPara(e, 'revisao').etapa).toBe('mesa');
        const completo = Object.entries(CLIENTE).reduce((s, [c, v]) => Estado.alterarCliente(s, c, v), e);
        expect(Estado.irPara(completo, 'revisao').etapa).toBe('revisao');
    });

    it('aceita telefone internacional e brasileiro e recusa dados incompletos', () => {
        for (const whatsapp of ['+1 202 555 0147', '+39 06 6982 0000', '54999990000', '+55 (54) 99999-0000']) {
            expect(errosDoCliente({ ...CLIENTE, whatsapp }), whatsapp).toEqual({});
        }
        expect(Object.keys(errosDoCliente({ nomeCompleto: 'Só', whatsapp: '12345', email: 'a@b', observacoes: 'x'.repeat(501) })))
            .toEqual(['nomeCompleto', 'whatsapp', 'email', 'observacoes']);
    });
});

// Várias voltas encadeadas: cada espera entra na fila depois dos temporizadores da aplicação.
const passar = async () => { for (let i = 0; i < 12; i++) await new Promise(ok => setTimeout(ok, 1)); };

const janelas = [];
const observadores = [];
afterEach(() => {
    observadores.splice(0).forEach(o => o.disconnect());
    janelas.splice(0).forEach(j => j.close());
});

/** Aguarda uma condição visível no DOM sem depender de uma janela de tempo fixa. */
function aguardarDOM(t, condicao) {
    if (condicao()) return Promise.resolve();
    return new Promise(resolve => {
        const observador = new t.janela.MutationObserver(() => {
            if (!condicao()) return;
            observador.disconnect();
            resolve();
        });
        observadores.push(observador);
        observador.observe(t.d.documentElement, { attributes: true, childList: true, subtree: true });
        if (condicao()) { observador.disconnect(); resolve(); }
    });
}

async function montar({ disponibilidade, tempoLimiteMs, pagamento = {}, aguardar = true, preparar, servidor: existente, ...tela } = {}) {
    const janela = new JSDOM(pagina, { url: 'http://localhost/' }).window;
    janelas.push(janela);
    const d = janela.document;
    const servidor = existente ?? criarServidorSimulado({ agora: meioDia, atrasoMs: 0 });
    disponibilidade ??= servidor.disponibilidade;
    await preparar?.(servidor);
    // Uma função recebe o servidor, para o teste envolver as operações reais dele.
    const provedor = { ...servidor.pagamento, ...(typeof pagamento === 'function' ? pagamento(servidor) : pagamento) };
    const chamadas = { consultas: 0, pagamentos: 0, cobrancas: 0, chaves: [], tentativas: [], opcoes: [] };
    const inicio = iniciarReserva(d, {
        tempoLimiteMs, passoMs: 2, intervaloMs: 1e9, agora: () => meioDia().getTime(), ...tela,
        disponibilidade: {
            obterRegras: () => disponibilidade.obterRegras(),
            consultarDisponibilidade: pedido => { chamadas.consultas++; return disponibilidade.consultarDisponibilidade(pedido); }
        },
        pagamento: {
            preVerificar: pedido => provedor.preVerificar(pedido),
            iniciar: pedido => { chamadas.pagamentos++; chamadas.chaves.push(pedido.chaveIdempotencia); return provedor.iniciar(pedido); },
            consultar: chave => provedor.consultar(chave),
            pagar: (chave, tentativa, opcoes) => { chamadas.cobrancas++; chamadas.tentativas.push(tentativa); chamadas.opcoes.push(opcoes); return provedor.pagar(chave, tentativa, opcoes); }
        }
    });
    const handle = aguardar ? await inicio : null;
    const $ = id => d.getElementById(id);
    const disparar = (id, tipo) => $(id).dispatchEvent(new janela.Event(tipo, { bubbles: true, cancelable: true }));
    const preencher = (id, valor) => { $(id).value = valor; disparar(id, 'input'); disparar(id, 'change'); };
    const radio = h => $('horarios-lista').querySelector(`input[value="${h}"]`);
    const buscar = async (data = dia(2)) => { preencher('data', data); disparar('etapa-mesa', 'submit'); await passar(); };
    const ateRevisao = async (cliente = CLIENTE, horario = '21:30') => {
        await buscar();
        radio(horario).click();
        $('continuar').click();
        for (const [campo, valor] of Object.entries(cliente)) preencher(campo, valor);
        disparar('etapa-dados', 'submit');
    };
    const etapa = () => Estado.ETAPAS.find(e => !$('etapa-' + e).hidden);
    return { d, janela, $, disparar, preencher, radio, buscar, ateRevisao, etapa, chamadas, servidor, handle };
}

/** Disponibilidade cujas respostas o teste entrega quando quiser. */
function controlado() {
    const pendentes = [];
    return {
        pendentes,
        obterRegras: () => simulado().obterRegras(),
        consultarDisponibilidade: () => new Promise((ok, recusar) => pendentes.push({ ok, recusar }))
    };
}

describe('tela de reserva', () => {
    it('percorre as três etapas e mostra um resumo coerente', async () => {
        const t = await montar();
        expect([t.etapa(), t.$('fluxo').hidden, t.$('continuar').disabled]).toEqual(['mesa', false, true]);
        t.preencher('criancas', '1');
        await t.ateRevisao({ ...CLIENTE, observacoes: 'Aniversário' });
        expect(t.etapa()).toBe('revisao');
        const resumo = Object.fromEntries([...t.d.querySelectorAll('[id^="resumo-"]')].map(e => [e.id.slice(7), e.textContent]));
        expect(resumo).toEqual({
            data: 'sexta-feira, 11 de dezembro de 2026', horario: '21:30', pessoas: '2 adultos e 1 criança',
            nomeCompleto: 'Pessoa Fictícia', whatsapp: '+5554999990000', email: 'ficticia@exemplo.com', observacoes: 'Aniversário'
        });
        expect(t.$('sinal').textContent.replace(/\s/g, ' ')).toBe('R$ 200,00');
        expect([...t.$('avisos-revisao').children].map(li => li.textContent)).toEqual([...AVISOS_ANTES_DO_PAGAMENTO]);
        expect(t.$('concluir').textContent).toBe('Conferir disponibilidade e ir ao pagamento');
        t.$('concluir').click();
        await passar();
        expect([t.$('fluxo').hidden, t.$('acompanhamento').hidden]).toEqual([true, false]);
        expect(t.$('res-id').textContent).toMatch(/^DEMO-/);
        expect(t.chamadas.pagamentos).toBe(1);
    });

    it('voltar e corrigir preserva o que foi digitado', async () => {
        const t = await montar();
        await t.ateRevisao();
        t.$('corrigir-mesa').click();
        expect([t.etapa(), t.radio('21:30').checked, t.$('data').value]).toEqual(['mesa', true, dia(2)]);
        t.$('continuar').click();
        expect(t.$('email').value).toBe(CLIENTE.email);
        t.$('voltar-mesa').click();
        t.$('continuar').click();
        expect(t.$('nomeCompleto').value).toBe(CLIENTE.nomeCompleto);
        expect(t.d.activeElement).toBe(t.$('titulo-dados'));
    });

    it('trocar a data remove o horário escolhido e os horários antigos', async () => {
        const t = await montar();
        await t.buscar();
        t.radio('21:30').click();
        t.preencher('data', dia(3));
        expect([t.$('horarios').hidden, t.$('continuar').disabled]).toEqual([true, true]);
        await t.buscar(dia(3));
        expect(t.$('mensagem').textContent).toContain('Não há mesa disponível');
        expect(t.$('horarios-lista').querySelectorAll('input:not(:disabled)')).toHaveLength(0);
    });

    it('falha de consulta avisa e permite tentar de novo', async () => {
        const fonte = controlado();
        const t = await montar({ disponibilidade: fonte });
        await t.buscar();
        fonte.pendentes[0].recusar(new Error('rede'));
        await passar();
        expect(t.$('mensagem').textContent).toContain('Tente novamente');
        expect([t.$('consultar').disabled, t.$('continuar').disabled]).toEqual([false, true]);
        await t.buscar();
        fonte.pendentes[1].ok(comHorarios('20:00'));
        await passar();
        expect(t.radio('20:00')).not.toBeNull();
    });

    it('consulta sem resposta expira e a resposta atrasada é ignorada', async () => {
        const fonte = controlado();
        const t = await montar({ disponibilidade: fonte, tempoLimiteMs: 1 });
        await t.buscar();
        await passar();
        expect(t.$('mensagem').textContent).toContain('Tente novamente');
        fonte.pendentes[0].ok(comHorarios('20:00'));
        await passar();
        expect(t.$('horarios').hidden).toBe(true);
    });

    it('resposta de uma data anterior não aparece depois da troca', async () => {
        const fonte = controlado();
        const t = await montar({ disponibilidade: fonte });
        await t.buscar();
        await t.buscar(dia(5));
        fonte.pendentes[1].ok(comHorarios('22:00'));
        fonte.pendentes[0].ok(comHorarios('20:00'));
        await passar();
        expect([...t.$('horarios-lista').querySelectorAll('input')].map(i => i.value)).toEqual(['22:00']);
    });

    it('cliques repetidos consultam uma vez e concluem uma vez', async () => {
        const t = await montar();
        t.preencher('data', dia(2));
        t.disparar('etapa-mesa', 'submit');
        t.disparar('etapa-mesa', 'submit');
        expect([t.chamadas.consultas, t.$('consultar').disabled]).toEqual([1, true]);
        await passar();
        await t.ateRevisao();
        const antes = t.chamadas.consultas;
        t.$('concluir').click();
        t.$('concluir').dispatchEvent(new t.d.defaultView.Event('click'));
        await passar();
        t.$('concluir').click();
        expect([t.chamadas.consultas - antes, t.chamadas.pagamentos]).toEqual([1, 1]);
    });

    it('horário que deixou de existir volta à primeira etapa sem concluir', async () => {
        const fonte = controlado();
        const t = await montar({ disponibilidade: fonte });
        await t.buscar();
        fonte.pendentes[0].ok(comHorarios('21:30'));
        await passar();
        t.radio('21:30').click();
        t.$('continuar').click();
        for (const [campo, valor] of Object.entries(CLIENTE)) t.preencher(campo, valor);
        t.disparar('etapa-dados', 'submit');
        t.$('concluir').click();
        fonte.pendentes[1].ok(comHorarios('22:00'));
        await passar();
        expect([t.etapa(), t.$('continuar').disabled, t.chamadas.pagamentos]).toEqual(['mesa', true, 0]);
        expect(t.$('mensagem').textContent).toContain('deixou de estar disponível');
        expect(t.$('email').value).toBe(CLIENTE.email);
    });

    it('grupo grande vê o atendimento manual e não continua', async () => {
        const t = await montar();
        t.preencher('adultos', '5');
        await t.buscar();
        expect([t.$('manual').hidden, t.$('horarios').hidden, t.$('continuar').disabled]).toEqual([false, true, true]);
        expect(t.$('mensagem').textContent).toContain('mais de 4 pessoas');
    });

    it('sem data não consulta e dados inválidos marcam os campos', async () => {
        const t = await montar();
        t.disparar('etapa-mesa', 'submit');
        expect([t.chamadas.consultas, t.d.activeElement]).toEqual([0, t.$('data')]);
        await t.ateRevisao({ ...CLIENTE, whatsapp: '999', email: 'errado' });
        expect(t.etapa()).toBe('dados');
        expect(t.d.activeElement).toBe(t.$('whatsapp'));
        expect([t.$('whatsapp').getAttribute('aria-invalid'), t.$('erro-email').textContent !== '', t.$('erro-nomeCompleto').textContent]).toEqual(['true', true, '']);
    });

    it('texto digitado não é interpretado como HTML', async () => {
        const t = await montar();
        await t.ateRevisao({ ...CLIENTE, observacoes: '<img src=x onerror=alert(1)>' });
        expect(t.$('resumo-observacoes').textContent).toBe('<img src=x onerror=alert(1)>');
        expect(t.$('resumo-observacoes').children).toHaveLength(0);
    });
});

describe('consulta em andamento e conferência substituída', () => {
    const dadosPreenchidos = e => Object.entries(CLIENTE).reduce((s, [c, v]) => Estado.alterarCliente(s, c, v), e);

    it('nenhuma etapa avança durante uma nova consulta, mesmo com horário já escolhido', () => {
        const e = Estado.iniciarConsulta(dadosPreenchidos(comHorarioEscolhido()));
        expect([Estado.podeIr(e, 'dados'), Estado.podeIr(e, 'revisao')]).toEqual([false, false]);
        expect(Estado.irPara(e, 'dados').etapa).toBe('mesa');
    });

    it('nova consulta que falha, atrasa ou muda a disponibilidade não libera o horário antigo', () => {
        const e = Estado.iniciarConsulta(comHorarioEscolhido());
        const { numero } = e.consulta;
        const falhou = Estado.falharConsulta(e, numero);
        expect(Estado.podeIr(falhou, 'dados')).toBe(false);
        expect(Estado.podeIr(Estado.receberConsulta(falhou, numero, comHorarios('21:00')), 'dados')).toBe(false);
        const mudou = Estado.receberConsulta(e, numero, comHorarios('22:00'));
        expect([mudou.horario, Estado.podeIr(mudou, 'dados')]).toEqual([null, false]);
        const mantido = Estado.receberConsulta(e, numero, comHorarios('21:00'));
        expect([mantido.horario, Estado.podeIr(mantido, 'dados')]).toEqual(['21:00', true]);
    });

    /** Leva a tela à revisão com respostas entregues pelo teste. */
    async function naRevisao(opcoes = {}) {
        const fonte = controlado();
        const consultar = fonte.consultarDisponibilidade.bind(fonte);
        let primeiraConsulta = true;
        fonte.consultarDisponibilidade = pedido => {
            const resposta = consultar(pedido);
            if (primeiraConsulta) {
                primeiraConsulta = false;
                fonte.pendentes[0].ok(comHorarios('21:30'));
            }
            return resposta;
        };
        const t = await montar({ disponibilidade: fonte, ...opcoes });
        await t.buscar();
        await aguardarDOM(t, () => t.radio('21:30') !== null);
        t.radio('21:30').click();
        t.$('continuar').click();
        for (const [campo, valor] of Object.entries(CLIENTE)) t.preencher(campo, valor);
        t.disparar('etapa-dados', 'submit');
        await aguardarDOM(t, () => t.etapa() === 'revisao' && t.$('concluir') !== null);
        return { t, fonte };
    }

    it('com a tela na primeira etapa, a consulta repetida bloqueia o botão continuar', async () => {
        const { t, fonte } = await naRevisao();
        t.$('corrigir-mesa').click();
        t.disparar('etapa-mesa', 'submit');
        t.$('continuar').click();
        expect([t.etapa(), t.$('continuar').disabled]).toEqual(['mesa', true]);
        fonte.pendentes[1].recusar(new Error('rede'));
        await passar();
        expect(t.$('continuar').disabled).toBe(true);
    });

    it('conferência antiga respondida depois da nova não chama o pagamento de novo', async () => {
        const { t, fonte } = await naRevisao();
        t.$('concluir').click();
        t.$('corrigir-dados').click();
        t.disparar('etapa-dados', 'submit');
        t.$('concluir').click();
        fonte.pendentes[2].ok(comHorarios('21:30'));
        await passar();
        expect(t.chamadas.pagamentos).toBe(1);
        fonte.pendentes[1].ok(comHorarios('21:30'));
        await passar();
        expect(t.chamadas.pagamentos).toBe(1);
        expect(t.$('acompanhamento').hidden).toBe(false);
    });

    it('conferência abandonada não chama o pagamento nem mostra sucesso', async () => {
        const { t, fonte } = await naRevisao();
        t.$('concluir').click();
        t.$('corrigir-dados').click();
        t.preencher('observacoes', 'mudou');
        fonte.pendentes[1].ok(comHorarios('21:30'));
        await passar();
        expect([t.chamadas.pagamentos, t.etapa(), t.$('resultado').textContent]).toEqual([0, 'dados', '']);
    });

    it('falha antiga não atrapalha a conferência nova', async () => {
        const { t, fonte } = await naRevisao();
        t.$('concluir').click();
        t.$('corrigir-dados').click();
        t.disparar('etapa-dados', 'submit');
        t.$('concluir').click();
        fonte.pendentes[1].recusar(new Error('rede'));
        await passar();
        expect([t.$('concluir').disabled, t.$('resultado').textContent]).toEqual([true, 'Conferindo a disponibilidade…']);
    });

    for (const [caso, iniciar] of [
        ['rejeita', () => Promise.reject(new Error('x'))],
        ['lança erro na hora', () => { throw new Error('x'); }],
        ['não responde', () => new Promise(() => {})],
        ['responde vazio', async () => undefined],
        ['responde algo inesperado', async () => ({ situacao: 'aprovado' })]
    ]) {
        it(`pagamento que ${caso} não mostra sucesso e permite tentar de novo`, async () => {
            const { t, fonte } = await naRevisao({ pagamento: { iniciar }, tempoLimiteMs: 20 });
            t.$('concluir').click();
            fonte.pendentes[1].ok(comHorarios('21:30'));
            await new Promise(ok => setTimeout(ok, 60));
            expect(t.$('resultado').textContent).toContain('Não foi possível concluir');
            expect(t.$('concluir').disabled).toBe(false);
        });
    }

    it('resposta de disponibilidade malformada é tratada como falha', async () => {
        const { t, fonte } = await naRevisao();
        t.$('concluir').click();
        fonte.pendentes[1].ok({ situacao: 'ok' });
        await passar();
        expect([t.etapa(), t.chamadas.pagamentos]).toEqual(['revisao', 0]);
        expect(t.$('resultado').textContent).toContain('Não foi possível concluir');
        t.$('corrigir-mesa').click();
        t.disparar('etapa-mesa', 'submit');
        fonte.pendentes[2].ok({ situacao: 'ok', horarios: [{ horario: '21:30', disponivel: 'sim' }] });
        await passar();
        expect([t.$('continuar').disabled, t.$('horarios').hidden]).toEqual([true, true]);
    });

    it('a chave da tentativa se mantém ao repetir e muda quando o pedido muda', async () => {
        const chaves = [];
        const { t, fonte } = await naRevisao({
            pagamento: { iniciar: async ({ chaveIdempotencia }) => { chaves.push(chaveIdempotencia); throw new Error('x'); } }
        });
        const tentar = async () => { t.$('concluir').click(); await passar(); fonte.pendentes.at(-1).ok(comHorarios('21:30')); await passar(); };
        await tentar();
        await tentar();
        t.$('corrigir-dados').click();
        t.preencher('observacoes', 'outra');
        t.disparar('etapa-dados', 'submit');
        await tentar();
        expect(chaves[0]).toMatch(/^[0-9a-f]{32}$/);
        expect([chaves[1] === chaves[0], chaves[2] === chaves[0]]).toEqual([true, false]);
    });
});

describe('carregamento das regras', () => {
    const regrasBoas = () => simulado().obterRegras();

    for (const [caso, primeira] of [
        ['falha', () => Promise.reject(new Error('rede'))],
        ['não responde', () => new Promise(() => {})],
        ['vem incompleto', async () => ({ maximoPessoas: 4 })]
    ]) {
        it(`quando o carregamento ${caso}, avisa e permite tentar de novo`, async () => {
            let chamadas = 0;
            const disponibilidade = { obterRegras: () => (chamadas++ ? regrasBoas() : primeira()), consultarDisponibilidade: async () => comHorarios('21:30') };
            const t = await montar({ disponibilidade, tempoLimiteMs: 20, aguardar: false });
            await new Promise(ok => setTimeout(ok, 60));
            expect([t.$('fluxo').hidden, t.$('carregamento').hidden, t.$('tentar-carregar').hidden]).toEqual([true, false, false]);
            expect(t.$('carregamento-texto').textContent).toContain('Não foi possível carregar');
            expect(t.$('carregamento-texto').getAttribute('role')).toBe('status');
            t.$('tentar-carregar').click();
            t.$('tentar-carregar').click();
            await passar();
            expect([chamadas, t.$('fluxo').hidden, t.$('carregamento').hidden]).toEqual([2, false, true]);
        });
    }
});

describe('isolamento da demonstração', () => {
    const modulos = readdirSync(pasta).filter(f => f.endsWith('.js') && !f.endsWith('.test.js'));
    const codigo = f => readFileSync(pasta + f, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');

    it('não usa rede, armazenamento nem HTML montado por texto', () => {
        expect(modulos.length).toBeGreaterThanOrEqual(6);
        for (const f of modulos) {
            expect(codigo(f), f).not.toMatch(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|cookie|innerHTML|supabase|mercado/i);
        }
    });

    it('campos sem name e política de segurança impedem qualquer envio', () => {
        const d = new JSDOM(pagina).window.document;
        expect(d.querySelectorAll('form [name], form[action]')).toHaveLength(0);
        const politica = d.querySelector('meta[http-equiv="Content-Security-Policy"]').content;
        expect(politica).toContain("connect-src 'none'");
        expect(politica).toContain("form-action 'none'");
    });

    it('a interface não conhece o simulador nem os registros internos', () => {
        for (const f of ['interface.js', 'estado.js', 'validacao.js', 'tela-reserva.js', 'acompanhamento.js']) {
            expect(codigo(f), f).not.toMatch(/adaptador-disponibilidade-simulado|servidor-simulado|criarServidorSimulado|criarAdaptadorSimulado|disponibilidadePublica|disponibilidade\.js|fontesSinteticas/);
        }
    });
});

describe('pagamento sem reserva temporária na tela (RO-13)', () => {
    const CARTAO = { metodo: 'cartao_credito', avisoCiente: true };
    /** Duas das três linhas das 21h30 já confirmadas: a do teste é a última. */
    async function lotarMenosUma(servidor) {
        for (const chaveFixa of ['chave-ocupacao-0001', 'chave-ocupacao-0002']) {
            await servidor.pagamento.iniciar({
                chaveIdempotencia: chaveFixa, cliente: CLIENTE, pedido: { data: dia(2), horario: '21:30', adultos: 2, criancas: 0 }
            });
            await servidor.pagamento.pagar(chaveFixa, 'tentativa-' + chaveFixa, CARTAO);
            servidor.controles.aprovar(chaveFixa);
        }
    }
    async function naPagina(opcoes) {
        const t = await montar({ preparar: lotarMenosUma, ...opcoes });
        await t.ateRevisao();
        t.$('concluir').click();
        await passar();
        return t;
    }
    const titulo = t => t.$('titulo-acompanhamento').textContent;
    const chave = t => t.chamadas.chaves.at(-1);
    const clicar = async (t, id) => { t.$(id).click(); await passar(); };
    const livre = async (t, horario = '21:30') => (await t.servidor.disponibilidade.consultarDisponibilidade({ data: dia(2), adultos: 2, criancas: 0 }))
        .horarios.find(h => h.horario === horario).disponivel;
    const perdida = () => Promise.reject(new Error('sem resposta'));
    const ciente = t => { if (!t.$('aviso-ciente').checked) t.$('aviso-ciente').click(); };
    const metodo = (t, valor) => t.d.querySelector(`#metodos input[value="${valor}"]`).click();
    /** O visitante lê os avisos, escolhe a forma de pagamento e paga. */
    const pagar = async (t, forma = 'cartao_credito') => { ciente(t); metodo(t, forma); await clicar(t, 'pagar'); };
    const intencaoNoServidor = async t => (await t.servidor.pagamento.consultar(chave(t))).intencao;

    it('VIS-06 apresenta o sinal das regras antes dos dados e na revisão', async () => {
        const fonte = simulado();
        const regras = await fonte.obterRegras();
        const t = await montar({ disponibilidade: { ...fonte, obterRegras: async () => ({ ...regras, sinalCentavos: 13550 }) } });
        expect(t.$('etapa-mesa').contains(t.$('sinal-inicial'))).toBe(true);
        expect(t.$('sinal-inicial').textContent.replace(/\s/g, ' ')).toBe('R$ 135,50');
        await t.ateRevisao();
        expect(t.$('sinal').textContent).toBe(t.$('sinal-inicial').textContent);
    });

    it('VIS-07 e VIS-11 mostram escolha, orientação provisória e progresso', async () => {
        const t = await montar();
        await t.buscar();
        t.radio('21:30').click();
        expect(t.$('mensagem').textContent).toContain('21:30');
        t.$('continuar').click();
        expect(t.$('marcador-dados').getAttribute('aria-current')).toBe('step');
        const aviso = t.$('privacidade-inicial');
        expect(aviso.textContent).toMatch(/dados fictícios.*em aprovação/);
        expect(aviso.compareDocumentPosition(t.$('nomeCompleto')) & t.janela.Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('VIS-10 e VIS-12 destacam pagamento e depois acompanhamento', async () => {
        const t = await naPagina();
        expect(t.$('fase').textContent).toContain('4 de 4');
        expect(t.$('atualizar-situacao').hidden).toBe(true);
        await pagar(t);
        expect(t.$('fase').textContent).toContain('Acompanhamento');
        expect(t.$('atualizar-situacao').hidden).toBe(false);
        expect(t.$('pagar').hidden).toBe(true);
    });

    it('VIS-04 separa registro, crédito e conciliação sem prometer nova devolução', () => {
        const base = { estado: 'pago_sem_reserva', pagamento: { situacao: 'estornado' },
            ocorrencias: ['sem_disponibilidade', 'pagamento_duplicado'], estorno: 'registrado' };
        const tela = telaDaReserva(base);
        expect(tela.titulo).toContain('Estorno registrado');
        expect(tela.texto).toContain('não confirma que o crédito');
        expect(tela.texto).not.toMatch(/será estornado|fará a devolução/);
        expect(tela.ocorrencias[0]).not.toContain('Pendente');
        expect(tela.ocorrencias[1]).toContain('Pendente de conciliação');
        expect(telaDaReserva({ ...base, pagamento: { situacao: 'aprovado' }, estorno: 'manual_pendente' }).texto).toContain('ainda está pendente');
    });

    it('depois da revisão há pagamento, não mesa separada: sem prazo e sem alterar a disponibilidade', async () => {
        const t = await naPagina();
        expect([titulo(t), t.$('pagamento-form').hidden, t.$('pagar').disabled]).toEqual(['Pagamento do sinal', false, true]);
        expect(t.$('res-sinal').textContent.replace(/\s/g, ' ')).toBe('R$ 200,00');
        expect(t.$('situacao-texto').textContent).toContain('Sua reserva ainda não existe');
        expect(t.d.activeElement).toBe(t.$('titulo-acompanhamento'));
        expect((await intencaoNoServidor(t)).id).toBe(t.$('res-id').textContent);
        expect(await livre(t)).toBe(true);
        expect(t.chamadas.pagamentos).toBe(1);
    });

    it('não há contagem regressiva, prazo, mesa separada, expiração nem desistência em nenhum estado (teste 12)', async () => {
        const PROIBIDO = /prazo|mesa separada|expir|cronômetro|contagem|desist|liberar a mesa|minutos/i;
        const t = await naPagina();
        const texto = () => `${t.$('fluxo').textContent} ${t.$('acompanhamento').textContent}`;
        const conferir = momento => {
            expect(texto(), momento).not.toMatch(PROIBIDO);
            expect(t.d.querySelector('[role="timer"], #contagem, #prazo, #prazo-bloco, #desistir, #desistir-sim, #manter'), momento).toBeNull();
        };
        conferir('antes de pagar');
        await pagar(t);
        conferir('pendente');
        t.servidor.controles.recusar(chave(t));
        await clicar(t, 'atualizar-situacao');
        conferir('recusado');
        await clicar(t, 'pagar');
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        conferir('confirmada');
        expect(titulo(t)).toBe('Reserva confirmada');
    });

    it('os avisos obrigatórios aparecem antes do pagamento e o pagamento depende deles (teste 13)', async () => {
        const t = await naPagina();
        expect([...t.$('avisos-pagamento').children].map(li => li.textContent)).toEqual([...AVISOS_ANTES_DO_PAGAMENTO]);
        expect(t.$('avisos-pagamento').textContent.toLowerCase()).toContain('pagamento pendente não reserva mesa');
        expect(t.$('avisos-pagamento').textContent).toContain('Outro atendimento pode ocupar este horário');
        expect(t.$('pagar').disabled).toBe(true);
        ciente(t);
        expect(t.$('pagar').disabled).toBe(true); // falta a forma de pagamento
        t.$('aviso-ciente').click();
        metodo(t, 'pix');
        expect(t.$('pagar').disabled).toBe(true); // falta a ciência dos avisos
        ciente(t);
        expect(t.$('pagar').disabled).toBe(false);
        t.$('aviso-ciente').click();
        t.$('pagar').dispatchEvent(new t.janela.Event('click'));
        await passar();
        expect(t.chamadas.cobrancas).toBe(0);
        expect((await intencaoNoServidor(t)).pagamento.quantidade).toBe(0);
    });

    it('o servidor simulado também exige a ciência dos avisos: sem ela, nada é cobrado', async () => {
        const t = await naPagina();
        const sem = await t.servidor.pagamento.pagar(chave(t), 'tentativa-de-teste-9999', { metodo: 'pix' });
        expect(sem.situacao).toBe('aviso_obrigatorio');
        expect((await intencaoNoServidor(t)).pagamento.quantidade).toBe(0);
    });

    it.each([['cartao_credito', 'Cartão de crédito'], ['pix', 'PIX']])('%s: pagamento pendente não reserva mesa nem muda a disponibilidade (teste 1)', async (forma, nome) => {
        const t = await naPagina();
        await pagar(t, forma);
        expect([titulo(t), t.$('pagamento-form').hidden, t.$('pagar').hidden]).toEqual(['Pagamento pendente', true, true]);
        expect(t.$('res-pagamento').textContent).toBe(`${nome}, pendente`);
        expect(t.$('situacao-texto').textContent).toContain('pagamento pendente não reserva mesa');
        expect(t.chamadas.opcoes.at(-1)).toEqual({ metodo: forma, avisoCiente: true });
        expect(await livre(t)).toBe(true);
        expect((await intencaoNoServidor(t)).estado).toBe('aberta');
    });

    it('clique duplicado em pagar pede uma única cobrança', async () => {
        const t = await naPagina();
        ciente(t);
        metodo(t, 'pix');
        t.$('pagar').click();
        t.$('pagar').dispatchEvent(new t.janela.Event('click'));
        await passar();
        expect(t.chamadas.cobrancas).toBe(1);
    });

    it('a reserva só aparece quando o servidor a confirma, depois do pagamento verificado (teste 3)', async () => {
        const t = await naPagina();
        await pagar(t);
        expect(titulo(t)).toBe('Pagamento pendente');
        t.servidor.controles.aprovar(chave(t));
        expect(titulo(t)).toBe('Pagamento pendente'); // a página só muda quando consulta o servidor
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('nova-reserva').hidden, t.$('atendimento').hidden]).toEqual(['Reserva confirmada', false, true]);
        expect(t.$('situacao-texto').textContent).toContain('Confirmação fictícia');
        expect(await livre(t)).toBe(false);
    });

    it('pagamento recusado não cria reserva e permite tentar de novo (teste 2)', async () => {
        const t = await naPagina();
        await pagar(t);
        t.servidor.controles.recusar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('pagar').disabled, t.$('pagamento-form').hidden]).toEqual(['Pagamento recusado', false, false]);
        expect(await livre(t)).toBe(true);
        expect((await intencaoNoServidor(t)).estado).toBe('aberta');
        await clicar(t, 'pagar');
        expect(titulo(t)).toBe('Pagamento pendente');
    });

    it('aprovado sem disponibilidade: aviso imediato, atendimento humano, nenhuma reserva (teste 4)', async () => {
        const t = await naPagina();
        await pagar(t, 'pix');
        t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30'); // outro atendimento levou a última linha
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada');
        expect(t.$('situacao-texto').textContent).toContain(ORIENTACAO_ATENDIMENTO);
        expect(t.$('situacao-texto').textContent).toContain('Estorno integral: o atendimento fará a devolução manualmente');
        expect(t.$('ocorrencias').textContent).toContain('O horário foi ocupado antes da confirmação');
        expect([t.$('atendimento').hidden, t.$('pagamento-form').hidden, t.$('pagar').hidden, t.$('nova-reserva').hidden]).toEqual([false, true, true, false]);
        expect(t.$('atendimento').querySelector('a').href).toContain('hotelvalledincanto');
        expect(t.$('res-pagamento').textContent).toBe('PIX, aprovado');
        expect((await intencaoNoServidor(t)).estado).toBe('pago_sem_reserva');
        expect(t.$('acompanhamento').textContent).not.toMatch(/Reserva confirmada/);
        t.servidor.controles.estornarManual(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(t.$('situacao-texto').textContent).toContain('Estorno integral registrado (simulado');
        expect(t.$('res-pagamento').textContent).toBe('PIX, estornado');
    });

    it('dois visitantes pagam pela última linha: a primeira transação verificada confirma, a outra vira ocorrência (teste 5)', async () => {
        const servidor = criarServidorSimulado({ agora: meioDia, atrasoMs: 0 });
        await lotarMenosUma(servidor);
        const [a, b] = [await montar({ servidor }), await montar({ servidor })];
        for (const t of [a, b]) {
            await t.ateRevisao();
            await clicar(t, 'concluir');
            await pagar(t);
        }
        expect(await livre(a)).toBe(true);
        servidor.controles.aprovar(chave(b));
        servidor.controles.aprovar(chave(a));
        await clicar(a, 'atualizar-situacao');
        await clicar(b, 'atualizar-situacao');
        expect([titulo(b), titulo(a)]).toEqual(['Reserva confirmada', 'Pagamento aprovado, reserva não efetuada']);
        expect(a.$('situacao-texto').textContent).toContain('estornado integralmente');
        expect(await livre(a)).toBe(false);
    });

    it('a disponibilidade pode mudar entre a pré-verificação e o pagamento: sem horário, nada é cobrado (teste 6)', async () => {
        const t = await naPagina({ pagamento: s => ({
            async preVerificar(pedido) {
                const previa = await s.pagamento.preVerificar(pedido);
                s.controles.ocuparPelaRecepcao(pedido.data, pedido.horario);
                return previa;
            }
        }) });
        await pagar(t);
        expect(t.chamadas.cobrancas).toBe(1);
        expect((await intencaoNoServidor(t)).pagamento.quantidade).toBe(0);
        expect(t.$('aviso-operacao').textContent).toContain('deixou de estar disponível antes do pagamento');
        expect([t.$('pagamento-form').hidden, t.$('nova-reserva').hidden]).toEqual([true, false]);
    });

    it('notificação duplicada e reprocessamento não repetem a reserva nem a ocorrência (testes 7 e 8)', async () => {
        const t = await naPagina();
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        for (let n = 0; n < 3; n++) expect(t.servidor.controles.repetirAviso(chave(t))).toBe('duplicada');
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('ocorrencias').children.length]).toEqual(['Reserva confirmada', 0]);
        expect(await livre(t)).toBe(false);
    });

    it('evento fora de ordem não desfaz a confirmação nem cria ocorrência (teste 10)', async () => {
        const t = await naPagina();
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        expect(t.servidor.controles.avisoAtrasado(chave(t))).toBe('desatualizada');
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('ocorrencias').children.length, t.$('res-pagamento').textContent]).toEqual(['Reserva confirmada', 0, 'Cartão de crédito, aprovado']);
    });

    it('pagamento em duplicidade fica visível na reserva confirmada', async () => {
        const t = await naPagina();
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        t.servidor.controles.pagarEmDuplicidade(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(titulo(t)).toBe('Reserva confirmada');
        expect(t.$('ocorrencias').textContent).toContain('duplicidade');
    });

    it('estorno posterior aparece sem desfazer a confirmação e a conciliação é do servidor', async () => {
        const t = await naPagina();
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        t.servidor.controles.avisarCobranca(chave(t), 0, 'estornado');
        await clicar(t, 'atualizar-situacao');
        expect(titulo(t)).toBe('Reserva confirmada');
        expect(t.$('ocorrencias').textContent).toContain('estornado ou contestado');
        expect(t.$('situacao-texto').textContent).toContain('mesmo com esta página fechada');
        expect(t.$('situacao-texto').textContent).not.toMatch(/estorno automático|reembols/i);
    });

    it('recarregar a página não reserva nada, não mostra estado antigo e não usa armazenamento (teste 11)', async () => {
        const servidor = criarServidorSimulado({ agora: meioDia, atrasoMs: 0 });
        await lotarMenosUma(servidor);
        const antes = await montar({ servidor });
        await antes.ateRevisao();
        await clicar(antes, 'concluir');
        await pagar(antes);
        const idAntigo = antes.$('res-id').textContent;
        expect(titulo(antes)).toBe('Pagamento pendente');
        // "Recarregar": uma nova página sobre o mesmo servidor. A página antiga some com seu estado.
        antes.janela.close();
        const depois = await montar({ servidor });
        expect([depois.etapa(), depois.$('acompanhamento').hidden, depois.$('fluxo').hidden, depois.$('continuar').disabled]).toEqual(['mesa', true, false, true]);
        expect([depois.$('data').value, depois.$('nomeCompleto').value]).toEqual(['', '']);
        expect(depois.$('controles-demo').hidden).toBe(true);
        // O pagamento pendente do outro carregamento não ocupou nada: a última linha ainda aparece livre.
        await depois.ateRevisao();
        expect(depois.etapa()).toBe('revisao');
        await clicar(depois, 'concluir');
        expect(depois.$('res-id').textContent).not.toBe(idAntigo);
        expect(titulo(depois)).toBe('Pagamento do sinal');
        // Se o provedor aprovar o pagamento esquecido, o servidor (e não a página) cria a reserva uma única vez.
        servidor.controles.aprovar(chave(antes));
        expect(servidor.controles.repetirAviso(chave(antes))).toBe('duplicada');
        expect(await livre(depois)).toBe(false);
        expect((await servidor.pagamento.consultar(chave(antes))).intencao.estado).toBe('confirmada');
    });

    it('avisa antes de recarregar só enquanto há pagamento pendente ou estorno a acompanhar', async () => {
        const t = await naPagina();
        const sair = () => !t.janela.dispatchEvent(new t.janela.Event('beforeunload', { cancelable: true }));
        expect(sair()).toBe(false);
        await pagar(t);
        expect(sair()).toBe(true);
        t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(sair()).toBe(true); // estorno manual pendente
        t.servidor.controles.estornarManual(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(sair()).toBe(false);
    });

    it('consulta sozinha enquanto o pagamento está pendente', async () => {
        let tique = 0;
        const t = await naPagina({ intervaloMs: 1, agora: () => meioDia().getTime() + (tique += 10) });
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        await passar();
        await passar();
        expect(titulo(t)).toBe('Reserva confirmada');
    });

    it('sem resposta ao criar a intenção, consulta antes e não cria outra', async () => {
        const t = await naPagina({ pagamento: s => ({ iniciar: async pedido => { await s.pagamento.iniciar(pedido); throw new Error('x'); } }) });
        expect([titulo(t), t.chamadas.pagamentos]).toEqual(['Pagamento do sinal', 1]);
    });

    it('sem resposta nem consulta, repetir consulta primeiro e não cria duas intenções', async () => {
        let caiu = true;
        const t = await naPagina({ pagamento: s => ({
            iniciar: async pedido => { await s.pagamento.iniciar(pedido); throw new Error('x'); },
            consultar: c => (caiu ? perdida() : s.pagamento.consultar(c))
        }) });
        expect(t.$('resultado').textContent).toContain('Não foi possível concluir');
        caiu = false;
        await clicar(t, 'concluir');
        expect([titulo(t), t.chamadas.pagamentos, t.chamadas.chaves[0]]).toEqual(['Pagamento do sinal', 1, t.chamadas.chaves[0]]);
        expect(await livre(t)).toBe(true);
    });

    it('sem resposta ao pagar, avisa que pode não ter falhado e consulta', async () => {
        let t;
        t = await naPagina({ pagamento: { pagar: async (c, tentativa, opcoes) => { await t.servidor.pagamento.pagar(c, tentativa, opcoes); throw new Error('x'); } } });
        await pagar(t);
        expect([titulo(t), t.$('pagar').hidden]).toEqual(['Pagamento pendente', true]);
        expect(t.$('aviso-operacao').textContent).toContain('não significa que o pagamento falhou');
    });

    it('alterar um pedido de resultado desconhecido usa outra chave, sem reter nem cancelar nada', async () => {
        let falhar = true;
        const t = await naPagina({ pagamento: s => ({
            iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); if (falhar) throw new Error('x'); return r; },
            consultar: c => (falhar ? perdida() : s.pagamento.consultar(c))
        }) });
        const primeira = chave(t);
        expect(await livre(t)).toBe(true); // a intenção sem resposta não ocupou a última linha
        await clicar(t, 'corrigir-dados');
        t.preencher('observacoes', 'Mudou o pedido'); // outro pedido, outra chave
        falhar = false;
        t.disparar('etapa-dados', 'submit');
        await clicar(t, 'concluir');
        expect([titulo(t), chave(t) === primeira]).toEqual(['Pagamento do sinal', false]);
        expect(await livre(t)).toBe(true);
    });

    it('se o servidor informar que o horário acabou, volta à escolha do horário e a chave não é reaproveitada', async () => {
        let ocupar = true;
        const t = await montar({ preparar: lotarMenosUma, pagamento: s => ({
            iniciar: async pedido => {
                if (ocupar) s.controles.ocuparPelaRecepcao(dia(2), '21:30'); // outra pessoa leva a última linha entre a conferência e o pedido
                return s.pagamento.iniciar(pedido);
            }
        }) });
        await t.ateRevisao();
        await clicar(t, 'concluir');
        expect([t.etapa(), t.$('acompanhamento').hidden, t.$('continuar').disabled, t.$('horarios').hidden]).toEqual(['mesa', true, true, true]);
        expect(t.$('mensagem').textContent).toContain('deixou de estar disponível');
        ocupar = false;
        await t.ateRevisao(CLIENTE, '22:00');
        await clicar(t, 'concluir');
        expect(t.chamadas.chaves).toHaveLength(2);
        expect(t.chamadas.chaves[1]).not.toBe(t.chamadas.chaves[0]);
        expect(titulo(t)).toBe('Pagamento do sinal');
    });

    it('o aviso de falha na consulta some quando a consulta volta', async () => {
        let caiu = true;
        const t = await naPagina({ pagamento: s => ({ consultar: c => (caiu ? perdida() : s.pagamento.consultar(c)) }) });
        await clicar(t, 'atualizar-situacao');
        expect(t.$('aviso-operacao').textContent).toContain('Não foi possível conferir');
        caiu = false;
        t.d.dispatchEvent(new t.janela.Event('visibilitychange'));
        await passar();
        expect(t.$('aviso-operacao').textContent).toBe('');
    });

    it('ao voltar à página (aba visível ou página restaurada), consulta o servidor e mostra o que mudou', async () => {
        const t = await naPagina();
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        expect(titulo(t)).toBe('Pagamento pendente');
        t.janela.dispatchEvent(new t.janela.Event('pageshow'));
        await passar();
        expect(titulo(t)).toBe('Reserva confirmada');
        t.servidor.controles.estornarManual(chave(t));
        t.d.dispatchEvent(new t.janela.Event('visibilitychange'));
        await passar();
        expect(t.$('ocorrencias').textContent).toContain('estornado ou contestado');
        expect(titulo(t)).toBe('Reserva confirmada');
    });

    it('os controles da demonstração fazem o papel do provedor e da recepção', async () => {
        let painel = () => {};
        const t = await montar({ aoMudarReserva: r => painel(r) });
        painel = ligarControles(t.d, t.servidor.controles, t.handle);
        expect(t.$('controles-demo').hidden).toBe(true);
        expect(t.d.querySelector('[data-controle="adiantar"]')).toBeNull(); // não há relógio de prazo para adiantar
        await t.ateRevisao();
        await clicar(t, 'concluir');
        const usar = async controle => {
            t.d.querySelector(`[data-controle="${controle}"]`).click();
            await passar();
            return t.$('controle-resultado').textContent;
        };
        expect([t.$('controles-demo').hidden, await usar('aprovar')]).toEqual([false, 'Ainda não há pagamento iniciado.']);
        await pagar(t);
        expect(await usar('aprovar')).toContain('reserva efetuada');
        expect(await usar('repetirAviso')).toContain('Aviso repetido');
        expect(await usar('avisoAtrasado')).toContain('Aviso antigo');
        expect(titulo(t)).toBe('Reserva confirmada');
        expect(await usar('ocuparPelaRecepcao')).toContain('ocupou as linhas livres');
        await clicar(t, 'nova-reserva');
        expect(t.$('controles-demo').hidden).toBe(true);
    });

    it('os controles registram o pagamento sem disponibilidade e o estorno integral manual', async () => {
        let painel = () => {};
        const t = await montar({ aoMudarReserva: r => painel(r) });
        painel = ligarControles(t.d, t.servidor.controles, t.handle);
        await t.ateRevisao();
        await clicar(t, 'concluir');
        await pagar(t);
        const usar = async controle => { t.d.querySelector(`[data-controle="${controle}"]`).click(); await passar(); return t.$('controle-resultado').textContent; };
        await usar('ocuparPelaRecepcao');
        expect(await usar('aprovar')).toContain('sem disponibilidade');
        expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada');
        expect(await usar('estornarManual')).toContain('Aviso registrado');
        expect(t.$('situacao-texto').textContent).toContain('Estorno integral registrado');
    });

    it('resposta atrasada não desfaz uma situação mais nova', async () => {
        const pendentes = [];
        let t;
        let segurar = false;
        t = await naPagina({ pagamento: { consultar: async c => {
            const resposta = await t.servidor.pagamento.consultar(c);
            return segurar ? new Promise(ok => pendentes.push(() => ok(resposta))) : resposta;
        } } });
        segurar = true;
        await clicar(t, 'atualizar-situacao');
        segurar = false;
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        pendentes[0]();
        await passar();
        expect(titulo(t)).toBe('Reserva confirmada');
    });

    it('fazer outra reserva volta ao começo e usa uma chave nova', async () => {
        const t = await naPagina();
        const primeira = chave(t);
        await pagar(t);
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        await clicar(t, 'nova-reserva');
        expect([t.etapa(), t.$('fluxo').hidden, t.$('acompanhamento').hidden, t.$('continuar').disabled]).toEqual(['mesa', false, true, true]);
        expect(t.$('data').value).toBe(dia(2));
        await t.ateRevisao(CLIENTE, '22:00');
        await clicar(t, 'concluir');
        expect([titulo(t), chave(t) === primeira]).toEqual(['Pagamento do sinal', false]);
    });

    /* ---- Revisão independente do PR #23, mantida no novo fluxo ---- */

    const cobrancasNoServidor = async t => (await intencaoNoServidor(t)).pagamento.quantidade;
    it('bloqueia antes do envio se a recepção já ocupou a vaga', async () => {
        const t = await naPagina();
        t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
        await pagar(t);
        expect(t.chamadas.tentativas).toEqual([]);
        expect(await cobrancasNoServidor(t)).toBe(0);
        expect(t.$('pagar').hidden).toBe(true);
    });

    it('prévia atrasada não autoriza método alterado nem cria tentativa', async () => {
        let liberar;
        const t = await naPagina({ pagamento: s => ({
            preVerificar: p => new Promise(ok => { liberar = () => ok(s.pagamento.preVerificar(p)); })
        }) });
        await pagar(t);
        metodo(t, 'pix');
        liberar();
        await passar();
        expect(t.chamadas.tentativas).toEqual([]);
        expect(t.$('pagar').disabled).toBe(false);
    });

    it('reconsultas preservam intenção e cobrança pendente até recusa explícita', async () => {
        let previas = 0;
        const t = await naPagina({ pagamento: s => ({
            preVerificar: p => { previas++; return s.pagamento.preVerificar(p); }
        }) });
        const id = chave(t);
        await pagar(t);
        for (let i = 0; i < 3; i++) {
            await clicar(t, 'atualizar-situacao');
            await clicar(t, 'pagar');
        }
        expect([previas, t.chamadas.cobrancas, await cobrancasNoServidor(t)]).toEqual([1, 1, 1]);
        t.servidor.controles.recusar(id);
        await clicar(t, 'atualizar-situacao');
        await pagar(t, 'pix');
        expect([chave(t), previas, await cobrancasNoServidor(t)]).toEqual([id, 2, 2]);
    });

    it('confirmação não regride com duplicidade posterior nem libera nova cobrança', async () => {
        const t = await naPagina();
        await pagar(t);
        const pendente = await intencaoNoServidor(t);
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        t.servidor.controles.pagarEmDuplicidade(chave(t));
        await clicar(t, 'atualizar-situacao');
        const atual = await intencaoNoServidor(t);
        expect(atual.ocorrencias).toContain('pagamento_duplicado');
        expect(transicaoValida(atual, pendente)).toBe(false);
        expect(titulo(t)).toBe('Reserva confirmada');
        expect(t.$('pagar').disabled).toBe(true);
    });

    const IDENTIDADE = /^[0-9a-f]{32}$/;

    it('P1: cada pagamento pedido pelo visitante tem identidade própria; repetir sem resposta usa a mesma', async () => {
        let perder = true;
        let caiu = true;
        const t = await naPagina({ pagamento: s => ({
            pagar: async (c, tentativa, opcoes) => { const r = await s.pagamento.pagar(c, tentativa, opcoes); if (perder) throw new Error('x'); return r; },
            consultar: c => (caiu ? perdida() : s.pagamento.consultar(c))
        }) });
        await pagar(t);
        await clicar(t, 'pagar'); // sem saber o resultado do primeiro, repete o mesmo pedido
        const [primeira, repetida] = t.chamadas.tentativas;
        expect(primeira).toMatch(IDENTIDADE);
        expect(repetida).toBe(primeira);
        perder = false;
        caiu = false;
        expect(await cobrancasNoServidor(t)).toBe(1);
        t.servidor.controles.recusar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(titulo(t)).toBe('Pagamento recusado');
        await clicar(t, 'pagar'); // ação explícita depois da recusa: identidade nova
        const nova = t.chamadas.tentativas.at(-1);
        expect(nova).toMatch(IDENTIDADE);
        expect(nova).not.toBe(primeira);
        expect(await cobrancasNoServidor(t)).toBe(2);
    });

    it('P1: a identidade só é renovada por recusa dessa tentativa, não pela recusa de uma anterior', async () => {
        let alcanca = false;
        const t = await naPagina({ pagamento: s => ({
            pagar: (c, tentativa, opcoes) => (alcanca ? s.pagamento.pagar(c, tentativa, opcoes) : perdida())
        }) });
        alcanca = true;
        await pagar(t);
        t.servidor.controles.recusar(chave(t));
        await clicar(t, 'atualizar-situacao');         // a primeira cobrança foi recusada
        alcanca = false;
        await clicar(t, 'pagar');                       // nova tentativa do visitante, que não chega ao servidor
        await clicar(t, 'pagar');                       // repetida: ainda é a mesma ação, não uma nova
        alcanca = true;
        await clicar(t, 'pagar');
        const [, segunda, repetida, terceira] = t.chamadas.tentativas;
        expect([repetida, terceira]).toEqual([segunda, segunda]);
        expect(await cobrancasNoServidor(t)).toBe(2);
    });

    describe('P3: sessões de acompanhamento isoladas', () => {
        /** A intenção A é concluída na página, com uma operação dela ainda sem resposta; depois abre-se a B. */
        async function aposTrocaDeIntencao({ retidas }) {
            const pendentes = [];
            let dela = null;
            const retida = nome => (retidas.includes(nome) && dela !== null);
            const t = await naPagina({ pagamento: s => ({
                consultar: c => (retida('consultar') && c === dela ? new Promise((ok, recusar) => pendentes.push({ ok, recusar })) : s.pagamento.consultar(c)),
                // O pedido chega ao servidor, mas a resposta fica retida até o teste soltá-la.
                pagar: async (c, tentativa, opcoes) => {
                    const resposta = await s.pagamento.pagar(c, tentativa, opcoes);
                    return retida('pagar') && c === dela ? new Promise((ok, recusar) => pendentes.push({ ok, recusar })) : resposta;
                }
            }) });
            dela = chave(t);
            return { t, pendentes };
        }
        const abrirOutra = async t => {
            await clicar(t, 'nova-reserva');
            await t.ateRevisao(CLIENTE, '22:00');
            await clicar(t, 'concluir');
        };

        it('consulta antiga que falha depois da abertura da nova intenção não altera a nova tela', async () => {
            const { t, pendentes } = await aposTrocaDeIntencao({ retidas: ['consultar'] });
            await pagar(t);
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');       // não retida: ainda não houve resposta perdida
            t.$('atualizar-situacao').click();           // consulta da intenção A fica sem resposta
            await passar();
            await abrirOutra(t);
            expect(titulo(t)).toBe('Pagamento do sinal');
            pendentes[0].recusar(new Error('x'));
            await passar();
            expect(t.$('aviso-operacao').textContent).toBe('');
            expect(titulo(t)).toBe('Pagamento do sinal');
        });

        it('operação antiga que termina depois não libera nem avisa a operação da nova intenção', async () => {
            const { t, pendentes } = await aposTrocaDeIntencao({ retidas: ['pagar'] });
            ciente(t);
            metodo(t, 'pix');
            t.$('pagar').click();                         // pagamento da intenção A sem resposta
            await passar();
            t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');        // A passa a pago_sem_reserva, com a operação ainda pendente
            expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada');
            await abrirOutra(t);
            await pagar(t);                               // operação da intenção B
            const antes = t.chamadas.cobrancas;
            pendentes[0].recusar(new Error('x'));         // a de A falha agora
            await passar();
            expect(t.$('aviso-operacao').textContent).toBe('');
            expect(titulo(t)).toBe('Pagamento pendente');
            expect(t.chamadas.cobrancas).toBe(antes);
        });
    });

    describe('P3 (continuação): o que a sessão antiga não pode tocar', () => {
        it('resposta antiga bem-sucedida não é repassada como a intenção atual', async () => {
            const mudancas = [];
            const pendentes = [];
            let reter = null;
            const t = await naPagina({
                aoMudarReserva: reserva => mudancas.push(reserva?.id ?? null),
                pagamento: s => ({ consultar: c => (c === reter ? new Promise(ok => pendentes.push(ok)) : s.pagamento.consultar(c)) })
            });
            await pagar(t);
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            const antiga = chave(t);
            const idAntiga = t.$('res-id').textContent;
            reter = antiga;
            await clicar(t, 'atualizar-situacao');
            await clicar(t, 'nova-reserva');
            await t.ateRevisao(CLIENTE, '22:00');
            await clicar(t, 'concluir');
            const idNova = t.$('res-id').textContent;
            expect(idNova).not.toBe(idAntiga);
            pendentes[0](await t.servidor.pagamento.consultar(antiga));
            await passar();
            expect(mudancas.at(-1)).toBe(idNova);
            expect(t.$('res-id').textContent).toBe(idNova);
        });

        it('operação antiga que termina depois de a página voltar ao início não deixa erro nem mensagem', async () => {
            const pendentes = [];
            let reter = false;
            const t = await naPagina({ pagamento: s => ({
                pagar: async (c, tentativa, opcoes) => {
                    const resposta = await s.pagamento.pagar(c, tentativa, opcoes);
                    return reter ? new Promise((ok, recusar) => pendentes.push({ ok, recusar })) : resposta;
                }
            }) });
            reter = true;
            ciente(t);
            metodo(t, 'pix');
            t.$('pagar').click();
            await passar();
            t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            await clicar(t, 'nova-reserva');
            pendentes[0].recusar(new Error('x'));
            await passar();
            expect([t.$('aviso-operacao').textContent, t.$('acompanhamento').hidden, t.$('fluxo').hidden]).toEqual(['', true, false]);
        });
    });

    describe('P4: acompanhamento financeiro depois de um pagamento sem reserva', () => {
        const ritmo = () => { let tique = 0; return { intervaloMs: 1, agora: () => meioDia().getTime() + (tique += 10) }; };

        it('cobrança recusada continua sendo conferida e mostra a aprovação tardia sem reserva', async () => {
            const t = await naPagina(ritmo());
            await pagar(t);
            t.servidor.controles.recusar(chave(t));
            await clicar(t, 'atualizar-situacao');
            t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
            t.servidor.controles.avisarCobranca(chave(t), 0, 'aprovado'); // o provedor aprova a cobrança recusada
            for (let i = 0; i < 6; i++) await passar();
            expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada');
            expect(t.$('res-pagamento').textContent).toBe('Cartão de crédito, aprovado');
            await clicar(t, 'nova-reserva');
        });

        it('pagamento aprovado sem reserva explica que a conciliação é do servidor e não promete estorno automático', async () => {
            const t = await naPagina();
            await pagar(t);
            t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            expect(t.$('ocorrencias').textContent).toContain('ocupado antes da confirmação');
            expect(t.$('situacao-texto').textContent).toContain('mesmo com esta página fechada');
            expect(t.$('situacao-texto').textContent).not.toMatch(/estorno automático/i);
        });

        it('todo motivo de ocorrência conhecido tem texto próprio, nunca o genérico', () => {
            for (const motivo of MOTIVOS_CONHECIDOS) {
                const { ocorrencias } = telaDaReserva({ estado: 'confirmada', pagamento: { situacao: 'aprovado' }, ocorrencias: [motivo], estorno: null });
                expect(ocorrencias[0], motivo).not.toContain('Há uma ocorrência financeira');
            }
        });
    });

    describe('P5: respostas do servidor conferidas contra a intenção esperada', () => {
        const VISAO = {
            id: 'DEMO-0000ABCD', estado: 'aberta', data: dia(2), horario: '21:30', adultos: 2, criancas: 0, valorCentavos: 20000,
            pagamento: { situacao: 'nenhum', metodo: null, quantidade: 0 }, ocorrencias: [], estorno: null
        };
        const ESPERADO = { data: dia(2), horario: '21:30', adultos: 2, criancas: 0, valorCentavos: 20000 };
        const com = alteracoes => ({ ...VISAO, ...alteracoes });
        const aprovado = (extra = {}) => ({ situacao: 'aprovado', metodo: 'pix', quantidade: 1, ...extra });

        it('aceita uma resposta coerente com o pedido', () => {
            expect(visaoValida(VISAO, ESPERADO)).toBe(true);
            expect(visaoValida(VISAO, { ...ESPERADO, id: VISAO.id })).toBe(true);
        });

        it('recusa intenção de outra identidade, data, horário, grupo ou valor', () => {
            for (const outra of [com({ id: 'DEMO-OUTRA' }), com({ data: dia(3) }), com({ horario: '21:00' }),
                com({ adultos: 3 }), com({ criancas: 1 }), com({ valorCentavos: 10000 })]) {
                expect(visaoValida(outra, { ...ESPERADO, id: VISAO.id })).toBe(false);
            }
        });

        it('recusa campos ausentes, fora de formato, incoerentes ou do modelo revogado', () => {
            const ruins = [
                com({ adultos: undefined }), com({ criancas: -1 }), com({ adultos: 2.5 }), com({ valorCentavos: 0 }),
                com({ data: '9/12' }), com({ horario: '25:00' }), com({ id: '' }),
                com({ pagamento: { situacao: 'nenhum', metodo: null } }), com({ pagamento: { situacao: 'nenhum', metodo: null, quantidade: -1 } }),
                com({ pagamento: { situacao: 'nenhum', metodo: null, quantidade: 1 } }), com({ pagamento: { situacao: 'pendente', metodo: 'pix', quantidade: 0 } }),
                com({ pagamento: { situacao: 'pendente', metodo: 'boleto', quantidade: 1 } }), com({ pagamento: { situacao: 'pendente', metodo: null, quantidade: 1 } }),
                com({ ocorrencias: ['inventada'] }), com({ ocorrencias: [1] }), com({ ocorrencias: ['pagamento_duplicado'] }),
                com({ estado: 'confirmada' }), com({ estado: 'confirmada', pagamento: { situacao: 'pendente', metodo: 'pix', quantidade: 1 } }),
                com({ pagamento: aprovado() }),                          // aprovado sem reserva exige a ocorrência que explica
                com({ estado: 'pago_sem_reserva', pagamento: aprovado(), ocorrencias: ['sem_disponibilidade'] }), // falta o estorno
                com({ estado: 'pago_sem_reserva', pagamento: aprovado(), ocorrencias: ['pagamento_duplicado'], estorno: 'manual_pendente' }),
                com({ estado: 'aberta', estorno: 'manual_pendente' }), com({ estado: 'pago_sem_reserva', pagamento: aprovado(), ocorrencias: ['sem_disponibilidade'], estorno: 'automatico' }),
                com({ estado: 'aguardando_pagamento' }), com({ estado: 'expirada' }), com({ estado: 'cancelada' })
            ];
            for (const ruim of ruins) expect(visaoValida(ruim, ESPERADO), JSON.stringify(ruim)).toBe(false);
        });

        it('aceita as combinações legítimas, inclusive ocorrência financeira depois da confirmação', () => {
            const boas = [
                com({ estado: 'confirmada', pagamento: aprovado() }),
                com({ estado: 'confirmada', pagamento: aprovado({ situacao: 'estornado' }), ocorrencias: ['estorno_ou_contestacao'] }),
                com({ estado: 'confirmada', pagamento: aprovado({ quantidade: 2 }), ocorrencias: ['pagamento_duplicado'] }),
                com({ estado: 'pago_sem_reserva', pagamento: aprovado(), ocorrencias: ['sem_disponibilidade'], estorno: 'manual_pendente' }),
                com({ estado: 'pago_sem_reserva', pagamento: aprovado({ situacao: 'estornado' }), ocorrencias: ['antecedencia_insuficiente'], estorno: 'registrado' }),
                com({ pagamento: { situacao: 'recusado', metodo: 'cartao_credito', quantidade: 1 } }),
                com({ pagamento: aprovado({ situacao: 'estornado' }), ocorrencias: ['estorno_ou_contestacao'] })
            ];
            for (const boa of boas) expect(visaoValida(boa, ESPERADO), JSON.stringify(boa)).toBe(true);
        });

        it('a evolução entre duas respostas nunca volta atrás', () => {
            const confirmada = com({ estado: 'confirmada', pagamento: aprovado() });
            const semReserva = com({ estado: 'pago_sem_reserva', pagamento: aprovado(), ocorrencias: ['sem_disponibilidade'], estorno: 'manual_pendente' });
            expect(transicaoValida(VISAO, confirmada)).toBe(true);
            expect(transicaoValida(VISAO, semReserva)).toBe(true);
            expect(transicaoValida(confirmada, com({ ...confirmada, ocorrencias: ['pagamento_duplicado'], pagamento: aprovado({ quantidade: 2 }) }))).toBe(true);
            expect(transicaoValida(confirmada, VISAO)).toBe(false);                       // confirmada não volta a aberta
            expect(transicaoValida(confirmada, semReserva)).toBe(false);                  // nem troca por pagamento sem reserva
            expect(transicaoValida(semReserva, confirmada)).toBe(false);                  // nem o contrário
            expect(transicaoValida(semReserva, com({ ...semReserva, estorno: 'registrado', pagamento: aprovado({ situacao: 'estornado' }) }))).toBe(true);
            expect(transicaoValida(com({ ...semReserva, estorno: 'registrado', pagamento: aprovado({ situacao: 'estornado' }) }), semReserva)).toBe(false); // estorno não desfaz
            expect(transicaoValida(com({ pagamento: { situacao: 'pendente', metodo: 'pix', quantidade: 2 } }), com({ pagamento: { situacao: 'pendente', metodo: 'pix', quantidade: 1 } }))).toBe(false);
            expect(transicaoValida(semReserva, com({ ...semReserva, ocorrencias: [] }))).toBe(false); // ocorrência não some
            expect(transicaoValida(VISAO, com({ id: 'DEMO-OUTRA' }))).toBe(false);
        });

        it('o pedido que devolve outra intenção não abre o acompanhamento (identidade incompatível, teste 9)', async () => {
            const t = await montar({ pagamento: s => ({
                iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); return { ...r, intencao: { ...r.intencao, horario: '22:00' } }; }
            }) });
            await t.ateRevisao();
            await clicar(t, 'concluir');
            expect([t.$('acompanhamento').hidden, t.$('resultado').textContent]).toEqual([true, expect.stringContaining('Não foi possível concluir')]);
        });

        it('o pedido que devolve outro valor de sinal (valor incompatível) não abre o acompanhamento (teste 9)', async () => {
            const t = await montar({ pagamento: s => ({
                iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); return { ...r, intencao: { ...r.intencao, valorCentavos: 10000 } }; }
            }) });
            await t.ateRevisao();
            await clicar(t, 'concluir');
            expect(t.$('acompanhamento').hidden).toBe(true);
        });

        it('consulta que confirma outra intenção é ignorada, sem mudar a tela', async () => {
            let outra = false;
            const t = await naPagina({ pagamento: s => ({
                consultar: async c => { const r = await s.pagamento.consultar(c); return outra ? { ...r, intencao: { ...r.intencao, id: 'DEMO-OUTRA', estado: 'confirmada', pagamento: aprovado() } } : r; }
            }) });
            outra = true;
            await clicar(t, 'atualizar-situacao');
            expect([titulo(t), t.$('res-id').textContent === 'DEMO-OUTRA']).toEqual(['Pagamento do sinal', false]);
            expect(t.$('aviso-operacao').textContent).toContain('Não foi possível conferir');
        });

        it('resposta que desfaz uma reserva já confirmada é ignorada', async () => {
            let antiga = null;
            const t = await naPagina({ pagamento: s => ({ consultar: async c => (antiga ?? s.pagamento.consultar(c)) }) });
            await pagar(t);
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Reserva confirmada');
            antiga = { situacao: 'ok', intencao: { ...(await t.servidor.pagamento.consultar(chave(t))).intencao, estado: 'aberta', pagamento: { situacao: 'nenhum', metodo: null, quantidade: 0 } } };
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Reserva confirmada');
        });
    });

    describe('C01: acompanhamento financeiro depois da confirmação', () => {
        const ritmo = () => { let tique = 0; return { intervaloMs: 1, agora: () => meioDia().getTime() + (tique += 10) }; };
        const esperar = async t => { for (let i = 0; i < 8; i++) await passar(); return t; };
        /** Cria a reserva e a confirma, contando as consultas de situação que a página faz. */
        async function confirmada() {
            const contagem = { consultas: 0, emCurso: 0, maximoEmCurso: 0, chaves: [] };
            const t = await naPagina({
                ...ritmo(),
                pagamento: s => ({
                    consultar: async c => {
                        contagem.consultas++; contagem.chaves.push(c);
                        contagem.maximoEmCurso = Math.max(contagem.maximoEmCurso, ++contagem.emCurso);
                        try { return await s.pagamento.consultar(c); } finally { contagem.emCurso--; }
                    }
                })
            });
            await pagar(t);
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Reserva confirmada');
            return { t, contagem };
        }

        it('estorno depois da confirmação aparece sem interação, e a reserva continua confirmada', async () => {
            const { t } = await confirmada();
            t.servidor.controles.estornarManual(chave(t));
            await esperar(t);
            expect(titulo(t)).toBe('Reserva confirmada');
            expect(t.$('ocorrencias').textContent).toContain('estornado ou contestado');
            expect(t.$('res-pagamento').textContent).toBe('Cartão de crédito, estornado');
            expect((await intencaoNoServidor(t)).estado).toBe('confirmada');
            expect(await livre(t)).toBe(false); // nada foi liberado
        });

        it('pagamento duplicado posterior aparece sem interação', async () => {
            const { t } = await confirmada();
            t.servidor.controles.pagarEmDuplicidade(chave(t));
            await esperar(t);
            expect(titulo(t)).toBe('Reserva confirmada');
            expect(t.$('ocorrencias').textContent).toContain('duplicidade');
        });

        it('reversão de um pagamento aprovado aparece sem interação e não apaga a reserva', async () => {
            const { t } = await confirmada();
            t.servidor.controles.avisarCobranca(chave(t), 0, 'recusado');
            await esperar(t);
            expect(titulo(t)).toBe('Reserva confirmada');
            expect(t.$('ocorrencias').textContent).toContain('voltou a outra situação');
            expect((await intencaoNoServidor(t)).estado).toBe('confirmada');
        });

        it('a conferência é lenta, serial e para quando a sessão termina', async () => {
            const { t, contagem } = await confirmada();
            await passar();
            Object.assign(contagem, { consultas: 0, maximoEmCurso: 0 }); // só o que a página faz sozinha daqui em diante
            await esperar(t);
            expect(contagem.consultas).toBeGreaterThan(1); // continuou conferindo sozinha
            expect(contagem.maximoEmCurso).toBe(1);        // nunca duas consultas ao mesmo tempo
            await clicar(t, 'nova-reserva');
            const depois = contagem.consultas;
            await esperar(t);
            expect(contagem.consultas).toBe(depois);       // timer limpo ao encerrar
        });

        it('a sessão antiga não consulta nem altera a nova intenção', async () => {
            const { t, contagem } = await confirmada();
            const antiga = chave(t);
            await clicar(t, 'nova-reserva');
            await t.ateRevisao(CLIENTE, '22:00');
            await clicar(t, 'concluir');
            const nova = chave(t);
            expect(nova).not.toBe(antiga);
            const depois = contagem.chaves.length;
            t.servidor.controles.estornarManual(antiga);   // o aviso é da intenção A
            await esperar(t);
            expect(contagem.chaves.slice(depois).every(c => c === nova)).toBe(true);
            expect(titulo(t)).toBe('Pagamento do sinal');
            expect(t.$('ocorrencias').children.length).toBe(0);
        });
    });

    describe('C02 e C04: os novos estados financeiros na tela', () => {
        const ritmo = () => { let tique = 0; return { intervaloMs: 1, agora: () => meioDia().getTime() + (tique += 10) }; };
        // Aguarde a mudança observável, sem acumular 96 timers por atualização no Windows.

        it('C04: pagamento aprovado com a revalidação fora do ar fica registrado, sem estorno, e a tela recupera sozinha', async () => {
            const t = await naPagina(ritmo());
            await pagar(t);
            t.servidor.controles.falharRevalidacao(true);
            t.servidor.controles.aprovar(chave(t));
            await vi.waitFor(() => expect(titulo(t)).toBe('Pagamento aprovado, confirmando a reserva'));
            expect(t.$('situacao-texto').textContent).toContain('isso não significa que o horário esteja indisponível');
            expect(t.$('situacao-texto').textContent).toContain('Não pague de novo');
            expect(t.$('res-pagamento').textContent).toBe('Cartão de crédito, aprovado');
            expect([t.$('pagar').hidden, t.$('pagamento-form').hidden, t.$('atendimento').hidden, t.$('nova-reserva').hidden]).toEqual([true, true, false, true]);
            expect(t.$('ocorrencias').textContent).toContain('conferir a disponibilidade');
            expect(t.$('situacao-texto').textContent).not.toMatch(/estorno/i);
            expect(await livre(t)).toBe(true);
            const evento = new t.janela.Event('beforeunload', { cancelable: true });
            t.janela.dispatchEvent(evento);
            expect(evento.defaultPrevented).toBe(true); // há pagamento aprovado ainda não processado
            t.servidor.controles.falharRevalidacao(false);
            t.servidor.controles.reprocessar(chave(t));
            await vi.waitFor(() => expect(titulo(t)).toBe('Reserva confirmada'));
            expect(t.$('nova-reserva').hidden).toBe(false);
            expect(await livre(t)).toBe(false);
        });

        it('C04: a recuperação que comprova indisponibilidade leva ao pagamento sem reserva e ao estorno manual', async () => {
            const t = await naPagina(ritmo());
            await pagar(t);
            t.servidor.controles.falharRevalidacao(true);
            t.servidor.controles.aprovar(chave(t));
            await vi.waitFor(() => expect(titulo(t)).toBe('Pagamento aprovado, confirmando a reserva'));
            t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
            t.servidor.controles.falharRevalidacao(false);
            t.servidor.controles.reprocessar(chave(t));
            await vi.waitFor(() => expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada'));
            expect(t.$('atendimento').hidden).toBe(false);
            expect(t.$('situacao-texto').textContent).toContain('estorno');
        });

        it('C02: pagamento aprovado sem reserva que depois volta a recusado é mostrado, sem erro e sem criar reserva', async () => {
            const t = await naPagina(ritmo());
            await pagar(t);
            t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
            t.servidor.controles.aprovar(chave(t));
            await vi.waitFor(() => expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada'));
            t.servidor.controles.avisarCobranca(chave(t), 0, 'recusado');
            await vi.waitFor(() => expect(titulo(t)).toBe('Reserva não efetuada; pagamento em conferência'));
            expect(t.$('aviso-operacao').textContent).toBe('');            // a resposta foi aceita, não "inválida"
            expect(t.$('res-pagamento').textContent).toBe('Cartão de crédito, recusado');
            expect(t.$('ocorrencias').textContent).toContain('voltou a outra situação');
            expect(t.$('situacao-texto').textContent).toContain('Não pague de novo');
            expect(t.$('pagar').hidden).toBe(true);
            expect((await intencaoNoServidor(t)).estado).toBe('pago_sem_reserva');
            t.servidor.controles.avisarCobranca(chave(t), 0, 'aprovado'); // a reaprovação não cria reserva
            await vi.waitFor(() => expect(titulo(t)).toBe('Pagamento aprovado, reserva não efetuada'));
            expect((await intencaoNoServidor(t)).estado).toBe('pago_sem_reserva');
        });

        it('C02: o histórico financeiro aparece quando há mais de uma situação', async () => {
            const t = await naPagina(ritmo());
            await pagar(t);
            t.servidor.controles.aprovar(chave(t));
            await vi.waitFor(() => expect(t.$('historico-pagamento').hidden).toBe(false));
            expect(t.$('historico-pagamento').textContent).toBe('Histórico do pagamento: Pendente, Aprovado.');
            t.servidor.controles.avisarCobranca(chave(t), 0, 'estornado');
            await vi.waitFor(() => expect(t.$('historico-pagamento').textContent).toBe('Histórico do pagamento: Pendente, Aprovado, Estornado.'));
        });
    });
});

describe('textos das novas situações financeiras (C02 e C04)', () => {
    const base = { ocorrencias: [], estorno: null };
    it('pagamento aprovado ainda sem decisão: sem promessa de estorno, sem dizer indisponível, com atendimento', () => {
        const tela = telaDaReserva({ ...base, estado: 'pago_a_processar', pagamento: { situacao: 'aprovado' }, ocorrencias: ['revalidacao_pendente'] });
        expect(tela).toMatchObject({ titulo: 'Pagamento aprovado, confirmando a reserva', podePagar: false, semReserva: false, comAtendimento: true });
        expect(tela.texto).not.toMatch(/estorn|não está mais disponível|reserva não foi efetuada/i);
    });
    it.each(['antecedencia_insuficiente', 'validade_comercial'])('distingue %s de falta de vaga', causa => {
        const tela = telaDaReserva({ estado: 'pago_sem_reserva', pagamento: { situacao: 'aprovado' },
            ocorrencias: [causa], estorno: 'manual_pendente' });
        expect(tela.texto).not.toMatch(/ocupado|indisponível|não está mais disponível/);
        expect(tela.texto).toContain('Estorno integral');
        expect(tela.podePagar).toBe(false);
    });
    it.each(['recusado', 'pendente'])('pago sem reserva que voltou a %s não diz que o pagamento está aprovado', situacao => {
        const tela = telaDaReserva({ ...base, estado: 'pago_sem_reserva', pagamento: { situacao }, ocorrencias: ['sem_disponibilidade', 'pagamento_revertido'], estorno: 'manual_pendente' });
        expect(tela.titulo).toBe('Reserva não efetuada; pagamento em conferência');
        expect(tela.texto).not.toContain('Seu pagamento foi aprovado');
        expect(tela).toMatchObject({ semReserva: true, comAtendimento: true, podePagar: false });
    });
    it('reserva confirmada cujo pagamento mudou depois continua confirmada e explica a conferência', () => {
        const tela = telaDaReserva({ ...base, estado: 'confirmada', pagamento: { situacao: 'estornado' }, ocorrencias: ['estorno_ou_contestacao'] });
        expect(tela.titulo).toBe('Reserva confirmada');
        expect(tela.texto).toContain('A reserva foi mantida');
    });
});

describe('preservação dos fluxos internos e do isolamento do protótipo (RO-13, teste 14)', () => {
    const raiz = fileURLToPath(new URL('../../../', import.meta.url));
    const codigo = caminho => readFileSync(raiz + caminho, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const importados = fonte => [...fonte.matchAll(/from\s+'([^']+)'/g)].map(m => m[1]);

    it('o protótipo só importa módulos puros de js/core, nunca os fluxos internos, o banco ou a rede', () => {
        const permitidos = ['contratoReservaPublica', 'configuracaoPublica', 'disponibilidadePublica'];
        for (const f of readdirSync(pasta).filter(n => n.endsWith('.js') && !n.endsWith('.test.js'))) {
            for (const origem of importados(codigo(`work/osteria-publica/reserva/${f}`)).filter(o => o.includes('js/'))) {
                expect(permitidos.some(p => origem.endsWith(`js/core/${p}.js`)), `${f} importa ${origem}`).toBe(true);
            }
        }
    });

    it('o sistema interno não conhece o protótipo nem o novo fluxo de pagamento', () => {
        for (const f of ['js/core/disponibilidade.js', 'js/features/reservas/service.js', 'js/features/reservas/database.js']) {
            let fonte;
            try { fonte = codigo(f); } catch { continue; }
            expect(fonte, f).not.toMatch(/osteria-publica|contratoReservaPublica|intencao|pago_sem_reserva/);
        }
        expect(codigo('js/core/disponibilidade.js')).not.toMatch(/Publica/);
    });

    it('a configuração e o motor públicos não trazem mais prazo, retenção nem reserva temporária', () => {
        for (const f of ['js/core/configuracaoPublica.js', 'js/core/disponibilidadePublica.js', 'js/core/contratoReservaPublica.js']) {
            expect(codigo(f), f).not.toMatch(/prazoPagamento|expiraEm|seguraLinhas|aguardando_pagamento|reservasTemporarias|criarReservaTemporaria|expirarSeVencida|cancelarAntesDoPagamento/);
        }
    });

    it('nenhum arquivo do protótipo mantém contagem regressiva, mesa separada ou desistência', () => {
        const arquivos = ['reserva/interface.js', 'reserva/tela-reserva.js', 'reserva/acompanhamento.js', 'reserva/controles-demo.js',
            'reserva/estado.js', 'reserva/validacao.js', 'reserva/servidor-simulado.js', 'reserva/principal.js', 'reserva/reserva.css', 'reserva.html'];
        for (const f of arquivos) {
            expect(codigo(`work/osteria-publica/${f}`), f).not.toMatch(/contagem|cronômetro|Mesa separada|restanteMs|expiraEm|agoraServidor|desistir|prazoPagamento|Reserva cancelada|Prazo encerrado/i);
        }
    });
});
