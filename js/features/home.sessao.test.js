// @vitest-environment jsdom
// Dados da Home e ciclo de sessão. O tratamento de autenticação executado aqui é o
// próprio trecho de index.html, ligado ao home.js real.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/database.js', () => ({ db: { aguardarInicializacao: vi.fn(), escutarReservasPorPeriodo: vi.fn() } }));
import { db } from '../core/database.js';
import * as home from './home.js';

const html = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8').replace(/\r/g, '');
const trecho = (inicio, fim) => {
    const de = html.indexOf(inicio);
    const ate = html.indexOf(fim, de);
    if (de < 0 || ate < 0) throw new Error(`Trecho não encontrado em index.html: ${inicio}`);
    return html.slice(de, ate + fim.length);
};

let auth, receber, falhar, parar, inscricoes;

function ligarAutenticacaoDoIndex() {
    const supabase = { auth: { onAuthStateChange: cb => { auth = cb; } } };
    const nada = () => {};
    new Function(
        'supabase', 'carregarHome', 'definirSessaoHome', 'recarregarReservas', 'recarregarNotificacoes',
        'recarregarConfigSistema', 'esconderTelaLogin', 'mostrarTelaLogin', 'mostrarNovaSenha',
        trecho('supabase.auth.onAuthStateChange(', '\n        });'),
    )(supabase, home.carregarHome, home.definirSessaoHome ?? nada, nada, nada, nada, nada, nada, nada);
}

const sessao = id => ({ user: { id } });
const el = id => document.getElementById(id);
const avancar = ms => vi.advanceTimersByTimeAsync(ms);
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const reserva = () => ({ id: 'r1', data: hoje(), horario: '20:00', nomes: 'HOSPEDE FICTICIO', paxs: 8, tipo: 'hospede', obs: 'ALERGIA FICTICIA' });
const semDadosDaSessaoAnterior = () => {
    expect(el('home-kpi-pax').textContent).not.toBe('8');
    expect(document.body.textContent).not.toContain('HOSPEDE FICTICIO');
    expect(document.body.textContent).not.toContain('ALERGIA FICTICIA');
    expect(document.body.textContent).not.toContain('Exibindo os últimos dados');
};

async function entrar(id) { auth('SIGNED_IN', sessao(id)); await avancar(0); }
async function entrarComDados(id) { await entrar(id); receber([reserva()]); await avancar(1000); }

let relogio = new Date('2027-05-10T22:00:00Z').getTime();

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(relogio += 86400000);
    Object.defineProperty(document, 'hidden', { configurable: true, value: false });
    document.body.innerHTML = '<section id="tela-home"><p id="home-data-label"></p><p id="home-analise-status" hidden></p><span id="home-kpi-pax"></span><span id="home-gauge-pct"></span><div id="home-giro"></div><div id="home-obs-lista"></div><canvas id="home-chart-gauge"></canvas></section>';
    window.matchMedia = () => ({ matches: false });
    vi.stubGlobal('matchMedia', window.matchMedia);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({});
    vi.stubGlobal('Chart', class { destroy() {} });
    parar = vi.fn();
    inscricoes = 0;
    db.aguardarInicializacao.mockResolvedValue();
    db.escutarReservasPorPeriodo.mockImplementation((_i, _f, cb, err) => { inscricoes++; receber = cb; falhar = err; return parar; });
    ligarAutenticacaoDoIndex();
});

afterEach(() => {
    auth('SIGNED_OUT', null);
    home.suspenderHome(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.useRealTimers();
});

describe('Home e sessão', () => {
    it('ao encerrar a sessão sem recarregar, apaga os dados exibidos e cancela a assinatura', async () => {
        await entrarComDados('usuario-a');
        expect(el('home-kpi-pax').textContent).toBe('8');
        auth('SIGNED_OUT', null);
        expect(parar).toHaveBeenCalled();
        semDadosDaSessaoAnterior();
    });

    it.each([
        ['encerramento ou expiração e novo acesso', () => auth('SIGNED_OUT', null)],
        ['troca de identidade sem encerramento', () => {}],
        ['recuperação de senha de outra identidade', () => auth('PASSWORD_RECOVERY', sessao('usuario-c'))],
    ])('dados de uma sessão não aparecem para outra: %s', async (_nome, transicao) => {
        await entrarComDados('usuario-a');
        const respostaAntiga = receber;
        transicao();
        await entrar('usuario-b');
        respostaAntiga([reserva()]);
        falhar(new Error('offline'));
        await avancar(1000);
        semDadosDaSessaoAnterior();
        expect(el('home-kpi-pax').textContent).toBe('—');
    });

    it('após encerrar a sessão, retorno de rede ou de aba não consulta reservas', async () => {
        await entrarComDados('usuario-a');
        auth('SIGNED_OUT', null);
        const antes = inscricoes;
        window.dispatchEvent(new Event('online'));
        document.dispatchEvent(new Event('visibilitychange'));
        await avancar(60000);
        expect(inscricoes).toBe(antes);
    });

    it('eventos da mesma identidade preservam os dados e a recuperação entre telas', async () => {
        await entrarComDados('usuario-a');
        auth('TOKEN_REFRESHED', sessao('usuario-a'));
        auth('SIGNED_IN', sessao('usuario-a'));
        await avancar(0);
        expect(parar).not.toHaveBeenCalled();
        expect(el('home-kpi-pax').textContent).toBe('8');
        home.suspenderHome();
        await home.carregarHome();
        falhar(new Error('offline'));
        await avancar(1000);
        expect(el('home-kpi-pax').textContent).toBe('8');
        expect(el('home-analise-status').textContent).toContain('últimos dados');
    });

    it.each(['42501', 'PGRST301', 'PGRST303'])('perda de autorização (%s) descarta os dados, inclusive os guardados', async code => {
        await entrarComDados('usuario-a');
        falhar(Object.assign(new Error('negado'), { code }));
        await avancar(1000);
        semDadosDaSessaoAnterior();
        expect(el('home-kpi-pax').textContent).toBe('—');
        expect(el('home-analise-status').hidden).toBe(false);
        home.suspenderHome();
        await home.carregarHome();
        falhar(new Error('offline'));
        await avancar(1000);
        semDadosDaSessaoAnterior();
    });

    it('não grava dados da Home em armazenamento persistente', async () => {
        const gravacao = vi.spyOn(Storage.prototype, 'setItem');
        await entrarComDados('usuario-a');
        falhar(new Error('offline'));
        home.suspenderHome();
        expect(gravacao).not.toHaveBeenCalled();
        expect(window.indexedDB).toBeUndefined();
    });

    it('o botão de sair encerra a sessão e recarrega a página', async () => {
        const passos = [];
        const trocarUsuario = new Function('supabase', 'localStorage', 'location',
            `${trecho('async function trocarUsuario()', '\n        }')}; return trocarUsuario;`)(
            { auth: { signOut: async () => passos.push('signOut') } },
            { removeItem: () => {} },
            { reload: () => passos.push('reload') });
        await trocarUsuario();
        expect(passos).toEqual(['signOut', 'reload']);
    });
});
