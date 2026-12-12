// Testes diferenciais do normalizador contra PostgreSQL 17 DESCARTÁVEL (harness da F4.0, consumido sem alteração).
// Somente SQL sintético escrito neste arquivo: nenhum SQL histórico, nenhum banco hospedado, nenhum segredo.
// O oráculo é o próprio scanner/parser do PostgreSQL: aceitação, valor e dependência de configuração.
// Requer Docker; por isso NÃO faz parte de `npm run test:f2-1b2` (que roda sem Docker).
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { iniciarBanco, conectar, encerrarBanco } from '../pg-harness/harness.mjs';
import { normalizar, sensivelAConfiguracao } from './normalizador-sql.mjs';

let banco, c;
before(async () => { banco = await iniciarBanco(); c = await conectar(banco, 'f2-1b2-dif'); });
after(async () => {
    try { await c?.end(); } catch { /* conexão já encerrada */ }
    const r = banco ? encerrarBanco(banco) : { ok: true, comprovada: true };
    assert.equal(r.ok && r.comprovada, true, 'limpeza do banco descartável não comprovada: ' + JSON.stringify(r));
});

/** Executa e devolve {ok, valor}|{ok:false}. Cada consulta simples é uma instrução independente (autocommit). */
async function pg(sql) {
    try { const r = await c.query({ text: sql, rowMode: 'array' }); return { ok: true, valor: r.rows[0]?.[0] ?? null }; }
    catch (e) { return { ok: false, codigo: e.code }; }
}

test('premissa: o banco descartável é PostgreSQL 17 com as configurações padrão assumidas', async () => {
    assert.equal((await pg('show server_version_num')).valor.startsWith('17'), true);
    assert.equal((await pg('show standard_conforming_strings')).valor, 'on');
    assert.equal((await pg('show backslash_quote')).valor, 'safe_encoding');
    assert.equal((await pg('show server_encoding')).valor, 'UTF8');
});

test('R02 diferencial: literais numéricos — aceitação e valor idênticos ao PostgreSQL', async () => {
    const validos = { '0o_1_755': 1005, '0x_FFFF': 65535, '0b_1001': 9, '0O_7': 7, '0X_a_B': 171, '0B_1_0': 2, '0x1F': 31, '0o17': 15, '0b101': 5, '1_000': 1000, '0x_1_F': 31 };
    for (const [n, v] of Object.entries(validos)) {
        const r = await pg(`select ${n}`);
        assert.equal(r.ok, true, 'PostgreSQL deveria aceitar ' + n);
        assert.equal(Number(r.valor), v, n);
        assert.equal(normalizar('select ' + n).ok, true, 'normalizador deveria aceitar ' + n);
    }
    const invalidos = ['0x', '0x_', '0x__F', '0xFF_', '0o8', '0b2', '0b_', '0o_', '1_', '1__0', '1e+', '1abc', '0x_G', '0b1_', '0o_8'];
    for (const n of invalidos) {
        assert.equal((await pg(`select ${n}`)).ok, false, 'PostgreSQL deveria rejeitar ' + n);
        assert.equal(normalizar('select ' + n).ok, false, 'normalizador deveria rejeitar ' + n);
    }
});

test('R03 diferencial: continuação de literais — corpus combinatório de separadores', async () => {
    const pecas = [' ', '\t', '\f', '\v', '\n', '\r', '--x\n', '/*c*/'];
    const seps = [];
    for (const a of pecas) { seps.push(a); for (const b of pecas) { seps.push(a + b); for (const d of pecas) seps.push(a + b + d); } }
    let continuados = 0, rejeitados = 0, vv = 0;
    for (const sep of seps) {
        const q = `select 'a'${sep}'b'`;
        const esperado = await pg(q);
        const n = normalizar(q);
        assert.equal(n.ok, esperado.ok, `aceitação divergente para ${JSON.stringify(sep)}: pg=${esperado.ok} norm=${n.ok}`);
        if (esperado.ok) {
            const continuado = n.tokens.some(t => t.t === 'literal' && t.v.includes('\u0001'));
            assert.equal(esperado.valor, continuado ? 'ab' : 'a', `valor divergente para ${JSON.stringify(sep)}`);
            if (continuado) continuados++; else vv++;
        } else rejeitados++;
    }
    assert.ok(continuados > 20 && rejeitados > 20, `corpus pouco discriminante: ${continuados}/${rejeitados}`);
    // o caso específico do achado: \v antes da quebra de linha continua o literal
    assert.equal((await pg("select 'a'\v\n'b'")).valor, 'ab');
});

test('R01/R02 diferencial: escapes Unicode e de E-strings — aceitação idêntica', async () => {
    const corpus = [
        "E'\\u0041'", "E'\\U00000042'", "E'\\x41'", "E'\\101'", "E'a\\nb'", "E'\\xZ'", "E'a\\'b'", "E'\\\\'",
        "E'\\u12'", "E'\\u12G4'", "E'\\U0000004'", "E'\\u'", "E'\\U'", "E'\\ud800'", "E'\\U00110000'",
    ];
    for (const e of corpus) {
        const esperado = await pg('select ' + e);
        assert.equal(normalizar('select ' + e).ok, esperado.ok, `divergência em ${e}: pg=${esperado.ok}`);
    }
});

test('R01 diferencial: construções NÃO sensíveis dão o mesmo resultado com standard_conforming_strings on/off; as sensíveis são sinalizadas', async () => {
    const corpus = ["'abc'", "'a''b'", "E'a\\nb'", "E'a\\\\b'", "'a\\b'", "'a\\'", "U&'d\\0061t'", "$$a\\b$$", "B'101'", "X'1F'", "E'a\\'b'", "'a\\\\b'", "N'abc'", "'a'\n'b'", "'x\\'||'y'"];
    let sensiveisDivergentes = 0;
    for (const lit of corpus) {
        const q = 'select ' + lit;
        await pg('set standard_conforming_strings = on'); const on = await pg(q);
        await pg('set standard_conforming_strings = off'); const off = await pg(q);
        await pg('set standard_conforming_strings = on');
        const n = normalizar(q);
        const diverge = on.ok !== off.ok || on.valor !== off.valor;
        if (!sensivelAConfiguracao(n) && n.ok) assert.equal(diverge, false, `construção não sinalizada depende da configuração: ${lit}`);
        if (diverge) { assert.equal(sensivelAConfiguracao(n) || !n.ok, true, `divergência não sinalizada: ${lit}`); sensiveisDivergentes++; }
    }
    assert.ok(sensiveisDivergentes >= 3, 'o corpus deve conter divergências reais entre as configurações');
});

test('R01 diferencial: backslash_quote altera E-strings com \\\' e é sinalizado', async () => {
    const q = "select E'a\\'b'";
    await pg('set backslash_quote = off'); const off = await pg(q);
    await pg('set backslash_quote = safe_encoding'); const padrao = await pg(q);
    assert.equal(padrao.ok, true);
    assert.equal(off.ok, false);
    assert.equal(sensivelAConfiguracao(normalizar(q)), true);
});

test('R05 diferencial: `;` aninhado existe em instruções válidas — o normalizador recusa em vez de dividir', async () => {
    const { dividirInstrucoes } = await import('./normalizador-sql.mjs');
    await pg('begin');
    try {
        assert.equal((await pg('create table dif_a(x int)')).ok, true);
        assert.equal((await pg('create table dif_b(x int)')).ok, true);
        const atomic = 'create function dif_f() returns void language sql begin atomic select 1; select 2; end';
        const regra = 'create rule dif_r as on insert to dif_a do also (insert into dif_b values (1); insert into dif_b values (2))';
        for (const [sql, motivo] of [[atomic, 'ESTRUTURA_NAO_RECONHECIDA'], [regra, 'PONTO_E_VIRGULA_ANINHADO']]) {
            assert.equal((await pg(sql)).ok, true, 'PostgreSQL deveria aceitar: ' + sql);
            const d = dividirInstrucoes(normalizar(sql).tokens);
            assert.equal(d.ok, false); assert.equal(d.motivo, motivo);
        }
        // sanidade: o PostgreSQL também rejeita `;` dentro de parênteses de expressão
        assert.equal((await pg('select (1;2)')).ok, false);
    } finally { await pg('rollback'); }
});
