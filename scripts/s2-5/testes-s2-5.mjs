// S2.5 — confiabilidade do comparador E2. Mutações apenas em banco descartável, dentro de transação sempre desfeita.
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {reconstruir, encerrar, verificarIntegridade} from './reconstruir.mjs';
import {colunasBase, comparacao, provas, comparacaoClassificada} from './executar.mjs';
import {classificar, ITENS_AMBIENTE} from './classificacao.mjs';
import * as E from './especificacao.mjs';

const RAIZ = new URL('../../', import.meta.url);
let integridade, banco, baseline, original;

before(async () => {
    integridade = verificarIntegridade();
    assert.equal(integridade.ok, true, JSON.stringify(integridade));
    baseline = await colunasBase(integridade.arquivos);
    banco = await reconstruir(integridade.arquivos);
    original = classificar((await comparacao(banco.c, baseline)).itens);
});
after(async () => { if (banco) await encerrar(banco); });

const mapa = itens => new Map(itens.map(i => [i.id, i]));

// Aplica a mutação e devolve os itens cujo veredito/observado mudou.
async function mutar(...sql) {
    const itens = classificar((await comparacao(banco.c, baseline, sql)).itens);
    const antes = mapa(original);
    const chave = i => JSON.stringify([i.veredito, i.observado]);
    return mapa(itens.filter(i => !antes.has(i.id) || chave(antes.get(i.id)) !== chave(i)));
}

// A mutação precisa aparecer no item certo, mudar o veredito e NÃO ser absorvida por uma regra de classificação.
function detectou(mudou, id, veredito) {
    const i = mudou.get(id);
    assert.ok(i, `${id} não mudou; mudaram: ${[...mudou.keys()]}`);
    assert.equal(i.veredito, veredito, `${id}: ${i.veredito}`);
    assert.equal(i.classe, 'SEM_CLASSIFICACAO', `${id} classificado como ${i.classe}`);
}

test('estado homologado: nenhum item sem classificação, identificadores únicos e provas válidas', async () => {
    assert.deepEqual(original.filter(i => i.classe === 'SEM_CLASSIFICACAO').map(i => i.id), []);
    assert.equal(new Set(original.map(i => i.id)).size, original.length);
    assert.equal(original.filter(i => i.categoria === 'lacuna' && i.id.startsWith('REF:')).length, 0, 'toda expressão da especificação deve ser materializável');
    assert.deepEqual((await provas(banco.c)).filter(p => !p.ok), []);
    for (const i of original.filter(i => i.classe !== 'A'))
        for (const k of ['objeto', 'requisito', 'secao', 'impacto', 'dependencias', 'acao', 'aceite'])
            assert.ok(i[k] && i[k] !== '?', `${i.id} sem ${k}`);
});

test('a matriz publicada é reproduzível a partir do zero', () => {
    const publicada = JSON.parse(readFileSync(new URL('docs/S2.5-matriz-e2.json', RAIZ), 'utf8')).itens;
    assert.deepEqual(JSON.parse(JSON.stringify([...original, ...ITENS_AMBIENTE])), publicada);
});

test('a especificação cobre as 13 tabelas e todo o inventário de funções', () => {
    assert.equal(E.TABELAS.length, 13);
    assert.equal(new Set(E.FUNCOES.map(f => f.id)).size, E.FUNCOES.length);
    assert.equal(original.filter(i => i.id.startsWith('FUN:F') && !i.id.startsWith('FUN:extra')).length, E.FUNCOES.length);
});

test('detecta coluna ausente', async () => {
    detectou(await mutar('alter table public.mesas drop column ativa cascade'), 'COL:mesas.ativa', 'ausente');
});

test('detecta tipo divergente', async () => {
    detectou(await mutar('alter table public.heartbeat alter column checado_em type timestamp without time zone'), 'COL:heartbeat.checado_em', 'divergente');
});

test('detecta restrição ausente', async () => {
    const mudou = await mutar('alter table public.reservas drop constraint reservas_pax_check');
    const i = [...mudou.values()].find(i => i.id.startsWith('CHK:reservas:') && i.veredito === 'ausente');
    assert.ok(i, `mudaram: ${[...mudou.keys()]}`);
    assert.equal(i.classe, 'SEM_CLASSIFICACAO');
});

test('detecta índice divergente', async () => {
    detectou(await mutar('drop index public.reservas_i01_posicao_ativa',
        'create unique index reservas_i01_posicao_ativa on public.reservas (data, original_base, posicao) where cancelado_em is null'), 'IDX:I01', 'divergente');
});

test('detecta permissão incorreta (direta e por PUBLIC)', async () => {
    detectou(await mutar('grant insert on public.reservas to authenticated'), 'PRV:reservas:authenticated', 'divergente');
    detectou(await mutar('grant select on public.hospedes to public'), 'PRV:hospedes:anon', 'divergente');
});

test('detecta política RLS divergente, inclusive em item classificado como equivalente', async () => {
    detectou(await mutar('create policy intrusa on public.reservas for select to anon using (true)'), 'POL:reservas', 'divergente');
    detectou(await mutar('alter policy leitura_perfis_ativos on public.sinais_realtime using (true)'), 'POL:sinais_realtime', 'divergente');
    detectou(await mutar('alter table public.reservas disable row level security'), 'RLS:reservas', 'divergente');
});

test('detecta função ausente', async () => {
    detectou(await mutar('drop function public.ler_notificacoes()'), 'FUN:F33', 'ausente');
});

test('detecta gatilho ausente ou desativado', async () => {
    detectou(await mutar('drop trigger trg_g07_proteger_exclusao on public.reservas'), 'TRG:G07', 'ausente');
    detectou(await mutar('alter table public.reservas disable trigger trg_g11_proteger_natureza'), 'TRG:G11', 'divergente');
});

test('detecta perda da captura de auditoria', async () => {
    const mudou = await mutar('drop trigger zz_aud_mesas on public.mesas');
    detectou(mudou, 'AUD:gatilho:public.mesas.zz_aud_mesas', 'ausente');
    const todos = await comparacaoClassificada(banco.c, baseline, ['drop trigger zz_aud_mesas on public.mesas']);
    assert.equal(todos.find(i => i.id === 'TRG:G10:mesas').classe, 'SEM_CLASSIFICACAO', 'sem a captura, o G10 equivalente deixa de valer');
});

test('as mutações não deixam resíduo', async () => {
    assert.deepEqual(classificar((await comparacao(banco.c, baseline)).itens), original);
});
