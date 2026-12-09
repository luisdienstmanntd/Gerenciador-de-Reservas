# CP F1.5C.3 — Claude — 2026-12-09 (America/Sao_Paulo)

Branch: `fix/f1-5c3-home-dados-desatualizados`. Base: `f6b967cbb6c87f929fbffcf8e128f61d72428a12`. Estado: em_andamento (**WIP**).
Escopo autorizado pelo proprietário em 2026-12-09: implementar e testar a regra aprovada para F13-003; reconciliar somente F13-003; PR draft. Proibidos: merge, deploy, migration, escrita hospedada, PR #10, branch F2.1a, alterar PR #5.

## Caracterização (código da base)
11 cenários novos reprovam; os demais passam. Testes publicados antes da implementação.

## Próxima ação exata
Implementar as lacunas em `js/features/home.js` e o limite de tempo da consulta em `js/core/database.js`.
