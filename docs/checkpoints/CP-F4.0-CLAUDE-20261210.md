# CP F4.0 — Claude — 2026-12-10 (America/Sao_Paulo)

Branch: `claude/f4-0-harness-postgres`. Base: `074082a755bd023f284cc25b81f2d20b2083a417` (main após o PR #24). Estado: aguardando_aceite (PR draft; sem merge).
Escopo autorizado (proprietário, 2026-12-10): merge do PR #24 (feito) e implementação da F4.0 conforme a §7 da proposta, em branch independente. Proibido: F4.1/F4.2/API, migrations do esquema definitivo, Supabase hospedado, credenciais, Mercado Pago, deploy, permissões/ruleset, verificações periódicas, PR #10, `audit/f2-1a-migration-inventory`, trabalho do Codex.

## Feito
- PR #24 integrado por merge commit `074082a` (head aprovado `6e87451`, base `c8a06f1`, checks obrigatórios aprovados, sem publicação automática, sem bypass).
- Harness em `scripts/pg-harness/` (ver o README da pasta): PostgreSQL **17.12** em imagem oficial fixada por digest (`imagem.json`), contêiner efêmero em rede `--internal`, sem portas, `cap-drop ALL`; conexões `pg` reais (`pg@8.23.1` exato, só desenvolvimento, lockfile atualizado: +14 pacotes, nenhuma remoção); barreiras por condição; timeouts por conexão/teste/execução; limpeza por `finally`, sinais, tempo máximo e `test:pg:limpar`.
- 20 experimentos, cada um com a técnica correta e cenários negativos (implementação defeituosa que o teste precisa detectar): janela por exclusão, reuso de expiradas, histórico, uma retenção por contato, lock por data, ordem determinística, deadlock, visibilidade após espera, `now()` × `clock_timestamp()`, expiração durante a espera, última posição, restauração × inserção, conversão sem janela/sem bypass/rollback integral, e três experimentos mostrando que **o gatilho por posição não basta** (várias gravações, várias datas, capacidade).
- Replay histórico separado (`npm run test:pg:replay`), informativo, sem corrigir migrations.
- Job de CI independente `.github/workflows/pg-harness.yml` (não obrigatório); scripts `test:pg`, `test:pg:replay`, `test:pg:limpar`. PGlite e Vitest intocados.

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

## Próxima ação exata
Revisão independente do PR draft da F4.0 (CI do SHA indicado no PR). Depois, com autorização específica, F4.1 somente após F2.1a/F2.1b.
