// S2.5, revisão E2-01..E2-04 — CONTRATOS TÉCNICOS HOMOLOGADOS para o que a EEP não descreve (mecanismo E-07, objetos
// legados preservados, funções de apoio, service_role). Fonte: o TEXTO das 37 migrations integradas e os relatórios
// homologados citados em cada bloco. Nada aqui é lido do catálogo observado. Contrato homologado não é conformidade
// com a EEP: detecta desvio em relação ao que foi integrado (todo item traz `fundamento`).
import {readFileSync} from 'node:fs';

const DIR = new URL('../../supabase/migrations/', import.meta.url);

// ---- funções: última definição de cada (nome, nº de parâmetros de entrada) no texto das migrations
function parametros(s, i) {
    let n = 0, fim = i;
    for (; fim < s.length; fim++) { if (s[fim] === '(') n++; else if (s[fim] === ')' && --n === 0) break; }
    const lista = []; let nivel = 0, atual = '';
    for (const ch of s.slice(i + 1, fim)) {
        if (ch === '(') nivel++; else if (ch === ')') nivel--;
        if (ch === ',' && !nivel) { lista.push(atual); atual = ''; } else atual += ch;
    }
    lista.push(atual);
    return {entrada: lista.map(x => x.trim()).filter(x => x && !/^out\s/i.test(x)).length, saida: lista.some(x => /^\s*out\s/i.test(x)), fim};
}

export function funcoesDasMigrations(arquivos) {
    const mapa = new Map();
    for (const arquivo of arquivos) {
        const s = readFileSync(new URL(arquivo, DIR), 'utf8').replace(/\r\n/g, '\n');
        const re = /^\s*create\s+(?:or\s+replace\s+)?function\s+([a-z0-9_."]+)\s*\(/gim;
        for (let m; (m = re.exec(s));) {
            const nome = m[1].includes('.') ? m[1] : `public.${m[1]}`;
            const p = parametros(s, m.index + m[0].length - 1);
            const resto = s.slice(p.fim + 1);
            const abre = /\$[a-z_]*\$/i.exec(resto);
            const fecha = resto.indexOf(abre[0], abre.index + abre[0].length);
            const corpo = resto.slice(abre.index + abre[0].length, fecha);
            const opcoes = (resto.slice(0, abre.index) + resto.slice(fecha + abre[0].length).split(';')[0]).replace(/--.*$/gm, ' ');
            const ret = /\breturns\s+([a-z_][a-z0-9_. ]*?)(?=\s+(?:language|immutable|stable|volatile|security|set|as|strict)\b|\s*$)/i.exec(opcoes)?.[1].trim().toLowerCase();
            mapa.set(`${nome}/${p.entrada}`, {
                arquivo, corpo, ret: ret ?? (p.saida ? 'record' : null),
                definer: /\bsecurity\s+definer\b/i.test(opcoes),
                vol: /\b(immutable|stable)\b/i.exec(opcoes)?.[1].toLowerCase() ?? 'volatile',
                searchPathVazio: /\bset\s+search_path\s*(?:=|to)\s*''/i.test(opcoes)
            });
        }
    }
    // Único ALTER FUNCTION da cadeia (20261216110000, S2.4).
    const s = mapa.get('public.set_atualizado_em/0');
    if (s) s.searchPathVazio = true;
    return mapa;
}

// ---- gatilhos do mecanismo E-07 (20261220100000..100200, S2.4b homologada)
const ENTIDADES = {reservas: 'id', hospedes: 'id', config_dia: 'data', config_sistema: 'id', horarios_servico: 'horario', mesas: 'identificador', notificacoes: 'id'};
const t = (esquema, tabela, nome, momento, eventos, nivel, funcao, args = [], o = {}) =>
    ({esquema, tabela, nome, momento, eventos: [...eventos].sort(), nivel, funcao_esquema: 'aud_interno', funcao, args, colunas: [], diferivel: false, diferido: false, ...o});
const captura = (tabela, nome, eventos, o) => t('public', tabela, nome, 'after', eventos, 'row', 'capturar', [tabela, ENTIDADES[tabela]], o);

export const GATILHOS_AUDITORIA = [
    ...['reservas', 'hospedes', 'config_dia', 'config_sistema', 'mesas'].map(e => captura(e, `zz_aud_${e}`, ['insert', 'update', 'delete'])),
    captura('horarios_servico', 'zz_aud_horarios', ['insert', 'update', 'delete']),
    captura('notificacoes', 'zz_aud_notif_ins', ['insert']),
    captura('notificacoes', 'zz_aud_notif_res', ['update'], {colunas: ['resolvido_em', 'resolvido_por', 'resolvido_por_id']}),
    captura('notificacoes', 'zz_aud_notif_del', ['delete']),
    ...Object.entries(ENTIDADES).flatMap(([e, chave]) => [
        t('public', e, 'zz_aud_trunc', 'before', ['truncate'], 'statement', 'proibir_truncate'),
        t('public', e, 'zz_aud_chave', 'before', ['update'], 'row', 'proibir_mudanca_chave', [chave], {colunas: [chave]})]),
    t('aud_interno', 'ledger', 'zz_aud_guarda_del', 'before', ['delete'], 'row', 'guardar_ledger'),
    t('aud_interno', 'ledger', 'zz_aud_guarda_trunc', 'before', ['truncate'], 'statement', 'guardar_ledger'),
    t('aud_interno', 'ledger', 'zz_aud_verifica_entidade', 'after', ['insert', 'update'], 'row', 'verificar_entidade', [], {diferivel: true, diferido: true}),
    t('public', 'reservas_log', 'zz_aud_verifica_log', 'after', ['insert'], 'row', 'verificar_log', [], {diferivel: true, diferido: true})
];

// ---- gatilhos legados preservados (20260709133321, 20260710160000, 20261021005822; preservação: D4)
const legado = (tabela, nome, eventos, funcao) => ({esquema: 'public', tabela, nome, momento: 'before', eventos, nivel: 'row', funcao_esquema: 'public', funcao, args: [], colunas: [], diferivel: false, diferido: false});
export const GATILHOS_LEGADOS = [
    legado('notificacoes', 'trg_identificar_evento_notificacao', ['insert', 'update'], 'identificar_evento_notificacao'),
    legado('reservas', 'trg_reservas_atualizado_em', ['update'], 'set_atualizado_em'),
    legado('config_sistema', 'trg_config_sistema_atualizado_em', ['update'], 'set_atualizado_em')
];

export function diferencasGatilho(c, o) {
    const dif = ['momento', 'nivel', 'funcao_esquema', 'funcao', 'diferivel', 'diferido'].filter(k => c[k] !== o[k]);
    for (const k of ['eventos', 'colunas', 'args']) if (JSON.stringify(c[k]) !== JSON.stringify(o[k])) dif.push(k);
    if (o.ativo !== 'O') dif.push('desativado');
    if (o.com_condicao) dif.push('condicao');
    return dif;
}

// ---- índices, CHECKs e colunas fora da EEP (materializados em eep_ref para o PostgreSQL normalizar as expressões)
const ix = (nome, tabela, colunas, o = {}) => ({nome, tabela, colunas, unico: false, onde: null, ...o});
export const INDICES_CONTRATO = [
    ix('reservas_log_transacao_entidade_idx', 'reservas_log', 'transacao, entidade, entidade_id'),       // S2.4b
    ix('reservas_log_transacao_operacao_idx', 'reservas_log', 'transacao, operacao_id'),                 // S2.4b
    ix('notificacoes_reserva_unica', 'notificacoes', 'evento_reserva_id', {unico: true, onde: 'evento_reserva_id is not null'}),
    ix('reservas_posicao_ativa_unica', 'reservas', 'data, original_base, posicao', {unico: true,
        onde: 'cancelado_em is null and not fora_grade_roomservice and not conflito_posicao_legado and (hospede_id is not null or bloqueado or somente_hospedes)'}),
    ix('idx_logs_reserva', 'reservas_log', 'reserva_id'),
    ix('idx_logs_criado_em', 'reservas_log', 'criado_em desc'),
    ix('idx_logs_usuario', 'reservas_log', 'usuario'),
    ix('idx_logs_acao_criado_em', 'reservas_log', 'acao, criado_em desc'),
    ix('idx_logs_data_depois', 'reservas_log', `(dados_depois->>'data')`),
    ix('idx_logs_data_antes', 'reservas_log', `(dados_antes->>'data')`)
];
export const CHECKS_CONTRATO = [ // S2.3c (20261215130000)
    {nome: 'reservas_natureza_hospede_check', tabela: 'reservas', expr: `(natureza = 'reserva') = (hospede_id is not null)`},
    {nome: 'reservas_linha_sem_cliente_check', tabela: 'reservas', expr: `natureza <> 'linha_sem_cliente' or (not bloqueado and not somente_hospedes)`}
];
export const COLUNAS_LEGADAS = { // 20261021005822
    'notificacoes.evento_reserva_id': {tipo: 'uuid', nulo: true, padrao: null},
    'reservas.conflito_posicao_legado': {tipo: 'boolean', nulo: false, padrao: 'false'}
};

// Sobrecargas legadas e funções de apoio de `public` fora do inventário da EEP: nenhuma tem EXECUTE de API.
export const APOIO = ['public.grade_bloco/2', 'public.perfil_ve_notificacao/2', 'public.identificar_evento_notificacao/0', 'public.marcar_notificacao_lida/2', 'public.set_atualizado_em/0'];

// ---- service_role: contrato homologado na S2.4 (20261216110000 e relatório S2.4 §3, incl. H06). A EEP não o fixa (L-03).
export const SERVICE_ROLE = {
    select: ['config_dia', 'config_sistema', 'horarios_servico', 'mesas'],
    execute: ['F09'],   // dia_operacional
    esquema: {usage: true, create: false}
};
