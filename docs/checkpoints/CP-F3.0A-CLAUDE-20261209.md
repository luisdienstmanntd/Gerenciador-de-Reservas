# CP-F3.0A — Regras puras de disponibilidade (Claude, 2026-12-09)

- Branch: `refactor/f3-0a-regras-disponibilidade` — PR #19 (draft)
- Base: main `8208a6e0cc4728a64acb30624958a77beb89dfa2`
- Estado: concluído, aguardando revisão independente; merge não autorizado.
- Escopo: autorizado pelo proprietário em 2026-12-09 (menor fatia independente da F3.0, sem mudanças hospedadas).

## Integração anterior (registrada aqui, sem PR próprio)

- PR #18 integrado por merge commit no SHA aprovado `b4af3131d068ee7f568c4a1086e34b8152e410a6`; main `8208a6e`. CI da main 48415923713: obrigatórios aprovados; vitest vermelho esperado (407/378/29).
- PR #5 encerrado sem merge (SHA `f3db4198d19a528a7d5f2f6617c44deb31b5c1fc`): funcionalidades incorporadas ou substituídas por versões mais recentes. Branch preservada.
- Heartbeat: permanece desativado e inalterado. Diagnóstico em `CP-F1.5C3-CLAUDE-20261209.md`; decisão encaminhada para a fase de infraestrutura e monitoramento (F6).
- Segurança (pendência): revisar a limpeza de dados das demais telas no encerramento ou troca de sessão. As limitações da F1.5C.3 continuam válidas. Não há declaração de segurança integral.

## Feito

- `js/core/disponibilidade.js` (puro) e testes; `service.js` usa o módulo e mantém os nomes exportados.
- `service.disponibilidade.test.js`: caracterização aprovada no código anterior antes da extração.
- Manifesto reconciliado: 30 identidades novas, nenhuma resolvida, removida ou ignorada.
- Mapa: `docs/F3.0-mapa-motor-reservas.md`.

## Evidências

Local, no conteúdo do commit `d6761aa`:
- `run-vitest.mjs` + `detect-regressions.mjs`: 437 testes, 408 aprovados, 29 falhas conhecidas; detector aprovado.
- `detector-checks` 29/29, `runtime-checks` 5/5, sintéticos e `test:sql` (PGlite) aprovados.
- Cobertura: total 56,39%; `disponibilidade.js` 100%; `service.js` 56,92%.
- 17 mutações: 16 detectadas, 1 equivalente (teto de 3 linhas redundante com o laço; mantido por espelhar o banco).
- Navegador isolado com dublê do Supabase: módulo carregado e consulta de horários de transferência sem erro de página.
- Simulação de merge com o PR #10: `service.js` combina sozinho; conflitam `IA_ESTADO.md` e o manifesto (já conflitam com a main).

CI em `d6761aa` (execução 48417162683): `installation-windows`, `isolated-checks`, `regressions` aprovados; `vitest` vermelho esperado (437/408/29).

Não executado: ponta a ponta contra o banco hospedado.

## Pendências e riscos

- Número de linhas por horário só é garantido pelo aplicativo; a API pública exige validação transacional no banco (depende de F2.1a e F1.5A.1).
- "Hoje" usa fuso do aparelho em parte do aplicativo (preservado).
- Decisões comerciais listadas no mapa.

## Próxima ação exata

Revisão independente do PR #19. Em paralelo, o proprietário responder às decisões do mapa; com elas, definir o contrato de disponibilidade pública (F3.0b) como código puro e testes.
