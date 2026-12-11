// Limpeza EXPLÍCITA de recursos do harness. Sem argumentos não remove nada.
//   --execucao=<id>     remove só a execução indicada
//   --orfaos            remove execuções antigas (>= 30 min por padrão, --idade-min=N) cujo processo dono não existe mais neste host
//   --tudo-do-harness   remove TODAS; só roda em runner GitHub-hosted (exclusividade comprovada); negado em qualquer outro ambiente
import {limparRecursos, ErroInfraestrutura} from './harness.mjs';
import {interpretarArgs} from './limpar-args.mjs';
let a;
try { a = interpretarArgs(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exit(2); }
if (!a.execucao && !a.orfaos && !a.tudo) { console.error('Informe --execucao=<id>, --orfaos ou --tudo-do-harness. Nada foi removido.'); process.exit(2); }
try {
    const r = limparRecursos({execucao: a.execucao, orfaos: a.orfaos, tudo: a.tudo, idadeMinMs: a.idadeMin * 60000});
    console.log(JSON.stringify({...r, idadeMinMin: a.idadeMin}));
    process.exit(r.falhas.length ? 1 : 0);
} catch (e) { console.error(e instanceof ErroInfraestrutura ? 'Falha de infraestrutura: ' + e.message : e.message ?? e); process.exit(2); }
