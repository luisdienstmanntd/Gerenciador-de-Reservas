import { test, expect, vi } from 'vitest';
import { JSDOM } from 'jsdom';
import { readFileSync } from 'node:fs';
import { criarAdaptadorV1 } from './contrato-v1.js';
import { ligarTelefone, ligarRetorno } from '../reserva/retorno.js';
import ex from './exemplos-v1.json';

const chave = 'a'.repeat(32);
const destinos = ['https://provedor.example'];
const iniciar = {...ex.entrada, chaveIdempotencia:chave};
const pagar = [chave, ex.pagamento.tentativa, ex.pagamento];
function simular(...fila) {
    const transporte = vi.fn(() => Response.json(fila.shift()));
    return { ...criarAdaptadorV1({transporte, destinos}), transporte };
}
test('V1 seis operações, duplo clique e pagamento sem vaga', async () => {
    const {disponibilidade:d, pagamento:p, transporte:t} =
        simular(ex.regras,ex.agenda,ex.previa,ex.inicio,ex.checkout,ex.consulta);
    const {data,adultos,criancas} = ex.pedido;
    expect(await d.obterRegras()).toEqual(ex.regras);
    expect(await d.consultarDisponibilidade({data,adultos,criancas})).toEqual(ex.agenda);
    expect(await p.preVerificar(ex.pedido)).toEqual(ex.previa);
    expect(await p.iniciar(iniciar)).toEqual(ex.inicio);
    const [a,b] = await Promise.all([p.pagar(...pagar),p.pagar(...pagar)]);
    expect(a).toEqual(b);
    expect(a.redirecionamento).toEqual(ex.checkout.redirecionamento);
    expect(a.intencao.pagamento.metodo).toBeNull();
    await expect(p.pagar(chave,pagar[1],{...ex.pagamento,metodo:'cartao_credito'})).rejects.toThrow('tentativa_divergente');
    expect(await p.consultar('b'.repeat(32))).toEqual(ex.consulta);
    expect(t.mock.calls.map(([url,o])=>o.method+' '+url.split('?')[0])).toEqual([
        'GET /v1/regras','GET /v1/disponibilidade','POST /v1/pre-verificacao',
        'POST /v1/intencoes','POST /v1/intencoes/atual/pagamentos','GET /v1/intencoes/atual']);
    expect(t.mock.calls[4][1].headers['Idempotency-Key']).toBe(chave);
    expect(JSON.parse(t.mock.calls[4][1].body)).toEqual(ex.pagamento);
});
test('recusas e perda após envio, repetição conserva chave e tentativa', async () => {
    const s = simular({situacao:'indisponivel'}, ex.recusa);
    expect(await s.pagamento.preVerificar(ex.pedido)).toEqual({situacao:'indisponivel'});
    s.transporte.mockRejectedValueOnce(new Error('privado'));
    await expect(s.pagamento.pagar(...pagar)).rejects.toThrow('sem_resposta_valida');
    expect(await s.pagamento.pagar(...pagar)).toEqual(ex.recusa);
    const [,a,b] = s.transporte.mock.calls;
    expect(a[1].body).toEqual(b[1].body);
    expect(a[1].headers).toEqual(b[1].headers);
});
test('rejeita redirecionamento externo, credenciais, prefixos e protocolo inseguro', async () => {
    for (const url of ['https://provedor.example.xyz/a','https://x@provedor.example/a','http://provedor.example/a','javascript:void(0)']) {
        await expect(simular({...ex.checkout,redirecionamento:{url}}).pagamento.pagar(...pagar)).rejects.toThrow();
    }
});
test('conteúdo incompleto, interno, monetário inválido ou divergente', async () => {
    for (const patch of [{historico:undefined},{interno:true},{valorCentavos:'20000'},{valorCentavos:200.5},{valorCentavos:20100}]) {
        const s = simular(ex.regras,{situacao:'ok',intencao:{...ex.inicio.intencao,...patch}});
        await s.disponibilidade.obterRegras();
        await expect(s.pagamento.iniciar(iniciar)).rejects.toThrow('contrato_invalido');
    }
});
test('erros de transporte sem expor o corpo', async () => {
    for (const response of [Response.json(ex.erro,{status:503}),new Response('interno'),new Response('{',{headers:{'content-type':'application/json'}})]) {
        const s = criarAdaptadorV1({transporte:()=>response});
        await expect(s.disponibilidade.obterRegras()).rejects.toThrow(/^(http_503|sem_resposta_valida)$/);
    }
});
test('leitura atrasada, cancelamento e limite de tempo mesmo sem cooperação do transporte', async () => {
    let concluir;
    const t = vi.fn(()=>new Promise(()=>{})).mockImplementationOnce(()=>new Promise(r=>{concluir=r;}))
        .mockResolvedValueOnce(Response.json(ex.regras));
    const d = criarAdaptadorV1({transporte:t,limiteMs:25}).disponibilidade;
    const antiga = expect(d.obterRegras()).rejects.toThrow('cancelado');
    expect(await d.obterRegras()).toEqual(ex.regras);
    concluir(Response.json({...ex.regras,sinalCentavos:1}));
    await antiga;
    const c = new AbortController();
    const atual = d.obterRegras({signal:c.signal});
    c.abort();
    await expect(atual).rejects.toThrow('cancelado');
    await expect(d.obterRegras()).rejects.toThrow('tempo_esgotado');
});
const html = readFileSync(new URL('../reserva.html',import.meta.url),'utf8');
test('sem sessão, status aprovado na URL não confirma', async () => {
    const doc = new JSDOM(html,{url:'https://site.example/?status=approved'}).window.document;
    await ligarRetorno(doc,null);
    expect(doc.querySelector('#estado-retorno').textContent).toContain('Não identificamos');
    expect(doc.querySelector('#ajuda-retorno').hidden).toBe(false);
});
test('colar e corrigir DDI sem máscara brasileira', () => {
    const doc = new JSDOM(html).window.document;
    ligarTelefone(doc);
    const el = doc.querySelector('#whatsapp');
    for (const [entrada,numero] of [['(54) 90000-0000','+5554900000000'],['+54 9 11 5555 0000','+5491155550000'],['+598 99 000 000','+59899000000'],['+1 202 555 0147','+12025550147']]) {
        el.value = entrada;
        el.dispatchEvent(new doc.defaultView.Event('blur'));
        expect(el.value).toBe(numero);
        expect(doc.querySelector('#pais-telefone').textContent).toContain(numero);
    }
});

test('V1 mantém a mesma intenção e não reabre checkout durante a conciliação', async () => {
    const pendente = structuredClone(ex.inicio);
    pendente.intencao.pagamento = { situacao: 'pendente', metodo: 'pix', quantidade: 1 };
    pendente.intencao.historico = ['pendente'];
    const fim = structuredClone(ex.consulta);
    fim.intencao.id = ex.inicio.intencao.id;
    const s = simular(ex.regras, ex.inicio, ex.previa, ex.checkout, pendente, pendente, ex.consulta, fim, pendente);
    const p = s.pagamento;
    await s.disponibilidade.obterRegras();
    await p.iniciar(iniciar);
    await p.preVerificar(ex.pedido);
    await p.pagar(...pagar);
    expect(await p.consultar(chave)).toEqual(pendente);
    expect(await p.consultar(chave)).toEqual(pendente);
    expect(await p.pagar(chave, 'outra-tentativa', ex.pagamento)).toEqual({situacao:'nao_permitido'});
    await expect(p.consultar(chave)).rejects.toThrow();
    expect(await p.consultar(chave)).toEqual(fim);
    await expect(p.consultar(chave)).rejects.toThrow('resposta_antiga');
    expect(s.transporte.mock.calls.filter(([url]) => url.endsWith('/pagamentos'))).toHaveLength(1);
});

test('V1 distingue seleção de método da cobrança e rejeita seleção divergente', async () => {
    const resposta = metodo => {
        const r = structuredClone(ex.checkout);
        r.intencao.pagamento.metodo = metodo;
        return r;
    };
    for (const metodo of [null, 'pix']) {
        const s = simular(ex.regras, ex.inicio, resposta(metodo));
        await s.disponibilidade.obterRegras();
        await s.pagamento.iniciar(iniciar);
        expect((await s.pagamento.pagar(...pagar)).intencao.pagamento).toEqual(ex.inicio.intencao.pagamento);
    }
    const s = simular(ex.regras, ex.inicio, resposta('cartao_credito'));
    await s.disponibilidade.obterRegras();
    await s.pagamento.iniciar(iniciar);
    await expect(s.pagamento.pagar(...pagar)).rejects.toThrow();
});
