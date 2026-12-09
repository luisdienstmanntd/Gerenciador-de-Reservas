import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bloqueiosSemanaisPendentes, disponibilidadePorHorario, linhasDoHorario } from './disponibilidade.js';

const horariosPadrao = ['20:00', '20:30'];

describe('módulo puro de disponibilidade', () => {
    it('não importa nada nem usa banco, tela ou relógio', () => {
        const codigo = readFileSync('js/core/disponibilidade.js', 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
        expect(codigo).not.toMatch(/\bimport\b|\bdocument\b|\bwindow\b|\blocalStorage\b|Date\.now|new Date\(\)/);
    });

    it('para uma reserva nova, sem identificador, conta todas as linhas ocupadas', () => {
        const reservas = [0, 1, 2].map(posicao => ({ nomes: 'OUTRO', originalBase: '20:00', posicao }));
        expect(disponibilidadePorHorario({ reservas, horariosPadrao })).toEqual([
            { horario: '20:00', disponivel: false },
            { horario: '20:30', disponivel: true },
        ]);
    });

    it('conta linhas por tipo de horário e extras do dia', () => {
        expect(linhasDoHorario('20:00', horariosPadrao)).toBe(3);
        expect(linhasDoHorario('19:00', horariosPadrao)).toBe(1);
        expect(linhasDoHorario('20:00', horariosPadrao, { '20:00': -1 })).toBe(2);
    });

    it('decide os bloqueios pendentes pela data de hoje informada', () => {
        const entrada = { bloqueiosSemanais: { 5: { '20:00': 2 } }, data: '2027-07-09', semeada: false, configCarregada: true };
        expect(bloqueiosSemanaisPendentes({ ...entrada, hoje: '2027-07-09' })).toEqual({ '20:00': 2 });
        expect(bloqueiosSemanaisPendentes({ ...entrada, hoje: '2027-07-10' })).toEqual({});
    });
});
