// PIL-00 revisão 3. Isolado da demonstração. Só o chamador fornece transporte e destinos.
import { ehData, ehHorario } from '../../../js/core/configuracaoPublica.js';
import { normalizarDadosCliente, AVISOS_ANTES_DO_PAGAMENTO } from '../../../js/core/contratoReservaPublica.js';
import { regrasValidas, respostaValida, visaoValida, esperadoDe, transicaoValida } from '../reserva/validacao.js';

const exigir = (ok, codigo = 'contrato_invalido') => {
    if (!ok) throw new Error(codigo);
};
function campos(obj, lista) {
    exigir(obj && typeof obj === 'object' && !Array.isArray(obj) &&
        Object.keys(obj).sort().join(' ') === lista.split(' ').sort().join(' ') &&
        lista.split(' ').every(k => Object.hasOwn(obj, k)));
}
const comerciais = ['desativado', 'dados_invalidos', 'atendimento_manual', 'fora_do_periodo', 'indisponivel'];
const metodos = ['pix', 'cartao_credito'];
function pedidoValido(p, comHora = true) {
    campos(p, 'data adultos criancas' + (comHora ? ' horario' : ''));
    exigir(ehData(p.data) && (!comHora || ehHorario(p.horario)) &&
        Number.isSafeInteger(p.adultos) && p.adultos > 0 && Number.isSafeInteger(p.criancas) && p.criancas >= 0);
}
function recusa(r, permitidas) {
    if (r?.situacao === 'ok') return false;
    campos(r, 'situacao');
    exigir(permitidas.includes(r.situacao));
    return true;
}
function destino(r, origens) {
    campos(r, 'url');
    exigir(typeof r.url === 'string' && /^https:\/\/[^/]+\//.test(r.url) && !/[\s\\]/.test(r.url));
    let u;
    try { u = new URL(r.url); } catch { throw new Error('destino_invalido'); }
    exigir(u.protocol === 'https:' && !u.username && !u.password && origens.has(u.origin), 'destino_invalido');
}
function conferirIntencao(r, esperado, metodo) {
    campos(r, 'id estado data horario adultos criancas valorCentavos pagamento historico ocorrencias estorno');
    campos(r.pagamento, 'situacao metodo quantidade');
    exigir(typeof r.id === 'string' && /^[a-zA-Z0-9_-]+$/.test(r.id) && Array.isArray(r.historico));
    exigir(['adultos','criancas','valorCentavos'].every(c => Number.isSafeInteger(r[c])) &&
        Number.isSafeInteger(r.pagamento.quantidade));
    // A escolha pertence à tentativa. Preserve o JSON de origem e normalize
    // somente a visão local do checkout quando ainda não há cobrança.
    const p = r.pagamento;
    if (metodo && p.situacao === 'nenhum' && p.metodo === metodo && p.quantidade === 0)
        r = { ...r, pagamento: { ...p, metodo: null } };
    exigir(visaoValida(r, esperado));
    return r;
}

export function criarAdaptadorV1({ transporte, destinos = [], limiteMs = 8000 }) {
    exigir(typeof transporte === 'function' && Number.isFinite(limiteMs) && limiteMs > 0);
    const origens = new Set(destinos);
    const ultimas = new Map();
    const intencoes = new Map();
    const tentativas = new Map();
    let sinal;

    async function requisitar(caminho, { corpo, chave, signal, grupo = caminho } = {}) {
        const headers = { Accept: 'application/json' };
        if (chave !== undefined) {
            exigir(typeof chave === 'string' && /^[A-Za-z0-9_-]{22,64}$/.test(chave), 'chave_invalida');
            headers['Idempotency-Key'] = chave;
        }
        const controlador = new AbortController();
        const cancelar = () => controlador.abort(new Error('cancelado'));
        if (signal?.aborted) throw new Error('cancelado');
        const leitura = corpo === undefined;
        if (leitura) {
            ultimas.get(grupo)?.();
            ultimas.set(grupo, cancelar);
        } else headers['Content-Type'] = 'application/json';
        const limite = setTimeout(() => controlador.abort(new Error('tempo_esgotado')), limiteMs);
        signal?.addEventListener('abort', cancelar, {once:true});
        const interrompida = new Promise((_, rejeitar) => controlador.signal.addEventListener('abort',
            () => rejeitar(controlador.signal.reason), {once:true}));
        try {
            const resposta = await Promise.race([interrompida, transporte('/v1/' + caminho, {
                method: leitura ? 'GET' : 'POST', headers, body: JSON.stringify(corpo),
                signal: controlador.signal, redirect: 'error', cache: 'no-store'
            })]);
            exigir(resposta?.status === 200, 'http_' + (Number.isInteger(resposta?.status) ? resposta.status : 'invalido'));
            exigir(/^application\/json(?:;|$)/i.test(resposta.headers.get('content-type') ?? ''));
            return await Promise.race([interrompida, resposta.json()]);
        } catch (erro) {
            if (controlador.signal.aborted) throw controlador.signal.reason;
            throw new Error(/^http_\d{3}$/.test(erro?.message) ? erro.message : 'sem_resposta_valida');
        } finally {
            clearTimeout(limite);
            signal?.removeEventListener('abort', cancelar);
            if (ultimas.get(grupo) === cancelar) ultimas.delete(grupo);
        }
    }
    async function operacao(caminho, chave, corpo, recusas, signal, pedido) {
        exigir(typeof chave === 'string', 'chave_invalida');
        const r = await requisitar(caminho, { chave, corpo, signal, grupo: chave });
        if (recusa(r, recusas)) return r;
        const checkout = caminho.endsWith('/pagamentos');
        campos(r, checkout ? 'situacao intencao redirecionamento' : 'situacao intencao');
        const anterior = intencoes.get(chave);
        const esperado = anterior ? esperadoDe(anterior) : { ...pedido, valorCentavos:sinal };
        const atual = conferirIntencao(r.intencao, esperado, checkout && corpo.metodo);
        exigir(!anterior || transicaoValida(anterior, atual), 'resposta_antiga');
        if (checkout) {
            destino(r.redirecionamento, origens);
            exigir(atual.estado === 'aberta' && ['nenhum','pendente'].includes(atual.pagamento.situacao));
            exigir(!atual.pagamento.metodo || atual.pagamento.metodo === corpo.metodo);
        }
        intencoes.set(chave, structuredClone(atual));
        return { ...r, intencao: atual };
    }
    return {
        disponibilidade: {
            async obterRegras({signal} = {}) {
                const r = await requisitar('regras', {signal});
                campos(r, 'maximoPessoas sinalCentavos dataMinima dataMaxima');
                exigir(regrasValidas(r) && Number.isSafeInteger(r.sinalCentavos) && Number.isSafeInteger(r.maximoPessoas));
                sinal = r.sinalCentavos;
                return r;
            },
            async consultarDisponibilidade(p, {signal} = {}) {
                pedidoValido(p, false);
                const r = await requisitar('disponibilidade?' + new URLSearchParams(p), {signal, grupo:'agenda'});
                if (recusa(r, comerciais)) return { ...r, horarios: [], garantida:false };
                campos(r, 'situacao data horarios garantida');
                exigir(respostaValida(r) && r.data === p.data && r.garantida === false);
                r.horarios.forEach(h => campos(h, 'horario disponivel'));
                return r;
            }
        },
        pagamento: {
            async preVerificar(p, {signal} = {}) {
                pedidoValido(p);
                const r = await requisitar('pre-verificacao', {corpo:p, signal});
                if (!recusa(r, [...comerciais, 'fora_da_configuracao'])) {
                    campos(r,'situacao disponivel garantida avisos');
                    exigir(r.disponivel === true && r.garantida === false &&
                        JSON.stringify(r.avisos) === JSON.stringify(AVISOS_ANTES_DO_PAGAMENTO));
                }
                return r;
            },
            async iniciar({chaveIdempotencia, pedido, cliente}, {signal} = {}) {
                pedidoValido(pedido);
                const normal = normalizarDadosCliente(cliente);
                exigir(normal.valido && sinal !== undefined);
                return operacao('intencoes', chaveIdempotencia, {pedido, cliente:normal.dados},
                    [...comerciais,'chave_divergente','fora_da_configuracao'], signal, pedido);
            },
            consultar: (chave, {signal} = {}) => operacao('intencoes/atual', chave, undefined, ['inexistente'], signal),
            async pagar(chave, tentativa, {metodo, avisoCiente}, {signal} = {}) {
                exigir(typeof tentativa === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(tentativa));
                exigir(metodos.includes(metodo) && avisoCiente === true);
                const id = JSON.stringify([chave, tentativa]);
                const envio = tentativas.get(id);
                const atual = intencoes.get(chave);
                // Uma consulta pode ter encerrado a intenção desde o clique.
                if (atual && (atual.estado !== 'aberta' ||
                    !['nenhum', 'recusado'].includes(atual.pagamento.situacao))) {
                    return { situacao: 'nao_permitido' };
                }
                exigir(!envio || envio.metodo === metodo, 'tentativa_divergente');
                if (envio?.pendente) return envio.pendente;
                const pendente = operacao('intencoes/atual/pagamentos', chave, {tentativa, metodo, avisoCiente},
                    ['aviso_obrigatorio','tentativa_invalida','metodo_invalido','nao_permitido','indisponivel','inexistente'], signal);
                tentativas.set(id, { metodo, pendente });
                try { return await pendente; }
                finally { tentativas.set(id, { metodo }); }
            }
        }
    };
}
