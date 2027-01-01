# PIL-01B · Codex

Base #55 b8977fb9884492e9b7a1401c10b102544399ee3f. Trabalho exclusivo em work/osteria-publica. Proposta v1 do #54 em fa2ff47f4c6088c5d58ffa466d37140d2028485a e fila #53 em 4f4fbd5. Planilha oficial. Sem hospedagem, cobrança, integração ou alteração de PR alheio.


K2, K3 e K4 em revisão. Ver integracao/MATRIZ.md e exemplos-v1.json. Suíte pública 181/181 incluindo 173 anteriores. Prévia offline verificada. Execução geral interrompida por proteção contra acesso hospedado. Revalidar baseline em CI isolada antes de integrar. Aguardar avaliação visual e auditoria independente. Não iniciar PIL-03.

## Revisão corretiva da PIL-01B

Merge convencional 877616bd3a51d55de2e6ba8633e2214d2e1e099f sobre 87fa5f9, incorporando PIL-01 825251e. Testes com transporte sintético cobrem continuidade na mesma chave, rejeição de troca de intenção e regressão, consultas repetidas e bloqueio de nova tentativa durante pendência. O método escolhido fica na tentativa. A visão de pagamento sem cobrança mantém método nulo e aceita a seleção correspondente no exemplo do checkout, sem mudar o contrato externo.

Quality filtra a base main. Depois do merge autorizado do #55, preservar a branch base até redirecionar o #56 para main, conferir ancestralidade e diferença, sincronizar por merge se necessário e verificar execução pull_request no SHA resultante. Se faltar execução, reabrir o draft com autorização. Exigir detector sem falhas novas, removidas ou alteradas, conferir as 889 identidades e contar os novos testes separadamente. Sem autorização de integração ou publicação.
