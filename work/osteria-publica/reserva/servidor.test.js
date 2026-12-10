// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { criarServidorSimulado } from './servidor-simulado.js';
import { somarDias } from './adaptador-disponibilidade-simulado.js';

const HOJE = '2026-12-09';
const DIA = somarDias(HOJE, 5); // segunda-feira: às 20h30 resta uma única linha
const CLIENTE = { nomeCompleto: 'Pessoa Fictícia', whatsapp: '+55 54 99999-0000', email: 'ficticia@exemplo.com', observacoes: '' };
const CHAVE = 'chave-de-teste-0001';
const OUTRA = 'chave-de-teste-0002';
const T1 = 'tentativa-de-teste-0001';
const T2 = 'tentativa-de-teste-0002';
const T3 = 'tentativa-de-teste-0003';

const novo = () => criarServidorSimulado({ agora: () => new Date(`${HOJE}T12:00:00-03:00`), atrasoMs: 0 });
const pedir = (s, chave = CHAVE, pedido = {}, cliente = CLIENTE) => s.pagamento.iniciar({
    chaveIdempotencia: chave, cliente, pedido: { data: DIA, horario: '20:30', adultos: 2, criancas: 0, ...pedido }
});
const livre = async (s, horario = '20:30', adultos = 2) => (await s.disponibilidade.consultarDisponibilidade({ data: DIA, adultos, criancas: 0 }))
    .horarios.find(h => h.horario === horario).disponivel;
const ver = async (s, chave = CHAVE) => (await s.pagamento.consultar(chave)).reserva;
async function comCobranca() {
    const s = novo();
    await pedir(s);
    await s.pagamento.pagar(CHAVE, T1);
    return s;
}

describe('reserva temporária no servidor simulado', () => {
    it('cria com sinal de R$ 200 e prazo de 15 minutos, sem expor posições nem dados', async () => {
        const { situacao, reserva } = await pedir(novo());
        expect(situacao).toBe('ok');
        expect(reserva.id).toMatch(/^DEMO-[0-9A-F]{8}$/);
        expect([reserva.estado, reserva.valorCentavos, reserva.pagamento.situacao, reserva.ocorrencias])
            .toEqual(['aguardando_pagamento', 20000, 'nenhum', []]);
        expect(Date.parse(reserva.expiraEm) - Date.parse(reserva.agoraServidor)).toBe(15 * 60000);
        expect(JSON.stringify(reserva)).not.toMatch(/posic|Fictícia|exemplo|chave/);
    });

    it('a mesma chave devolve a mesma reserva, sem separar outra linha', async () => {
        const s = novo();
        const [a, b] = [await pedir(s, CHAVE, { horario: '21:00' }), await pedir(s, CHAVE, { horario: '21:00' })];
        expect(b.reserva.id).toBe(a.reserva.id);
        expect(await livre(s, '21:00')).toBe(true); // das duas linhas livres, só uma foi usada
    });

    it('a mesma chave com conteúdo diferente é rejeitada', async () => {
        const s = novo();
        await pedir(s);
        for (const resposta of [await pedir(s, CHAVE, { horario: '22:00' }), await pedir(s, CHAVE, { adultos: 3 }),
            await pedir(s, CHAVE, {}, { ...CLIENTE, email: 'outra@exemplo.com' })]) {
            expect(resposta).toEqual({ situacao: 'chave_divergente' });
        }
    });

    it('protege a linha: depois de separada, ninguém mais a recebe', async () => {
        const s = novo();
        expect(await livre(s)).toBe(true);
        await pedir(s);
        expect(await livre(s)).toBe(false);
        expect(await pedir(s, OUTRA)).toEqual({ situacao: 'indisponivel' });
    });

    it('dois pedidos simultâneos pela última linha: só um a separa', async () => {
        const s = novo();
        const respostas = await Promise.all([pedir(s, CHAVE), pedir(s, OUTRA)]);
        expect(respostas.map(r => r.situacao).sort()).toEqual(['indisponivel', 'ok']);
    });

    it('dados do cliente inválidos não separam mesa', async () => {
        const s = novo();
        expect(await pedir(s, CHAVE, {}, { ...CLIENTE, email: 'x' })).toEqual({ situacao: 'dados_invalidos' });
        expect(await livre(s)).toBe(true);
    });

    it('desistir libera a linha', async () => {
        const s = novo();
        await pedir(s);
        const { reserva } = await s.pagamento.desistir(CHAVE);
        expect([reserva.estado, await livre(s)]).toEqual(['cancelada', true]);
    });

    it('desistência que chega antes do pedido impede a reserva atrasada', async () => {
        const s = novo();
        await s.pagamento.desistir(CHAVE);
        expect(await pedir(s)).toEqual({ situacao: 'abandonada' });
        expect(await livre(s)).toBe(true);
    });

    it('expira no instante exato, libera a linha e não aceita nova cobrança', async () => {
        const s = novo();
        await pedir(s);
        s.controles.adiantar(15);
        expect([(await ver(s)).estado, await livre(s)]).toEqual(['expirada', true]);
        expect((await s.pagamento.pagar(CHAVE, T1)).reserva.pagamento.situacao).toBe('nenhum');
    });
});

describe('respostas perdidas', () => {
    it('a operação acontece mesmo sem resposta, e a consulta a revela', async () => {
        const s = novo();
        s.controles.perderProximaResposta('iniciar');
        await expect(pedir(s)).rejects.toThrow();
        expect((await ver(s)).estado).toBe('aguardando_pagamento');
        s.controles.perderProximaResposta('pagar');
        await expect(s.pagamento.pagar(CHAVE, T1)).rejects.toThrow();
        expect((await ver(s)).pagamento).toEqual({ situacao: 'pendente', quantidade: 1 });
    });
});

describe('pagamento no servidor simulado', () => {
    it('pedir o pagamento não confirma: fica pendente até o aviso do provedor', async () => {
        const reserva = await ver(await comCobranca());
        expect([reserva.estado, reserva.pagamento.situacao]).toEqual(['aguardando_pagamento', 'pendente']);
    });

    it('pedir o pagamento duas vezes mantém uma única cobrança', async () => {
        const s = await comCobranca();
        await Promise.all([s.pagamento.pagar(CHAVE, T1), s.pagamento.pagar(CHAVE, T1)]);
        expect((await ver(s)).pagamento.quantidade).toBe(1);
    });

    it('aprovação confirma a reserva e ocupa a linha de forma definitiva', async () => {
        const s = await comCobranca();
        expect(s.controles.aprovar(CHAVE)).toBe('confirmar');
        expect([(await ver(s)).estado, (await ver(s)).pagamento.situacao]).toEqual(['confirmada', 'aprovado']);
        s.controles.adiantar(60);
        expect([(await ver(s)).estado, await livre(s)]).toEqual(['confirmada', false]);
    });

    it('confirmada não é desfeita por desistência', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        const resposta = await s.pagamento.desistir(CHAVE);
        expect([resposta.situacao, resposta.reserva.estado]).toEqual(['nao_permitido', 'confirmada']);
    });

    it('recusa mantém o prazo e permite uma nova cobrança', async () => {
        const s = await comCobranca();
        const { expiraEm } = await ver(s);
        s.controles.recusar(CHAVE);
        expect((await ver(s)).pagamento.situacao).toBe('recusado');
        const { reserva } = await s.pagamento.pagar(CHAVE, T2);
        expect([reserva.pagamento.situacao, reserva.pagamento.quantidade, reserva.expiraEm]).toEqual(['pendente', 2, expiraEm]);
    });

    it('aviso repetido é reconhecido e não muda nada', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        const antes = await ver(s);
        expect(s.controles.repetirAviso(CHAVE)).toBe('duplicada');
        expect(await ver(s)).toEqual(antes);
    });

    it('aviso antigo, fora de ordem, não desfaz a confirmação', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        expect(s.controles.avisoAtrasado(CHAVE)).toBe('desatualizada');
        expect([(await ver(s)).estado, (await ver(s)).pagamento.situacao]).toEqual(['confirmada', 'aprovado']);
    });

    it('expiração durante pagamento pendente libera a linha e mantém a cobrança visível', async () => {
        const s = await comCobranca();
        s.controles.adiantar(16);
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento.situacao, await livre(s)]).toEqual(['expirada', 'pendente', true]);
    });

    it('pagamento depois do prazo não confirma e abre conciliação', async () => {
        const s = await comCobranca();
        s.controles.adiantar(16);
        await pedir(s, OUTRA); // a linha liberada foi para outra pessoa
        expect(s.controles.aprovar(CHAVE)).toBe('conciliar');
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento.situacao, reserva.ocorrencias]).toEqual(['expirada', 'aprovado', ['pago_apos_expiracao']]);
    });

    it('pagamento depois da desistência abre conciliação', async () => {
        const s = await comCobranca();
        await s.pagamento.desistir(CHAVE);
        s.controles.aprovar(CHAVE);
        expect((await ver(s)).ocorrencias).toEqual(['pago_reserva_cancelada']);
    });

    it('um segundo pagamento aprovado aparece como duplicidade', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        s.controles.pagarEmDuplicidade(CHAVE);
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento.quantidade, reserva.ocorrencias]).toEqual(['confirmada', 2, ['pagamento_duplicado']]);
    });

    it('se a linha foi tomada por fora, a aprovação não confirma e abre conciliação', async () => {
        const s = await comCobranca();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(s.controles.aprovar(CHAVE)).toBe('conciliar');
        const reserva = await ver(s);
        expect([reserva.estado, reserva.ocorrencias]).toEqual(['aguardando_pagamento', ['sem_linha_na_confirmacao']]);
    });

    it('sem cobrança não há aviso, e chave desconhecida não existe', async () => {
        const s = novo();
        await pedir(s);
        expect(s.controles.aprovar(CHAVE)).toBe('sem_cobranca');
        expect(await s.pagamento.consultar(OUTRA)).toEqual({ situacao: 'inexistente' });
    });
});

describe('identidade de cada tentativa de pagamento (revisão do PR #23, P1)', () => {
    const cobrancas = async s => (await ver(s)).pagamento.quantidade;

    it('o pedido de pagamento sem identidade de tentativa é recusado e não cobra', async () => {
        const s = novo();
        await pedir(s);
        for (const invalida of [undefined, '', 'curta', 42, {}]) {
            expect((await s.pagamento.pagar(CHAVE, invalida)).situacao).toBe('tentativa_invalida');
        }
        expect(await cobrancas(s)).toBe(0);
    });

    it('repetir a mesma tentativa depois de recusada não cria outra cobrança', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2);
        s.controles.recusar(CHAVE);
        expect(await cobrancas(s)).toBe(2);
        // Pedido repetido por timeout ou resposta perdida: não é uma nova ação do visitante.
        const repetida = await s.pagamento.pagar(CHAVE, T2);
        expect([repetida.situacao, repetida.reserva.pagamento]).toEqual(['ok', { situacao: 'recusado', quantidade: 2 }]);
        expect(await cobrancas(s)).toBe(2);
    });

    it('a repetição de uma tentativa antiga também não cobra de novo', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2);
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T1);
        expect(await cobrancas(s)).toBe(2);
    });

    it('nova tentativa após a recusa é uma ação explícita, com identidade própria', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        const { reserva } = await s.pagamento.pagar(CHAVE, T2);
        expect([reserva.pagamento.situacao, reserva.pagamento.quantidade]).toEqual(['pendente', 2]);
    });

    it('tentativa nova não cobra enquanto houver cobrança pendente', async () => {
        const s = await comCobranca();
        await s.pagamento.pagar(CHAVE, T2);
        expect(await cobrancas(s)).toBe(1);
    });

    it('aprovação tardia de tentativa recusada, com a linha já tomada, bloqueia qualquer nova cobrança', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);              // cobrança 1 recusada
        await s.pagamento.pagar(CHAVE, T2);      // cobrança 2 pendente
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        expect(s.controles.avisarCobranca(CHAVE, 0, 'aprovado')).toBe('conciliar'); // aprovação tardia da 1
        s.controles.recusar(CHAVE);              // a 2 é recusada: a última cobrança está recusada
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento.situacao, reserva.ocorrencias]).toEqual(['aguardando_pagamento', 'aprovado', ['sem_linha_na_confirmacao']]);
        const resposta = await s.pagamento.pagar(CHAVE, T3);
        expect(resposta.situacao).toBe('nao_permitido');
        expect(await cobrancas(s)).toBe(2);
    });

    it('aprovação tardia de tentativa recusada confirma uma só vez e a segunda aprovação vira duplicidade', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        await s.pagamento.pagar(CHAVE, T2);
        expect(s.controles.avisarCobranca(CHAVE, 0, 'aprovado')).toBe('confirmar');
        expect(s.controles.aprovar(CHAVE)).toBe('conciliar');
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento.quantidade, reserva.ocorrencias]).toEqual(['confirmada', 2, ['pagamento_duplicado']]);
    });

    it('pagamento aprovado sem mesa não permite nova cobrança nem desistência', async () => {
        const s = await comCobranca();
        s.controles.ocuparPelaRecepcao(DIA, '20:30');
        s.controles.aprovar(CHAVE);
        expect((await s.pagamento.pagar(CHAVE, T2)).situacao).toBe('nao_permitido');
        expect(await cobrancas(s)).toBe(1);
        const desistencia = await s.pagamento.desistir(CHAVE);
        expect([desistencia.situacao, desistencia.reserva.estado]).toEqual(['nao_permitido', 'aguardando_pagamento']);
    });

    it('depois do prazo, uma tentativa antiga não cobra e a aprovação tardia vira ocorrência', async () => {
        const s = await comCobranca();
        s.controles.recusar(CHAVE);
        s.controles.adiantar(16);
        expect((await s.pagamento.pagar(CHAVE, T2)).reserva.pagamento.quantidade).toBe(1);
        s.controles.avisarCobranca(CHAVE, 0, 'aprovado');
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento.situacao]).toEqual(['expirada', 'aprovado']);
        expect(reserva.ocorrencias).toEqual(['pago_apos_expiracao']);
    });

    it('pagamento estornado continua visível como estornado, com a ocorrência, sem desfazer a confirmação', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        s.controles.avisarCobranca(CHAVE, 0, 'estornado');
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento, reserva.ocorrencias])
            .toEqual(['confirmada', { situacao: 'estornado', quantidade: 1 }, ['estorno_ou_contestacao']]);
    });

    it('com mais de uma cobrança, o estorno continua visível mesmo que a última tenha sido recusada', async () => {
        const s = await comCobranca();
        s.controles.aprovar(CHAVE);
        s.controles.pagarEmDuplicidade(CHAVE);
        s.controles.avisarCobranca(CHAVE, 0, 'estornado');
        s.controles.avisarCobranca(CHAVE, 1, 'recusado');
        const reserva = await ver(s);
        expect([reserva.estado, reserva.pagamento]).toEqual(['confirmada', { situacao: 'estornado', quantidade: 2 }]);
    });
});

describe('contrato de idempotência: o que a chave guarda', () => {
    const TERCEIRA = 'chave-de-teste-0003';

    it('indisponível fica registrado sob a chave: repetir devolve o mesmo, mesmo com a linha liberada depois', async () => {
        const s = novo();
        await pedir(s);
        expect(await pedir(s, OUTRA)).toEqual({ situacao: 'indisponivel' });
        await s.pagamento.desistir(CHAVE); // a linha volta a ficar livre
        expect(await livre(s)).toBe(true);
        expect(await pedir(s, OUTRA)).toEqual({ situacao: 'indisponivel' });
        expect((await pedir(s, TERCEIRA)).situacao).toBe('ok'); // uma nova tentativa exige nova chave
    });

    it('a mesma chave com outro conteúdo, depois de indisponível, é divergente; e a chave não vira reserva', async () => {
        const s = novo();
        await pedir(s);
        await pedir(s, OUTRA);
        expect(await pedir(s, OUTRA, { horario: '21:00' })).toEqual({ situacao: 'chave_divergente' });
        expect(await s.pagamento.consultar(OUTRA)).toEqual({ situacao: 'inexistente' });
        expect(await s.pagamento.pagar(OUTRA, T1)).toEqual({ situacao: 'inexistente' });
    });

    it('recusa por dados inválidos não prende a chave', async () => {
        const s = novo();
        expect(await pedir(s, CHAVE, {}, { ...CLIENTE, email: 'x' })).toEqual({ situacao: 'dados_invalidos' });
        expect((await pedir(s, CHAVE)).situacao).toBe('ok');
    });

    it('desistir de uma chave que só recebeu indisponível a marca como abandonada', async () => {
        const s = novo();
        await pedir(s);
        await pedir(s, OUTRA);
        expect((await s.pagamento.desistir(OUTRA)).situacao).toBe('abandonada');
        expect(await pedir(s, OUTRA)).toEqual({ situacao: 'abandonada' });
    });

    it('a mesma chave nunca cria duas reservas, nem em pedidos simultâneos', async () => {
        const s = novo();
        const [a, b] = await Promise.all([pedir(s, CHAVE, { horario: '21:00' }), pedir(s, CHAVE, { horario: '21:00' })]);
        expect(b.reserva.id).toBe(a.reserva.id);
        expect(await livre(s, '21:00')).toBe(true); // das duas linhas livres, só uma foi usada
    });
});
