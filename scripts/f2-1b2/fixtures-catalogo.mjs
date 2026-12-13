// Fixtures SINTÉTICAS para os testes da F2.1b.2b (nenhum dado real, nenhum nome do banco hospedado).
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

const sha = t => createHash('sha256').update(t).digest('hex');

export function escreverComManifesto(dir, arquivos) {
    mkdirSync(dir, { recursive: true });
    const linhas = [];
    for (const [nome, conteudo] of Object.entries(arquivos)) {
        const t = typeof conteudo === 'string' ? conteudo : JSON.stringify(conteudo, null, 2) + '\n';
        writeFileSync(join(dir, nome), t); linhas.push(`${sha(t)}  ${nome}`);
    }
    writeFileSync(join(dir, 'manifest.sha256'), linhas.join('\n') + '\n');
    return dir;
}

/** Catálogo hospedado sintético compatível com as migrations sintéticas abaixo (algumas diferenças de propósito). */
export function catalogoHospedadoSintetico() {
    return {
        postgresql: '17.0',
        tabelas: [{ nome: 'sint_a', rls: true, rls_forcada: false }, { nome: 'sint_b', rls: false, rls_forcada: false }, { nome: 'sint_so_hosp', rls: false, rls_forcada: false }],
        colunas: [
            { tabela: 'sint_a', coluna: 'id', tipo: 'integer', udt: 'int4', nula: 'NO', ordem: 1 },
            { tabela: 'sint_a', coluna: 'dono', tipo: 'uuid', udt: 'uuid', nula: 'YES', ordem: 2 },
            { tabela: 'sint_b', coluna: 'id', tipo: 'integer', udt: 'int4', nula: 'YES', ordem: 1 },
        ],
        constraints: [{ tabela: 'sint_a', nome: 'sint_a_pkey', tipo: 'p', validada: true }, { tabela: 'sint_a', nome: 'sint_a_dono_fkey', tipo: 'f', validada: true }],
        indices: [{ tabela: 'sint_a', nome: 'sint_a_pkey', unico: true, primario: true, valido: true }],
        funcoes: [{ nome: 'sint_f', argumentos: '', retorno: 'uuid', security_definer: false }],
        triggers: [],
        views: [{ nome: 'sint_v', opcoes: null }],
        politicas: [{ tabela: 'sint_a', nome: 'sint_pol', comando: 'SELECT', permissiva: 'PERMISSIVE' }],
        grants: [{ tabela: 'sint_a', papel: 'anon', privilegio: 'SELECT' }, { tabela: 'sint_a', papel: 'authenticated', privilegio: 'SELECT' }],
        extensoes: [{ nome: 'plpgsql', versao: '1.0' }, { nome: 'pgcrypto', versao: '1.3' }],
        realtime: [{ publicacao: 'supabase_realtime', schema: 'public', tabela: 'sint_a' }],
    };
}

export const MIGRATIONS_SINTETICAS = {
    '20260101000000_sint_a.sql': `create table public.sint_a (id integer primary key, dono uuid references auth.users(id));
alter table public.sint_a enable row level security;
create policy sint_pol on public.sint_a for select using (dono = auth.uid());
grant select on public.sint_a to anon;
create function public.sint_f() returns uuid language sql as $$ select auth.uid() $$;
`,
    '20260101000001_sint_b.sql': `create table public.sint_b (id integer);
create view public.sint_v as select id from public.sint_b;
alter publication supabase_realtime add table public.sint_a;
`,
};

export function montarFixture({ migrations = MIGRATIONS_SINTETICAS, hospedado = catalogoHospedadoSintetico() } = {}) {
    const raiz = mkdtempSync(join(tmpdir(), 'f2-1b2b-'));
    const arquivosCol = { 'coleta.json': { id: 'sintetica' } };
    for (const [k, v] of Object.entries(hospedado)) arquivosCol[`catalogo-${k}.json`] = v;
    const coleta = escreverComManifesto(join(raiz, 'coleta'), arquivosCol);
    const pareamento = escreverComManifesto(join(raiz, 'pareamento'), {
        'resultado.json': { versao_normalizador: 'f2-1b2a/2', resumo: { por_classificacao: { inconclusivo: 2, identico_L1: 1 } }, pares: [
            { versao: '1', nome: 'x', classificacao: 'inconclusivo' }, { versao: '2', nome: 'y', classificacao: 'inconclusivo' }, { versao: '3', nome: 'z', classificacao: 'identico_L1' }] },
    });
    const dirMig = join(raiz, 'migrations'); mkdirSync(dirMig);
    for (const [n, c] of Object.entries(migrations)) writeFileSync(join(dirMig, n), c);
    return { raiz, coleta, pareamento, dirMig, saida: join(raiz, 'saida') };
}
