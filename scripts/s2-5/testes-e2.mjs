// S2.5, revisão corretiva E2-01..E2-04: cada mutação (banco descartável, transação desfeita) precisa ser SINALIZADA,
// isto é, produzir ao menos um item novo ou alterado sem classificação. Os casos "equivalente" não podem sinalizar.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {reconstruir, encerrar, verificarIntegridade} from './reconstruir.mjs';
import {colunasBase, comparacaoClassificada} from './executar.mjs';

let banco, baseline, original;
const chave = i => JSON.stringify([i.veredito, i.observado, i.classe]);

before(async () => {
    const integridade = verificarIntegridade();
    assert.equal(integridade.ok, true, JSON.stringify(integridade));
    baseline = await colunasBase(integridade.arquivos);
    banco = await reconstruir(integridade.arquivos, 's2-5-e2');
    original = await comparacaoClassificada(banco.c, baseline);
});
after(async () => { if (banco) await encerrar(banco); });

async function mutar(sql) {
    const itens = await comparacaoClassificada(banco.c, baseline, sql);
    const antes = new Map(original.map(i => [i.id, i]));
    return {itens, sinalizados: itens.filter(i => i.classe === 'SEM_CLASSIFICACAO' && (!antes.has(i.id) || chave(antes.get(i.id)) !== chave(i)))};
}
const sinaliza = (nome, ...sql) => test(nome, async () => {
    assert.ok((await mutar(sql)).sinalizados.length > 0, `mutação não sinalizada: ${sql.join('; ')}`);
});

// ---- E2-01: CHECK de pagamento
const VALORES = `array['pago','pendente','direto']`;
const pagamento = (expr, sufixo = '') => ['alter table public.reservas drop constraint reservas_pagamento_check',
    `alter table public.reservas add constraint reservas_pagamento_check check (${expr}) ${sufixo}`];
sinaliza('E2-01 CHECK de pagamento ausente', 'alter table public.reservas drop constraint reservas_pagamento_check');
sinaliza('E2-01 valores permitidos modificados', ...pagamento(`pagamento is null or pagamento = any(array['pago','pendente','direto','fiado'])`));
sinaliza('E2-01 CHECK enfraquecida', ...pagamento(`pagamento is null or pagamento = any(${VALORES}) or true`));
sinaliza('E2-01 NULL incompatível', ...pagamento(`pagamento is not null and pagamento = any(${VALORES})`));
sinaliza('E2-01 CHECK não validada', ...pagamento(`pagamento = any(${VALORES}) or pagamento is null`, 'not valid'));
test('E2-01 ordem lógica da EEP (equivalente) continua conforme, sem sinalização', async () => {
    const {itens, sinalizados} = await mutar(pagamento(`pagamento is null or pagamento = any(${VALORES})`));
    assert.deepEqual(sinalizados.map(i => i.id), []);
    assert.ok(itens.some(i => i.id.startsWith('CHK:reservas:') && i.esperado.includes('pagamento') && i.veredito === 'conforme'));
});

// ---- E2-02: nada é aceito só pelo nome
sinaliza('E2-02 gatilho adicional com prefixo zz_aud_',
    'create trigger zz_aud_intruso after insert on public.mesas for each row execute function aud_interno.capturar(\'mesas\', \'identificador\')');
sinaliza('E2-02 índice com nome reconhecido e outra estrutura', 'drop index public.reservas_log_transacao_operacao_idx',
    'create index reservas_log_transacao_operacao_idx on public.reservas_log (operacao_id)');
sinaliza('E2-02 índice legado com outra estrutura', 'drop index public.notificacoes_reserva_unica',
    'create index notificacoes_reserva_unica on public.notificacoes (evento_reserva_id)');
sinaliza('E2-02 CHECK reconhecida pelo nome, esvaziada', 'alter table public.reservas drop constraint reservas_linha_sem_cliente_check',
    'alter table public.reservas add constraint reservas_linha_sem_cliente_check check (true)');
sinaliza('E2-02 função auxiliar com assinatura inesperada',
    'create function public.grade_bloco(p int) returns int language sql as \'select 1\'', 'revoke all on function public.grade_bloco(int) from public');
sinaliza('E2-02 EXECUTE indevido em função auxiliar', 'grant execute on function public.perfil_ve_notificacao(text, text) to authenticated');
sinaliza('E2-02 corpo de função auxiliar alterado', `update pg_catalog.pg_proc set prosrc = prosrc || ' ' where proname = 'perfil_ve_notificacao'`);
sinaliza('E2-02 sobrecarga nova em F05', 'create function public.marcar_notificacao_lida(p uuid, n int) returns boolean language sql security definer set search_path = \'\' as \'select true\'');
sinaliza('E2-02 segunda função equivalente a F30 exposta', 'grant execute on function public.f30_travar_reserva(uuid, bigint, date[], text[], text[], boolean) to authenticated');
sinaliza('E2-02 EXECUTE em F30 (EEP §8.3: nenhum papel de API)', 'grant execute on function public.f30_adquirir_travas(date[], text[], uuid[], boolean, text[]) to authenticated');
sinaliza('E2-02 vista com dados pessoais exposta', 'grant select on public.vw_reservas_detalhado to authenticated');

// ---- E2-03: auditoria definitiva, atributo por atributo
const mesas = (quando) => ['drop trigger zz_aud_mesas on public.mesas', `create trigger zz_aud_mesas ${quando}`];
sinaliza('E2-03 captura com condição WHEN', ...mesas(`after insert or update or delete on public.mesas for each row when (false) execute function aud_interno.capturar('mesas', 'identificador')`));
sinaliza('E2-03 captura com argumentos trocados', ...mesas(`after insert or update or delete on public.mesas for each row execute function aud_interno.capturar('mesas', 'tipo')`));
sinaliza('E2-03 captura de UPDATE restrita a uma coluna', ...mesas(`after insert or delete or update of ativa on public.mesas for each row execute function aud_interno.capturar('mesas', 'identificador')`));
sinaliza('E2-03 resolução de notificação sem lista de colunas', 'drop trigger zz_aud_notif_res on public.notificacoes',
    `create trigger zz_aud_notif_res after update on public.notificacoes for each row execute function aud_interno.capturar('notificacoes', 'id')`);
sinaliza('E2-03 proteção TRUNCATE ausente', 'drop trigger zz_aud_trunc on public.hospedes');
sinaliza('E2-03 proteção TRUNCATE desativada', 'alter table public.hospedes disable trigger zz_aud_trunc');
sinaliza('E2-03 imutabilidade de chave sem a coluna', 'drop trigger zz_aud_chave on public.mesas',
    `create trigger zz_aud_chave before update of tipo on public.mesas for each row execute function aud_interno.proibir_mudanca_chave('identificador')`);
sinaliza('E2-03 proteção do ledger ausente', 'drop trigger zz_aud_guarda_del on aud_interno.ledger');
sinaliza('E2-03 verificação do ledger não diferida', 'drop trigger zz_aud_verifica_entidade on aud_interno.ledger',
    'create constraint trigger zz_aud_verifica_entidade after insert or update on aud_interno.ledger deferrable initially immediate for each row execute function aud_interno.verificar_entidade()');
sinaliza('E2-03 verificação de reservas_log ausente', 'drop trigger zz_aud_verifica_log on public.reservas_log');
sinaliza('E2-03 corpo da captura alterado', `update pg_catalog.pg_proc set prosrc = 'begin return null; end' where proname = 'capturar'`);
sinaliza('E2-03 corpo da proteção do log alterado', `update pg_catalog.pg_proc set prosrc = 'begin return null; end' where proname = 'proibir_alteracao_log'`);
sinaliza('E2-03 F31 sem SECURITY DEFINER', `update pg_catalog.pg_proc set prosecdef = not prosecdef where proname = 'registrar_auditoria'`);
sinaliza('E2-03 função interna nova', 'create function aud_interno.atalho() returns void language sql as \'select 1\'', 'revoke all on function aud_interno.atalho() from public');

// ---- E2-04: service_role
sinaliza('E2-04 SELECT indevido em tabela fechada', 'grant select on public.reservas to service_role');
sinaliza('E2-04 escrita indevida', 'grant insert on public.mesas to service_role');
sinaliza('E2-04 sinais_realtime (H06 da S2.4)', 'grant select on public.sinais_realtime to service_role');
sinaliza('E2-04 EXECUTE indevido', 'grant execute on function public.perfil_atual() to service_role');
sinaliza('E2-04 privilégio padrão indevido', 'alter default privileges in schema public grant select on tables to service_role');
sinaliza('E2-04 leitura aprovada removida', 'revoke select on public.mesas from service_role');

test('as mutações não deixam resíduo', async () => {
    assert.deepEqual(await comparacaoClassificada(banco.c, baseline), original);
});
