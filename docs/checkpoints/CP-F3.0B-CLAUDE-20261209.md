# CP-F3.0B — Contrato de reservas públicas (Claude, 2026-12-09)

- Branch: `feat/f3-0b-disponibilidade-publica`
- Base: main `de9e168149c21e41580e948488697614ed57f852`
- Estado: implementado, aguardando revisão independente; merge não autorizado.
- Escopo: autorizado pelo proprietário em 2026-12-09 (funções puras e testes, sem alterações hospedadas).

## Integração anterior

PR #19 integrado por merge commit no SHA aprovado `eccb9cf8abcf38ca1c2aec27bc1161bbd61b8f10`; main `de9e168`, árvore idêntica ao SHA aprovado. CI da main 48419423064: obrigatórios aprovados; vitest vermelho esperado (437/408/29).

## Feito

Ver `docs/F3.0b-contrato-reserva-publica.md`. `disponibilidade.js` ganhou `ocupacaoDoBloco`, extraída do próprio módulo, sem mudar o resultado. Manifesto: 93 identidades novas; nenhuma resolvida, removida ou ignorada.

## Evidências (locais)

- `run-vitest.mjs` + `detect-regressions.mjs`: 530 testes, 501 aprovados, 29 falhas conhecidas; detector aprovado.
- `detector-checks` 29/29, `runtime-checks` 5/5, sintéticos e `test:sql` (PGlite) aprovados.
- Linhas cobertas: 100% nos três módulos novos e em `disponibilidade.js`; total 57,67%.
- 38 mutações nos testes finais, todas detectadas.

CI: ver o PR.

Não executado: banco, rede, Mercado Pago, navegador.

## Próxima ação exata

Revisão independente do PR. Depois: concluir F2.1a e definir a integridade transacional para desenhar a função transacional de reserva (PostgreSQL descartável), usando estes testes como contrato.
