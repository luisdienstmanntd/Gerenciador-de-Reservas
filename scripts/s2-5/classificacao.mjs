// S2.5 — classificação dos itens do comparador (escrita DEPOIS da observação; separada da especificação e do comparador).
// Regra de falha fechada: item não conforme sem regra recebe SEM_CLASSIFICACAO, e a execução e os testes falham.
export const CLASSES = {
    A: 'Conforme', B: 'Defeito de implementação', C: 'Implementação pendente de autorização',
    D: 'Divergência formalmente ratificada', E: 'Estrutura legada temporariamente preservada',
    F: 'Dependência do ambiente hospedado', G: 'Lacuna de especificação ou decisão', H: 'Evidência insuficiente'
};
export const GRUPOS = {
    bloqueador: 'Bloqueador real', pendencia: 'Pendência prevista', ressalva: 'Ressalva aceita',
    opcional: 'Melhoria opcional', decisao: 'Decisão do proprietário', nenhum: '—'
};

const r = (teste, classe, criticidade, grupo, impacto, acao, dependencias = '—') =>
    ({teste, classe, criticidade, grupo, impacto, acao, dependencias});
const id = (...ids) => i => ids.includes(i.id);
const re = x => i => x.test(i.id);
const so = (i, ...d) => Array.isArray(i.observado?.diferencas) && i.observado.diferencas.every(x => d.includes(x));

const aus = (i) => i.veredito === 'ausente';
const difs = (i, ...d) => JSON.stringify(i.observado?.diferencas) === JSON.stringify(d);
const PERFIS_4 = "(public.perfil_atual() = ANY (ARRAY['recepcao'::text, 'osteria'::text, 'financeiro'::text, 'gerencia'::text]))";
const PERFIS_3 = "(public.perfil_atual() = ANY (ARRAY['recepcao'::text, 'osteria'::text, 'gerencia'::text]))";
const PAGAMENTO = "CHECK (((pagamento = ANY (ARRAY['pago'::text, 'pendente'::text, 'direto'::text])) OR (pagamento IS NULL)))";
const politicas = (i, esperado) => JSON.stringify((i.observado ?? []).map(p => [p.nome, p.papeis.join(), p.qual])) === JSON.stringify(esperado);

const NOME = 'Nome técnico diferente, permitido pela delegação S2-D10 e homologado; atributos restantes verificados pelo comparador.';

export const REGRAS = [
    // ---- B
    r(i => i.id === 'CHK:reservas:7' && aus(i), 'B', 'media', 'nenhum',
        'A equivalência fora_grade_roomservice = coalesce(tipo_cliente=\'roomservice\', false) (§3) depende só do gatilho F02; não há CHECK de último recurso. Adiada na S2.3b para a fatia do G02 e não criada depois.',
        'Criar a CHECK numa migration futura autorizada, com verificação prévia dos dados.', 'G02/F02 (implementados)'),
    // ---- equivalências provadas (ver provas em executar.mjs)
    r(i => (i.id === 'CHK:reservas:3' && aus(i)) || (i.id === 'CHK:reservas:extra:reservas_pagamento_check' && i.observado === PAGAMENTO), 'A', 'nenhuma', 'nenhum',
        'Mesma restrição com os termos do OR em ordem inversa (prova P1).', 'Nenhuma.'),
    r(i => i.id === 'POL:sinais_realtime' && politicas(i, [['leitura_perfis_ativos', 'authenticated', PERFIS_4]]), 'A', 'nenhuma', 'nenhum',
        'Os quatro perfis listados são todo o domínio de perfil_atual(); equivale a "is not null" (prova P2).', 'Nenhuma.'),
    r(i => i.id === 'TRG:G02' && difs(i, 'colunas'), 'A', 'nenhuma', 'nenhum',
        'Dispara em qualquer UPDATE e decide internamente; cobre o que §6.7 pede (BEFORE INSERT/UPDATE) e rejeita alteração direta de tipo_cliente.', 'Nenhuma.'),
    // ---- G
    r(i => /^POL:(mesas|config_dia|config_sistema|horarios_servico)$/.test(i.id) &&
        politicas(i, [['leitura_perfis_operacionais', 'authenticated', PERFIS_3], ['leitura_servico', 'service_role', 'true']]), 'G', 'media', 'decisao',
        'A EEP se contradiz (§3.3 × §8.3) sobre a leitura do financeiro; o banco segue a matriz §8.3 (mais restritiva). Há ainda a política leitura_servico para service_role.',
        'Proprietário decidir qual texto prevalece; manter o comportamento atual até lá.', 'L-11'),
    r(re(/^LAC:/), 'G', 'baixa', 'decisao', 'Ponto não verificável na EEP.', 'Resolver por emenda revisada ou registrar como aceito.'),
    // ---- D
    r(i => i.id === 'FUN:F19' && so(i, 'security'), 'D', 'baixa', 'ressalva',
        'SECURITY DEFINER com isolamento do ledger e privilégios mínimos (ratificação D1).', 'Manter; confirmar proprietário efetivo no hospedado (D2).', 'D1, D2'),
    r(i => i.id === 'AUD:F19-definer' && i.observado.join() === 'verificar_entidade: definer,verificar_log: definer', 'D', 'baixa', 'ressalva', 'Idem FUN:F19 (D1).', 'Manter.', 'D1'),
    r(i => /^FUN:F(01|15|16|17|30|38)$/.test(i.id) && so(i, 'nome'), 'D', 'nenhuma', 'ressalva', NOME, 'Nenhuma.', 'S2-D10'),
    r(i => /^TRG:G(01:\w+|06|07|08|11|12|13)$/.test(i.id) && so(i, 'nome-da-funcao'), 'D', 'nenhuma', 'ressalva', NOME, 'Nenhuma.', 'S2-D10'),
    r(i => /^TRG:G10:/.test(i.id) && aus(i), 'D', 'baixa', 'ressalva',
        'G10 realizado por mecanismo equivalente (E-07): captura AFTER ROW em ledger por transação mais verificação diferida; homologado na S2.4b (50/50).', 'Nenhuma.', 'E-07, S2.4b'),
    r(re(/^TRG:extra:(aud_interno\.ledger|public\.\w+)\.zz_aud_/), 'D', 'nenhuma', 'ressalva', 'Gatilho do mecanismo de auditoria E-07 (S2.4b).', 'Nenhuma.', 'S2.4b'),
    r(re(/^IDX:extra:reservas_log_transacao_/), 'D', 'nenhuma', 'ressalva', 'Índice de apoio da verificação de auditoria (S2.4b).', 'Nenhuma.', 'S2.4b'),
    r(re(/^CHK:reservas:extra:reservas_(linha_sem_cliente|natureza_hospede)_check$/), 'D', 'baixa', 'ressalva',
        'Restrição mais estrita que a EEP, documentada na S2.3c: hóspede só em reserva real; linha sem cliente sem bloqueio.',
        'Manter; F25/F36 não podem gravar hospede_id em bloqueios ou linhas vazias.', 'S2.3c'),
    r(i => /^FUN:extra:(grade_bloco|perfil_ve_notificacao)\(/.test(i.id) && !i.observado.exec_public, 'D', 'nenhuma', 'ressalva', 'Função de apoio sem execução direta indevida.', 'Nenhuma.'),
    // ---- E
    r(id('IDX:extra:notificacoes_reserva_unica'), 'E', 'alta', 'bloqueador',
        'Permite uma única notificação por reserva: bloqueia o G09 (no_show depois de nova_reserva) e as notificações da futura F11b.',
        'Obter autorização específica para neutralizar o índice e o gatilho legado antes da F11b (D4 preserva o legado até lá).', 'D4, G09, F11b'),
    r(id('TRG:extra:public.notificacoes.trg_identificar_evento_notificacao', 'COL:notificacoes.evento_reserva_id'), 'E', 'alta', 'bloqueador',
        'Parte do mesmo legado de unicidade de notificação.', 'Tratar junto com IDX:extra:notificacoes_reserva_unica.', 'D4'),
    r(re(/^FUN:extra:identificar_evento_notificacao\(/), 'E', 'alta', 'bloqueador', 'Função do gatilho legado de notificação.', 'Tratar junto com o índice legado.', 'D4'),
    r(i => i.id === 'FUN:F05' && difs(i, 'sobrecargas'), 'E', 'baixa', 'ressalva', 'Sobrecarga legada marcar_notificacao_lida(uuid,text) sem EXECUTE para a API.', 'Remover na fatia de limpeza autorizada.', 'D4'),
    r(id('IDX:extra:reservas_posicao_ativa_unica', 'COL:reservas.conflito_posicao_legado'), 'E', 'baixa', 'ressalva',
        'Coexistência com I01 preservada (S2-D25).', 'Remover só com autorização expressa.', 'D4, S2-D25'),
    r(re(/^IDX:extra:idx_logs_/), 'E', 'baixa', 'opcional', 'Índices legados do histórico; custo de escrita, sem efeito sobre regras.', 'Avaliar na limpeza autorizada.', 'D4'),
    r(re(/^FUN:extra:set_atualizado_em\(|^TRG:extra:public\.(reservas|config_sistema)\.trg_(reservas|config_sistema)_atualizado_em$/), 'E', 'baixa', 'opcional',
        'Gatilho legado redundante com G01.', 'Remover na limpeza autorizada.', 'D4'),
    // ---- C
    r(i => i.id === 'FUN:F04' && difs(i, 'security', 'execute') && i.observado.exec.length === 0, 'C', 'media', 'pendencia', 'F04 segue a versão legada (invoker, sem EXECUTE): a API não consegue limpar o histórico.',
        'Implementar com auditoria na fatia de histórico/sessões.', 'F19/F31'),
    r(i => /^FUN:F(11b|12|13|14[a-d]|2\d|34|35|36|37|41)$/.test(i.id) && aus(i), 'C', 'media', 'pendencia', 'Fluxo ainda sem função de escrita.', 'Implementar conforme o plano de fatias, com autorização.', 'F19/F31'),
    r(i => i.id === 'TRG:G09' && aus(i), 'C', 'alta', 'bloqueador', 'G09 não criado: o legado de unicidade de notificação impede o segundo evento por reserva.',
        'Criar após autorização sobre o legado.', 'IDX:extra:notificacoes_reserva_unica'),
    r(re(/^VIS:V0[14]:/), 'C', 'media', 'pendencia',
        'V01/V04 mantêm colunas legadas (inclui dados pessoais) e não têm SELECT para nenhum papel de API.', 'Redefinir quando E-01 (Power BI) for decidido.', 'E-01'),
    r(i => i.id === 'ROL:bi_leitura' && aus(i), 'C', 'media', 'decisao', 'Papel do Power BI inexistente.', 'Depende de E-01.', 'E-01'),
    r(i => i.id === 'ROL:api_servidor' && aus(i), 'C', 'baixa', 'pendencia', 'Papel do servidor de API inexistente.', 'Criar na etapa F4/F5a.', 'F4/F5a'),
    // ---- F
    r(i => /^PRV:\w+:service_role$/.test(i.id) && i.veredito === 'nao_verificavel', 'F', 'media', 'pendencia',
        'Os privilégios de service_role dependem dos padrões da plataforma; a EEP não os fixa na matriz (L-03).', 'Verificar no hospedado em etapa autorizada.', 'E-15, D2')
];

// Itens que o comparador local não alcança; declarados, sem resultado observado.
export const ITENS_AMBIENTE = [
    ['AMB:proprietario-F19', 'Proprietário efetivo das funções SECURITY DEFINER e do schema aud_interno no banco hospedado', 'D2', 'media'],
    ['AMB:default-privileges', 'Privilégios padrão reais da plataforma (aqui simulados) e papéis gerenciados', 'E-15', 'media'],
    ['AMB:realtime', 'Entrega efetiva pelo Realtime (publicação conferida localmente; transporte não)', '§9', 'baixa'],
    ['AMB:versao-pg', 'Versão e extensões do PostgreSQL hospedado (local: 17)', 'E-15', 'baixa']
].map(([i, objeto, ref, criticidade]) => ({
    id: i, categoria: 'ambiente', objeto, requisito: ref, secao: ref, aceite: 'verificação somente leitura autorizada',
    esperado: 'propriedade confirmada no ambiente hospedado', observado: null, veredito: 'nao_verificavel', evidencia: 'não observável localmente',
    classe: 'F', criticidade, grupo: 'pendencia', impacto: 'Conformidade local não comprova o ambiente hospedado.',
    dependencias: ref, acao: 'Incluir na etapa autorizada de verificação do hospedado.'
}));

export function classificar(itens) {
    return itens.map(i => {
        if (i.veredito === 'conforme')
            return {...i, classe: 'A', criticidade: 'nenhuma', grupo: 'nenhum', impacto: '—', dependencias: '—', acao: 'Nenhuma.'};
        const regras = REGRAS.filter(x => x.teste(i));
        if (regras.length === 0)
            return {...i, classe: 'SEM_CLASSIFICACAO', criticidade: 'alta', grupo: 'nenhum', impacto: '?', dependencias: '?', acao: '?'};
        const {teste, ...c} = regras[0];
        return {...i, ...c, aceite: i.aceite === '—' && c.classe !== 'A' ? `test:s2-5 — item ${i.id} conforme` : i.aceite};
    });
}
