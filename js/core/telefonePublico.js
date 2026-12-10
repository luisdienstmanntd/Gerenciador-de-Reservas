/**
 * Telefone da reserva pública, normalizado em E.164 (ex.: +5554999991234).
 * Não altera as regras do sistema interno, que continuam aceitando só número brasileiro.
 *
 * Sem "+" ou "00", o número é tratado como brasileiro: a página deve pedir o código do
 * país a estrangeiros. A validação internacional confere apenas o formato E.164, não se
 * o código do país existe nem se o número está no WhatsApp.
 */
import { identificarDDD } from './bi.js';
import { formatarTelefone } from '../features/reservas/validators.js';

/** @returns {string|null} número em E.164, ou null se inválido */
export function normalizarTelefoneE164(valor) {
    if (typeof valor !== 'string') return null;
    const texto = valor.trim();
    if (!/^\+?[\d\s().-]+$/.test(texto)) return null;
    let digitos = texto.replace(/\D/g, '');
    const internacional = texto.startsWith('+') || texto.startsWith('00');
    if (internacional) {
        if (!texto.startsWith('+')) digitos = digitos.slice(2);
        if (!digitos.startsWith('55')) return /^[1-9]\d{7,14}$/.test(digitos) ? '+' + digitos : null;
        digitos = digitos.slice(2); // o restante precisa ser DDD e número (conferido abaixo)
    } else if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
        digitos = digitos.slice(2);
    } else if (/^0\d{10,11}$/.test(digitos)) {
        digitos = digitos.slice(1);
    }
    return identificarDDD('+55' + digitos).situacao === 'valido' ? '+55' + digitos : null;
}

/**
 * Como gravar no cadastro interno. Brasileiro volta à máscara usada pela recepção (a busca
 * de hóspede compara o texto). Estrangeiro fica em E.164 e `compativelInterno: false`:
 * a tela interna atual recusa esse número ao salvar.
 */
export function telefoneParaCadastroInterno(e164) {
    const brasileiro = typeof e164 === 'string' && e164.startsWith('+55');
    // Mesmo mascarador da tela, para o texto coincidir com o que a recepção digita.
    const texto = brasileiro ? formatarTelefone(e164.slice(3)) : e164;
    return { telefone: texto, compativelInterno: brasileiro };
}
