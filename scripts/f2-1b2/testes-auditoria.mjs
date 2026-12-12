// Testes direcionados aos achados R01–R07 da auditoria independente do PR #31. Somente dados sintéticos.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, readFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    normalizar, comparar, dividirInstrucoes, compararArquivoComInstrucoes, sensivelAConfiguracao, PREMISSAS_LEXICAS, VERSAO_NORMALIZADOR,
} from './normalizador-sql.mjs';
import { pareamento, principal, validarModoPrivado } from './pareamento.mjs';

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ok = s => normalizar(s).ok;
const motivo = s => { const r = normalizar(s); assert.equal(r.ok, false, JSON.stringify(s)); return r.motivo; };
const V = { configuracaoVerificada: true };

test('R02: literais numéricos com sublinhado logo após o prefixo (PostgreSQL 17)', () => {
    for (const n of ['0o_1_755', '0x_FFFF', '0b_1001', '0O_7', '0X_a_B', '0B_1_0', '0x1F', '0o17', '0b101', '1_000', '1_0.0_1e1_0'])
        assert.equal(normalizar('select ' + n).tokens.filter(t => t.t === 'numero').length, 1, n);
    assert.deepEqual(normalizar('select 0o_1_755').tokens.map(t => t.v), ['select', '0o_1_755']);
    for (const n of ['0x', '0x_', '0x__F', '0xFF_', '0o8', '0b2', '0b_', '0o_', '1_', '1__0', '1e+', '1abc', '0x_G'])
        assert.equal(ok('select ' + n), false, 'deveria rejeitar: ' + n);
});

test('R03: continuação de literal aceita exatamente os espaços do scanner (inclui \\v), nunca bloco', () => {
    const um = s => normalizar(s).ok && normalizar(s).tokens.filter(t => t.t.startsWith('literal')).length;
    for (const sep of ['\n', '\r', '\r\n', ' \n', '\t\n', '\f\n', '\v\n', '\v \t\f\n', '\n\v', '\n \t\f\v\n', '\n-- c\n', ' -- c\n\t'])
        assert.equal(um(`select 'a'${sep}'b'`), 1, JSON.stringify(sep));
    for (const sep of [' ', '\t', '\f', '\v', '\v\f', '/**/\n', '\n/**/', '\n/* c */\n', ' /* c */ \n', '\n/* c */']) {
        const r = normalizar(`select 'a'${sep}'b'`);
        if (r.ok) assert.equal(r.tokens.filter(t => t.t.startsWith('literal')).length, 2, 'não pode continuar: ' + JSON.stringify(sep));
        else assert.equal(r.motivo, 'LITERAIS_ADJACENTES_SEM_QUEBRA', JSON.stringify(sep));
    }
});

test('R01: premissas explícitas e sensibilidade à configuração', () => {
    assert.equal(PREMISSAS_LEXICAS.standard_conforming_strings, 'on');
    assert.equal(PREMISSAS_LEXICAS.situacao, 'premissa_nao_verificada_no_historico');
    assert.equal(sensivelAConfiguracao(normalizar("select 'abc'")), false);
    assert.equal(sensivelAConfiguracao(normalizar("select 'a\\b'")), true);
    assert.equal(sensivelAConfiguracao(normalizar("select U&'d\\0061t'")), true);
    assert.equal(sensivelAConfiguracao(normalizar("select E'a\\'b'")), true);
    assert.equal(sensivelAConfiguracao(normalizar("select E'a\\x41'")), true);
    assert.equal(sensivelAConfiguracao(normalizar("select E'\\101'")), true);
    assert.equal(sensivelAConfiguracao(normalizar("select E'\\u0041'")), true);
    assert.equal(sensivelAConfiguracao(normalizar("select E'a\\nb'")), false);
    const a = "select 'a\\b'", b = "select  'a\\b'";
    assert.deepEqual([comparar(a, b).status, comparar(a, b).motivo], ['nao_comparavel', 'CONFIGURACAO_DESCONHECIDA']);
    assert.equal(comparar(a, b, V).status, 'identico_L1');
    assert.equal(comparar(a, a).status, 'identico_L0'); // bytes iguais: independente de configuração
    assert.equal(comparar("select 'a'", "select  'a'").status, 'identico_L1'); // sem construção sensível
    assert.equal(compararArquivoComInstrucoes("select 'a\\b';", ["select 'a\\b'"]).motivo, 'CONFIGURACAO_DESCONHECIDA');
    assert.equal(compararArquivoComInstrucoes("select 'a\\b';", ["select 'a\\b'"], V).status, 'identico_L1');
    assert.equal(normalizar("select 1").premissas.backslash_quote, 'safe_encoding');
});

test('R01: mudanças de modo léxico e escapes Unicode incompletos são rejeitados', () => {
    for (const t of ['set standard_conforming_strings = off; select 1', "select set_config('standard_conforming_strings','off',false)",
        'set backslash_quote = on', 'set client_encoding = latin1', "select 'x' /* ok */; set server_encoding to x", 'set escape_string_warning = off'])
        assert.equal(motivo(t), 'MODO_LEXER_ALTERADO', t);
    assert.equal(ok('select 1 -- standard_conforming_strings'), true); // só comentário: não altera o modo
    for (const e of ["E'\\u12'", "E'\\u12G4'", "E'\\U0000004'", "E'\\u'", "E'\\ud800'", "E'\\u0000'", "E'\\U00110000'"])
        assert.equal(motivo('select ' + e), 'ESCAPE_UNICODE_INVALIDO', e);
    assert.equal(ok("select E'\\u0041\\U00000042\\x41\\101\\n'"), true);
});

test('R05: fronteiras de instruções — nada de falsa identidade', () => {
    const d = s => dividirInstrucoes(normalizar(s).tokens);
    assert.equal(d('select 1; select 2;').instrucoes.length, 2);
    assert.equal(d('select (1;2)').motivo, 'PONTO_E_VIRGULA_ANINHADO');
    assert.equal(d('select a[1;2]').motivo, 'PONTO_E_VIRGULA_ANINHADO');
    assert.equal(d('create rule r as on insert to t do also (insert into a values(1); insert into b values(2))').motivo, 'PONTO_E_VIRGULA_ANINHADO');
    assert.equal(d('create function f() returns int begin atomic select 1; select 2; end').motivo, 'ESTRUTURA_NAO_RECONHECIDA');
    assert.equal(d('create function f() returns int BEGIN /* x */ ATOMIC select 1; end').motivo, 'ESTRUTURA_NAO_RECONHECIDA');
    assert.equal(d('select (1').motivo, 'DELIMITADORES_DESBALANCEADOS');
    assert.equal(d('select 1)').motivo, 'DELIMITADORES_DESBALANCEADOS');
    assert.equal(d("select ';'; select $$;$$").instrucoes.length, 2); // `;` em literal não é fronteira
    // elemento com várias instruções (o histórico real guarda a migration inteira num elemento): fronteiras do elemento são registradas
    const multi = compararArquivoComInstrucoes('select 1; select 2;', ['select 1; select 2']);
    assert.equal(multi.status, 'identico_L1'); assert.deepEqual(multi.elementosHistorico, [2]);
    assert.deepEqual(compararArquivoComInstrucoes('select 1; select 2;', ['select 1;', 'select 2']).elementosHistorico, [1, 1]);
    // instrução nunca atravessa elementos: o resto sem `;` de um elemento não se junta ao seguinte
    assert.equal(compararArquivoComInstrucoes('select 1 select 2;', ['select 1', 'select 2']).status, 'diferente');
    assert.equal(compararArquivoComInstrucoes('select 1;', ['select 1;;']).motivo, 'ELEMENTO_COM_INSTRUCAO_VAZIA');
    assert.equal(compararArquivoComInstrucoes('select 1; /* x */', ['select 1; /* x */']).status, 'identico_L1');
    assert.equal(compararArquivoComInstrucoes('select 1;\n-- fim', ['select 1;']).status, 'identico_L2');
    assert.equal(compararArquivoComInstrucoes('select 1;', ['-- x']).motivo, 'ELEMENTO_SEM_INSTRUCAO');
    assert.equal(compararArquivoComInstrucoes('select 1;', ['']).motivo, 'ELEMENTO_SEM_INSTRUCAO');
    assert.equal(compararArquivoComInstrucoes('select 1;', ['-- só comentário']).status, 'nao_comparavel');
    // fronteira deslocada: mesmos tokens, elementos diferentes
    const r = compararArquivoComInstrucoes('select 1; select 2 select 3;', ['select 1 select 2', 'select 3']);
    assert.equal(r.status, 'diferente');
    assert.deepEqual(r.divergentes, [0, 1]);
    assert.equal(compararArquivoComInstrucoes('select 1; select 2; select 3;', ['select 1 select 2; select 3']).motivo, 'estrutura_diferente');
    // estruturas não reconhecidas viram nao_comparavel (arquivo e histórico)
    assert.equal(compararArquivoComInstrucoes('create rule r as on insert to t do also (select 1; select 2);', ['select 1']).motivo, 'PONTO_E_VIRGULA_ANINHADO');
    assert.equal(compararArquivoComInstrucoes('select 1;', ['select (1;2)']).origem, 'historico');
    // identidades legítimas continuam
    assert.equal(compararArquivoComInstrucoes('select 1;\nselect 2;', ['select 1', 'select 2;']).status, 'identico_L1');
    assert.equal(compararArquivoComInstrucoes('select 1; -- fim', ['select 1']).status, 'identico_L2');
});

function dir(arquivos) {
    const d = mkdtempSync(join(tmpdir(), 'f2-1b2-aud-'));
    for (const [n, c] of Object.entries(arquivos)) writeFileSync(join(d, n), c);
    return d;
}

test('R06: taxonomia — ausência só é "sem correspondência" quando tudo é comparável', () => {
    const base = { '20260101000000_a.sql': 'create table a(x int);\n', '20260101000001_b.sql': 'create table b(x int);\n' };
    const d1 = dir(base), d2 = dir({ ...base, '20260101000002_ruim.sql': "select 'aberto;\n" });
    const d3 = dir({ '20260101000000_a.sql': 'create table a(x int);\n', '20260101000001_a2.sql': 'create table a(x int);\n' });
    try {
        const hist = { migrations: [
            { version: '20269999000000', name: 'z', statements: ['create table z(x int)'] },
            { version: '20269999000001', name: 'hist_ruim', statements: ["select 'x"] },
            { version: '20260101000000', name: 'a', statements: ['create table a(x int)'] },
        ] };
        const p1 = Object.fromEntries(pareamento(d1, hist).pares.map(x => [x.nome, x]));
        assert.equal(p1.z.classificacao, 'sem_correspondencia_entre_comparaveis');
        assert.equal(p1.hist_ruim.classificacao, 'inconclusivo'); // histórico não comparável
        assert.equal(p1.hist_ruim.historico_inconclusivo.motivo, 'LITERAL_NAO_TERMINADO'); assert.equal(p1.hist_ruim.inconclusivos.length, 0);
        const p2 = Object.fromEntries(pareamento(d2, hist).pares.map(x => [x.nome, x]));
        assert.equal(p2.z.classificacao, 'inconclusivo'); // arquivo local não comparável pode ser o par
        assert.equal(p2.z.inconclusivos.some(i => i.arquivo === '20260101000002_ruim.sql' && i.motivo === 'LITERAL_NAO_TERMINADO'), true);
        assert.equal(p2.a.classificacao, 'identico_L1'); // identidade comprovada prevalece
        // candidatos ambíguos: todos listados, nenhum descartado
        const p3 = pareamento(d3, { migrations: [hist.migrations[2]] }).pares[0];
        assert.equal(p3.ambiguo, true);
        assert.deepEqual(p3.identicos.map(c => c.arquivo), ['20260101000000_a.sql', '20260101000001_a2.sql']);
        assert.equal(pareamento(d3, { migrations: [hist.migrations[2]] }).resumo.ambiguos, 1);
    } finally { for (const x of [d1, d2, d3]) rmSync(x, { recursive: true, force: true }); }
});

test('R07: resultado detalhado exige modo privado explícito e saída fora do repositório', () => {
    const d = dir({ '20260101000000_a.sql': 'select 1;\n' });
    const hist = join(d, 'h.json'); writeFileSync(hist, JSON.stringify({ migrations: [] }));
    const fora = mkdtempSync(join(tmpdir(), 'f2-1b2-priv-'));
    const log = console.log; console.log = () => {};
    try {
        // sem --modo-privado
        assert.throws(() => principal(['--migracoes', d, '--historico', hist, '--saida', join(fora, 'x')]), /modo-privado/);
        assert.equal(existsSync(join(fora, 'x')), false);
        // sem --saida
        assert.throws(() => principal(['--migracoes', d, '--historico', hist, '--modo-privado']), /--saida/);
        // saída dentro do repositório público (cwd é a raiz do repo nos testes)
        assert.throws(() => principal(['--migracoes', d, '--historico', hist, '--modo-privado', '--saida', join(RAIZ, 'docs', 'vazamento')]), /recusada/);
        assert.equal(existsSync(join(RAIZ, 'docs', 'vazamento')), false);
        // symlink para dentro do repo
        symlinkSync(join(RAIZ, 'docs'), join(fora, 'elo'));
        assert.throws(() => principal(['--migracoes', d, '--historico', hist, '--modo-privado', '--saida', join(fora, 'elo', 'novo')]), /recusada/);
        assert.equal(existsSync(join(RAIZ, 'docs', 'novo')), false);
        // modo privado válido
        const s = join(fora, 'ok');
        const { resultado } = principal(['--migracoes', d, '--historico', hist, '--modo-privado', '--saida', s]);
        assert.equal(resultado.privado, true);
        assert.equal(JSON.parse(readFileSync(join(s, 'resultado.json'), 'utf8')).privado, true);
        // sem histórico não há dado privado: exigência não se aplica
        assert.doesNotThrow(() => validarModoPrivado({ saida: join(RAIZ, 'docs', 'x') }));
        // flags desconhecidos e repetidos
        assert.throws(() => principal(['--modo-privado', '--modo-privado']));
        assert.throws(() => principal(['--privado']));
    } finally { console.log = log; for (const x of [d, fora]) rmSync(x, { recursive: true, force: true }); }
});

test('R07: console imprime somente SHA e contagens', () => {
    const d = dir({ '20260101000000_nome_secreto.sql': 'create table tabela_secreta(x int);\n' });
    const hist = join(d, 'h.json');
    writeFileSync(hist, JSON.stringify({ migrations: [{ version: '20260101000000', name: 'nome_secreto', statements: ['create table tabela_secreta(x int)'] }] }));
    const fora = mkdtempSync(join(tmpdir(), 'f2-1b2-priv-'));
    const linhas = []; const log = console.log; console.log = x => linhas.push(String(x));
    try { principal(['--migracoes', d, '--historico', hist, '--modo-privado', '--saida', join(fora, 's')]); } finally { console.log = log; }
    try {
        const t = linhas.join('\n');
        assert.ok(!/nome_secreto|tabela_secreta|20260101000000|create table/.test(t));
        assert.ok(/sha256_resultado/.test(t));
    } finally { for (const x of [d, fora]) rmSync(x, { recursive: true, force: true }); }
});

test('R04: proveniência separa coleta, manifesto e base atual; sem reescrever referências', () => {
    const d = dir({ '20260101000000_a.sql': 'select 1;\n' });
    const fora = mkdtempSync(join(tmpdir(), 'f2-1b2-prov-'));
    const log = console.log; console.log = () => {};
    try {
        const { resultado } = principal(['--migracoes', d, '--saida', fora, '--commit', 'cccc', '--base-atual', 'bbbb', '--coleta-id', 'col1', '--coleta-commit', 'aaaa', '--coleta-em', '2026-01-01T00:00:00Z']);
        assert.deepEqual(resultado.proveniencia.coleta, { id: 'col1', commit_original: 'aaaa', coletado_em: '2026-01-01T00:00:00Z' });
        assert.equal(resultado.proveniencia.commit_manifesto, 'cccc');
        assert.equal(resultado.proveniencia.base_atual_pr, 'bbbb');
        assert.equal(resultado.proveniencia.versao_normalizador, VERSAO_NORMALIZADOR);
        assert.match(VERSAO_NORMALIZADOR, /^f2-1b2a\/\d+$/);
        assert.equal(resultado.privado, false);
        assert.deepEqual(resultado.premissas_lexicas, PREMISSAS_LEXICAS);
    } finally { console.log = log; for (const x of [d, fora]) rmSync(x, { recursive: true, force: true }); }
});

test('R07 (reforço): destino em outro repositório independente, ancestrais, symlinks e ausência do executável git', () => {
    const d = dir({ '20260101000000_a.sql': 'select 1;\n' });
    const hist = join(d, 'h.json'); writeFileSync(hist, JSON.stringify({ migrations: [] }));
    const base = mkdtempSync(join(tmpdir(), 'f2-1b2-ext-'));
    const log = console.log; console.log = () => {};
    const pathOriginal = process.env.PATH;
    const priv = s => ['--migracoes', d, '--historico', hist, '--modo-privado', '--saida', s];
    try {
        // 1) segundo repositório público independente (marcador .git de diretório), destino profundo e inexistente
        const repo2 = join(base, 'outro-repo'); mkdirSync(join(repo2, '.git'), { recursive: true });
        assert.throws(() => principal(priv(join(repo2, 'a', 'b', 'c'))), /repositorio git/);
        assert.equal(existsSync(join(repo2, 'a')), false, 'nada pode ser criado no segundo repositório');
        // 2) .git como ARQUIVO (worktree/submódulo)
        const wt = join(base, 'worktree'); mkdirSync(wt); writeFileSync(join(wt, '.git'), 'gitdir: /x\n');
        assert.throws(() => principal(priv(join(wt, 'saida'))), /repositorio git/);
        // 3) sem o executável git no PATH: a verificação por marcador continua valendo
        process.env.PATH = join(base, 'vazio'); mkdirSync(join(base, 'vazio'));
        assert.throws(() => principal(priv(join(repo2, 'x'))), /repositorio git/);
        assert.throws(() => principal(priv(join(RAIZ, 'docs', 'y'))), /projeto|repositorio/);
        // 3b) repositório criado de verdade com git (quando disponível), também sem o executável durante a validação
        process.env.PATH = pathOriginal;
        const real = join(base, 'repo-real');
        try { mkdirSync(real); execFileSync('git', ['init', '-q', real], { stdio: 'ignore' }); } catch { /* git ausente: coberto pelo marcador */ }
        if (existsSync(join(real, '.git'))) {
            assert.throws(() => principal(priv(join(real, 'q'))), /repositorio git/);
            process.env.PATH = join(base, 'vazio');
            assert.throws(() => principal(priv(join(real, 'q2'))), /repositorio git/);
            process.env.PATH = pathOriginal;
        }
        // 4) symlink de diretório ancestral apontando para o repositório
        symlinkSync(repo2, join(base, 'elo-repo'));
        assert.throws(() => principal(priv(join(base, 'elo-repo', 'z'))), /repositorio git/);
        // 5) destino que é symlink (inclusive pendente)
        const alvo = join(base, 'alvo'); mkdirSync(alvo);
        symlinkSync(alvo, join(base, 'destino-elo'));
        assert.throws(() => principal(priv(join(base, 'destino-elo'))), /symlink/);
        symlinkSync(join(base, 'nao-existe'), join(base, 'pendente'));
        assert.throws(() => principal(priv(join(base, 'pendente'))), /symlink/);
        // 6) arquivos de saída que já são symlinks (para dentro do repositório e pendentes): nada é escrito através deles
        const ok = join(base, 'saida-ok'); mkdirSync(ok);
        symlinkSync(join(repo2, 'resultado-vazado.json'), join(ok, 'resultado.json'));
        assert.throws(() => principal(priv(ok)), /symlink/);
        assert.equal(existsSync(join(repo2, 'resultado-vazado.json')), false);
        const ok2 = join(base, 'saida-ok2'); mkdirSync(ok2);
        writeFileSync(join(base, 'existente.txt'), 'preservar');
        symlinkSync(join(base, 'existente.txt'), join(ok2, 'execucao.json'));
        assert.throws(() => principal(priv(ok2)), /symlink/);
        assert.equal(readFileSync(join(base, 'existente.txt'), 'utf8'), 'preservar');
        // sem histórico (modo público) o arquivo de saída symlink também é recusado
        assert.throws(() => principal(['--migracoes', d, '--saida', ok2]), /symlink/);
        assert.equal(readFileSync(join(base, 'existente.txt'), 'utf8'), 'preservar');
        // 7) diretório externo legítimo funciona, também sem git no PATH
        process.env.PATH = join(base, 'vazio');
        const { resultado } = principal(priv(join(base, 'externo', 'rev')));
        assert.equal(resultado.privado, true);
        assert.deepEqual(readdirSync(join(base, 'externo', 'rev')).sort(), ['execucao.json', 'resultado.json', 'resumo-publico.json']);
    } finally { process.env.PATH = pathOriginal; console.log = log; for (const x of [d, base]) rmSync(x, { recursive: true, force: true }); }
});
