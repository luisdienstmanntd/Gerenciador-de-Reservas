// Estruturas EXPERIMENTAIS usadas só nos experimentos da F4.0 (esquema descartado ao fim de cada teste).
// Não são o esquema do aplicativo nem da F4.1; não são migrations.
import {readFileSync} from 'node:fs';
import * as H from './harness.mjs';

const MIGRATION_INDICE = new URL('../../supabase/migrations/20261021005822_corrigir_integridade_reservas_notificacoes.sql', import.meta.url);

// Tabela experimental que reproduz as colunas usadas pelo índice real. O índice NÃO é reescrito aqui:
// o DDL é extraído do arquivo de migration do repositório (evita segunda fonte de verdade).
export function ddlIndiceReal() {
    const m = readFileSync(MIGRATION_INDICE, 'utf8').match(/create unique index reservas_posicao_ativa_unica[\s\S]*?;/i);
    if (!m) throw new Error('Índice reservas_posicao_ativa_unica não encontrado na migration; atualizar o harness');
    return m[0].replace('reservas_posicao_ativa_unica', 'reservas_exp_posicao_ativa_unica').replace(/public\.reservas/g, 'reservas_exp');
}

export async function criarReservasExp(c, {comIndice = true} = {}) {
    await c.query(`create table reservas_exp (
        id bigserial primary key, data date not null, original_base text not null, posicao int not null,
        hospede_id uuid, bloqueado boolean not null default false, somente_hospedes boolean not null default false,
        cancelado_em timestamptz, fora_grade_roomservice boolean not null default false, conflito_posicao_legado boolean not null default false)`);
    if (comIndice) await c.query(ddlIndiceReal());
}
export const HOSPEDE = '00000000-0000-0000-0000-0000000000aa';

// Tabela de retenções experimental. `variante` permite criar implementações incorretas para os cenários negativos.
export async function criarRetidas(c, variante = 'correta') {
    const restricao = {
        'correta': ', exclude using gist (data with =, original_base with =, posicao with =, janela with &&)',
        'sem-restricao': '',
        'unico-simples': ', unique (data, original_base, posicao)'
    }[variante];
    await c.query(`create table linha_retida (
        id bigserial primary key, data date not null, original_base text not null, posicao int not null,
        retencao text not null, janela tstzrange not null ${restricao})`);
}

export const T0 = '2099-03-01 20:00:00+00';

export async function reter(c, {data = '2099-03-01', base = '20:00', posicao = 1, retencao, deMin, ateMin}) {
    try {
        await c.query(`insert into linha_retida (data, original_base, posicao, retencao, janela)
            values ($1, $2, $3, $4, tstzrange($5::timestamptz + make_interval(mins => $6), $5::timestamptz + make_interval(mins => $7), '[)'))`,
            [data, base, posicao, retencao, T0, deMin, ateMin]);
        return null;
    } catch (e) { return e.code; }
}

// Duas transações que precisam das datas D1 e D2 em ordens opostas. Retorna quantos deadlocks ocorreram.
export async function duasTransacoes(ctx, ordenar, rotulo) {
    const {observador} = ctx;
    const D1 = '2099-04-01', D2 = '2099-04-02';
    const a = await ctx.conectar('A' + rotulo), b = await ctx.conectar('B' + rotulo);
    const listaA = ordenar ? [D1, D2].sort() : [D1, D2];
    const listaB = ordenar ? [D2, D1].sort() : [D2, D1];
    const travar = (c, d) => H.liquidar(c.query(H.SQL_TRAVAR_DATA, [d]));
    const r = {deadlocks: 0, vitima: null, concluiram: [], primeiroEstadoDeB: null};
    await a.query('begin'); await b.query('begin');
    const pa1 = travar(a, listaA[0]); await pa1.p;
    if (!pa1.ok) throw pa1.erro;
    const pb1 = travar(b, listaB[0]);
    r.primeiroEstadoDeB = await H.estadoDe(observador, b, pb1);
    if (r.primeiroEstadoDeB === 'concluida') {          // cada um segura uma data: ciclo inevitável
        if (!pb1.ok) throw pb1.erro;
        const pa2 = travar(a, listaA[1]); await H.esperarBloqueio(observador, a, pa2);
        const pb2 = travar(b, listaB[1]);
        await Promise.race([pa2.p, pb2.p]);
        for (const [c, p] of [[a, pa2], [b, pb2]]) if (p.fim && !p.ok && p.erro.code === '40P01') { r.deadlocks++; r.vitima = c.nome; await c.query('rollback'); }
        await Promise.all([pa2.p, pb2.p]);
        for (const [c, p] of [[a, pa2], [b, pb2]]) if (p.ok) { await c.query('commit'); r.concluiram.push(c.nome); }
    } else {                                             // B espera atrás de A: sem ciclo
        const pa2 = travar(a, listaA[1]); await pa2.p;
        if (!pa2.ok) throw pa2.erro;
        await a.query('commit'); r.concluiram.push(a.nome);
        await pb1.p; if (!pb1.ok) throw pb1.erro;
        const pb2 = travar(b, listaB[1]); await pb2.p; if (!pb2.ok) throw pb2.erro;
        await b.query('commit'); r.concluiram.push(b.nome);
    }
    return r;
}

// Gatilho EXPERIMENTAL de guarda (T4): trava a data de NEW e recusa posição com retenção ativa no instante autoritativo.
// Sem exceção, sem variável de sessão e sem bypass: a conversão encerra a própria janela antes de inserir.
export async function criarGuarda(c) {
    await c.query(`create function guarda_reservas() returns trigger language plpgsql as $$
        begin
          perform pg_advisory_xact_lock(1, (new.data - date '2000-01-01')::int);
          if exists (select 1 from linha_retida r where r.data = new.data and r.original_base = new.original_base
                     and r.posicao = new.posicao and r.janela @> clock_timestamp()) then
            raise exception 'posicao retida' using errcode = 'RE001';
          end if;
          return new;
        end $$`);
    await c.query(`create trigger trg_guarda before insert or update of data, original_base, posicao, cancelado_em on reservas_exp
        for each row execute function guarda_reservas()`);
}
