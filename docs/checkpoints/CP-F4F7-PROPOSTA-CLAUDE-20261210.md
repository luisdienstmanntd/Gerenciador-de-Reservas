# CP F4–F7 (proposta) — Claude — 2026-12-10 (America/Sao_Paulo)

Branch: `docs/f4-f7-proposta-motor-transacional`. Base: `c8a06f17a009bcbb641b434053ed4fb9a8dd96a3` (merge do PR #23). Estado: aguardando_aceite.
Escopo autorizado (proprietário, 2026-12-10): merge do PR #23 no SHA aprovado e planejamento técnico F4–F7 em branch independente, PR draft. Proibido: API, motor transacional, migrations executáveis, Supabase hospedado, Mercado Pago, credenciais, deploy, hospedagem, PR #10, F2.1a do Codex, merge do novo PR, verificações periódicas.

## Feito

- PR #23 integrado: SHA, base e checks reconfirmados (head `8536d69`, base `d9b4dc1`, `regressions`, `isolated-checks` e `installation-windows` aprovados; `vitest` vermelho pelas 29 falhas conhecidas); sem workflow de publicação; marcado pronto e integrado com merge commit `c8a06f1`, sem bypass. Árvore da main idêntica ao SHA aprovado. Sem deploy.
- F3.0c registrada como concluída; requisitos obrigatórios da futura API no painel (§13b). Instruções de execução local preservadas no README do protótipo.
- Proposta técnica `docs/F4-F7-proposta-motor-transacional.md`: arquitetura (API executando os módulos puros em transação PostgreSQL), lock por data + gatilho em `reservas` contra concorrência site × recepção, retenções em tabela própria, expiração lógica, idempotência persistente, separação reservas/pagamentos/tentativas/avisos, recuperação, testes de concorrência, Mercado Pago, regressões, sequência mínima e dependências, decisões D1–D10.
- F2.1a lida só em leitura: a branch (`8c96a3f`) tem apenas o checkpoint inicial; não foi alterada.

## Evidências

- Documentação apenas; nenhum código, teste, migration ou CI alterado. Fatos do banco vêm dos arquivos do repositório; o Supabase hospedado não foi acessado.
- CI da main após o merge: ver o painel/GitHub (resultado registrado no PR).
- Não executado: qualquer protótipo SQL, teste de concorrência, consulta hospedada.

## Pendências e riscos

- Decisões D1–D10 (bloqueante para a primeira fatia: D2). Versão do PostgreSQL e `pg_cron` do hospedado, mapeamento de reserva externa para `reservas`/`hospedes` e permissão do varredor de expiração são hipóteses a confirmar.
- F2.1a/F2.1b bloqueiam migrations e qualquer aplicação hospedada; F2.0/F2.2 bloqueiam exposição pública.

## Próxima ação exata

Revisão da proposta e respostas do proprietário; depois, com autorização, F4.0 (PostgreSQL descartável na CI e vetores de conformidade extraídos dos testes), sem migrations nem acesso hospedado.
