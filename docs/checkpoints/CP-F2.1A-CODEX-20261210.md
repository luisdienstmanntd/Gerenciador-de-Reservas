# CP F2.1a — Codex — 2026-12-10 (America/Sao_Paulo)

**Concluída documentalmente; baseline hospedado pendente para F2.1b.** Branch `audit/f2-1a-migration-inventory`. Branch histórica `audit/f2-1a-migration-inventory` permaneceu intacta no head `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`, baseada em `040c4cb19ceb25e9c711ba2194231d4ea443926c`; o checkpoint histórico `CP-F2.1A-CODEX-20261207.md` registra o início. A atualização da ref falhou no conector. O commit deste PR foi criado sobre a árvore da main observada `074082a755bd023f284cc25b81f2d20b2083a417` e publicado em nova branch `docs/f2-1a-inventory-draft` (`ffe72f36d1ff6d7313fe0a89fdd4ef648fe9e46`), sem reescrever a branch histórica. PR #10 não alterado; PR #24 já integrado pelo proprietário, branch de Claude não alterada.

## Feito

- Correção de revisão: a branch histórica permaneceu intacta; a branch do PR #25 é `docs/f2-1a-inventory-draft`, criada sobre a main `074082a755bd023f284cc25b81f2d20b2083a417`.

- Lidas regras `AGENTS.md`, `CLAUDE.md`, painel `IA_ESTADO.md`, checkpoint inicial e referências F0.2/F0.2B, guia de reprodução, migrations, `database.js`, `productlog.md`, plano F2 e proposta F4–F7 da main.
- Inventário dos 20 arquivos em `supabase/migrations/`; dependências lógicas e contrato esperado pela aplicação documentados em `docs/F2.1a-inventario-migrations.md`.
- Cruzamento com F0.2/F0.2B e registros históricos do productlog. Classificações conservadoras: divergência histórica documentada para histórico geral e Log; aplicação histórica documentada para Cortesia e view BI Cortesia; pagamento direto parcialmente comprovado; demais itens não verificáveis/parcialmente comprovados. Nenhuma migration declarada aplicada no estado hospedado atual sem captura atual.
- Preparada proposta completa de F2.1b com coleta mínima, baseline, backup e teste de restauração, replay PostgreSQL descartável, diff semântico, integridade dos arquivos, interrupção/rollback e autorizações.
- Referência D-081 do Cozzigo limitada a método; nenhum acesso ao banco ou à infraestrutura daquele projeto.

## Evidências e limites

Fontes públicas do repositório: `docs/F0.2-auditoria-supabase-hospedado.md` (coleta 2026-12-07), `docs/F0.2B-auditoria-complementar-sanitizada.md`, `docs/auditoria-supabase-reproducao-somente-leitura.md`, `productlog.md`, `docs/sincronizacao-producao-20261104.json`, os 20 SQL versionados e `js/core/database.js`. O resumo F0.2 prova categorias, não pareamento público por versão; evidências brutas permanecem privadas. Sem consultas hospedadas, leitura de dados pessoais, SQL executado, testes, migrations, db push, repair, escrita, deploy ou merge.

## Bloqueios e risco

Não há fotografia atual do histórico remoto nem relatório privado completo disponível nesta fonte. Classes “equivalente” e “ausente” não atribuídas; “aplicada” apenas no sentido histórico documental para duas entradas, não no estado atual. Não inferir equivalência por número, nome ou comentário. F4.1 bloqueada até F2.1b, baseline aprovado e replay reproduzível.

## Próxima fatia exata

Revisar este PR draft. Depois, com autorização específica, F2.1b.1: confirmar identidade do projeto e coletar metadados/histórico somente leitura após autorização específica. F2.1b.2: parear versões, gerar manifesto SHA-256 e comparar baseline em ambiente descartável, reutilizando componentes aprovados da F4.0 quando disponíveis. F2.1b.3: planejar e ensaiar recuperação conforme política; manter dados sintéticos separados de backup real com dados pessoais, nunca usado em desenvolvimento. F2.1c é atividade separada e requer aprovação explícita; sem migration/db push/repair hospedado nesta etapa.

## Atualização de continuidade — 2026-12-11

- PR #27 foi integrado à main pelo merge commit `4f3511c28067791bedf80faa4ab1225a26d02f31`, usando o SHA aprovado `b99b46872e28473d24bfd8e93aa63a25715cecaa`, sem bypass. A main anterior era `074082a755bd023f284cc25b81f2d20b2083a417`.
- CI pós-merge da main: execução `48680817251`; `installation-windows`, `isolated-checks` e `regressions` passaram. Vitest: 794 testes, 765 aprovados e 29 falhas conhecidas; comparação sem regressões (`added: []`, `removed: []`, `changedErrors: []`). Runtime conforme o detector: zero unhandled e zero module errors.
- A branch `docs/f2-1a-inventory-draft` foi atualizada por merge da main, sem rebase ou force push. O inventário continua baseado documentalmente na main `074082a755bd023f284cc25b81f2d20b2083a417`; essa proveniência não foi reescrita.
- PR #25 permanece draft e exclusivamente documental em relação à main atual. Não foi integrado. F2.1b.1 não iniciada e ainda requer autorização específica.
- A dívida técnica local dos dois erros tardios de teardown JSDOM permanece registrada, sem ampliação de escopo; a validação da CI satisfaz as métricas runtime.
- PR #10 e PR #26, o harness e os registros do Claude permaneceram intactos.
