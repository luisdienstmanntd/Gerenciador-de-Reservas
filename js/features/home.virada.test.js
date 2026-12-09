// @vitest-environment jsdom
// Virada do dia na Home (America/Sao_Paulo).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/database.js', () => ({ db: { aguardarInicializacao: vi.fn(), escutarReservasPorPeriodo: vi.fn() } }));
import { db } from '../core/database.js';
import { carregarHome, suspenderHome } from './home.js';

let receber, falhar, parar, periodos;
const el = id => document.getElementById(id);
const avancar = ms => vi.advanceTimersByTimeAsync(ms);
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const reserva = () => ({ id: 'r1', data: hoje(), horario: '20:00', nomes: 'TESTE', paxs: 8, tipo: 'hospede' });
const esconderAba = valor => Object.defineProperty(document, 'hidden', { configurable: true, value: valor });
const cabecalhoDeHoje = () => new Date().toLocaleDateString('pt-BR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', timeZone: 'America/Sao_Paulo' });

// 23:59:55 em São Paulo, em uma data diferente a cada teste.
let vespera = new Date('2027-08-11T02:59:55Z').getTime();

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(vespera += 5 * 86400000);
    esconderAba(false);
    document.body.innerHTML = '<section id="tela-home"><p id="home-data-label"></p><p id="home-analise-status" hidden></p><span id="home-kpi-pax"></span><span id="home-gauge-pct"></span><div id="home-giro"></div><div id="home-obs-lista"></div><canvas id="home-chart-gauge"></canvas></section>';
    window.matchMedia = () => ({ matches: false });
    vi.stubGlobal('matchMedia', window.matchMedia);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
    vi.stubGlobal('Chart', class { destroy() {} });
    parar = vi.fn();
    periodos = [];
    db.aguardarInicializacao.mockResolvedValue();
    db.escutarReservasPorPeriodo.mockImplementation((inicio, _fim, cb, err) => { periodos.push(inicio); receber = cb; falhar = err; return parar; });
});

afterEach(() => {
    suspenderHome(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers();
});

async function carregarComDados() { await carregarHome(); receber([reserva()]); await avancar(1000); }

describe('virada do dia na Home', () => {
    it('troca de dia logo à meia-noite, sem esperar a verificação periódica', async () => {
        await carregarComDados();
        await avancar(3900);
        expect(periodos).toHaveLength(1);
        await avancar(200);
        expect(periodos).toEqual([periodos[0], hoje()]);
        expect(periodos[1]).not.toBe(periodos[0]);
        expect(el('home-kpi-pax').textContent).not.toBe('8');
        expect(el('home-data-label').textContent).toBe(cabecalhoDeHoje());
    });

    it('com a aba em segundo plano não conserva os números de ontem', async () => {
        await carregarComDados();
        esconderAba(true);
        await avancar(4100);
        expect(el('home-kpi-pax').textContent).not.toBe('8');
        expect(el('home-data-label').textContent).toBe(cabecalhoDeHoje());
    });

    it.each([
        ['aba volta a ficar visível', () => document.dispatchEvent(new Event('visibilitychange'))],
        ['janela recebe foco', () => window.dispatchEvent(new Event('focus'))],
        ['página restaurada', () => window.dispatchEvent(new Event('pageshow'))],
        ['execução retomada pelo navegador', () => document.dispatchEvent(new Event('resume'))],
    ])('revalida imediatamente com temporizadores suspensos: %s', async (_nome, retorno) => {
        await carregarComDados();
        vi.setSystemTime(Date.now() + 3600000);
        retorno();
        expect(el('home-kpi-pax').textContent).not.toBe('8');
        await avancar(0);
        expect(periodos).toEqual([periodos[0], hoje()]);
    });

    it('inicialização que falha depois da virada não restaura o dia anterior', async () => {
        await carregarComDados();
        suspenderHome();
        let rejeitar;
        db.aguardarInicializacao.mockImplementationOnce(() => new Promise((_, r) => { rejeitar = r; }));
        carregarHome();
        await avancar(4100);
        expect(periodos).toEqual([periodos[0], hoje()]);
        rejeitar(new Error('sem rede'));
        await avancar(1000);
        expect(el('home-kpi-pax').textContent).not.toBe('8');
        expect(el('home-data-label').textContent).toBe(cabecalhoDeHoje());
    });

    it('com temporizadores suspensos, falha de inicialização após a virada recarrega o novo dia', async () => {
        await carregarComDados();
        suspenderHome();
        let rejeitar;
        db.aguardarInicializacao.mockImplementationOnce(() => new Promise((_, r) => { rejeitar = r; }));
        carregarHome();
        vi.setSystemTime(Date.now() + 3600000);
        rejeitar(new Error('sem rede'));
        await avancar(0);
        expect(periodos).toEqual([periodos[0], hoje()]);
        expect(el('home-kpi-pax').textContent).not.toBe('8');
    });

    it('resposta de ontem que chega depois da virada é descartada', async () => {
        await carregarHome();
        const respostaDeOntem = receber;
        const dadosDeOntem = [reserva()];
        await avancar(6000);
        respostaDeOntem(dadosDeOntem);
        falhar(new Error('offline'));
        await avancar(1000);
        expect(el('home-kpi-pax').textContent).toBe('—');
    });

    it('continua agendando as viradas seguintes', async () => {
        await carregarComDados();
        await avancar(5100);
        receber([reserva()]);
        await avancar(86400000);
        expect(new Set(periodos).size).toBe(3);
    });

    it('se o temporizador disparar antes da hora (relógio ajustado), reagenda para a virada', async () => {
        await carregarComDados();
        vi.setSystemTime(Date.now() - 3600000);
        await avancar(4100);
        expect(periodos).toHaveLength(1);
        await avancar(3600000);
        expect(periodos).toEqual([periodos[0], hoje()]);
        expect(periodos[1]).not.toBe(periodos[0]);
    });

    it('não consulta na virada depois de sair da Home', async () => {
        await carregarComDados();
        suspenderHome();
        await avancar(120000);
        window.dispatchEvent(new Event('focus'));
        expect(periodos).toHaveLength(1);
    });
});
