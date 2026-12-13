# CP F2.1b.2b — reprodução final das evidências privadas — Claude — 2026-12-13

Responsável: Claude (autorização expressa do proprietário, somente PostgreSQL descartável). Branch `claude/f2-1b2b-reproducao-privada-20261213`, a partir da main `5a46b159d8536ba3939d1b7535566f4f800649bb`. Registro sanitizado: contagens agregadas e referências; nada de nomes de objetos, SQL recuperado ou conteúdo detalhado (que ficam no repositório privado).

## Resultado
**Concluída.** Duas execuções independentes, mesmos insumos e configuração, replay completo, captura concluída e limpeza comprovada nas duas; `resultado.json` idêntico byte a byte (SHA-256 `4cfccb4a4c661befe15fde56c13963c1e3abdd8e4f89ccadf71c1f9c4a9f486f`). Correspondência **nominal** apenas: nenhuma equivalência estrutural, funcional, histórica ou de segurança entre o banco reconstruído e o hospedado.

## Pré-verificação de infraestrutura
Docker 29.9.3; o daemon não estava ativo e foi iniciado nesta sessão (processo encerrado ao final). Imagem fixada pelo harness (`scripts/pg-harness/imagem.json`) já presente no daemon, digest `sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9` conferido localmente e com `docker buildx imagetools inspect`; o download não foi necessário (o bloqueio anterior em `public.ecr.aws` não se repetiu). 4 CPUs, 15 GiB de RAM, 58 GiB livres. Ambiente efêmero, sem conexão a banco hospedado e sem credenciais Supabase. PostgreSQL do replay 17.12; hospedado (coleta) 17.6, sem consulta nova.

## Insumos e hashes
Coleta `20261211T121158Z_F2.1b1_codex` (branch `evidencias/f2-1b1-coleta-20261211`, commit `ac55c7416a54a67d941bb2bbf03ec2f2feb18330`): manifesto conferido (18 arquivos). Pareamento 2a corrigido (`revisao/f2-1b2a-correcoes-claude-20261212`, SHA completo `dc119bc92e296230f3d915add008baddcefae74a`, confirmado no remoto): manifesto conferido (4 arquivos). Revisão anterior da 2b (`c12a5607dbe0c64caac82cd3e103e3195518cce6`) lida e preservada. Insumos exportados por `git archive` do commit exato para diretório externo; nenhum arquivo não validado foi consumido.

## Execução
`node scripts/f2-1b2/replay-catalogo.mjs --coleta <dir> --pareamento <dir> --modo-privado --saida <dir externo> --commit 5a46b159d8536ba3939d1b7535566f4f800649bb --base-atual 5a46b159d8536ba3939d1b7535566f4f800649bb`. Proveniência Git: estado `verificado`, sem alterações locais nos arquivos relevantes. Somente as 20 migrations locais versionadas (todas `aplicada`; hash da concatenação ordenada `df7cd67d1a66143a1eea245f9609d19ff2c471364c042edc4969627c3aa710ad`, iguais às da revisão anterior) e os stubs (SHA-256 `262f00c451f028b45cac8b861c9b23ed7fdfa79e3e904e51c6835b679360814c`). Nenhum SQL histórico executado; nenhuma consulta ao Supabase hospedado; migrations, ferramenta, harness, baseline e detector intactos.

## Contagens (anterior → atual)
11 categorias comparadas → 11; replay 292 → 292; hospedado 393 → 393; nos dois com atributos iguais 290 → 290; atributos divergentes 2 → 2; só replay 0 → 0; só hospedado 101 → 101; influenciados por stubs 139 → 139; comparações inconclusivas 88 → 88; pareamento 2a 3 `identico_L1` e 3 `inconclusivo` → igual. **B02:** identidades ambíguas 0; itens ambíguos 0 (replay) e 0 (hospedado).

## Classificação das diferenças em relação à evidência anterior
- Formato de proveniência (B03): bloco de commit passou a registrar o estado de verificação do Git.
- Correções B01–B03: campos novos de ambiguidade (todos 0); nenhum efeito numérico.
- Mudança efetiva nos resultados comparativos: **nenhuma** (catálogo reconstruído e hashes das migrations idênticos).
- Diferença de ambiente: mesma imagem e mesmo PostgreSQL; Docker 29.9.3 e Node v22.23.5 na sessão; sem efeito observado.
- Inconclusivos: os mesmos 88 e 139 de antes; não são divergências comprovadas.
O hash do resultado difere do anterior (`a528d060…`) pelas três primeiras causas; o determinismo vale entre as duas novas execuções.

## Limpeza
Harness: limpeza comprovada, 0 recursos restantes, nas duas execuções. Conferência externa: 0 contêineres e nenhuma rede extra do harness. Existem 11 volumes anônimos do Docker criados em 2026-12-10/11 (anteriores a esta atividade, fora do harness); não foram alterados.

## Publicação privada
Repositório `luisdienstmanntd/osteria-evidencias-privadas`, branch `revisao/f2-1b2b-reproducao-final-claude-20261213`, commit `fa0dfe3e53e5765fc5281555b62fe71e84b37a4c` (append-only a partir de `c12a560`), pasta `evidencias/revisoes/20261213_F2.1b2b_reproducao_final_claude/` com README, `resultado.json`, `execucao.json`, `execucao-reproducao-2.json`, `resumo-publico.json`, `comparacao-anterior.json`, `determinismo-e-limpeza.json` e `manifest.sha256` (7 hashes conferidos antes e depois, a partir do remoto). Nenhum arquivo anterior foi alterado; `IA_ESTADO.md` privado recebeu uma linha.

## Continuidade do PR #35
PR #35 integrado; main homologada `5a46b159d8536ba3939d1b7535566f4f800649bb`; CI pós-merge ([run](https://github.com/luisdienstmanntd/Gerenciador-de-Reservas/actions/runs/49173763774)) com `regressions`, `isolated-checks` e `installation-windows` aprovados e `vitest` vermelho pelas 29 falhas conhecidas; baseline 889 testes, 860 aprovados, 29 falhas, 0 pendentes. RO-13 funcional concluída no protótipo isolado; garantias transacionais reais ainda dependem de F4/F5a; sem deploy nem Mercado Pago.

## Limitações e pendências
Sem snapshot comum entre coleta e histórico; atributos não coletados não foram comparados; `so_hospedado` não foi investigado; stubs tornam inconclusivos os itens associados; ausência no replay não prova ausência no hospedado. Aguarda revisão independente do ChatGPT e autorização expressa do proprietário. F2.1b.2c, F2.1b.3, F4 e F5a não iniciadas.
