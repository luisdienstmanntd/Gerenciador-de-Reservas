# CP S2.5 — Claude — 2026-12-26

Branch: `claude/s2-5-comparacao-e2-20261226`. Base: `1756f569bd434ba9cabd98f4493229a529259a8c`. Estado: aguardando_aceite.
Escopo autorizado: somente a S2.5 (comparação estrutural E2, inventário e planejamento) e o registro pós-merge da S2.4b, pelo proprietário em 2026-12-26. Proibido: merge, sair de draft, deploy, hospedado, alterar as 37 migrations, criar migrations, alterar a EEP, remover legado, funções de negócio, frontend, S2.6+.

## Feito
- Entrada conferida: main = SHA homologado; PR #48 integrado; sem PR aberto nem branch da S2.5; árvore limpa.
- Especificação esperada registrada no commit `3497ad4`, antes da captura; três ajustes posteriores declarados em `docs/S2.5-relatorio.md` §2.
- Captura, comparador, classificação, matriz, inventário, plano de fatias, testes de mutação (`test:s2-5`) e passo cumulativo na CI.
- Registro pós-merge da S2.4b e D1–D4 em `IA_ESTADO.md` e `productlog.md`.

- Revisão corretiva E2-01..E2-05 (autorizada pelo proprietário em 2026-12-26, a partir de `3f80957`): fail-before em `f66052f`; contratos explícitos, auditoria por gatilho, `service_role` verificável e fundamento por item. Detalhe em `docs/S2.5-relatorio.md` §10.

## Evidências
Resultados das suítes: descrição do PR (sempre com o commit testado) e logs da CI. Ambiente local: imagem com o mesmo digest obtida pelo Docker Hub (CDN do ECR bloqueado).

## Pendências e riscos
Decisões em `docs/S2.5-relatorio.md` §8. S2.5 não homologada (§9).

## Próxima ação exata
Auditoria independente do ChatGPT; depois, nova autorização expressa do proprietário.
