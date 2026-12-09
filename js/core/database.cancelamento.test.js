// Cancelamento das consultas da Home, com o cliente Supabase real (mesma versão do
// navegador) e um fetch falso: o que se verifica é a requisição HTTP, não só o retorno.
import { createClient } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from './database.js';

let pedidos, clienteOriginal, parar;

const fetchFalso = (url, init = {}) => new Promise((resolver, rejeitar) => {
    // Como o fetch real: sinal já abortado falha sem ir à rede.
    if (init.signal?.aborted) { rejeitar(new DOMException('aborted', 'AbortError')); return; }
    const pedido = {
        url: String(url),
        sinal: init.signal ?? null,
        aberto: true,
        responder(linhas, total = linhas.length) {
            this.aberto = false;
            resolver(new Response(JSON.stringify(linhas), {
                status: 200,
                headers: { 'content-type': 'application/json', 'content-range': `0-${Math.max(linhas.length - 1, 0)}/${total}` },
            }));
        },
        falharRede() { this.aberto = false; rejeitar(new TypeError('fetch failed')); },
    };
    init.signal?.addEventListener('abort', () => {
        pedido.aberto = false;
        rejeitar(new DOMException('aborted', 'AbortError'));
    });
    pedidos.push(pedido);
});

const linhas = (n, desde = 0) => Array.from({ length: n }, (_, i) => ({ id: `r${desde + i}`, data: '2026-10-20' }));
const abertos = () => pedidos.filter(p => p.aberto).length;
const avancar = ms => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
    vi.useFakeTimers();
    pedidos = [];
    parar = null;
    clienteOriginal = db.client;
    db.client = createClient('http://banco.invalid', 'chave-de-teste', {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { fetch: fetchFalso },
    });
    vi.spyOn(db, 'escutarAlteracoesReservas').mockReturnValue(vi.fn());
});

afterEach(() => {
    parar?.();
    db.client = clienteOriginal;
    vi.restoreAllMocks();
    vi.useRealTimers();
});

const escutar = (callback = vi.fn(), erro = vi.fn()) => {
    parar = db.escutarReservasPorPeriodo('2026-10-20', '2026-10-26', callback, erro);
    return { callback, erro };
};

describe('cancelamento das consultas por período', () => {
    it('aborta a requisição HTTP ao expirar, ignora a resposta tardia e se recupera', async () => {
        const { callback, erro } = escutar();
        await avancar(0);
        expect(pedidos).toHaveLength(1);
        await avancar(30000);
        expect(pedidos[0].sinal?.aborted).toBe(true);
        expect(erro).toHaveBeenCalledOnce();
        pedidos[0].responder(linhas(1));
        await avancar(0);
        expect(callback).not.toHaveBeenCalled();
        await avancar(5000);
        expect(pedidos).toHaveLength(2);
        pedidos[1].responder(linhas(2));
        await avancar(0);
        expect(callback).toHaveBeenCalledOnce();
        expect(callback.mock.calls[0][0]).toHaveLength(2);
    });

    it('aborta a requisição em andamento ao suspender a assinatura', async () => {
        const { callback, erro } = escutar();
        await avancar(0);
        parar();
        expect(pedidos[0].sinal?.aborted).toBe(true);
        await avancar(120000);
        expect(pedidos).toHaveLength(1);
        expect(callback).not.toHaveBeenCalled();
        expect(erro).not.toHaveBeenCalled();
    });

    it.each([
        ['suspensão', () => parar()],
        ['tempo esgotado', () => avancar(30000)],
    ])('aborta a página em andamento e não pede a seguinte: %s', async (_nome, interromper) => {
        escutar();
        await avancar(0);
        pedidos[0].responder(linhas(500), 1200);
        await avancar(0);
        expect(pedidos).toHaveLength(2);
        await interromper();
        expect(pedidos[1].sinal?.aborted).toBe(true);
        pedidos[1].responder(linhas(500, 500), 1200);
        await avancar(0);
        expect(pedidos).toHaveLength(2);
    });

    it('não acumula requisições abertas quando o servidor nunca responde', async () => {
        escutar();
        for (let i = 0; i < 40; i++) {
            await avancar(15000);
            parar.atualizar();
            await avancar(0);
            expect(abertos()).toBeLessThanOrEqual(1);
        }
        expect(pedidos.length).toBeGreaterThan(5);
    });

    it('interrompe também as repetições internas do cliente ao suspender', async () => {
        escutar();
        await avancar(0);
        pedidos[0].falharRede();
        await avancar(0);
        parar();
        await avancar(120000);
        expect(pedidos).toHaveLength(1);
    });

    it('não altera as consultas de outros consumidores', async () => {
        const periodo = db.getReservasPorPeriodo('2026-10-20', '2026-10-26');
        const dia = db.getReservasPorData('2026-10-20');
        await avancar(0);
        expect(pedidos.map(p => p.sinal)).toEqual([null, null]);
        await avancar(120000);
        expect(abertos()).toBe(2);
        pedidos.forEach(p => p.responder(linhas(1)));
        await expect(periodo).resolves.toHaveLength(1);
        await expect(dia).resolves.toHaveLength(1);
    });
});
