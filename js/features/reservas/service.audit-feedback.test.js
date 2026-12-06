// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
vi.mock('../../core/database.js', () => ({ db: { aguardarInicializacao: vi.fn(),
    getClient: () => ({ from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: [{ id: 'r' }] }) }) }) }) }),
    getReservaPorId: async () => ({ id: 'r', obs: 'ANTES', bloqueado: true }),
} }));
vi.mock('./log.js', () => ({ registrarLog: async () => false }));
import { atualizarBloqueio } from './service.js';
import { notificarSucesso } from '../../core/notificacao.js';
afterEach(() => { vi.useRealTimers(); document.body.innerHTML = ''; });
it('aviso real sobrevive ao fechamento do modal e a um toast posterior', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div id="modalReserva"></div>';
    await expect(atualizarBloqueio('r', { bloqueado: true })).resolves.toBeUndefined();
    document.getElementById('modalReserva').remove();
    notificarSucesso('Outro atendimento concluído.');
    await vi.advanceTimersByTimeAsync(5000);
    const feedback = document.getElementById('toast-container').textContent;
    expect(feedback).toContain('Alteração salva');
    expect(feedback).toContain('auditoria não foi confirmada');
    expect(feedback).not.toContain('ERRO');
});
it('chamadores reais encerram os dois fluxos após fechar modal sem sucesso posterior', () => {
    const src = readFileSync('js/core/init.js', 'utf8');
    const bloqueio = src.slice(src.indexOf('await atualizarBloqueio(dados.id, dados);'));
    expect(bloqueio.slice(0, bloqueio.indexOf('return;'))).toContain('reservaModal.fechar()');
    expect(bloqueio.slice(0, bloqueio.indexOf('return;'))).not.toContain('notificarSucesso');
    const obs = src.slice(src.indexOf('await adicionarObservacao(dados.id, dados.obs);'));
    expect(obs.slice(0, obs.indexOf('return;'))).toContain('reservaModal.fechar()');
    expect(obs.slice(0, obs.indexOf('return;'))).not.toContain('notificarSucesso');
});
