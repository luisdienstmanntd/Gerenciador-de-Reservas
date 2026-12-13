// Testes da F2.1b.2b sem Docker: comparação, captura (com cliente falso), manifestos, privacidade e determinismo.
// Somente fixtures sintéticas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync, rmSync, existsSync, symlinkSync, readdirSync, mkdtempSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturarCatalogo, CapturaRecusada, CATEGORIAS, CONSULTA_CATALOGO } from './catalogo-captura.mjs';
import { compararCatalogos, resumirContagens } from './catalogo-comparacao.mjs';
import { verificarManifesto, montarResultado, principal, validarEntrada, lerArgs, SAIDAS, verificarProveniencia } from './replay-catalogo.mjs';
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
const SHA_C = 'c'.repeat(40);
const gitFalso = (o = {}) => ({ head: () => SHA_C, resolver: rev => (rev === SHA_C || rev === 'cccccccc' ? SHA_C : null), alteracoes: () => [], ...o });
const args = f => ['--coleta', f.coleta, '--pareamento', f.pareamento, '--modo-privado', '--saida', f.saida, '--migracoes', f.dirMig, '--commit', SHA_C, '--base-atual', 'bbbb'];
const rodar = (f, opcoes = {}) => principal(args(f), { executar: executorFalso(), git: gitFalso(), ...opcoes });

test('execução (executor falso): replay completo → captura, comparação, saída privada determinística; console só com contagens', async () => {
    const f = montarFixture(), g = montarFixture();
    try {
        const { r, linhas } = await silenciar(() => rodar(f));
        assert.equal(r.status, 'concluido'); assert.equal(r.codigoSaida, SAIDAS.concluido);
        assert.equal(r.resultado.privado, true);
        assert.equal(r.resultado.replay.limpeza_comprovada, true);
        assert.equal(r.resultado.pareamento_2a.inconclusivos.length, 2, 'registros inconclusivos preservados');
        assert.deepEqual(r.resultado.proveniencia.commit, { estado: 'verificado', informado: SHA_C, verificado: SHA_C, alteracoes_locais: [] });
        assert.equal(r.resultado.proveniencia.base_atual_informada, 'bbbb', 'a base é apenas informada, nunca verificada');
        assert.match(r.resultado.proveniencia.imagem_postgresql, /@sha256:/);
        assert.ok(r.resultado.proveniencia.stubs.sha256.length === 64);
        assert.deepEqual(readdirSync(f.saida).sort(), ['execucao.json', 'resultado.json', 'resumo-publico.json']);
        const texto = linhas.join('\n');
        assert.ok(!/sint_|anon|supabase_realtime|coleta|pareamento/.test(texto), 'console só com SHA e contagens: ' + texto);
        const pub = readFileSync(join(f.saida, 'resumo-publico.json'), 'utf8');
        assert.ok(!/sint_a|sint_b|sint_f|pgcrypto|"chave"/.test(pub), 'resumo público sem nomes de objetos');
        // determinismo: mesmas entradas, diretórios diferentes → mesmo resultado.json; execucao.json é o variável
        await silenciar(() => rodar(g));
        const a = readFileSync(join(f.saida, 'resultado.json'), 'utf8'), b = readFileSync(join(g.saida, 'resultado.json'), 'utf8');
        assert.equal(a.replaceAll(f.raiz, 'X'), b.replaceAll(g.raiz, 'X'));
        assert.ok(!/inicio_utc|fim_utc|execucao_id|ms_por_migration/.test(a), 'metadados variáveis só em execucao.json');
        assert.match(readFileSync(join(f.saida, 'execucao.json'), 'utf8'), /inicio_utc/);
        // não sobrescreve evidência existente
        await assert.rejects(() => silenciar(() => rodar(f)), /ja existe/);
    } finally { for (const x of [f, g]) rmSync(x.raiz, { recursive: true, force: true }); }
});

test('execução (executor falso): replay parcial recusa a captura, não compara e sai com 21; limpeza falha → 13', async () => {
    const f = montarFixture(), g = montarFixture(), h = montarFixture();
    try {
        const { r } = await silenciar(() => rodar(f, { executar: executorFalso({ falharMigration: '20260101000001_sint_b.sql' }) }));
        assert.equal(r.status, 'replay_incompleto'); assert.equal(r.codigoSaida, 21);
        assert.equal(r.resultado.catalogo_replay, null); assert.equal(r.resultado.categorias, null); assert.equal(r.resultado.resumo, null);
        assert.equal(r.resultado.replay.captura, 'nao_executada');
        assert.deepEqual(r.resultado.replay.migrations.map(m => m.resultado), ['aplicada', 'falhou']);
        const x = await silenciar(() => rodar(g, { executar: executorFalso({ limpezaOk: false }) }));
        assert.equal(x.r.status, 'falha_de_infraestrutura'); assert.equal(x.r.codigoSaida, 13);
        assert.equal(x.r.resultado.replay.limpeza_comprovada, false);
        const y = await silenciar(() => rodar(h, { executar: executorFalso({ lancar: 'docker caiu' }) }));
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

// ---------- B01: integridade dos insumos ----------
const semReplay = () => { let chamado = false; return { executar: async () => { chamado = true; }, foiChamado: () => chamado }; };
const recusaAntesDoReplay = async (f, esperado) => {
    const x = semReplay();
    await assert.rejects(() => principal(args(f), { executar: x.executar, git: gitFalso() }), esperado);
    assert.equal(x.foiChamado(), false, 'a validação deve ocorrer antes de iniciar o replay');
    assert.equal(existsSync(f.saida), false, 'nada é gravado quando um insumo é recusado');
};
const reescreverManifesto = (dir, linhas) => writeFileSync(join(dir, 'manifest.sha256'), linhas.join('\n') + '\n');

test('B01: resultado.json do pareamento válido e listado é consumido; arquivos extras não entram na comparação', async () => {
    const f = montarFixture();
    try {
        const h = clone(catalogoHospedadoSintetico().tabelas); h.push({ nome: 'extra_nao_listado', rls: false, rls_forcada: false });
        writeFileSync(join(f.coleta, 'catalogo-tabelas-extra.json'), JSON.stringify(h));   // não listado
        writeFileSync(join(f.pareamento, 'resultado-antigo.json'), '{"pares":[]}');         // não listado
        const { r } = await silenciar(() => rodar(f));
        assert.equal(r.status, 'concluido');
        assert.ok(r.resultado.pareamento_2a.sha256_resultado.length === 64);
        assert.deepEqual(r.resultado.proveniencia.insumos.coleta.nao_listados, ['catalogo-tabelas-extra.json']);
        assert.deepEqual(r.resultado.proveniencia.insumos.pareamento_2a.nao_listados, ['resultado-antigo.json']);
        assert.ok(!JSON.stringify(r.resultado.categorias).includes('extra_nao_listado'), 'arquivo fora do manifesto não participa');
        assert.equal(r.resultado.pareamento_2a.inconclusivos.length, 2);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('B01: resultado.json existente mas não listado no manifesto é recusado antes do replay', async () => {
    const f = montarFixture();
    try {
        const outro = escreverComManifesto(join(f.raiz, 'p2'), { 'outro.json': { x: 1 } });
        writeFileSync(join(outro, 'resultado.json'), readFileSync(join(f.pareamento, 'resultado.json')));
        f.pareamento = outro;
        await recusaAntesDoReplay(f, /resultado\.json.*(nao listado|ausente do manifesto)/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('B01: resultado.json ausente (no manifesto e no disco) é recusado antes do replay', async () => {
    const f = montarFixture();
    try {
        f.pareamento = escreverComManifesto(join(f.raiz, 'p3'), { 'outro.json': { x: 1 } });
        await recusaAntesDoReplay(f, /resultado\.json/);
        const g = montarFixture();
        try { rmSync(join(g.pareamento, 'resultado.json')); await recusaAntesDoReplay(g, /ENOENT|ausente|nao encontrado/i); } finally { rmSync(g.raiz, { recursive: true, force: true }); }
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('B01: hash divergente do resultado.json (ou de um catálogo da coleta) é recusado antes do replay', async () => {
    const f = montarFixture();
    try {
        writeFileSync(join(f.pareamento, 'resultado.json'), '{"pares":[],"adulterado":true}');
        await recusaAntesDoReplay(f, /hash divergente em resultado\.json/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
    const g = montarFixture();
    try {
        writeFileSync(join(g.coleta, 'catalogo-tabelas.json'), '[]');
        await recusaAntesDoReplay(g, /hash divergente em catalogo-tabelas\.json/);
    } finally { rmSync(g.raiz, { recursive: true, force: true }); }
});

test('B01: o conteúdo consumido é o que o manifesto validou (alteração entre a verificação e a leitura é recusada)', async () => {
    const { lerListado } = await import('./replay-catalogo.mjs');
    const f = montarFixture();
    try {
        const m = verificarManifesto(f.pareamento);
        assert.equal(JSON.parse(lerListado(f.pareamento, m, 'resultado.json')).versao_normalizador, 'f2-1b2a/2');
        writeFileSync(join(f.pareamento, 'resultado.json'), '{"pares":[]}');
        assert.throws(() => lerListado(f.pareamento, m, 'resultado.json'), /hash divergente/);
        assert.throws(() => lerListado(f.pareamento, m, 'nao-listado.json'), /nao listado/);
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

// ---------- B02: identidades ambíguas ----------
const invariantes = (r, cat) => {
    const c = r[cat].contagens;
    assert.equal(c.replay, c.nos_dois_atributos_iguais + c.atributos_divergentes + c.so_replay + c.itens_ambiguos_replay, cat + ': itens do replay');
    assert.equal(c.hospedado, c.nos_dois_atributos_iguais + c.atributos_divergentes + c.so_hospedado + c.itens_ambiguos_hospedado, cat + ': itens do hospedado');
};

test('B02: duplicidade no replay não escolhe o primeiro item: fica inconclusiva e fora das correspondências', () => {
    const replay = replayIgualAoHospedado(), hosp = catalogoHospedadoSintetico();
    replay.tabelas.push({ nome: 'sint_a', rls: false, rls_forcada: false });   // 2ª sint_a com atributo diferente do hospedado
    const r = compararCatalogos(replay, hosp);
    const t = r.tabelas;
    assert.deepEqual(t.identidades_ambiguas.map(x => [x.chave.nome, x.lado, x.conclusao, x.flags]), [['sint_a', 'replay', 'inconclusiva', ['identidade_duplicada']]]);
    assert.equal(t.identidades_ambiguas[0].ocorrencias.replay, 2);
    assert.equal(t.identidades_ambiguas[0].ocorrencias.hospedado, 1);
    assert.equal(t.nos_dois.some(x => x.chave.nome === 'sint_a'), false, 'não conta como correspondência válida');
    assert.equal(t.atributos_divergentes.some(x => x.chave.nome === 'sint_a'), false);
    assert.equal(t.so_replay.some(x => x.chave.nome === 'sint_a') || t.so_hospedado.some(x => x.chave.nome === 'sint_a'), false);
    assert.equal(t.contagens.identidades_ambiguas, 1);
    assert.equal(t.contagens.itens_ambiguos_replay, 2);
    assert.equal(t.contagens.itens_ambiguos_hospedado, 1);
    assert.ok(t.contagens.comparacoes_inconclusivas >= 1);
    invariantes(r, 'tabelas');
});

test('B02: duplicidade na coleta hospedada e em ambos os lados', () => {
    const replay = replayIgualAoHospedado(), hosp = catalogoHospedadoSintetico();
    hosp.tabelas.push({ nome: 'sint_b', rls: true, rls_forcada: false });       // duplicada só na coleta
    replay.colunas.push({ ...replay.colunas[0] }); hosp.colunas.push({ ...hosp.colunas[0], nula: 'YES' });   // duplicada nos dois lados
    const r = compararCatalogos(replay, hosp);
    assert.deepEqual(r.tabelas.identidades_ambiguas.map(x => [x.chave.nome, x.lado]), [['sint_b', 'hospedado']]);
    assert.deepEqual(r.colunas.identidades_ambiguas.map(x => [x.chave.tabela, x.chave.coluna, x.lado]), [['sint_a', 'id', 'ambos']]);
    assert.equal(r.tabelas.nos_dois.some(x => x.chave.nome === 'sint_b'), false);
    assert.equal(r.colunas.nos_dois.some(x => x.chave.tabela === 'sint_a' && x.chave.coluna === 'id'), false);
    assert.equal(r.colunas.contagens.itens_ambiguos_replay, 2); assert.equal(r.colunas.contagens.itens_ambiguos_hospedado, 2);
    invariantes(r, 'tabelas'); invariantes(r, 'colunas');
    for (const cat of Object.keys(CATEGORIAS)) invariantes(r, cat);
});

test('B02: totais e resumo público refletem as identidades ambíguas, sem nomes', () => {
    const replay = replayIgualAoHospedado(), hosp = catalogoHospedadoSintetico();
    replay.tabelas.push({ nome: 'sint_a', rls: true, rls_forcada: false });
    replay.indices.push({ ...replay.indices[0] });
    const s = resumirContagens(compararCatalogos(replay, hosp));
    assert.equal(s.total.identidades_ambiguas, 2);
    assert.equal(s.por_categoria.tabelas.identidades_ambiguas, 1);
    assert.ok(!JSON.stringify(s).includes('sint_'));
    const soma = ['nos_dois_atributos_iguais', 'atributos_divergentes', 'so_replay'].reduce((a, k) => a + s.total[k], 0) + s.total.itens_ambiguos_replay;
    assert.equal(soma, s.total.replay);
});

test('B02: sem duplicidade, as contagens anteriores não mudam', () => {
    const r = compararCatalogos(replayIgualAoHospedado(), catalogoHospedadoSintetico());
    for (const cat of Object.keys(CATEGORIAS)) { assert.equal(r[cat].contagens.identidades_ambiguas, 0); assert.deepEqual(r[cat].identidades_ambiguas, []); invariantes(r, cat); }
});

// ---------- B03: proveniência verificável ----------
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function repoSintetico() {
    const dir = mkdtempSync(join(tmpdir(), 'f2-1b2b-git-'));
    git(dir, 'init', '-q'); mkdirSync(join(dir, 'scripts/f2-1b2'), { recursive: true }); mkdirSync(join(dir, 'supabase/migrations'), { recursive: true });
    writeFileSync(join(dir, 'scripts/f2-1b2/a.mjs'), 'x'); writeFileSync(join(dir, 'supabase/migrations/1.sql'), 'select 1;'); writeFileSync(join(dir, 'README.md'), 'a');
    git(dir, 'add', '-A'); git(dir, 'commit', '-q', '-m', 'c1');
    return { dir, head: git(dir, 'rev-parse', 'HEAD') };
}

test('B03: commit informado igual ao HEAD limpo é VERIFICADO (git real)', () => {
    const r = repoSintetico();
    try {
        assert.deepEqual(verificarProveniencia({ commit: r.head, cwd: r.dir }), { estado: 'verificado', informado: r.head, verificado: r.head, alteracoes_locais: [] });
        assert.equal(verificarProveniencia({ commit: r.head.slice(0, 10), cwd: r.dir }).verificado, r.head, 'abreviação resolvida pelo git');
        assert.equal(verificarProveniencia({ commit: r.head, cwd: r.dir }).estado, 'verificado');
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('B03: divergência comprovada é recusada; commit inexistente também', () => {
    const r = repoSintetico();
    try {
        writeFileSync(join(r.dir, 'README.md'), 'b'); git(r.dir, 'commit', '-q', '-am', 'c2');
        assert.throws(() => verificarProveniencia({ commit: r.head, cwd: r.dir }), /diverg/);
        assert.throws(() => verificarProveniencia({ commit: 'f'.repeat(40), cwd: r.dir }), /diverg/);
        assert.throws(() => verificarProveniencia({ commit: 'nao-e-sha', cwd: r.dir }), /commit invalido/);
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('B03: alterações locais nos arquivos relevantes impedem declarar o commit; as irrelevantes não', () => {
    const r = repoSintetico();
    try {
        writeFileSync(join(r.dir, 'README.md'), 'irrelevante');
        assert.equal(verificarProveniencia({ commit: r.head, cwd: r.dir }).estado, 'verificado');
        writeFileSync(join(r.dir, 'scripts/f2-1b2/novo.mjs'), 'n');                        // não rastreado, relevante
        assert.throws(() => verificarProveniencia({ commit: r.head, cwd: r.dir }), /alteracoes locais/);
        const sem = verificarProveniencia({ cwd: r.dir });                                  // sem commit informado: registra, não declara
        assert.equal(sem.estado, 'com_alteracoes_locais'); assert.equal(sem.informado, null);
        assert.equal(sem.verificado, r.head); assert.deepEqual(sem.alteracoes_locais, ['scripts/f2-1b2/novo.mjs']);
        rmSync(join(r.dir, 'scripts/f2-1b2/novo.mjs'));
        mkdirSync(join(r.dir, 'scripts/f2-1b2/sub'), { recursive: true }); writeFileSync(join(r.dir, 'scripts/f2-1b2/sub/x.mjs'), 'x');   // diretório novo inteiro
        assert.deepEqual(verificarProveniencia({ cwd: r.dir }).alteracoes_locais, ['scripts/f2-1b2/sub/x.mjs'], 'lista arquivos, não só o diretório');
        rmSync(join(r.dir, 'scripts/f2-1b2/sub'), { recursive: true });
        writeFileSync(join(r.dir, 'supabase/migrations/1.sql'), 'select 2;');             // migration alterada
        assert.throws(() => verificarProveniencia({ commit: r.head, cwd: r.dir }), /alteracoes locais/);
        git(r.dir, 'checkout', '--', 'supabase/migrations/1.sql');
        assert.equal(verificarProveniencia({ commit: r.head, cwd: r.dir }).estado, 'verificado');
    } finally { rmSync(r.dir, { recursive: true, force: true }); }
});

test('B03: Git indisponível ou fora de repositório → proveniência NÃO verificável, nunca "verificado"', () => {
    const dir = mkdtempSync(join(tmpdir(), 'f2-1b2b-semgit-'));
    try {
        const v = verificarProveniencia({ commit: 'a'.repeat(40), cwd: dir });
        assert.deepEqual(v, { estado: 'informado_nao_verificado', informado: 'a'.repeat(40), verificado: null, alteracoes_locais: null });
        assert.deepEqual(verificarProveniencia({ cwd: dir }), { estado: 'nao_informado_nao_verificavel', informado: null, verificado: null, alteracoes_locais: null });
        const indisponivel = { head: () => { throw new Error('ENOENT git'); }, resolver: () => { throw new Error('ENOENT git'); }, alteracoes: () => { throw new Error('ENOENT git'); } };
        assert.equal(verificarProveniencia({ commit: 'a'.repeat(40), cwd: dir, git: indisponivel }).estado, 'informado_nao_verificado');
    } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('B03: a execução recusa divergência antes do replay e distingue informado de verificado no resultado', async () => {
    const f = montarFixture();
    try {
        const x = semReplay();
        await assert.rejects(() => principal(args(f), { executar: x.executar, git: gitFalso({ head: () => 'd'.repeat(40) }) }), /diverg/);
        assert.equal(x.foiChamado(), false); assert.equal(existsSync(f.saida), false);
        await assert.rejects(() => principal(args(f), { executar: x.executar, git: gitFalso({ alteracoes: () => ['scripts/f2-1b2/a.mjs'] }) }), /alteracoes locais/);
        assert.equal(x.foiChamado(), false);
        const { r } = await silenciar(() => rodar(f, { git: gitFalso({ head: () => { throw new Error('sem git'); }, resolver: () => { throw new Error('sem git'); }, alteracoes: () => { throw new Error('sem git'); } }) }));
        assert.deepEqual(r.resultado.proveniencia.commit, { estado: 'informado_nao_verificado', informado: SHA_C, verificado: null, alteracoes_locais: null });
        assert.ok(!/"verificado":"c{40}"/.test(JSON.stringify(r.resultado)), 'não se declara verificado um SHA apenas informado');
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});
