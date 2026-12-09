# CP F1.5C.2 — Claude — 2026-12-09

Branch: `test/f1-5c2-home-realtime-contracts`. Base: `040c4cb19ceb25e9c711ba2194231d4ea443926c`. Estado: em_andamento (**WIP**).
Escopo autorizado: pedido do proprietário em 2026-12-09 (continuidade autônoma: escolher fatia segura, criar testes, PR draft). Proibidos: merge, deploy, migration, escrita hospedada, ruleset, PRs #5 e #10.

Fatia: reconciliar F13-002 (G5) e F13-004 (G7), apenas testes e manifesto. F13-003 fora do escopo (decisão pendente).
Isolamento: WIP do Codex em `audit/f2-1a-migration-inventory` não é tocado.

## Evidências
Baseline na base, Node 22.23.5: 353 testes, 321 aprovados, 32 reprovados; detector `ok`.

## Próxima ação exata
Atualizar os dois testes, adicionar cobertura dos contratos e comprovar que reprovam com a proteção removida.
