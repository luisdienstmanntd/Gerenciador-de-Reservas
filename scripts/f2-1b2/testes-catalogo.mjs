// Testes da F2.1b.2b sem Docker: comparação, captura (com cliente falso), manifestos, privacidade e determinismo.
// Somente fixtures sintéticas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { capturarCatalogo, CapturaRecusada, CATEGORIAS, CONSULTA_CATALOGO } from './catalogo-captura.mjs';
import { compararCatalogos, resumirContagens } from './catalogo-comparacao.mjs';
import { verificarManifesto, montarResultado, principal, validarEntrada, lerArgs, SAIDAS } from './replay-catalogo.mjs';
import { montarFixture, catalogoHospedadoSintetico, escreverComManifesto, MIGRATIONS_SINTETICAS } from './fixtures-catalogo.mjs';

const clone = x => JSON.parse(JSON.stringify(x));

function replayIgualAoHospedado() { const h = catalogoHospedadoSintetico(); delete h.postgresql; return h; }

test('captura: só após replay completo; recusa parcial, vazio, não completo — sem emitir consulta alguma', async () => {
    const consultas = [];
    const c = { query: async q => { consultas.push(String(q)); return { rows: [{ catalogo: { tabelas: [] } }] }; } };
    for (const p of [
        { replayCompleto: false, migrations: [{ resultado: 'aplicada' }] },
        { replayCompleto: true, migrations: [] },
        { replayCompleto: true, migrations: [{ resultado: 'aplicada' }, { resultado: 'falhou' }] },
        { migrations: [{ resultado: 'aplicada' }] },
        undefined,
    ]) {
        await assert.rejects(() => capturarCatalogo(c, p), e => e instanceof CapturaRecusada);
    }
    assert.deepEqual(consultas, [], 'nenhuma consulta pode ser emitida quando a captura é recusada');
    const ok = { replayCompleto: true, migrations: [{ resultado: 'aplicada' }] };
    await capturarCatalogo(c, ok);
    assert.deepEqual(consultas.map(q => q.split('\n')[0].slice(0, 40)), ['begin transaction read only', CONSULTA_CATALOGO.split('\n')[0].slice(0, 40), 'rollback']);
    assert.deepEqual(ok.catalogo, { tabelas: [] });
    assert.ok(!/\b(insert|update|delete|drop|alter|create|grant)\b/i.test(CONSULTA_CATALOGO.replace(/'[^']*'/g, '')), 'a consulta de catálogo não pode conter DDL/DML');
});

test('comparação: presentes nos dois, só replay, só hospedado, divergentes e não coletados', () => {
    const replay = replayIgualAoHospedado(), hosp = catalogoHospedadoSintetico();
    replay.tabelas.push({ nome: 'so_replay', rls: false, rls_forcada: false });      // só replay
    replay.tabelas.find(t => t.nome === 'sint_a').rls = false;                         // atributo divergente
    replay.colunas = replay.colunas.filter(c => c.tabela !== 'sint_b');                // coluna só no hospedado
    delete hosp.triggers;                                                              // categoria não coletada no hospedado
    const r = compararCatalogos(replay, hosp);
    const t = r.tabelas;
    assert.equal(t.status, 'comparada');
    assert.deepEqual(t.so_replay.map(x => x.chave.nome), ['so_replay']);
    assert.deepEqual(t.so_hospedado.map(x => x.chave.nome), ['sint_b', 'sint_so_hosp'].filter(n => !replay.tabelas.some(y => y.nome === n)));
    assert.deepEqual(t.atributos_divergentes.map(x => [x.chave.nome, x.atributos[0].atributo, x.atributos[0].replay, x.atributos[0].hospedado]), [['sint_a', 'rls', false, true]]);
    assert.equal(t.nos_dois.some(x => x.chave.nome === 'sint_b'), true);
    assert.deepEqual(r.colunas.so_hospedado.map(x => x.chave.coluna), ['id']);
    assert.equal(r.triggers.status, 'nao_coletada_ou_nao_capturada');
    assert.deepEqual(r.triggers.lado_ausente, ['hospedado']);
    assert.ok(r.tabelas.atributos_nao_coletados.includes('proprietario'));
    assert.deepEqual(r.grants.atributos_comparados, [], 'atributos só existentes em um lado não podem ser comparados');
    // nunca declara equivalência
    assert.ok(!JSON.stringify(r).includes('equivalente'));
});

test('comparação: influência dos stubs torna a diferença inconclusiva (categoria inteira e referência a objeto stub)', () => {
    const replay = replayIgualAoHospedado(), hosp = catalogoHospedadoSintetico();
    hosp.grants.push({ tabela: 'sint_a', papel: 'authenticated', privilegio: 'INSERT' });   // só no hospedado: default privileges ausentes nos stubs
    hosp.extensoes.push({ nome: 'uuid-ossp', versao: '1.1' });                                // só no hospedado: schema extensions é stub
    replay.dependencias_stub = { constraints: [{ tabela: 'sint_a', nome: 'sint_a_dono_fkey' }], funcoes: [{ nome: 'sint_f', argumentos: '' }], politicas: [{ tabela: 'sint_a', nome: 'sint_pol' }], views: [], colunas: [] };
    replay.tabelas.push({ nome: 'sem_stub', rls: false, rls_forcada: false });
    replay.constraints.find(c => c.nome === 'sint_a_dono_fkey').validada = false;             // divergência em objeto que depende de stub
    const r = compararCatalogos(replay, hosp);
    const g = r.grants.so_hospedado[0];
    assert.deepEqual([g.flags, g.conclusao], [['papeis_stub_sem_privilegios_padrao'], 'inconclusiva']);
    assert.equal(r.extensoes.so_hospedado[0].conclusao, 'inconclusiva');
    const d = r.constraints.atributos_divergentes[0];
    assert.deepEqual([d.chave.nome, d.flags, d.conclusao], ['sint_a_dono_fkey', ['referencia_objeto_stub'], 'inconclusiva']);
    assert.equal(r.tabelas.so_replay[0].conclusao, 'conclusiva', 'sem stub: conclusiva (apenas "não consta na coleta")');
    assert.ok(r.tabelas.so_replay[0].nota.includes('nao consta na coleta'));
    assert.deepEqual(r.funcoes.nos_dois[0].flags, ['referencia_objeto_stub']);
    const s = resumirContagens(r);
    assert.ok(s.total.comparacoes_inconclusivas >= 3 && s.total.influenciados_por_stub >= 5);
    assert.ok(!JSON.stringify(s).includes('sint_'), 'o resumo de contagens não contém nomes de objetos');
});

test('comparação: determinística e independente da ordem de entrada; chaves duplicadas são registradas', () => {
    const replay = replayIgualAoHospedado(), hosp = catalogoHospedadoSintetico();
    const a = JSON.stringify(compararCatalogos(replay, hosp));
    const r2 = clone(replay); for (const k of Object.keys(CATEGORIAS)) r2[k].reverse();
    const h2 = clone(hosp); for (const k of Object.keys(CATEGORIAS)) h2[k].reverse();
    assert.equal(JSON.stringify(compararCatalogos(r2, h2)), a);
    replay.tabelas.push({ ...replay.tabelas[0] });
    assert.equal(compararCatalogos(replay, hosp).tabelas.chaves_duplicadas.replay.length, 1);
});

test('manifesto: confere todos os hashes; recusa divergência, ausência, linha malformada e caminho suspeito', () => {
    const f = montarFixture();
    try {
        const m = verificarManifesto(f.coleta);
        assert.ok(m.arquivos['catalogo-tabelas.json'] && m.nao_listados.length === 0);
        writeFileSync(join(f.coleta, 'extra.txt'), 'x');
        assert.deepEqual(verificarManifesto(f.coleta).nao_listados, ['extra.txt']);
        writeFileSync(join(f.coleta, 'catalogo-tabelas.json'), '[]');
        assert.throws(() => verificarManifesto(f.coleta), /hash divergente/);
        rmSync(join(f.pareamento, 'resultado.json'));
        assert.throws(() => verificarManifesto(f.pareamento));
        const d = escreverComManifesto(join(f.raiz, 'm1'), { 'a.txt': 'a' });
        writeFileSync(join(d, 'manifest.sha256'), `${'0'.repeat(64)}  ../x\n`);
        assert.throws(() => verificarManifesto(d), /malformada/);
        writeFileSync(join(d, 'manifest.sha256'), '');
        assert.throws(() => verificarManifesto(d), /vazio/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('privacidade: modo privado obrigatório, saída externa a repositórios e distinta dos insumos', () => {
    const f = montarFixture();
    const base = { coleta: f.coleta, pareamento: f.pareamento, saida: join(f.raiz, 'saida'), migracoes: f.dirMig };
    const repo = join(f.raiz, 'repo-publico'); mkdirSync(join(repo, '.git'), { recursive: true });
    try {
        assert.throws(() => validarEntrada({ ...base }), /modo-privado/);
        assert.throws(() => validarEntrada({ ...base, 'modo-privado': true, saida: join(repo, 'x') }), /repositorio git/);
        assert.throws(() => validarEntrada({ ...base, 'modo-privado': true, saida: join(f.coleta, 'novo') }), /insumo/);
        assert.throws(() => validarEntrada({ ...base, 'modo-privado': true, saida: f.pareamento }), /insumo/);
        assert.throws(() => validarEntrada({ 'modo-privado': true, coleta: f.coleta, saida: base.saida }), /--pareamento/);
        assert.doesNotThrow(() => validarEntrada({ ...base, 'modo-privado': true }));
        assert.throws(() => lerArgs(['--privado']));
        assert.throws(() => lerArgs(['--coleta', 'a', '--coleta', 'b']));
        assert.throws(() => lerArgs(['--saida']));
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

// Executor falso: imita o contrato do replay compartilhado sem Docker.
function executorFalso({ falharMigration = null, limpezaOk = true, lancar = null } = {}) {
    return async ({ arquivos, migrations, progresso, onAntesDaLimpeza }) => {
        progresso.migrations = migrations; progresso.replayCompleto = false; progresso.resultadoReplay = 'incompleto';
        progresso.captura = { status: 'nao_executada', motivo: 'replay_incompleto' };
        progresso.servidor = 'PostgreSQL 17.0 (falso)'; progresso.execucaoId = 'abc123';
        for (const f of arquivos) migrations.push({ arquivo: f, sha256: 'h' + f.length, transacao: 'envolvida_pelo_replay', resultado: f === falharMigration ? 'falhou' : 'aplicada', codigo: f === falharMigration ? '42601' : undefined, causa: f === falharMigration ? 'erro sintetico' : undefined, ms: 5 });
        const completo = migrations.every(m => m.resultado === 'aplicada');
        progresso.replayCompleto = completo; progresso.resultadoReplay = completo ? 'completo' : 'incompleto';
        const c = { query: async () => ({ rows: [{ catalogo: { ...replayIgualAoHospedado(), postgresql: '17.0' } }] }) };
        progresso.limpeza = { ok: limpezaOk, comprovada: limpezaOk, restantes: limpezaOk ? 0 : 1, erros: [] };
        if (lancar) throw Object.assign(new Error(lancar), { limpeza: progresso.limpeza });
        if (completo) { progresso.captura = { status: 'em_execucao' }; await onAntesDaLimpeza(c, progresso); progresso.captura = { status: 'concluida' }; }
        return progresso;
    };
}
const silenciar = async fn => { const log = console.log; const linhas = []; console.log = x => linhas.push(String(x)); try { return { r: await fn(), linhas }; } finally { console.log = log; } };
const args = f => ['--coleta', f.coleta, '--pareamento', f.pareamento, '--modo-privado', '--saida', f.saida, '--migracoes', f.dirMig, '--commit', 'cccc', '--base-atual', 'bbbb'];

test('execução (executor falso): replay completo → captura, comparação, saída privada determinística; console só com contagens', async () => {
    const f = montarFixture(), g = montarFixture();
    try {
        const { r, linhas } = await silenciar(() => principal(args(f), { executar: executorFalso() }));
        assert.equal(r.status, 'concluido'); assert.equal(r.codigoSaida, SAIDAS.concluido);
        assert.equal(r.resultado.privado, true);
        assert.equal(r.resultado.replay.limpeza_comprovada, true);
        assert.equal(r.resultado.pareamento_2a.inconclusivos.length, 2, 'registros inconclusivos preservados');
        assert.equal(r.resultado.proveniencia.commit_codigo, 'cccc');
        assert.equal(r.resultado.proveniencia.base_atual, 'bbbb');
        assert.match(r.resultado.proveniencia.imagem_postgresql, /@sha256:/);
        assert.ok(r.resultado.proveniencia.stubs.sha256.length === 64);
        assert.deepEqual(readdirSync(f.saida).sort(), ['execucao.json', 'resultado.json', 'resumo-publico.json']);
        const texto = linhas.join('\n');
        assert.ok(!/sint_|anon|supabase_realtime|coleta|pareamento/.test(texto), 'console só com SHA e contagens: ' + texto);
        const pub = readFileSync(join(f.saida, 'resumo-publico.json'), 'utf8');
        assert.ok(!/sint_a|sint_b|sint_f|pgcrypto|"chave"/.test(pub), 'resumo público sem nomes de objetos');
        // determinismo: mesmas entradas, diretórios diferentes → mesmo resultado.json; execucao.json é o variável
        await silenciar(() => principal(args(g), { executar: executorFalso() }));
        const a = readFileSync(join(f.saida, 'resultado.json'), 'utf8'), b = readFileSync(join(g.saida, 'resultado.json'), 'utf8');
        assert.equal(a.replaceAll(f.raiz, 'X'), b.replaceAll(g.raiz, 'X'));
        assert.ok(!/inicio_utc|fim_utc|execucao_id|ms_por_migration/.test(a), 'metadados variáveis só em execucao.json');
        assert.match(readFileSync(join(f.saida, 'execucao.json'), 'utf8'), /inicio_utc/);
        // não sobrescreve evidência existente
        await assert.rejects(() => silenciar(() => principal(args(f), { executar: executorFalso() })), /ja existe/);
    } finally { for (const x of [f, g]) rmSync(x.raiz, { recursive: true, force: true }); }
});

test('execução (executor falso): replay parcial recusa a captura, não compara e sai com 21; limpeza falha → 13', async () => {
    const f = montarFixture(), g = montarFixture(), h = montarFixture();
    try {
        const { r } = await silenciar(() => principal(args(f), { executar: executorFalso({ falharMigration: '20260101000001_sint_b.sql' }) }));
        assert.equal(r.status, 'replay_incompleto'); assert.equal(r.codigoSaida, 21);
        assert.equal(r.resultado.catalogo_replay, null); assert.equal(r.resultado.categorias, null); assert.equal(r.resultado.resumo, null);
        assert.equal(r.resultado.replay.captura, 'nao_executada');
        assert.deepEqual(r.resultado.replay.migrations.map(m => m.resultado), ['aplicada', 'falhou']);
        const x = await silenciar(() => principal(args(g), { executar: executorFalso({ limpezaOk: false }) }));
        assert.equal(x.r.status, 'falha_de_infraestrutura'); assert.equal(x.r.codigoSaida, 13);
        assert.equal(x.r.resultado.replay.limpeza_comprovada, false);
        const y = await silenciar(() => principal(args(h), { executar: executorFalso({ lancar: 'docker caiu' }) }));
        assert.equal(y.r.status, 'falha_de_infraestrutura');
        assert.match(JSON.parse(readFileSync(join(h.saida, 'execucao.json'), 'utf8')).erro, /docker caiu/);
    } finally { for (const z of [f, g, h]) rmSync(z.raiz, { recursive: true, force: true }); }
});

test('execução: saída em repositório público ou sem modo privado é recusada antes de qualquer replay', async () => {
    const f = montarFixture();
    let chamado = false;
    const executar = async () => { chamado = true; };
    try {
        mkdirSync(join(f.raiz, 'pub', '.git'), { recursive: true });
        await assert.rejects(() => principal(['--coleta', f.coleta, '--pareamento', f.pareamento, '--modo-privado', '--saida', join(f.raiz, 'pub', 'o'), '--migracoes', f.dirMig], { executar }), /repositorio git/);
        await assert.rejects(() => principal(['--coleta', f.coleta, '--pareamento', f.pareamento, '--saida', f.saida, '--migracoes', f.dirMig], { executar }), /modo-privado/);
        assert.equal(chamado, false);
        assert.equal(existsSync(f.saida), false);
        symlinkSync(join(f.raiz, 'pub'), join(f.raiz, 'elo'));
        await assert.rejects(() => principal(['--coleta', f.coleta, '--pareamento', f.pareamento, '--modo-privado', '--saida', join(f.raiz, 'elo', 'o'), '--migracoes', f.dirMig], { executar }), /repositorio git/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('montarResultado: sem captura concluída nunca há comparação', () => {
    const insumos = {}, p2 = { inconclusivos: [] };
    const base = { migrations: [{ arquivo: 'a', sha256: 'h', resultado: 'aplicada' }], limpeza: { ok: true, comprovada: true, restantes: 0 } };
    for (const progresso of [
        { ...base, replayCompleto: true, captura: { status: 'falhou' } },
        { ...base, replayCompleto: true, captura: { status: 'concluida' } },          // sem catálogo
        { ...base, replayCompleto: false, captura: { status: 'nao_executada' } },
    ]) {
        const { resultado, status } = montarResultado({ progresso, hospedado: {}, insumos, pareamento2a: p2 });
        assert.equal(status, 'replay_incompleto'); assert.equal(resultado.categorias, null);
    }
});

test('o módulo da 2b não duplica o laço de replay nem altera o harness', () => {
    const src = readFileSync('scripts/f2-1b2/replay-catalogo.mjs', 'utf8');
    assert.match(src, /executarReplayCompartilhado/);
    assert.ok(!/iniciarBanco|encerrarBanco|c\.query\(sql\)/.test(src.replace(/\/\/.*$/gm, '')), 'a 2b só consome a função compartilhada');
    for (const f of ['catalogo-captura.mjs', 'catalogo-comparacao.mjs']) assert.ok(!/node:child_process|readFileSync|fetch\(/.test(readFileSync('scripts/f2-1b2/' + f, 'utf8')), f + ' deve ser puro');
});
