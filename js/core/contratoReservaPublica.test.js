import { describe, it, expect } from 'vitest';
import { CONFIGURACAO_PUBLICA_PADRAO as PADRAO } from './configuracaoPublica.js';
import { consultarDisponibilidadePublica, revalidarReservaPublica } from './disponibilidadePublica.js';
import {
    normalizarDadosCliente, preVerificarReserva, criarIntencaoPagamento, intencaoIntegra, processarPagamento,
    reprocessarPagamento, encerrarOcorrencia,
    AVISOS_ANTES_DO_PAGAMENTO, ORIENTACAO_ATENDIMENTO, ESTADOS_INTENCAO, METODOS_PAGAMENTO
} from './contratoReservaPublica.js';

// RO-13: sem reserva temporária. O pagamento é uma intenção independente; a reserva só nasce
// depois de pagamento verificado e de nova verificação de validade comercial e disponibilidade.

const HORARIOS = [...PADRAO.horarios];
const config = { ...PADRAO, ativo: true };
const agora = new Date('2026-12-09T15:00:00Z');
const depois = new Date('2026-12-09T15:10:00Z');
const entrada = (m = {}) => ({
    config, data: '2026-12-10', adultos: 4, criancas: 0, agora, reservas: [], horariosPadrao: HORARIOS,
    linhasExtras: {}, bloqueiosSemanais: {}, semeada: false, configCarregada: true, ...m
});
const pedido = (m = {}) => ({ id: 'int-00001', chaveIdempotencia: 'chave-de-teste-0001', horario: '20:00', entrada: entrada(), ...m });
const nova = (m) => criarIntencaoPagamento(pedido(m));
/** Linha ocupada por reserva confirmada, como a lê o motor de disponibilidade. */
const ocupada = (horario, posicao) => ({
    id: `r-${horario}-${posicao}`, data: '2026-12-10', horario, originalBase: horario, posicao, paxs: 2, chd: 0,
    nomes: 'Registro sintético', bloqueado: false, somenteHospedes: false, tipo: 'externo', canceladoEm: null
});
/** A nova verificação é refeita pelo servidor com as fontes do momento da confirmação. */
const revalidarCom = (m = {}, quando = depois) => () => revalidarReservaPublica(entrada({ agora: quando, ...m }), '20:00');
const livre = revalidarCom();

const t = minuto => `2026-12-09T15:${String(minuto).padStart(2, '0')}:00Z`;
const aviso = (m = {}) => ({
    verificadoNoServidor: true, referencia: 'int-00001', idExterno: 'mp-1', estado: 'aprovado',
    valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1), ...m
});
const aplicar = (intencao, m, revalidar = livre, quando = depois) => processarPagamento(intencao, aviso(m), quando, revalidar);
/** Aplica uma sequência de avisos e devolve a intenção final. */
const sequencia = (...avisos) => avisos.reduce((r, m) => aplicar(r, m).intencao, nova());
const motivos = r => r.ocorrencias.map(c => `${c.idExterno}:${c.motivo}`);
const contador = (revalidar = livre) => { const f = () => { f.chamadas++; return revalidar(); }; f.chamadas = 0; return f; };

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

describe('pré-verificação e avisos obrigatórios', () => {
    it('informa a disponibilidade do momento sem garanti-la nem expor linhas', () => {
        expect(preVerificarReserva(entrada(), '20:00')).toEqual({ situacao: 'ok', disponivel: true, garantida: false });
        const cheia = entrada({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        expect(preVerificarReserva(cheia, '20:00')).toEqual({ situacao: 'indisponivel', disponivel: false, garantida: false });
        expect(JSON.stringify(preVerificarReserva(entrada(), '20:00'))).not.toMatch(/posic/);
    });

    it.each([
        ['desativado', entrada({ config: PADRAO }), '20:00'], ['fora_da_configuracao', entrada(), '19:00'],
        ['atendimento_manual', entrada({ criancas: 1 }), '20:00'], ['fora_do_periodo', entrada({ data: '2027-01-09' }), '20:00'],
        ['indisponivel', entrada({ data: '2026-12-09', agora: new Date('2026-12-09T21:30:00Z') }), '20:00']
    ])('repassa a situação %s e nunca declara disponível', (situacao, e, h) => {
        expect(preVerificarReserva(e, h)).toEqual({ situacao, disponivel: false, garantida: false });
    });

    it('define os avisos que a página deve exibir antes do pagamento', () => {
        const texto = AVISOS_ANTES_DO_PAGAMENTO.join(' ').toLowerCase();
        expect(AVISOS_ANTES_DO_PAGAMENTO).toHaveLength(3);
        expect(texto).toMatch(/pagamento pendente não reserva/);
        expect(texto).toMatch(/só existe depois/);
        expect(texto).toMatch(/outro atendimento/);
        expect(ORIENTACAO_ATENDIMENTO.toLowerCase()).toMatch(/atendimento/);
        expect(`${texto} ${ORIENTACAO_ATENDIMENTO}`).not.toMatch(/minutos|expira|cronômetro|mesa separada|prazo|segura/i);
    });
});

describe('intenção de pagamento (não é reserva)', () => {
    it('cobra R$ 200 por reserva, não guarda linhas, prazo nem dados pessoais', () => {
        const r = nova();
        expect(r).toMatchObject({
            id: 'int-00001', data: '2026-12-10', horario: '20:00', adultos: 4, criancas: 0, valorCentavos: 20000, moeda: 'BRL',
            criadaEm: agora.toISOString(), estado: 'aberta', reserva: null, pagamentoPrincipal: null, pagamentoSemReserva: null,
            estorno: null, pagamentos: {}, historico: [], ocorrencias: []
        });
        expect(Object.keys(r).join()).not.toMatch(/nome|whatsapp|email|posic|expira|prazo|temporar|retid/i);
        expect(intencaoIntegra(r)).toBe(true);
        expect(ESTADOS_INTENCAO).toEqual(['aberta', 'confirmada', 'pago_sem_reserva', 'pago_a_processar']);
        expect(METODOS_PAGAMENTO).toEqual(['cartao_credito', 'pix']);
    });

    it('não ocupa disponibilidade: várias intenções abertas não mudam a consulta (teste 1)', () => {
        const antes = consultarDisponibilidadePublica(entrada({ adultos: 1 }));
        const intencoes = [1, 2, 3, 4].map(n => nova({ id: `int-0000${n}`, chaveIdempotencia: `chave-de-teste-000${n}` }));
        const pendentes = intencoes.map((i, n) => aplicar(i, { referencia: i.id, idExterno: `mp-${n}`, estado: 'pendente' }, undefined).intencao);
        expect(pendentes.every(i => i.estado === 'aberta' && i.reserva === null)).toBe(true);
        expect(consultarDisponibilidadePublica(entrada({ adultos: 1 }))).toEqual(antes);
        expect(antes.horarios.every(h => h.disponivel)).toBe(true);
    });

    it('recusa criar a intenção quando o pedido já não tem horário', () => {
        const cheia = entrada({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        expect(() => criarIntencaoPagamento(pedido({ entrada: cheia }))).toThrow(expect.objectContaining({ situacao: 'indisponivel' }));
    });

    it.each([
        ['identificacao_invalida', 'sem chave', { chaveIdempotencia: undefined }],
        ['identificacao_invalida', 'chave curta', { chaveIdempotencia: 'curta-0001' }],
        ['identificacao_invalida', 'identificador vazio', { id: ' ' }],
        ['identificacao_invalida', 'identificador com espaço', { id: 'int 00001' }],
        ['desativado', 'reservas desativadas', { entrada: entrada({ config: PADRAO }) }],
        ['indisponivel', 'configuração inválida', { entrada: entrada({ config: { ...config, sinalCentavos: 1.5 } }) }],
        ['indisponivel', 'configuração com o prazo revogado', { entrada: entrada({ config: { ...config, prazoPagamentoMinutos: 15 } }) }],
        ['atendimento_manual', 'cinco pessoas', { entrada: entrada({ criancas: 1 }) }],
        ['dados_invalidos', 'sem adulto', { entrada: entrada({ adultos: 0 }) }],
        ['fora_do_periodo', '31 dias', { entrada: entrada({ data: '2027-01-09' }) }],
        ['indisponivel', 'menos de 120 minutos', { entrada: entrada({ data: '2026-12-09', agora: new Date('2026-12-09T21:30:00Z') }) }],
        ['fora_da_configuracao', 'horário fora', { horario: '19:00' }],
        ['indisponivel', 'sem linhas seguidas', { entrada: entrada({ linhasExtras: { '20:00': -2 } }) }],
        ['indisponivel', 'sem entrada', { entrada: undefined }]
    ])('recusa com %s: %s', (situacao, _, m) => {
        expect(() => criarIntencaoPagamento(pedido(m))).toThrow(expect.objectContaining({ situacao }));
    });

    it('recusa chamada sem argumentos', () => {
        expect(() => criarIntencaoPagamento()).toThrow('Intenção de pagamento inválida');
    });

    it.each([
        ['linhas gravadas antes do pagamento', { posicoes: [0, 1] }], ['prazo', { expiraEm: t(15) }],
        ['reserva sem pagamento', { reserva: { posicoes: [0, 1], confirmadaEm: t(1) } }],
        ['valor zero', { valorCentavos: 0 }], ['valor fracionado', { valorCentavos: 200.5 }], ['moeda', { moeda: 'USD' }],
        ['estado desconhecido', { estado: 'paga' }], ['estado revogado', { estado: 'aguardando_pagamento' }], ['data inválida', { data: 'x' }],
        ['sem histórico', { historico: undefined }], ['confirmada sem pagamento', { estado: 'confirmada' }],
        ['principal inexistente', { estado: 'confirmada', pagamentoPrincipal: 'mp-9', reserva: { posicoes: [0, 1], confirmadaEm: t(1) } }],
        ['confirmada com posições erradas', { estado: 'confirmada', pagamentoPrincipal: 'mp-1', reserva: { posicoes: [0], confirmadaEm: t(1) },
            pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1) } } }],
        ['pago sem reserva sem pagamento', { estado: 'pago_sem_reserva' }],
        ['pago sem reserva sem estorno', { estado: 'pago_sem_reserva', pagamentoSemReserva: 'mp-1',
            pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1) } } }],
        ['pagamento principal sem reserva confirmada', { pagamentoPrincipal: 'mp-1',
            pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1) } } }],
        ['sem chave', { chaveIdempotencia: '' }], ['método desconhecido', { metodo: 'boleto' }],
        ['pagamento em estado desconhecido', { pagamentos: { 'mp-1': { estado: 'pago', valorCentavos: 20000, atualizadoEm: t(1) } } }],
        ['pagamento sem valor', { pagamentos: { 'mp-1': { estado: 'aprovado', atualizadoEm: t(1) } } }],
        ['pagamento sem data', { pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 1 } } }],
        ['histórico corrompido', { historico: [null] }], ['ocorrências corrompidas', { ocorrencias: [null] }]
    ])('não age sobre intenção com %s', (_, m) => {
        const adulterada = { ...nova(), ...m };
        expect(intencaoIntegra(adulterada)).toBe(false);
        expect(aplicar(adulterada)).toEqual({ acao: 'rejeitada', intencao: adulterada });
    });
});

describe('pagamento verificado e confirmação da reserva', () => {
    it('aprovado com disponibilidade cria uma única reserva e guarda o histórico (teste 3)', () => {
        const r = aplicar(nova());
        expect(r.acao).toBe('confirmar');
        expect(r.intencao).toMatchObject({
            estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentoSemReserva: null,
            reserva: { posicoes: [0, 1], confirmadaEm: depois.toISOString() },
            pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000 } }, ocorrencias: []
        });
        expect(r.intencao.historico).toEqual([{ idExterno: 'mp-1', estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1), recebidoEm: depois.toISOString() }]);
        expect(intencaoIntegra(r.intencao)).toBe(true);
    });

    it('só revalida quando há um pagamento aprovado novo', () => {
        const rv = contador();
        const pendente = processarPagamento(nova(), aviso({ estado: 'pendente' }), depois, rv).intencao;
        const recusado = processarPagamento(pendente, aviso({ estado: 'recusado', atualizadoEm: t(2) }), depois, rv).intencao;
        expect(rv.chamadas).toBe(0);
        const confirmada = processarPagamento(recusado, aviso({ atualizadoEm: t(3) }), depois, rv).intencao;
        expect(rv.chamadas).toBe(1);
        processarPagamento(confirmada, aviso({ atualizadoEm: t(3) }), depois, rv); // duplicada
        processarPagamento(confirmada, aviso({ atualizadoEm: t(4) }), depois, rv); // mesmo conteúdo
        expect(rv.chamadas).toBe(1);
    });

    it('a correção posterior do mesmo pagamento recusado é aceita e confirma uma única reserva', () => {
        const recusado = sequencia({ estado: 'recusado' });
        expect(recusado).toMatchObject({ estado: 'aberta', reserva: null });
        const corrigido = aplicar(recusado, { atualizadoEm: t(2) });
        expect(corrigido.acao).toBe('confirmar');
        expect(corrigido.intencao).toMatchObject({ estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentos: { 'mp-1': { estado: 'aprovado' } } });
        expect(corrigido.intencao.historico.map(h => h.estado)).toEqual(['recusado', 'aprovado']);
        expect(aplicar(corrigido.intencao, { atualizadoEm: t(2) }).acao).toBe('duplicada');
    });

    it('pendente e recusado não criam reserva nem estendem nada (testes 1 e 2)', () => {
        const rv = contador();
        const pendente = processarPagamento(nova(), aviso({ estado: 'pendente' }), depois, rv);
        expect(pendente).toMatchObject({ acao: 'aguardar', intencao: { estado: 'aberta', reserva: null } });
        const recusado = processarPagamento(pendente.intencao, aviso({ estado: 'recusado', atualizadoEm: t(2) }), depois, rv);
        expect(recusado).toMatchObject({ acao: 'aguardar', intencao: { estado: 'aberta', reserva: null, pagamentoPrincipal: null, ocorrencias: [] } });
        expect(recusado.intencao.pagamentos['mp-1'].estado).toBe('recusado');
        expect(aplicar(recusado.intencao, { idExterno: 'mp-2', atualizadoEm: t(3) }).acao).toBe('confirmar');
    });

    it('aprovado sem disponibilidade não cria reserva: abre ocorrência financeira e estorno manual (teste 4)', () => {
        const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        const r = aplicar(nova(), {}, cheia);
        expect(r.acao).toBe('sem_disponibilidade');
        expect(r.intencao).toMatchObject({
            estado: 'pago_sem_reserva', reserva: null, pagamentoPrincipal: null, pagamentoSemReserva: 'mp-1',
            pagamentos: { 'mp-1': { estado: 'aprovado' } },
            estorno: { idExterno: 'mp-1', estado: 'manual_pendente', valorCentavos: 20000, integral: true }
        });
        expect(motivos(r.intencao)).toEqual(['mp-1:sem_disponibilidade']);
        expect(r.intencao.ocorrencias[0]).toMatchObject({ abertaEm: depois.toISOString(), encerradaEm: null });
        expect(r.intencao.historico).toHaveLength(1);
        expect(intencaoIntegra(r.intencao)).toBe(true);
    });

    it('distingue antecedência vencida e perda de validade comercial na confirmação', () => {
        // Pedido feito às 17h em São Paulo para 20h do mesmo dia; ao confirmar já passam das 18h (menos de 120 min).
        const quase = aplicar(nova({ entrada: entrada({ data: '2026-12-09', agora: new Date('2026-12-09T20:00:00Z') }) }), {},
            revalidarCom({ data: '2026-12-09' }, new Date('2026-12-09T21:30:00Z')));
        expect(quase.acao).toBe('sem_disponibilidade');
        expect(motivos(quase.intencao)).toEqual(['mp-1:antecedencia_insuficiente']);
        const desligada = aplicar(nova(), {}, revalidarCom({ config: PADRAO }));
        expect(desligada.acao).toBe('sem_disponibilidade');
        expect(motivos(desligada.intencao)).toEqual(['mp-1:validade_comercial']);
        expect(desligada.intencao.estado).toBe('pago_sem_reserva');
    });

    it('dois pagamentos disputando a última disponibilidade: só o primeiro a revalidar confirma (teste 5)', () => {
        const [a, b] = [1, 2].map(n => nova({ id: `int-0000${n}`, chaveIdempotencia: `chave-de-teste-000${n}`, entrada: entrada({ adultos: 1 }) }));
        const base = [0, 1].map(p => ocupada('20:00', p)); // resta uma linha
        const doA = processarPagamento(a, aviso({ referencia: a.id, idExterno: 'mp-a' }), depois,
            () => revalidarReservaPublica(entrada({ adultos: 1, reservas: base }), '20:00'));
        expect(doA).toMatchObject({ acao: 'confirmar', intencao: { reserva: { posicoes: [2] } } });
        const aposA = [...base, ocupada('20:00', 2)];
        const doB = processarPagamento(b, aviso({ referencia: b.id, idExterno: 'mp-b' }), depois,
            () => revalidarReservaPublica(entrada({ adultos: 1, reservas: aposA }), '20:00'));
        expect(doB.acao).toBe('sem_disponibilidade');
        expect(doB.intencao).toMatchObject({ reserva: null, estado: 'pago_sem_reserva' });
        expect(motivos(doB.intencao)).toEqual(['mp-b:sem_disponibilidade']);
    });

    it('disponibilidade que muda entre a pré-verificação e a confirmação vale pela confirmação (teste 6)', () => {
        expect(preVerificarReserva(entrada(), '20:00').disponivel).toBe(true);
        const intencao = nova();
        const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        expect(aplicar(intencao, {}, cheia).acao).toBe('sem_disponibilidade');
        // O contrário: estava lotado na consulta, abriu vaga, e o pagamento confirma.
        expect(aplicar(intencao, {}, livre).acao).toBe('confirmar');
    });

    it('bloqueios, linhas extras e grupos continuam valendo na confirmação (teste 15)', () => {
        const bloqueio = p => ({ ...ocupada('20:00', p), paxs: 0, nomes: '', bloqueado: true });
        const bloqueado = revalidarCom({ reservas: [bloqueio(0), bloqueio(1), bloqueio(2)] });
        expect(aplicar(nova(), {}, bloqueado).acao).toBe('sem_disponibilidade');
        const grupo = revalidarCom({ reservas: [ocupada('20:00', 0), ocupada('20:00', 2)] }); // 4 adultos precisam de 2 linhas seguidas
        expect(aplicar(nova(), {}, grupo).acao).toBe('sem_disponibilidade');
        const extra = nova({ entrada: entrada({ data: '2026-12-10' }) });
        const semLiberar = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)), linhasExtras: { '20:00': 1 } });
        expect(aplicar(extra, {}, semLiberar).acao).toBe('sem_disponibilidade');
        const uma = nova({ entrada: entrada({ adultos: 1 }) });
        const umaComExtra = processarPagamento(uma, aviso(), depois, () => revalidarReservaPublica(entrada({
            adultos: 1, reservas: [0, 1, 2].map(p => ocupada('20:00', p)), linhasExtras: { '20:00': 1 },
            config: { ...config, linhasExtrasLiberadas: { '2026-12-10': { '20:00': 1 } } }
        }), '20:00'));
        expect(umaComExtra).toMatchObject({ acao: 'confirmar', intencao: { reserva: { posicoes: [3] } } });
    });

    it.each([
        ['sem verificação', { verificadoNoServidor: false }], ['verificação como texto', { verificadoNoServidor: 'true' }],
        ['de outra intenção', { referencia: 'int-99999' }], ['sem pagamento', { idExterno: '' }], ['estado do provedor sem tradução', { estado: 'approved' }],
        ['valor como texto', { valorCentavos: '20000' }], ['valor negativo', { valorCentavos: -1 }], ['moeda inválida', { moeda: 'reais' }],
        ['sem data de atualização', { atualizadoEm: undefined }]
    ])('rejeita aviso %s sem registrar, permitindo reenvio (teste 9)', (_, m) => {
        const r = nova();
        const resultado = aplicar(r, m);
        expect(resultado).toEqual({ acao: 'rejeitada', intencao: r });
        expect(aplicar(resultado.intencao).acao).toBe('confirmar');
    });

    it('rejeita aviso ausente e relógio inválido', () => {
        expect(processarPagamento(nova(), undefined, depois, livre).acao).toBe('rejeitada');
        expect(aplicar(nova(), {}, livre, new Date('x')).acao).toBe('rejeitada');
    });

    it('valor ou moeda incompatível não confirma e a correção do provedor confirma (teste 9)', () => {
        const rv = contador();
        const divergente = aplicar(nova(), { valorCentavos: 100 }, rv);
        expect(divergente.intencao).toMatchObject({ estado: 'aberta', pagamentoPrincipal: null, reserva: null });
        expect(motivos(divergente.intencao)).toEqual(['mp-1:valor_divergente']);
        expect(rv.chamadas).toBe(0);
        const corrigida = aplicar(divergente.intencao, { atualizadoEm: t(2) });
        expect(corrigida.acao).toBe('confirmar');
        expect(corrigida.intencao.historico.map(h => h.valorCentavos)).toEqual([100, 20000]);
        expect(motivos(corrigida.intencao)).toEqual(['mp-1:valor_divergente']);
        expect(motivos(sequencia({ moeda: 'USD' }))).toEqual(['mp-1:valor_divergente']);
        expect(motivos(sequencia({ valorCentavos: 100 }, { valorCentavos: 150, atualizadoEm: t(2) }))).toEqual(['mp-1:valor_divergente']);
    });

    it('notificação repetida não cria outra reserva nem outra ocorrência (testes 7 e 8)', () => {
        const confirmada = sequencia({});
        expect(aplicar(confirmada)).toEqual({ acao: 'duplicada', intencao: confirmada });
        expect(aplicar(confirmada, { atualizadoEm: '2026-12-09T12:01:00-03:00' }).acao).toBe('duplicada');
        const registrado = aplicar(confirmada, { atualizadoEm: t(2) });
        expect(registrado.acao).toBe('registrar');
        expect(registrado.intencao).toMatchObject({ estado: 'confirmada', ocorrencias: [], reserva: confirmada.reserva });
        const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        const semVaga = aplicar(nova(), {}, cheia).intencao;
        expect(aplicar(semVaga, {}, cheia)).toMatchObject({ acao: 'duplicada' });
        const repetida = aplicar(semVaga, { atualizadoEm: t(2) }, livre); // mesmo pagamento, depois que a vaga reapareceu
        expect(repetida.acao).toBe('registrar');
        expect(repetida.intencao).toMatchObject({ estado: 'pago_sem_reserva', reserva: null });
        expect(motivos(repetida.intencao)).toEqual(['mp-1:sem_disponibilidade']);
    });

    it('segundo pagamento aprovado da mesma intenção nunca gera segunda reserva', () => {
        const confirmada = sequencia({});
        const dup = aplicar(confirmada, { idExterno: 'mp-2', atualizadoEm: t(2) });
        expect(dup.intencao).toMatchObject({ estado: 'confirmada', pagamentoPrincipal: 'mp-1', reserva: confirmada.reserva });
        expect(motivos(dup.intencao)).toEqual(['mp-2:pagamento_duplicado']);
        const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        const semVaga = aplicar(nova(), {}, cheia).intencao;
        const outro = aplicar(semVaga, { idExterno: 'mp-2', atualizadoEm: t(2) }, livre);
        expect(outro).toMatchObject({ acao: 'conciliar', intencao: { estado: 'pago_sem_reserva', reserva: null } });
        expect(motivos(outro.intencao)).toEqual(['mp-1:sem_disponibilidade', 'mp-2:pagamento_duplicado']);
    });

    it('estorno integral registrado fecha a ocorrência sem apagar histórico', () => {
        const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        const semVaga = aplicar(nova(), {}, cheia).intencao;
        const estornada = aplicar(semVaga, { estado: 'estornado', atualizadoEm: t(2) }, livre, new Date('2026-12-09T16:00:00Z'));
        expect(estornada.acao).toBe('registrar');
        expect(estornada.intencao).toMatchObject({
            estado: 'pago_sem_reserva', reserva: null, estorno: { estado: 'registrado', concluidoEm: '2026-12-09T16:00:00.000Z' },
            pagamentos: { 'mp-1': { estado: 'estornado' } }
        });
        expect(estornada.intencao.ocorrencias[0]).toMatchObject({ motivo: 'sem_disponibilidade', encerradaEm: '2026-12-09T16:00:00.000Z' });
        expect(estornada.intencao.historico.map(h => h.estado)).toEqual(['aprovado', 'estornado']);
        expect(intencaoIntegra(estornada.intencao)).toBe(true);
        const reaprovada = aplicar(estornada.intencao, { atualizadoEm: t(3) });
        expect(reaprovada.acao).toBe('conciliar');
        expect(reaprovada.intencao.reserva).toBeNull();
        expect(motivos(reaprovada.intencao)).toContain('mp-1:reaprovado_apos_estorno');
    });

    it('estorno parcial do pagamento sem reserva continua em ocorrência', () => {
        const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
        const semVaga = aplicar(nova(), {}, cheia).intencao;
        const parcial = aplicar(semVaga, { estado: 'estornado', valorCentavos: 5000, atualizadoEm: t(2) });
        expect(parcial.intencao.estorno.estado).toBe('manual_pendente');
        expect(motivos(parcial.intencao)).toEqual(['mp-1:sem_disponibilidade', 'mp-1:estorno_ou_contestacao']);
    });

    it('eventos fora de ordem são registrados sem mudar a situação financeira (teste 10)', () => {
        const atrasado = aplicar(sequencia({ atualizadoEm: t(5) }), { estado: 'pendente' });
        expect(atrasado).toMatchObject({ acao: 'desatualizada', intencao: { pagamentos: { 'mp-1': { estado: 'aprovado' } }, ocorrencias: [], estado: 'confirmada' } });
        expect(atrasado.intencao.historico).toHaveLength(2);
        const aposEstorno = aplicar(sequencia({ estado: 'estornado', atualizadoEm: t(5) }), {});
        expect(aposEstorno).toMatchObject({ acao: 'desatualizada', intencao: { estado: 'aberta', reserva: null } });
        const empate = aplicar(sequencia({}), { estado: 'pendente' });
        expect(empate.acao).toBe('desatualizada');
        expect(aplicar(sequencia({ estado: 'pendente' }), {}).acao).toBe('confirmar');
        // O aprovado chega antes do pendente que o precedia: confirma uma vez e ignora o antigo.
        const ordem = sequencia({ atualizadoEm: t(3) }, { estado: 'pendente', atualizadoEm: t(1) });
        expect(ordem).toMatchObject({ estado: 'confirmada', ocorrencias: [] });
    });
});

describe('depois da confirmação', () => {
    it('aprovado seguido de estorno mantém a reserva e o histórico', () => {
        const r = aplicar(sequencia({}), { estado: 'estornado', atualizadoEm: t(2) });
        expect(r).toMatchObject({ acao: 'conciliar', intencao: { estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentos: { 'mp-1': { estado: 'estornado' } } } });
        expect(r.intencao.historico.map(h => h.estado)).toEqual(['aprovado', 'estornado']);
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

    it.each(['pendente', 'recusado'])('reversão para %s depois de aprovado só abre ocorrência', estado => {
        const r = sequencia({}, { estado, atualizadoEm: t(2) });
        expect(r.estado).toBe('confirmada');
        expect(motivos(r)).toEqual(['mp-1:pagamento_revertido']);
        const volta = aplicar(r, { atualizadoEm: t(3) });
        expect(volta.intencao.estado).toBe('confirmada');
        expect(motivos(volta.intencao)).toContain('mp-1:pagamento_principal_alterado');
    });

    it('valor alterado no pagamento principal abre ocorrência', () => {
        const r = sequencia({}, { valorCentavos: 100, atualizadoEm: t(2) });
        expect(r.estado).toBe('confirmada');
        expect(motivos(r)).toEqual(['mp-1:pagamento_principal_alterado']);
    });

    it('reaprovação depois de estorno não confirma sozinha', () => {
        const r = sequencia({ estado: 'estornado' }, { atualizadoEm: t(2) });
        expect(r).toMatchObject({ estado: 'aberta', pagamentoPrincipal: null, reserva: null });
        expect(motivos(r)).toEqual(['mp-1:estorno_ou_contestacao', 'mp-1:reaprovado_apos_estorno']);
    });

    it('não repete a mesma ocorrência', () => {
        const r = sequencia({}, { estado: 'pendente', atualizadoEm: t(2) }, { atualizadoEm: t(3) }, { estado: 'pendente', atualizadoEm: t(4) });
        expect(motivos(r)).toEqual(['mp-1:pagamento_revertido', 'mp-1:pagamento_principal_alterado']);
    });

    it('nenhuma combinação posterior tira a confirmação nem apaga histórico', () => {
        let r = sequencia({});
        let minuto = 2;
        for (const idExterno of ['mp-1', 'mp-2']) {
            for (const estado of ['estornado', 'recusado', 'aprovado', 'pendente', 'aprovado', 'estornado']) {
                for (const valorCentavos of [20000, 1]) {
                    const antes = r.historico;
                    r = aplicar(r, { idExterno, estado, valorCentavos, atualizadoEm: t(minuto++) }).intencao;
                    expect(r.estado).toBe('confirmada');
                    expect(r.pagamentoPrincipal).toBe('mp-1');
                    expect(r.reserva.posicoes).toEqual([0, 1]);
                    expect(r.historico.slice(0, antes.length)).toEqual(antes);
                }
            }
        }
        expect(intencaoIntegra(r)).toBe(true);
    });

    it('não altera a intenção recebida', () => {
        const r = nova();
        const antes = JSON.stringify(r);
        aplicar(r);
        aplicar(r, {}, revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) }));
        expect(JSON.stringify(r)).toBe(antes);
    });
});

// C04: o pagamento aprovado e verificado nunca se perde por falha técnica da revalidação (A03).
describe('C04: falha técnica na revalidação preserva o pagamento aprovado', () => {
    const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
    const FALHAS = {
        'sem função de revalidação': undefined,
        'revalidação que lança erro': () => { throw new Error('banco fora'); },
        'posições repetidas': () => ({ situacao: 'ok', posicoes: [7, 7] }),
        'posições em número errado': () => ({ situacao: 'ok', posicoes: [0] }),
        'resposta sem situação': () => ({}),
        'situação desconhecida': () => ({ situacao: 'talvez', posicoes: null }),
        'indisponível sem motivo': () => ({ situacao: 'indisponivel', posicoes: null }),
        'falha técnica declarada': () => ({ situacao: 'falha_tecnica', posicoes: null, motivo: 'tecnica', causa: 'fontes' }),
        'fontes incompletas de verdade': revalidarCom({ reservas: undefined }),
        'configuração inválida de verdade': revalidarCom({ config: { ...config, campoDesconhecido: 1 } }),
        'relógio inválido de verdade': revalidarCom({ agora: new Date('x') })
    };

    it.each(Object.entries(FALHAS))('%s: o pagamento fica registrado como aprovado, sem reserva, sem estorno e sem perder o histórico', (_, falha) => {
        const r = processarPagamento(nova(), aviso(), depois, falha);
        expect(r.acao).toBe('processamento_pendente');
        expect(r.intencao).toMatchObject({
            estado: 'pago_a_processar', pagamentoPendente: 'mp-1', reserva: null, pagamentoPrincipal: null,
            pagamentoSemReserva: null, estorno: null, pagamentos: { 'mp-1': { estado: 'aprovado', valorCentavos: 20000 } }
        });
        expect(r.intencao.historico).toEqual([{ idExterno: 'mp-1', estado: 'aprovado', valorCentavos: 20000, moeda: 'BRL', atualizadoEm: t(1), recebidoEm: depois.toISOString() }]);
        expect(motivos(r.intencao)).toEqual(['mp-1:revalidacao_pendente']);
        expect(r.intencao.ocorrencias[0]).toMatchObject({ abertaEm: depois.toISOString(), encerradaEm: null });
        expect(intencaoIntegra(r.intencao)).toBe(true);
    });

    it('uma falha técnica nunca vira indisponibilidade: sem ocorrência de falta de vaga nem estorno', () => {
        for (const falha of Object.values(FALHAS)) {
            const r = processarPagamento(nova(), aviso(), depois, falha).intencao;
            expect(r.estado).not.toBe('pago_sem_reserva');
            expect(motivos(r)).not.toContain('mp-1:sem_disponibilidade');
            expect(motivos(r)).not.toContain('mp-1:validade_comercial');
            expect(r.estorno).toBeNull();
        }
    });

    it('o mesmo aviso reenviado, com as fontes ainda fora, mantém a pendência sem duplicar ocorrência', () => {
        const pendente = processarPagamento(nova(), aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        const de_novo = processarPagamento(pendente, aviso(), depois, FALHAS['revalidação que lança erro']);
        expect(de_novo.acao).toBe('processamento_pendente');
        expect(motivos(de_novo.intencao)).toEqual(['mp-1:revalidacao_pendente']);
        expect(de_novo.intencao.historico).toHaveLength(1);
    });

    it('a deduplicação não impede a recuperação: o mesmo aviso reenviado com as fontes de volta confirma uma única reserva', () => {
        const pendente = processarPagamento(nova(), aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        const r = processarPagamento(pendente, aviso(), depois, livre);
        expect(r.acao).toBe('confirmar');
        expect(r.intencao).toMatchObject({
            estado: 'confirmada', pagamentoPrincipal: 'mp-1', pagamentoPendente: null, reserva: { posicoes: [0, 1] }
        });
        expect(r.intencao.ocorrencias[0]).toMatchObject({ motivo: 'revalidacao_pendente', encerradaEm: depois.toISOString() }); // histórico preservado
        expect(r.intencao.historico).toHaveLength(1);
        expect(intencaoIntegra(r.intencao)).toBe(true);
        expect(processarPagamento(r.intencao, aviso(), depois, livre).acao).toBe('duplicada'); // uma só reserva
    });

    it('o reprocessamento controlado confirma quando a disponibilidade se comprova', () => {
        const pendente = processarPagamento(nova(), aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        const antes = JSON.stringify(pendente);
        expect(reprocessarPagamento(pendente, depois, FALHAS['revalidação que lança erro']).acao).toBe('processamento_pendente');
        const r = reprocessarPagamento(pendente, depois, livre);
        expect(r).toMatchObject({ acao: 'confirmar', intencao: { estado: 'confirmada', reserva: { posicoes: [0, 1] } } });
        expect(JSON.stringify(pendente)).toBe(antes); // não altera a entrada
        expect(reprocessarPagamento(r.intencao, depois, livre).acao).toBe('rejeitada'); // nada mais a processar
    });

    it('se a recuperação comprova indisponibilidade comercial: ocorrência, estorno manual e nenhuma reserva', () => {
        const pendente = processarPagamento(nova(), aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        const r = reprocessarPagamento(pendente, depois, cheia);
        expect(r.acao).toBe('sem_disponibilidade');
        expect(r.intencao).toMatchObject({
            estado: 'pago_sem_reserva', reserva: null, pagamentoSemReserva: 'mp-1', pagamentoPendente: null,
            estorno: { idExterno: 'mp-1', estado: 'manual_pendente', valorCentavos: 20000, integral: true }
        });
        expect(r.intencao.ocorrencias.map(c => [c.motivo, c.encerradaEm !== null])).toEqual([['revalidacao_pendente', true], ['sem_disponibilidade', false]]);
        expect(intencaoIntegra(r.intencao)).toBe(true);
    });

    it('antecedência vencida na recuperação é ocorrência comercial, não falha técnica', () => {
        const hoje = nova({ entrada: entrada({ data: '2026-12-09', agora: new Date('2026-12-09T20:00:00Z') }) });
        const pendente = processarPagamento(hoje, aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        const r = reprocessarPagamento(pendente, depois, revalidarCom({ data: '2026-12-09' }, new Date('2026-12-09T21:30:00Z')));
        expect(r.acao).toBe('sem_disponibilidade');
        expect(motivos(r.intencao)).toContain('mp-1:antecedencia_insuficiente');
    });

    it('enquanto há pendência, outro pagamento aprovado não confirma nem cria outra reserva', () => {
        const pendente = processarPagamento(nova(), aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        const r = processarPagamento(pendente, aviso({ idExterno: 'mp-2', atualizadoEm: t(2) }), depois, livre);
        expect(r.acao).toBe('conciliar');
        expect(r.intencao).toMatchObject({ estado: 'pago_a_processar', pagamentoPendente: 'mp-1', reserva: null });
        expect(motivos(r.intencao)).toContain('mp-2:pagamento_duplicado');
        expect(r.intencao.pagamentos['mp-2'].estado).toBe('aprovado');
    });

    it('estorno ou reversão do pagamento pendente não o confirma depois', () => {
        const pendente = processarPagamento(nova(), aviso(), depois, FALHAS['revalidação que lança erro']).intencao;
        for (const estado of ['estornado', 'recusado']) {
            const r = processarPagamento(pendente, aviso({ estado, atualizadoEm: t(2) }), depois, livre);
            expect(r.acao).toBe('conciliar');
            expect(r.intencao.estado).toBe('pago_a_processar');
            expect(reprocessarPagamento(r.intencao, depois, livre)).toEqual({ acao: 'rejeitada', intencao: r.intencao });
        }
    });

    it('só pagamento aprovado e verificado entra em processamento pendente', () => {
        for (const estado of ['pendente', 'recusado', 'estornado']) {
            const r = processarPagamento(nova(), aviso({ estado }), depois, FALHAS['revalidação que lança erro']);
            expect(r.intencao.estado).toBe('aberta');
        }
        const naoVerificado = processarPagamento(nova(), aviso({ verificadoNoServidor: false }), depois, FALHAS['revalidação que lança erro']);
        expect(naoVerificado.acao).toBe('rejeitada');
        expect(reprocessarPagamento(nova(), depois, livre).acao).toBe('rejeitada');
        expect(reprocessarPagamento(nova(), new Date('x'), livre).acao).toBe('rejeitada');
    });

    it('a integridade exige a coerência do estado de processamento pendente', () => {
        const ok = processarPagamento(nova(), aviso(), depois, undefined).intencao;
        expect(intencaoIntegra(ok)).toBe(true);
        expect(intencaoIntegra({ ...ok, pagamentoPendente: null })).toBe(false);
        expect(intencaoIntegra({ ...ok, pagamentoPendente: 'outro-pg' })).toBe(false);
        expect(intencaoIntegra({ ...ok, reserva: { posicoes: [0, 1], confirmadaEm: depois.toISOString() } })).toBe(false);
        expect(intencaoIntegra({ ...ok, estorno: { idExterno: 'mp-1', estado: 'manual_pendente', valorCentavos: 20000, integral: true } })).toBe(false);
        expect(intencaoIntegra({ ...nova(), pagamentoPendente: 'mp-1' })).toBe(false);
        expect(ESTADOS_INTENCAO).toContain('pago_a_processar');
    });
    describe('pagamento a processar que depois muda de valor ou moeda', () => {
        const falha = () => { throw new Error('banco fora'); };
        const pendente = () => processarPagamento(nova(), aviso(), depois, falha).intencao;
        const MUDANCAS = {
            'valor diferente': { valorCentavos: 15000, atualizadoEm: t(5) },
            'moeda diferente': { moeda: 'USD', atualizadoEm: t(5) }
        };

        it.each(Object.entries(MUDANCAS))('%s: o reprocessamento não decide a reserva e a divergência vai para conciliação', (_, mudanca) => {
            const alterado = aplicar(pendente(), mudanca, falha).intencao;
            expect(alterado.estado).toBe('pago_a_processar');
            expect(motivos(alterado)).toContain('mp-1:valor_divergente');
            const chamadas = contador();
            const r = reprocessarPagamento(alterado, depois, chamadas);
            expect(r.acao).toBe('rejeitada');
            expect(chamadas.chamadas).toBe(0);              // nem consulta disponibilidade
            expect(r.intencao).toEqual(alterado);            // registro financeiro intacto
            expect(r.intencao.reserva).toBeNull();
            expect(r.intencao.pagamentoPrincipal).toBeNull();
        });

        it.each(Object.entries(MUDANCAS))('%s: reenviar o aviso antigo não confirma a reserva com o pagamento alterado', (_, mudanca) => {
            const alterado = aplicar(pendente(), mudanca, falha).intencao;
            const antes = JSON.stringify(alterado);
            const r = processarPagamento(alterado, aviso(), depois, livre); // aviso antigo, valor e moeda corretos
            expect(['duplicada', 'desatualizada', 'conciliar']).toContain(r.acao);
            expect(r.intencao.estado).toBe('pago_a_processar');
            expect(r.intencao.reserva).toBeNull();
            expect(r.intencao.pagamentoPrincipal).toBeNull();
            expect(intencaoIntegra(r.intencao)).toBe(true);
            expect(r.intencao.historico.length).toBeGreaterThanOrEqual(JSON.parse(antes).historico.length); // histórico só cresce
        });

        it('o aviso corrigido (valor e moeda corretos, mais novo) retoma e confirma uma única reserva', () => {
            const alterado = aplicar(pendente(), MUDANCAS['valor diferente'], falha).intencao;
            const r = aplicar(alterado, { atualizadoEm: t(8) }, livre);
            expect(r.acao).toBe('confirmar');
            expect(r.intencao.estado).toBe('confirmada');
            expect(r.intencao.pagamentoPrincipal).toBe('mp-1');
        });

        it('pagamento que deixou de estar aprovado também não é reprocessado (reversão)', () => {
            const revertido = aplicar(pendente(), { estado: 'recusado', atualizadoEm: t(5) }, falha).intencao;
            expect(reprocessarPagamento(revertido, depois, livre).acao).toBe('rejeitada');
            expect(processarPagamento(revertido, aviso(), depois, livre).intencao.reserva).toBeNull();
        });

        it('pagamento pendente inexistente em pagamentos não é reprocessado', () => {
            const r = { ...pendente(), pagamentoPendente: 'mp-x' };
            expect(reprocessarPagamento(r, depois, livre).acao).toBe('rejeitada');
        });
    });
});

// C05: ocorrências recorrentes e encerramento.
describe('C05: ocorrências financeiras recorrentes', () => {
    const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
    const abertas = r => r.ocorrencias.filter(c => c.encerradaEm === null).map(c => `${c.idExterno}:${c.motivo}`);

    it('uma ocorrência encerrada não impede uma nova, legítima, do mesmo pagamento e motivo; o histórico fica', () => {
        const confirmada = sequencia({});
        const duplicado = aplicar(confirmada, { idExterno: 'mp-2', atualizadoEm: t(2) }).intencao;
        const fechada = encerrarOcorrencia(duplicado, 'mp-2', 'pagamento_duplicado', new Date('2026-12-09T16:00:00Z'));
        expect(fechada.ocorrencias[0]).toMatchObject({ motivo: 'pagamento_duplicado', encerradaEm: '2026-12-09T16:00:00.000Z' });
        expect(abertas(fechada)).toEqual([]);
        // O pagamento mp-2 é estornado e depois aprovado de novo: evento novo, nova ocorrência.
        const estornado = aplicar(fechada, { idExterno: 'mp-2', estado: 'estornado', atualizadoEm: t(3) }).intencao;
        const outraVez = aplicar(estornado, { idExterno: 'mp-2', atualizadoEm: t(4) }).intencao;
        expect(outraVez.ocorrencias.map(c => c.motivo)).toEqual(['pagamento_duplicado', 'estorno_ou_contestacao', 'reaprovado_apos_estorno']);
        // Mesmo motivo de novo, depois de encerrado: pagamento que nunca foi visto (mp-3) duas vezes.
        const mp3 = aplicar(confirmada, { idExterno: 'mp-3', atualizadoEm: t(2) }).intencao;
        const mp3Fechada = encerrarOcorrencia(mp3, 'mp-3', 'pagamento_duplicado', depois);
        const semPagamento = { ...mp3Fechada, pagamentos: Object.fromEntries(Object.entries(mp3Fechada.pagamentos).filter(([id]) => id !== 'mp-3')) };
        const recorrente = aplicar(semPagamento, { idExterno: 'mp-3', atualizadoEm: t(5) }).intencao;
        expect(recorrente.ocorrencias.map(c => [c.motivo, c.encerradaEm !== null])).toEqual([['pagamento_duplicado', true], ['pagamento_duplicado', false]]);
    });

    it('notificação duplicada ou mesmo conteúdo não multiplica ocorrências abertas', () => {
        const confirmada = sequencia({});
        const duplicado = aplicar(confirmada, { idExterno: 'mp-2', atualizadoEm: t(2) }).intencao;
        expect(aplicar(duplicado, { idExterno: 'mp-2', atualizadoEm: t(2) }).acao).toBe('duplicada');
        const mesmoConteudo = aplicar(duplicado, { idExterno: 'mp-2', atualizadoEm: t(3) });
        expect(mesmoConteudo.acao).toBe('registrar');
        expect(abertas(mesmoConteudo.intencao)).toEqual(['mp-2:pagamento_duplicado']);
        const alteradoAberto = aplicar(duplicado, { idExterno: 'mp-2', estado: 'pendente', atualizadoEm: t(3) }).intencao;
        const alteradoDeNovo = aplicar(alteradoAberto, { idExterno: 'mp-2', estado: 'recusado', atualizadoEm: t(4) }).intencao;
        expect(abertas(alteradoDeNovo).filter(m => m === 'mp-2:pagamento_revertido')).toHaveLength(1);
    });

    it('o estorno integral fecha só a ocorrência que originou o estorno, não as demais do mesmo pagamento', () => {
        const semVaga = aplicar(nova(), {}, cheia).intencao;
        const alterado = aplicar(semVaga, { valorCentavos: 30000, atualizadoEm: t(2) }).intencao; // o provedor muda o valor depois
        expect(abertas(alterado)).toEqual(['mp-1:sem_disponibilidade', 'mp-1:pagamento_sem_reserva_alterado']);
        const estornado = aplicar(alterado, { estado: 'estornado', valorCentavos: 20000, atualizadoEm: t(3) }, livre, new Date('2026-12-09T16:00:00Z'));
        expect(estornado.intencao.estorno).toMatchObject({ estado: 'registrado' });
        expect(abertas(estornado.intencao)).toEqual(['mp-1:pagamento_sem_reserva_alterado']); // continua para conciliação
        expect(estornado.intencao.ocorrencias.find(c => c.motivo === 'sem_disponibilidade').encerradaEm).toBe('2026-12-09T16:00:00.000Z');
    });

    it('encerrar uma ocorrência é preciso: só a aberta indicada, sem apagar nem alterar as outras', () => {
        const semVaga = aplicar(nova(), {}, cheia).intencao;
        const comOutra = aplicar(semVaga, { idExterno: 'mp-2', atualizadoEm: t(2) }).intencao;
        const antes = JSON.stringify(comOutra);
        const r = encerrarOcorrencia(comOutra, 'mp-2', 'pagamento_duplicado', depois);
        expect(JSON.stringify(comOutra)).toBe(antes);
        expect(r.ocorrencias).toHaveLength(2);
        expect(abertas(r)).toEqual(['mp-1:sem_disponibilidade']);
        expect(encerrarOcorrencia(r, 'mp-2', 'pagamento_duplicado', depois)).toBe(r); // já encerrada: nada a fazer
        expect(encerrarOcorrencia(r, 'mp-9', 'pagamento_duplicado', depois)).toBe(r);
        expect(encerrarOcorrencia(r, 'mp-1', 'sem_disponibilidade', new Date('x'))).toBe(r);
        expect(intencaoIntegra(r)).toBe(true);
    });
});

// C02: situação do pedido, situação financeira atual, histórico, ocorrências e estorno são coisas separadas.
describe('C02: reversão financeira depois de pagamento sem reserva', () => {
    const cheia = revalidarCom({ reservas: [0, 1, 2].map(p => ocupada('20:00', p)) });
    const semVaga = () => aplicar(nova(), {}, cheia).intencao;

    it.each(['recusado', 'pendente'])('aprovado sem reserva que volta a %s mantém o resultado da reserva, o histórico e abre conciliação', estado => {
        const r = aplicar(semVaga(), { estado, atualizadoEm: t(2) });
        expect(r.acao).toBe('conciliar');
        expect(r.intencao).toMatchObject({ estado: 'pago_sem_reserva', reserva: null, pagamentoSemReserva: 'mp-1', estorno: { estado: 'manual_pendente' } });
        expect(r.intencao.pagamentos['mp-1'].estado).toBe(estado);
        expect(r.intencao.historico.map(h => h.estado)).toEqual(['aprovado', estado]);
        expect(motivos(r.intencao)).toEqual(['mp-1:sem_disponibilidade', 'mp-1:pagamento_revertido']);
        expect(intencaoIntegra(r.intencao)).toBe(true);
    });

    it('nenhuma reversão ou nova aprovação cria reserva automaticamente', () => {
        let r = semVaga();
        let minuto = 2;
        for (const estado of ['recusado', 'aprovado', 'pendente', 'aprovado', 'estornado', 'aprovado']) {
            r = aplicar(r, { estado, atualizadoEm: t(minuto++) }, livre).intencao;
            expect(r).toMatchObject({ estado: 'pago_sem_reserva', reserva: null, pagamentoPrincipal: null, pagamentoSemReserva: 'mp-1' });
            expect(intencaoIntegra(r)).toBe(true);
        }
        expect(r.historico).toHaveLength(7);
    });

    it('um segundo pagamento aprovado depois da reversão não cria reserva, só ocorrência', () => {
        const revertida = aplicar(semVaga(), { estado: 'recusado', atualizadoEm: t(2) }).intencao;
        const r = aplicar(revertida, { idExterno: 'mp-2', atualizadoEm: t(3) }, livre);
        expect(r.intencao).toMatchObject({ estado: 'pago_sem_reserva', reserva: null });
        expect(motivos(r.intencao)).toContain('mp-2:pagamento_duplicado');
    });

    it('a integridade continua recusando combinações incoerentes', () => {
        const r = semVaga();
        expect(intencaoIntegra({ ...r, estorno: null })).toBe(false);
        expect(intencaoIntegra({ ...r, pagamentoSemReserva: 'outro' })).toBe(false);
        expect(intencaoIntegra({ ...r, reserva: { posicoes: [0, 1], confirmadaEm: depois.toISOString() } })).toBe(false);
        expect(intencaoIntegra({ ...r, estado: 'confirmada' })).toBe(false);
    });
});
