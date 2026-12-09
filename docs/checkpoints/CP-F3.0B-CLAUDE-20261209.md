# CP-F3.0B — Contrato de reservas públicas (Claude, 2026-12-09)

- Branch: `feat/f3-0b-disponibilidade-publica` — PR #20 (draft)
- Base: main `de9e168149c21e41580e948488697614ed57f852`
- Estado: ajustes P1 a P6 da revisão independente aplicados; aguardando nova revisão; merge não autorizado.

## Integração anterior

PR #19 integrado no SHA aprovado `eccb9cf`; main `de9e168`. CI da main 48419423064: obrigatórios aprovados; 437/408/29.

## Ajustes sobre `0d00e27`

- P1: validação completa das fontes; entrada ausente não quebra nem oferece vaga.
- P2: linhas públicas não dependem do bloqueio automático interno.
- P3: a reserva temporária calcula as próprias linhas; verificação de integridade.
- P4/P5: estado da reserva, situação financeira e conciliação separados; ordem por data do provedor.
- P6: `telefonePublico.js`; regras internas inalteradas.
- Contrato e limitações: `docs/F3.0b-contrato-reserva-publica.md`.

## Evidências (locais)

- `run-vitest.mjs` + `detect-regressions.mjs`: 646 testes, 617 aprovados, 29 falhas conhecidas; detector aprovado.
- `detector-checks` 29/29, `runtime-checks` 5/5, sintéticos e `test:sql` (PGlite) aprovados.
- Módulos públicos: 100% de linhas e ramos; total 58,47%.
- 68 mutações, todas detectadas.
- Manifesto: 209 identidades novas em relação à main; nenhuma resolvida, removida ou ignorada.

CI: ver o PR #20. Não executado: banco, rede, Mercado Pago, navegador.

## Próxima fatia proposta (não iniciada, depende de autorização)

F3.0c — protótipo isolado da página de reserva:
- pasta própria (`prototipo-reserva/`) incluída no `ignore` do `firebase.json`, pois o Hosting publica a raiz;
- usa estes contratos com um adaptador em memória e dados sintéticos; sem Supabase, sem rede, sem pagamento;
- fluxo: data e pessoas → horários → dados do cliente (com código do país) → reserva temporária com contagem de 15 minutos → pagamento simulado (aprovado, recusado, atrasado);
- sem importar módulos que toquem o banco; texto de privacidade marcado como pendente;
- testes de interface com jsdom e conferência em navegador local.

## Próxima ação exata

Nova revisão independente do PR #20.
