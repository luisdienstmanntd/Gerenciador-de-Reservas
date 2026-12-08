// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../../core/database.js', () => ({ db: { aguardarInicializacao: vi.fn(), getClient: vi.fn() } }));
vi.mock('../../core/notificacao.js', () => ({ notificarErro: vi.fn() }));
import { db } from '../../core/database.js';
import { carregarLogs, buscarLogsPorNome } from './log.js';

const reservaId = '00000000-0000-0000-0000-000000000001';
let rows, query;
const evento = (acao = 'OBSERVAR') => ({
    id: '00000000-0000-0000-0000-000000000002', reserva_id: reservaId, acao,
    criado_em: '2099-01-01T20:00:00Z', usuario: 'recepcao',
    dados_antes: { obs: 'ANTERIOR' }, dados_depois: { obs: 'ANTERIOR | NOVA' },
});
beforeEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '<input id="dataFiltroLog" value="2099-01-01"><div id="listaLogs"></div>';
    rows = [evento()];
    query = { select: vi.fn(() => query), gte: () => query, lte: () => query,
        or: vi.fn(() => query), order: () => query, limit: async () => ({ data: rows }),
        eq: vi.fn(async () => ({ data: rows })),
        then: resolve => resolve({ data: rows }) };
    db.getClient.mockReturnValue({ from: () => query });
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
});
it('carregarLogs apresenta OBSERVAR com ícone, rótulo e detalhes anteriores/posteriores', async () => {
    await carregarLogs();
    expect(document.querySelector('.tl-badge').textContent).toBe('OBSERVAÇÃO');
    expect(document.querySelector('.tl-icon svg')).not.toBeNull();
    expect(document.querySelector('.tl-card').classList.contains('tl-clicavel')).toBe(true);
    expect(document.querySelector('.col-antes').textContent).toBe('ANTERIOR');
    expect(document.querySelector('.col-depois').textContent).toBe('ANTERIOR | NOVA');
    window.expandirLog(rows[0].id);
    expect(document.querySelector('.tl-diff').classList.contains('aberto')).toBe(true);
});
it('escapa observações, nome e autor maliciosos no conteúdo apresentado', async () => {
    const malicioso = '<img src=x onerror="alert(1)">';
    rows[0].dados_antes = { obs: malicioso, nomes: malicioso };
    rows[0].dados_depois = { obs: malicioso + ' novo', nomes: malicioso };
    rows[0].usuario = malicioso;
    await carregarLogs();
    expect(document.querySelector('#listaLogs img')).toBeNull();
    expect(document.querySelector('.col-antes').textContent).toBe(malicioso);
    expect(document.querySelector('.tl-nome').textContent).toBe(malicioso);
});
it('consulta por referência exibe eventos antigos e minimizados sem depender do nome', async () => {
    rows = [evento(), { ...evento('CRIAR'), id: '00000000-0000-0000-0000-000000000003',
        criado_em: '2099-01-01T19:00:00Z', dados_antes: null, dados_depois: { nomes: 'SINTETICO' } }];
    await window.destacarLogPorReservaId(reservaId);
    expect(query.eq).toHaveBeenCalledWith('reserva_id', reservaId);
    expect(document.querySelectorAll('.tl-card')).toHaveLength(2);
    expect(document.querySelector('#listaLogs').textContent).toContain('SINTETICO');
    expect(document.querySelector('#listaLogs').textContent).toContain('OBSERVAÇÃO');
});
it('busca nominal preserva contrato legado e oferece consulta por referência', async () => {
    rows[0].dados_depois.nomes = 'SINTETICO';
    await buscarLogsPorNome('SINTETICO');
    expect(query.or).toHaveBeenCalledWith(expect.stringContaining('dados_antes->>nomes'));
    const lookup = vi.spyOn(window, 'destacarLogPorReservaId').mockResolvedValue(undefined);
    // jsdom compila o handler inline em realm distinto do módulo; usar o mesmo handler exportado.
    const card = document.querySelector('.tl-card');
    expect(card.getAttribute('onclick')).toContain('expandirLog');
    card.onclick = () => window.expandirLog(rows[0].id);
    document.querySelector('.tl-historico-reserva').click();
    expect(document.querySelector('.tl-diff').classList.contains('aberto')).toBe(true);
    expect(lookup).toHaveBeenCalledWith(reservaId);
    lookup.mockRestore();
});
it('eventos antigos sem snapshots completos continuam renderizando', async () => {
    rows = [{ ...evento('EDITAR'), dados_antes: null, dados_depois: { nomes: 'LEGADO' } }];
    await carregarLogs();
    expect(document.querySelector('.tl-badge').textContent).toBe('EDITADO');
    expect(document.querySelector('#listaLogs').textContent).toContain('LEGADO');
    expect(document.querySelector('.tl-diff')).toBeNull();
});
