// S2.5 — COMPARAÇÃO (elemento C do protocolo C04): especificação × catálogo observado. Não classifica (ver classificacao.mjs).
// Vereditos: conforme | ausente | divergente | extra | nao_verificavel.
import * as E from './especificacao.mjs';
import * as K from './contratos.mjs';

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const ord = a => [...a].sort();
const semEsquemaRef = s => (s ?? '').replaceAll('eep_ref.', 'public.');

// Materializa as expressões DA ESPECIFICAÇÃO num esquema de referência, para normalizar pelo próprio PostgreSQL.
// Chamar depois de capturar(), na mesma transação (desfeita por quem chama).
export async function referencia(c) {
    const q = async (sql, p = []) => (await c.query(sql, p)).rows;
    await c.query(`set local search_path = ''`);
    await c.query('create schema eep_ref');
    const ref = {colunas: {}, checks: {}, indices: {}, contrato: {indices: {}, checks: {}}, erros: []};
    const tentar = async (rotulo, sql) => {
        await c.query('savepoint r');
        try { await c.query(sql); await c.query('release savepoint r'); return true; }
        catch (e) { await c.query('rollback to savepoint r'); ref.erros.push({rotulo, codigo: e.code, mensagem: e.message}); return false; }
    };
    for (const t of E.TABELAS) {
        const defs = t.colunas.map(c_ => `${c_.nome} ${c_.tipo}${typeof c_.padrao === 'string' && c_.padrao !== '*' ? ` default ${c_.padrao}` : ''}`);
        if (!await tentar(t.id, `create table eep_ref.${t.nome} (${defs.join(', ')})`)) continue;
        for (const x of await q(`select a.attname nome, pg_catalog.format_type(a.atttypid,a.atttypmod) tipo, pg_catalog.pg_get_expr(d.adbin,d.adrelid) padrao
            from pg_catalog.pg_attribute a left join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
            where a.attrelid = ('eep_ref.' || $1)::pg_catalog.regclass and a.attnum > 0`, [t.nome])) ref.colunas[`${t.nome}.${x.nome}`] = x;
        ref.checks[t.nome] = [];
        for (const [k, expr] of t.checks.entries()) {
            const nome = `ck_${t.nome}_${k}`;
            if (!await tentar(`${t.id}:check:${k}`, `alter table eep_ref.${t.nome} add constraint ${nome} check (${expr})`)) { ref.checks[t.nome].push({expr, def: null}); continue; }
            const def = (await q(`select pg_catalog.pg_get_constraintdef(oid) d from pg_catalog.pg_constraint where conname = $1`, [nome]))[0].d;
            ref.checks[t.nome].push({expr, def});
        }
    }
    for (const i of E.INDICES) {
        const nome = `ix_${i.id.toLowerCase()}`;
        if (!await tentar(i.id, `create ${i.unico ? 'unique ' : ''}index ${nome} on eep_ref.${i.tabela} (${i.colunas})${i.onde ? ` where ${i.onde}` : ''}`)) continue;
        ref.indices[i.id] = (await q(`select (select array_agg(pg_catalog.pg_get_indexdef(x.indexrelid,k,true) || case when x.indoption[k-1] & 1 = 1 then ' desc' else '' end order by k) from generate_series(1,x.indnkeyatts) k) colunas,
            pg_catalog.pg_get_expr(x.indpred,x.indrelid) onde from pg_catalog.pg_index x where x.indexrelid = ('eep_ref.' || $1)::pg_catalog.regclass`, [nome]))[0];
    }
    // Contratos (contratos.mjs): sobre cópias temporárias das tabelas reais, só para normalizar a expressão do contrato.
    const copias = new Set();
    const copia = async t => {
        if (!copias.has(t) && await tentar(`contrato:${t}`, `create table eep_ref.ct_${t} (like public.${t})`)) copias.add(t);
        return copias.has(t);
    };
    for (const [k, i] of K.INDICES_CONTRATO.entries()) {
        if (!await copia(i.tabela) || !await tentar(`contrato:${i.nome}`, `create ${i.unico ? 'unique ' : ''}index ct_ix_${k} on eep_ref.ct_${i.tabela} (${i.colunas})${i.onde ? ` where ${i.onde}` : ''}`)) continue;
        ref.contrato.indices[i.nome] = {tabela: i.tabela, unico: i.unico, ...(await q(`select (select array_agg(pg_catalog.pg_get_indexdef(x.indexrelid,k,true) || case when x.indoption[k-1] & 1 = 1 then ' desc' else '' end order by k) from generate_series(1,x.indnkeyatts) k) colunas,
            pg_catalog.pg_get_expr(x.indpred,x.indrelid) onde from pg_catalog.pg_index x where x.indexrelid = ('eep_ref.' || $1)::pg_catalog.regclass`, [`ct_ix_${k}`]))[0]};
    }
    for (const [k, x] of K.CHECKS_CONTRATO.entries()) {
        if (!await copia(x.tabela) || !await tentar(`contrato:${x.nome}`, `alter table eep_ref.ct_${x.tabela} add constraint ct_ck_${k} check (${x.expr})`)) continue;
        ref.contrato.checks[x.nome] = {tabela: x.tabela, def: (await q(`select pg_catalog.pg_get_constraintdef(oid) d from pg_catalog.pg_constraint where conname = $1`, [`ct_ck_${k}`]))[0].d};
    }
    return ref;
}

// `eq` (equivalencias.mjs, escrito DEPOIS da observação): nomes de função diferentes dos da EEP. Nunca produz "conforme":
// o item compara os atributos da função equivalente e registra a diferença `nome` para classificação.
export function comparar(cat, ref, baseline, eq = {}, fontes = new Map()) {
    // Atributos de uma função contra a última definição no texto das migrations (contrato homologado).
    const chaveFn = f => `${f.esquema}.${f.nome}/${f.args ? f.args.split(', ').length : 0}`;
    const corpoDifere = f => { const k = fontes.get(chaveFn(f)); return !k || k.corpo !== f.corpo.replace(/\r\n/g, '\n'); };
    const contratoFn = f => {
        const k = fontes.get(chaveFn(f));
        if (!k) return ['sem-contrato'];
        const d = [];
        if (corpoDifere(f)) d.push('corpo');
        if (k.ret && f.ret !== k.ret) d.push('retorno');
        if (f.definer !== k.definer) d.push('security');
        if (f.vol !== k.vol) d.push('volatilidade');
        if (f.config.includes('search_path=""') !== k.searchPathVazio) d.push('search_path');
        if (f.exec.length) d.push('execute');
        if (f.exec_public) d.push('execute_public');
        return d;
    };
    const itens = [];
    const item = (id, categoria, objeto, o, veredito, esperado, observado, evidencia) => itens.push({
        id, categoria, objeto, requisito: o.req ?? 'EEP', secao: o.sec, aceite: o.ac ?? '—', esperado, observado, veredito, evidencia});
    const v = ok => ok ? 'conforme' : 'divergente';
    const pub = l => l.filter(x => x.esquema === 'public');

    // ---- 5.1 tabelas e colunas
    const tabelas = pub(cat.relacoes).filter(r => r.tipo === 'r' || r.tipo === 'p');
    for (const t of E.TABELAS) {
        const o = {...t, sec: t.sec};
        const existe = tabelas.some(r => r.nome === t.nome);
        item(`TAB:${t.id}`, '5.1', t.nome, o, existe ? 'conforme' : 'ausente', 'tabela em public', existe ? 'presente' : 'ausente', 'pg_class');
        if (!existe) continue;
        const cols = pub(cat.colunas).filter(x => x.tabela === t.nome);
        for (const c of t.colunas) {
            const obs = cols.find(x => x.nome === c.nome), r = ref.colunas[`${t.nome}.${c.nome}`];
            const id = `COL:${t.nome}.${c.nome}`, nome = `${t.nome}.${c.nome}`;
            const esp = {tipo: r?.tipo ?? c.tipo, nulo: c.nulo ?? 'não especificado', padrao: c.padrao === undefined ? 'não especificado' : c.padrao === '*' ? 'exigido (valor livre)' : (r?.padrao ?? null)};
            if (!obs) { item(id, '5.1', nome, o, 'ausente', esp, null, 'pg_attribute'); continue; }
            const dif = [];
            if (obs.tipo !== (r?.tipo ?? c.tipo)) dif.push('tipo');
            if (c.nulo !== undefined && obs.nulo !== c.nulo) dif.push('nulabilidade');
            if (c.padrao === '*') { if (!obs.padrao) dif.push('padrao'); }
            else if (c.padrao !== undefined && semEsquemaRef(obs.padrao) !== semEsquemaRef(r?.padrao)) dif.push('padrao');
            if (obs.identidade) dif.push('identidade');
            if (obs.gerada) dif.push('gerada');
            item(id, '5.1', nome, o, v(!dif.length), esp, {tipo: obs.tipo, nulo: obs.nulo, padrao: obs.padrao, ...(dif.length ? {diferencas: dif} : {})}, 'pg_attribute/pg_attrdef');
        }
        for (const x of cols.filter(x => !t.colunas.some(c => c.nome === x.nome)))
            {
            const k = K.COLUNAS_LEGADAS[`${t.nome}.${x.nome}`];
            const dif = k && ['tipo', 'nulo', 'padrao'].filter(a => k[a] !== x[a]);
            item(`COL:${t.nome}.${x.nome}`, '5.1', `${t.nome}.${x.nome}`, o, 'extra', 'não prevista', {tipo: x.tipo, nulo: x.nulo, padrao: x.padrao, ...(k ? {contrato: true, diferencas: dif} : {})}, 'pg_attribute');
        }
    }
    for (const r of tabelas.filter(r => !E.TABELAS.some(t => t.nome === r.nome)))
        item(`TAB:extra:${r.nome}`, '5.1', r.nome, {sec: '§4'}, 'extra', 'não prevista', 'presente', 'pg_class');

    // ---- 5.2 integridade
    for (const t of E.TABELAS) {
        if (!tabelas.some(r => r.nome === t.nome)) continue;
        const rs = pub(cat.restricoes).filter(x => x.tabela === t.nome);
        const pk = rs.find(x => x.tipo === 'p');
        item(`PK:${t.nome}`, '5.2', `${t.nome} PK`, t, !pk ? 'ausente' : v(igual(pk.colunas, t.pk)), t.pk, pk?.colunas ?? null, 'pg_constraint');
        const usados = new Set();
        for (const [k, chk] of (ref.checks[t.nome] ?? []).entries()) {
            const achado = chk.def && rs.find(x => x.tipo === 'c' && !usados.has(x.nome) && semEsquemaRef(x.def) === semEsquemaRef(chk.def));
            if (achado) usados.add(achado.nome);
            item(`CHK:${t.nome}:${k}`, '5.2', `${t.nome} CHECK (${chk.expr})`, t, !chk.def ? 'nao_verificavel' : achado ? (achado.validada ? 'conforme' : 'divergente') : 'ausente',
                semEsquemaRef(chk.def) || chk.expr, achado ? achado.def : null, achado ? `pg_constraint ${achado.nome}` : 'nenhuma CHECK com a mesma forma normalizada');
        }
        for (const x of rs.filter(x => x.tipo === 'c' && !usados.has(x.nome)))
            {
            const k = ref.contrato.checks[x.nome];
            const ok = k && k.tabela === t.nome && x.validada && semEsquemaRef(x.def) === semEsquemaRef(k.def).replaceAll('ct_', '');
            item(`CHK:${t.nome}:extra:${x.nome}`, '5.2', `${t.nome} CHECK ${x.nome}`, t, 'extra', 'não prevista', x.def, k ? (ok ? 'pg_constraint; igual ao contrato homologado' : 'pg_constraint; DIFERE do contrato homologado') : 'pg_constraint');
        }
        const fksUsadas = new Set();
        for (const f of t.fks ?? []) {
            const achado = rs.find(x => x.tipo === 'f' && igual(x.colunas, f.colunas));
            if (achado) fksUsadas.add(achado.nome);
            const acao = {r: 'restrict', c: 'cascade', a: 'no action', n: 'set null', d: 'set default'}[achado?.ao_excluir];
            const refObs = achado && (achado.ref.includes('.') ? achado.ref : `public.${achado.ref}`);
            const ok = achado && refObs === f.ref && igual(achado.ref_colunas, f.refColunas) && (f.aoExcluir === undefined || acao === f.aoExcluir);
            item(`FK:${t.nome}.${f.colunas.join('+')}`, '5.2', `${t.nome} FK ${f.colunas}`, t, !achado ? 'ausente' : v(ok),
                {ref: f.ref, aoExcluir: f.aoExcluir ?? 'não especificado'}, achado ? {ref: refObs, aoExcluir: acao} : null, 'pg_constraint');
        }
        for (const x of rs.filter(x => x.tipo === 'f' && !fksUsadas.has(x.nome)))
            item(`FK:${t.nome}:extra:${x.nome}`, '5.2', `${t.nome} FK ${x.colunas}`, t, (t.semFk ?? []).some(n => x.colunas.includes(n)) ? 'divergente' : 'extra', 'sem FK prevista', x.def, 'pg_constraint');
        for (const n of t.semFk ?? [])
            if (!rs.some(x => x.tipo === 'f' && x.colunas.includes(n))) item(`SEMFK:${t.nome}.${n}`, '5.2', `${t.nome}.${n} sem FK`, t, 'conforme', 'sem FK', 'sem FK', 'pg_constraint');
        for (const x of rs.filter(x => x.tipo === 'u' || x.tipo === 'x'))
            item(`UNQ:${t.nome}:${x.nome}`, '5.2', `${t.nome} ${x.nome}`, t, 'extra', 'não prevista', x.def, 'pg_constraint');
        for (const x of rs.filter(x => x.diferivel))
            item(`DIF:${t.nome}:${x.nome}`, '5.2', `${t.nome} ${x.nome} diferível`, t, 'extra', 'nenhuma restrição diferível prevista', x.def, 'pg_constraint');
    }

    // ---- 5.3 índices (por estrutura)
    const usadosIx = new Set();
    for (const i of E.INDICES) {
        const r = ref.indices[i.id];
        const cand = pub(cat.indices).filter(x => x.tabela === i.tabela);
        const mesmo = x => r && x.unico === i.unico && x.valido && igual(x.colunas, r.colunas) && semEsquemaRef(x.onde) === semEsquemaRef(r.onde);
        const achado = cand.find(x => mesmo(x) && !usadosIx.has(x.nome));
        const parcial = !achado && r && cand.find(x => igual(x.colunas, r.colunas) && !usadosIx.has(x.nome) && !x.primario);
        if (achado) usadosIx.add(achado.nome);
        item(`IDX:${i.id}`, '5.3', `${i.id} ${i.tabela}(${i.colunas})`, i, !r ? 'nao_verificavel' : achado ? 'conforme' : parcial ? 'divergente' : 'ausente',
            {unico: i.unico, colunas: i.colunas, onde: i.onde}, (achado || parcial) ? {nome: (achado || parcial).nome, unico: (achado || parcial).unico, colunas: (achado || parcial).colunas, onde: (achado || parcial).onde} : null, 'pg_index');
    }
    for (const x of pub(cat.indices).filter(x => !usadosIx.has(x.nome) && !x.primario))
        {
        const k = ref.contrato.indices[x.nome];
        const dif = k && ['tabela', 'unico', 'colunas', 'onde'].filter(a => JSON.stringify(a === 'onde' ? semEsquemaRef(k[a]) : k[a]) !== JSON.stringify(a === 'onde' ? semEsquemaRef(x[a]) : x[a]));
        if (k && !x.valido) dif.push('invalido');
        item(`IDX:extra:${x.nome}`, '5.3', `${x.nome} (${x.tabela})`, {sec: '§5.10'}, 'extra', 'não previsto', {unico: x.unico, colunas: x.colunas, onde: x.onde, ...(k ? {contrato: true, diferencas: dif} : {})}, 'pg_index');
    }

    // ---- 5.4 funções
    const usadas = new Set();
    for (const f of E.FUNCOES) {
        const nomes = eq[f.id] ?? [f.nome];
        const porNome = cat.funcoes.filter(x => nomes.includes(x.nome) && (x.esquema === 'public' || f.qualquerEsquema || eq[f.id]));
        const o = {...f, req: f.dependente ? '§10.1 item 3 (dependente de auditoria)' : 'EEP §4/§6'};
        const nome = `${f.id} ${f.nome}`;
        if (!porNome.length) { item(`FUN:${f.id}`, '5.4', nome, o, 'ausente', assinatura(f), null, 'pg_proc'); continue; }
        porNome.forEach(x => usadas.add(x.assinatura));
        const x = porNome.find(x => f.args === undefined || x.args === tipos(f.args)) ?? porNome[0];
        const dif = [];
        if (f.args !== undefined && x.args !== tipos(f.args)) dif.push('parametros');
        if (f.ret !== undefined && x.ret !== tipos(f.ret)) dif.push('retorno');
        if (f.definer !== undefined && x.definer !== f.definer) dif.push('security');
        if (f.vol !== undefined && x.vol !== f.vol) dif.push('volatilidade');
        if (!x.config.some(k => k === 'search_path=""')) dif.push('search_path');
        if (new Set(porNome.map(p => p.nome)).size < porNome.length) dif.push('sobrecargas');
        if (eq[f.id] && !nomes.includes(f.nome) || eq[f.id] && x.nome !== f.nome) dif.push('nome');
        if (f.exec !== undefined) {
            const obs = x.exec.filter(r => !E.PAPEIS_FORA_DA_MATRIZ.includes(r) && r !== 'bi_leitura' && r !== 'api_servidor');
            const extras = x.exec.filter(r => ['bi_leitura', 'api_servidor'].includes(r));
            if (!igual(ord(obs), ord(f.exec)) || extras.length) dif.push('execute');
        }
        if (x.exec_public) dif.push('execute_public');
        // E2-02: corpo igual ao integrado; segunda função/sobrecarga não passa sem verificação; service_role (E2-04).
        if (corpoDifere(x)) dif.push('corpo');
        for (const p of porNome.filter(p => p !== x)) {
            const chave = chaveFn(p);
            if (K.APOIO.includes(chave) ? contratoFn(p).length : corpoDifere(p) || !igual(p.exec, x.exec) || p.exec_public || p.definer !== x.definer)
                dif.push(`secundaria:${p.assinatura}`);
        }
        if (porNome.some(p => p.exec.includes('service_role') !== (p === x && K.SERVICE_ROLE.execute.includes(f.id)))) dif.push('execute_service_role');
        item(`FUN:${f.id}`, '5.4', nome, o, v(!dif.length), assinatura(f),
            {esquema: x.esquema, args: x.args, ret: x.ret, definer: x.definer, vol: x.vol, config: x.config, exec: x.exec, parametros: x.parametros, ...(porNome.length > 1 ? {sobrecargas: porNome.map(p => p.assinatura)} : {}), ...(dif.length ? {diferencas: dif} : {})}, `pg_proc ${x.assinatura}`);
    }
    for (const x of pub(cat.funcoes).filter(x => !usadas.has(x.assinatura)))
        item(`FUN:extra:${x.nome}(${x.args})`, '5.4', x.assinatura, {sec: '§4'}, 'extra', 'não inventariada', {ret: x.ret, definer: x.definer, vol: x.vol, config: x.config, exec: x.exec, exec_public: x.exec_public,
            contrato: K.APOIO.includes(chaveFn(x)), diferencas: contratoFn(x)}, 'pg_proc');

    // ---- 5.5 gatilhos
    const usadosG = new Set();
    const funcoesDe = g => g.funcao === undefined ? null : (eq[E.FUNCOES.find(f => f.nome === g.funcao)?.id] ?? [g.funcao]);
    const procurar = (g, filtro) => {
        const funcoes = funcoesDe(g);
        const y = pub(cat.gatilhos).find(y => y.tabela === g.tabela && !usadosG.has(`${y.tabela}:${y.nome}`) && filtro(y, funcoes));
        if (y) usadosG.add(`${y.tabela}:${y.nome}`);
        return y;
    };
    // Duas passagens: primeiro os pareamentos exatos de TODOS os gatilhos; só depois o pareamento aproximado pela função,
    // para um gatilho ausente não tomar o de outro item que usa a mesma função.
    const exatos = new Map(E.GATILHOS.map(g => [g, procurar(g, (y, funcoes) => y.momento === g.momento && (g.nivel === undefined || y.nivel === g.nivel) &&
        y.diferido === g.diferido && igual(ord(y.eventos), ord(g.eventos)) && (funcoes === null || funcoes.includes(y.funcao)))]));
    for (const g of E.GATILHOS) {
        const porFuncao = !exatos.get(g) && funcoesDe(g) && procurar(g, (y, funcoes) => funcoes.includes(y.funcao));
        const achado = exatos.get(g) || porFuncao;
        const dif = [];
        if (porFuncao) dif.push('momento/eventos/nivel');
        if (achado) {
            if (g.funcao && achado.funcao !== g.funcao) dif.push('nome-da-funcao');
            if (achado.ativo !== 'O') dif.push('desativado');
            if (achado.com_condicao) dif.push('condicao');
            if (g.colunas !== undefined && !igual(achado.colunas, ord(g.colunas))) dif.push('colunas');
            if (g.diferido && !achado.diferivel) dif.push('diferimento');
        }
        item(`TRG:${g.id}`, '5.5', `${g.id.split(':')[0]} ${g.tabela} → ${g.funcao ?? 'verificação diferida'}`, g, !achado ? 'ausente' : v(!dif.length),
            {momento: g.momento, eventos: g.eventos, nivel: g.nivel ?? 'não especificado', diferido: g.diferido, colunas: g.colunas ?? 'não especificadas'},
            achado ? {nome: achado.nome, momento: achado.momento, eventos: achado.eventos, nivel: achado.nivel, diferido: achado.diferido, colunas: achado.colunas, funcao: `${achado.funcao_esquema}.${achado.funcao}`, ...(dif.length ? {diferencas: dif} : {})} : null, 'pg_trigger');
    }
    const chaveG = g => `${g.esquema}.${g.tabela}.${g.nome}`;
    const auditoria = new Map(K.GATILHOS_AUDITORIA.map(g => [chaveG(g), g]));
    for (const x of cat.gatilhos.filter(x => !(x.esquema === 'public' && usadosG.has(`${x.tabela}:${x.nome}`)) && !auditoria.has(chaveG(x)))) {
        const k = K.GATILHOS_LEGADOS.find(g => chaveG(g) === chaveG(x));
        item(`TRG:extra:${x.esquema}.${x.tabela}.${x.nome}`, '5.5', `${x.tabela}.${x.nome}`, {sec: '§6.7'}, 'extra', 'não previsto',
            {momento: x.momento, eventos: x.eventos, nivel: x.nivel, diferido: x.diferido, funcao: `${x.funcao_esquema}.${x.funcao}`, ativo: x.ativo, ...(k ? {contrato: true, diferencas: K.diferencasGatilho(k, x)} : {})}, 'pg_trigger');
    }

    // ---- 5.6 auditoria definitiva (estrutural; comportamento = test:s2-4b)
    const aud = (id, objeto, ok, esperado, observado, evidencia, sec = '§5.4') => item(`AUD:${id}`, '5.6', objeto, {sec, req: 'B04, A10, E-07', ac: 'AC-LOG-06..15'}, v(ok), esperado, observado, evidencia);
    const interno = cat.funcoes.filter(f => f.esquema === 'aud_interno');
    const inseremLog = cat.funcoes.filter(f => /insert\s+into\s+(public\.)?reservas_log\b/i.test(f.corpo.replace(/--.*$/gm, ''))).map(f => `${f.esquema}.${f.nome}`);
    aud('F31-unica', 'F31 é a única função que insere em reservas_log', igual(inseremLog, ['aud_interno.registrar_auditoria']), ['aud_interno.registrar_auditoria'], inseremLog, 'análise estática de pg_proc.prosrc');
    const ledger = cat.relacoes.find(r => r.esquema === 'aud_interno' && r.nome === 'ledger');
    aud('ledger', 'ledger por transação existe, com RLS e sem privilégio de API',
        !!ledger && ledger.rls && cat.privilegios.filter(p => p.relacao === 'aud_interno.ledger').every(p => !p.tem.length),
        {rls: true, privilegios: 'nenhum'}, ledger ? {rls: ledger.rls, privilegios: cat.privilegios.filter(p => p.relacao === 'aud_interno.ledger' && p.tem.length)} : null, 'pg_class/has_table_privilege');
    const usoInterno = cat.privilegiosEsquema.filter(p => p.esquema === 'aud_interno' && (p.usage || p.create));
    aud('schema', 'schema interno sem USAGE/CREATE para papéis de API', cat.esquemas.some(e => e.nome === 'aud_interno') && !usoInterno.length, [], usoInterno, 'has_schema_privilege');
    const execInterno = interno.filter(f => f.exec.length || f.exec_public).map(f => f.assinatura);
    aud('execute', 'funções internas sem EXECUTE de API/PUBLIC', !!interno.length && !execInterno.length, [], execInterno, 'has_function_privilege');
    const semPath = cat.funcoes.filter(f => f.definer && !f.config.includes('search_path=""')).map(f => f.assinatura);
    aud('search_path', 'toda SECURITY DEFINER com search_path vazio', !semPath.length, [], semPath, 'pg_proc.proconfig', '§3.3.5, §8.6');
    const dinamico = cat.funcoes.filter(f => f.definer && /\bexecute\s+(format\s*\(|'|v_|_sql\b)/i.test(f.corpo.replace(/--.*$/gm, ''))).map(f => f.assinatura);
    aud('sql-dinamico', 'nenhuma DEFINER executa SQL dinâmico', !dinamico.length, [], dinamico, 'análise estática de pg_proc.prosrc', '§3.3.5');
    // E2-03: cada gatilho do mecanismo, atributo por atributo (não a união dos eventos por tabela).
    for (const [chave, k] of auditoria) {
        const x = cat.gatilhos.find(g => chaveG(g) === chave);
        const dif = x ? K.diferencasGatilho(k, x) : [];
        item(`AUD:gatilho:${chave}`, '5.6', `${k.tabela}.${k.nome} → ${k.funcao}`, {sec: '§5.4', req: 'E-07, S2.4b', ac: 'AC-LOG-06..15'}, !x ? 'ausente' : v(!dif.length),
            {momento: k.momento, eventos: k.eventos, nivel: k.nivel, colunas: k.colunas, args: k.args, diferivel: k.diferivel, diferido: k.diferido, ativo: 'O', condicao: false},
            x ? {momento: x.momento, eventos: x.eventos, nivel: x.nivel, colunas: x.colunas, args: x.args, diferivel: x.diferivel, diferido: x.diferido, ativo: x.ativo, condicao: x.com_condicao, ...(dif.length ? {diferencas: dif} : {})} : null, 'pg_trigger × contrato homologado');
    }
    const esperadas = [...fontes.keys()].filter(k => k.startsWith('aud_interno.'));
    for (const k of esperadas) {
        const f = interno.find(f => chaveFn(f) === k);
        const dif = f ? contratoFn(f) : [];
        item(`AUD:funcao:${k}`, '5.6', k, {sec: '§5.4', req: 'E-07, S2.4b', ac: 'AC-LOG-06..15'}, !f ? 'ausente' : v(!dif.length),
            'definição igual à das migrations e sem EXECUTE de API', f ? (dif.length ? {diferencas: dif} : 'igual') : null, `pg_proc × ${fontes.get(k).arquivo}`);
    }
    for (const f of interno.filter(f => !fontes.has(chaveFn(f))))
        item(`AUD:funcao:extra:${f.assinatura}`, '5.6', f.assinatura, {sec: '§5.4'}, 'extra', 'não definida nas migrations', 'presente', 'pg_proc');
    const f19 = interno.filter(f => ['verificar_entidade', 'verificar_log'].includes(f.nome));
    aud('F19-definer', 'F19: verificação diferida como invoker (EEP)', f19.length > 0 && f19.every(f => !f.definer), 'invoker', f19.map(f => `${f.nome}: ${f.definer ? 'definer' : 'invoker'}`), 'pg_proc.prosecdef', '§6.1');

    // ---- 5.7 segurança
    for (const p of E.PAPEIS_EXIGIDOS) {
        const o = cat.papeis.find(x => x.nome === p.nome);
        item(`ROL:${p.nome}`, '5.7', `papel ${p.nome}`, {sec: '§2', req: 'S2-D10, B01', ac: 'AC-SEC-02, AC-ROT-02'}, !o ? 'ausente' : v(o.login === p.login && !o.super && !o.bypassrls),
            {login: p.login}, o ?? null, 'pg_roles');
    }
    for (const t of E.TABELAS) {
        const r = tabelas.find(x => x.nome === t.nome); if (!r) continue;
        const o = {sec: '§3.3, §8.3', req: 'A01, D-S1-4, D-S1-6', ac: 'AC-RLS-01, AC-SEC-02, AC-SEC-08'};
        item(`RLS:${t.nome}`, '5.7', `RLS ${t.nome}`, o, v(r.rls), 'habilitada', r.rls ? 'habilitada' : 'desabilitada', 'pg_class.relrowsecurity');
        const pols = pub(cat.politicas).filter(p => p.tabela === t.nome);
        const comSelect = E.TABELAS_SELECT_AUTHENTICATED.includes(t.nome);
        const politicaOk = comSelect
            ? pols.length === 1 && pols[0].cmd === 'SELECT' && igual(pols[0].papeis, ['authenticated']) && /perfil_atual\(\) IS NOT NULL/i.test(pols[0].qual ?? '')
            : pols.length === 0;
        item(`POL:${t.nome}`, '5.7', `políticas ${t.nome}`, o, v(politicaOk), comSelect ? `uma política SELECT a authenticated: ${E.POLITICA_LEITURA}` : 'nenhuma política', pols.map(p => ({nome: p.nome, cmd: p.cmd, papeis: p.papeis, qual: p.qual})), 'pg_policies');
        for (const papel of E.PAPEIS_API) {
            const tem = cat.privilegios.find(p => p.relacao === `public.${t.nome}` && p.papel === papel)?.tem;
            if (tem === undefined) continue;   // papel ausente: já reportado em ROL:
            const esperado = papel === 'authenticated' && comSelect ? ['select'] : [];
            const servico = papel === 'service_role';
            const exigido = servico ? (K.SERVICE_ROLE.select.includes(t.nome) ? ['select'] : []) : esperado;
            item(`PRV:${t.nome}:${papel}`, '5.7', `${papel} em ${t.nome}`, o, v(igual(ord(tem), exigido)), exigido, tem,
                servico ? 'has_table_privilege × contrato S2.4; só reconstrução local (hospedado não verificado)' : 'has_table_privilege/has_any_column_privilege');
        }
    }
    for (const s of pub(cat.relacoes).filter(r => r.tipo === 'S')) {
        const com = cat.privilegios.filter(p => p.relacao === `public.${s.nome}` && p.tem.length);
        item(`SEQ:${s.nome}`, '5.7', `sequência ${s.nome}`, {sec: '§1, §8.5', ac: 'AC-SEC-02'}, v(!com.length), 'sem privilégio de API', com.map(p => `${p.papel}: ${p.tem}`), 'has_sequence_privilege');
    }
    for (const p of cat.privilegiosEsquema.filter(p => p.esquema === 'public')) {
        const usoEsperado = p.papel === 'anon' ? false : p.papel === 'service_role' ? K.SERVICE_ROLE.esquema.usage : ['authenticated', 'rotina_no_show'].includes(p.papel) ? true : null;
        item(`SCH:public:${p.papel}`, '5.7', `schema public × ${p.papel}`, {sec: '§8.5', ac: 'AC-SEC-02, AC-SEC-03'},
            v(!p.create && (usoEsperado === null || p.usage === usoEsperado)), {usage: usoEsperado ?? 'não especificado', create: false}, {usage: p.usage, create: p.create}, 'has_schema_privilege');
    }
    for (const p of cat.padroes) {
        for (const k of ['tabela', 'sequencia', 'funcao'])
            item(`PAD:${k}:${p.papel}`, '5.7', `privilégio padrão de ${k} para ${p.papel}`, {sec: '§1, §8.5', ac: 'AC-SEC-04'}, v(!p[k]), 'objeto novo sem acesso', p[k] ? 'acesso concedido' : 'sem acesso', 'sonda criada e desfeita');
    }

    // ---- 5.8 vistas, BI, Realtime
    for (const w of E.VISTAS) {
        const r = pub(cat.relacoes).find(x => x.tipo === 'v' && x.nome === w.nome);
        const o = {sec: '§7', req: 'S2-D09, S2-D21', ac: w.ac};
        item(`VIS:${w.id}:existe`, '5.8', w.nome, o, r ? 'conforme' : 'ausente', 'vista', r ? 'presente' : null, 'pg_class');
        if (!r) continue;
        const cols = pub(cat.colunas).filter(x => x.tabela === w.nome);
        const nomes = cols.map(x => x.nome);
        const faltam = w.colunas.filter(n => !nomes.includes(n)), sobram = nomes.filter(n => !w.colunas.includes(n));
        item(`VIS:${w.id}:colunas`, '5.8', `${w.nome} colunas`, o, v(igual(nomes, w.colunas)), w.colunas, {colunas: nomes, faltam, sobram, ordemDiferente: !faltam.length && !sobram.length && !igual(nomes, w.colunas)}, 'pg_attribute');
        if (w.tiposDoBaseline && baseline) {
            const base = baseline.filter(x => x.tabela === w.nome).map(x => `${x.nome}:${x.tipo}`);
            const atual = cols.map(x => `${x.nome}:${x.tipo}`);
            item(`VIS:${w.id}:baseline`, '5.8', `${w.nome} tipos/ordem = baseline das 20`, o, v(igual(base, atual)), base, atual, 'catálogo das 20 migrations históricas (fonte que a EEP §7 define)');
        }
        if (w.id !== 'V05') item(`VIS:${w.id}:invoker`, '5.8', `${w.nome} sem security_invoker`, o, v(!r.opcoes.includes('security_invoker=true')), 'sem security_invoker', r.opcoes, 'pg_class.reloptions');
        const com = cat.privilegios.filter(p => p.relacao === `public.${w.nome}` && p.tem.length);
        item(`VIS:${w.id}:acesso`, '5.8', `${w.nome} privilégios`, o, v(!com.length), 'nenhum SELECT de papel de API (V02/V03: só bi_leitura após E-01)', com.map(p => `${p.papel}: ${p.tem}`), 'has_table_privilege');
    }
    for (const r of pub(cat.relacoes).filter(x => (x.tipo === 'v' || x.tipo === 'm') && !E.VISTAS.some(w => w.nome === x.nome)))
        item(`VIS:extra:${r.nome}`, '5.8', r.nome, {sec: '§4'}, 'extra', 'não prevista', 'presente', 'pg_class');
    const publicadas = cat.publicacoes.filter(p => p.publicacao === E.PUBLICACAO.nome).map(p => p.tabela);
    const op = {sec: E.PUBLICACAO.sec, req: 'A01', ac: E.PUBLICACAO.ac};
    item('RT:publicacao', '5.8', 'publicação supabase_realtime', op, v(igual(ord(publicadas), E.PUBLICACAO.tabelas)), E.PUBLICACAO.tabelas, publicadas, 'pg_publication_tables');
    for (const [t, ident] of Object.entries(E.PUBLICACAO.identidade)) {
        const obs = {f: 'full', d: 'default', n: 'nothing', i: 'index'}[tabelas.find(x => x.nome === t)?.identidade];
        item(`RT:identidade:${t}`, '5.8', `REPLICA IDENTITY ${t}`, op, !obs ? 'ausente' : v(obs === ident), ident, obs ?? null, 'pg_class.relreplident');
    }

    // ---- sementes
    for (const s of E.SEMENTES)
        item(`SEM:${s.id}`, '5.1', `carga inicial ${s.id}`, {sec: s.sec}, v(igual(cat.sementes[s.id], s.esperado)), s.esperado, cat.sementes[s.id], 'consulta aos dados sintéticos/semeados');

    // ---- lacunas declaradas (sem valor esperado a comparar)
    for (const l of E.LACUNAS) item(`LAC:${l.id}`, 'lacuna', l.objeto, {sec: '—', req: 'leitura da EEP'}, 'nao_verificavel', 'não definido pela EEP', l.texto, 'leitura da especificação');
    for (const e of ref.erros) item(`REF:${e.rotulo}`, 'lacuna', `referência ${e.rotulo}`, {sec: '—'}, 'nao_verificavel', 'expressão da EEP materializável', `${e.codigo}: ${e.mensagem}`, 'esquema de referência');
    return itens;
}

const tipos = s => s.split(', ').filter(Boolean).map(t => ({time: 'time without time zone', timestamptz: 'timestamp with time zone', int: 'integer'}[t] ?? t)).join(', ');
const assinatura = f => ({args: f.args ?? 'não especificados', ret: f.ret ?? 'não especificado', definer: f.definer ?? 'não especificado', vol: f.vol ?? 'não especificada', search_path: 'vazio', exec: f.exec ?? 'não especificado'});
