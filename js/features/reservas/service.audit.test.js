// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../../core/database.js', () => ({ db: {
    aguardarInicializacao: vi.fn(), getClient: vi.fn(), getReservaPorId: vi.fn(),
} }));
vi.mock('./log.js', () => ({ registrarLog: vi.fn() }));
vi.mock('../../core/notificacao.js', () => ({
    notificarAviso: vi.fn(), notificarErro: vi.fn(), notificarSucesso: vi.fn(),
}));
import { db } from '../../core/database.js';
import { registrarLog } from './log.js';
import { notificarAviso } from '../../core/notificacao.js';
import { adicionarObservacao, atualizarBloqueio } from './service.js';

let anterior, resultado, update, ordem;
beforeEach(() => {
    vi.resetAllMocks();
    anterior = { id: 'r', data: '2099-01-01', horario: '20:00', obs: 'ANTERIOR',
        bloqueado: true, somenteHospedes: false, nomes: 'SINTETICO', whatsapp: 'NAO COPIAR', paxs: 2 };
    resultado = { data: [{ id: 'r' }], error: null };
    ordem = [];
    db.getReservaPorId.mockImplementation(async () => ({ ...anterior }));
    update = vi.fn(() => ({ eq: () => ({ select: async () => {
        ordem.push('update'); return resultado;
    } }) }));
    db.getClient.mockReturnValue({ from: () => ({ update }) });
    registrarLog.mockImplementation(async () => { ordem.push('log'); return true; });
});
it('preserva observação, audita após sucesso e minimiza snapshots', async () => {
    await adicionarObservacao('r', 'nova');
    expect(update).toHaveBeenCalledWith({ obs: 'ANTERIOR | NOVA' });
    expect(ordem).toEqual(['update', 'log']);
    const [acao, antes, depois] = registrarLog.mock.calls[0];
    expect(acao).toBe('OBSERVAR');
    expect(antes).toEqual({ id: 'r', data: '2099-01-01', horario: '20:00',
        obs: 'ANTERIOR', bloqueado: true, somenteHospedes: false });
    expect(depois).toEqual({ ...antes, obs: 'ANTERIOR | NOVA' });
    expect(anterior.paxs).toBe(2);
    expect(notificarAviso).not.toHaveBeenCalled();
});
it('observação vazia não lê nem grava', async () => {
    await adicionarObservacao('r', '  ');
    expect(db.getReservaPorId).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(registrarLog).not.toHaveBeenCalled();
});
it.each(['observacao', 'bloqueio'])('%s inexistente não atualiza nem audita', async tipo => {
    db.getReservaPorId.mockResolvedValue(null);
    const operar = () => tipo === 'observacao' ? adicionarObservacao('r', 'nova') : atualizarBloqueio('r', {});
    await expect(operar()).rejects.toThrow('não encontrada');
    expect(update).not.toHaveBeenCalled();
    expect(registrarLog).not.toHaveBeenCalled();
});
it.each(['observacao', 'bloqueio'])('%s com erro de leitura não atualiza nem audita', async tipo => {
    db.getReservaPorId.mockRejectedValue(new Error('leitura'));
    await expect(tipo === 'observacao' ? adicionarObservacao('r', 'nova') : atualizarBloqueio('r', {})).rejects.toThrow('leitura');
    expect(update).not.toHaveBeenCalled();
    expect(registrarLog).not.toHaveBeenCalled();
});
it.each(['observacao', 'bloqueio'])('%s com erro de UPDATE não audita', async tipo => {
    resultado = { error: new Error('update') };
    await expect(tipo === 'observacao' ? adicionarObservacao('r', 'nova') : atualizarBloqueio('r', {})).rejects.toThrow('update');
    expect(registrarLog).not.toHaveBeenCalled();
});
it.each(['observacao', 'bloqueio'])('%s sem linha atualizada não audita', async tipo => {
    resultado = { data: [] };
    await expect(tipo === 'observacao' ? adicionarObservacao('r', 'nova') : atualizarBloqueio('r', {})).rejects.toThrow('não encontrada');
    expect(registrarLog).not.toHaveBeenCalled();
});
it.each([false, 'rejeicao'])('falha de log %s avisa sem rejeitar atualização salva', async modo => {
    if (modo === false) registrarLog.mockResolvedValue(false);
    else registrarLog.mockRejectedValue(new Error('log'));
    await expect(adicionarObservacao('r', 'nova')).resolves.toBeUndefined();
    expect(update).toHaveBeenCalledTimes(1);
    expect(notificarAviso).toHaveBeenCalledWith(expect.stringContaining('Alteração salva'), 0);
});
it.each([
    { bloqueado: false, somenteHospedes: true, obs: 'evento' },
    { bloqueado: true, somenteHospedes: false, obs: '' },
])('bloqueio mantém regras de normalização %j', async dados => {
    await atualizarBloqueio('r', dados);
    expect(update).toHaveBeenCalledWith({ bloqueado: dados.bloqueado,
        somente_hospedes: dados.somenteHospedes, obs: dados.obs.toUpperCase() });
    expect(registrarLog).toHaveBeenCalledWith('EDITAR', expect.objectContaining({ obs: 'ANTERIOR', bloqueado: true }),
        expect.objectContaining({ obs: dados.obs.toUpperCase(), bloqueado: dados.bloqueado, somenteHospedes: dados.somenteHospedes }));
    expect(ordem).toEqual(['update', 'log']);
});
it('repetição continua anexando e produz dois eventos, sem idempotência prometida', async () => {
    await adicionarObservacao('r', 'nova');
    anterior.obs = 'ANTERIOR | NOVA';
    await adicionarObservacao('r', 'nova');
    expect(update).toHaveBeenLastCalledWith({ obs: 'ANTERIOR | NOVA | NOVA' });
    expect(registrarLog).toHaveBeenCalledTimes(2);
});

it('falha de auditoria do bloqueio mantém UPDATE e aviso explícito', async () => {
    registrarLog.mockResolvedValue(false);
    await expect(atualizarBloqueio('r', { bloqueado: true, obs: 'evento' })).resolves.toBeUndefined();
    expect(update).toHaveBeenCalledTimes(1);
    expect(notificarAviso).toHaveBeenCalledWith(expect.stringContaining('auditoria não foi confirmada'), 0);
});
