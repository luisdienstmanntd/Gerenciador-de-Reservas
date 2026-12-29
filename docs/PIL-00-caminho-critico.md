# PIL-00 — Caminho crítico até o piloto

**Proposta (Claude, 2026-12-29).** Vale a rota D1 (banco atual). Cada fatia pede autorização própria, tem PR próprio e roda em ambiente descartável ou de teste até a PIL-04.

```
PIL-02a capacidade ─▶ PIL-02b motor financeiro ─▶ PIL-02c API e Mercado Pago teste ─▶ PIL-03 página ligada
PIL-01 interface (Codex, paralela) ───────────────────────────────────────────────────┘        │
PIL-02d conferência do hospedado, F2.0, E-09 (paralela, com o proprietário) ─────────▶ PIL-02e gate ─▶ PIL-04 piloto
```

| Fatia | Responsável | Entrega | Critérios de aceite |
|---|---|---|---|
| **PIL-02a (primeira recomendada)** | Claude | Em `supabase/piloto/`: trava por data e limite de linhas; ajuste mínimo em `service.js` para registrar linha extra; testes de concorrência | Os cenários de §3.3 da análise que não envolvem pagamento; a falha atual reproduzida antes e corrigida depois; recepção opera linhas existentes além do limite; suíte do app sem regressão; reversão ensaiada. **Nada hospedado** |
| PIL-02b | Claude | Tabelas fechadas (intenção, pagamento, aviso, ocorrência) e `criar_reserva_paga` | Invariantes I1–I5 da RO-13; dois pagantes para uma vaga; 4 adultos atômico; aviso repetido sem duplicar; rollback integral; `anon`/`authenticated` sem acesso; `service_role` só pelo necessário |
| PIL-02c | Claude | API do contrato v1, webhook e conciliação com Mercado Pago de teste | Assinatura inválida recusada; valor divergente; webhook perdido recuperado; PIX e cartão de teste; sem dado pessoal em log |
| PIL-01 | Codex | Interface conforme §4 do contrato | Celular e desktop, teclado, erros, recarga, toque duplo |
| PIL-02d | Proprietário e Claude | Conferência somente leitura do hospedado; F2.0; política E-09; textos de privacidade, cancelamento e estorno | Divergências listadas e tratadas; cadastro público e anônimo confirmados desligados; política aprovada |
| PIL-03 | Codex | Página ligada à API de teste | Percurso completo até a grade, visto pela recepção em sessão aberta e após recarga |
| PIL-02e | Claude e ChatGPT | Gate: auditoria, roteiro de operação, backup, reversão, interrupção de novas intenções | Todos os cenários do PR #53 |
| PIL-04 | Proprietário e recepção | Piloto supervisionado, com publicação autorizada em separado | Responsável, limites, contingência e critério de parada definidos |

## Primeira fatia: por que a PIL-02a

É independente do Mercado Pago e das decisões comerciais, corrige um defeito que já existe entre dois atendentes, e é condição de tudo o que vem depois (RO-13 exige F5a antes do fluxo integrado).

## Depois do piloto

Base reconstruída (F20–F25 e demais), MOD, FF2–FF4, REL, painel financeiro, estorno pela API. O motor é portado sem mudar o contrato v1.

## Se a decisão D1 for manter só a base reconstruída

B1 F20–F25, F34, F04; B2 F14, F29, F12; B3 adaptação do aplicativo; B4 provisionamento, perfis e E-09; depois PIL-02b em diante sobre a base nova. São mais fatias, maiores, e uma virada completa do aplicativo antes da primeira reserva online.
