// Replay INFORMATIVO das migrations existentes em PostgreSQL 17 descartável.
// Não corrige nem altera migrations; não é o esquema de teste da F4.0; não equivale ao banco hospedado
// (a reconciliação é da F2.1a/F2.1b). Cada arquivo roda em transação própria; a falha é registrada e o replay segue.
// Uso: node scripts/pg-harness/replay-historico.mjs
import {mkdirSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import * as H from './harness.mjs';
import {metadados} from './executar.mjs';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const SAIDA = new URL('./saida/', import.meta.url);

// Stubs mínimos do que o Supabase fornece e as migrations assumem. NÃO são esquema do aplicativo.
const STUBS = `
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select 'authenticated'::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create schema extensions;
create publication supabase_realtime;`;

const resumo = msg => String(msg).split('\n')[0].replace(/\s+/g, ' ').slice(0, 160);

const banco = await H.iniciarBanco();
let c;
const saida = [];
try {
    c = await H.conectar(banco, 'replay', {instrucaoMs: 60000, travaMs: 10000});
    const versao = (await c.query('select version() as v')).rows[0].v;
    await c.query(STUBS);
    const arquivos = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
    for (const f of arquivos) {
        const sql = readFileSync(new URL(f, DIR), 'utf8');
        const t = Date.now();
        try { await c.query('begin'); await c.query(sql); await c.query('commit'); saida.push({arquivo: f, resultado: 'aplicada', ms: Date.now() - t}); }
        catch (e) { try { await c.query('rollback'); } catch {} saida.push({arquivo: f, resultado: 'falhou', codigo: e.code ?? null, causa: resumo(e.message), ms: Date.now() - t}); }
    }
    const tabelas = (await c.query(`select count(*)::int n from information_schema.tables where table_schema = 'public'`)).rows[0].n;
    const rel = {tipo: 'replay-historico-informativo', ...metadados(banco, versao), stubsAplicados: ['roles', 'auth.uid/role/jwt/users', 'extensions', 'publication supabase_realtime'],
        migrations: saida, tabelasPublicasAoFinal: tabelas,
        aviso: 'Informativo. Não equivale ao banco hospedado; divergências seguem para a F2.1a/F2.1b (Codex). Nada foi corrigido.'};
    mkdirSync(SAIDA, {recursive: true});
    writeFileSync(new URL('replay-historico.json', SAIDA), JSON.stringify(rel, null, 2));
    for (const s of saida) console.log(`${s.resultado === 'aplicada' ? 'OK   ' : 'FALHA'} ${s.arquivo}${s.causa ? '  → ' + s.causa : ''}`);
    console.log(`\n${saida.filter(s => s.resultado === 'aplicada').length}/${saida.length} migrations aplicadas; ${tabelas} tabelas em public; servidor: ${versao.split(' on ')[0]}`);
} finally {
    try { await c.end(); } catch {}
    H.encerrarBanco();
}
