# CP F2.1b.2 (proposta) — Claude — 2026-12-11

Branch: `claude/f2-1b2-proposta`. Base: `64bc197b2e5d510af8c7dff44254b92606dabbea` (main após o PR #28; branch sincronizada por merge, sem rebase). Estado: aguardando_integracao_documental (proposta documental, revisão 3, decisões aprovadas; nada implementado nem executado).
Escopo autorizado (proprietário, 2026-12-11): preparar proposta exclusivamente documental para a F2.1b.2, em frente independente do Codex, para revisão do ChatGPT antes de qualquer implementação. Proibido: consultar o Supabase, executar SQL, alterar migrations, modificar os PRs #10 e #28, iniciar F4.1, alterar a main.

## Feito
- `docs/F2.1b.2-proposta-pareamento-baseline.md`: proposta com níveis de afirmação (identidade de bytes, identidade de conteúdo executável, equivalência de efeitos), separação entre o que é possível com as evidências atuais (2a manifesto/pareamento textual, 2b replay no harness F4.0 e diff nominal, 2c-parcial relatório) e o que exige autorização complementar (X1 a X7), etapas, critérios de aceite, testes, riscos, dependências e decisões pedidas.
- Fontes lidas: `AGENTS.md`, `IA_ESTADO.md`, inventário F2.1a, relatório e checkpoint da F2.1b.1 (PR #28), parecer privado da F2.1b.1 (leitura do repositório privado) e `scripts/pg-harness/README.md`.
- Painel `IA_ESTADO.md` (bloco do Claude) e `productlog.md` atualizados.

## Evidências
- Nenhum SQL executado, nenhum acesso ao Supabase, nenhuma alteração em migrations, no harness, nos PRs #10 e #28 ou em arquivos do Codex. Só documentação foi alterada. Não houve testes de código a executar; o commit testado pela CI do PR é o da branch.

## Revisão 2 (após integração do PR #28)
- Pré-condições atualizadas; CI pós-merge conferida em 2026-12-11T23:12Z: `regressions`, `isolated-checks`, `installation-windows` aprovados, `vitest` com as 29 falhas conhecidas, `pg-harness` não disparado. Reconfirmar no GitHub.
- Normalizador SQL especificado (seção 5), saídas determinísticas × variáveis (seção 6), limites do E2 (seção 7), captura de catálogo antes da limpeza: viável sem alterar o harness, duplicando o laço de aplicação (seção 8; alternativa X6).
- X1–X7 mantidos sob autorização específica. Autorização de CI do PR #28 não se estende ao PR #30; commits com `[skip ci]`; nenhum workflow acionado.

## Revisão 3 — decisões D1 a D9 aprovadas
- D1 divisão 2a/2b/2c-parcial; D2 normalizador único e conservador; D3 resultado determinístico separado; D4 repositório privado existente; D5 complemento de proveniência em arquivo separado; D6 X6 autorizada em PR independente (Codex), sem duplicar o laço de replay; D7 X2 e X3 adiadas; D8 X1 proibida; D9 `scripts/f2-1b2/` com CI isolada e dados sintéticos.
- Etapa 2b reescrita para consumir a futura função compartilhada do harness; **2b depende da integração da X6**. 2a e 2b não iniciam antes da integração documental do PR #30. Sem merge.

## Pendências e riscos
- Registro complementar (separado do `coleta.json`) do que não foi coletado, recomendado antes da 2b.
- Decisões pedidas na seção 10 da proposta (níveis, tokenizador, local privado, X1 a X4, nome do código, ordem em relação ao PR #28).
- Conflito em `productlog.md` resolvido no merge preservando ambos os registros.

## Próxima ação exata
Revisão do ChatGPT desta proposta e decisão do proprietário. Nenhuma implementação antes disso; F2.1b.3 e F4.1 não iniciadas.
