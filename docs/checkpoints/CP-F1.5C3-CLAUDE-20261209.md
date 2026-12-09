# CP F1.5C.3 — Claude — 2026-12-09 (America/Sao_Paulo)

Branch: `fix/f1-5c3-home-dados-desatualizados`. Base: `f6b967cbb6c87f929fbffcf8e128f61d72428a12`. PR #18 (draft). Estado: aguardando_aceite.
Escopo autorizado pelo proprietário em 2026-12-09: integrar o PR #17 no SHA revisado; implementar e testar a regra aprovada para F13-003, reconciliando somente essa falha, em PR draft; comparar o PR #5 com a main somente em leitura. Proibidos: merge do PR #18, deploy, migration, escrita hospedada, alterações administrativas, PR #10, branch F2.1a, fechar ou alterar o PR #5.

## Regra aprovada
Em perda de conexão ou falha de atualização, preservar os últimos dados válidos do período selecionado, com aviso visível de desatualização; horário da última atualização; novas tentativas automáticas; aviso removido só após atualização válida; traços sem dados válidos; descarte de consultas invalidadas; dia anterior nunca apresentado como atual; indicadores desatualizados não confirmam disponibilidade. Critérios comerciais inalterados.

## Feito
- Integração do PR #17 por merge commit, no SHA revisado `acd4edb6c1d0aff90e7f7c8dbebfe6e6800cec0d` (execução 48402544229, checks obrigatórios aprovados). Nova main `f6b967c`; execução 48404100639 com os três obrigatórios aprovados e `vitest` falho como esperado; local 361/331/30 e detector aprovado.
- Caracterização antes da implementação: já existiam preservação dos dados na falha, traços sem dados, remoção do aviso só com dados válidos, novas tentativas e descarte de respostas antigas. Lacunas (11 testes reprovando): horário, ressalva de disponibilidade, evento `offline`, volta à Home sem conexão, dia anterior após a meia-noite e consulta sem resposta.
- `js/features/home.js`: aviso com horário e ressalva; aviso no evento `offline`; última leitura válida em memória, usada só em falha e no mesmo dia; troca de dia detectada antes de aceitar resposta, falha, desconexão ou mudança de configuração; data do cabeçalho atualizada junto.
- `js/core/database.js`: limite de 30 s na consulta por período (usada pela Home).
- `css/analytics.css`: o aviso não é mais comprimido pelo layout flex.
- Testes: `js/features/home.desatualizado.test.js` (15), um novo em `qa-analytics-read-audit.test.js`; A9 reescrito com o mesmo nome conforme a regra; em um teste existente, só a forma de aguardar a fila assíncrona mudou.
- Manifesto: reconciliada somente F13-003; 361→377 testes, 331→348 aprovados, 30→29 falhas; 16 testes novos; nenhum removido, ignorado ou falha nova.

## Evidências
Commit funcional `b2b69af3ae3e2d10bb4e291cd67b11ec35d2f4db`:
- CI 48408027843: `installation-windows`, `isolated-checks`, `regressions` aprovados; `vitest` falho (377/348/29).
- Local: `node scripts/ci/run-vitest.mjs` 377/348/29; detector ok; `detector-checks` 29/29; `runtime-checks` 5/5; `run-synthetic` e `npm run test:sql` aprovados. Cobertura de linhas: total 55,89%; `home.js` 78,94%; `database.js` 49,39%.
- Mutação manual: 12 de 12 remoções propositais de proteções detectadas, antes da correção da data do cabeçalho; essa correção teve teste que reprovou antes e passou depois.
- Navegador (Chrome isolado, backend simulado, rede externa bloqueada): computador 1366×768, tablet 800×1280, celular 390×844 e virada do dia, sem falhas ao final. Encontrou e levou a corrigir o aviso comprimido e a data antiga no cabeçalho. Capturas e roteiro ficaram fora do repositório.

Não executado: teste contra o banco hospedado, rede real instável, aparelhos físicos. O artefato da CI não foi baixado (recusado pela rede do ambiente; não contornado).

## Parecer sobre o PR #5 (somente leitura, head `f3db419`)
Todo o comportamento útil está na main ou foi substituído:
- remoção do botão, da nota e do resumo na Home; atualização automática; reaproveitamento da assinatura; gráficos não recriados; leituras agrupadas e sem paralelismo; recuperação de falhas de leitura e de inicialização; giro pelo relógio; troca de dia: presentes na main;
- preservação dos dados na falha: presente na main; os dois testes correspondentes (um deles o A9) entram pelo PR #18 em versão mais rigorosa;
- cenários de teste restantes: presentes na main, alguns com outro nome;
- única diferença de regra: o PR #5 filtra os indicadores por `reservaAtiva`; a main usa `reservaOperacional` (exclui no-show), evolução posterior.

Parecer: encerrar sem merge; integrar reintroduziria o filtro antigo e conflita com a main. Se a prioridade for não perder cobertura, encerrar depois da integração do PR #18. Nada foi alterado no PR #5.

## Pendências e riscos
- Com a tela parada na virada do dia, o dia anterior pode permanecer visível até a próxima verificação do relógio (cerca de 30 s) ou evento.
- A última leitura válida não sobrevive a recarregar a página (nesse caso aparecem traços).
- O horário aparece só no aviso; com dados atualizados o status continua oculto.
- A ressalva de disponibilidade é textual; não foi encontrado uso dos indicadores da Home para confirmar disponibilidade.
- PR #18 e PR #10 alteram o mesmo manifesto: quem integrar depois reconcilia.
- O workflow `Supabase Heartbeat` consta como desativado por inatividade; não foi alterado. Webhooks do repositório não puderam ser consultados neste ambiente.

## Próxima ação exata
Revisão independente do PR #18; merge e encerramento do PR #5 exigem autorizações específicas.
