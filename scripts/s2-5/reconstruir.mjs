// S2.5 — reconstrução local do zero (PostgreSQL 17 descartável, dados sintéticos) e verificação de integridade.
import {createHash} from 'node:crypto';
import {readFileSync, readdirSync} from 'node:fs';
import * as H from '../pg-harness/harness.mjs';
import {STUBS, temTransacaoPropria} from '../pg-harness/replay-historico.mjs';

const RAIZ = new URL('../../', import.meta.url);
const DIR = new URL('supabase/migrations/', RAIZ);
export const sha = b => createHash('sha256').update(b).digest('hex');
export const HASH_CADEIA_37 = '6b20200014a2c231905cd5ac66e302eb6ddf2b1b443f34dc2e684a7fe449f799';
const lerJson = p => JSON.parse(readFileSync(new URL(p, RAIZ), 'utf8'));

// Privilégios padrão que a plataforma hospedada costuma conceder: simulados para que a comparação seja adversa, não leniente.
export const PLATAFORMA = ['tables', 'sequences', 'functions']
    .map(t => `alter default privileges in schema public grant all on ${t} to anon, authenticated, service_role;`).join('\n');

export function verificarIntegridade() {
    const manifesto = lerJson('docs/S2.4b-manifesto-cadeia.json');
    const noDisco = readdirSync(DIR).filter(f => f.endsWith('.sql')).sort();
    const previstas = manifesto.migrations.map(m => m.arquivo);
    const divergentes = manifesto.migrations.filter(m => sha(readFileSync(new URL(m.arquivo, DIR))) !== m.sha256).map(m => m.arquivo);
    const hashCadeia = sha(manifesto.migrations.map(m => `${sha(readFileSync(new URL(m.arquivo, DIR)))}  ${m.arquivo}`).join('\n'));
    const documentos = readFileSync(new URL('docs/S2.5-proveniencia.sha256', RAIZ), 'utf8').trim().split('\n').map(l => {
        const [esperado, arquivo] = l.split(/\s+/);
        return {arquivo, sha256: esperado, confere: sha(readFileSync(new URL(arquivo, RAIZ))) === esperado};
    });
    // Suíte cumulativa (S2-D23): a comparação é sobre as 37 homologadas; migrations posteriores não entram, mas não podem
    // se intercalar na sequência.
    const sequenciaConfere = JSON.stringify(noDisco.slice(0, previstas.length)) === JSON.stringify(previstas);
    const r = {migrations: previstas.length, sequenciaConfere, divergentes, hashCadeia, documentos};
    r.ok = r.migrations === 37 && r.sequenciaConfere && divergentes.length === 0 && hashCadeia === HASH_CADEIA_37 && documentos.every(d => d.confere);
    r.arquivos = previstas;
    r.posteriores = noDisco.slice(previstas.length);
    return r;
}

export async function aplicar(c, arquivo) {
    const sql = readFileSync(new URL(arquivo, DIR), 'utf8');
    if (temTransacaoPropria(sql)) return c.query(sql);
    await c.query('begin');
    try { await c.query(sql); await c.query('commit'); } catch (e) { await c.query('rollback'); throw e; }
}

// Sobe um banco vazio, aplica stubs + plataforma simulada + migrations na ordem oficial.
export async function reconstruir(arquivos, nome = 's2-5') {
    const banco = await H.iniciarBanco();
    const c = await H.conectar(banco, nome, {instrucaoMs: 60000, travaMs: 10000});
    await c.query(STUBS);
    await c.query(PLATAFORMA);
    const aplicadas = [];
    for (const f of arquivos) {
        await aplicar(c, f);
        aplicadas.push({arquivo: f, transacaoPropria: temTransacaoPropria(readFileSync(new URL(f, DIR), 'utf8'))});
    }
    return {banco, c, aplicadas, isolamento: H.inspecionarIsolamento(banco), versao: (await c.query('show server_version')).rows[0].server_version};
}

export async function encerrar(r) {
    try { await r.c.end(); } catch {}
    return H.encerrarBanco(r.banco);
}
