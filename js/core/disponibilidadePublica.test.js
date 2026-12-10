import { describe, it, expect } from 'vitest';
import { CONFIGURACAO_PUBLICA_PADRAO as PADRAO, validarConfiguracaoPublica, ehData } from './configuracaoPublica.js';
import { consultarDisponibilidadePublica as consultar, planejarReservaPublica as planejar } from './disponibilidadePublica.js';

const HORARIOS = ['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00'];
const ativa = (mudancas = {}) => ({ ...PADRAO, ativo: true, ...mudancas });
const SP = iso => new Date(iso + '-03:00');
const DATA = '2026-12-10'; // quinta-feira
const entrada = (mudancas = {}) => ({
    config: ativa(), data: DATA, adultos: 2, criancas: 0, agora: SP('2026-12-09T12:00:00'),
    reservas: [], horariosPadrao: HORARIOS, linhasExtras: {},
    bloqueiosSemanais: {}, semeada: false, configCarregada: true, reservasTemporarias: [], ...mudancas
});
const linha = (posicao, mudancas = {}) => ({
    id: 'r' + posicao, data: DATA, originalBase: '20:00', horario: '20:00', posicao, nomes: 'Pessoa', tipo: 'externo',
    paxs: 2, chd: 0, bloqueado: false, somenteHospedes: false, canceladoEm: null, ...mudancas
});
const livre = (e, horario = '20:00') => consultar(e).horarios.find(h => h.horario === horario).disponivel;

describe('configuração pública', () => {
    it('reflete as regras aprovadas e nasce desativada', () => {
        expect(PADRAO).toEqual({
            ativo: false, horarios: HORARIOS, antecedenciaMinimaMinutos: 120, antecedenciaMaximaDias: 30,
            maximoPessoas: 4, sinalCentavos: 20000, prazoPagamentoMinutos: 15, linhasExtrasLiberadas: {}
        });
        expect(validarConfiguracaoPublica(PADRAO)).toEqual([]);
        expect(Object.isFrozen(PADRAO) && Object.isFrozen(PADRAO.horarios)).toBe(true);
    });

    it.each([
        ['ativo', 'sim'], ['horarios', []], ['horarios', ['25:00']], ['horarios', ['20:00', '20:00']],
        ['antecedenciaMinimaMinutos', -1], ['antecedenciaMaximaDias', 1.5], ['maximoPessoas', 0],
        ['sinalCentavos', 199.5], ['sinalCentavos', 0], ['prazoPagamentoMinutos', 0],
        ['linhasExtrasLiberadas', null], ['linhasExtrasLiberadas', { '2026-02-30': {} }],
        ['linhasExtrasLiberadas', { [DATA]: { '20:00': -1 } }], ['campoDesconhecido', 1]
    ])('recusa %s = %j e não oferece vaga', (campo, valor) => {
        const config = ativa({ [campo]: valor });
        expect(validarConfiguracaoPublica(config)).toEqual([campo]);
        expect(consultar(entrada({ config }))).toMatchObject({ situacao: 'indisponivel', horarios: [] });
    });

    it('recusa configuração ausente e datas impossíveis', () => {
        expect(validarConfiguracaoPublica(null)).toEqual(['configuracao']);
        expect(ehData('2026-02-29')).toBe(false);
        expect(ehData('2028-02-29')).toBe(true);
    });

    it('desativada não oferece nada', () => {
        expect(consultar(entrada({ config: PADRAO }))).toEqual({ situacao: 'desativado', data: DATA, horarios: [], garantida: false });
    });
});

describe('horários e antecedência', () => {
    it('oferece todos os horários aprovados, sem garantir reserva', () => {
        expect(consultar(entrada())).toEqual({
            situacao: 'ok', data: DATA, garantida: false,
            horarios: HORARIOS.map(horario => ({ horario, disponivel: true }))
        });
    });

    it('recusa horário fora da configuração', () => {
        expect(planejar(entrada(), '19:30')).toEqual({ situacao: 'fora_da_configuracao', posicoes: null });
    });

    it('aceita exatamente 120 minutos e recusa um milissegundo depois', () => {
        const hoje = { data: '2026-12-09' };
        expect(livre(entrada({ ...hoje, agora: SP('2026-12-09T18:00:00.000') }))).toBe(true);
        expect(livre(entrada({ ...hoje, agora: SP('2026-12-09T18:00:00.001') }))).toBe(false);
        expect(livre(entrada({ ...hoje, agora: SP('2026-12-09T18:30:00') }), '20:30')).toBe(true);
        expect(planejar(entrada({ ...hoje, agora: SP('2026-12-09T19:00:00') }), '20:00').situacao).toBe('indisponivel');
    });

    it('aceita o 30º dia e recusa o 31º e o passado', () => {
        expect(consultar(entrada({ data: '2027-01-08' })).situacao).toBe('ok');
        expect(consultar(entrada({ data: '2027-01-09' })).situacao).toBe('fora_do_periodo');
        expect(consultar(entrada({ data: '2026-12-08' })).situacao).toBe('fora_do_periodo');
    });

    it('vira o dia pelo relógio de São Paulo, não pelo UTC', () => {
        // 01:00 UTC do dia 10 ainda é dia 9, 22:00, em São Paulo.
        const agora = new Date('2026-12-10T01:00:00Z');
        expect(consultar(entrada({ agora, data: '2026-12-09' })).situacao).toBe('ok');
        expect(consultar(entrada({ agora, data: '2027-01-09' })).situacao).toBe('fora_do_periodo');
        const depois = new Date('2026-12-10T03:00:00Z'); // meia-noite em São Paulo
        expect(consultar(entrada({ agora: depois, data: '2026-12-09' })).situacao).toBe('fora_do_periodo');
        expect(consultar(entrada({ agora: depois, data: '2027-01-09' })).situacao).toBe('ok');
    });
});

describe('pessoas e ocupação necessária', () => {
    it.each([[1, 0, [0]], [2, 0, [0]], [3, 0, [0]], [4, 0, [0, 1]], [2, 2, [0]], [1, 3, [0]], [3, 1, [0]]])(
        '%i adulto(s) e %i criança(s) ocupam %j (crianças não ocupam linha)', (adultos, criancas, posicoes) => {
            expect(planejar(entrada({ adultos, criancas }), '20:00')).toEqual({ situacao: 'ok', posicoes });
        });

    it.each([[5, 0], [4, 1], [1, 4], [20, 0]])('%i + %i vai para atendimento manual', (adultos, criancas) => {
        expect(consultar(entrada({ adultos, criancas }))).toMatchObject({ situacao: 'atendimento_manual', horarios: [] });
    });

    it('quatro adultos exigem duas linhas seguidas livres', () => {
        const quatro = reservas => entrada({ adultos: 4, reservas });
        expect(livre(quatro([linha(1)]))).toBe(false);            // livres 0 e 2, separadas
        expect(planejar(quatro([linha(0)]), '20:00').posicoes).toEqual([1, 2]);
        expect(livre(quatro([linha(0), linha(1)]))).toBe(false);  // só uma linha
        expect(livre(entrada({ reservas: [linha(0), linha(1)] }))).toBe(true);
    });

    it.each([false, true, undefined])('bloqueio automático interno %s não muda as linhas exigidas', bloqueioAutomatico => {
        expect(planejar(entrada({ adultos: 4, bloqueioAutomatico }), '20:00').posicoes).toEqual([0, 1]);
        expect(livre(entrada({ adultos: 4, bloqueioAutomatico, reservas: [linha(1)] }))).toBe(false);
    });

    it.each([
        ['sem adulto', { adultos: 0 }], ['adultos fracionados', { adultos: 2.5 }], ['adultos como texto', { adultos: '2' }],
        ['crianças negativas', { criancas: -1 }], ['crianças ausentes', { criancas: undefined }], ['data fora do formato', { data: '10/12/2026' }]
    ])(
        'recusa dados inválidos: %s', (_, mudanca) => {
            expect(consultar(entrada(mudanca))).toMatchObject({ situacao: 'dados_invalidos', horarios: [] });
        });
});

describe('ocupação existente e prioridade dos hóspedes', () => {
    const tres = mudancas => [0, 1, 2].map(p => linha(p, mudancas));

    it.each([
        ['reservas internas', {}], ['bloqueios manuais', { nomes: '', bloqueado: true }],
        ['somente hóspedes', { nomes: '', somenteHospedes: true }]
    ])('%s ocupam as linhas', (_, mudancas) => {
        expect(livre(entrada({ reservas: tres(mudancas) }))).toBe(false);
    });

    it('reserva cancelada e room service liberam; bloqueio marcado como cancelado continua ocupando', () => {
        expect(livre(entrada({ reservas: tres({ canceladoEm: '2026-12-01T00:00:00+00:00' }) }))).toBe(true);
        expect(livre(entrada({ reservas: tres({ tipo: 'roomservice' }) }))).toBe(true);
        expect(livre(entrada({ reservas: tres({ canceladoEm: '2026-12-01T00:00:00Z', bloqueado: true }) }))).toBe(false);
    });

    it('usa o bloco original da reserva, mesmo com horário editado', () => {
        const e = entrada({ reservas: tres({ horario: '20:15' }) });
        expect(livre(e)).toBe(false);
    });

    it('conta bloqueios semanais que ainda vão nascer', () => {
        const bloqueiosSemanais = { 4: { '20:00': 1, '20:30': 3 } };
        const e = entrada({ bloqueiosSemanais, reservas: [linha(1), linha(2)] });
        expect(livre(e)).toBe(false);
        expect(livre(e, '20:30')).toBe(false);
        expect(livre(entrada({ bloqueiosSemanais, semeada: true, reservas: [linha(1), linha(2)] }))).toBe(true);
    });

    it('linhas extras ficam internas até serem liberadas, e só na quantidade liberada', () => {
        const base = { reservas: tres(), linhasExtras: { '20:00': 2 } };
        expect(livre(entrada(base))).toBe(false);
        const liberar = n => ativa({ linhasExtrasLiberadas: { [DATA]: { '20:00': n } } });
        expect(planejar(entrada({ ...base, config: liberar(1) }), '20:00').posicoes).toEqual([3]);
        expect(livre(entrada({ ...base, config: liberar(1), adultos: 4 }))).toBe(false);
        expect(livre(entrada({ ...base, config: liberar(2), adultos: 4 }))).toBe(true);
        // liberação sem linha aberta pela recepção não cria vaga; outra data não vale
        expect(livre(entrada({ reservas: tres(), config: liberar(2) }))).toBe(false);
        expect(livre(entrada({ ...base, config: ativa({ linhasExtrasLiberadas: { '2026-12-11': { '20:00': 2 } } }) }))).toBe(false);
    });

    it('linha removida pela recepção também some para o público', () => {
        expect(livre(entrada({ reservas: [linha(0), linha(1)], linhasExtras: { '20:00': -1 } }))).toBe(false);
    });

    it('reserva temporária segura as linhas apenas enquanto pendente e no prazo', () => {
        const temp = mudancas => ({ data: DATA, horario: '20:00', posicoes: [0, 1, 2], estado: 'aguardando_pagamento', expiraEm: '2026-12-09T15:15:00Z', ...mudancas });
        const com = (t, agora = SP('2026-12-09T12:00:00')) => livre(entrada({ agora, reservasTemporarias: [t] }));
        expect(com(temp())).toBe(false);
        expect(com(temp(), SP('2026-12-09T12:15:00'))).toBe(true);
        for (const estado of ['expirada', 'cancelada', 'confirmada']) expect(com(temp({ estado }))).toBe(true);
        expect(com(temp({ horario: '21:00' }))).toBe(true);
    });
});

describe('falha fechada e privacidade', () => {
    const TEMP = { data: DATA, horario: '20:00', posicoes: [0], estado: 'aguardando_pagamento', expiraEm: '2026-12-09T15:15:00Z' };

    it.each([
        ['sem reservas', { reservas: undefined }],
        ['reserva nula', { reservas: [null] }],
        ['reserva vazia', { reservas: [{}] }],
        ['sem horários padrão', { horariosPadrao: [] }],
        ['horário interno inválido', { horariosPadrao: [...HORARIOS, '25:00'] }],
        ['horário interno repetido', { horariosPadrao: [...HORARIOS, '20:00'] }],
        ['horário público fora da grade', { horariosPadrao: HORARIOS.slice(1) }],
        ['sem linhas extras', { linhasExtras: undefined }],
        ['linha extra como texto', { linhasExtras: { '20:00': '1' } }],
        ['linha extra fracionada', { linhasExtras: { '20:00': 0.5 } }],
        ['linha extra fora do limite', { linhasExtras: { '20:00': -4 } }],
        ['linha extra em horário inválido', { linhasExtras: { 'x': 1 } }],
        ['configuração não carregada', { configCarregada: false }],
        ['semeadura desconhecida', { semeada: undefined }],
        ['sem bloqueios semanais', { bloqueiosSemanais: undefined }],
        ['dia da semana inválido', { bloqueiosSemanais: { 7: {} } }],
        ['bloqueio semanal sem horários', { bloqueiosSemanais: { 4: 3 } }],
        ['bloqueio semanal como texto', { bloqueiosSemanais: { 4: { '20:00': '2' } } }],
        ['bloqueio semanal negativo', { bloqueiosSemanais: { 4: { '20:00': -1 } } }],
        ['bloqueio semanal em horário inválido', { bloqueiosSemanais: { 4: { '8h': 1 } } }],
        ['sem temporárias', { reservasTemporarias: undefined }],
        ['relógio inválido', { agora: new Date('x') }],
        ['reserva sem identificador', { reservas: [linha(0, { id: '' })] }],
        ['reserva de outra data', { reservas: [linha(0, { data: '2026-12-11' })] }],
        ['reserva sem data', { reservas: [linha(0, { data: undefined })] }],
        ['reserva horário inválido', { reservas: [linha(0, { horario: '' })] }],
        ['reserva sem bloco original', { reservas: [linha(0, { originalBase: undefined })] }],
        ['reserva posição negativa', { reservas: [linha(0, { posicao: -1 })] }],
        ['reserva posição acima do limite', { reservas: [linha(0, { posicao: 50 })] }],
        ['reserva posição fracionada', { reservas: [linha(0, { posicao: 1.5 })] }],
        ['reserva adultos fracionados', { reservas: [linha(0, { paxs: 1.5 })] }],
        ['reserva crianças negativas', { reservas: [linha(0, { chd: -1 })] }],
        ['reserva sem nome (campo ausente)', { reservas: [linha(0, { nomes: undefined })] }],
        ['reserva bloqueio como texto', { reservas: [linha(0, { bloqueado: 'true' })] }],
        ['reserva somente hóspedes ausente', { reservas: [linha(0, { somenteHospedes: undefined })] }],
        ['reserva tipo desconhecido', { reservas: [linha(0, { tipo: 'vip' })] }],
        ['reserva cancelamento ausente', { reservas: [linha(0, { canceladoEm: undefined })] }],
        ['reserva cancelamento inválido', { reservas: [linha(0, { canceladoEm: 'ontem' })] }],
        ['duas donas na mesma linha', { reservas: [linha(0), linha(0, { id: 'outra' })] }],
        ['temporária de outra data', { reservasTemporarias: [{ ...TEMP, data: '2026-12-11' }] }],
        ['temporária sem horário', { reservasTemporarias: [{ ...TEMP, horario: undefined }] }],
        ['temporária sem posições', { reservasTemporarias: [{ ...TEMP, posicoes: [] }] }],
        ['temporária com posições repetidas', { reservasTemporarias: [{ ...TEMP, posicoes: [0, 0] }] }],
        ['temporária com posições separadas', { reservasTemporarias: [{ ...TEMP, posicoes: [0, 2] }] }],
        ['temporária com posição acima do limite', { reservasTemporarias: [{ ...TEMP, posicoes: [50] }] }],
        ['temporária com estado desconhecido', { reservasTemporarias: [{ ...TEMP, estado: 'paga' }] }],
        ['temporária sem expiração', { reservasTemporarias: [{ ...TEMP, expiraEm: undefined }] }],
        ['temporária com expiração sem fuso', { reservasTemporarias: [{ ...TEMP, expiraEm: '2026-12-09T15:15:00' }] }]
    ])('não vira vaga: %s', (_, mudanca) => {
        expect(consultar(entrada(mudanca))).toMatchObject({ situacao: 'indisponivel', horarios: [] });
    });

    it('os registros bem formados de referência são aceitos', () => {
        expect(consultar(entrada({ reservas: [linha(0)], reservasTemporarias: [TEMP] })).situacao).toBe('ok');
        expect(consultar(entrada({ semeada: true, bloqueiosSemanais: undefined })).situacao).toBe('ok');
    });

    it.each([['ausente', undefined], ['nula', null], ['texto', 'x']])('entrada %s não quebra nem oferece vaga', (_, e) => {
        expect(consultar(e)).toEqual({ situacao: 'indisponivel', data: null, horarios: [], garantida: false });
        expect(planejar(e, '20:00').posicoes).toBeNull();
    });

    it('linha sem nome e sem bloqueio fica livre só se não tiver pessoas', () => {
        const residuo = mudancas => [0, 1, 2].map(p => linha(p, { nomes: '', paxs: 0, ...mudancas }));
        expect(livre(entrada({ reservas: residuo() }))).toBe(true);        // bloqueio desfeito
        expect(livre(entrada({ reservas: residuo({ paxs: 2 }) }))).toBe(false);
        expect(livre(entrada({ reservas: residuo({ chd: 1 }) }))).toBe(false);
        expect(livre(entrada({ reservas: residuo({ paxs: 2, canceladoEm: '2026-12-01T00:00:00Z' }) }))).toBe(true);
    });

    it('não devolve dados de outras reservas nem altera a entrada', () => {
        const reservas = [linha(0, { nomes: 'SIGILO-NOME', whatsapp: 'SIGILO-FONE', obs: 'SIGILO-OBS', apto: 'SIGILO-APTO' })];
        const e = entrada({ reservas });
        const antes = JSON.stringify(e);
        const resposta = consultar(e);
        expect(JSON.stringify(resposta)).not.toMatch(/SIGILO|posic|linha/i);
        expect(Object.keys(resposta.horarios[0])).toEqual(['horario', 'disponivel']);
        expect(JSON.stringify(e)).toBe(antes);
    });
});
