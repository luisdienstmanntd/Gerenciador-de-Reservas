# CP F4–F7 (proposta) — Claude — 2026-12-10 (America/Sao_Paulo)

Branch: `docs/f4-f7-proposta-motor-transacional`. Base: `c8a06f17a009bcbb641b434053ed4fb9a8dd96a3` (merge do PR #23). Estado: aguardando_aceite.
Escopo autorizado (proprietário, 2026-12-10): merge do PR #23 no SHA aprovado e planejamento técnico F4–F7 em branch independente, PR draft. Proibido: API, motor transacional, migrations executáveis, Supabase hospedado, Mercado Pago, credenciais, deploy, hospedagem, PR #10, F2.1a do Codex, merge do novo PR, verificações periódicas.

## Feito

- PR #23 integrado: SHA, base e checks reconfirmados (head `8536d69`, base `d9b4dc1`, `regressions`, `isolated-checks` e `installation-windows` aprovados; `vitest` vermelho pelas 29 falhas conhecidas); sem workflow de publicação; marcado pronto e integrado com merge commit `c8a06f1`, sem bypass. Árvore da main idêntica ao SHA aprovado. Sem deploy.
- F3.0c registrada como concluída; requisitos obrigatórios da futura API no painel (§13b). Instruções de execução local preservadas no README do protótipo.
- Proposta técnica `docs/F4-F7-proposta-motor-transacional.md`: arquitetura (API executando os módulos puros em transação PostgreSQL), lock por data + gatilho em `reservas` contra concorrência site × recepção, retenções em tabela própria, expiração lógica, idempotência persistente, separação reservas/pagamentos/tentativas/avisos, recuperação, testes de concorrência, Mercado Pago, regressões, sequência mínima e dependências, decisões D1–D10.
- F2.1a lida só em leitura: a branch (`8c96a3f`) tem apenas o checkpoint inicial; não foi alterada.

## Revisão 2026-12-10 (parecer do proprietário sobre o SHA `e9dfc11`)

- Registradas as decisões D1–D10 (D6, D8 e D9 com pendências) e incorporados os ajustes T1–T8: Realtime sem view como tabela (Broadcast privado + reconsulta); unicidade por restrição de exclusão com janela, sem `now()` em índice; protocolo de locks por data em ordem crescente; conversão da retenção sem bypass (janela encerrada antes do INSERT, mesma transação); relógio autoritativo após o lock; inventário de caminhos internos (T6) com tratamento; integridade financeira (tentativa persistida antes da rede, unicidade global, avisos idempotentes); segurança sem detalhes exploráveis.
- F4.0 detalhada (§7 da proposta): PostgreSQL 17, imagem por digest, rede interna, barreiras por condição, replay histórico separado do harness mínimo, PGlite preservado.
- Evidência histórica × atual: PG17 vem do relatório privado da F0.2 (resumo público não traz); ausência de `pg_cron`/`pg_net` é da F0.2B (2026-12-07). Nenhuma verificação nova; o hospedado não foi acessado.
- Documentação apenas; PR #10 e F2.1a do Codex intocados; sem merge.

## Evidências

- Documentação apenas; nenhum código, teste, migration ou CI alterado. Fatos do banco vêm dos arquivos do repositório; o Supabase hospedado não foi acessado.
- CI da main após o merge: ver o painel/GitHub (resultado registrado no PR).
- Não executado: qualquer protótipo SQL, teste de concorrência, consulta hospedada.

## Pendências e riscos

- Pendentes do proprietário: D6, D8, D9. A confirmar: versão atual do PostgreSQL e extensões, `btree_gist`, Broadcast privado, mapeamento de reserva externa para `reservas`/`hospedes`, idempotência por endpoint do Mercado Pago (F8), digest da imagem (F4.0).
- F2.1a/F2.1b bloqueiam migrations e qualquer aplicação hospedada; F2.0/F2.2 bloqueiam exposição pública.

## Próxima ação exata

Revisão final da proposta revisada; depois, com autorização específica, F4.0 (§7), sem migrations, sem F4.1 e sem acesso hospedado.
