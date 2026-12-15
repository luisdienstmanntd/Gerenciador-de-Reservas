# CP S2.3a — Claude — 2026-12-14

Branch: `claude/s2-3a-estruturas-fundamentais-20261214`. Base: main `8cf654402da32e7ea1a30879e3b0f74b346c4b9c`. Estado: aguardando_aceite (PR draft; auditoria independente e autorização do proprietário pendentes).
Escopo autorizado: **exclusivamente a S2.3a** (T01, T02, T09, T11: migrations incrementais, testes novos da fatia, relatório, matriz auxiliar, manifesto da cadeia, checkpoint, painel, productlog). Proibido e **não feito**: hospedado, alteração das 20 históricas, EEP, testes históricos, baseline, workflows, harness, funções dependentes de E-07, S2.3b+, S2.4, F4/F5a, Mercado Pago, migração de dados, cadastro de funcionários.

## Checkpoint pós-merge do PR #41 (registro formal)
- PR #41 (head `9bd1d6d2d87902990769df05e11276e0e940e275`) integrado pelo ChatGPT com autorização expressa do proprietário; **nova main homologada `8cf654402da32e7ea1a30879e3b0f74b346c4b9c`**; CI pós-merge run `49365702476`: `installation-windows`, `isolated-checks` e `regressions` com sucesso; vitest vermelho esperado; baseline 889/860/29; detector (`errors`, `added`, `resolved`, `removed`, `ignored`, `changedErrors`) vazio; testedCommit `8cf6544…`; `Protecao-main` ativa, sem bypass.
- **S2.2 encerrada e homologada com ressalvas:** classificação `aprovado_com_ressalvas` ratificada (20/20, duas reconstruções, PostgreSQL 17 com stubs); **ressalva de atomicidade** da migration `20261021005822_corrigir_integridade_reservas_notificacoes.sql` preservada; a S2.2 não é equivalência com o hospedado nem aprovação de E2/E3.
- EEP e rastreabilidade **congeladas** (`66674a17…`, `7b6abbff…`); conjunto das 20 históricas `233f3343…`; conferidos antes e depois, não alterados.

## Feito
- 4 migrations incrementais (`supabase/migrations/20261214120000..120300_s2_3a_*.sql`): T01, T02, T09, T11, com pré e pós-condições; T09/T11 nascem fechadas; sem funções, gatilhos nem auditoria simulada.
- `scripts/s2-3a/testes-s2-3a.mjs` + script `test:s2-3a` (12 testes na entrega original; 15 após a revisão H01–H05; mutação sem `revoke` detectada).
- Duas reconstruções da cadeia (24/24 cada, `aprovado_com_ressalvas`, hash do conjunto `32fee235…`).
- `docs/S2.3a-relatorio.md`, `docs/S2.3a-cobertura-parcial-ac.md`, `docs/S2.3a-manifesto-cadeia.json`; `IA_ESTADO.md`, `productlog.md`.

## Evidências
`npm run test:s2-3a` 12/12; `node scripts/pg-harness/replay-historico.mjs` ×2 (24/24); `npm run test:f2-1b2` 56/56; `npm run test:sql` ok; `npx vitest run` 889/860/29; `npm run test:pg:harness` 28/29 (**falha nova inevitável**: o autoteste afirma exatamente 20 migrations; relatório §6, depende de autorização separada). CI do head: PR. **Não executado:** `npm run test:pg`; CI dos testes novos (workflow não alterado); E2.

## Pendências e riscos
Relatório §6, §7, §8 e §9: autorizar ajuste do autoteste do harness e inclusão na CI; leitura de `horarios_servico` por `authenticated` postergada; colunas novas de hospedes/mesas graváveis diretamente até a S2.4 (exceções X-01..X-11 abertas); `versao` em `mesas` fora da lista A06; ordem proposta para S2.3b–e.

## Transferência
Nenhuma operação em andamento. Docker: 0 contêineres, nenhuma rede do harness; 1 volume anônimo desta execução removido; demais volumes anônimos preexistentes preservados. Daemon Docker iniciado por esta sessão é encerrado ao final.

## Próxima ação exata
Auditoria independente do ChatGPT e decisão/autorização expressa do proprietário. **Não iniciar a S2.3b.**

## Revisão H01–H05 (mesmo PR #42; novo commit sobre `bc11c32…`, sem reescrita de histórico)
Autorização restrita; registro das decisões S2-D22..D26 (relatório R2). **S2-D24:** o G01 futuro deverá incluir `mesas`, incrementando `versao` em cada UPDATE (EEP não modificada; G01 não implementado). **S2-D25:** S2.3b não destrutiva; remoção de legado só com auditoria de consumidores, substituto comprovado e autorização específica (S2.3b não iniciada).
Feito: H01 (autoteste do harness: histórico × cadeia × negativos; 33/33), H02 (`test:s2-3a` e filtros na CI; job continua não obrigatório), H03 (T02 exige exatamente 19 registros; novo hash `dbe55cf1…`), H04 (volume anônimo do próprio contêiner removido por nome exato e comprovado; causa raiz demonstrada; nenhum prune; volume da S2.2 e 11 de origem desconhecida preservados), H05 (rollback individual, privilégios efetivos, autoelevação; 15/15).
Evidências locais: `test:pg` 20/20; `test:pg:harness` 33/33; `test:s2-3a` 15/15; `test:f2-1b2` 56/56; `test:sql` ok; replay ×2 24/24 `aprovado_com_ressalvas`, hash da cadeia `56e78ed0…`; Vitest 889/860/29. `test:f2-1b2:diferencial` e detector: executados pela CI (ver PR). Hashes congelados conferidos. Docker ao fim: 0 contêineres, 12 volumes preexistentes.
Próxima ação exata: auditoria independente do ChatGPT e autorização expressa do proprietário. **Não iniciar a S2.3b.**
