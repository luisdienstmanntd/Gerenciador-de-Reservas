# F2.1b.2a — normalizador SQL, manifesto e pareamento textual

Escopo (decisões D1–D9 do proprietário, `docs/F2.1b.2-proposta-pareamento-baseline.md` §12): normalizador SQL único e
conservador, manifesto L0 das migrations locais, pareamento textual com o histórico hospedado e saídas determinísticas.
**Não** executa SQL, não acessa banco nem rede, não usa o harness F4.0 (a 2b depende da X6, em PR do Codex).

## Arquivos
- `normalizador-sql.mjs` — analisador léxico estrito do PostgreSQL 17 (módulo puro). Níveis: L0 bytes, L1 fluxo de tokens
  (espaço ignorado), L2 (L1 sem comentários). Erra só para `diferente`/`nao_comparavel`; nunca afirma equivalência de efeito.
- `pareamento.mjs` — manifesto das migrations locais e pareamento com um arquivo de histórico (opcional, privado).
- `testes-normalizador.mjs`, `testes-pareamento.mjs`, `testes-auditoria.mjs` — testes `node:test` com dados sintéticos e os arquivos públicos de migrations (`npm run test:f2-1b2`, sem Docker).
- `testes-diferenciais.mjs` — testes diferenciais contra um PostgreSQL 17 **descartável** (harness da F4.0 consumido sem alteração; requer Docker; `npm run test:f2-1b2:diferencial`; workflow `f2-1b2-diferencial.yml`, não obrigatório). Oráculo: o próprio scanner/parser do PostgreSQL; somente SQL sintético.

## Uso
```
npm run test:f2-1b2
node scripts/f2-1b2/pareamento.mjs [--migracoes supabase/migrations] [--saida <dir>] [--commit <sha do commit cuja árvore foi hasheada>] [--base-atual <sha>]
node scripts/f2-1b2/pareamento.mjs --historico <json privado> --modo-privado --saida <dir FORA deste repositório> [--coleta-id <id> --coleta-commit <sha original> --coleta-em <UTC>] [--commit ..] [--base-atual ..]
```
`--saida` grava `resultado.json` (determinístico, JSON canônico), `execucao.json` (variável: datas, versão do Node, SHA-256 do
resultado) e `resumo-publico.json` (só contagens e categorias). `--historico` aponta para o arquivo privado de statements; o
**`--historico` exige `--modo-privado` e `--saida` explícitos; a saída deve ficar em diretório externo a qualquer repositório git (recusa o projeto e qualquer ancestral com `.git`, por marcador — funciona sem o executável `git` —, destino/arquivos de saída symlink; resolve symlinks por realpath). A publicação no repositório privado é por cópia posterior**; o console imprime só SHA e contagens. O manifesto público das migrations locais está em
`docs/F2.1b.2a-manifesto-migrations.json`; os testes garantem que migrations já listadas não mudem.

## Regras léxicas implementadas (resumo)
Fronteiras de token preservadas (comentário = separador, nunca vazio); comentários de bloco aninhados; `''`/`""`; `E'…'` com
barra invertida; `U&`, `B`, `X`, `N`; dollar-quoted com corpo intacto (comentários internos contam); operadores por casamento
mais longo; literais separados por quebra de linha formam um literal (L2 estrito: não igual a `'abcd'`; a dobra é só
diagnóstico) e, sem quebra, a entrada é `nao_comparavel`. Rejeita (`nao_comparavel`, sem copiar trecho): literal, identificador,
comentário ou dollar-quote não terminado, UTF-8 inválido, NUL/controles, BOM (salvo `aceitarBom`), caractere desconhecido,
número ou parâmetro com lixo, `UESCAPE` inválido e qualquer menção (fora de comentário) a `standard_conforming_strings`, `backslash_quote`, `escape_string_warning`, `client_encoding` ou `server_encoding`.

## Premissas e limites (auditoria independente do PR #31, R01–R07)
- **Configuração léxica (R01).** Premissas: `standard_conforming_strings=on`, `backslash_quote=safe_encoding`, `client_encoding=UTF8`,
  `server_encoding=UTF8` — padrões do PostgreSQL 17, **não** a configuração histórica do banco hospedado (não coletada). O lexer marca a
  *sensibilidade* de cada texto: literal simples com `\`, `U&'…'`, `E'…\'…'` e escapes `\x`/octal/`\u`/`\U` em E-strings. Comparação
  que envolva texto sensível e não tenha `opcoes.configuracaoVerificada === true` devolve `nao_comparavel` (`CONFIGURACAO_DESCONHECIDA`);
  só bytes idênticos (L0) escapam. `\u`/`\U` incompletos ou inválidos em E-strings são malformados (`ESCAPE_UNICODE_INVALIDO`).
  O normalizador é léxico: não avalia valores (ex.: NUL por `\x00`/`\000` é rejeitado pelo PostgreSQL, mas aceito aqui).
- **Numéricos (R02)** seguem `scan.l` do PG17 (`0x_FF`, `0o_1_7`, `0b_1` válidos; `0x`, `0x_`, `0xFF_`, `1__0`, `1abc` inválidos).
- **Continuação de literal (R03)** segue `quotecontinue` do `scan.l`: espaço horizontal `[ \t\f\v]` e comentário de linha, ao menos uma
  quebra, espaço/comentário de linha, aspa; comentário de bloco nunca continua.
- **Fronteiras (R05).** `dividirInstrucoes` devolve `{ok, instrucoes}|{ok:false, motivo}` e só reconhece `;` de nível superior:
  `;` com `(`/`[` aberto (`PONTO_E_VIRGULA_ANINHADO`), delimitadores desbalanceados e `BEGIN ATOMIC` (`ESTRUTURA_NAO_RECONHECIDA`)
  tornam o texto `nao_comparavel`. Cada elemento do histórico é dividido isoladamente e o número de instruções por elemento é
  registrado (`elementosHistorico`); elemento sem instrução ou com `;;` é `nao_comparavel`. Não é um parser SQL.
- **Taxonomia (R06):** `identico_L1|identico_L2` (com `ambiguo` e lista `identicos` quando há vários), `diferente` (candidato por
  nome/versão com conteúdo diferente), `inconclusivo` (histórico ou ≥1 arquivo local não comparável; motivos listados) e
  `sem_correspondencia_entre_comparaveis` (só quando tudo é comparável). Nenhuma classe afirma equivalência de efeito.
- **Proveniência (R04):** `resultado.json` separa `coleta` (id, commit original, data), `commit_manifesto`, `arvore_migrations_git`,
  `base_atual_pr` e `versao_normalizador`; referências históricas não são reescritas para coincidir com a main atual.

## F2.1b.2b — replay e comparação nominal de catálogo
`replay-catalogo.mjs` consome a função compartilhada de replay da X6 (`scripts/pg-harness/replay-compartilhado.mjs`, sem duplicá-la) em PostgreSQL 17 **descartável**, captura o catálogo nominal (`catalogo-captura.mjs`) somente após replay completo e o compara (`catalogo-comparacao.mjs`) com a coleta hospedada privada da F2.1b.1. Uso:
```
node scripts/f2-1b2/replay-catalogo.mjs --coleta <dir privado> --pareamento <revisão 2a privada> --modo-privado --saida <dir externo> [--commit <sha>] [--base-atual <sha>]
```
O resultado detalhado é privado (saída externa a repositórios; publicação posterior, por cópia, no repositório privado). Os manifestos dos insumos são conferidos por inteiro. Classes: nos dois (atributos iguais), só replay, só hospedado, atributos divergentes, não coletados, influenciados por stubs, inconclusivos — correspondência **nominal** apenas. Testes: `npm run test:f2-1b2` (sem Docker) e `npm run test:f2-1b2:diferencial` (PostgreSQL descartável).
