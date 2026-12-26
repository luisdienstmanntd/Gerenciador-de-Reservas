// S2.5 — equivalências de NOME, declaradas DEPOIS da observação (não fazem parte da especificação esperada).
// A delegação S2-D10 permite nomes técnicos diferentes; a correspondência foi conferida pelo corpo da função e pelo
// identificador Gnn presente no nome do gatilho. O comparador continua verificando assinatura, security, volatilidade,
// search_path e EXECUTE contra a EEP, e marca a diferença de nome para classificação.
export const EQUIVALENCIAS = {
    F01: ['controle_versao_atualizacao'],
    F15: ['verificar_linhas_grade'],
    F16: ['proteger_reserva_real'],
    F17: ['proibir_alteracao_log'],
    F30: ['f30_adquirir_travas', 'f30_travar_reserva'],
    F38: ['emitir_sinal_realtime']
};
