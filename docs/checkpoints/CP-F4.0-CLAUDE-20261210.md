# CP F4.0 — Claude — 2026-12-10 (America/Sao_Paulo)

Branch: `claude/f4-0-harness-postgres`. Base: `074082a755bd023f284cc25b81f2d20b2083a417` (main após o PR #24). Estado: aguardando_aceite (PR draft; sem merge).
Escopo autorizado (proprietário, 2026-12-10): merge do PR #24 (feito) e implementação da F4.0 conforme a §7 da proposta, em branch independente. Proibido: F4.1/F4.2/API, migrations do esquema definitivo, Supabase hospedado, credenciais, Mercado Pago, deploy, permissões/ruleset, verificações periódicas, PR #10, `audit/f2-1a-migration-inventory`, trabalho do Codex.

## Feito
- PR #24 integrado por merge commit `074082a` (head aprovado `6e87451`, base `c8a06f1`, checks obrigatórios aprovados, sem publicação automática, sem bypass).
- Harness em `scripts/pg-harness/` (ver o README da pasta): PostgreSQL **17.12** em imagem oficial fixada por digest (`imagem.json`), contêiner efêmero em rede `--internal`, sem portas, `cap-drop ALL`; conexões `pg` reais (`pg@8.23.1` exato, só desenvolvimento, lockfile atualizado: +14 pacotes, nenhuma remoção); barreiras por condição; timeouts por conexão/teste/execução; limpeza por `finally`, sinais, tempo máximo e `test:pg:limpar`.
- 20 experimentos, cada um com a técnica correta e cenários negativos (implementação defeituosa que o teste precisa detectar): janela por exclusão, reuso de expiradas, histórico, uma retenção por contato, lock por data, ordem determinística, deadlock, visibilidade após espera, `now()` × `clock_timestamp()`, expiração durante a espera, última posição, restauração × inserção, conversão sem janela/sem bypass/rollback integral, e três experimentos mostrando que **o gatilho por posição não basta** (várias gravações, várias datas, capacidade).
- Replay histórico separado (`npm run test:pg:replay`), informativo, sem corrigir migrations.
- Job de CI independente `.github/workflows/pg-harness.yml` (não obrigatório); scripts `test:pg`, `test:pg:replay`, `test:pg:limpar`. PGlite e Vitest intocados.

## Revisão independente (SHA `e681bc0`) — ajustes P1–P6, autorizados somente no PR #26
- **P1 limpeza:** identificação individual por execução (rótulos `run/pid/host/criado`); remoção só por id e **comprovada** consultando o Docker (`comprovada:false` se o Docker não responde; nunca se afirma limpeza não verificada). `limpar.mjs` não faz nada sem modo explícito: `--execucao=<id>`, `--orfaos` (idade mínima 30 min **e** dono ausente neste host) ou `--tudo-do-harness` (só ambiente exclusivo; a CI usa). Testes: duas execuções simultâneas (mesmo processo e processos distintos), limpeza de uma sem afetar a outra, órfão de processo morto removido sem tocar a ativa.
- **P2 timeouts Docker:** todo comando com limite por tipo (versão 15 s … baixar 10 min), `SIGKILL` no estouro; daemon indisponível, comando travado e saída inesperada viram falha de infraestrutura (saída 2) com relatório `falha_de_infraestrutura`; testado com `DOCKER_HOST` inválido e binários falsos.
- **P3 execução vazia:** `--so` vazio/inexistente/duplicado sai com 3 antes de iniciar o Docker; catálogo conferido contra `catalogo-esperado.json` (duplicados, faltando, extra); todo experimento exige ao menos um cenário negativo detectado (H0-4 e T2-4 ganharam o seu: 23 negativos, todos detectados).
- **P4 replay:** status explícito (`aprovado_integral`, `parcial`, `reprovado`, `interrompido`, `falha_de_infraestrutura`) e códigos de saída distintos (0/10/11/12/13); `--estrito` (14 se houver arquivo com transação própria). SHA-256 de cada SQL, do conjunto e dos stubs no JSON. **Achado:** `20261021005822_corrigir_integridade_reservas_notificacoes.sql` contém `BEGIN`/`COMMIT` próprios; o envelope anterior do replay fazia o `COMMIT` do arquivo encerrar a transação do replay (falsa garantia de atomicidade). Agora esses arquivos rodam sem envelope e são marcados `propria_no_arquivo` com ressalva. Registrado para a F2.1a/F2.1b; migration não alterada.
- **P5 isolamento após timeout:** o runner cancela de fato (nega novas conexões, termina backends) e exige que o experimento termine; experimento que não termina ou conexão fora do controle **interrompe a execução** (saída 4) e descarta o banco. Testes negativos: operação atrasada não conecta, experimento eterno e conexão furtiva interrompem.
- **P6 plataforma:** Linux e GitHub Actions `ubuntu-24.04` homologados; Docker Desktop/Windows/macOS não homologados (IP interno do contêiner) e o harness recusa executar fora do Linux; nenhuma porta é publicada.
## Revisão final (SHA `d7ec3dc`) — ajustes P1.1, P2.1, P4.1 (somente no PR #26)
- **P1.1 órfãos:** `--orfaos` só remove com todos os metadados de propriedade (pid, host, namespace de PID, criação) e morte do dono comprovada (ESRCH) no mesmo host/namespace; host diferente, namespace diferente/desconhecido, PID inválido, metadados ausentes ou divergentes, dono vivo ou morte não comprovada preservam o recurso. Redes sem contêiner usam os rótulos da rede. Testes com redes e contêiner reais para cada caso (apenas a órfã comprovada é removida) e testes unitários de `decidirOrfao`.
- **P2.1 falha de inicialização:** `iniciarBanco()` anexa ao erro o resultado real da limpeza e o `execucaoId`; o relatório nunca presume limpeza (sem evidência ⇒ `comprovada:false`). Teste com Docker que "morre" após o `docker run`: falha de infraestrutura, `limpeza.comprovada:false`, recurso realmente sobra, mensagem orienta `limpar.mjs --execucao=<id>` e a limpeza explícita funciona quando o Docker volta.
- **P4.1 contrato do replay:** sinais, tempo máximo e exceções agora saem com o código do contrato (replay 12, experimentos 4) e gravam o relatório (`interrompido`/`interrompida`); novo status `aprovado_com_ressalvas` (20/20 aplicadas, porém com arquivo de transação própria); `--estrito` o distingue com saída 14 e `aprovado_integral` com 0. Migrations não alteradas. Estado atual do repositório: `aprovado_com_ressalvas` (uma migration com BEGIN/COMMIT próprio).
- Mutações (host ignorado, limpeza presumida) são detectadas pelos testes. Testes do harness: 16/16.
- Teste intermitente de reserva (F3.0d): sob responsabilidade do Codex; não tocado. O Vitest local oscilou de novo (762/32 em uma execução, 765/29 em outras); a CI decide.

- Mutações dos testes do harness (dono vivo ignorado, sem cancelar, sem exigir negativo) são detectadas.
- Fatia independente registrada no painel: **F3.0d** (estabilizar o teste intermitente de reserva); não tratada aqui.

## Evidências (comandos locais; commit testado indicado no PR)
- `npm run test:pg`: 20/20 experimentos aprovados, 3 execuções consecutivas, limpeza sem sobras. Negativos: todos detectados.
- Limpeza: SIGTERM remove contêiner e rede; após `kill -9` o contêiner sobra e `test:pg:limpar` o remove (limitação documentada).
- `npm run test:pg:replay`: 20/20 migrations aplicadas em PostgreSQL 17 vazio, com stubs mínimos do Supabase (roles, `auth.uid/role/jwt`, `auth.users`, publicação). **Não** prova equivalência ao hospedado nem com dados legados; sem divergência a registrar para o Codex além desta ressalva.
- `npm run test:sql` (PGlite) passou; `detector-checks` 29/29; `run-synthetic` passou.
- Vitest completo local (Node 22, container compartilhado): 794 testes; resultado **instável** em `work/osteria-publica/reserva/reserva.test.js` (um a dois testes "consulta em andamento e conferência substituída…" falham de forma intermitente: 764/30 e 763/31). **O mesmo ocorre na `main` pura** (passes 765/29 e 764/30 em duas execuções num worktree limpo) e o arquivo passa 91/91 isolado. Não é causado por esta atividade; a CI (Node 24, contêiner com 2 CPUs) é o árbitro. Pendência: estabilizar esse teste (fatia própria, não nesta).
- Não executado: Supabase hospedado, Mercado Pago, qualquer migration do esquema definitivo, F4.1/F4.2.

## Pendências e riscos
- Fidelidade: o harness prova técnicas com estruturas experimentais; o índice real vem da migration (extraído por regex, falha alto se mudar). Triggers/RLS/privilégios reais só na F4.1.
- A imagem vem do espelho público da AWS (o Docker Hub devolveu 429 neste ambiente); trocar o espelho exige conferir o digest em PR.
- Versão e extensões do hospedado continuam **a confirmar** (evidência histórica: PG17; sem `pg_cron`/`pg_net`).
- F4.1 bloqueada até F2.1a/F2.1b (Codex) e autorização específica. Decisões D6, D8, D9 pendentes.

## Integração final (atualização pela main)
- Branch atualizada por **merge commit** (sem rebase, sem force push) com `origin/main` = `f409573ce81279adca04365bd537fb385f4812ac`, que inclui o PR #25 (inventário F2.1a, Codex) e o PR #27 (F3.0d). Conflitos só em `IA_ESTADO.md` e `productlog.md`: preservadas as linhas e entradas do Codex e as minhas; minhas entradas do histórico renumeradas para `PL-2026-12-10-007/008/009` (colisão com as do Codex).
- Nenhum arquivo de produto, teste da landing page, migration ou teste do Codex foi alterado pelo merge. SHA anterior revisado: `dbdb5edad4da76c72c0d06890edd5bf1454f176b`.
- Gates executados no resultado do merge (Node 22 local, Docker local, dados sintéticos; nada em Supabase hospedado, Mercado Pago, migrations, deploy ou agendamentos):
  - `npm run test:pg:harness`: 16/16.
  - `npm run test:pg`: 20/20 experimentos, negativos detectados em todos, limpeza comprovada, PostgreSQL 17.12.
  - `npm run test:pg:replay`: `aprovado_com_ressalvas`, 20/20 migrations, saída 0; `--estrito`: saída 14 (ressalva documentada: uma migration com `BEGIN/COMMIT` próprios).
  - `npm run test:sql` (PGlite): passou.
  - `node --test scripts/ci/detector-checks.mjs`: 29/29.
  - Vitest completo + detector contra `baseline-main.json`: 794 testes, 765 aprovados, 29 falhas conhecidas, `ok:true`, sem regressões.
- CI do SHA `7f9f96f1d9fb6b3d8bdfe497659769e078bd360a` (merge): `regressions`, `isolated-checks`, `installation-windows` success; `vitest` failure esperado (29 conhecidas); `pg-harness` **failure real**: o autoteste "tempo máximo da execução" usava limite de 1000 ms e, no runner rápido, o replay terminou antes (`0 !== 12`). Defeito de temporização do teste do harness (log do job lido via API); o código do harness não mudou. Correção: limite de 100 ms (o início do Docker sempre demora mais), sem alterar o harness; 16/16 localmente, 5 repetições do teste isolado e limpeza sem resíduos. Nova CI no commit de correção registrada no PR.

## Correções da segunda revisão independente (limpeza)
Escopo estrito: `limpar.mjs`, novo `limpar-args.mjs`, `harness.mjs` (só `limparRecursos` e `verificarExclusividade`), `testes-harness.mjs` e `README.md`. Experimentos, migrations, replay, workflow e arquivos do Codex não foram alterados.
- **Q1 `--idade-min`:** `--idade-min=` (vazio) virava `Number('')` = 0, ou seja, idade zero; a forma `--idade-min 5` era ignorada em silêncio. Agora o interpretador é estrito (`limpar-args.mjs`): ausente = 30 min; presente exige número >= 0 explícito; vazio, sem `=`, negativo, `NaN`, notação científica e argumento desconhecido saem com 2 sem remover nada. `limparRecursos` também recusa `idadeMinMs` não finito ou negativo (NaN faria tudo parecer antigo). A saída JSON informa `idadeMinMin`.
- **Q2 `--tudo-do-harness`:** `limparRecursos({tudo:true})` e o CLI só funcionam com exclusividade comprovada: `GITHUB_ACTIONS=true`, `RUNNER_ENVIRONMENT=github-hosted`, `GITHUB_RUN_ID` numérico e `GITHUB_REPOSITORY`. Local, self-hosted e variáveis incompletas são negados (saída 2) antes de qualquer chamada ao Docker. Não há bypass por argumento. Limite honesto: as variáveis podem ser forjadas por quem controla o ambiente; a proteção impede o uso acidental, não o deliberado. Para uso local restam `--execucao` e `--orfaos`. O workflow da CI não mudou e o runner `ubuntu-24.04` hospedado atende à regra.
- **Testes novos (3, sem alterar nem enfraquecer os 16 existentes):** (a) interpretador: padrão 30 e entradas malformadas recusadas; (b) `limpar.mjs --orfaos` sem `--idade-min` com redes reais: órfã de 10 min preservada (`recente`), de 31 min removida, `idadeMinMin` = 30, e `--idade-min=` recusado sem remover nada; (c) `--tudo-do-harness` negado em 4 ambientes (local, self-hosted, variáveis incompletas, run id inválido) com Docker simulado sem nenhuma chamada, e permitido no ambiente hospedado simulado com remoção. Ajuste de teste existente: o `finally` do teste de `limpar.mjs` usava `limparRecursos({tudo:true})`; agora remove só os ids dos dois filhos (`removerExecucao`), o que não enfraquece as asserções e evita a limpeza total local.
- **Resultados locais (Node 22, Docker local):** harness 19/19; 20/20 experimentos (PG 17.12, limpeza comprovada); replay `aprovado_com_ressalvas` saída 0 e `--estrito` saída 14; `test:sql` ok; detector 29/29; Vitest 794/765/29 com `ok:true`, sem regressões; nenhum contêiner residual.
- CI do SHA final: ver o PR #26.

## Ajuste preventivo da terceira revisão (interpretador de limpeza)
Revisão do SHA `4231d58` favorável (19/19, 20/20, replay 20/20 com ressalvas, obrigatórios verdes). Ajuste pedido, só em `limpar-args.mjs` e `testes-harness.mjs` (mais este checkpoint):
- `--execucao`, `--orfaos` e `--tudo-do-harness` são mutuamente exclusivos (qualquer combinação é recusada); qualquer argumento repetido é recusado, inclusive com o mesmo valor.
- Decisão técnica adicional, no mesmo espírito: `--idade-min` sem `--orfaos` agora é recusado (antes era aceito e ignorado em silêncio). Nenhum uso existente (testes, workflow, README) combinava `--idade-min` com outro modo.
- Testes novos (2, total 21): interpretador (combinações, repetições, `--idade-min` fora de `--orfaos`) e `limpar.mjs` com Docker registrador: 10 entradas inválidas, inclusive com exclusividade de ambiente satisfeita, saem com 2, sem saída e sem nenhuma chamada ao Docker; uma entrada válida chega ao Docker (a verificação não é vacuosa).
- Resultados locais: harness 21/21; 20/20 experimentos; replay `aprovado_com_ressalvas` (saída 0; estrito 14); `test:sql` ok; detector 29/29; Vitest 794/765/29 `ok:true`; sem resíduos Docker. CI do SHA final: ver o PR #26.

## Próxima ação exata
Aceite independente do PR draft #26 no novo SHA (sem merge sem autorização). Depois, com autorização específica, F4.1 somente após F2.1a/F2.1b.
