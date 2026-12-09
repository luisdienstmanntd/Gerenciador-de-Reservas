import { describe, it, expect } from 'vitest';
import { CONFIGURACAO_PUBLICA_PADRAO as PADRAO } from './configuracaoPublica.js';
import { normalizarDadosCliente, criarReservaTemporaria, expirarSeVencida, processarPagamento } from './contratoReservaPublica.js';

const config = { ...PADRAO, ativo: true };
const agora = new Date('2026-12-09T15:00:00Z');
const dentro = new Date('2026-12-09T15:10:00Z');
const limite = new Date('2026-12-09T15:15:00Z');
const pedido = (m = {}) => ({ id: 'tmp-1', chaveIdempotencia: 'chave-de-teste-0001', data: '2026-12-10', horario: '20:00', adultos: 4, criancas: 0, posicoes: [0, 1], agora, config, ...m });
const nova = () => criarReservaTemporaria(pedido());
const aviso = (m = {}) => ({ verificadoNoServidor: true, referencia: 'tmp-1', idExterno: 'mp-1', estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', ...m });
const aplicar = (reserva, m, quando = dentro) => processarPagamento(reserva, aviso(m), quando);

describe('dados do cliente', () => {
    const base = { nomeCompleto: '  Maria   Silva ', whatsapp: '(54) 99999-1234', email: 'Maria@Exemplo.com ' };

    it('normaliza e descarta o que não foi aprovado coletar', () => {
        expect(normalizarDadosCliente({ ...base, cpf: '1', cartao: '2' })).toEqual({
            valido: true, erros: [],
            dados: { nomeCompleto: 'Maria Silva', whatsapp: '(54) 99999-1234', email: 'maria@exemplo.com', observacoes: '' }
        });
    });

    it.each([
        ['nomeCompleto', 'sem sobrenome', 'Maria'], ['nomeCompleto', 'vazio', ''], ['whatsapp', 'vazio', ''],
        ['whatsapp', 'curto', '123'], ['email', 'sem domínio', 'maria@'], ['email', 'ausente', undefined],
        ['observacoes', 'longas', 'x'.repeat(501)]
    ])('recusa %s %s', (campo, _, valor) => {
        expect(normalizarDadosCliente({ ...base, [campo]: valor })).toEqual({ valido: false, erros: [campo], dados: null });
    });

    it('recusa entrada ausente', () => {
        expect(normalizarDadosCliente(null).erros).toEqual(['nomeCompleto', 'whatsapp', 'email']);
    });
});

describe('reserva temporária', () => {
    it('cobra R$ 200 por reserva e vence 15 minutos após a criação', () => {
        const r = nova();
        expect(r).toMatchObject({ valorCentavos: 20000, moeda: 'BRL', criadaEm: agora.toISOString(), expiraEm: limite.toISOString(), estado: 'aguardando_pagamento', pagamento: { estado: 'pendente', idExterno: null } });
        expect(criarReservaTemporaria(pedido({ adultos: 1, posicoes: [0] })).valorCentavos).toBe(20000);
        expect(Object.keys(r).join()).not.toMatch(/nome|whatsapp|email/i);
    });

    it.each([
        ['reservas desativadas', { config: PADRAO }], ['chave curta', { chaveIdempotencia: 'curta' }],
        ['sem chave', { chaveIdempotencia: undefined }], ['sem identificador', { id: ' ' }],
        ['cinco pessoas', { adultos: 4, criancas: 1 }], ['sem adulto', { adultos: 0 }], ['sem linha', { posicoes: [] }],
        ['horário fora', { horario: '19:00' }], ['data inválida', { data: 'x' }], ['sem relógio', { agora: null }]
    ])('recusa: %s', (_, m) => {
        expect(() => criarReservaTemporaria(pedido(m))).toThrow('Reserva temporária inválida');
    });

    it('expira no instante exato', () => {
        expect(expirarSeVencida(nova(), dentro).estado).toBe('aguardando_pagamento');
        expect(expirarSeVencida(nova(), limite).estado).toBe('expirada');
    });
});

describe('pagamento', () => {
    it('só confirma aviso verificado no servidor e desta reserva', () => {
        for (const m of [{ verificadoNoServidor: false }, { verificadoNoServidor: 'true' }, { referencia: 'outra' }, { idExterno: '' }, { estado: 'approved' }]) {
            expect(aplicar(nova(), m).acao).toBe('ignorada');
        }
        expect(processarPagamento(nova(), undefined, dentro).acao).toBe('ignorada');
        const r = aplicar(nova());
        expect(r).toMatchObject({ acao: 'confirmar', reserva: { estado: 'confirmada', pagamento: { estado: 'aprovado', idExterno: 'mp-1' } } });
    });

    it('trata notificação repetida sem efeito', () => {
        const { reserva } = aplicar(nova());
        expect(aplicar(reserva)).toEqual({ acao: 'duplicada', reserva });
    });

    it('pendente e recusado aguardam sem estender o prazo, permitindo nova tentativa', () => {
        let r = aplicar(nova(), { estado: 'pendente' });
        expect(r).toMatchObject({ acao: 'aguardar', reserva: { estado: 'aguardando_pagamento', expiraEm: limite.toISOString() } });
        r = aplicar(r.reserva, { estado: 'recusado' });
        expect(r.acao).toBe('aguardar');
        expect(aplicar(r.reserva, { idExterno: 'mp-2' }).acao).toBe('confirmar');
        expect(aplicar(nova(), { estado: 'pendente' }, limite).reserva.estado).toBe('expirada');
    });

    it('pagamento após o prazo vai para conciliação e não confirma', () => {
        const r = aplicar(nova(), {}, limite);
        expect(r).toMatchObject({ acao: 'conciliar', reserva: { estado: 'expirada', pagamento: { estado: 'aprovado' }, conciliacao: [{ idExterno: 'mp-1', motivo: 'pago_apos_expiracao' }] } });
        expect(aplicar({ ...nova(), estado: 'expirada' }).acao).toBe('conciliar');
        expect(aplicar({ ...nova(), estado: 'cancelada' }).reserva).toMatchObject({ estado: 'cancelada', conciliacao: [{ motivo: 'pago_reserva_cancelada' }] });
    });

    it.each([{ valorCentavos: 100 }, { moeda: 'USD' }])('valor ou moeda divergente %j não confirma', m => {
        expect(aplicar(nova(), m).reserva).toMatchObject({ estado: 'aguardando_pagamento', pagamento: { estado: 'pendente' }, conciliacao: [{ motivo: 'valor_divergente' }] });
    });

    it('segundo pagamento aprovado vai para conciliação, mantendo a reserva', () => {
        const { reserva } = aplicar(nova());
        const r = aplicar(reserva, { idExterno: 'mp-2' });
        expect(r.reserva).toMatchObject({ estado: 'confirmada', pagamento: { idExterno: 'mp-1' }, conciliacao: [{ idExterno: 'mp-2', motivo: 'pagamento_duplicado' }] });
        const estornoDoExtra = aplicar(r.reserva, { idExterno: 'mp-2', estado: 'estornado' });
        expect(estornoDoExtra.reserva.pagamento).toEqual({ estado: 'aprovado', idExterno: 'mp-1' });
    });

    it('estorno não cancela sozinho e aviso antigo não reativa o pagamento', () => {
        const { reserva } = aplicar(nova());
        const r = aplicar(reserva, { estado: 'estornado' });
        expect(r).toMatchObject({ acao: 'conciliar', reserva: { estado: 'confirmada', pagamento: { estado: 'estornado' } } });
        expect(aplicar(r.reserva, { estado: 'pendente' }).reserva.pagamento.estado).toBe('estornado');
        const foraDeOrdem = aplicar(aplicar(nova(), { estado: 'estornado' }).reserva);
        expect(foraDeOrdem).toMatchObject({ acao: 'ignorada', reserva: { estado: 'aguardando_pagamento' } });
    });

    it('aviso pendente atrasado não desfaz aprovação', () => {
        const { reserva } = aplicar(nova());
        expect(aplicar(reserva, { estado: 'pendente' })).toMatchObject({ acao: 'ignorada', reserva: { pagamento: { estado: 'aprovado' } } });
    });

    it('não altera a reserva recebida', () => {
        const r = nova();
        const antes = JSON.stringify(r);
        aplicar(r);
        expect(JSON.stringify(r)).toBe(antes);
    });
});
