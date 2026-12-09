// @vitest-environment jsdom
// F1.5C.3: regra aprovada para a Home sem conexão ou com falha de atualização (F13-003).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/database.js', () => ({ db: { aguardarInicializacao: vi.fn(), escutarReservasPorPeriodo: vi.fn() } }));
import { db } from '../core/database.js';
import { carregarHome, suspenderHome } from './home.js';

let receber, falhar, parar, teste = 0, inicio;
const el = id => document.getElementById(id);
const pax = () => el('home-kpi-pax').textContent;
const aviso = () => el('home-analise-status');
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const reserva = (paxs = 2) => ({ id: 'r1', data: hoje(), horario: '20:00', nomes: 'TESTE', paxs, tipo: 'hospede' });
const avancar = ms => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
    vi.useFakeTimers();
    // Um dia diferente por teste: nada guardado em memória vaza entre cenários. 19:00 em São Paulo.
    inicio = Date.UTC(2027, 0, 1 + 3 * teste++, 22, 0, 0);
    vi.setSystemTime(inicio);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.body.innerHTML = '<section id="tela-home"><p id="home-data-label"></p><p id="home-analise-status" hidden></p><span id="home-kpi-pax"></span><span id="home-gauge-pct"></span><div id="home-giro"></div><div id="home-obs-lista"></div><canvas id="home-chart-gauge"></canvas></section>';
    window.matchMedia = () => ({ matches: false });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
    vi.stubGlobal('Chart', class { destroy() {} });
    parar = vi.fn(); parar.atualizar = vi.fn();
    db.aguardarInicializacao.mockReset().mockResolvedValue();
    db.escutarReservasPorPeriodo.mockReset().mockImplementation((_i, _f, cb, err) => { receber = cb; falhar = err; return parar; });
});
afterEach(() => { suspenderHome(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('Home com dados desatualizados', () => {
    it('preserva os últimos dados e mostra aviso visível', async () => {
        await carregarHome(); receber([reserva(8)]); falhar();
        expect(pax()).toBe('8');
        expect(aviso().hidden).toBe(false);
        expect(aviso().dataset.estado).toBe('erro');
    });

    it('informa o horário da última atualização bem-sucedida, mesmo sem mudança nos dados', async () => {
        await carregarHome(); receber([reserva()]);
        await avancar(5 * 60000); receber([reserva()]);
        await avancar(10 * 60000); falhar();
        expect(aviso().textContent).toContain('última atualização às 19:05');
    });

    it('avisa que os números desatualizados não confirmam disponibilidade', async () => {
        await carregarHome(); receber([reserva()]); falhar();
        expect(aviso().textContent).toContain('Não use estes números para confirmar disponibilidade');
    });

    it('sem dados válidos mostra traços em vez de zeros', async () => {
        await carregarHome(); falhar();
        expect(pax()).toBe('—');
        expect(el('home-gauge-pct').textContent).toBe('—');
        expect(aviso().textContent).toContain('Dados indisponíveis');
    });

    it('só remove o aviso após uma atualização válida', async () => {
        await carregarHome(); receber([reserva()]); falhar();
        window.dispatchEvent(new Event('online'));
        document.dispatchEvent(new Event('visibilitychange'));
        document.dispatchEvent(new CustomEvent('osteria:configchange'));
        expect(aviso().hidden).toBe(false);
        receber([reserva(4)]);
        expect(aviso().hidden).toBe(true);
        expect(pax()).toBe('4');
    });

    it('avisa assim que o navegador perde a conexão', async () => {
        await carregarHome(); receber([reserva(6)]);
        window.dispatchEvent(new Event('offline'));
        expect(pax()).toBe('6');
        expect(aviso().hidden).toBe(false);
        expect(aviso().textContent).toContain('última atualização às 19:00');
    });

    it('perda de conexão antes da primeira resposta mostra traços', async () => {
        await carregarHome();
        window.dispatchEvent(new Event('offline'));
        expect(pax()).toBe('—');
        expect(aviso().hidden).toBe(false);
    });

    it('ao voltar à Home sem conexão recupera os últimos dados do mesmo dia', async () => {
        await carregarHome(); receber([reserva(7)]);
        suspenderHome(); await avancar(10 * 60000);
        await carregarHome(); falhar();
        expect(pax()).toBe('7');
        expect(aviso().textContent).toContain('última atualização às 19:00');
    });

    it('recupera os últimos dados do dia também quando a inicialização falha', async () => {
        await carregarHome(); receber([reserva(7)]);
        suspenderHome(); db.aguardarInicializacao.mockRejectedValueOnce(new Error('offline'));
        await carregarHome();
        expect(pax()).toBe('7');
        expect(aviso().textContent).toContain('últimos dados');
    });

    it('não recupera dados guardados de um dia anterior', async () => {
        await carregarHome(); receber([reserva(7)]);
        suspenderHome(); vi.setSystemTime(inicio + 24 * 3600000);
        await carregarHome(); falhar();
        expect(pax()).toBe('—');
        expect(aviso().textContent).not.toContain('últimos dados');
    });

    it.each([
        ['resposta atrasada', () => receber([{ ...reserva(9), data: '2000-01-01' }])],
        ['falha de atualização', () => falhar()],
        ['perda de conexão', () => window.dispatchEvent(new Event('offline'))],
        ['mudança de configuração', () => document.dispatchEvent(new CustomEvent('osteria:configchange'))],
    ])('após a meia-noite, %s não mantém o dia anterior como atual', async (_nome, evento) => {
        vi.setSystemTime(inicio + 5 * 3600000 - 5000); // 23:59:55 em São Paulo
        await carregarHome(); receber([reserva(8)]);
        vi.setSystemTime(inicio + 5 * 3600000 + 5000); // 00:00:05, antes do relógio de 30 s
        evento();
        expect(parar).toHaveBeenCalledOnce();
        expect(pax()).not.toBe('8');
        expect(pax()).not.toBe('9');
        await avancar(0);
        expect(db.escutarReservasPorPeriodo).toHaveBeenCalledTimes(2);
    });

    it('atualiza a data do cabeçalho junto com os dados na virada do dia', async () => {
        vi.setSystemTime(inicio + 5 * 3600000 - 5000);
        await carregarHome(); receber([reserva()]);
        const ontem = el('home-data-label').textContent;
        await avancar(30000);
        const esperado = new Date().toLocaleDateString('pt-BR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Sao_Paulo' });
        expect(el('home-data-label').textContent).toBe(esperado);
        expect(esperado).not.toBe(ontem);
    });
});
