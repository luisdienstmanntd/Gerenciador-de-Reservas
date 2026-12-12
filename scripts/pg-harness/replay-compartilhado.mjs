// Núcleo compartilhado do replay informativo F4.0.
// Opera somente sobre as migrations locais recebidas pelo chamador e um PostgreSQL descartável.
import * as H from './harness.mjs';

export const LIMITES_REPLAY = Object.freeze({instrucaoMs: 60000, travaMs: 10000});
const SEM_EVIDENCIA = () => ({ok: false, comprovada: false, restantes: null, erros: ['sem evidência de limpeza']});

/**
 * Aplica os stubs e as migrations, permitindo captura assíncrona enquanto a conexão está aberta.
 * O ciclo do banco pertence a esta função para que sucesso, erro do gancho ou erro de infraestrutura
 * sempre fechem a conexão e tentem comprovar a limpeza do recurso descartável.
 */
export async function executarReplayCompartilhado({
    arquivos, stubs, lerSql, sha256, detectarTransacaoPropria, resumirErro,
    migrations = [], progresso = {}, onAntesDaLimpeza, harness = H, registrar = console.log
}) {
    if (!Array.isArray(arquivos) || typeof lerSql !== 'function' || typeof sha256 !== 'function'
        || typeof detectarTransacaoPropria !== 'function' || !Array.isArray(migrations))
        throw new TypeError('Parâmetros inválidos para executarReplayCompartilhado');
    progresso.migrations = migrations;
    let banco, c;
    try {
        banco = await harness.iniciarBanco();
        c = await harness.conectar(banco, 'replay', LIMITES_REPLAY);
        progresso.servidor = (await c.query('select version() as v')).rows[0].v;
        await c.query(stubs);
        for (const f of arquivos) {
            const bytes = await lerSql(f);
            const sql = Buffer.isBuffer(bytes) ? bytes.toString('utf8') : String(bytes);
            const propria = detectarTransacaoPropria(sql);
            const reg = {arquivo: f, sha256: sha256(bytes), transacao: propria ? 'propria_no_arquivo' : 'envolvida_pelo_replay'};
            const t = Date.now();
            try {
                if (propria) await c.query(sql);
                else { await c.query('begin'); await c.query(sql); await c.query('commit'); }
                reg.resultado = 'aplicada';
            } catch (e) {
                try { await c.query('rollback'); } catch {}
                Object.assign(reg, {resultado: 'falhou', codigo: e.code ?? null, causa: resumirErro(e.message)});
                if (propria) reg.ressalva = 'atomicidade por arquivo não garantida pelo replay; efeitos parciais possíveis, estado posterior incerto';
            }
            reg.ms = Date.now() - t;
            migrations.push(reg);
            registrar(`${reg.resultado === 'aplicada' ? 'OK   ' : 'FALHA'} ${f}${reg.causa ? '  → ' + reg.causa : ''}${propria ? '  [transação própria no arquivo]' : ''}`);
        }
        progresso.tabelasPublicasAoFinal = (await c.query(`select count(*)::int n from information_schema.tables where table_schema = 'public'`)).rows[0].n;
        if (onAntesDaLimpeza) await onAntesDaLimpeza(c, progresso);
        try { await c.end(); } catch {}
        progresso.limpeza = harness.encerrarBanco(banco);
        return progresso;
    } catch (e) {
        try { await c?.end(); } catch {}
        let limpeza = SEM_EVIDENCIA();
        try {
            limpeza = banco ? harness.encerrarBanco(banco) : (e.limpeza ?? limpeza);
        } catch (erroLimpeza) {
            limpeza = {ok: false, comprovada: false, restantes: null,
                erros: [`erro ao verificar limpeza: ${String(erroLimpeza?.message ?? erroLimpeza).slice(0, 300)}`]};
        }
        progresso.limpeza = limpeza;
        if (e && typeof e === 'object') {
            e.limpeza = limpeza;
            if (banco?.id && !e.execucaoId) e.execucaoId = banco.id;
            e.estadoReplay = progresso;
        }
        throw e;
    }
}
