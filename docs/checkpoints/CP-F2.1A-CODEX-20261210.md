# CP F2.1a — Codex — 2026-12-10 (America/Sao_Paulo)

**Concluída documentalmente; baseline hospedado pendente para F2.1b.** Branch `audit/f2-1a-migration-inventory`. Retomada no head remoto `8c96a3f60d5afc3aa429c680074cc271f24e3f4e`; main atualizada durante a atividade para `074082a755bd023f284cc25b81f2d20b2083a417` (merge PR #24). A publicação final preserva a árvore da main e o conteúdo da branch, sem force push. PR #10 não alterado; PR #24 já integrado pelo proprietário, branch de Claude não alterada.

## Feito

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

Revisar este PR draft. Depois, com autorização específica, F2.1b: confirmar identidade do projeto, coletar somente metadados/histórico, parear versões e testar replay/restore em PostgreSQL descartável. F2.1c é atividade separada e requer aprovação explícita; sem migration/db push/repair hospedado nesta etapa.
