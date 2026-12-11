# CP F2.1b.2 (proposta) — Claude — 2026-12-11

Branch: `claude/f2-1b2-proposta`. Base: `1280b161091be117c070be8a175a1fd79b0877da`. Estado: aguardando_aceite (proposta documental; nada implementado nem executado).
Escopo autorizado (proprietário, 2026-12-11): preparar proposta exclusivamente documental para a F2.1b.2, em frente independente do Codex, para revisão do ChatGPT antes de qualquer implementação. Proibido: consultar o Supabase, executar SQL, alterar migrations, modificar os PRs #10 e #28, iniciar F4.1, alterar a main.

## Feito
- `docs/F2.1b.2-proposta-pareamento-baseline.md`: proposta com níveis de afirmação (identidade de bytes, identidade de conteúdo executável, equivalência de efeitos), separação entre o que é possível com as evidências atuais (2a manifesto/pareamento textual, 2b replay no harness F4.0 e diff nominal, 2c-parcial relatório) e o que exige autorização complementar (X1 a X7), etapas, critérios de aceite, testes, riscos, dependências e decisões pedidas.
- Fontes lidas: `AGENTS.md`, `IA_ESTADO.md`, inventário F2.1a, relatório e checkpoint da F2.1b.1 (PR #28), parecer privado da F2.1b.1 (leitura do repositório privado) e `scripts/pg-harness/README.md`.
- Painel `IA_ESTADO.md` (bloco do Claude) e `productlog.md` atualizados.

## Evidências
- Nenhum SQL executado, nenhum acesso ao Supabase, nenhuma alteração em migrations, no harness, nos PRs #10 e #28 ou em arquivos do Codex. Só documentação foi alterada. Não houve testes de código a executar; o commit testado pela CI do PR é o da branch.

## Pendências e riscos
- Aceite do PR #28 (com as correções documentais do parecer) é pré-condição da implementação.
- Decisões pedidas na seção 9 da proposta (níveis, tokenizador, local privado, X1 a X4, nome do código, ordem em relação ao PR #28).
- Possível conflito textual trivial em `IA_ESTADO.md`/`productlog.md` com o PR #28; resolver preservando ambos os registros.

## Próxima ação exata
Revisão do ChatGPT desta proposta e decisão do proprietário. Nenhuma implementação antes disso; F2.1b.3 e F4.1 não iniciadas.
