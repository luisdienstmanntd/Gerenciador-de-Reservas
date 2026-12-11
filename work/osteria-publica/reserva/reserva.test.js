// @vitest-environment node
import { describe, it, expect, afterEach } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import * as Estado from './estado.js';
import { errosDoCliente, visaoValida, transicaoValida } from './validacao.js';
import { telaDaReserva } from './acompanhamento.js';
import { criarAdaptadorSimulado, fontesSinteticas, somarDias } from './adaptador-disponibilidade-simulado.js';
import { criarServidorSimulado } from './servidor-simulado.js';
import { iniciarReserva } from './interface.js';
import { ligarControles } from './controles-demo.js';
import { CONFIGURACAO_PUBLICA_PADRAO } from '../../../js/core/configuracaoPublica.js';
import { consultarDisponibilidadePublica } from '../../../js/core/disponibilidadePublica.js';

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
            maximoPessoas: 4, sinalCentavos: 20000, prazoPagamentoMinutos: 15, dataMinima: HOJE, dataMaxima: '2027-01-08'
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

async function montar({ disponibilidade, tempoLimiteMs, pagamento = {}, aguardar = true, preparar, ...tela } = {}) {
    const janela = new JSDOM(pagina, { url: 'http://localhost/' }).window;
    janelas.push(janela);
    const d = janela.document;
    const servidor = criarServidorSimulado({ agora: meioDia, atrasoMs: 0 });
    disponibilidade ??= servidor.disponibilidade;
    await preparar?.(servidor);
    // Uma função recebe o servidor, para o teste envolver as operações reais dele.
    const provedor = { ...servidor.pagamento, ...(typeof pagamento === 'function' ? pagamento(servidor) : pagamento) };
    const chamadas = { consultas: 0, pagamentos: 0, cobrancas: 0, desistencias: [], chaves: [], tentativas: [] };
    const inicio = iniciarReserva(d, {
        tempoLimiteMs, passoMs: 2, intervaloMs: 1e9, agora: () => meioDia().getTime(), ...tela,
        disponibilidade: {
            obterRegras: () => disponibilidade.obterRegras(),
            consultarDisponibilidade: pedido => { chamadas.consultas++; return disponibilidade.consultarDisponibilidade(pedido); }
        },
        pagamento: {
            iniciar: pedido => { chamadas.pagamentos++; chamadas.chaves.push(pedido.chaveIdempotencia); return provedor.iniciar(pedido); },
            consultar: chave => provedor.consultar(chave),
            pagar: (chave, tentativa) => { chamadas.cobrancas++; chamadas.tentativas.push(tentativa); return provedor.pagar(chave, tentativa); },
            desistir: chave => { chamadas.desistencias.push(chave); return provedor.desistir(chave); }
        }
    });
    const handle = aguardar ? await inicio : null;
    const $ = id => d.getElementById(id);
    const disparar = (id, tipo) => $(id).dispatchEvent(new janela.Event(tipo, { bubbles: true, cancelable: true }));
    const preencher = (id, valor) => { $(id).value = valor; disparar(id, 'input'); disparar(id, 'change'); };
    const radio = h => $('horarios-lista').querySelector(`input[value="${h}"]`);
    const buscar = async (data = dia(2)) => { preencher('data', data); disparar('etapa-mesa', 'submit'); await passar(); };
    const ateRevisao = async (cliente = CLIENTE) => {
        await buscar();
        radio('21:30').click();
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
        expect(t.$('prazo').textContent).toBe('15 minutos');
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
            expect(codigo(f), f).not.toMatch(/simulado|disponibilidadePublica|disponibilidade\.js|fontesSinteticas/);
        }
    });
});

describe('reserva temporária na tela', () => {
    /** Duas das três linhas das 21h30 já confirmadas: a do teste é a última. */
    async function lotarMenosUma(servidor) {
        for (const chaveFixa of ['chave-ocupacao-0001', 'chave-ocupacao-0002']) {
            await servidor.pagamento.iniciar({
                chaveIdempotencia: chaveFixa, cliente: CLIENTE, pedido: { data: dia(2), horario: '21:30', adultos: 2, criancas: 0 }
            });
            await servidor.pagamento.pagar(chaveFixa, 'tentativa-' + chaveFixa);
            servidor.controles.aprovar(chaveFixa);
        }
    }
    async function separada(opcoes) {
        const t = await montar({ preparar: lotarMenosUma, ...opcoes });
        await t.ateRevisao();
        t.$('concluir').click();
        await passar();
        return t;
    }
    const titulo = t => t.$('titulo-acompanhamento').textContent;
    const chave = t => t.chamadas.chaves.at(-1);
    const clicar = async (t, id) => { t.$(id).click(); await passar(); };
    const livre = async t => (await t.servidor.disponibilidade.consultarDisponibilidade({ data: dia(2), adultos: 2, criancas: 0 }))
        .horarios.find(h => h.horario === '21:30').disponivel;
    const perdida = () => Promise.reject(new Error('sem resposta'));

    it('separa a mesa e mostra contagem, sinal e identificador', async () => {
        const t = await separada();
        expect([titulo(t), t.$('contagem').textContent, t.$('prazo-bloco').hidden]).toEqual(['Mesa separada', '15:00', false]);
        expect(t.$('res-sinal').textContent.replace(/\s/g, ' ')).toBe('R$ 200,00');
        expect(t.d.activeElement).toBe(t.$('titulo-acompanhamento'));
        expect((await t.servidor.pagamento.consultar(chave(t))).reserva.id).toBe(t.$('res-id').textContent);
    });

    it('a contagem vem do instante de expiração, mesmo após a aba ficar parada', async () => {
        let atraso = 0;
        const t = await separada({ agora: () => meioDia().getTime() + atraso });
        atraso = 5 * 60000 + 1000;
        await passar();
        expect(t.$('contagem').textContent).toBe('09:59');
    });

    it('o relógio da página não decreta a expiração: pergunta ao servidor', async () => {
        let atraso = 0;
        const t = await separada({ agora: () => meioDia().getTime() + atraso, pagamento: { consultar: () => new Promise(() => {}) } });
        atraso = 16 * 60000;
        await passar();
        expect([t.$('contagem').textContent, t.$('pagar').disabled, titulo(t)]).toEqual(['00:00', true, 'Mesa separada']);
    });

    it('ao voltar à página consulta o servidor e mostra o prazo encerrado', async () => {
        const t = await separada();
        t.servidor.controles.adiantar(16);
        t.d.dispatchEvent(new t.janela.Event('visibilitychange'));
        await passar();
        expect([titulo(t), t.$('prazo-bloco').hidden, t.$('pagar').hidden, t.$('nova-reserva').hidden]).toEqual(['Prazo encerrado', true, true, false]);
        expect(await livre(t)).toBe(true);
    });

    it('pagar deixa pendente, sem confirmar pela resposta do pedido', async () => {
        const t = await separada();
        await clicar(t, 'pagar');
        expect([titulo(t), t.$('pagar').disabled, t.$('res-pagamento').textContent]).toEqual(['Pagamento pendente', true, 'Pendente']);
    });

    it('clique duplicado em pagar pede uma única cobrança', async () => {
        const t = await separada();
        t.$('pagar').click();
        t.$('pagar').dispatchEvent(new t.janela.Event('click'));
        await passar();
        expect(t.chamadas.cobrancas).toBe(1);
    });

    it('enquanto uma operação roda, outra não começa', async () => {
        const t = await separada();
        t.$('pagar').click();
        t.$('desistir-sim').dispatchEvent(new t.janela.Event('click'));
        await passar();
        expect([t.chamadas.desistencias, titulo(t)]).toEqual([[], 'Pagamento pendente']);
    });

    it('a confirmação só aparece quando o servidor confirma', async () => {
        const t = await separada();
        await clicar(t, 'pagar');
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('prazo-bloco').hidden, t.$('pagar').hidden, t.$('desistir').hidden]).toEqual(['Reserva confirmada', true, true, true]);
        expect(t.$('situacao-texto').textContent).toContain('Confirmação fictícia');
    });

    it('recusado permite pagar de novo no mesmo prazo', async () => {
        const t = await separada();
        await clicar(t, 'pagar');
        t.servidor.controles.recusar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('pagar').disabled]).toEqual(['Pagamento recusado', false]);
        await clicar(t, 'pagar');
        expect(titulo(t)).toBe('Pagamento pendente');
    });

    it('consulta sozinha enquanto aguarda o provedor', async () => {
        let tique = 0;
        const t = await separada({ intervaloMs: 1, agora: () => meioDia().getTime() + (tique += 10) });
        await clicar(t, 'pagar');
        t.servidor.controles.aprovar(chave(t));
        await passar();
        await passar();
        expect(titulo(t)).toBe('Reserva confirmada');
    });

    it('sem resposta ao separar, consulta antes e não cria outra', async () => {
        const t = await separada({ pagamento: s => ({ iniciar: async pedido => { await s.pagamento.iniciar(pedido); throw new Error('x'); } }) });
        expect([titulo(t), t.chamadas.pagamentos]).toEqual(['Mesa separada', 1]);
    });

    it('sem resposta nem consulta, repetir consulta primeiro e não separa duas vezes', async () => {
        let caiu = true;
        const t = await separada({ pagamento: s => ({
            iniciar: async pedido => { await s.pagamento.iniciar(pedido); throw new Error('x'); },
            consultar: c => (caiu ? perdida() : s.pagamento.consultar(c))
        }) });
        expect(t.$('resultado').textContent).toContain('Não foi possível concluir');
        expect(await livre(t)).toBe(false);
        caiu = false;
        await clicar(t, 'concluir');
        expect([titulo(t), t.chamadas.pagamentos]).toEqual(['Mesa separada', 1]);
    });

    it('sem resposta ao pagar, avisa que pode não ter falhado e consulta', async () => {
        let t;
        t = await separada({ pagamento: { pagar: async (c, tentativa) => { await t.servidor.pagamento.pagar(c, tentativa); throw new Error('x'); } } });
        await clicar(t, 'pagar');
        expect([titulo(t), t.$('pagar').disabled]).toEqual(['Pagamento pendente', true]);
        expect(t.$('aviso-operacao').textContent).toContain('não significa que o pagamento falhou');
    });

    it('alterar um pedido de resultado desconhecido cancela o anterior e usa outra chave', async () => {
        let falhar = true;
        const t = await separada({ pagamento: s => ({
            iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); if (falhar) throw new Error('x'); return r; },
            consultar: c => (falhar ? perdida() : s.pagamento.consultar(c))
        }) });
        const primeira = chave(t);
        expect(await livre(t)).toBe(false); // o pedido sem resposta separou a última linha
        await clicar(t, 'corrigir-dados');
        expect(t.chamadas.desistencias).toEqual([primeira]);
        expect(t.$('aviso-pedido').textContent).toContain('pedido anterior foi cancelado');
        falhar = false;
        expect(await livre(t)).toBe(true);
        t.disparar('etapa-dados', 'submit');
        await clicar(t, 'concluir');
        expect([titulo(t), chave(t) === primeira]).toEqual(['Mesa separada', false]);
    });

    it('se o servidor não tiver mais a linha, volta à escolha do horário', async () => {
        const t = await separada({ pagamento: { iniciar: async () => ({ situacao: 'indisponivel' }) } });
        expect([t.etapa(), t.$('acompanhamento').hidden, t.$('continuar').disabled]).toEqual(['mesa', true, true]);
        expect(t.$('mensagem').textContent).toContain('deixou de estar disponível');
        expect(t.$('horarios').hidden).toBe(true); // a lista antiga ainda o mostrava como livre
    });

    it('desistir pede confirmação e libera a mesa', async () => {
        const t = await separada();
        expect(await livre(t)).toBe(false);
        await clicar(t, 'desistir');
        expect([t.$('confirmar-desistencia').hidden, t.chamadas.desistencias]).toEqual([false, []]);
        await clicar(t, 'manter');
        expect(t.$('confirmar-desistencia').hidden).toBe(true);
        await clicar(t, 'desistir');
        await clicar(t, 'desistir-sim');
        expect([titulo(t), await livre(t)]).toEqual(['Reserva cancelada', true]);
    });

    it('pagamento depois do prazo aparece como pendência, sem confirmar', async () => {
        const t = await separada();
        await clicar(t, 'pagar');
        t.servidor.controles.adiantar(16);
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(titulo(t)).toBe('Prazo encerrado');
        expect(t.$('ocorrencias').textContent).toContain('após o prazo');
    });

    it('pagamento em duplicidade fica visível na reserva confirmada', async () => {
        const t = await separada();
        await clicar(t, 'pagar');
        t.servidor.controles.aprovar(chave(t));
        t.servidor.controles.pagarEmDuplicidade(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect(titulo(t)).toBe('Reserva confirmada');
        expect(t.$('ocorrencias').textContent).toContain('duplicidade');
    });

    it('horário tomado pela recepção: pagamento fica em conferência, sem pagar de novo', async () => {
        const t = await separada({ preparar: undefined });
        await clicar(t, 'pagar');
        t.servidor.controles.ocuparPelaRecepcao(dia(2), '21:30');
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        expect([titulo(t), t.$('pagar').disabled, t.$('desistir').hidden]).toEqual(['Pagamento em conferência', true, true]);
        expect(t.$('ocorrencias').textContent).toContain('ocupado antes da confirmação');
        t.servidor.controles.adiantar(16);
        await clicar(t, 'atualizar-situacao');
        expect(t.$('situacao-texto').textContent).toContain('Há um pagamento aprovado');
    });

    it('o aviso de falha na consulta some quando a consulta volta', async () => {
        let caiu = true;
        const t = await separada({ pagamento: s => ({ consultar: c => (caiu ? perdida() : s.pagamento.consultar(c)) }) });
        await clicar(t, 'atualizar-situacao');
        expect(t.$('aviso-operacao').textContent).toContain('Não foi possível conferir');
        caiu = false;
        t.d.dispatchEvent(new t.janela.Event('visibilitychange'));
        await passar();
        expect(t.$('aviso-operacao').textContent).toBe('');
    });

    it('os controles da demonstração fazem o papel do provedor e do relógio', async () => {
        let painel = () => {};
        const t = await montar({ aoMudarReserva: r => painel(r) });
        painel = ligarControles(t.d, t.servidor.controles, t.handle);
        expect(t.$('controles-demo').hidden).toBe(true);
        await t.ateRevisao();
        await clicar(t, 'concluir');
        const usar = async (controle, filtro = '') => {
            t.d.querySelector(`[data-controle="${controle}"]${filtro}`).click();
            await passar();
            return t.$('controle-resultado').textContent;
        };
        expect([t.$('controles-demo').hidden, await usar('aprovar')]).toEqual([false, 'Ainda não há pagamento iniciado.']);
        await clicar(t, 'pagar');
        expect(await usar('aprovar')).toContain('reserva confirmada');
        expect(await usar('repetirAviso')).toContain('Aviso repetido');
        expect(await usar('avisoAtrasado')).toContain('Aviso antigo');
        expect(await usar('adiantar', '[data-minutos="15"]')).toContain('15 minutos');
        expect(titulo(t)).toBe('Reserva confirmada');
        await clicar(t, 'nova-reserva');
        expect(t.$('controles-demo').hidden).toBe(true);
    });

    it('resposta atrasada não desfaz uma situação mais nova', async () => {
        const pendentes = [];
        let t;
        let segurar = false;
        t = await separada({ pagamento: { consultar: async c => {
            const resposta = await t.servidor.pagamento.consultar(c);
            return segurar ? new Promise(ok => pendentes.push(() => ok(resposta))) : resposta;
        } } });
        segurar = true;
        await clicar(t, 'atualizar-situacao');
        segurar = false;
        await t.servidor.pagamento.pagar(chave(t), 'tentativa-de-teste-0001');
        t.servidor.controles.aprovar(chave(t));
        await clicar(t, 'atualizar-situacao');
        pendentes[0]();
        await passar();
        expect(titulo(t)).toBe('Reserva confirmada');
    });

    it('avisa antes de recarregar só enquanto a mesa está separada', async () => {
        const t = await separada();
        const sair = () => !t.janela.dispatchEvent(new t.janela.Event('beforeunload', { cancelable: true }));
        expect(sair()).toBe(true);
        await clicar(t, 'desistir');
        await clicar(t, 'desistir-sim');
        expect(sair()).toBe(false);
    });

    it('fazer outra reserva volta ao começo e usa uma chave nova', async () => {
        const t = await separada();
        const primeira = chave(t);
        await clicar(t, 'desistir');
        await clicar(t, 'desistir-sim');
        await clicar(t, 'nova-reserva');
        expect([t.etapa(), t.$('fluxo').hidden, t.$('acompanhamento').hidden, t.$('continuar').disabled]).toEqual(['mesa', false, true, true]);
        expect(t.$('data').value).toBe(dia(2));
        await t.ateRevisao();
        await clicar(t, 'concluir');
        expect([titulo(t), chave(t) === primeira]).toEqual(['Mesa separada', false]);
    });

    /* ---- Revisão independente do PR #23 ---- */

    const cobrancasNoServidor = async t => (await t.servidor.pagamento.consultar(chave(t))).reserva.pagamento.quantidade;
    const IDENTIDADE = /^[0-9a-f]{32}$/;

    it('P1: cada pagamento pedido pelo visitante tem identidade própria; repetir sem resposta usa a mesma', async () => {
        let perder = true;
        let caiu = true;
        const t = await separada({ pagamento: s => ({
            pagar: async (c, tentativa) => { const r = await s.pagamento.pagar(c, tentativa); if (perder) throw new Error('x'); return r; },
            consultar: c => (caiu ? perdida() : s.pagamento.consultar(c))
        }) });
        await clicar(t, 'pagar');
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
        const t = await separada({ pagamento: s => ({
            pagar: (c, tentativa) => (alcanca ? s.pagamento.pagar(c, tentativa) : perdida())
        }) });
        alcanca = true;
        await clicar(t, 'pagar');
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

    it('indisponível encerra a chave: a nova tentativa depois usa outra chave', async () => {
        let atropela = true;
        const t = await montar({ pagamento: s => ({
            iniciar: async pedido => {
                if (atropela) { // outra pessoa leva a última linha entre a conferência e o pedido
                    await lotarMenosUma(s);
                    await s.pagamento.iniciar({ chaveIdempotencia: 'chave-ocupacao-0003', cliente: CLIENTE, pedido: { data: dia(2), horario: '21:30', adultos: 2, criancas: 0 } });
                }
                return s.pagamento.iniciar(pedido);
            }
        }) });
        await t.ateRevisao();
        await clicar(t, 'concluir');
        expect(t.etapa()).toBe('mesa');
        atropela = false;
        await t.servidor.pagamento.desistir('chave-ocupacao-0003');
        await t.ateRevisao();
        await clicar(t, 'concluir');
        expect(t.chamadas.chaves).toHaveLength(2);
        expect(t.chamadas.chaves[1]).not.toBe(t.chamadas.chaves[0]);
        expect(titulo(t)).toBe('Mesa separada');
    });

    it('P2: desistência não confirmada impede um novo pedido até ser confirmada', async () => {
        let falhar = true;
        let desistenciaCai = true;
        const t = await separada({ pagamento: s => ({
            iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); if (falhar) throw new Error('x'); return r; },
            consultar: c => (falhar ? perdida() : s.pagamento.consultar(c)),
            desistir: c => (desistenciaCai ? perdida() : s.pagamento.desistir(c))
        }) });
        const primeira = chave(t);
        await clicar(t, 'corrigir-dados');
        expect(t.$('aviso-pedido').textContent).toContain('Ainda não foi possível cancelar');
        falhar = false;
        t.disparar('etapa-dados', 'submit');
        await clicar(t, 'concluir');
        expect(t.chamadas.pagamentos).toBe(1); // nenhuma segunda reserva temporária enquanto a primeira não foi liberada
        expect(t.$('acompanhamento').hidden).toBe(true);
        expect(t.$('aviso-pedido').textContent).toContain('Ainda não foi possível cancelar');
        desistenciaCai = false;
        await clicar(t, 'concluir');
        expect([titulo(t), chave(t) === primeira, t.chamadas.pagamentos]).toEqual(['Mesa separada', false, 2]);
        expect(t.$('aviso-pedido').textContent).toBe('');
    });

    it('P2: liberações simultâneas da mesma chave viram uma chamada, e pedir não é cancelar', async () => {
        const pendentes = [];
        let falhar = true;
        const t = await separada({ pagamento: s => ({
            iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); if (falhar) throw new Error('x'); return r; },
            consultar: c => (falhar ? perdida() : s.pagamento.consultar(c)),
            desistir: c => new Promise(ok => pendentes.push(() => ok(s.pagamento.desistir(c))))
        }) });
        const primeira = chave(t);
        await clicar(t, 'corrigir-dados');           // pede a desistência
        expect(t.$('aviso-pedido').textContent).not.toContain('foi cancelado');
        expect(t.$('aviso-pedido').textContent).toContain('Cancelando');
        await clicar(t, 'voltar-mesa');
        t.disparar('etapa-mesa', 'submit');          // consulta de horários enquanto a desistência está em curso
        await passar();
        expect(t.chamadas.desistencias).toEqual([primeira]);
        pendentes.splice(0).forEach(resolver => resolver());
        await passar();
        expect(t.chamadas.desistencias).toEqual([primeira]);
        expect(t.$('aviso-pedido').textContent).toContain('foi cancelado');
    });

    describe('P3: sessões de acompanhamento isoladas', () => {
        /** A reserva A é encerrada na página, com uma operação dela ainda sem resposta; depois abre-se a B. */
        async function aposTrocaDeReserva({ retidas }) {
            const pendentes = [];
            let dela = null;
            const retida = nome => (retidas.includes(nome) && dela !== null);
            const t = await separada({ pagamento: s => ({
                consultar: c => (retida('consultar') && c === dela ? new Promise((ok, recusar) => pendentes.push({ ok, recusar, nome: 'consultar' })) : s.pagamento.consultar(c)),
                pagar: (c, tentativa) => (retida('pagar') && c === dela ? new Promise((ok, recusar) => pendentes.push({ ok, recusar, nome: 'pagar' })) : s.pagamento.pagar(c, tentativa))
            }) });
            dela = chave(t);
            return { t, pendentes, reter: () => { dela = chave(t); }, A: dela };
        }

        it('consulta antiga que falha depois da abertura da nova reserva não altera a nova tela', async () => {
            const { t, pendentes } = await aposTrocaDeReserva({ retidas: ['consultar'] });
            await clicar(t, 'desistir');
            await clicar(t, 'desistir-sim');
            t.$('atualizar-situacao').click();           // consulta da reserva A fica sem resposta
            await passar();
            await clicar(t, 'nova-reserva');
            await t.ateRevisao();
            await clicar(t, 'concluir');
            expect(titulo(t)).toBe('Mesa separada');
            pendentes[0].recusar(new Error('x'));
            await passar();
            expect(t.$('aviso-operacao').textContent).toBe('');
            expect(titulo(t)).toBe('Mesa separada');
        });

        it('operação antiga que termina depois não libera nem avisa a operação da nova reserva', async () => {
            const { t, pendentes } = await aposTrocaDeReserva({ retidas: ['pagar'] });
            t.$('pagar').click();                         // pagamento da reserva A sem resposta
            await passar();
            t.servidor.controles.adiantar(16);
            await clicar(t, 'atualizar-situacao');        // A passa a encerrada, com a operação ainda pendente
            expect(titulo(t)).toBe('Prazo encerrado');
            await clicar(t, 'nova-reserva');
            await t.ateRevisao();
            await clicar(t, 'concluir');
            expect(titulo(t)).toBe('Mesa separada');
            t.$('pagar').click();                         // operação da reserva B em andamento
            await passar();
            const antes = t.chamadas.cobrancas;
            pendentes[0].recusar(new Error('x'));         // a de A falha agora
            await passar();
            expect(t.$('aviso-operacao').textContent).toBe('');
            expect(t.$('pagar').disabled).toBe(true);     // B continua ocupada
            t.$('pagar').dispatchEvent(new t.janela.Event('click'));
            await passar();
            expect(t.chamadas.cobrancas).toBe(antes);
            pendentes.splice(0).forEach(p => p.ok({ situacao: 'abandonada' }));
        });
    });

    describe('P3 (continuação): o que a sessão antiga não pode tocar', () => {
        it('resposta antiga bem-sucedida não é repassada como a reserva atual', async () => {
            const mudancas = [];
            const pendentes = [];
            let reter = null;
            const t = await separada({
                aoMudarReserva: reserva => mudancas.push(reserva?.id ?? null),
                pagamento: s => ({ consultar: c => (c === reter ? new Promise(ok => pendentes.push(ok)) : s.pagamento.consultar(c)) })
            });
            await clicar(t, 'desistir');
            await clicar(t, 'desistir-sim');
            const antiga = chave(t);
            const idAntiga = t.$('res-id').textContent;
            reter = antiga;
            await clicar(t, 'atualizar-situacao');
            await clicar(t, 'nova-reserva');
            await t.ateRevisao();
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
            const t = await separada({ pagamento: s => ({
                pagar: (c, tentativa) => (reter ? new Promise((ok, recusar) => pendentes.push({ ok, recusar })) : s.pagamento.pagar(c, tentativa))
            }) });
            reter = true;
            t.$('pagar').click();
            await passar();
            t.servidor.controles.adiantar(16);
            await clicar(t, 'atualizar-situacao');
            await clicar(t, 'nova-reserva');
            pendentes[0].recusar(new Error('x'));
            await passar();
            expect([t.$('aviso-operacao').textContent, t.$('acompanhamento').hidden, t.$('fluxo').hidden]).toEqual(['', true, false]);
        });
    });

    describe('P4: acompanhamento financeiro depois do encerramento', () => {
        const ritmo = () => { let tique = 0; return { intervaloMs: 1, agora: () => meioDia().getTime() + (tique += 10) }; };

        it('reserva encerrada com cobrança recusada continua sendo conferida e mostra a aprovação tardia', async () => {
            const t = await separada(ritmo());
            await clicar(t, 'pagar');
            t.servidor.controles.recusar(chave(t));
            await clicar(t, 'atualizar-situacao');
            await clicar(t, 'desistir');
            await clicar(t, 'desistir-sim');
            expect(titulo(t)).toBe('Reserva cancelada');
            t.servidor.controles.avisarCobranca(chave(t), 0, 'aprovado'); // o provedor aprova a cobrança recusada
            for (let i = 0; i < 6; i++) await passar();
            expect(t.$('ocorrencias').textContent).toContain('após a desistência');
            expect(t.$('res-pagamento').textContent).toBe('Aprovado');
            await clicar(t, 'nova-reserva'); // encerra a sessão e o acompanhamento, antes de a página ser descartada
        });

        it('reserva encerrada com pagamento aprovado explica que a conciliação é do servidor', async () => {
            const t = await separada();
            await clicar(t, 'pagar');
            t.servidor.controles.adiantar(16);
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Prazo encerrado');
            expect(t.$('ocorrencias').textContent).toContain('após o prazo');
            expect(t.$('situacao-texto').textContent).toContain('mesmo com esta página fechada');
            expect(t.$('situacao-texto').textContent).not.toMatch(/estorno automático|reembols/i);
        });

        it('estorno posterior aparece sem desfazer a confirmação', async () => {
            const t = await separada();
            await clicar(t, 'pagar');
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            t.servidor.controles.avisarCobranca(chave(t), 0, 'estornado');
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Reserva confirmada');
            expect(t.$('ocorrencias').textContent).toContain('estornado ou contestado');
            expect(t.$('situacao-texto').textContent).toContain('mesmo com esta página fechada');
        });

        it('todo motivo de conciliação conhecido tem texto próprio, nunca o genérico', () => {
            const motivos = ['estorno_ou_contestacao', 'pagamento_revertido', 'reaprovado_apos_estorno', 'pagamento_principal_alterado',
                'pagamento_apos_estorno', 'pagamento_duplicado', 'valor_divergente', 'pago_reserva_cancelada', 'pago_apos_expiracao',
                'sem_linha_na_confirmacao'];
            for (const motivo of motivos) {
                const { ocorrencias } = telaDaReserva({ estado: 'confirmada', pagamento: { situacao: 'aprovado' }, ocorrencias: [motivo] });
                expect(ocorrencias[0], motivo).not.toContain('Há uma ocorrência financeira');
            }
        });
    });

    describe('P5: respostas do servidor conferidas contra a reserva esperada', () => {
        const VISAO = {
            id: 'DEMO-0000ABCD', estado: 'aguardando_pagamento', data: dia(2), horario: '21:30', adultos: 2, criancas: 0, valorCentavos: 20000,
            expiraEm: '2026-12-09T15:15:00.000Z', agoraServidor: '2026-12-09T15:00:00.000Z',
            pagamento: { situacao: 'nenhum', quantidade: 0 }, ocorrencias: []
        };
        const ESPERADO = { data: dia(2), horario: '21:30', adultos: 2, criancas: 0, valorCentavos: 20000 };
        const com = alteracoes => ({ ...VISAO, ...alteracoes });

        it('aceita uma resposta coerente com o pedido', () => {
            expect(visaoValida(VISAO, ESPERADO)).toBe(true);
            expect(visaoValida(VISAO, { ...ESPERADO, id: VISAO.id })).toBe(true);
        });

        it('recusa reserva de outra identidade, data, horário, grupo ou valor', () => {
            for (const outra of [com({ id: 'DEMO-OUTRA' }), com({ data: dia(3) }), com({ horario: '21:00' }),
                com({ adultos: 3 }), com({ criancas: 1 }), com({ valorCentavos: 10000 })]) {
                expect(visaoValida(outra, { ...ESPERADO, id: VISAO.id })).toBe(false);
            }
        });

        it('recusa campos ausentes, fora de formato ou incoerentes', () => {
            const ruins = [
                com({ adultos: undefined }), com({ criancas: -1 }), com({ adultos: 2.5 }), com({ valorCentavos: 0 }),
                com({ data: '9/12' }), com({ horario: '25:00' }), com({ id: '' }),
                com({ pagamento: { situacao: 'nenhum' } }), com({ pagamento: { situacao: 'nenhum', quantidade: -1 } }),
                com({ pagamento: { situacao: 'nenhum', quantidade: 1 } }), com({ pagamento: { situacao: 'pendente', quantidade: 0 } }),
                com({ ocorrencias: ['inventada'] }), com({ ocorrencias: [1] }), com({ ocorrencias: ['pagamento_duplicado'] }),
                com({ estado: 'confirmada' }), com({ estado: 'confirmada', pagamento: { situacao: 'pendente', quantidade: 1 } }),
                com({ pagamento: { situacao: 'aprovado', quantidade: 1 } }), // aprovado sem mesa exige a ocorrência que explica
                com({ expiraEm: 'amanhã' })
            ];
            for (const ruim of ruins) expect(visaoValida(ruim, ESPERADO), JSON.stringify(ruim)).toBe(false);
        });

        it('aceita as combinações legítimas, inclusive ocorrência financeira depois da confirmação', () => {
            const boas = [
                com({ estado: 'confirmada', pagamento: { situacao: 'aprovado', quantidade: 1 } }),
                com({ estado: 'confirmada', pagamento: { situacao: 'estornado', quantidade: 1 }, ocorrencias: ['estorno_ou_contestacao'] }),
                com({ estado: 'confirmada', pagamento: { situacao: 'aprovado', quantidade: 2 }, ocorrencias: ['pagamento_duplicado'] }),
                com({ pagamento: { situacao: 'aprovado', quantidade: 1 }, ocorrencias: ['sem_linha_na_confirmacao'] }),
                com({ estado: 'expirada', pagamento: { situacao: 'aprovado', quantidade: 1 }, ocorrencias: ['pago_apos_expiracao'] }),
                com({ estado: 'cancelada', pagamento: { situacao: 'recusado', quantidade: 1 } })
            ];
            for (const boa of boas) expect(visaoValida(boa, ESPERADO), JSON.stringify(boa)).toBe(true);
        });

        it('a evolução entre duas respostas nunca volta atrás', () => {
            const confirmada = com({ estado: 'confirmada', pagamento: { situacao: 'aprovado', quantidade: 1 } });
            expect(transicaoValida(VISAO, confirmada)).toBe(true);
            expect(transicaoValida(confirmada, com({ ...confirmada, ocorrencias: ['pagamento_duplicado'], pagamento: { situacao: 'aprovado', quantidade: 2 } }))).toBe(true);
            expect(transicaoValida(confirmada, VISAO)).toBe(false);                       // confirmada não volta a aguardar
            expect(transicaoValida(confirmada, com({ estado: 'cancelada', pagamento: confirmada.pagamento }))).toBe(false);
            expect(transicaoValida(com({ pagamento: { situacao: 'pendente', quantidade: 2 } }), com({ pagamento: { situacao: 'pendente', quantidade: 1 } }))).toBe(false);
            expect(transicaoValida(com({ estado: 'expirada', pagamento: { situacao: 'aprovado', quantidade: 1 }, ocorrencias: ['pago_apos_expiracao'] }),
                com({ estado: 'expirada', pagamento: { situacao: 'aprovado', quantidade: 1 }, ocorrencias: [] }))).toBe(false); // ocorrência não some
            expect(transicaoValida(VISAO, com({ id: 'DEMO-OUTRA' }))).toBe(false);
        });

        it('o pedido que devolve outra reserva não abre o acompanhamento', async () => {
            const t = await montar({ pagamento: s => ({
                iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); return { ...r, reserva: { ...r.reserva, horario: '22:00' } }; }
            }) });
            await t.ateRevisao();
            await clicar(t, 'concluir');
            expect([t.$('acompanhamento').hidden, t.$('resultado').textContent]).toEqual([true, expect.stringContaining('Não foi possível concluir')]);
        });

        it('o pedido que devolve outro valor de sinal não abre o acompanhamento', async () => {
            const t = await montar({ pagamento: s => ({
                iniciar: async pedido => { const r = await s.pagamento.iniciar(pedido); return { ...r, reserva: { ...r.reserva, valorCentavos: 10000 } }; }
            }) });
            await t.ateRevisao();
            await clicar(t, 'concluir');
            expect(t.$('acompanhamento').hidden).toBe(true);
        });

        it('consulta que confirma outra reserva é ignorada, sem mudar a tela', async () => {
            let outra = false;
            const t = await separada({ pagamento: s => ({
                consultar: async c => { const r = await s.pagamento.consultar(c); return outra ? { ...r, reserva: { ...r.reserva, id: 'DEMO-OUTRA', estado: 'confirmada', pagamento: { situacao: 'aprovado', quantidade: 1 } } } : r; }
            }) });
            outra = true;
            await clicar(t, 'atualizar-situacao');
            expect([titulo(t), t.$('res-id').textContent === 'DEMO-OUTRA']).toEqual(['Mesa separada', false]);
            expect(t.$('aviso-operacao').textContent).toContain('Não foi possível conferir');
        });

        it('resposta que desfaz uma confirmação já recebida é ignorada', async () => {
            let antiga = null;
            const t = await separada({ pagamento: s => ({ consultar: async c => (antiga ?? s.pagamento.consultar(c)) }) });
            await clicar(t, 'pagar');
            t.servidor.controles.aprovar(chave(t));
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Reserva confirmada');
            antiga = { situacao: 'ok', reserva: { ...(await t.servidor.pagamento.consultar(chave(t))).reserva, estado: 'aguardando_pagamento', pagamento: { situacao: 'nenhum', quantidade: 0 } } };
            await clicar(t, 'atualizar-situacao');
            expect(titulo(t)).toBe('Reserva confirmada');
        });
    });
});
