# CP FF1 — Claude — 2026-12-26

Branch: `claude/ff1-cadastros-sessao-config-20261226`. Base: `fba433bdefd960731af39e6c1860baa26092fda1`. Estado: aguardando_aceite.
Escopo autorizado: F35, F36, F41, F26, F27, F28 e a CHECK de room service (proprietário, 2026-12-26). Proibidos: merge, sair do draft, deploy, hospedado, alterar migrations integradas ou a EEP, legado de notificação, G09, F11b, reservas, outras funções, frontend, Mercado Pago, Power BI, segunda fatia, S2.6/S2.7.

## Feito
Migrations 38–41, suíte `test:ff1`, passo no `pg-harness`, manifesto, evolução E2, rastreabilidade incremental e relatório (`docs/FF1-relatorio.md`). G01 em `mesas` (S2-D24) e sinal de mesa desativada em `ler_reservas` incluídos como dependências da F41.

## Evidências
Commit de código `58002bc`: bateria cumulativa local verde, replay 41/41, Vitest 889/860/29 sem novas regressões (relatório §7). CI: ver o PR.

## Pendências e riscos
Decisão sobre edição de hóspede anonimizado; F20/F21 precisam travar a linha do hóspede antes de ler o tipo; sem sinal Realtime para mesas, horários e hóspedes (relatório §9 e §10).

Complemento de 2026-12-27: requisito REL registrado em `docs/REL-cliente-relacionamento.md` (só análise). Revisão final: REL-Q1 (anonimizado `RS006`), FF1-02 e FF1-03 corrigidos; fail-before `5dadd9c`, código `698109a`, `test:ff1` 23/23 e bateria cumulativa verde; cadeia `d158713e…5776`. Adendo de relacionamento proposto (`docs/REL-adendo-proposto.md`), não ratificado.

## Próxima ação exata
Aguardar a auditoria independente do ChatGPT e nova autorização expressa do proprietário.
