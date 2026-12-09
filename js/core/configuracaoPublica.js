/**
 * Configuração das reservas feitas pelo público (futura API).
 *
 * Único lugar com os valores comerciais aprovados pelo proprietário (RO-01 a RO-08).
 * Futuramente esta configuração será administrada; quem a ler deve validá-la antes.
 * Módulo puro. Não guarde credenciais aqui: o arquivo é público.
 */

export const FUSO_REFERENCIA = 'America/Sao_Paulo';

export const CONFIGURACAO_PUBLICA_PADRAO = Object.freeze({
    ativo: false,                       // ligar as reservas públicas é decisão explícita
    horarios: Object.freeze(['20:00', '20:30', '21:00', '21:30', '22:00', '22:30', '23:00']),
    antecedenciaMinimaMinutos: 120,
    antecedenciaMaximaDias: 30,
    maximoPessoas: 4,                   // adultos + crianças; acima disso, atendimento manual
    sinalCentavos: 20000,               // por reserva, não por pessoa
    prazoPagamentoMinutos: 15,
    linhasExtrasLiberadas: Object.freeze({}) // { 'AAAA-MM-DD': { 'HH:MM': quantidade } }
});

export const ehHorario = h => typeof h === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(h);

export function ehData(d) {
    if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    const t = Date.parse(d + 'T00:00:00Z');
    return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
}

export const ehObjeto = v => v !== null && typeof v === 'object' && !Array.isArray(v);

const inteiroEntre = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

/** @returns {string[]} nomes dos campos inválidos ou desconhecidos; vazio se válida */
export function validarConfiguracaoPublica(config) {
    if (!ehObjeto(config)) return ['configuracao'];
    const regras = {
        ativo: v => typeof v === 'boolean',
        horarios: v => Array.isArray(v) && v.length > 0 && v.every(ehHorario) && new Set(v).size === v.length,
        antecedenciaMinimaMinutos: v => inteiroEntre(v, 0, 43200),
        antecedenciaMaximaDias: v => inteiroEntre(v, 0, 365),
        maximoPessoas: v => inteiroEntre(v, 1, 20),
        sinalCentavos: v => inteiroEntre(v, 1, 10000000),
        prazoPagamentoMinutos: v => inteiroEntre(v, 1, 1440),
        linhasExtrasLiberadas: v => ehObjeto(v) && Object.entries(v).every(([data, porHorario]) =>
            ehData(data) && ehObjeto(porHorario) && Object.entries(porHorario).every(
                ([horario, n]) => ehHorario(horario) && inteiroEntre(n, 0, 20)))
    };
    const invalidos = Object.keys(regras).filter(campo => !regras[campo](config[campo]));
    return invalidos.concat(Object.keys(config).filter(campo => !(campo in regras)));
}
