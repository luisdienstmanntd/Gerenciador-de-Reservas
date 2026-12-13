// F2.1b.2b contra um PostgreSQL 17 DESCARTÁVEL real (harness F4.0 + função compartilhada da X6), com migrations e
// catálogo hospedado SINTÉTICOS. Requer Docker; roda no workflow f2-1b2-diferencial (não obrigatório).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { principal } from './replay-catalogo.mjs';
import { montarFixture, MIGRATIONS_SINTETICAS } from './fixtures-catalogo.mjs';

const args = f => ['--coleta', f.coleta, '--pareamento', f.pareamento, '--modo-privado', '--saida', f.saida, '--migracoes', f.dirMig, '--commit', 'c'.repeat(40)];
// Commit sintético: a proveniência real é coberta em testes-catalogo (B03); aqui o git é injetado.
const git = { head: () => 'c'.repeat(40), resolver: () => 'c'.repeat(40), alteracoes: () => [] };
const silenciar = async fn => { const log = console.log; console.log = () => {}; try { return await fn(); } finally { console.log = log; } };
const restos = id => execFileSync('docker', ['ps', '-aq', '--filter', `label=osteria.run=${id}`], { encoding: 'utf8' }).trim();
const redes = id => execFileSync('docker', ['network', 'ls', '-q', '--filter', `label=osteria.run=${id}`], { encoding: 'utf8' }).trim();

test('replay real completo: captura depois de TODAS as migrations, compara, sinaliza stubs e comprova a limpeza', async () => {
    const f = montarFixture();
    try {
        const r = await silenciar(() => principal(args(f), { git }));
        assert.equal(r.status, 'concluido', JSON.stringify(r.resultado.replay.migrations));
        assert.equal(r.resultado.replay.migrations.every(m => m.resultado === 'aplicada'), true);
        assert.match(r.resultado.proveniencia.servidor_replay, /^PostgreSQL 17\./);
        // objetos criados pela ÚLTIMA migration só existem se a captura veio após o replay completo
        assert.equal(r.resultado.catalogo_replay.views.some(v => v.nome === 'sint_v'), true);
        const c = r.resultado.categorias;
        assert.equal(c.tabelas.so_hospedado.map(x => x.chave.nome).join(), 'sint_so_hosp');
        assert.equal(c.tabelas.nos_dois.length, 2);
        assert.equal(c.views.nos_dois.length, 1);
        assert.deepEqual(c.constraints.nos_dois.find(x => x.chave.nome === 'sint_a_dono_fkey').flags, ['referencia_objeto_stub']);
        assert.deepEqual(c.funcoes.nos_dois[0].flags, ['referencia_objeto_stub']);
        assert.deepEqual(c.politicas.nos_dois[0].flags, ['referencia_objeto_stub']);
        assert.equal(c.grants.so_hospedado.length, 1);                                  // authenticated SELECT só no hospedado
        assert.equal(c.grants.so_hospedado[0].conclusao, 'inconclusiva');
        assert.equal(c.extensoes.so_hospedado[0].chave.nome, 'pgcrypto');
        assert.equal(c.realtime.nos_dois.length, 1);
        assert.equal(r.resultado.replay.limpeza_comprovada, true);
        const ex = JSON.parse(readFileSync(join(f.saida, 'execucao.json'), 'utf8'));
        assert.equal(restos(ex.execucao_id), '', 'nenhum contêiner restante');
        assert.equal(redes(ex.execucao_id), '', 'nenhuma rede restante');
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('replay real parcial: captura recusada, nada comparado, limpeza comprovada', async () => {
    const f = montarFixture({ migrations: { ...MIGRATIONS_SINTETICAS, '20260101000002_quebrada.sql': 'create table public.sint_c (;\n' } });
    try {
        const r = await silenciar(() => principal(args(f), { git }));
        assert.equal(r.status, 'replay_incompleto'); assert.equal(r.codigoSaida, 21);
        assert.deepEqual(r.resultado.replay.migrations.map(m => m.resultado), ['aplicada', 'aplicada', 'falhou']);
        assert.equal(r.resultado.replay.captura, 'nao_executada');
        assert.equal(r.resultado.catalogo_replay, null); assert.equal(r.resultado.categorias, null);
        assert.equal(r.resultado.replay.limpeza_comprovada, true);
        const ex = JSON.parse(readFileSync(join(f.saida, 'execucao.json'), 'utf8'));
        assert.equal(restos(ex.execucao_id), ''); assert.equal(redes(ex.execucao_id), '');
    } finally { rmSync(f.raiz, { recursive: true, force: true }); }
});

test('replay real: duas execuções independentes produzem resultado.json idêntico', async () => {
    const f = montarFixture(), g = montarFixture();
    try {
        await silenciar(() => principal(args(f), { git }));
        await silenciar(() => principal(args(g), { git }));
        const a = readFileSync(join(f.saida, 'resultado.json'), 'utf8').replaceAll(f.raiz, 'X');
        const b = readFileSync(join(g.saida, 'resultado.json'), 'utf8').replaceAll(g.raiz, 'X');
        assert.equal(a, b);
        assert.notEqual(readFileSync(join(f.saida, 'execucao.json'), 'utf8'), readFileSync(join(g.saida, 'execucao.json'), 'utf8'));
    } finally { for (const x of [f, g]) rmSync(x.raiz, { recursive: true, force: true }); }
});
