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

## Sincronização com a main (2026-12-12)
- Merge controlado de `origin/main` `e0d367b00c8be5b0bcd326ad930fd8b3771fe8e2` (X6, PR #32 integrado) em `claude/f2-1b2a-normalizador`, sem rebase nem force push. CI pós-merge conferida: Quality 48907968014 (`isolated-checks`, `installation-windows`, `regressions` aprovados; `vitest` com as 29 falhas conhecidas) e PostgreSQL harness 48907967958 aprovado.
- Conflitos só em `IA_ESTADO.md` e `productlog.md`; registros do Codex e a implementação da X6 preservados; minha entrada do productlog renumerada para `PL-2026-12-12-008` (colisão de identificador com o Codex). Lógica do normalizador inalterada; 2b não iniciada.

## Correções da auditoria independente (2026-12-12, versão do normalizador `f2-1b2a/2`)
SHA auditado: `b64de25966af19dfb1c44c2178b131596e2542ee`. Uma rodada consolidada, sem tornar o normalizador um parser SQL:
- **R01** premissas léxicas explícitas (`PREMISSAS_LEXICAS`, marcadas como não verificadas no histórico); sensibilidade a `standard_conforming_strings`/`backslash_quote`/codificação registrada por texto; comparação sensível sem `configuracaoVerificada` → `nao_comparavel` (`CONFIGURACAO_DESCONHECIDA`), exceto bytes idênticos; E-string com `\u`/`\U` inválido é malformada; premissas gravadas em `resultado.json` e no manifesto.
- **R02** sublinhado logo após prefixo de base (`0o_1_755`, `0x_FFFF`, `0b_1001`) aceito como no PG17; `0x`, `0x_`, `0xFF_`, `1__0`, `1abc` etc. rejeitados.
- **R03** `\v` passa a ser espaço horizontal na continuação de literais (`non_newline_space [ \t\f\v]` do `scan.l` PG17); comentário de bloco nunca continua. Corpus combinatório de separadores comparado ao PostgreSQL 17.
- **R04** proveniência separada: `coleta` (id, commit original, data), `commit_manifesto`, `arvore_migrations_git`, `base_atual_pr`, `versao_normalizador`; manifesto público regenerado preservando o commit original `e0a6767…` e registrando a verificação em `e0d367b…` (mesma árvore de migrations `012051c9…`); teste de imutabilidade compara L0/bytes/nome sempre e L1/L2 só na mesma versão do normalizador.
- **R05** `dividirInstrucoes` → `{ok,instrucoes}|{ok:false,motivo}`; `;` aninhado, delimitadores desbalanceados e `BEGIN ATOMIC` recusados; elementos do histórico divididos isoladamente com `elementosHistorico`; `;;` e elemento sem instrução → `nao_comparavel`.
- **R06** taxonomia: `identico_L1|identico_L2` (+`ambiguo`/`identicos`), `diferente`, `inconclusivo` (histórico ou arquivo local não comparável), `sem_correspondencia_entre_comparaveis` (substitui `sem_arquivo_local`).
- **R07** `--historico` exige `--modo-privado` e `--saida`; saída dentro do projeto/repositório (realpath, symlink) é recusada; `resultado.json` com `privado:true`; console só com SHA e contagens.
- **Testes:** `testes-auditoria.mjs` (9) + ajustes (33 testes em `npm run test:f2-1b2`); `testes-diferenciais.mjs` (7, PostgreSQL 17 descartável via harness F4.0 sem alteração, novo workflow `f2-1b2-diferencial.yml`, não obrigatório). Verificação de mutação: restaurar as regexes antigas de R02/R03 faz falhar os testes direcionados e os diferenciais.
- **Pareamento reexecutado** (leitura local do histórico privado; sem Supabase; sem executar SQL): nova revisão append-only `revisao/f2-1b2a-correcoes-claude-20261212` (repo privado, pasta `evidencias/revisoes/20261212_F2.1b2a_correcoes_claude/`). Resultado: 3 `identico_L1` (mantidas), 3 `inconclusivo` (antes: 1 `identico_L2` e 2 `sem_arquivo_local`, agora inconclusivos por dependência de configuração: 4 dos 20 arquivos locais e 1 elemento do histórico contêm literais com barra invertida). Nada foi forçado; a revisão e a coleta anteriores permanecem intactas.
- **Limites remanescentes:** a configuração histórica continua não verificada (próximo passo seria coletá-la em atividade própria); o normalizador não avalia valores (NUL por escape numérico) nem a gramática.

## Reforço da R07 após revisão do `bbfcdab` (2026-12-12)
- O destino da saída privada é validado por si e por todos os ancestrais existentes (realpath, resolvendo symlinks): recusado se estiver no projeto do módulo ou sob qualquer diretório com `.git` (diretório ou arquivo de worktree/submódulo), **sem depender do executável `git`**; `git rev-parse` é reforço quando disponível (ancestral do destino, cwd, migrations). Destino symlink (inclusive pendente) e arquivo de saída pré-existente symlink são recusados; a gravação usa `O_NOFOLLOW`.
- Consequência: a saída privada é gerada em diretório externo a qualquer repositório e publicada no repositório privado por cópia controlada (a geração direta dentro do clone privado agora é recusada). Reexecução com o código novo em diretório externo produziu `resultado.json` byte a byte idêntico ao da revisão privada `dc119bc` (SHA-256 `1571a1ae…72897`): classificações e evidências inalteradas, nenhuma nova revisão necessária.
- Teste novo (34 no total): segundo repositório independente (profundo/inexistente), `.git` como arquivo, repositório criado com `git init`, PATH sem `git`, symlink ancestral para o repositório, destino symlink/pendente, arquivos de saída symlink (privado e público) sem escrita através do link, e caso externo legítimo. Mutação (remover a verificação por marcador; remover as verificações de symlink e `O_NOFOLLOW`) faz o teste falhar.

## Pendências e riscos
- X6 integrada; a 2b ainda depende da integração da 2a e de autorização própria. 2c-parcial depende de 2a e 2b.
- O normalizador reconhece o léxico, não a sintaxe: não prova efeito nem equivalência (teto: identidade de conteúdo executável). Menções (fora de comentário) a `standard_conforming_strings`, `backslash_quote`, `escape_string_warning`, `client_encoding` ou `server_encoding` tornam a entrada `nao_comparavel`; construções sensíveis a essas configurações também, enquanto a configuração histórica não for verificada.
- Referência de versão: a continuação de literais e os numéricos agora foram conferidos contra `scan.l` da `REL_17_STABLE` e contra um PostgreSQL 17 descartável (testes diferenciais).
- Revisão independente do normalizador e dos resultados privados ainda pendente.

## Próxima ação exata
Revisão independente do PR e autorização de integração; depois, avaliar a 2b separadamente (X6 já integrada). Sem merge automático.
