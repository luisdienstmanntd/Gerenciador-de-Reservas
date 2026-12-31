# REL-02 — rastreabilidade

| Requisito | Origem | Implementação | Prova (`scripts/rel-02/testes-rel-02.mjs`) |
|---|---|---|---|
| contexto na reserva | P1, E9-1 | colunas e CHECKs | AC-01, AC-11, N02 |
| sem cópia nem backfill | adendo §1 | migration sem escrita | N02, AC-01 |
| cadastro principal (estrutura) | P3 | coluna, FK, CHECK | AC-38 |
| categoria informada | REL-02 §3 | F02 | AC-13 |
| categoria não contorna grade | REL-H04 | gatilho G06 | G06 |
| leitura do contexto | adendo §6-A | F32 | AC-12 |
| retorno explícito | H12, D1 | F36 | AC-58 |
| RS016 preservada | D7 | inalterada | AC-58 |
| auditoria e atomicidade | F19, F31, G10 | inalteradas | AUD |
| concorrência | adendo §6 | travas existentes | CONC (2) |
| evolução posterior à E2 | S2-D23 | `REL-02-evolucao-e2.json` | E2 |
