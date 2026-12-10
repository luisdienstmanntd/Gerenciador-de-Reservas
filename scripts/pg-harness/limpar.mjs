// Limpeza EXPLÍCITA de recursos do harness. Sem argumentos não remove nada.
//   --execucao=<id>     remove só a execução indicada
//   --orfaos            remove execuções antigas (>= 30 min por padrão, --idade-min=N) cujo processo dono não existe mais neste host
//   --tudo-do-harness   remove TODAS (somente em ambiente exclusivo, p.ex. a VM da CI; interrompe execuções ativas)
import {limparRecursos, ErroInfraestrutura} from './harness.mjs';
const arg = n => (process.argv.find(a => a.startsWith(`--${n}=`)) || '').split('=')[1];
const tem = n => process.argv.includes(`--${n}`);
const execucao = arg('execucao'), orfaos = tem('orfaos'), tudo = tem('tudo-do-harness');
if (!execucao && !orfaos && !tudo) { console.error('Informe --execucao=<id>, --orfaos ou --tudo-do-harness. Nada foi removido.'); process.exit(2); }
try {
    const idade = arg('idade-min') !== undefined ? Number(arg('idade-min')) : 30;
    if (!Number.isFinite(idade) || idade < 0) throw new Error('--idade-min inválido');
    const r = limparRecursos({execucao, orfaos, tudo, idadeMinMs: idade * 60000});
    console.log(JSON.stringify(r));
    process.exit(r.falhas.length ? 1 : 0);
} catch (e) { console.error(e instanceof ErroInfraestrutura ? 'Falha de infraestrutura: ' + e.message : e); process.exit(2); }
