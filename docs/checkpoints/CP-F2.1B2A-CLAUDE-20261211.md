# CP F2.1b.2a — Claude — 2026-12-11

Branch: `claude/f2-1b2a-normalizador`. Base: `e0a6767e8a877020524d9e684674698f89954269` (main após o PR #30). Estado: aguardando_aceite (implementação concluída e testada; PR em draft para revisão independente).
Escopo autorizado (proprietário, 2026-12-11): F2.1b.2a conforme D1–D9: normalizador SQL, manifesto L0, pareamento textual e complemento de proveniência privado; CI isolada com dados sintéticos. Proibido: alterar o harness (Codex/X6), executar SQL histórico (X1), consultar o Supabase, iniciar a 2b, alterar migrations, PR #10 ou artefatos privados existentes; sem merge.

## Feito
- `scripts/f2-1b2/normalizador-sql.mjs`: analisador léxico estrito do PostgreSQL 17 (L0 bytes, L1 tokens, L2 sem comentários); fronteiras de token preservadas; comentários de bloco aninhados; literais, escapes, identificadores e dollar-quoted intactos; continuação de literais por quebra de linha (L2 estrito, dobra só como diagnóstico); rejeição de entradas malformadas como `nao_comparavel`.
- `scripts/f2-1b2/pareamento.mjs`: manifesto das 20 migrations locais, pareamento com o histórico (privado, opcional), `resultado.json` determinístico, `execucao.json` variável e `resumo-publico.json`; `docs/F2.1b.2a-manifesto-migrations.json` (manifesto público).
- Testes `testes-normalizador.mjs` e `testes-pareamento.mjs` (`npm run test:f2-1b2`) e passo novo no job `isolated-checks` do workflow Quality (contêiner sem rede, sistema de arquivos somente leitura).
- Revisão privada nova (branch `revisao/f2-1b2a-claude-20261211`, commit `c726c14c2cee6b955cc32f019c2c9910d5c0737f`, pasta `evidencias/revisoes/20261211_F2.1b2a_pareamento_claude/`): complemento de proveniência da F2.1b.1 em arquivo separado, resultados do pareamento e manifesto SHA-256. Os 18 artefatos originais e o `coleta.json` não foram alterados (18/18 hashes conferidos antes; `git diff --name-status` contra `571998b` só mostra 6 arquivos adicionados).

## Evidências
- Local: `npm run test:f2-1b2` → 24 testes, 24 aprovados. Mutações injetadas no normalizador (comentário aninhado, adjacência de literais, continuação por quebra, `standard_conforming_strings`, corpo dollar-quoted) foram detectadas pelos testes.
- Pareamento real (leitura local do histórico privado, sem SQL executado): 20 arquivos locais normalizam sem erro; 6 entradas do histórico: 3 `identico_L1`, 1 `identico_L2`, 2 `sem_arquivo_local`; nenhuma duplicata local; nenhum par oculto. Reproduz as quatro correspondências já conhecidas (sem ajuste de critério). Duas execuções geram `resultado.json` com o mesmo SHA-256 (`cbd8b97682f5f981bd2479fa78811997761d43a48f33f4298a04925b7b80f7b5`).
- Código testado: commit `3e4184e1df1303c703030d9f5ac7a97bc761145b`; a CI do SHA final consta no PR.
- Não executado: SQL histórico (X1), consulta ao Supabase, harness F4.0, replay, 2b.

## Pendências e riscos
- 2b depende da integração da X6 (Codex). 2c-parcial depende de 2a integrada e de 2b.
- O normalizador reconhece o léxico, não a sintaxe: não prova efeito nem equivalência (teto: identidade de conteúdo executável). Qualquer menção a `standard_conforming_strings` torna a entrada `nao_comparavel` por prudência.
- Referência de versão: a regra de continuação de literais segue `scan.l` do PostgreSQL 17 conforme conhecimento do autor; não foi conferida contra o código-fonte nesta rede.
- Revisão independente do normalizador e dos resultados privados ainda pendente.

## Próxima ação exata
Revisão independente do PR e autorização de integração; depois, aguardar a X6 (Codex) para iniciar a 2b. Sem merge automático.
