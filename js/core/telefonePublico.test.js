import { describe, it, expect } from 'vitest';
import { normalizarTelefoneE164 as e164, telefoneParaCadastroInterno as interno } from './telefonePublico.js';
import { validarTelefone, formatarTelefone } from '../features/reservas/validators.js';

describe('telefone público em E.164', () => {
    it.each([
        ['(54) 99999-1234', '+5554999991234'], ['54 99999 1234', '+5554999991234'], ['+55 (54) 99999-1234', '+5554999991234'],
        ['0055 54 99999-1234', '+5554999991234'], ['5554999991234', '+5554999991234'], ['054 99999-1234', '+5554999991234'],
        ['(54) 3222-1234', '+555432221234'], ['(55) 99999-1234', '+5555999991234'],
        ['+1 (415) 555-2671', '+14155552671'], ['+54 9 11 2345-6789', '+5491123456789'], ['00 351 912 345 678', '+351912345678'],
        ['+598 99 123 456', '+59899123456']
    ])('%s → %s', (digitado, esperado) => {
        expect(e164(digitado)).toBe(esperado);
    });

    it.each([
        '', '123', '99999-1234', '(00) 99999-1234', '+55 54 999', '+55 5554 99999-1234', '+0 123 456 789',
        '+1234567', '+1234567890123456', '++14155552671', '+1 415 555 2671 ramal 2', '54999991234a'
    ])('recusa "%s"', digitado => {
        expect(e164(digitado)).toBeNull();
    });

    it('recusa o que não é texto', () => {
        for (const v of [undefined, null, 54999991234]) expect(e164(v)).toBeNull();
    });

    it('volta à máscara interna para números brasileiros', () => {
        for (const digitos of ['54999991234', '5432221234']) {
            const { telefone, compativelInterno } = interno('+55' + digitos);
            expect(telefone).toBe(formatarTelefone(digitos));
            expect(compativelInterno && validarTelefone(telefone)).toBe(true);
        }
    });

    it('marca o estrangeiro como incompatível com a tela interna, que continua inalterada', () => {
        expect(interno('+14155552671')).toEqual({ telefone: '+14155552671', compativelInterno: false });
        expect(validarTelefone('+14155552671')).toBe(false);
    });
});
