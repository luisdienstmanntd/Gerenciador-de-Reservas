// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { criarServidorSimulado } from './servidor-simulado.js';
import { somarDias } from './adaptador-disponibilidade-simulado.js';
import { visaoValida, transicaoValida } from './validacao.js';
import { AVISOS_ANTES_DO_PAGAMENTO } from '../../../js/core/contratoReservaPublica.js';

// RO-13: sem reserva temporária. A concorrência abaixo é simulação de contrato em memória:
// ela não prova nenhuma garantia de banco (lock, índice único), que pertence a F4/F5a.

const HOJE = '2026-12-09';
const DIA = somarDias(HOJE, 5); // segunda-feira: às 20h30 resta uma única linha
const CLIENTE = { nomeCompleto: 'Pessoa Fictícia', whatsapp: '+55 54 99999-0000', email: 'ficticia@exemplo.com', observacoes: '' };
const CHAVE = 'chave-de-teste-0001';
const OUTRA = 'chave-de-teste-0002';
const T1 = 'tentativa-de-teste-0001';
const T2 = 'tentativa-de-teste-0002';
const T3 = 'tentativa-de-teste-0003';
const CARTAO = { metodo: 'cartao_credito', avisoCiente: true };
const PIX = { metodo: 'pix', avisoCiente: true };

const novo = () => criarServidorSimulado({ agora: () => new Date(`${HOJE}T12:00:00-03:00`), atrasoMs: 0 });
const pedido = (m = {}) => ({ data: DIA, horario: '20:30', adultos: 2, criancas: 0, ...m });
const pedir = (s, chave = CHAVE, p = {}, cliente = CLIENTE) => s.pagamento.iniciar({ chaveIdempotencia: chave, cliente, pedido: pedido(p) });
const livre = async (s, horario = '20:30', adultos = 2) => (await s.disponibilidade.consultarDisponibilidade({ data: DIA, adultos, criancas: 0 }))
    .horarios.find(h => h.horario === horario).disponivel;
const ver = async (s, chave = CHAVE) => (await s.pagamento.consultar(chave)).intencao;
async function comCobranca(opcoes = CARTAO, chave = CHAVE) {
    const s = novo();
    await pedir(s, chave);
    await s.pagamento.pagar(chave, T1, opcoes);
    return s;
}

describe('pré-verificação e intenção de pagamento', () => {
    it('a pré-verificação é informativa: sem garantia, sem retenção e com os avisos obrigatórios', async () => {
        const s = novo();
        const antes = await livre(s);
        const resposta = await s.pagamento.preVerificar(pedido());
        expect(resposta).toEqual({ situacao: 'ok', disponivel: true, garantida: false, avisos: [...AVISOS_ANTES_DO_PAGAMENTO] });
        expect(await livre(s)).toBe(antes);
        expect(JSON.stringify(resposta)).not.toMatch(/posic|chave|Fictícia/);
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(await s.pagamento.preVerificar(pedido())).toMatchObject({ situacao: 'indisponivel', disponivel: false, garantida: false });
    });

    it('cria a intenção com sinal de R$ 200, sem prazo, linhas nem dados do cliente', async () => {
        const { situacao, intencao } = await pedir(novo());
        expect(situacao).toBe('ok');
        expect(intencao.id).toMatch(/^DEMO-[0-9A-F]{8}$/);
        expect([intencao.estado, intencao.valorCentavos, intencao.pagamento.situacao, intencao.ocorrencias, intencao.estorno])
            .toEqual(['aberta', 20000, 'nenhum', [], null]);
        expect(JSON.stringify(intencao)).not.toMatch(/posic|Fictícia|exemplo|chave|expira|prazo|agoraServidor|temporar|separad/i);
    });

    it('a intenção não ocupa disponibilidade: nem aberta, nem com pagamento pendente (teste 1)', async () => {
        const s = novo();
        await pedir(s);
        expect(await livre(s)).toBe(true);
        await s.pagamento.pagar(CHAVE, T1, CARTAO);
        expect((await ver(s)).pagamento.situacao).toBe('pendente');
        expect(await livre(s)).toBe(true);
        // outro visitante ainda consegue iniciar e pagar a mesma última linha
        expect((await pedir(s, OUTRA)).situacao).toBe('ok');
        expect((await s.pagamento.pagar(OUTRA, T1, PIX)).situacao).toBe('ok');
        s.controles.adiantar(120); // o tempo passando não libera nem prende nada
        expect(await livre(s)).toBe(true);
        expect((await ver(s)).estado).toBe('aberta');
    });

    it('a mesma chave devolve a mesma intenção, sem criar outra', async () => {
        const s = novo();
        const [a, b] = [await pedir(s, CHAVE, { horario: '21:00' }), await pedir(s, CHAVE, { horario: '21:00' })];
        expect(b.intencao.id).toBe(a.intencao.id);
        const [c, d] = await Promise.all([pedir(s, OUTRA), pedir(s, OUTRA)]);
        expect(d.intencao.id).toBe(c.intencao.id);
    });

    it('a mesma chave com conteúdo diferente é rejeitada', async () => {
        const s = novo();
        await pedir(s);
        for (const resposta of [await pedir(s, CHAVE, { horario: '22:00' }), await pedir(s, CHAVE, { adultos: 3 }),
            await pedir(s, CHAVE, {}, { ...CLIENTE, email: 'outra@exemplo.com' })]) {
            expect(resposta).toEqual({ situacao: 'chave_divergente' });
        }
    });

    it('pedido que já não tem horário não cria intenção nem prende a chave', async () => {
        const s = novo();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(await pedir(s)).toEqual({ situacao: 'indisponivel' });
        expect(await s.pagamento.consultar(CHAVE)).toEqual({ situacao: 'inexistente' });
        expect((await pedir(s, CHAVE, { horario: '21:00' })).situacao).toBe('ok');
    });

    it('dados do cliente inválidos não criam intenção', async () => {
        const s = novo();
        expect(await pedir(s, CHAVE, {}, { ...CLIENTE, email: 'x' })).toEqual({ situacao: 'dados_invalidos' });
        expect((await pedir(s)).situacao).toBe('ok');
    });

    it('não existe desistência nem prazo: a intenção aberta fica como está', async () => {
        const s = novo();
        await pedir(s);
        expect(s.pagamento.desistir).toBeUndefined();
        s.controles.adiantar(6 * 60); // 18h: ainda há antecedência para as 20h30
        expect((await ver(s)).estado).toBe('aberta');
        expect(await livre(s)).toBe(true);
    });
});

describe('respostas perdidas', () => {
    it('a operação acontece mesmo sem resposta, e a consulta a revela', async () => {
        const s = novo();
        s.controles.perderProximaResposta('iniciar');
        await expect(pedir(s)).rejects.toThrow();
        expect((await ver(s)).estado).toBe('aberta');
        s.controles.perderProximaResposta('pagar');
        await expect(s.pagamento.pagar(CHAVE, T1, PIX)).rejects.toThrow();
        expect((await ver(s)).pagamento).toEqual({ situacao: 'pendente', metodo: 'pix', quantidade: 1 });
    });
});

describe('pagamento por cartão de crédito e PIX', () => {
    it.each([['cartao_credito', CARTAO], ['pix', PIX]])('%s: pedir o pagamento deixa pendente, sem reserva', async (metodo, opcoes) => {
        const s = await comCobranca(opcoes);
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento]).toEqual(['aberta', { situacao: 'pendente', metodo, quantidade: 1 }]);
        expect(await livre(s)).toBe(true);
    });

    it('exige o aviso ciente e um método válido, e não cobra sem eles', async () => {
        const s = novo();
        await pedir(s);
        expect((await s.pagamento.pagar(CHAVE, T1, { metodo: 'pix' })).situacao).toBe('aviso_obrigatorio');
        expect((await s.pagamento.pagar(CHAVE, T1, { metodo: 'pix', avisoCiente: 'sim' })).situacao).toBe('aviso_obrigatorio');
        expect((await s.pagamento.pagar(CHAVE, T1)).situacao).toBe('aviso_obrigatorio');
        for (const metodo of ['boleto', '', undefined, 3]) {
            expect((await s.pagamento.pagar(CHAVE, T1, { metodo, avisoCiente: true })).situacao).toBe('metodo_invalido');
        }
        expect((await ver(s)).pagamento.quantidade).toBe(0);
    });

    it('refaz a pré-verificação ao pagar: horário sem disponibilidade não gera cobrança', async () => {
        const s = novo();
        await pedir(s);
        s.controles.ocuparPelaRecepcao(DIA, '20:30'); // mudou entre a pré-verificação e o pagamento
        const resposta = await s.pagamento.pagar(CHAVE, T1, CARTAO);
        expect(resposta.situacao).toBe('indisponivel');
        expect(resposta.intencao.pagamento.quantidade).toBe(0);
    });

    it('pedir o pagamento duas vezes mantém uma única cobrança', async () => {
        const s = await comCobranca();
        await Promise.all([s.pagamento.pagar(CHAVE, T1, CARTAO), s.pagamento.pagar(CHAVE, T1, CARTAO)]);
        expect((await ver(s)).pagamento.quantidade).toBe(1);
    });
});

describe('confirmação depois do pagamento verificado', () => {
    it('aprovado com disponibilidade cria uma única reserva e ocupa a linha (teste 3)', async () => {
        const s = await comCobranca();
        expect(s.controles.aprovar(CHAVE)).toBe('confirmar');
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.situacao, intencao.ocorrencias]).toEqual(['confirmada', 'aprovado', []]);
        expect(await livre(s)).toBe(false);
        expect(s.controles.repetirAviso(CHAVE)).toBe('duplicada');
        s.controles.adiantar(60);
        expect(await livre(s)).toBe(false);
        expect(await livre(s, '21:00')).toBe(true);
    });

    it('recusado não cria reserva e permite uma nova tentativa (teste 2)', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        expect(await livre(s)).toBe(true);
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.situacao]).toEqual(['aberta', 'recusado']);
        const nova = await s.pagamento.pagar(CHAVE, T2, PIX);
        expect([nova.intencao.pagamento.situacao, nova.intencao.pagamento.quantidade, nova.intencao.pagamento.metodo]).toEqual(['pendente', 2, 'pix']);
    });

    it('aprovado sem disponibilidade: ocorrência financeira, sem reserva, estorno manual (teste 4)', async () => {
        const s = await comCobranca();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(s.controles.aprovar(CHAVE)).toBe('sem_disponibilidade');
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.situacao, intencao.ocorrencias, intencao.estorno])
            .toEqual(['pago_sem_reserva', 'aprovado', ['sem_disponibilidade'], 'manual_pendente']);
        expect(await livre(s)).toBe(false); // só a recepção ocupa; nenhuma reserva da intenção
    });

    it('dois pagamentos disputando a última linha: só o primeiro verificado confirma (teste 5)', async () => {
        const s = novo();
        await Promise.all([pedir(s, CHAVE), pedir(s, OUTRA)]);
        await Promise.all([s.pagamento.pagar(CHAVE, T1, CARTAO), s.pagamento.pagar(OUTRA, T1, PIX)]);
        expect(await livre(s)).toBe(true);
        expect(s.controles.aprovar(OUTRA)).toBe('confirmar');
        expect(s.controles.aprovar(CHAVE)).toBe('sem_disponibilidade');
        const [primeira, segunda] = [await ver(s, OUTRA), await ver(s, CHAVE)];
        expect([primeira.estado, segunda.estado]).toEqual(['confirmada', 'pago_sem_reserva']);
        expect(segunda.ocorrencias).toEqual(['sem_disponibilidade']);
        expect(await livre(s)).toBe(false);
    });

    it('a disponibilidade pode mudar entre a pré-verificação e a confirmação (teste 6)', async () => {
        const s = await comCobranca();
        expect((await s.pagamento.preVerificar(pedido())).disponivel).toBe(true);
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(s.controles.aprovar(CHAVE)).toBe('sem_disponibilidade');
        expect((await ver(s)).estado).toBe('pago_sem_reserva');
    });

    it('a antecedência mínima é conferida de novo na confirmação (P3)', async () => {
        const s = novo();
        await pedir(s, CHAVE, { data: HOJE, horario: '20:00' });
        await s.pagamento.pagar(CHAVE, T1, CARTAO);
        s.controles.adiantar(7 * 60 + 1); // 19:01: menos de 120 minutos para as 20h
        expect(s.controles.aprovar(CHAVE)).toBe('sem_disponibilidade');
        expect((await ver(s)).ocorrencias).toEqual(['antecedencia_insuficiente']);
    });

    it('notificação duplicada e reprocessamento não criam outra reserva nem outra ocorrência (testes 7 e 8)', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        const antes = await ver(s);
        for (let n = 0; n < 3; n++) expect(s.controles.repetirAviso(CHAVE)).toBe('duplicada');
        expect(await ver(s)).toEqual(antes);
        const semVaga = await comCobranca(CARTAO, OUTRA);
        semVaga.controles.ocuparPelaRecepcao(DIA, '20:30');
        semVaga.controles.aprovar(OUTRA);
        const depois = await ver(semVaga, OUTRA);
        expect(semVaga.controles.repetirAviso(OUTRA)).toBe('duplicada');
        expect(await ver(semVaga, OUTRA)).toEqual(depois);
    });

    it('aviso antigo, fora de ordem, não desfaz a confirmação (teste 10)', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        expect(s.controles.avisoAtrasado(CHAVE)).toBe('desatualizada');
        expect([(await ver(s)).estado, (await ver(s)).pagamento.situacao]).toEqual(['confirmada', 'aprovado']);
    });

    it('aprovação que chega antes de um pendente mais antigo confirma uma vez só (teste 10)', async () => {
        const s = await comCobranca();
        expect(s.controles.avisarCobranca(CHAVE, 0, 'aprovado')).toBe('confirmar');
        expect(s.controles.avisoAtrasado(CHAVE)).toBe('desatualizada');
        expect((await ver(s)).ocorrencias).toEqual([]);
        expect(await livre(s)).toBe(false);
    });

    it('um segundo pagamento aprovado aparece como duplicidade e não cria outra reserva', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        s.controles.pagarEmDuplicidade(CHAVE);
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.quantidade, intencao.ocorrencias]).toEqual(['confirmada', 2, ['pagamento_duplicado']]);
        expect(await livre(s, '20:30', 1)).toBe(false);
    });

    it('estorno manual simulado: fecha a ocorrência e continua sem reserva', async () => {
        const s = await comCobranca();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        s.controles.aprovar(CHAVE);
        expect(s.controles.estornarManual(CHAVE)).toBe('registrar');
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.situacao, intencao.estorno, intencao.ocorrencias])
            .toEqual(['pago_sem_reserva', 'estornado', 'registrado', ['sem_disponibilidade']]);
        expect(s.controles.estornarManual(OUTRA)).toBe('sem_cobranca');
    });

    it('estorno de reserva confirmada é ocorrência e não desfaz a reserva', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        s.controles.avisarCobranca(CHAVE, 0, 'estornado');
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento, intencao.ocorrencias])
            .toEqual(['confirmada', { situacao: 'estornado', metodo: 'cartao_credito', quantidade: 1 }, ['estorno_ou_contestacao']]);
    });

    it('sem cobrança não há aviso, e chave desconhecida não existe', async () => {
        const s = novo();
        await pedir(s);
        expect(s.controles.aprovar(CHAVE)).toBe('sem_cobranca');
        expect(await s.pagamento.consultar(OUTRA)).toEqual({ situacao: 'inexistente' });
        expect(await s.pagamento.pagar(OUTRA, T1, CARTAO)).toEqual({ situacao: 'inexistente' });
    });

    it('as respostas nunca expõem linhas, chave nem dados pessoais', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        expect(JSON.stringify(await ver(s))).not.toMatch(/posic|Fictícia|exemplo|chave|expira|prazo|temporar/i);
    });
});

describe('identidade de cada tentativa de pagamento (revisão do PR #23, P1)', () => {
    const cobrancas = async s => (await ver(s)).pagamento.quantidade;

    it('o pedido de pagamento sem identidade de tentativa é recusado e não cobra', async () => {
        const s = novo();
        await pedir(s);
        for (const invalida of [undefined, '', 'curta', 42, {}]) {
            expect((await s.pagamento.pagar(CHAVE, invalida, CARTAO)).situacao).toBe('tentativa_invalida');
        }
        expect(await cobrancas(s)).toBe(0);
    });

    it('repetir a mesma tentativa depois de recusada não cria outra cobrança', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2, CARTAO);
        s.controles.recusar(CHAVE);
        expect(await cobrancas(s)).toBe(2);
        const repetida = await s.pagamento.pagar(CHAVE, T2, CARTAO);
        expect([repetida.situacao, repetida.intencao.pagamento]).toEqual(['ok', { situacao: 'recusado', metodo: 'cartao_credito', quantidade: 2 }]);
        expect(await cobrancas(s)).toBe(2);
    });

    it('a repetição de uma tentativa antiga também não cobra de novo', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2, CARTAO);
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T1, CARTAO);
        expect(await cobrancas(s)).toBe(2);
    });

    it('tentativa nova não cobra enquanto houver cobrança pendente', async () => {
        const s = await comCobranca();
        expect((await s.pagamento.pagar(CHAVE, T2, PIX)).situacao).toBe('nao_permitido');
        expect(await cobrancas(s)).toBe(1);
    });

    it('aprovação tardia de tentativa recusada, com a linha tomada, vira pagamento sem reserva e bloqueia nova cobrança', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2, PIX);
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(s.controles.avisarCobranca(CHAVE, 0, 'aprovado')).toBe('sem_disponibilidade');
        s.controles.recusar(CHAVE);
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.situacao, intencao.ocorrencias]).toEqual(['pago_sem_reserva', 'aprovado', ['sem_disponibilidade']]);
        expect((await s.pagamento.pagar(CHAVE, T3, CARTAO)).situacao).toBe('nao_permitido');
        expect(await cobrancas(s)).toBe(2);
    });

    it('aprovação tardia de tentativa recusada confirma uma só vez e a segunda aprovação vira duplicidade', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2, PIX);
        expect(s.controles.avisarCobranca(CHAVE, 0, 'aprovado')).toBe('confirmar');
        expect(s.controles.aprovar(CHAVE)).toBe('conciliar');
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.quantidade, intencao.ocorrencias]).toEqual(['confirmada', 2, ['pagamento_duplicado']]);
    });

    it('com mais de uma cobrança, o estorno continua visível mesmo que a última tenha sido recusada', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        s.controles.pagarEmDuplicidade(CHAVE);
        s.controles.avisarCobranca(CHAVE, 0, 'estornado');
        s.controles.avisarCobranca(CHAVE, 1, 'recusado');
        const intencao = await ver(s);
        expect([intencao.estado, intencao.pagamento.situacao, intencao.pagamento.quantidade]).toEqual(['confirmada', 'estornado', 2]);
    });
});

describe('C02: coerência entre o servidor e a validação da página', () => {
    const semVaga = async () => {
        const s = await comCobranca();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        s.controles.aprovar(CHAVE);
        return s;
    };

    it.each(['recusado', 'pendente'])('aprovado sem reserva que volta a %s: o servidor separa resultado, situação financeira, histórico, ocorrências e estorno, e a página aceita', async estado => {
        const s = await semVaga();
        const antes = await ver(s);
        expect(visaoValida(antes)).toBe(true);
        s.controles.avisarCobranca(CHAVE, 0, estado);
        const depois = await ver(s);
        expect(depois.estado).toBe('pago_sem_reserva');          // resultado da tentativa de reserva
        expect(depois.pagamento.situacao).toBe(estado);          // situação financeira atual
        expect(depois.historico).toEqual(['pendente', 'aprovado', estado]); // histórico financeiro
        expect(depois.ocorrencias).toEqual(['sem_disponibilidade', 'pagamento_revertido']);
        expect(depois.estorno).toBe('manual_pendente');          // situação do estorno
        expect(visaoValida(depois, { id: antes.id })).toBe(true);
        expect(transicaoValida(antes, depois)).toBe(true);
    });

    it('nenhuma reversão ou reaprovação cria reserva, e as respostas seguem coerentes para a página', async () => {
        const s = await semVaga();
        let anterior = await ver(s);
        for (const estado of ['recusado', 'aprovado', 'pendente', 'aprovado', 'estornado', 'aprovado']) {
            s.controles.avisarCobranca(CHAVE, 0, estado);
            const atual = await ver(s);
            expect(atual.estado, estado).toBe('pago_sem_reserva');
            expect(visaoValida(atual), estado).toBe(true);
            expect(transicaoValida(anterior, atual), estado).toBe(true);
            anterior = atual;
        }
        expect(await livre(s)).toBe(false); // só a recepção ocupou a linha: nenhuma reserva nova
    });

    it('a página continua recusando respostas incoerentes sobre pagamento sem reserva', async () => {
        const base = await ver(await semVaga());
        expect(visaoValida({ ...base, pagamento: { ...base.pagamento, situacao: 'recusado' } })).toBe(false); // sem a ocorrência de reversão
        expect(visaoValida({ ...base, pagamento: { situacao: 'nenhum', metodo: null, quantidade: 0 } })).toBe(false);
        expect(visaoValida({ ...base, estorno: null })).toBe(false);
        expect(visaoValida({ ...base, ocorrencias: ['pagamento_revertido'] })).toBe(false);
        expect(visaoValida({ ...base, historico: ['aprovado', 'banana'] })).toBe(false);
        expect(visaoValida({ ...base, historico: [] })).toBe(false);
    });
});

describe('C04: falha técnica na revalidação não perde o pagamento aprovado', () => {
    const FORA = true;
    /** Pagamento aprovado com as fontes da revalidação fora do ar. */
    async function comFalha() {
        const s = await comCobranca();
        s.controles.falharRevalidacao(FORA);
        s.controles.aprovar(CHAVE);
        return s;
    }

    it('o pagamento fica registrado como aprovado, sem reserva, sem estorno e sem ocupar disponibilidade', async () => {
        const s = await comFalha();
        const v = await ver(s);
        expect(v).toMatchObject({ estado: 'pago_a_processar', estorno: null });
        expect(v.pagamento).toMatchObject({ situacao: 'aprovado', quantidade: 1 });
        expect(v.historico).toEqual(['pendente', 'aprovado']);
        expect(v.ocorrencias).toEqual(['revalidacao_pendente']);
        expect(visaoValida(v)).toBe(true);
        expect(await livre(s)).toBe(true); // nenhuma reserva foi criada
    });

    it('protege contra cobrança duplicada durante a pendência', async () => {
        const s = await comFalha();
        expect((await s.pagamento.pagar(CHAVE, T2, CARTAO)).situacao).toBe('nao_permitido');
        expect((await ver(s)).pagamento.quantidade).toBe(1);
        s.controles.pagarEmDuplicidade(CHAVE); // o provedor ainda cobra de novo: vira duplicidade, nunca reserva
        const v = await ver(s);
        expect(v.estado).toBe('pago_a_processar');
        expect(v.ocorrencias).toContain('pagamento_duplicado');
    });

    it('com as fontes de volta, o reprocessamento cria uma única reserva e é idempotente', async () => {
        const s = await comFalha();
        expect(s.controles.reprocessar(CHAVE)).toBe('processamento_pendente'); // ainda fora do ar
        s.controles.falharRevalidacao(false);
        expect(s.controles.reprocessar(CHAVE)).toBe('confirmar');
        const v = await ver(s);
        expect(v).toMatchObject({ estado: 'confirmada' });
        expect(v.ocorrencias).toEqual(['revalidacao_pendente']); // preservada no histórico, encerrada
        expect(await livre(s)).toBe(false);
        expect(s.controles.reprocessar(CHAVE)).toBe('rejeitada');
        expect(s.controles.repetirAviso(CHAVE)).toBe('duplicada');
        expect((await ver(s)).estado).toBe('confirmada');
        const antes = await s.disponibilidade.consultarDisponibilidade({ data: DIA, adultos: 1, criancas: 0 });
        s.controles.repetirAviso(CHAVE);
        expect(await s.disponibilidade.consultarDisponibilidade({ data: DIA, adultos: 1, criancas: 0 })).toEqual(antes);
    });

    it('o reenvio do mesmo aviso do provedor também recupera o pagamento registrado', async () => {
        const s = await comFalha();
        s.controles.falharRevalidacao(false);
        expect(s.controles.repetirAviso(CHAVE)).toBe('confirmar');
        expect((await ver(s)).estado).toBe('confirmada');
    });

    it('se a recuperação comprova indisponibilidade comercial: ocorrência e estorno manual, sem reserva', async () => {
        const s = await comFalha();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        s.controles.falharRevalidacao(false);
        expect(s.controles.reprocessar(CHAVE)).toBe('sem_disponibilidade');
        const v = await ver(s);
        expect(v).toMatchObject({ estado: 'pago_sem_reserva', estorno: 'manual_pendente' });
        expect(v.ocorrencias).toEqual(['revalidacao_pendente', 'sem_disponibilidade']);
        expect(visaoValida(v)).toBe(true);
    });

    it('falha técnica não é indisponibilidade: fonte incompleta nunca gera estorno nem ocorrência de falta de vaga', async () => {
        const s = await comFalha();
        const v = await ver(s);
        expect(v.ocorrencias).not.toContain('sem_disponibilidade');
        expect(v.estorno).toBeNull();
        expect(v.estado).not.toBe('pago_sem_reserva');
    });
});
