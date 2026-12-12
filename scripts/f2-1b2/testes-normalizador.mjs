// Testes do normalizador SQL (F2.1b.2a). Somente dados sintéticos; sem banco, sem rede.
// Cada teste negativo só passa se o defeito for detectado.
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizar, comparar, dividirInstrucoes, dobrarLiterais, fluxoL2, compararArquivoComInstrucoes, hashBytes } from './normalizador-sql.mjs';

const st = (a, b, o) => comparar(a, b, o).status;
const motivo = (s, o) => { const r = normalizar(s, o); assert.equal(r.ok, false, 'deveria ser malformado: ' + JSON.stringify(s)); return r.motivo; };

test('espaço e quebras de linha são irrelevantes em L1', () => {
    assert.equal(st('select 1;', 'select\n\t 1 ;'), 'identico_L1');
    assert.equal(st('select 1;', 'select 1;'), 'identico_L0');
    assert.equal(st('a\r\nb', 'a\nb'), 'identico_L1');
});

test('comentários: removidos só em L2, fora de literais, identificadores e corpos', () => {
    assert.equal(st('select 1; -- x', 'select 1;'), 'identico_L2');
    assert.equal(st('select /* c */ 1', 'select 1'), 'identico_L2');
    assert.equal(st('select 1 -- a', 'select 1 -- b'), 'identico_L2');
    assert.equal(st("select '-- nao e comentario'", "select ''"), 'diferente');
    assert.equal(st("select '/* x */'", "select ''"), 'diferente');
    assert.equal(st('select "a--b"', 'select "ab"'), 'diferente');
});

test('comentários de bloco aninhados', () => {
    assert.equal(st('select /* a /* b */ c */ 1', 'select 1'), 'identico_L2');
    assert.equal(motivo('select /* a /* b */ 1'), 'COMENTARIO_NAO_TERMINADO');
    assert.equal(st('/**/select 1', 'select 1'), 'identico_L2');
    assert.equal(st('select /* a */ /* b */ 1', 'select 1'), 'identico_L2');
    assert.equal(st('select /* a /* b */ */ 1 /* c */', 'select 1 2'), 'diferente');
    assert.equal(st('select /* a /* b */ */ 2', 'select 1'), 'diferente');
});

test('fronteiras de token: comentário vale como separador, nunca como nada', () => {
    assert.equal(st('a/**/b', 'ab'), 'diferente');
    assert.equal(st('a/**/b', 'a b'), 'identico_L2');
    assert.equal(st('a- -b', 'a--b'), 'diferente');
    assert.equal(st('a - b', 'a-b'), 'identico_L1');
    assert.equal(st('x<=y', 'x< =y'), 'diferente');
    assert.equal(st('x<=y', 'x <= y'), 'identico_L1');
    assert.equal(st('select 1 2', 'select 12'), 'diferente');
    assert.equal(st('abc', 'ab c'), 'diferente');
});

test('operadores: casamento mais longo e regra de + e - finais', () => {
    const t = s => normalizar(s).tokens.map(x => x.v);
    assert.deepEqual(t('a<=b'), ['a', '<=', 'b']);
    assert.deepEqual(t('a<>b'), ['a', '<>', 'b']);
    assert.deepEqual(t('a*-b'), ['a', '*', '-', 'b']);
    assert.deepEqual(t('a@-b'), ['a', '@-', 'b']);
    assert.deepEqual(t('a=>b'), ['a', '=>', 'b']);
    assert.deepEqual(t('a::int'), ['a', '::', 'int']);
    assert.deepEqual(t('a+--c\nb'), ['a', '+', '--c', 'b']);
});

test('literais: aspas dobradas, escapes, identificadores', () => {
    assert.equal(st("select 'it''s'", "select 'its'"), 'diferente');
    assert.equal(st("select 'it''s'", "select  'it''s'"), 'identico_L1');
    assert.equal(st("select E'a\\'b'", "select E'a\\'b' "), 'nao_comparavel'); // R01: sensível a backslash_quote sem configuração verificada
    assert.equal(st("select E'a\\'b'", "select E'a\\'b' ", { configuracaoVerificada: true }), 'identico_L1');
    assert.equal(st("select E'a\\'b'", "select 'a\\'b'", { configuracaoVerificada: true }), 'nao_comparavel');
    assert.equal(st('select "A"', 'select "a"'), 'diferente');
    assert.equal(st('select A', 'select a'), 'diferente');
    assert.equal(st('select "a""b"', 'select "a" "b"'), 'diferente');
    assert.equal(st("select U&'d\\0061t\\+000061'", "select U&'d\\0061t\\+000061'"), 'identico_L0');
    assert.equal(st("select X'1F'", "select X'1f'"), 'diferente');
    assert.equal(st("select B'101'", "select B'101'  "), 'identico_L1');
    assert.equal(st("select N'x'", "select 'x'"), 'diferente');
});

test('dollar-quoted: corpo preservado, comentários internos fazem diferença', () => {
    const f = c => `create function f() returns int language sql as $$ select 1 ${c} $$;`;
    assert.equal(st(f(''), f('')), 'identico_L0');
    assert.equal(st(f('-- x'), f('')), 'diferente');
    assert.equal(st(f('/* x */'), f('')), 'diferente');
    assert.equal(st('select $a$ x $$ y $a$', 'select $a$ x $$ y $a$ '), 'identico_L1');
    assert.equal(st('select $a$ x $a$', 'select $b$ x $b$'), 'diferente');
    assert.equal(st('select $$a$$', 'select $$ a $$'), 'diferente');
    assert.equal(st('select $1', 'select $1  '), 'identico_L1');
    assert.equal(st('select a$$b', 'select a$$b'), 'identico_L0');
    const r = normalizar('select a$$b $$x$$');
    assert.deepEqual(r.tokens.map(x => x.t), ['palavra', 'palavra', 'dollar']);
    assert.equal(motivo('select $$ abc'), 'DOLLAR_QUOTE_NAO_TERMINADO');
    assert.equal(motivo('select $tag$ abc $$'), 'DOLLAR_QUOTE_NAO_TERMINADO');
});

test('concatenação de literais depende de quebra de linha', () => {
    const cont = normalizar("select 'ab'\n'cd'");
    assert.equal(cont.ok, true);
    assert.equal(cont.tokens.filter(t => t.t === 'literal').length, 1);
    assert.equal(st("select 'ab'\n'cd'", "select 'abcd'"), 'diferente');
    assert.equal(comparar("select 'ab'\n'cd'", "select 'abcd'").diagnostico.identicoAposDobraDeLiterais, true);
    assert.equal(st("select 'ab'\n'cd'", "select 'ab'\n\n   'cd'"), 'identico_L1');
    assert.equal(st("select 'ab'\n'cd'", "select 'ab' -- c\n'cd'"), 'identico_L2');
    assert.equal(st("select 'ab' -- c\n'cd'", "select 'ab' -- d\n'cd'"), 'identico_L2');
    assert.equal(motivo("select 'ab' 'cd'"), 'LITERAIS_ADJACENTES_SEM_QUEBRA');
    assert.equal(motivo("select 'ab' /* c */ 'cd'"), 'LITERAIS_ADJACENTES_SEM_QUEBRA');
    assert.equal(motivo("select 'ab'\n/* c */ 'cd'"), 'LITERAIS_ADJACENTES_SEM_QUEBRA');
    assert.equal(st("select 'ab' ,\n'cd'", "select 'ab' , 'cd'"), 'identico_L1');
    assert.equal(st("select E'a\\n'\n'b'", "select E'a\\n'\n'b'"), 'identico_L0');
    assert.equal(motivo("select 'ab'\n'cd"), 'LITERAL_NAO_TERMINADO');
    assert.equal(st("select 'ab'\r\n'cd'", "select 'ab'\n'cd'"), 'identico_L1');
    assert.equal(st("select 'a'\n'b'\n'c'", "select 'a'\n'b'"), 'diferente');
    const dobrado = dobrarLiterais(fluxoL2(cont.tokens));
    assert.equal(dobrado.find(t => t.t === 'literal').v, "'abcd'");
});

test('malformados: nunca iguais, nem a si mesmos', () => {
    const casos = {
        "select 'abc": 'LITERAL_NAO_TERMINADO',
        'select "abc': 'IDENTIFICADOR_NAO_TERMINADO',
        'select /* abc': 'COMENTARIO_NAO_TERMINADO',
        'select $$ abc': 'DOLLAR_QUOTE_NAO_TERMINADO',
        "select E'abc\\": 'ESCAPE_PENDENTE',
        "select E'abc\\'": 'LITERAL_NAO_TERMINADO',
        'select ""': 'IDENTIFICADOR_VAZIO',
        'select \u0000': 'NUL',
        'select \u0001': 'CONTROLE',
        'select \u007f': 'CONTROLE',
        'select \u0085': 'CONTROLE',
        'select a ﻿ b': 'BOM_FORA_DO_INICIO',
        '﻿select 1': 'BOM_NAO_ACEITO',
        'select \\gexec': 'CARACTERE_DESCONHECIDO',
        'select {1}': 'CARACTERE_DESCONHECIDO',
        'select $': 'CARACTERE_DESCONHECIDO',
        'select 123abc': 'NUMERO_COM_LIXO',
        'select $1abc': 'PARAMETRO_COM_LIXO',
        'set standard_conforming_strings = off; select 1': 'MODO_LEXER_ALTERADO',
        "SELECT set_config('Standard_Conforming_Strings','off',false)": 'MODO_LEXER_ALTERADO',
        "select U&'x' uescape 'ab'": 'UESCAPE_INVALIDO',
        "select U&'x' uescape '+'": 'UESCAPE_INVALIDO',
        'select U&"" ': 'IDENTIFICADOR_VAZIO',
    };
    for (const [sql, esperado] of Object.entries(casos)) {
        assert.equal(motivo(sql), esperado, JSON.stringify(sql));
        assert.equal(st(sql, sql), 'nao_comparavel', 'bytes idênticos não tornam malformado comparável: ' + JSON.stringify(sql));
        assert.equal(st(sql, 'select 1'), 'nao_comparavel');
    }
    assert.equal(normalizar("select U&'x' uescape '!'").ok, true);
});

test('BOM: rejeitado por padrão; aceito só com parâmetro explícito e registrado', () => {
    const r = normalizar('﻿select 1', { aceitarBom: true });
    assert.equal(r.ok, true);
    assert.equal(r.avisos.bom, true);
    assert.equal(st('﻿select 1', 'select 1', { aceitarBom: true }), 'identico_L1');
    assert.notEqual(hashBytes('﻿select 1'), hashBytes('select 1'));
});

test('UTF-8 e Unicode inválidos', () => {
    assert.equal(motivo(Uint8Array.from([0x73, 0xff, 0xfe])), 'UTF8_INVALIDO');
    assert.equal(motivo(Uint8Array.from([0xc3])), 'UTF8_INVALIDO');
    assert.equal(motivo('select \ud800'), 'UNICODE_INVALIDO');
    assert.equal(normalizar(Buffer.from('select ç from á', 'utf8')).ok, true);
    assert.equal(st(Buffer.from('select 1'), 'select 1'), 'identico_L0');
});

test('negativos: o defeito deve ser detectado', () => {
    assert.equal(st("select 'a'", "select 'b'"), 'diferente');
    assert.equal(st('select 1; select 2;', 'select 2; select 1;'), 'diferente');
    assert.equal(st('select 1; select 2;', 'select 1;'), 'diferente');
    assert.equal(st('select 1; select 2', 'select 1 select 2'), 'diferente');
    assert.equal(st('Select 1', 'select 1'), 'diferente');
    assert.equal(st('select 1.5', 'select 1,5'), 'diferente');
    assert.equal(st('select 1e5', 'select 1E5'), 'diferente');
});

test('números e pontuação', () => {
    const t = s => normalizar(s).tokens.map(x => x.v);
    assert.deepEqual(t('1..2'), ['1', '..', '2']);
    assert.deepEqual(t('a.b'), ['a', '.', 'b']);
    assert.deepEqual(t('x[1]'), ['x', '[', '1', ']']);
    assert.deepEqual(t('.5 5. 1_000 0x1F 1e-3'), ['.5', '5.', '1_000', '0x1F', '1e-3']);
});

test('invariante: recompor os tokens com espaço preserva o fluxo', () => {
    const base = "create table t (a int default 1, b text default 'x''y', \"C\" int); -- fim\n/* b /* c */ */ select $q$ x $q$, E'\\n';";
    const r = normalizar(base);
    assert.equal(r.ok, true);
    const sem = r.tokens.filter(t => t.t !== 'comentario').map(t => t.v).join(' ');
    const r2 = normalizar(sem);
    assert.equal(r2.ok, true);
    assert.deepEqual(fluxoL2(r2.tokens), fluxoL2(r.tokens));
});

test('instruções: divisão em ; e comparação elemento a elemento com o histórico', () => {
    const f = normalizar('create table a(x int);\nupdate a set x = 1;\n');
    assert.equal(dividirInstrucoes(fluxoL2(f.tokens)).instrucoes.length, 2);
    assert.equal(compararArquivoComInstrucoes('create table a(x int);\nupdate a set x = 1;\n', ['create table a(x int)', 'update a set x = 1']).status, 'identico_L1');
    assert.equal(compararArquivoComInstrucoes('create table a(x int); -- c\nupdate a set x = 1;', ['create table a(x int)', 'update a set x = 1']).status, 'identico_L2');
    const um = compararArquivoComInstrucoes('create table a(x int);\nupdate a set x = 1;', ['create table a(x int) update a set x = 1']);
    assert.equal(um.status, 'diferente');
    assert.equal(um.motivo, 'estrutura_diferente');

    assert.equal(compararArquivoComInstrucoes('select 1;', ['select 1;', 'select 1;']).status, 'diferente');
    assert.equal(compararArquivoComInstrucoes('select 1', ["select 'x"]).status, 'nao_comparavel');
    assert.equal(compararArquivoComInstrucoes("select 'x", ['select 1']).status, 'nao_comparavel');
    assert.equal(compararArquivoComInstrucoes('select 1;;select 2;', ['select 1', 'select 2']).status, 'diferente');
});

test('entradas pequenas e degeneradas', () => {
    assert.equal(normalizar('').ok, true);
    assert.equal(st('', '  \n '), 'identico_L1');
    assert.equal(st('', '-- só comentário'), 'identico_L2');
    assert.equal(st('-', '- '), 'identico_L1');
});

test('desempenho: entrada grande e padrões patológicos terminam rápido', () => {
    const t0 = Date.now();
    normalizar("select 'a'" + '\n  '.repeat(20000) + 'x;');
    normalizar('/*'.repeat(5000) + '*/'.repeat(5000));
    assert.equal(normalizar('select ' + "'a'\n".repeat(5000) + "'z'").ok, true);
    assert.ok(Date.now() - t0 < 5000);
});
