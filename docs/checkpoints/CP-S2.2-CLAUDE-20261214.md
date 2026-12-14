# CP S2.2 — Claude — 2026-12-14

Branch: `claude/s2-2-reconstrucao-historica-20261214`. Base: main `94cbe26d0981b874cb282e6022234a2dfa16f136`. Estado: aguardando_aceite (PR draft; auditoria independente e autorização do proprietário pendentes).
Escopo autorizado: execução da S2.2 (reconstrução das 20 migrations históricas em ambiente local descartável, evidências, checkpoint pós-merge do PR #40, um PR draft). Proibido e **não feito**: hospedado, novas migrations, alteração das 20, funcional, testes, workflows, harness, baseline, EEP, deploy, merge, S2.3+, F4/F5a, Mercado Pago, migração de dados.

## Checkpoint pós-merge do PR #40 (registro formal)
- PR #40 (head `97c40ea57202bdca541b32bbd56a6e2b09f8dbf9`) integrado pelo ChatGPT com autorização expressa do proprietário; **nova main homologada `94cbe26d0981b874cb282e6022234a2dfa16f136`**; CI pós-merge run `49362248685`: `installation-windows`, `isolated-checks` e `regressions` com sucesso; vitest vermelho esperado (889/860/29); detector vazio; testedCommit `94cbe26…`; `Protecao-main` ativa, sem bypass.
- **Encerramento oficial da S2.1.** O proprietário **aprovou e congelou** os hashes SHA-256: `docs/S2.1-EEP.md` `66674a17f4a0fb248e389cf81d676f17af00fc74a7131979ad281d3050c775f4`; `docs/S2.1-rastreabilidade.md` `7b6abbff4999b9b05b8628b855c5e24afedc80341643a2df55a4ebc24bda8d4c`. Aprovados também: S2-D01..D21; A01–A14, B01–B08, C01–C06; nomes e assinaturas propostos; limite técnico inicial configurável de 12 linhas extras; X-01..X-11 como **registro** das exceções existentes (não aceitas na homologação definitiva); pendências e gates.
- **Ressalva normativa ratificada:** nenhuma concessão ao BI antes da avaliação E-01 e do risco residual de reidentificação; prevalece a interpretação mais restritiva para V02/V03. Arquivos congelados não são alterados para registrar a aprovação.

## Feito
- Confirmado: main remota no SHA homologado, proteção ativa, hashes congelados íntegros, 20 migrations com SHA-256 igual ao commit de origem e ao manifesto F2.1b.2a.
- Duas reconstruções independentes com `node scripts/pg-harness/replay-historico.mjs` (harness inalterado; PostgreSQL 17.12, imagem fixada por digest, rede interna, sem portas, stubs do harness): **20/20 aplicadas em ambas**, status `aprovado_com_ressalvas` (1 arquivo com BEGIN/COMMIT próprio), resultados individuais idênticos, limpeza comprovada.
- Classificação proposta: **Integral (20/20) em PostgreSQL descartável com stubs**, com ressalva; **não** equivale ao Supabase hospedado nem comprova E2/E3/segurança. Decisão do proprietário.
- Arquivos novos: `docs/S2.2-relatorio.md`, `docs/S2.2-manifesto-migrations.json`, este checkpoint; atualizados `IA_ESTADO.md` e `productlog.md`.

## Evidências
Comandos: `node scripts/pg-harness/replay-historico.mjs` (×2), `npm run test:pg:harness` (29/29), `npm run test:f2-1b2` (56/56), `npx vitest run` (889/860/29), `sha256sum -c docs/S2.1-EEP.sha256` (OK). CI do head do PR: ver relatório final e descrição do PR. **Não executado:** `npm run test:pg`, qualquer consulta ao hospedado, captura de catálogo, E2/E3. Avisos NOTICE não são capturados pelo harness.

## Pendências e riscos
Stubs não reproduzem privilégios padrão/Realtime/Auth; ressalva de atomicidade em 1 arquivo; 11 volumes Docker preexistentes de origem desconhecida preservados; relatório §10 e §15.

## Transferência
Nenhuma operação em andamento. Daemon Docker iniciado por esta sessão foi encerrado ao final; nenhum recurso do harness remanescente.

## Próxima ação exata
Auditoria independente do ChatGPT e decisão/autorização expressa do proprietário. **Não iniciar a S2.3.**
