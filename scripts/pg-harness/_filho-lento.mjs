// Auxiliar dos testes do harness: sobe um banco, imprime o id e só encerra quando recebe "fim" na entrada.
import * as H from './harness.mjs';
const banco = await H.iniciarBanco();
console.log('ID=' + banco.id);
process.stdin.setEncoding('utf8');
process.stdin.on('data', d => { if (d.includes('fim')) { const r = H.encerrarBanco(banco); console.log('LIMPEZA=' + (r.ok ? 'ok' : 'falhou')); process.exit(r.ok ? 0 : 1); } });
