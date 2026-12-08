// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../../core/database.js', () => ({ db: { aguardarInicializacao: vi.fn(), getClient: vi.fn() } }));
import { db } from '../../core/database.js';
import { registrarLog } from './log.js';
let insert;
beforeEach(() => {
    vi.resetAllMocks();
    localStorage.setItem('usuario_nome', 'recepcao-sintetica');
    insert = vi.fn().mockResolvedValue({ error: null });
    db.getClient.mockReturnValue({ from: () => ({ insert }) });
});
it('confirma resposta de INSERT e usa autor disponível sem copiar campos desconhecidos', async () => {
    expect(await registrarLog('OBSERVAR', { id: 'r', obs: 'ANTES', segredo: 'OMITIR' },
        { id: 'r', obs: 'DEPOIS' })).toBe(true);
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({
        reserva_id: 'r', acao: 'OBSERVAR', usuario: 'recepcao-sintetica',
        dados_antes: expect.objectContaining({ obs: 'ANTES' }),
        dados_depois: expect.objectContaining({ obs: 'DEPOIS' }),
    }));
    expect(insert.mock.calls[0][0].dados_antes).not.toHaveProperty('segredo');
});
it('constraint ou permissão recusada retorna false, sem trocar a ação', async () => {
    insert.mockResolvedValue({ error: new Error('constraint OBSERVAR') });
    expect(await registrarLog('OBSERVAR', { id: 'r' }, { id: 'r' })).toBe(false);
    expect(insert).toHaveBeenCalledTimes(1);
    expect(insert.mock.calls[0][0].acao).toBe('OBSERVAR');
});
it('exceção de transporte retorna false', async () => {
    insert.mockRejectedValue(new Error('rede'));
    expect(await registrarLog('EDITAR', { id: 'r' }, { id: 'r' })).toBe(false);
});
