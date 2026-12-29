# PIL-00 — Caminho crítico até o piloto

**Proposta (Claude, 2026-12-29), revisão 2: alternativa C** ([comparação](PIL-00-integracao-sistema-atual.md)). Cada fatia pede autorização própria, tem PR próprio e usa somente ambiente descartável ou de teste e dados sintéticos até a fatia de abertura.

```
PR #52 ─▶ C1 ─▶ C2 ─▶ C3 ─▶ C4 (1º teste integrado) ─▶ C5 ─▶ C6 ─▶ C7* ─▶ C8 (T2–T5)
PIL-01 (Codex, paralela) ──────────┘                          * só se D2 exigir
F2.0 no banco atual, E-09 e textos (paralelos, com o proprietário) ─────────────┘
```

| Fatia | Responsável | Entrega | Critérios de aceite |
|---|---|---|---|
| **C1 (primeira)** | Claude | F20 `criar_reserva` (reserva e bloqueio manual) e F25 (segunda linha de 4 adultos), sobre um **núcleo interno** que o pagamento reutilizará | Contrato da EEP; idempotência; duas conexões na última linha; 4 adultos atômico; auditoria e perfis; rollback integral; suítes cumulativas sem regressão |
| C2 | Claude | F04 nova; aplicativo com login/perfil, grade por F32 e sinais, criação por F36/F20; telefone internacional na tela | Sessão aberta vê a reserva; bloqueio semanal respeitado; telas ainda não convertidas desligadas, sem escrita direta |
| C3 | Claude | Adendo à EEP; intenção, pagamento, aviso, ocorrência; `criar_reserva_paga` pelo núcleo da C1 | Invariantes I1–I5 da RO-13; recepção contra site na última vaga; aviso repetido; tabelas sem acesso de papéis de API |
| C4 | Claude; Codex liga a página (PIL-03) | API do contrato v1 com provedor simulado | **Site → pagamento simulado → grade**, visto pela recepção; recarga e falha de rede |
| C5 | Claude | Mercado Pago de teste: Checkout Pro (Orders API, após validação), webhook, conciliação | PIX e cartão de teste; assinatura inválida; valor divergente; webhook perdido |
| C6 | Claude | F21–F24 e F34 com as telas: editar, mover, cancelar, restaurar, linhas | Concorrência com o site em cada operação; sem exclusão de reserva real; versão esperada |
| C7* | Claude | F14, F29, F12 (atendimento, mesa, correção) | Conforme EEP. F11b depende de tratar o índice legado de notificações |
| C8 | Proprietário, Claude, ChatGPT | E-09, projeto novo, acessos, roteiro, backup, desligamento de intenções; etapas T1–T5 | Aceite da recepção; conferência assinada sem divergência; autorização de publicação |

## Primeira fatia: C1

É a porta única de criação: a recepção e, depois, o pagamento passam por ela, e é onde o excesso de reservas é impedido. Não depende do Mercado Pago, de dados reais nem de projeto hospedado, e nada nela seria refeito. Depende de decidir o PR #52, porque grava apartamento e código por reserva.

## Depois do piloto

F11b, F13, F37, REL (busca, unificação, habitués), MOD restante, painel financeiro, estorno pela API.
