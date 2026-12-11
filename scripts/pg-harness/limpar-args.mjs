// Interpretação estrita dos argumentos de limpar.mjs (sem efeitos colaterais; testável).
export const IDADE_PADRAO_MIN = 30;
const CONHECIDOS = new Set(['execucao', 'orfaos', 'tudo-do-harness', 'idade-min']);

export function interpretarArgs(argv) {
    const o = {execucao: undefined, orfaos: false, tudo: false, idadeMin: IDADE_PADRAO_MIN, idadeInformada: false};
    const vistos = new Set();
    for (const a of argv) {
        const m = /^--([a-z-]+)(?:=(.*))?$/s.exec(a);
        if (!m || !CONHECIDOS.has(m[1])) throw new Error(`argumento desconhecido: ${a}`);
        const [, nome, valor] = m;
        if (vistos.has(nome)) throw new Error(`argumento repetido: --${nome}`);
        vistos.add(nome);
        if (nome === 'orfaos' || nome === 'tudo-do-harness') {
            if (valor !== undefined) throw new Error(`--${nome} não aceita valor`);
            if (nome === 'orfaos') o.orfaos = true; else o.tudo = true;
        } else if (nome === 'execucao') {
            if (!/^[0-9a-z]{4,40}$/.test(valor ?? '')) throw new Error('--execucao exige um id válido (--execucao=<id>)');
            o.execucao = valor;
        } else {   // idade-min: ausente => 30; presente => número finito >= 0 explícito, nunca vazio
            if (!/^\d+(\.\d+)?$/.test(valor ?? '')) throw new Error('--idade-min exige um número de minutos (>= 0), ex.: --idade-min=30');
            o.idadeMin = Number(valor); o.idadeInformada = true;
        }
    }
    const modos = ['execucao', 'orfaos', 'tudo-do-harness'].filter(n => vistos.has(n));
    if (modos.length > 1) throw new Error(`modos mutuamente exclusivos: use apenas um entre --execucao, --orfaos e --tudo-do-harness (recebido: ${modos.map(n => '--' + n).join(', ')})`);
    if (vistos.has('idade-min') && !vistos.has('orfaos')) throw new Error('--idade-min só vale junto com --orfaos');
    return o;
}
