# CP S2.5 — Claude — 2026-12-26

Branch: `claude/s2-5-comparacao-e2-20261226`. Base: `1756f569bd434ba9cabd98f4493229a529259a8c`. Estado: em_andamento (WIP).
Escopo autorizado: somente a S2.5 (comparação estrutural E2, inventário e planejamento) e o registro pós-merge da S2.4b, pelo proprietário em 2026-12-26. Proibido: merge, sair de draft, deploy, hospedado, alterar as 37 migrations, criar migrations, alterar a EEP, remover legado, funções de negócio, frontend, S2.6+.

## Feito
- Entrada conferida: main = SHA homologado; PR #48 integrado; sem PR aberto nem branch da S2.5; árvore limpa.
- Especificação esperada transcrita da EEP **antes** de qualquer captura de catálogo e sem leitura do SQL das migrations: `scripts/s2-5/especificacao.mjs`; proveniência em `docs/S2.5-proveniencia.sha256`.

## Próxima ação exata
Escrever captura e comparador, reconstruir as 37 migrations em PostgreSQL 17 descartável e gerar a matriz.
