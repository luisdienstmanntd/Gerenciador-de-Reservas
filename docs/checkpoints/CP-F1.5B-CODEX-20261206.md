# CP F1.5B — Codex — 2026-12-06

Branch audit/f1-5b-log-noshows; base a70222c7f4f87474673d4ff6c80082e7f0987783. PR #11 integrado no SHA aprovado b0d6bb435c9ba136cd2ffc51a8df3930ee909a7c, árvore idêntica. CI main em execução 47713558184. Escopo: investigação e proposta documental, sem correção funcional. F0.1 bloqueada, F0.2 conduzida pelo Claude; PR #10 bloqueado, PR #5 preservado.
Próximo passo: comparar commit 068bba3 (Log v4) e código main, revisar testes/segurança/contrato versionado e registrar proposta com decisões pendentes.

CI oficial main: https://github.com/luisdienstmanntd/Gerenciador-de-Reservas/actions/runs/47713558184 . installation-windows, isolated-checks e regressions SUCCESS; vitest FAILURE real com 348/313/35. Detector 35 conhecidas, zero novas/resolvidas/removidas/ignoradas; 24 módulos de teste finalizados e zero erro global/coleta. Artifacts vitest-results e regression-comparison disponíveis até 13/12/2026 UTC.
Cobertura Linux observada na main: 28 módulos, linhas 54,12% (1845/3409), funções 51,18% (368/719), branches 51,16% (1630/3186), statements 52,65% (2242/4258). Diverge do PR 54,23/51,32/51,28/52,74. Comparação por módulo mostrou diferença exclusivamente em home.js, denominadores idênticos; quatro linhas a menos exercitadas. Causa específica não comprovada, possível variação dos fluxos temporizados. Não alterados testes/código funcional. Esta execução da main é referência observada, variação investigativa pendente, sem limiar.
Diagnóstico F1.5B em docs/F1.5B-proposta-log-noshows.md. PR #10 segue bloqueado pela F0.2. Próxima ação: revisão e aprovação das fatias propostas, com confirmação remota independente da F0.2.

## Proteção administrativa da main — 2026-12-07

Ruleset Protecao-main, ID 28922070, ativo e sem atores de bypass, confirmado por leitura da API GitHub. Exige pull request, branch atualizada para os checks, resolução de conversas e método de integração merge. Bloqueia force push e exclusão. Checks obrigatórios do GitHub Actions: installation-windows, isolated-checks e regressions. Vitest permanece visível e não obrigatório enquanto persistem as falhas conhecidas.
O ruleset consultado exige zero aprovações formais e não exige code owner. Revisão independente continua sendo decisão do proprietário, sem confundi-la com aprovação exigida pela configuração. Não modificar ou contornar estas regras. Nenhum merge autorizado por este registro.
Próxima ação: aguardar revisão e aprovação das fatias F1.5B e confirmação F0.2 independente; preservar PR #5 e PR #10.
