// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import * as Estado from './estado.js';
import { errosDoCliente } from './validacao.js';
import { criarAdaptadorSimulado, fontesSinteticas, somarDias } from './adaptador-disponibilidade-simulado.js';
import { pagamentoIndisponivel } from './adaptador-pagamento.js';
import { iniciarReserva } from './interface.js';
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

const passar = () => new Promise(ok => setTimeout(ok, 5));

async function montar({ disponibilidade = simulado(), tempoLimiteMs, pagamento = pagamentoIndisponivel, aguardar = true } = {}) {
    const janela = new JSDOM(pagina, { url: 'http://localhost/' }).window;
    const d = janela.document;
    const chamadas = { consultas: 0, pagamentos: 0 };
    const inicio = iniciarReserva(d, {
        tempoLimiteMs,
        disponibilidade: {
            obterRegras: () => disponibilidade.obterRegras(),
            consultarDisponibilidade: pedido => { chamadas.consultas++; return disponibilidade.consultarDisponibilidade(pedido); }
        },
        pagamento: { iniciar: pedido => { chamadas.pagamentos++; return pagamento.iniciar(pedido); } }
    });
    if (aguardar) await inicio;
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
    return { d, $, disparar, preencher, radio, buscar, ateRevisao, etapa, chamadas };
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
        expect(t.$('resultado').textContent).toContain('Nenhuma mesa foi reservada');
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
        const t = await montar({ disponibilidade: fonte, ...opcoes });
        await t.buscar();
        fonte.pendentes[0].ok(comHorarios('21:30'));
        await passar();
        t.radio('21:30').click();
        t.$('continuar').click();
        for (const [campo, valor] of Object.entries(CLIENTE)) t.preencher(campo, valor);
        t.disparar('etapa-dados', 'submit');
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
        expect(t.$('resultado').textContent).toContain('Demonstração concluída');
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
        let falhar = true;
        const { t, fonte } = await naRevisao({
            pagamento: { iniciar: async ({ chaveIdempotencia }) => { chaves.push(chaveIdempotencia); if (falhar) throw new Error('x'); return { situacao: 'nao_disponivel' }; } }
        });
        const tentar = async () => { t.$('concluir').click(); fonte.pendentes.at(-1).ok(comHorarios('21:30')); await passar(); };
        await tentar();
        falhar = false;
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
        for (const f of ['interface.js', 'estado.js', 'validacao.js']) {
            expect(codigo(f), f).not.toMatch(/simulado|disponibilidadePublica|disponibilidade\.js|fontesSinteticas/);
        }
    });
});
