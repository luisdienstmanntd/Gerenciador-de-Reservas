# CP PIL-00 — Claude — 2026-12-29

Branch `claude/pil-00-integracao-reservas-20261229`. Base `93e00d14346107dbae729443e0e4b60879eb54ec`. Estado: aguardando auditoria independente.

## Entrega

`docs/PIL-00-integracao-sistema-atual.md`, `docs/PIL-00-contrato-api-publica.md`, `docs/PIL-00-caminho-critico.md`. Somente documentos. `IA_ESTADO.md` e `productlog.md` não foram editados, para não conflitar com os PRs #52 e #53; reconciliar o painel depois deles.

## Evidências

Experimento descartável em PostgreSQL 17 (não versionado) sobre as 20 migrations históricas: o banco atual aceita 4 reservas em 3 linhas; protótipo de gatilho recusa. Mercado Pago: apenas resumos de busca (domínio bloqueado para leitura). Nada hospedado, nenhum dado real, nenhuma suíte funcional executada.

## Próxima ação

Auditoria do ChatGPT e decisões D1–D7. Não iniciar a C1 sem autorização.

## Revisão 2 (2026-12-29)

Premissa do proprietário: a planilha é o sistema oficial; o aplicativo e o banco atual são de teste (banco descartável, **sem** autorização de apagar). Recomendação trocada de banco atual para a alternativa C (base reconstruída em fatias verticais); primeira fatia: F20 e F25 (C1). Corrigido: F04 não está pronta na base reconstruída. Somente documentos; nada hospedado nem planilha acessados.

## Revisão 3 (2026-12-29)

Proprietário aprovou a alternativa C e decidiu D1–D7. Plano consolidado em `docs/PIL-00-caminho-critico.md` com PIL-H01 a H05: C1 passa a ser a MOD (após o PR #52), depois a criação (F04, F25, F20, F34). Novos bloqueios identificados: índice legado de notificações (no-show) e sinal manual sem especificação. PR #55 lido, não alterado. **Próxima ação:** auditoria independente; não iniciar a C1.
