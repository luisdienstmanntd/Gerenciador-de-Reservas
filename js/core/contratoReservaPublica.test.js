import { describe, it, expect } from 'vitest';
import { CONFIGURACAO_PUBLICA_PADRAO as PADRAO } from './configuracaoPublica.js';
import { consultarDisponibilidadePublica } from './disponibilidadePublica.js';
import {
    normalizarDadosCliente, criarReservaTemporaria, reservaTemporariaIntegra,
    expirarSeVencida, cancelarAntesDoPagamento, processarPagamento
} from './contratoReservaPublica.js';

const HORARIOS = [...PADRAO.horarios];
const config = { ...PADRAO, ativo: true };
const agora = new Date('2026-12-09T15:00:00Z');
const dentro = new Date('2026-12-09T15:10:00Z');
const limite = new Date('2026-12-09T15:15:00Z');
const entrada = (m = {}) => ({
    config, data: '2026-12-10', adultos: 4, criancas: 0, agora, reservas: [], horariosPadrao: HORARIOS,
    linhasExtras: {}, bloqueiosSemanais: {}, semeada: false, configCarregada: true, reservasTemporarias: [], ...m
});
const pedido = (m = {}) => ({ id: 'tmp-00001', chaveIdempotencia: 'chave-de-teste-0001', horario: '20:00', entrada: entrada(), ...m });
const nova = () => criarReservaTemporaria(pedido());

const t = minuto => `2026-12-09T15:${String(minuto).padStart(2, '0')}:00Z`;
const aviso = (m = {}) => ({
    verificadoNoServidor: true, referencia: 'tmp-00001', idExterno: 'mp-1', estado: 'aprovado',
    valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1), ...m
});
const aplicar = (reserva, m, quando = dentro) => processarPagamento(reserva, aviso(m), quando);
/** Aplica uma sequência de avisos e devolve a reserva final. */
const sequencia = (...avisos) => avisos.reduce((r, m) => aplicar(r, m).reserva, nova());
const motivos = r => r.conciliacao.map(c => `${c.idExterno}:${c.motivo}`);

describe('dados do cliente', () => {
    const base = { nomeCompleto: '  Maria   Silva ', whatsapp: '(54) 99999-1234', email: 'Maria@Exemplo.com ' };

    it('normaliza, usa E.164 e descarta o que não foi aprovado coletar', () => {
        expect(normalizarDadosCliente({ ...base, cpf: '1', cartao: '2' })).toEqual({
            valido: true, erros: [],
            dados: { nomeCompleto: 'Maria Silva', whatsapp: '+5554999991234', email: 'maria@exemplo.com', observacoes: '' }
        });
        expect(normalizarDadosCliente({ ...base, whatsapp: '+1 (415) 555-2671' }).dados.whatsapp).toBe('+14155552671');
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
    it('calcula as linhas, cobra R$ 200 por reserva e vence 15 minutos após a criação', () => {
        const r = nova();
        expect(r).toMatchObject({
            posicoes: [0, 1], valorCentavos: 20000, moeda: 'BRL', criadaEm: agora.toISOString(), expiraEm: limite.toISOString(),
            estado: 'aguardando_pagamento', pagamentoPrincipal: null, pagamentos: {}, historico: [], conciliacao: []
        });
        const uma = criarReservaTemporaria(pedido({ entrada: entrada({ adultos: 1 }) }));
        expect(uma).toMatchObject({ posicoes: [0], valorCentavos: 20000 });
        expect(Object.keys(r).join()).not.toMatch(/nome|whatsapp|email/i);
        expect(reservaTemporariaIntegra(r)).toBe(true);
    });

    it('ignora posições informadas por quem chama', () => {
        expect(criarReservaTemporaria(pedido({ posicoes: [7, 7] })).posicoes).toEqual([0, 1]);
    });

    it('passa a segurar as linhas na consulta seguinte', () => {
        const primeira = nova();
        const segunda = criarReservaTemporaria(pedido({ id: 'tmp-00002', entrada: entrada({ adultos: 2, reservasTemporarias: [primeira] }) }));
        expect(segunda.posicoes).toEqual([2]);
        const cheia = entrada({ adultos: 1, reservasTemporarias: [primeira, segunda] });
        expect(consultarDisponibilidadePublica(cheia).horarios[0].disponivel).toBe(false);
    });

    it.each([
        ['identificacao_invalida', 'sem chave', { chaveIdempotencia: undefined }],
        ['identificacao_invalida', 'chave curta', { chaveIdempotencia: 'curta-0001' }],
        ['identificacao_invalida', 'identificador vazio', { id: ' ' }],
        ['identificacao_invalida', 'identificador com espaço', { id: 'tmp 00001' }],
        ['desativado', 'reservas desativadas', { entrada: entrada({ config: PADRAO }) }],
        ['indisponivel', 'configuração inválida', { entrada: entrada({ config: { ...config, sinalCentavos: 1.5 } }) }],
        ['atendimento_manual', 'cinco pessoas', { entrada: entrada({ criancas: 1 }) }],
        ['dados_invalidos', 'sem adulto', { entrada: entrada({ adultos: 0 }) }],
        ['fora_do_periodo', '31 dias', { entrada: entrada({ data: '2027-01-09' }) }],
        ['indisponivel', 'menos de 120 minutos', { entrada: entrada({ data: '2026-12-09', agora: new Date('2026-12-09T21:30:00Z') }) }],
        ['fora_da_configuracao', 'horário fora', { horario: '19:00' }],
        ['indisponivel', 'sem linhas seguidas', { entrada: entrada({ linhasExtras: { '20:00': -2 } }) }],
        ['indisponivel', 'sem entrada', { entrada: undefined }]
    ])('recusa com %s: %s', (situacao, _, m) => {
        expect(() => criarReservaTemporaria(pedido(m))).toThrow(expect.objectContaining({ situacao }));
    });

    it('recusa chamada sem argumentos', () => {
        expect(() => criarReservaTemporaria()).toThrow('Reserva temporária inválida');
    });

    it.each([
        ['posições repetidas', { posicoes: [0, 0] }], ['posições separadas', { posicoes: [0, 2] }],
        ['linhas a menos', { posicoes: [0] }], ['linhas a mais', { posicoes: [0, 1, 2] }], ['valor zero', { valorCentavos: 0 }],
        ['valor fracionado', { valorCentavos: 200.5 }], ['moeda', { moeda: 'USD' }], ['expira antes de criar', { expiraEm: t(0) }],
        ['expiração inválida', { expiraEm: 'amanhã' }], ['estado desconhecido', { estado: 'paga' }], ['data inválida', { data: 'x' }],
        ['sem histórico', { historico: undefined }], ['confirmada sem pagamento', { estado: 'confirmada' }],
        ['principal inexistente', { estado: 'confirmada', pagamentoPrincipal: 'mp-9' }], ['sem chave', { chaveIdempotencia: '' }],
        ['principal sem confirmação', { pagamentoPrincipal: 'mp-1', pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000, atualizadoEm: t(1) } } }],
        ['pagamento em estado desconhecido', { pagamentos: { 'mp-1': { estado: 'pago', valorCentavos: 20000, atualizadoEm: t(1) } } }],
        ['pagamento sem valor', { pagamentos: { 'mp-1': { estado: 'aprovado', atualizadoEm: t(1) } } }],
        ['pagamento sem data', { pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 1 } } }],
        ['histórico corrompido', { historico: [null] }], ['conciliação corrompida', { conciliacao: [null] }]
    ])('não age sobre reserva com %s', (_, m) => {
        const adulterada = { ...nova(), ...m };
        expect(reservaTemporariaIntegra(adulterada)).toBe(false);
        expect(aplicar(adulterada)).toEqual({ acao: 'rejeitada', reserva: adulterada });
    });

    it('expira no instante exato; cancelar só vale antes do pagamento', () => {
        expect(expirarSeVencida(nova(), dentro).estado).toBe('aguardando_pagamento');
        expect(expirarSeVencida(nova(), limite).estado).toBe('expirada');
        expect(cancelarAntesDoPagamento(nova()).estado).toBe('cancelada');
        const confirmada = sequencia({});
        expect(cancelarAntesDoPagamento(confirmada)).toBe(confirmada);
        expect(expirarSeVencida(confirmada, limite)).toBe(confirmada);
    });
});

describe('transições de pagamento', () => {
    it('confirma o aviso verificado e guarda o histórico', () => {
        const r = aplicar(nova());
        expect(r.acao).toBe('confirmar');
        expect(r.reserva).toMatchObject({ estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000 } } });
        expect(r.reserva.historico).toEqual([{ idExterno: 'mp-1', estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1), recebidoEm: dentro.toISOString() }]);
    });

    it.each([
        ['sem verificação', { verificadoNoServidor: false }], ['verificação como texto', { verificadoNoServidor: 'true' }],
        ['de outra reserva', { referencia: 'tmp-99999' }], ['sem pagamento', { idExterno: '' }], ['estado do provedor sem tradução', { estado: 'approved' }],
        ['valor como texto', { valorCentavos: '20000' }], ['valor negativo', { valorCentavos: -1 }], ['moeda inválida', { moeda: 'reais' }],
        ['sem data de atualização', { atualizadoEm: undefined }]
    ])('rejeita aviso %s sem registrar, permitindo reenvio', (_, m) => {
        const r = nova();
        const resultado = aplicar(r, m);
        expect(resultado).toEqual({ acao: 'rejeitada', reserva: r });
        expect(aplicar(resultado.reserva).acao).toBe('confirmar');
    });

    it('rejeita aviso ausente e relógio inválido', () => {
        expect(processarPagamento(nova(), undefined, dentro).acao).toBe('rejeitada');
        expect(aplicar(nova(), {}, new Date('x')).acao).toBe('rejeitada');
    });

    it('trata a notificação repetida sem efeito', () => {
        const confirmada = sequencia({});
        expect(aplicar(confirmada)).toEqual({ acao: 'duplicada', reserva: confirmada });
        expect(aplicar(confirmada, { atualizadoEm: '2026-12-09T12:01:00-03:00' }).acao).toBe('duplicada');
        const registrado = aplicar(confirmada, { atualizadoEm: t(2) });
        expect(registrado.acao).toBe('registrar');
        expect(registrado.reserva).toMatchObject({ estado: 'confirmada', conciliacao: [] });
    });

    it('pendente e recusado aguardam sem estender o prazo', () => {
        const pendente = aplicar(nova(), { estado: 'pendente' });
        expect(pendente).toMatchObject({ acao: 'aguardar', reserva: { estado: 'aguardando_pagamento', expiraEm: limite.toISOString() } });
        const recusado = aplicar(pendente.reserva, { estado: 'recusado', atualizadoEm: t(2) });
        expect(recusado.acao).toBe('aguardar');
        expect(aplicar(recusado.reserva, { idExterno: 'mp-2' }).acao).toBe('confirmar');
        const tarde = aplicar(nova(), { estado: 'pendente' }, limite);
        expect(tarde).toMatchObject({ acao: 'registrar', reserva: { estado: 'expirada' } });
    });

    it('correção posterior do mesmo pagamento recusado é aceita', () => {
        const r = aplicar(sequencia({ estado: 'recusado' }), { atualizadoEm: t(2) });
        expect(r.acao).toBe('confirmar');
    });

    it('valor divergente não confirma, e a correção do provedor confirma', () => {
        const divergente = aplicar(nova(), { valorCentavos: 100 });
        expect(divergente.reserva).toMatchObject({ estado: 'aguardando_pagamento', pagamentoPrincipal: null });
        expect(motivos(divergente.reserva)).toEqual(['mp-1:valor_divergente']);
        const corrigida = aplicar(divergente.reserva, { atualizadoEm: t(2) });
        expect(corrigida.acao).toBe('confirmar');
        expect(corrigida.reserva.historico.map(h => h.valorCentavos)).toEqual([100, 20000]);
        expect(motivos(corrigida.reserva)).toEqual(['mp-1:valor_divergente']);
        expect(motivos(sequencia({ moeda: 'USD' }))).toEqual(['mp-1:valor_divergente']);
        expect(motivos(sequencia({ valorCentavos: 100 }, { valorCentavos: 150, atualizadoEm: t(2) }))).toEqual(['mp-1:valor_divergente']);
    });

    it('aviso divergente depois do prazo também expira a reserva', () => {
        expect(aplicar(nova(), { valorCentavos: 1 }, limite).reserva.estado).toBe('expirada');
    });

    it('aprovado após expiração ou cancelamento vai para conciliação', () => {
        const tarde = aplicar(nova(), {}, limite);
        expect(tarde).toMatchObject({ acao: 'conciliar', reserva: { estado: 'expirada', pagamentoPrincipal: null, pagamentos: { 'mp-1': { estado: 'aprovado' } } } });
        expect(motivos(tarde.reserva)).toEqual(['mp-1:pago_apos_expiracao']);
        expect(aplicar({ ...nova(), estado: 'expirada' }).acao).toBe('conciliar');
        const cancelada = aplicar(cancelarAntesDoPagamento(nova()));
        expect(cancelada.reserva.estado).toBe('cancelada');
        expect(motivos(cancelada.reserva)).toEqual(['mp-1:pago_reserva_cancelada']);
    });

    it('aprovado seguido de estorno mantém a reserva e o histórico', () => {
        const r = aplicar(sequencia({}), { estado: 'estornado', atualizadoEm: t(2) });
        expect(r).toMatchObject({ acao: 'conciliar', reserva: { estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentos: { 'mp-1': { estado: 'estornado' } } } });
        expect(r.reserva.historico.map(h => h.estado)).toEqual(['aprovado', 'estornado']);
    });

    it('novo pagamento após estorno não reconfirma nem substitui o principal', () => {
        const r = sequencia({}, { estado: 'estornado', atualizadoEm: t(2) }, { idExterno: 'mp-2', atualizadoEm: t(3) });
        expect(r).toMatchObject({ estado: 'confirmada', pagamentoPrincipal: 'mp-1' });
        expect(motivos(r)).toEqual(['mp-1:estorno_ou_contestacao', 'mp-2:pagamento_apos_estorno']);
    });

    it('segundo pagamento e o estorno dele não afetam o principal', () => {
        const r = sequencia({}, { idExterno: 'mp-2', atualizadoEm: t(2) }, { idExterno: 'mp-2', estado: 'estornado', atualizadoEm: t(3) });
        expect(r).toMatchObject({ estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentos: { 'mp-1': { estado: 'aprovado' }, 'mp-2': { estado: 'estornado' } } });
        expect(motivos(r)).toEqual(['mp-2:pagamento_duplicado', 'mp-2:estorno_ou_contestacao']);
    });

    it.each(['pendente', 'recusado'])('reversão para %s depois de aprovado só abre conciliação', estado => {
        const r = sequencia({}, { estado, atualizadoEm: t(2) });
        expect(r.estado).toBe('confirmada');
        expect(motivos(r)).toEqual(['mp-1:pagamento_revertido']);
        const volta = aplicar(r, { atualizadoEm: t(3) });
        expect(volta.reserva.estado).toBe('confirmada');
        expect(motivos(volta.reserva)).toContain('mp-1:pagamento_principal_alterado');
    });

    it('valor alterado no pagamento principal abre conciliação', () => {
        const r = sequencia({}, { valorCentavos: 100, atualizadoEm: t(2) });
        expect(r.estado).toBe('confirmada');
        expect(motivos(r)).toEqual(['mp-1:pagamento_principal_alterado']);
    });

    it('aviso fora de ordem é registrado sem mudar a situação financeira', () => {
        const atrasado = aplicar(sequencia({ atualizadoEm: t(5) }), { estado: 'pendente' });
        expect(atrasado).toMatchObject({ acao: 'desatualizada', reserva: { pagamentos: { 'mp-1': { estado: 'aprovado' } }, conciliacao: [] } });
        expect(atrasado.reserva.historico).toHaveLength(2);
        const aposEstorno = aplicar(sequencia({ estado: 'estornado', atualizadoEm: t(5) }), {});
        expect(aposEstorno).toMatchObject({ acao: 'desatualizada', reserva: { estado: 'aguardando_pagamento' } });
        const empate = aplicar(sequencia({}), { estado: 'pendente' });
        expect(empate.acao).toBe('desatualizada');
        expect(aplicar(sequencia({ estado: 'pendente' }), {}).acao).toBe('confirmar');
    });

    it('reaprovação depois de estorno não confirma sozinha', () => {
        const r = sequencia({ estado: 'estornado' }, { atualizadoEm: t(2) });
        expect(r).toMatchObject({ estado: 'aguardando_pagamento', pagamentoPrincipal: null });
        expect(motivos(r)).toEqual(['mp-1:estorno_ou_contestacao', 'mp-1:reaprovado_apos_estorno']);
    });

    it('não repete a mesma conciliação', () => {
        const r = sequencia({}, { estado: 'pendente', atualizadoEm: t(2) }, {  atualizadoEm: t(3) }, { estado: 'pendente', atualizadoEm: t(4) });
        expect(motivos(r)).toEqual(['mp-1:pagamento_revertido', 'mp-1:pagamento_principal_alterado']);
    });

    it('nenhuma combinação posterior tira a confirmação nem apaga histórico', () => {
        let r = sequencia({});
        let minuto = 2;
        for (const idExterno of ['mp-1', 'mp-2']) {
            for (const estado of ['estornado', 'recusado', 'aprovado', 'pendente', 'aprovado', 'estornado']) {
                for (const valorCentavos of [20000, 1]) {
                    const antes = r.historico;
                    r = aplicar(r, { idExterno, estado, valorCentavos, atualizadoEm: t(minuto++) }, limite).reserva;
                    expect(r.estado).toBe('confirmada');
                    expect(r.pagamentoPrincipal).toBe('mp-1');
                    expect(r.historico.slice(0, antes.length)).toEqual(antes);
                }
            }
        }
        expect(reservaTemporariaIntegra(r)).toBe(true);
    });

    it('não altera a reserva recebida', () => {
        const r = nova();
        const antes = JSON.stringify(r);
        aplicar(r);
        expect(JSON.stringify(r)).toBe(antes);
    });
});
