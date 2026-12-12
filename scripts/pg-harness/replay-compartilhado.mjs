// Núcleo compartilhado do replay informativo F4.0.
// Opera somente sobre as migrations locais recebidas pelo chamador e um PostgreSQL descartável.
import * as H from './harness.mjs';

export const LIMITES_REPLAY = Object.freeze({instrucaoMs: 60000, travaMs: 10000});
const SEM_EVIDENCIA = (tentada = false) => ({
    ok: false, tentada, comprovada: false, restantes: null, erros: ['sem evidência de limpeza']
});

function normalizarLimpeza(resultado, tentada) {
    const original = resultado && typeof resultado === 'object' ? resultado : {};
    const comprovada = original.comprovada === true
        && (original.restantes === 0 || original.nenhumRecursoCriado === true);
    return {
        ...original,
        ok: original.ok === true && comprovada,
        tentada,
        comprovada,
        restantes: original.restantes ?? null,
        erros: Array.isArray(original.erros) ? original.erros : []
    };
}

/**
 * Aplica os stubs e as migrations locais, permitindo captura assíncrona enquanto a conexão está aberta.
 * O gancho só roda depois de todas as migrations aplicadas e do catálogo consultado; replay vazio ou
 * com qualquer migration falha é incompleto e nunca pode ser capturado como replay válido.
 * A função tenta fechar a conexão e limpar o recurso em toda saída. `limpeza.tentada` registra a
 * tentativa do wrapper; `limpeza.comprovada` só é verdadeira com confirmação e zero recursos restantes.
 */
export async function executarReplayCompartilhado({
    arquivos, stubs, lerSql, sha256, detectarTransacaoPropria, resumirErro,
    migrations = [], progresso = {}, onAntesDaLimpeza, harness = H, registrar = console.log
}) {
    if (!Array.isArray(arquivos) || typeof lerSql !== 'function' || typeof sha256 !== 'function'
        || typeof detectarTransacaoPropria !== 'function' || !Array.isArray(migrations))
        throw new TypeError('Parâmetros inválidos para executarReplayCompartilhado');
    progresso.migrations = migrations;
    progresso.replayCompleto = false;
    progresso.resultadoReplay = 'incompleto';
    if (onAntesDaLimpeza) progresso.captura = {status: 'nao_executada', motivo: 'replay_incompleto'};
    let banco, c, limpezaTentada = false;
    const limpar = async (erro = null) => {
        if (limpezaTentada) return progresso.limpeza ?? SEM_EVIDENCIA(true);
        if (!banco) {
            const evidencia = erro?.limpeza;
            progresso.limpeza = evidencia
                ? normalizarLimpeza(evidencia, evidencia.tentada === true)
                : SEM_EVIDENCIA(false);
            return progresso.limpeza;
        }
        limpezaTentada = true;
        try {
            progresso.limpeza = normalizarLimpeza(await harness.encerrarBanco(banco), true);
        } catch (erroLimpeza) {
            progresso.limpeza = normalizarLimpeza({
                ok: false, comprovada: false, restantes: null,
                erros: [`erro ao verificar limpeza: ${String(erroLimpeza?.message ?? erroLimpeza).slice(0, 300)}`]
            }, true);
        }
        return progresso.limpeza;
    };
    try {
        banco = await harness.iniciarBanco();
        c = await harness.conectar(banco, 'replay', LIMITES_REPLAY);
        progresso.execucaoId = banco?.id ?? null;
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
        const completo = arquivos.length > 0
            && migrations.length === arquivos.length
            && migrations.every(m => m.resultado === 'aplicada');
        progresso.replayCompleto = completo;
        progresso.resultadoReplay = completo ? 'completo' : 'incompleto';
        if (onAntesDaLimpeza && completo) {
            progresso.captura = {status: 'em_execucao'};
            try {
                await onAntesDaLimpeza(c, progresso);
                progresso.captura = {status: 'concluida'};
            } catch (e) {
                progresso.captura = {status: 'falhou', erro: String(e?.message ?? e).slice(0, 500)};
                throw e;
            }
        }
        try { await c.end(); } catch {}
        await limpar();
        return progresso;
    } catch (e) {
        try { await c?.end(); } catch {}
        await limpar(e);
        if (e && typeof e === 'object') {
            e.limpeza = progresso.limpeza ?? SEM_EVIDENCIA(limpezaTentada);
            if (banco?.id && !e.execucaoId) e.execucaoId = banco.id;
            e.estadoReplay = progresso;
        }
        throw e;
    }
}
