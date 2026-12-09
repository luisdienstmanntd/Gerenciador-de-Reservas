// Caracterização das regras de ocupação e disponibilidade pela interface pública de
// service.js. Descreve o comportamento existente, inclusive particularidades que uma
// futura API precisa decidir se mantém.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../core/database.js', () => ({ db: {
    getReservasPorData: vi.fn(), getLinhasExtrasPorData: vi.fn(), getBloqueiosSemanaisAplicados: vi.fn(),
} }));
vi.mock('./log.js', () => ({ registrarLog: vi.fn() }));
vi.mock('../../core/notificacao.js', () => ({ notificarErro: vi.fn(), notificarSucesso: vi.fn(), notificarAviso: vi.fn() }));
import { db } from '../../core/database.js';
import { setConfigSistema } from '../../core/state.js';
import { _calcularPosicaoLivre, consultarHorariosTransferencia } from './service.js';

const PADRAO = ['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00'];
const SEXTA = '2027-07-09';
const movida = { id: 'm', nomes: 'MOVIDA', data: '2027-07-01', horario: '21:00', originalBase: '21:00', paxs: 2, tipo: 'hospede' };
const linha = (posicao, extra = {}) => ({ id: `r${posicao}`, nomes: 'OUTRO', horario: '20:00', originalBase: '20:00', posicao, tipo: 'hospede', ...extra });
let reservas, extras, semeada;

const consultar = async (reserva = movida, data = SEXTA) => consultarHorariosTransferencia(reserva, data);
const disponivel = async (horario = '20:00', reserva = movida, data = SEXTA) =>
    (await consultar(reserva, data)).find(h => h.horario === horario)?.disponivel;
const regrasSemanais = quantidade => setConfigSistema({ capacidade: 30, mesas: 18, bloqueiosSemanais: { 5: { '20:00': quantidade } } });

beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-07-05T15:00:00Z'));
    reservas = []; extras = {}; semeada = false;
    db.getReservasPorData.mockImplementation(async () => reservas);
    db.getLinhasExtrasPorData.mockImplementation(async () => extras);
    db.getBloqueiosSemanaisAplicados.mockImplementation(async () => semeada);
});
afterEach(() => vi.useRealTimers());

describe('disponibilidade por horário', () => {
    // Precisa ser o primeiro: a configuração, uma vez carregada, não volta atrás.
    it('antes de a configuração carregar não simula bloqueios semanais', async () => {
        reservas = [linha(0), linha(1)];
        expect(await disponivel()).toBe(true);
    });

    it('data vazia oferece os sete horários padrão, em ordem', async () => {
        regrasSemanais(0);
        expect(await consultar()).toEqual(PADRAO.map(horario => ({ horario, disponivel: true })));
    });

    it.each([
        ['duas linhas ocupadas deixam uma', [linha(0), linha(1)], {}, true],
        ['três linhas lotam o horário padrão', [linha(0), linha(1), linha(2)], {}, false],
        ['linha extra reabre', [linha(0), linha(1), linha(2)], { '20:00': 1 }, true],
        ['linha removida reduz a capacidade', [linha(0), linha(1)], { '20:00': -1 }, false],
        ['bloqueio e somente hóspedes ocupam', [linha(0, { nomes: '', bloqueado: true }), linha(1, { nomes: '', somenteHospedes: true }), linha(2)], {}, false],
        ['cancelada libera', [linha(0, { canceladoEm: 'x' }), linha(1), linha(2)], {}, true],
        ['bloqueio cancelado também libera aqui', [linha(0, { nomes: '', bloqueado: true, canceladoEm: 'x' }), linha(1), linha(2)], {}, true],
        ['room service não ocupa', [linha(0, { tipo: 'roomservice' }), linha(1), linha(2)], {}, true],
        ['linha vazia não ocupa', [linha(0, { nomes: '' }), linha(1), linha(2)], {}, true],
        ['a própria reserva e seus bloqueios não contam', [linha(0, { id: 'm' }), linha(1, { bloqueioOrigemId: 'm', bloqueado: true }), linha(2)], {}, true],
        ['posição ausente vale zero', [linha(0, { posicao: undefined }), linha(1), linha(2)], {}, false],
    ])('%s', async (_nome, ocupacao, linhasExtras, esperado) => {
        regrasSemanais(0);
        reservas = ocupacao; extras = linhasExtras;
        expect(await disponivel()).toBe(esperado);
    });

    it('horário próprio fora do padrão entra na lista com uma linha', async () => {
        regrasSemanais(0);
        const reserva = { ...movida, horario: '19:15', originalBase: '19:15' };
        expect((await consultar(reserva))[0]).toEqual({ horario: '19:15', disponivel: true });
        reservas = [linha(0, { horario: '19:15', originalBase: '19:15' })];
        expect(await disponivel('19:15', reserva)).toBe(false);
    });

    it('no próprio horário usa o bloco de origem da reserva editada', async () => {
        regrasSemanais(0);
        const reserva = { ...movida, horario: '20:15', originalBase: '20:00' };
        reservas = [linha(0), linha(1), linha(2)];
        expect(await disponivel('20:15', reserva)).toBe(false);
    });

    it.each([
        ['data futura ainda não semeada', 1, false, SEXTA, false],
        ['data já semeada', 1, true, SEXTA, true],
        ['data passada', 1, false, '2027-07-02', true],
        ['sem regra para o horário', 0, false, SEXTA, true],
    ])('bloqueios semanais: %s', async (_nome, quantidade, jaSemeada, data, esperado) => {
        regrasSemanais(quantidade);
        semeada = jaSemeada;
        reservas = [linha(0), linha(1)];
        expect(await disponivel('20:00', movida, data)).toBe(esperado);
    });

    it('bloqueios semanais ocupam no máximo as três linhas base', async () => {
        regrasSemanais(9);
        expect(await disponivel()).toBe(false);
        extras = { '20:00': 1 };
        expect(await disponivel()).toBe(true);
    });

    it('bloqueios semanais nunca ocupam a linha extra, mesmo com as linhas base cheias', async () => {
        regrasSemanais(1);
        reservas = [linha(0), linha(1), linha(2)];
        extras = { '20:00': 1 };
        expect(await disponivel()).toBe(true);
    });

    it('room service está sempre disponível', async () => {
        regrasSemanais(3);
        reservas = [linha(0), linha(1), linha(2)];
        expect(await disponivel('20:00', { ...movida, tipo: 'roomservice' })).toBe(true);
    });

    it('não muda o objeto de linhas ocupadas entre horários nem as entradas', async () => {
        regrasSemanais(3);
        reservas = [linha(0)];
        const antes = JSON.stringify([reservas, movida]);
        await consultar();
        expect(JSON.stringify([reservas, movida])).toBe(antes);
    });

    it('recusa data fora do formato', async () => {
        await expect(consultarHorariosTransferencia(movida, '09/07/2027')).rejects.toThrow('data válida');
        await expect(consultarHorariosTransferencia(movida, '')).rejects.toThrow('data válida');
    });
});

describe('posição livre na gravação', () => {
    it('bloqueio cancelado ainda ocupa a posição na gravação, diferente da consulta', () => {
        expect(_calcularPosicaoLivre([{ posicao: 0, bloqueado: true, canceladoEm: 'x' }])).toBe(1);
        expect(_calcularPosicaoLivre([{ posicao: 0, nomes: 'A', canceladoEm: 'x' }])).toBe(0);
    });

    it('room service não ocupa posição', () => {
        expect(_calcularPosicaoLivre([{ posicao: 0, nomes: 'A', tipo: 'roomservice' }])).toBe(0);
    });
});
