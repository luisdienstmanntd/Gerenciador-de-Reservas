// Replay INFORMATIVO das migrations existentes em PostgreSQL 17 descartável.
// Não corrige nem altera migrations; não é o esquema de teste da F4.0; não equivale ao banco hospedado
// (a reconciliação é da F2.1a/F2.1b). O sucesso do PROCESSO não significa migrations aprovadas: o status e o
// código de saída distinguem os resultados.
//
// Uso: node scripts/pg-harness/replay-historico.mjs [--estrito]
// Status / saída:  aprovado_integral 0 · aprovado_com_ressalvas 0 (estrito: 14) · parcial 10 · reprovado 11
//                  interrompido 12 (sinal, tempo máximo ou exceção não tratada) · falha_de_infraestrutura 13
// Ressalva: arquivo com BEGIN/COMMIT próprio (atomicidade por arquivo não garantida pelo replay).
import {createHash} from 'node:crypto';
import {appendFileSync, readdirSync, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import * as H from './harness.mjs';
import {gravarRelatorio, metadados} from './executar.mjs';

const DIR = new URL('../../supabase/migrations/', import.meta.url);
const sha = t => createHash('sha256').update(t).digest('hex');

// Stubs mínimos do que o Supabase fornece e as migrations assumem. NÃO são esquema do aplicativo.
export const STUBS = `
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select 'authenticated'::text $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{}'::jsonb $$;
create table auth.users (id uuid primary key default gen_random_uuid(), email text);
create schema extensions;
create publication supabase_realtime;`;

const resumo = msg => String(msg).split('\n')[0].replace(/\s+/g, ' ').slice(0, 160);
// Controle transacional próprio do arquivo (ignorando comentários de linha): o replay não pode afirmar atomicidade por arquivo.
export const temTransacaoPropria = sql => {
    const limpo = sql.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--.*$/gm, '')
        .replace(/\$([A-Za-z_]*)\$[\s\S]*?\$\1\$/g, '')           // corpos de função ($$ ... $$) não são controle transacional
        .replace(/'(?:[^']|'')*'/g, "''");
    return /^\s*(begin|start\s+transaction|commit|rollback|abort)(\s+(work|transaction))?\s*;/im.test(limpo);
};

export function classificar(migrations) {
    const ok = migrations.filter(m => m.resultado === 'aplicada').length;
    if (migrations.length === 0) return 'reprovado';
    if (ok === migrations.length) return 'aprovado_integral';
    return ok === 0 ? 'reprovado' : 'parcial';
}
export const SAIDAS = {aprovado_integral: 0, aprovado_com_ressalvas: 0, parcial: 10, reprovado: 11, interrompido: 12, falha_de_infraestrutura: 13, ressalva_estrita: 14};
// Aprovação integral e aprovação com ressalvas só se distinguem pelo status (e, no modo estrito, pelo código 14).
export const statusFinal = (migrations, ressalvas) => { const s = classificar(migrations); return s === 'aprovado_integral' && ressalvas.length ? 'aprovado_com_ressalvas' : s; };
export const decidirSaida = (status, estrito) => status === 'aprovado_com_ressalvas' && estrito ? SAIDAS.ressalva_estrita : SAIDAS[status];

async function principal() {
    const estrito = process.argv.includes('--estrito');
    const arquivos = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
    const base = {tipo: 'replay-historico-informativo', ...metadados(null), estrito,
        stubs: {sha256: sha(STUBS), descricao: ['roles', 'auth.uid/role/jwt/users', 'extensions', 'publication supabase_realtime']},
        aviso: 'Informativo. Não equivale ao banco hospedado; divergências seguem para a F2.1a/F2.1b (Codex). Nada foi corrigido.'};
    const migrations = [];
    const grava = (status, extra = {}) => gravarRelatorio('replay-historico.json', {...base, status, migrations,
        sha256Conjunto: sha(migrations.map(m => `${m.sha256}  ${m.arquivo}`).join('\n')), ...extra, fim: new Date().toISOString()});
    // Interrupção (sinal/tempo máximo): registra o que houve antes de limpar.
    H.ganchosInterrupcao.push(motivo => { grava('interrompido', {motivo, previstas: arquivos.length}); return SAIDAS.interrompido; });
    let banco, c;
    try {
        banco = await H.iniciarBanco();
        c = await H.conectar(banco, 'replay', {instrucaoMs: 60000, travaMs: 10000});
        base.servidor = (await c.query('select version() as v')).rows[0].v;
        await c.query(STUBS);
        for (const f of arquivos) {
            const sql = readFileSync(new URL(f, DIR), 'utf8');
            const propria = temTransacaoPropria(sql);
            const reg = {arquivo: f, sha256: sha(readFileSync(new URL(f, DIR))), transacao: propria ? 'propria_no_arquivo' : 'envolvida_pelo_replay'};
            const t = Date.now();
            try {
                if (propria) await c.query(sql);                         // não envolver: o BEGIN/COMMIT do arquivo mandaria no controle
                else { await c.query('begin'); await c.query(sql); await c.query('commit'); }
                reg.resultado = 'aplicada';
            } catch (e) {
                try { await c.query('rollback'); } catch {}
                Object.assign(reg, {resultado: 'falhou', codigo: e.code ?? null, causa: resumo(e.message)});
                if (propria) reg.ressalva = 'atomicidade por arquivo não garantida pelo replay; efeitos parciais possíveis, estado posterior incerto';
            }
            reg.ms = Date.now() - t;
            migrations.push(reg);
            console.log(`${reg.resultado === 'aplicada' ? 'OK   ' : 'FALHA'} ${f}${reg.causa ? '  → ' + reg.causa : ''}${propria ? '  [transação própria no arquivo]' : ''}`);
        }
        const tabelas = (await c.query(`select count(*)::int n from information_schema.tables where table_schema = 'public'`)).rows[0].n;
        try { await c.end(); } catch {}
        const limpeza = H.encerrarBanco(banco);
        const ressalvas = migrations.filter(m => m.transacao === 'propria_no_arquivo').map(m => m.arquivo);
        let status = statusFinal(migrations, ressalvas);
        if (!limpeza.ok) status = 'falha_de_infraestrutura';
        grava(status, {tabelasPublicasAoFinal: tabelas, ressalvasDeAtomicidade: ressalvas, limpeza});
        const aplicadas = migrations.filter(m => m.resultado === 'aplicada').length;
        const msg = `Replay ${status.toUpperCase()}: ${aplicadas}/${migrations.length} migrations aplicadas; ${tabelas} tabelas em public; ${base.servidor.split(' on ')[0]}; limpeza ${limpeza.ok ? 'comprovada' : 'NÃO comprovada'}`;
        console.log('\n' + msg);
        if (ressalvas.length) console.log('Ressalva: arquivos com BEGIN/COMMIT próprio (atomicidade por arquivo não garantida): ' + ressalvas.join(', '));
        if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### Replay histórico (informativo)\n**${status}** — ${aplicadas}/${migrations.length} migrations aplicadas. Não equivale ao banco hospedado.\n${ressalvas.length ? `\nRessalva de atomicidade: ${ressalvas.join(', ')}\n` : ''}`);
        process.exit(decidirSaida(status, estrito));
    } catch (e) {
        try { await c?.end(); } catch {}
        const limpeza = banco ? H.encerrarBanco(banco) : (e.limpeza ?? {ok: false, comprovada: false, restantes: null, erros: ['sem evidência de limpeza']});
        grava('falha_de_infraestrutura', {erro: String(e.message).slice(0, 500), ...(e.execucaoId ? {execucaoId: e.execucaoId} : {}), limpeza});
        if (!limpeza.ok) console.error(`LIMPEZA NÃO COMPROVADA${e.execucaoId ? ` — execute: node scripts/pg-harness/limpar.mjs --execucao=${e.execucaoId}` : ''}`);
        console.error('FALHA DE INFRAESTRUTURA: ' + e.message);
        process.exit(SAIDAS.falha_de_infraestrutura);
    }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) principal();
